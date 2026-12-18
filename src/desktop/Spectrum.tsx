import { useEffect, useRef } from "react";
import type { MusicStyle } from "../types";
import { api } from "../api";

// 所有可见卡片共用一个请求。直接绘图，避免频谱每帧触发 React 和歌词重排。
const listeners = new Set<(values: number[]) => void>();
let timer = 0;
let pending = false;
async function poll() {
  if (pending || !listeners.size) return;
  pending = true;
  const start = performance.now();
  const values = await api.musicSpectrum().catch(() => null);
  pending = false;
  for (const draw of listeners) draw(values ?? []);
  if (listeners.size) timer = window.setTimeout(poll, values ? Math.max(8, 34 - (performance.now() - start)) : 1500);
}

export function Spectrum({ active, mode = "classic", progress = 1 }: { active: boolean; mode?: MusicStyle; progress?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const played = useRef(progress);
  useEffect(() => { played.current = progress; }, [progress]);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !active) return;
    const levels = new Float32Array(32);
    let width = 0, height = 0;
    const size = new ResizeObserver(([entry]) => {
      const pixel = Math.min(window.devicePixelRatio || 1, 2);
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      canvas.width = Math.round(width * pixel);
      canvas.height = Math.round(height * pixel);
      ctx.setTransform(pixel, 0, 0, pixel, 0, 0);
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, "#ffa88e");
      gradient.addColorStop(.33, "#ffb6ee");
      gradient.addColorStop(.65, "#c6c0ff");
      gradient.addColorStop(1, "#76fff0");
      ctx.fillStyle = gradient;
      ctx.lineCap = "round";
      ctx.strokeStyle = gradient;
    });
    size.observe(canvas);
    const draw = (values: number[]) => {
      if (!width || !height) return;
      ctx.clearRect(0, 0, width, height);
      const count = mode === "orbit" || mode === "mist" ? 32 : Math.max(4, Math.min(32, Math.floor(width / 4)));
      const step = width / count;
      const bar = Math.min(6, step * .64);
      for (let i = 0; i < count; i++) {
        let value = 0;
        for (let j = Math.floor(i*32/count); j < Math.floor((i+1)*32/count); j++)
          value = Math.max(value, values[j] ?? 0);
        const level = value / 255;
        levels[i] += (level - levels[i]) * (level > levels[i] ? .78 : .21);
      }
      if (mode === "orbit") return ring(ctx, levels, width, height);
      if (mode === "mist") return ribbons(ctx, levels, width, height, performance.now() / 1000);
      const boundary = width * Math.max(0, Math.min(played.current, 1));
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const h = 2 + (height - 2) * levels[i];
        ctx.roundRect((i + .5) * step - bar / 2, (height - h) / 2, bar, h, bar / 2);
      }
      if (mode === "sea") {
        ctx.save();
        ctx.clip();
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, boundary, height);
        ctx.fillStyle = "#ffffff70";
        ctx.fillRect(boundary, 0, width - boundary, height);
        ctx.restore();
      } else ctx.fill();
    };
    listeners.add(draw);
    if (listeners.size === 1) void poll();
    return () => {
      size.disconnect();
      listeners.delete(draw);
      if (!listeners.size) clearTimeout(timer);
      ctx.clearRect(0, 0, width, height);
    };
  }, [active, mode]);
  return active ? <canvas className="w-spectrum" ref={ref} aria-hidden /> : null;
}

function ring(ctx: CanvasRenderingContext2D, levels: Float32Array, w: number, h: number) {
  const r = Math.min(w, h) / 2;
  const n = r < 65 ? 64 : 112;
  ctx.lineWidth = Math.max(1.3, r * .023);
  ctx.beginPath();
  for (let j = 0; j < n; j++) {
    const a = 2 * Math.PI * j / n;
    const v = levels[Math.min(31, Math.floor(Math.abs(j * 2 / n - 1) * 32))];
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    const reach = .74 + v * .22;
    ctx.moveTo(w / 2 + .70*x, h / 2 + .70*y);
    ctx.lineTo(w / 2 + reach*x, h / 2 + reach*y);
    if (j % 3 === 0) {
      ctx.moveTo(w / 2 + (reach+.035)*x, h / 2 + (reach+.035)*y);
      ctx.lineTo(w / 2 + (reach+.036)*x, h / 2 + (reach+.036)*y);
    }
  }
  ctx.stroke();
}

function ribbons(ctx: CanvasRenderingContext2D, levels: Float32Array, w: number, h: number, time: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let j = 0; j < 20; j++) {
    const t = time*1.8 + j*.069;
    const amplitude = levels[Math.floor(j*1.6)] * .16;
    ctx.strokeStyle = `hsla(${194+6*j} 96% 76% / ${j%7 === 0 ? .43 : .17})`;
    ctx.lineWidth = j%7 === 0 ? 1.6 : .9;
    ctx.beginPath();
    for (let a = 0; a <= 96; a++) {
      const u = a / 96;
      const y = .5 + Math.sin(u*7+t)*.17 + Math.cos(u*10-t*.9+j*.075)*.13 + Math.sin(u*12-t+j*.25)*amplitude;
      ctx.lineTo(u*w, y*h);
    }
    ctx.stroke();
  }
  ctx.restore();
}
