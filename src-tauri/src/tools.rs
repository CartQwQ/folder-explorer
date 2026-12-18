//! 桌面工具。只在组件可见或用户主动操作时请求系统数据。
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use windows::{
    core::{BOOL, PWSTR},
    Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager as ManagerMedia,
        GlobalSystemMediaTransportControlsSessionMediaProperties as Properties,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    Storage::Streams::DataReader,
    Win32::{
        Foundation::{CloseHandle, FILETIME, HWND, LPARAM, RECT},
        NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_TABLE2},
        System::{
            SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
            Threading::{
                GetSystemTimes, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
                PROCESS_QUERY_LIMITED_INFORMATION,
            },
        },
        UI::WindowsAndMessaging::*,
    },
};

fn cover(p: &Properties) -> windows::core::Result<Option<String>> {
    let stream = p.Thumbnail()?.OpenReadAsync()?.join()?;
    let size = stream.Size()?;
    if size == 0 || size > 3 * 1024 * 1024 {
        return Ok(None);
    }
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    let n = reader.LoadAsync(size as u32)?.join()?;
    let mut bytes = vec![0; n as usize];
    reader.ReadBytes(&mut bytes)?;
    let mime = crate::icons::sniff_mime(&bytes, "");
    Ok(mime
        .starts_with("image/")
        .then(|| format!("data:{mime};base64,{}", STANDARD.encode(bytes))))
}

fn media(action: &str, known: &str) -> windows::core::Result<Value> {
    let manager = ManagerMedia::RequestAsync()?.join()?;
    let Ok(s) = manager.GetCurrentSession() else {
        return Ok(Value::Null);
    };
    let ok = match action {
        "next" => s.TrySkipNextAsync()?.join()?,
        "prev" => s.TrySkipPreviousAsync()?.join()?,
        "toggle" => s.TryTogglePlayPauseAsync()?.join()?,
        _ => true,
    };
    let props = s.TryGetMediaPropertiesAsync()?.join()?;
    let title = props.Title()?.to_string();
    let artist = props.Artist()?.to_string();
    let key = format!(
        "{artist}\n{title}\n{}",
        props.AlbumTitle().unwrap_or_default()
    );
    let playing = s.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing;
    let timeline = s.GetTimelineProperties()?;
    let duration = timeline.EndTime()?.Duration / 10000;
    let mut position = timeline.Position()?.Duration / 10000;
    if playing {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64;
        let elapsed = now + 11644473600000 - timeline.LastUpdatedTime()?.UniversalTime / 10000;
        if (0..86400000).contains(&elapsed) {
            position += elapsed;
        }
    }
    let mut data = json!({ "ok":ok, "title":title, "artist":artist, "key":key, "playing":playing,
        "duration":duration, "position":position.clamp(0, duration.max(0)) });
    if known != key {
        data["cover"] = json!(cover(&props).ok().flatten());
    }
    Ok(data)
}

#[cfg(test)]
#[test]
fn reads_current_windows_media_session_without_changing_playback() {
    let data = std::thread::spawn(|| media("", ""))
        .join()
        .unwrap()
        .unwrap();
    assert!(data.is_null() || data["ok"] == true);
}

#[tauri::command]
pub async fn media_session(action: String, known: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || media(&action, &known).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn system_metrics() -> Result<Value, String> {
    let ticks = |t: FILETIME| (t.dwHighDateTime as u64) << 32 | t.dwLowDateTime as u64;
    unsafe {
        let (mut i, mut k, mut u) = Default::default();
        GetSystemTimes(Some(&mut i), Some(&mut k), Some(&mut u)).map_err(|e| e.to_string())?;
        let mut memory = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        GlobalMemoryStatusEx(&mut memory).map_err(|e| e.to_string())?;
        let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        let mut bytes = 0u64;
        if GetIfTable2(&mut table).is_ok() && !table.is_null() {
            for row in
                std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize)
            {
                if row.Type == 6 || row.Type == 71 {
                    bytes = bytes.saturating_add(row.InOctets);
                }
            }
            FreeMibTable(table.cast());
        }
        Ok(
            json!({"idle":ticks(i), "total":ticks(k)+ticks(u), "memory":memory.dwMemoryLoad,"bytes":bytes}),
        )
    }
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Bounds {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    max: bool,
}

#[derive(Serialize, Deserialize)]
pub struct SceneApp {
    path: String,
    bounds: Option<Bounds>,
}

struct Capture {
    apps: Vec<SceneApp>,
    restore: bool,
    found: Vec<bool>,
}

unsafe extern "system" fn visit_window(hwnd: HWND, param: LPARAM) -> BOOL {
    let state = &mut *(param.0 as *mut Capture);
    if !IsWindowVisible(hwnd).as_bool()
        || GetWindow(hwnd, GW_OWNER).is_ok()
        || GetWindowTextLengthW(hwnd) <= 0
    {
        return BOOL(1);
    }
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == std::process::id() {
        return BOOL(1);
    }
    let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
        return BOOL(1);
    };
    let mut buf = [0u16; 1024];
    let mut len = buf.len() as u32;
    let result = QueryFullProcessImageNameW(
        handle,
        PROCESS_NAME_WIN32,
        PWSTR(buf.as_mut_ptr()),
        &mut len,
    );
    let _ = CloseHandle(handle);
    if result.is_err() {
        return BOOL(1);
    }
    let path = String::from_utf16_lossy(&buf[..len as usize]);
    if let Some(i) = state
        .apps
        .iter()
        .enumerate()
        .position(|(i, a)| !state.found[i] && a.path.eq_ignore_ascii_case(&path))
    {
        let a = &mut state.apps[i];
        if state.restore {
            if let Some(b) = &a.bounds {
                let _ = ShowWindowAsync(hwnd, SW_RESTORE);
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    b.x,
                    b.y,
                    b.w.clamp(80, 32768),
                    b.h.clamp(60, 32768),
                    SWP_NOACTIVATE | SWP_NOZORDER | SWP_ASYNCWINDOWPOS,
                );
                if b.max {
                    let _ = ShowWindowAsync(hwnd, SW_MAXIMIZE);
                }
            }
        } else {
            let mut r = RECT::default();
            if IsIconic(hwnd).as_bool() || GetWindowRect(hwnd, &mut r).is_err() {
                return BOOL(1);
            }
            a.bounds = Some(Bounds {
                x: r.left,
                y: r.top,
                w: r.right - r.left,
                h: r.bottom - r.top,
                max: IsZoomed(hwnd).as_bool(),
            });
        }
        state.found[i] = true;
    }
    BOOL(1)
}

#[tauri::command]
pub async fn scene_windows(apps: Vec<SceneApp>, restore: bool) -> Result<Vec<SceneApp>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut state = Capture {
            found: vec![false; apps.len()],
            apps,
            restore,
        };
        if !state.apps.is_empty() {
            for _ in 0..if restore { 12 } else { 1 } {
                unsafe {
                    let _ = EnumWindows(Some(visit_window), LPARAM(&mut state as *mut _ as isize));
                }
                if state.found.iter().all(|b| *b) || !restore {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(450));
            }
        }
        state
            .apps
            .into_iter()
            .zip(state.found)
            .filter_map(|(a, found)| found.then_some(a))
            .collect()
    })
    .await
    .map_err(|e| e.to_string())
}
