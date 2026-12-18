import { useLayoutEffect, useRef } from "react";

/** 使用布局坐标，不受面板开合、页面滚动和按下缩放影响。连续切换由 CSS 从当前位置接续。 */
export function ChoiceTrack({ value }: { value: string | number | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const track = ref.current!;
    const host = track.parentElement!;
    const button = host.querySelector<HTMLElement>(':scope > [data-active="true"]');
    track.hidden = !button;
    if (!button) return;
    const sync = () => {
      track.style.translate = `${button.offsetLeft}px ${button.offsetTop}px`;
      track.style.width = `${button.offsetWidth}px`;
      track.style.height = `${button.offsetHeight}px`;
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(host);
    host.querySelectorAll(":scope > button").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [value]);
  return <span ref={ref} className="choice-track" aria-hidden="true" />;
}
