//! 使用默认播放端点的 WASAPI 回环。只把频带强度传给桌面。
use std::{
    f32::consts::TAU,
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};
use windows::{
    core::{Result, PWSTR},
    Win32::{
        Media::Audio::*,
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
            COINIT_MULTITHREADED,
        },
    },
};

const BANDS: usize = 32;
const N: usize = 2048;
type Levels = [u8; BANDS];

struct Feed {
    last: Instant,
    levels: Levels,
}
static FEED: Mutex<Option<Feed>> = Mutex::new(None);

// 拉取同时作为心跳。窗口被挂起或销毁时也会释放音频端点。
#[tauri::command]
pub fn music_spectrum() -> Levels {
    let mut feed = FEED.lock().unwrap();
    if let Some(f) = feed.as_mut() {
        f.last = Instant::now();
        return f.levels;
    }
    *feed = Some(Feed {
        last: Instant::now(),
        levels: [0; BANDS],
    });
    if thread::Builder::new()
        .name("music-spectrum".into())
        .spawn(worker)
        .is_err()
    {
        *feed = None;
    }
    [0; BANDS]
}

fn publish(levels: Levels) -> bool {
    let mut feed = FEED.lock().unwrap();
    if let Some(f) = feed.as_mut() {
        if f.last.elapsed() < Duration::from_millis(600) && !crate::quiet::game_quiet() {
            f.levels = levels;
            return true;
        }
    }
    *feed = None;
    false
}

fn worker() {
    unsafe {
        if CoInitializeEx(None, COINIT_MULTITHREADED).is_err() {
            *FEED.lock().unwrap() = None;
            return;
        }
        while publish([0; BANDS]) {
            match capture() {
                Ok(false) => break,
                Ok(true) => continue, // 默认输出设备切换
                Err(_) => {
                    if !publish([0; BANDS]) {
                        break;
                    }
                    thread::sleep(Duration::from_millis(900));
                }
            }
        }
        CoUninitialize();
    }
}

unsafe fn endpoint_id(device: &IMMDevice) -> Result<Vec<u16>> {
    let id: PWSTR = device.GetId()?;
    let name = id.as_wide().to_vec();
    CoTaskMemFree(Some(id.0.cast()));
    Ok(name)
}

unsafe fn capture() -> Result<bool> {
    let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let device = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
    let id = endpoint_id(&device)?;
    let audio: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
    let fmt = audio.GetMixFormat()?;
    let format = *fmt;
    let tag = if format.wFormatTag == 0xfffe && format.cbSize >= 22 {
        // WAVEFORMATEXTENSIBLE.SubFormat 的 Data1 是 PCM 或 IEEE_FLOAT。
        (*fmt.cast::<WAVEFORMATEXTENSIBLE>()).SubFormat.data1
    } else {
        format.wFormatTag as u32
    };
    let start = audio.Initialize(
        AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK,
        1_500_000,
        0,
        fmt,
        None,
    );
    CoTaskMemFree(Some(fmt.cast()));
    start?;
    let channels = format.nChannels as usize;
    let bits = format.wBitsPerSample;
    let stride = format.nBlockAlign as usize;
    if channels == 0
        || stride < channels * (bits as usize / 8)
        || !matches!((tag, bits), (3, 32) | (1, 16 | 24 | 32))
    {
        return Err(windows::core::Error::from_hresult(
            AUDCLNT_E_UNSUPPORTED_FORMAT,
        ));
    }
    let input: IAudioCaptureClient = audio.GetService()?;
    let mut fft = Analyzer::new(format.nSamplesPerSec as f32);
    let mut check = Instant::now();
    let mut last = Instant::now();
    let mut dirty = false;
    audio.Start()?;
    loop {
        thread::sleep(Duration::from_millis(16));
        while input.GetNextPacketSize()? > 0 {
            let (mut ptr, mut count, mut flags) = (std::ptr::null_mut(), 0, 0);
            input.GetBuffer(&mut ptr, &mut count, &mut flags, None, None)?;
            let silence = ptr.is_null() || flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0;
            for frame in 0..count as usize {
                let mut sample = 0.;
                if !silence {
                    for ch in 0..channels.min(2) {
                        let p = ptr.add(frame * stride + ch * (bits as usize / 8));
                        sample += match (tag, bits) {
                            (3, 32) => p.cast::<f32>().read_unaligned(),
                            (_, 16) => p.cast::<i16>().read_unaligned() as f32 / 32768.,
                            (_, 24) => {
                                i32::from_le_bytes([0, *p, *p.add(1), *p.add(2)]) as f32
                                    / 2147483648.
                            }
                            _ => p.cast::<i32>().read_unaligned() as f32 / 2147483648.,
                        };
                    }
                }
                fft.push(sample / channels.min(2) as f32);
            }
            input.ReleaseBuffer(count)?;
            dirty = true;
        }
        if last.elapsed() >= Duration::from_millis(30) {
            let levels = if dirty {
                fft.analyze()
            } else {
                fft.samples.fill(0.);
                [0; BANDS]
            };
            if !publish(levels) {
                return Ok(false);
            }
            last = Instant::now();
            dirty = false;
        }
        if check.elapsed() > Duration::from_secs(2) {
            if endpoint_id(&enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia)?)? != id {
                return Ok(true);
            }
            check = Instant::now();
        }
    }
}

