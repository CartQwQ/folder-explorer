import { Pause, Play, SkipBack, SkipForward, FileMusic, Plus, Music2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { create } from "zustand";
import { api, type MediaInfo } from "../api";
import { toast, useDesk, useReducedMotion } from "./store";
import { activeLine, lyrics, playbackTime } from "./tools";
import { imagePalette } from "./palette";
import { Spectrum } from "./Spectrum";
import type { MusicKind, MusicStyle } from "../types";

// 多张音乐卡共用一个系统媒体会话；最后一张离开可视区即停止轮询。
const useMedia = create<{ song: MediaInfo | null; sampled: number; tint?: string; echo?: string; imported?: { key: string; text: string } }>(
  () => ({ song: null, sampled: 0 }),
);
let listeners = 0,
  timer = 0,
  seq = 0;
export async function mediaAction(action = "") {
  const n = ++seq;
  clearTimeout(timer);
  const prev = useMedia.getState();
  try {
    const song = await api.mediaSession(action, prev.song?.key ?? "");
    if (n !== seq) return;
    if (action && !song?.ok) toast("播放器没有响应此操作");
    if (song && song.key === prev.song?.key) song.cover = prev.song.cover;
    const changed = song?.key !== prev.song?.key;
    if (changed || song?.playing || song?.position !== prev.song?.position || song?.playing !== prev.song?.playing || song?.duration !== prev.song?.duration)
      useMedia.setState({ song, sampled: performance.now(), ...(changed && { tint: undefined, echo: undefined }) });
    if (changed && song?.cover) {
      void imagePalette(song.cover).then((p) => {
        if (p && useMedia.getState().song?.key === song.key)
          useMedia.setState({ tint: p.accent, echo: p.zones[6]?.tint });
      });
    }
  } catch {
    if (action) toast("无法连接系统媒体会话");
    if (n === seq) useMedia.setState({ song: null, tint: undefined, echo: undefined });
  } finally {
    if (n === seq && listeners)
      timer = window.setTimeout(() => void mediaAction(), action ? 350 : useDesk.getState().quiet.battery ? 5000 : 1800);
  }
}

const wave = (
  <svg className="w-ribbon" viewBox="0 0 440 110" preserveAspectRatio="none" aria-hidden>
    {Array.from({ length: 13 }, (_, i) => (
      <path key={i} d={`M-5 ${31 + 4*i} C115 ${152 - 7*i} 134 ${-65 + 8*i} 241 56 S370 ${95 - 7*i} 445 ${11 + 5*i}`} />
    ))}
  </svg>
);

export function Music({ kind, paused, skin = "classic" }: { kind: MusicKind; paused: boolean; skin?: MusicStyle }) {
  const { song, sampled, tint, echo, imported } = useMedia();
  const reduce = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (paused) return;
    if (++listeners === 1) void mediaAction();
    return () => {
      if (!--listeners) clearTimeout(timer);
    };
  }, [paused]);
  const key = song ? `fe:lrc:${song.key}` : "";
  const showLyrics = skin === "mist" || (skin === "classic" && kind === "lyrics");
  const lines = useMemo(() => {
    // 每次重新导入同一首歌的歌词也要刷新。
    if (!showLyrics || !key) return [];
    return lyrics(imported?.key === key ? imported.text : (localStorage.getItem(key) ?? ""));
  }, [key, imported, showLyrics]);
  const [tick, set] = useState(0);
  useEffect(() => {
    if (!song?.playing || paused || (!lines.length && skin !== "sea" && skin !== "mist")) return;
    const t = setInterval(() => set(performance.now()), !lines.length ? 500 : reduce ? 400 : 90);
    return () => clearInterval(t);
  }, [skin, song?.playing, lines, paused, reduce]);
  const ms = song ? song.position + (song.playing ? Math.max(0, tick - sampled) : 0) : 0;
  const i = activeLine(lines, ms);
  const load = async (file?: File) => {
    if (!file || !key) return;
    try {
      if (file.size > 512 * 1024) return toast("歌词文件请控制在 512 KB 以内");
      const text = await file.text();
      if (!lyrics(text).length) return toast("请选择带时间戳的 LRC 歌词");
      localStorage.setItem(key, text);
      useMedia.setState({ imported: { key, text } });
    } catch {
      toast("歌词保存失败");
    }
  };
  const battery = useDesk((s) => s.quiet.battery);
  const flow = !!song?.playing && !reduce && !paused && !battery;
  const pulse = <Spectrum active={flow} />;
  const duration = song?.duration ?? 0;
  const controls = (
    <div className="w-controls">
      <button title="上一首" onClick={() => void mediaAction("prev")}>
        <SkipBack />
      </button>
      <button className="w-play" title="播放 / 暂停" onClick={() => void mediaAction("toggle")}>
        {song?.playing ? <Pause /> : <Play />}
      </button>
      <button title="下一首" onClick={() => void mediaAction("next")}>
        <SkipForward />
      </button>
    </div>
  );
  const fileInput = (
    <input ref={input} type="file" hidden accept=".lrc" onChange={(e) => {
      void load(e.target.files?.[0]);
      e.target.value = "";
    }} />
  );
  const verse = (
    <div className={skin === "mist" ? "verse" : "w-lines"} key={i}>
      {lines.slice(Math.max(i - 1, 0), i + 2).map((l, index) => (
        <div key={index} data-now={lines[i] === l}>
          {l.words.map((word, j) => (
            <span key={j} data-lit={word.at <= ms}>{word.text}</span>
          ))}
        </div>
      ))}
    </div>
  );
  const colors = { "--cover": tint, "--echo": echo } as CSSProperties;
  if (skin !== "classic") {
    const art = song?.cover ? <img key={key} src={song.cover} alt="" draggable={false} /> : <Music2 />;
    const info = (
      <div className="studio-info" key={key}>
        <b title={song?.title}>{song?.title || "未在播放"}</b>
        <small>{song?.artist || "音乐"}</small>
      </div>
    );
    const elapsed = duration > 0 && <time>{playbackTime(Math.min(ms, duration))}</time>;
    return (
      <div key={skin} className={`studio studio-${skin}`} data-flow={flow} style={colors}>
        {song?.cover && <img key={key} className="studio-bg" src={song.cover} alt="" draggable={false} />}
        {skin === "sea" ? (
          <>
            <div className="studio-top">{info}{elapsed}</div>
            <div className="studio-glass">
              <div className="studio-meter">
                {flow ? <Spectrum active mode="sea" progress={duration ? ms / duration : 1} /> :
                  <div className="studio-progress"><i style={{width:`${duration ? Math.min(100, ms / duration * 100) : 0}%`}} /></div>}
              </div>
              {controls}
            </div>
          </>
        ) : skin === "orbit" ? (
          <>
            <div className="studio-disc">
              <Spectrum active={flow} mode="orbit" />
              <div className="studio-vinyl"><div>{art}</div></div>
            </div>
            {info}
            {controls}
          </>
        ) : (
          <>
            {fileInput}
            <button className="studio-top" title="为当前歌曲导入 LRC" disabled={!song} onClick={() => input.current?.click()}>
              <span className="studio-thumb">{art}</span>{info}<FileMusic size={16} />
            </button>
            {lines.length ? verse :
              <button className="studio-load" disabled={!song} onClick={() => input.current?.click()}>
                {song ? <><Plus size={17} /> 导入 LRC 歌词</> : "播放音乐后导入"}
              </button>}
            <div className="studio-waves"><Spectrum active={flow} mode="mist" /></div>
            <div className="studio-foot">{elapsed}{controls}</div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="w-music" data-flow={flow} data-playing={!!song?.playing} data-empty={!song}
      style={colors}>
      {kind !== "cover" && wave}
      {kind === "lyrics" ? (
        <>
          {fileInput}
          <button className="w-import" disabled={!song} title="为当前歌曲导入 LRC" onClick={() => input.current?.click()}>
            <FileMusic size={14} />
            <span>{song?.title || "同步歌词"}</span>
            {pulse}
          </button>
          {!lines.length ? (
            <button className="w-lyric-empty" disabled={!song} onClick={() => input.current?.click()}>
              {song ? <><Plus size={17}/> 导入 LRC 歌词</> : "播放音乐后导入歌词"}
            </button>
          ) : verse}
        </>
      ) : (
        <>
          <div className="w-art" key={key} aria-hidden>
            {kind === "music" && <div className="w-vinyl"><i /></div>}
            <div className="w-sleeve">
              {song?.cover ? <img src={song.cover} alt="" draggable={false} /> : <div className="w-record"><Music2 /></div>}
            </div>
          </div>
          {kind === "cover" && <div className="w-on-air">{song?.playing ? "播放中" : song ? "已暂停" : "音乐"}{pulse}</div>}
          <div className="w-title">
            {kind === "music" && <div className="w-on-air">{song?.playing ? "播放中" : song ? "已暂停" : "音乐"}{pulse}</div>}
            <b key={`title:${key}`} title={song?.title}>{song?.title || "未在播放"}</b>
            <small key={`artist:${key}`}>{song?.artist || "音乐"}</small>
            {duration > 0 && (
              <div className="w-timeline" key={key}>
                <span>{playbackTime(Math.min(ms, duration))}</span>
                <div><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, ms / duration))})` }} /></div>
                <span>{playbackTime(duration)}</span>
              </div>
            )}
            {controls}
          </div>
        </>
      )}
    </div>
  );
}
