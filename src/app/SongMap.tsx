"use client";
import { memo, useEffect, useRef, useState } from "react";
import {
  ArrowsRightLeftIcon,
  PauseIcon,
  PlayIcon,
} from "@heroicons/react/24/outline";
import { fieldProjection, fieldRenderer } from "@/lib/drawField";
import { inks, songNodes, tracers, type XYZ } from "@/lib/songField";
import type { Track } from "@/lib/tempo";

// Give the first HTML response a picture, even on a slow connection or when
// Canvas is unavailable. The 25 points use the opening pose of the live scene.
const FirstPose = memo(function FirstPose({ tracks }: { tracks: Track[] }) {
  const { project } = fieldProjection(1000, 758, 0, 0.14 * Math.sin(0.5));
  const nodes = songNodes(tracks);
  const lines = tracers(20);
  const path = (points: XYZ[]) =>
    points
      .map((pos, i) => {
        const { x, y } = project(...pos);
        return (i ? "L" : "M") + Math.round(x) + " " + Math.round(y);
      })
      .join("");
  return (
    <svg className="firstPose" viewBox="0 0 1000 758" aria-hidden="true">
      {inks.map((ink, g) => (
        <g key={ink} fill="none" stroke={ink}>
          <path
            d={lines
              .filter((line) => line.g === g)
              .map(({ ps }) => path(ps.filter((_, i) => i % 7 === 0)))
              .join("")}
            opacity="0.34"
          />
          <path
            d={path(nodes.filter((n) => n.g === g).map((n) => n.pos))}
            strokeWidth="2"
            opacity="0.8"
          />
        </g>
      ))}
      {nodes.map(({ pos, g }, i) => {
        const { x, y } = project(...pos);
        return (
          <circle
            key={i}
            cx={Math.round(x)}
            cy={Math.round(y)}
            r="5"
            fill={i === 0 ? "#ff964d" : "#efffff"}
            stroke={inks[g]}
            strokeWidth="3"
          />
        );
      })}
    </svg>
  );
});

