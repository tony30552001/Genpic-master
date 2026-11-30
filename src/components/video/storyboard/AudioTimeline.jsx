import React, { useMemo, useRef, useState } from "react";
import { audioTimeline, bgmEnvelope, BGM_VOLUMES } from "@/lib/videoStoryboard";
import { cn } from "@/lib/utils";

const MAX_LEVEL = BGM_VOLUMES.at(-1).level;
const WIDTH = 1000;
const HEIGHT = 40;

const clock = (seconds) => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const percent = (value, total) => `${(value / total) * 100}%`;

const envelopePath = (points, total) => {
  const line = points.map(([t, gain]) => `${(t / total) * WIDTH},${HEIGHT - gain * (HEIGHT - 2)}`);
  return { area: `M0,${HEIGHT} L${line.join(" L")} L${WIDTH},${HEIGHT} Z`, line: `M${line.join(" L")}` };
};

/**
 * Film-length view of the soundtrack: narration blocks over the music's gain
 * envelope (scaled by `level`, omitted when there is no music). Each shot is a
 * button that jumps to its card; on touch, dragging scrubs across shots first.
 */
export default function AudioTimeline({ shots, level = null, onJump }) {
  const timeline = useMemo(() => audioTimeline(shots), [shots]);
  const total = timeline.reduce((sum, entry) => sum + entry.seconds, 0);
  const envelope = useMemo(() => envelopePath(bgmEnvelope(timeline), total || 1), [timeline, total]);
  const [hovered, setHovered] = useState(null);
  const [picked, setPicked] = useState(null);
  const scrubbing = useRef(false);
  const lane = useRef(null);
  if (!total) return null;

  const step = total > 60 ? 20 : 5;
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, index) => index * step);
  const shown = hovered ?? picked;
  const detail = shown == null ? null : timeline[shown];

  const shotAt = (clientX) => {
    const rect = lane.current.getBoundingClientRect();
    const t = Math.min(total - 0.001, Math.max(0, ((clientX - rect.left) / rect.width) * total));
    return timeline.findIndex((entry) => t >= entry.start && t < entry.start + entry.seconds);
  };

  return (
    <div className="space-y-1">
      <div className="relative h-3.5 text-[10px] tabular-nums text-muted-foreground" aria-hidden="true">
        {ticks.map((tick) => (
          <span
            key={tick}
            className={cn("absolute top-0", tick > 0 && "-translate-x-1/2", tick === total && "-translate-x-full")}
            style={{ left: percent(tick, total) }}
          >
            {clock(tick)}
          </span>
        ))}
      </div>
      <div
        ref={lane}
        className="relative h-16 touch-pan-y overflow-hidden rounded-xl bg-muted/60"
        onPointerDown={(event) => {
          if (event.pointerType === "mouse") return;
          scrubbing.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          setPicked(shotAt(event.clientX));
        }}
        onPointerMove={(event) => {
          if (scrubbing.current) setPicked(shotAt(event.clientX));
        }}
        onPointerUp={() => { scrubbing.current = false; }}
        onPointerCancel={() => { scrubbing.current = false; }}
        onMouseLeave={() => setHovered(null)}
      >
        {level != null && (
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
            className="absolute inset-x-0 bottom-0 h-11 w-full"
            aria-hidden="true"
          >
            <g
              className="transition-transform duration-(--motion-enter) ease-emphasized"
              style={{ transform: `scaleY(${level / MAX_LEVEL})`, transformOrigin: "50% 100%", transformBox: "view-box" }}
            >
              <path d={envelope.area} className="fill-primary/15" />
              <path d={envelope.line} fill="none" strokeWidth="1.5" vectorEffect="non-scaling-stroke" className="stroke-primary/70" />
            </g>
          </svg>
        )}
        {timeline.map((entry) => entry.speech && (
          <span
            key={entry.id}
            className="absolute top-2 h-3 rounded-full bg-primary/35"
            style={{ left: percent(entry.speech[0], total), width: percent(entry.speech[1] - entry.speech[0], total) }}
            aria-hidden="true"
          />
        ))}
        {timeline.map((entry, index) => (
          <button
            key={entry.id}
            type="button"
            className={cn(
              "absolute inset-y-0 border-border/80 transition-colors duration-(--motion-exit) ease-exit hover:bg-foreground/5 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              index > 0 && "border-l",
              picked === index && "bg-primary/10"
            )}
            style={{ left: percent(entry.start, total), width: percent(entry.seconds, total) }}
            onMouseEnter={() => setHovered(index)}
            onFocus={() => setHovered(index)}
            onBlur={() => setHovered(null)}
            onClick={() => onJump(entry.id)}
            aria-label={`前往第 ${index + 1} 幕（${clock(entry.start)}–${clock(entry.start + entry.seconds)}）`}
          />
        ))}
      </div>
      <div className="flex min-h-7 items-center gap-2 text-[11px] text-muted-foreground">
        <p className="min-w-0 flex-1 truncate" aria-live="polite">
          {detail
            ? `第 ${shown + 1} 幕 · ${clock(detail.start)}–${clock(detail.start + detail.seconds)} · ${detail.narration ? `旁白「${detail.narration}」` : "無旁白"}`
            : level != null
              ? "淡色區塊是旁白，曲線是配樂音量；旁白時配樂會自動壓低。"
              : "淡色區塊是旁白；點選任一段可前往該幕。"}
        </p>
        {picked != null && hovered == null && (
          <button
            type="button"
            className="shrink-0 rounded-full px-2 py-1 font-semibold text-primary press-feedback focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onJump(timeline[picked].id)}
          >
            前往第 {picked + 1} 幕
          </button>
        )}
      </div>
    </div>
  );
}
