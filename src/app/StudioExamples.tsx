"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
} from "@heroicons/react/24/outline";
import type { StudioTrack } from "@/lib/studioProbe";

const centers = ["#43baff", "#ff9353", "#52d89a"];
const role: Record<string, string> = {
  train: "Training song",
  validation: "Validation song",
  unlabeled: "Unlabeled song",
};
const percent = (x: number) => (x * 100).toFixed(2) + "%";
const rounded = (x: number) => Math.round(x * 100) / 100;
const corners = "M-15 -7V-15H-7 M7 -15H15V-7 M15 7V15H7 M-7 15H-15V7";

function Grid() {
  return (
    <path
      d="M0 20H500 M0 70H500 M0 120H500 M0 170H500 M0 220H500 M50 0V240 M150 0V240 M250 0V240 M350 0V240 M450 0V240"
      stroke="#254051"
      strokeDasharray="2 5"
      strokeWidth="1"
      fill="none"
    />
  );
}

type Selection = {
  tracks: StudioTrack[];
  selected: number;
  pick: (i: number) => void;
};

function project({ x, y, group }: StudioTrack) {
  return {
    x: rounded(20 + (460 * (x + 7)) / 12),
    y: rounded(10 + (220 * (5.5 - y)) / 11),
    group,
  };
}

function Projection({
  tracks,
  selected,
  pick,
  overlap,
}: Selection & { overlap: number }) {
  // Exact PCA coordinates from the studio worker. The axes use the same
  // extents as the film. The centroid is the mean of its final assignments.
  const points = tracks.map(project);
  const target = points[selected];

  function locate(event: React.MouseEvent<SVGSVGElement>) {
    const plane = event.currentTarget.getScreenCTM();
    if (!plane) return;
    const tap = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      plane.inverse(),
    );
    const hit = points
      .map(({ x, y }, i) => ({ i, d: Math.hypot(x - tap.x, y - tap.y) }))
      .sort((a, b) => a.d - b.d);
    // Two points nearly coincide. A second tap on the same dot reaches the
    // other recording without displacing either measured PCA coordinate.
    pick(hit[0].i === selected && overlap >= 0 ? overlap : hit[0].i);
  }
  function move(event: React.KeyboardEvent<SVGSVGElement>) {
    const keys: Record<string, number> = {
      Home: 0,
      End: points.length - 1,
      ArrowLeft: selected - 1,
      ArrowUp: selected - 1,
      ArrowRight: selected + 1,
      ArrowDown: selected + 1,
    };
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      pick(Math.max(0, Math.min(points.length - 1, keys[event.key])));
    }
  }
  return (
    <svg
      className="model scatter"
      viewBox="0 0 500 240"
      role="listbox"
      tabIndex={0}
      aria-label="Choose a song in the timbre plot, ordered by tempo"
      aria-activedescendant={"timbre-" + selected}
      aria-describedby="plot-tip"
      onKeyDown={move}
      onClick={locate}
    >
      <Grid />
      <path
        d="M0 120H500 M288.33 0V240"
        stroke="#345366"
        strokeWidth="1"
        fill="none"
      />
      {centers.map((color, i) => {
        const group = points.filter((p) => p.group === i + 1);
        const cx = rounded(
          group.reduce((acc, p) => acc + p.x, 0) / group.length,
        );
        const cy = rounded(
          group.reduce((acc, p) => acc + p.y, 0) / group.length,
        );
        return (
          <g key={color} stroke={color} fill={color}>
            {group.map(({ x, y }, j) => (
              <path
                className="trace"
                pathLength={1}
                key={j}
                d={"M" + cx + " " + cy + "L" + x + " " + y}
                opacity={target.group === i + 1 ? 0.85 : 0.38}
                fill="none"
              />
            ))}
            <rect
              x={cx - 6}
              y={cy - 6}
              width="12"
              height="12"
              transform={"rotate(45 " + cx + " " + cy + ")"}
              fill="#020d17"
              strokeWidth="2.5"
            />
          </g>
        );
      })}
      {points.map(({ x, y, group }, i) => (
        <circle
          key={i}
          role="option"
          id={"timbre-" + i}
          aria-selected={selected === i}
          aria-label={tracks[i].name + ", group " + group}
          cx={x}
          cy={y}
          r={selected === i ? 6 : 4.6}
          fill={centers[group - 1]}
          opacity={target.group === group ? 1 : 0.72}
        >
          <title>{tracks[i].name}</title>
        </circle>
      ))}
      <g
        className="probe"
        style={{
          transform: "translate(" + target.x + "px," + target.y + "px)",
        }}
      >
        <path d={corners} stroke="#ffae64" fill="none" strokeWidth="2.5" />
        <circle r={3} fill="white" />
      </g>
    </svg>
  );
}