export default function SongMap({
  tracks,
  selected,
  pick,
}: {
  tracks: Track[];
  selected: number;
  pick: (i: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const current = useRef(selected);
  const invalidate = useRef<() => void>(() => {});
  const running = useRef(true);
  const [paused, toggle] = useState(false);
  useEffect(() => {
    current.current = selected;
    running.current = !paused;
    invalidate.current();
  }, [selected, paused]);
  useEffect(() => {
    const el = canvas.current!,
      target = pin.current!;
    const scene = fieldRenderer(el, tracks);
    if (!scene) return;
    const compact = matchMedia("(prefers-reduced-motion: reduce)");
    let inside = false,
      started = 0,
      previous = 0,
      timer = 0,
      time = 0;
    let px = 0,
      py = 0,
      yaw = 0,
      pitch = 0,
      drag = 0,
      downX = 0,
      downY = 0,
      from = 0;
    let width = 0,
      height = 0,
      resizePending = true,
      extent = 1,
      progress = 0,
      pinW = 0,
      pinH = 0;
    function sizePin() {
      if (!target.offsetWidth || !target.offsetHeight) return;
      pinW = target.offsetWidth;
      pinH = target.offsetHeight;
      loop();
    }
    function loop() {
      if (!timer && inside && !document.hidden)
        timer = requestAnimationFrame(draw);
    }
    function draw(now: number) {
      timer = 0;
      if (!inside || document.hidden || !width || !height) return;
      const animate = running.current && !compact.matches;
      if (animate && previous && now - previous < 31) {
        loop();
        return;
      }
      const dt = Math.min(0.075, (now - (previous || now)) / 1000);
      previous = now;
      const scroll = compact.matches
        ? 0
        : Math.max(0, Math.min(1, (scrollY / extent - 0.175) / 0.65));
      if (animate) {
        time += dt;
        const gain = 1 - Math.exp(-dt * 6);
        yaw += (px - yaw) * gain;
        pitch += (py - pitch) * gain;
      }
      progress = scroll * scroll * (3 - 2 * scroll);
      const angle =
        0.34 * Math.sin(time * 0.134) + yaw + drag + progress * 0.85;
      const lift = 0.14 * Math.sin(time * 0.23 + 0.5) + pitch + progress * 0.3;
      // Changing a canvas dimension clears its bitmap. Commit both the
      // dimensions and the new projection in one paint, even when paused.
      if (resizePending) {
        scene!.resize(width, height);
        resizePending = false;
      }
      const { x, y, side } = scene!.render(
        time,
        current.current,
        angle,
        lift,
        progress,
      );
      if (!el.hasAttribute("data-ready")) el.setAttribute("data-ready", "");
      const left = Math.min(
        width - pinW - 4,
        Math.max(4, x - (side < 0 ? pinW : 0)),
      );
      const top = Math.min(height - pinH - 4, Math.max(4, y - pinH * 0.5));
      target.style.transform = "translate3d(" + left + "px," + top + "px,0)";
      target.style.opacity = String(1 - progress);
      if (animate) loop();
    }
    const measure = () => {
      const w = el.clientWidth,
        h = el.clientHeight;
      // Hidden containers and some browser resizes briefly report zero.
      // Retain the last valid projection and label until layout settles.
      if (w < 2 || h < 2) return;
      if (width !== w || height !== h) resizePending = true;
      width = w;
      height = h;
      extent =
        el.closest<HTMLElement>("#overview")?.offsetHeight || height || 1;
      loop();
    };
    const visibility = () => {
      cancelAnimationFrame(timer);
      timer = 0;
      previous = 0;
      loop();
    };
    const observer = new IntersectionObserver(([entry]) => {
      inside = entry.isIntersecting;
      visibility();
    });
    const resize = new ResizeObserver(measure);
    const labelSize = new ResizeObserver(sizePin);
    labelSize.observe(target);
    const pointer = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      if (started && el.hasPointerCapture(e.pointerId)) {
        if (Math.abs(e.clientX - downX) > 4) {
          drag = from + ((e.clientX - downX) * 4) / width;
        }
        loop();
      } else if (e.pointerType === "mouse") {
        const rect = el.getBoundingClientRect();
        px = (0.5 - (e.clientX - rect.left) / width) * 0.38;
        py = (0.5 - (e.clientY - rect.top) / height) * 0.35;
      }
    };
    const begin = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return;
      downX = e.clientX;
      downY = e.clientY;
      started = 1;
      from = drag;
      el.setPointerCapture(e.pointerId);
    };
    const finish = (e: PointerEvent) => {
      if (!started || !e.isPrimary) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
        const rect = el.getBoundingClientRect();
        pick(scene.nearest(e.clientX - rect.left, e.clientY - rect.top));
      }
      started = 0;
    };
    const release = () => {
      started = 0;
      px = 0;
      py = 0;
    };
    const keypress = (ev: KeyboardEvent) => {
      if (ev.key === "[" || ev.key === "]") {
        ev.preventDefault();
        drag += ev.key === "[" ? -0.22 : 0.22;
        loop();
      }
    };
    invalidate.current = visibility;
    sizePin();
    el.addEventListener("keydown", keypress);
    measure();
    observer.observe(el);
    resize.observe(el);
    el.addEventListener("pointermove", pointer);
    el.addEventListener("pointerdown", begin);
    el.addEventListener("pointerup", finish);
    el.addEventListener("lostpointercapture", release);
    el.addEventListener("pointerleave", release);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("scroll", loop, { passive: true });
    compact.addEventListener("change", visibility);
    return () => {
      el.removeEventListener("keydown", keypress);
      cancelAnimationFrame(timer);
      observer.disconnect();
      resize.disconnect();
      labelSize.disconnect();
      el.removeEventListener("pointermove", pointer);
      el.removeEventListener("pointerdown", begin);
      el.removeEventListener("pointerup", finish);
      el.removeEventListener("lostpointercapture", release);
      el.removeEventListener("pointerleave", release);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("scroll", loop);
      compact.removeEventListener("change", visibility);
    };
  }, [tracks, pick]);

  return (
    <div className="map">
      <canvas
        ref={canvas}
        role="slider"
        tabIndex={0}
        aria-label={`Explore ${tracks.length} songs grouped by tempo`}
        aria-valuemin={1}
        aria-valuemax={tracks.length}
        aria-valuenow={selected + 1}
        aria-valuetext={
          tracks[selected].name +
          ", " +
          tracks[selected].bpm.toFixed(2) +
          " BPM"
        }
        aria-describedby="map-hint"
        onKeyDown={(e) => {
          const moves: Record<string, number> = {
            ArrowLeft: -1,
            ArrowRight: 1,
            ArrowDown: -1,
            ArrowUp: 1,
            Home: -tracks.length,
            End: tracks.length,
            PageUp: 5,
            PageDown: -5,
          };
          if (Object.hasOwn(moves, e.key)) {
            e.preventDefault();
            pick(
              Math.max(0, Math.min(tracks.length - 1, selected + moves[e.key])),
            );
          }
        }}
      />
      <FirstPose tracks={tracks} />
      <div className="mapData" aria-hidden="true">
        <i />
        Tempo clusters <b>k = 3</b>
      </div>
      <div className="guides" aria-hidden="true" />
      <span id="map-hint" className="sr-only">
        The 25 connected points are songs. Select with arrow keys or tap a
        point. Drag horizontally or use the bracket keys to turn the map. The
        particles illustrate group membership. The chart below shows measured
        tempos.
      </span>
      <div ref={pin} className="pin" aria-hidden="true">
        <span>{tracks[selected].name}</span>
        {tracks[selected].bpm.toFixed(2)} BPM
      </div>
      <span className="turnHint" aria-hidden="true">
        <ArrowsRightLeftIcon /> Drag to rotate
      </span>
      <button
        className="freeze"
        type="button"
        aria-label={paused ? "Resume map motion" : "Pause map motion"}
        onClick={() => toggle(!paused)}
      >
        {paused ? <PlayIcon /> : <PauseIcon />}
      </button>
    </div>
  );
}