// Hann 窗 + 原位基 2 FFT。频率映射和旋转因子只在切换设备时计算。
struct Analyzer {
    samples: [f32; N],
    head: usize,
    window: Vec<f32>,
    roots: Vec<(f32, f32)>,
    bins: Vec<usize>,
    work: Vec<(f32, f32)>,
}

impl Analyzer {
    fn new(rate: f32) -> Self {
        let top = (rate * 0.48).min(16000.);
        let bins = (1..N / 2)
            .map(|i| {
                let hz = i as f32 * rate / N as f32;
                ((hz / 110.).ln_1p() / (top / 110.).ln_1p() * BANDS as f32) as usize
            })
            .collect();
        Self {
            samples: [0.; N],
            head: 0,
            window: (0..N)
                .map(|i| 0.5 - 0.5 * (TAU * i as f32 / N as f32).cos())
                .collect(),
            roots: (0..N / 2)
                .map(|i| {
                    let (s, c) = (-TAU * i as f32 / N as f32).sin_cos();
                    (c, s)
                })
                .collect(),
            bins,
            work: vec![(0., 0.); N],
        }
    }
    fn push(&mut self, x: f32) {
        self.samples[self.head] = x;
        self.head = (self.head + 1) % N;
    }
    fn analyze(&mut self) -> Levels {
        let a = &mut self.work;
        for i in 0..N {
            let j = i.reverse_bits() >> (usize::BITS - N.ilog2());
            a[j] = (self.samples[(self.head + i) % N] * self.window[i], 0.);
        }
        let mut half = 1;
        while half < N {
            for chunk in a.chunks_exact_mut(half * 2) {
                for i in 0..half {
                    let (c, s) = self.roots[i * (N / 2 / half)];
                    let (r, t) = chunk[i + half];
                    let (x, y) = (c * r - s * t, s * r + c * t);
                    let (u, v) = chunk[i];
                    chunk[i] = (u + x, v + y);
                    chunk[i + half] = (u - x, v - y);
                }
            }
            half *= 2;
        }
        let mut powers = [0f32; BANDS];
        for (&(x, y), &bin) in a[1..].iter().zip(&self.bins) {
            if bin >= BANDS {
                break;
            }
            powers[bin] += x * x + y * y;
        }
        powers.map(|p| {
            let db = 10. * (p * (16. / (N * N) as f32)).max(1e-10).log10();
            ((db + 70.) * 255. / 65.).clamp(0., 255.) as u8
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn tones_follow_pitch_and_level() {
        for rate in [44100., 48000., 96000.] {
            let mut fft = Analyzer::new(rate);
            assert_eq!(fft.analyze(), [0; BANDS]);
            let mut previous = 0;
            for hz in [94., 1000., 8000.] {
                let mut peak = 0;
                for level in [0.002, 0.2] {
                    for n in 0..N {
                        fft.push(level * (TAU * hz * n as f32 / rate).sin());
                    }
                    let bands = fft.analyze();
                    let (index, &max) = bands.iter().enumerate().max_by_key(|(_, v)| **v).unwrap();
                    assert!(index > previous && max > peak);
                    peak = max;
                    if level > 0.1 {
                        previous = index;
                    }
                }
            }
        }
    }
    #[test]
    #[ignore = "需要 Windows 默认音频输出设备"]
    fn loopback_opens_and_releases() {
        // 在测试线程直接运行采集，避免额外启动后台线程抢先消费心跳。
        *FEED.lock().unwrap() = Some(Feed {
            last: Instant::now(),
            levels: [0; BANDS],
        });
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED).ok().unwrap();
            let result = capture();
            CoUninitialize();
            assert!(!result.unwrap());
            assert!(FEED.lock().unwrap().is_none());
        }
    }
}