function Network({ song }: { song: StudioTrack }) {
  // Hidden rects encode the eight ReLU values on a shared monotonic scale.
  const outputs = [
    { score: song.slow, y: 61, tint: "#b6b1ff", label: "Slow" },
    { score: song.fast, y: 179, tint: "#ff945c", label: "Fast" },
  ];
  return (
    <svg className="model" viewBox="0 0 500 240" aria-hidden="true">
      <Grid />
      {song.hidden.map((response, i) => {
        const y = 15 + 30 * i;
        const value = response / (1 + response);
        return (
          <g key={i} stroke="#23dce8" fill="none">
            <path
              className="trace"
              pathLength={1}
              d={"M45 120L215 " + y}
              opacity={0.2 + 0.78 * value}
              strokeWidth={1.4 + 1.8 * value}
            />
            {outputs.map(({ score, y: end, tint }) => (
              <path
                className="trace"
                pathLength={1}
                key={end}
                d={"M215 " + y + "L390 " + end}
                stroke={tint}
                strokeWidth={1.4 + 2 * score * value}
                opacity={0.15 + 0.84 * value}
              />
            ))}
            <rect
              className="unit"
              x={205}
              y={y - 8}
              width="20"
              height="16"
              fill="#061923"
            />
            <rect
              className="unit"
              x={208}
              y={y - 5}
              width={14}
              height={10}
              stroke="none"
              fill="#23dce8"
              fillOpacity={value}
            />
          </g>
        );
      })}
      <g transform="translate(45 120)">
        <path d={corners} stroke="#ffae64" fill="none" strokeWidth="2.5" />
        <rect x="-7" y="-7" width="14" height="14" fill="#24dcea" />
        <text fill="#c6ebfa" y="49" textAnchor="middle">
          BPM
        </text>
      </g>
      {outputs.map(({ score, y, tint, label }) => (
        <g key={label} transform={"translate(390 " + y + ")"}>
          <rect
            x="-17"
            y="-17"
            width="34"
            height="34"
            fill="#061520"
            stroke={tint}
            strokeWidth="2"
          />
          <rect
            className="unit"
            x="-12"
            y="-12"
            width="24"
            height="24"
            fill={tint}
            fillOpacity={score}
          />
          <text x="30" y="8" fill={tint}>
            {label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function usePaths() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const diagrams = Array.from(node.querySelectorAll<SVGSVGElement>(".model"));
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let offsets: number[] = [],
      heights: number[] = [],
      frame = 0;
    function paint() {
      frame = 0;
      if (document.hidden) return;
      diagrams.forEach((diagram, i) => {
        const entered =
          (scrollY + innerHeight - offsets[i]) / Math.max(heights[i], 1);
        const t = reduce.matches
          ? 1
          : Math.min(1, Math.max(0, (entered - 0.175) / 0.65));
        diagram.style.setProperty(
          "--remaining",
          String(1 - t * t * (3 - 2 * t)),
        );
      });
    }
    function measure() {
      const boxes = diagrams.map((d) => d.getBoundingClientRect());
      offsets = boxes.map((d) => d.top + scrollY);
      heights = boxes.map((d) => d.height);
      request();
    }
    function request() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(paint);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(node.closest("main")!);
    diagrams.forEach((d) => observer.observe(d));
    measure();
    window.addEventListener("scroll", request, { passive: true });
    document.addEventListener("visibilitychange", request);
    reduce.addEventListener("change", request);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", request);
      document.removeEventListener("visibilitychange", request);
      reduce.removeEventListener("change", request);
      cancelAnimationFrame(frame);
    };
  }, []);
  return ref;
}

export default function StudioExamples({ tracks, selected, pick }: Selection) {
  const song = tracks[selected];
  const count = tracks.filter((track) => track.group === song.group).length;
  const target = project(song);
  const overlap = tracks
    .map(project)
    .findIndex(
      ({ x, y }, i) =>
        i !== selected && Math.hypot(x - target.x, y - target.y) < 9,
    );
  const ref = usePaths();
  return (
    <div className="studies" ref={ref}>
      <h2>Studios</h2>
      <div className="inspect">
        <div>
          <span>
            {String(selected + 1).padStart(2, "0")} / {tracks.length}{" "}
            &nbsp;·&nbsp; {song.bpm.toFixed(2)} BPM
          </span>
          <strong title={song.name}>{song.name}</strong>
        </div>
        <button
          type="button"
          aria-label="Previous studio track"
          onClick={() => pick((selected + tracks.length - 1) % tracks.length)}
        >
          <ChevronLeftIcon />
        </button>
        <button
          type="button"
          aria-label="Next studio track"
          onClick={() => pick((selected + 1) % tracks.length)}
        >
          <ChevronRightIcon />
        </button>
      </div>
      <div className="sr-only" role="status" aria-atomic="true">
        {song.name}. Timbre group {song.group}, {count} songs. Tempo model. Slow{" "}
        {percent(song.slow)}, Fast {percent(song.fast)}. {role[song.split]}.
      </div>
      <div className="bays">
        <article>
          <h3>Cluster Studio</h3>
          <div className="runSource">
            MFCC / PCA <span>Iteration 5</span>
          </div>
          <Projection
            tracks={tracks}
            selected={selected}
            pick={pick}
            overlap={overlap}
          />
          <div className="readout" data-mfcc={song.group}>
            <b style={{ color: centers[song.group - 1] }}>Group {song.group}</b>
            <span>
              {count} of {tracks.length} songs
            </span>
          </div>
          <p id="plot-tip">
            {overlap < 0 ? (
              "Pick a dot to follow a song. In the studio, choose which features K‑means uses."
            ) : (
              <>
                Two songs overlap here,{" "}
                {Math.abs(song.bpm - tracks[overlap].bpm).toFixed(2)} BPM apart.
                Pick the same dot again to switch.
              </>
            )}
          </p>
          <div>
            <Link className="ghost" prefetch={false} href="/cluster">
              <span className="desktop">Open studio</span>
              <span className="mobile">Studio info</span>
              <ArrowUpRightIcon />
            </Link>
            <small>Desktop only</small>
          </div>
        </article>
        <article>
          <h3>Neural Network Studio</h3>
          <div className="runSource">
            BPM only <span>{role[song.split]}</span>
          </div>
          <Network song={song} />
          <div className="readout scores">
            <b>Slow {percent(song.slow)}</b>
            <b>Fast {percent(song.fast)}</b>
            <i style={{ transform: "scaleX(" + song.slow + ")" }} />
          </div>
          <p>
            Label songs, train a neural network and test your model on new
            audio.
          </p>
          <div>
            <Link className="ghost" prefetch={false} href="/ann">
              Open studio <ArrowUpRightIcon />
            </Link>
            <small>Mobile + desktop</small>
          </div>
        </article>
      </div>
      <small className="note">
        Two saved runs from the film. The cluster plot groups songs by timbre.
        Slow and Fast are the tempo model’s scores for the selected song.
      </small>
    </div>
  );
}
