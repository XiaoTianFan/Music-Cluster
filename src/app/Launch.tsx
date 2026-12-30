"use client";
import { useState, useEffect, useImperativeHandle, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  inspectDecoder,
  selectFilm,
  type FilmTier,
  type Orientation,
} from "@/lib/filmSource";
import { partition, type Track } from "@/lib/tempo";
import {
  ArrowUpRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDoubleDownIcon,
  ArrowPathIcon,
  PlayIcon,
  Bars3Icon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import SongMap from "./SongMap";
import type { StudioTrack } from "@/lib/studioProbe";
import StudioExamples from "./StudioExamples";
import { inks } from "@/lib/songField";
import "./launch.css";

const links = [
  ["Overview", "overview"],
  ["Demo", "demo"],
  ["Studios", "studios"],
  ["Launch film", "film"],
];
function Wordmark() {
  return (
    <a className="wordmark" href="#overview">
      <svg width="42" height="32" viewBox="0 0 42 32" fill="none" aria-hidden>
        <path
          d="M3 23L12 7L21 21L30 7L39 23M12 7H30"
          stroke="currentColor"
          strokeWidth="2"
        />
        {[
          [3, 23],
          [12, 7],
          [21, 21],
          [30, 7],
          [39, 23],
        ].map(([x, y]) => (
          <rect
            key={x}
            fill="currentColor"
            x={x - 3}
            y={y - 3}
            width="6"
            height="6"
          />
        ))}
      </svg>
      Music Cluster
    </a>
  );
}
function Tempo({
  tracks,
  selected,
  pick,
}: {
  tracks: Track[];
  selected: number;
  pick: (track: number) => void;
}) {
  const [k, change] = useState(3),
    [active, show] = useState(false);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const groups = partition(tracks, active ? k : 1);
  const member = groups.findIndex((g) => g.includes(tracks[selected]));
  const axis = (x: number) => x - 70;
  const colors = [...inks, "#98f6bb", "#e998f7"];
  const lanes: number[] = [];
  const dots = tracks.map(({ bpm }) => {
    const x = axis(bpm);
    let lane = 0;
    while (lanes[lane] > x - 4.2) lane++;
    lanes[lane] = x;
    const offset = Math.ceil(lane / 2) * (lane % 2 === 1 ? -1 : 1);
    return { x, y: 54 + offset * 9 };
  });
  function inspect(event: React.MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    let best = Infinity;
    let index = selected;
    dots.forEach(({ x, y }, i) => {
      const distance = Math.hypot(
        event.clientX - rect.left - (x * rect.width) / 100,
        event.clientY - rect.top - (y * rect.height) / 100,
      );
      if (distance < best) {
        best = distance;
        index = i;
      }
    });
    pick(index);
  }
  return (
    <section id="demo" className="deck">
      <div className="demoIntro">
        <div className="tag">01 / Live demo</div>
        <h2>
          Group by <br />
          tempo
        </h2>
        <p>
          Find songs with a similar pulse. Group 25 tracks with K-means, change
          the number of groups, or select a dot to inspect a song.
        </p>
        <button className="primary" onClick={() => show(!active)}>
          {active ? "Ungroup songs" : "Group songs"}
          <ArrowUpRightIcon />
        </button>
        <div className="counter">
          <span title="Number of groups">k</span>
          <button
            aria-label="Fewer groups"
            disabled={k <= 2}
            onClick={() => {
              change(k - 1);
              show(true);
            }}
          >
            <ChevronLeftIcon />
          </button>
          {k}
          <button
            aria-label="More groups"
            disabled={k >= 5}
            onClick={() => {
              change(k + 1);
              show(true);
            }}
          >
            <ChevronRightIcon />
          </button>
          <button
            onClick={() => {
              show(false);
              change(3);
              pick(0);
            }}
          >
            <ArrowPathIcon /> Reset
          </button>
        </div>
      </div>
      <div className="chart">
        <div className="reading">
          Tempo distribution <span>N = 25</span>
        </div>
        <div
          className="field"
          role="slider"
          tabIndex={0}
          aria-label="Select a track by tempo"
          aria-valuemin={1}
          aria-valuemax={tracks.length}
          aria-valuenow={selected + 1}
          aria-valuetext={
            tracks[selected].name +
            ", " +
            tracks[selected].bpm.toFixed(2) +
            " BPM" +
            (active ? ", group " + (member + 1) : "")
          }
          onClick={inspect}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            dragStart.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const start = dragStart.current;
            if (
              !start ||
              !e.isPrimary ||
              !e.currentTarget.hasPointerCapture(e.pointerId)
            )
              return;
            // Keep vertical page scrolling available to touch users.
            if (
              e.pointerType === "touch" &&
              Math.abs(e.clientX - start.x) <
                Math.max(6, Math.abs(e.clientY - start.y))
            )
              return;
            inspect(e);
          }}
          onLostPointerCapture={() => {
            dragStart.current = null;
          }}
          onKeyDown={(e) => {
            const move: Record<string, number> = {
              ArrowLeft: -1,
              ArrowDown: -1,
              ArrowRight: 1,
              ArrowUp: 1,
              PageUp: 5,
              PageDown: -5,
              Home: -tracks.length,
              End: tracks.length,
            };
            if (e.key in move) {
              e.preventDefault();
              pick(
                Math.max(
                  0,
                  Math.min(tracks.length - 1, selected + move[e.key]),
                ),
              );
            }
          }}
        >
          {groups.map((g, i) => (
            <div
              className="range"
              key={i}
              style={{
                color: colors[i],
                left: axis(g[0].bpm) - 1 + "%",
                width: axis(g[g.length - 1].bpm) - axis(g[0].bpm) + 2 + "%",
                opacity: active ? 1 : 0,
              }}
            >
              {g.length}
              <span className="zone" aria-hidden="true" />
            </div>
          ))}
          {tracks.map((v, i) => {
            const { x, y } = dots[i];
            const group = groups.findIndex((g) => g.includes(v));
            return (
              <span
                key={i}
                className={selected === i ? "point tracked" : "point"}
                style={{
                  color: active ? colors[group] : inks[1],
                  left: x + "%",
                  top: y + "%",
                }}
              />
            );
          })}
          {[80, 100, 120, 140, 160].map((x) => (
            <small key={x} style={{ left: axis(x) + "%" }}>
              {x}
            </small>
          ))}
        </div>
        <div className="axis">Tempo (BPM)</div>
        <div className="counts" role="status" aria-atomic="true">
          {active
            ? groups.map((g, i) => (
                <span key={i} style={{ color: colors[i] }}>
                  G{i + 1} · {g.length}{" "}
                  <small>{g.length === 1 ? "song" : "songs"}</small>
                </span>
              ))
            : "25 songs · Ungrouped"}
        </div>
        <label>
          Track{" "}
          <select value={selected} onChange={(e) => pick(+e.target.value)}>
            {tracks.map((t, i) => (
              <option key={i} value={i}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <output>
          {tracks[selected].bpm.toFixed(2)} BPM{" "}
          {active && " / Group " + (member + 1)}
        </output>
      </div>
      <small className="note">
        Local demo · Cached BPM (Fast) values only. No audio upload.{" "}
        <a href="#studios">Follow this song in both studios ↓</a>
      </small>
    </section>
  );
}
function Film({ watch }: { watch: React.Ref<() => void> }) {
  const player = useRef<HTMLVideoElement>(null);
  const decoder = useRef<Partial<Record<Orientation, FilmTier>>>({});
  const [portrait, setPortrait] = useState(false);
  const suffix = portrait ? "-portrait.vtt" : ".vtt";
  const captionPath = "/launch/en" + suffix;
  const chinesePath = "/launch/zh-Hans" + suffix;
  const [state, setState] = useState<"idle" | "loading" | "playing" | "error">(
    "idle",
  );
  const cover = state === "idle" || state === "error";
  // The download links also match the cover if playback has not started.
  // After contact the video and its captions keep the same layout.
  useEffect(() => {
    if (!cover) return;
    const media = window.matchMedia("(orientation: portrait)");
    const sync = () => {
      const layout = media.matches ? "portrait" : "landscape";
      setPortrait(media.matches);
      if (!decoder.current[layout]) {
        decoder.current[layout] = "balanced";
        void inspectDecoder(layout).then((tier) => {
          decoder.current[layout] = tier;
        });
      }
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [cover]);
  function play(v: HTMLVideoElement) {
    v.play().catch((reason: DOMException) => {
      if (reason.name !== "AbortError") setState("error");
    });
    requestAnimationFrame(() => v.focus({ preventScroll: true }));
  }
  function launch() {
    const v = player.current!;
    // Some WebKit versions request a source even with preload="none".
    // Pick the layout at contact and keep that source across rotations.
    const orientation = window.matchMedia("(orientation: portrait)").matches
      ? "portrait"
      : "landscape";
    // Each layout positions cues around the moving controls.
    setPortrait(orientation === "portrait");
    v.src = selectFilm(
      orientation,
      state === "error",
      decoder.current[orientation],
    );
    v.controls = true;
    setState("loading");
    play(v);
  }
  // Keep playback inside the Watch gesture for mobile media policies.
  // A second visit resumes the same file, even if the viewport has rotated.
  useImperativeHandle(watch, () => () => {
    const v = player.current!;
    v.scrollIntoView({ block: "center", behavior: "instant" });
    if (cover) launch();
    else play(v);
  });
  useEffect(() => {
    const v = player.current!;
    const observer = new IntersectionObserver(([s]) => {
      if (!s.isIntersecting) v.pause();
    });
    observer.observe(v);
    const hide = () => {
      if (document.hidden) v.pause();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      v.pause();
      observer.disconnect();
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  return (
    <section id="film" className="deck">
      <div className="tag">03 / Transmission</div>
      <h2>Launch film</h2>
      <div className="movie">
        <video
          ref={player}
          controls={!cover}
          playsInline
          preload="none"
          onPlaying={() => setState("playing")}
          onPause={() =>
            setState((current) => (current === "loading" ? "playing" : current))
          }
          tabIndex={cover ? -1 : 0}
          aria-hidden={cover}
          aria-label="Music Cluster launch film"
          onError={() => setState("error")}
        >
          <track
            default
            kind="captions"
            srcLang="en"
            label="English"
            src={captionPath}
          />
          <track
            kind="captions"
            srcLang="zh-Hans"
            label="简体中文"
            src={chinesePath}
          />
        </video>
        {state === "loading" && (
          <span className="filmStatus" role="status">
            Loading film…
          </span>
        )}
        {cover && (
          <button className="poster" type="button" onClick={launch}>
            <picture>
              <source
                media="(orientation: portrait)"
                srcSet="/launch/poster-portrait.jpg"
              />
              <Image
                src="/launch/poster.jpg"
                alt=""
                width={1920}
                height={1080}
                loading="lazy"
                unoptimized
              />
            </picture>
            <span className="primary">
              <PlayIcon /> {state === "error" ? "Try again" : "Play film"}
            </span>
          </button>
        )}
      </div>
      {state === "error" && (
        <p role="alert">
          Playback unavailable. Try a download or read the transcript below.
        </p>
      )}
      <div className="downloads">
        <div>
          Download film
          <a href="/launch/landscape.mp4" download>
            Landscape
          </a>
          <a href="/launch/portrait.mp4" download>
            Portrait
          </a>
        </div>
        <div>
          Captions
          <a href={captionPath} download>
            English
          </a>
          <a href={chinesePath} download lang="zh-Hans">
            简体中文
          </a>
        </div>
      </div>
      <details>
        <summary>Film transcript</summary>
        <p>
          A synth pulses. Follow Autumn Leaves at 76.11 BPM. Group the same 25
          tracks by tempo. Three groups contain 6, 15 and 4 songs. Choose four
          and the split becomes 5, 7, 9 and 4.
        </p>
        <p>
          In Cluster Studio, extract 26 MFCC features per song and standardize
          them. PCA puts each song on a two-dimensional map. Five steps of
          K-means yield groups of 5, 12 and 8 in this run.
        </p>
        <p>
          In Neural Network Studio, drag Autumn Leaves into Slow. Six Slow and
          four Fast labels form the dataset. Train on tempo for 24 epochs. The
          model assigns Autumn Leaves scores of 99.82% Slow and 0.18% Fast. This
          is one training example. The scores do not measure accuracy on new
          songs. The music fades. Open a studio at musicmircluster.com.
        </p>
      </details>
      <a className="primary" href="#studios">
        Choose a studio <ArrowUpRightIcon />
      </a>
    </section>
  );
}
export default function Launch({ tracks }: { tracks: StudioTrack[] }) {
  const [selected, pick] = useState(0),
    [menu, toggle] = useState(false),
    [here, mark] = useState("overview");
  const root = useRef<HTMLElement>(null);
  const [online, setOnline] = useState(true);
  const menuButton = useRef<HTMLButtonElement>(null);
  const watch = useRef<() => void>(null);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menu) return;
    const nav = navigation.current!;
    nav.querySelector("a")?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      const element = event.target as Node;
      if (!nav.contains(element) && !menuButton.current?.contains(element)) {
        toggle(false);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [menu]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    const el = root.current!;
    const sections = links.map(
      ([, id]) => el.querySelector<HTMLElement>("#" + id)!,
    );
    let offsets: number[] = [],
      frame = 0;
    const draw = () => {
      frame = 0;
      if (!el.isConnected || !offsets[1]) return;
      const y = window.scrollY;
      mark(
        links[
          offsets.reduce((a, v, i) => (v <= y + innerHeight * 0.37 ? i : a), 0)
        ][1],
      );
    };
    const measure = () => {
      // A queued ResizeObserver notification can outlive the outgoing route.
      if (!el.isConnected) return;
      offsets = sections.map((section) => section.offsetTop);
      draw();
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    measure();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", scroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <main
      className="launch"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === "Escape" && menu) {
          toggle(false);
          menuButton.current?.focus({ preventScroll: true });
        }
      }}
    >
      <div id="overview">
        <header>
          <Wordmark />
          <nav
            ref={navigation}
            aria-label="Primary"
            className={menu ? "opened" : ""}
            id="navigation"
          >
            {links.map(([name, id]) => (
              <a
                key={id}
                href={"#" + id}
                aria-current={id === here ? "location" : undefined}
                onClick={() => toggle(false)}
              >
                {name}
              </a>
            ))}
          </nav>
          <div className="status" data-offline={!online}>
            System {online ? "online" : "offline"}
          </div>
          <a
            href="https://github.com/XiaoTianFan/Music-Cluster"
            aria-label="GitHub repository"
            className="git"
          >
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.79-.25.79-.56V20.6c-3.24.7-3.92-1.38-3.92-1.38-.53-1.35-1.3-1.7-1.3-1.7-1.06-.73.08-.71.08-.71 1.18.08 1.8 1.21 1.8 1.21 1.04 1.8 2.73 1.28 3.4.98.11-.76.4-1.28.74-1.57-2.59-.29-5.31-1.29-5.31-5.77 0-1.27.45-2.31 1.2-3.13-.12-.3-.52-1.49.12-3.1 0 0 .98-.31 3.2 1.2a11.1 11.1 0 0 1 5.84 0c2.22-1.51 3.2-1.2 3.2-1.2.64 1.61.24 2.8.12 3.1.75.82 1.2 1.86 1.2 3.13 0 4.5-2.73 5.47-5.33 5.76.42.36.8 1.07.8 2.16v3.16c0 .31.2.67.8.56A11.6 11.6 0 0 0 12 .7Z" />
            </svg>
          </a>
          <button
            ref={menuButton}
            className="navToggle"
            aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu}
            aria-controls="navigation"
            onClick={() => toggle(!menu)}
          >
            {menu ? <XMarkIcon /> : <Bars3Icon />}
          </button>
        </header>
        <div className="flight">
          <div className="hero">
            <div className="tag">Music information retrieval</div>
            <h1>
              Music <em>Cluster</em>
            </h1>
            <p>
              Group songs by sound. Train a neural network to recognize your
              labels.
            </p>
            <div className="actions">
              <Link
                className="primary desktop"
                prefetch={false}
                href="/cluster"
              >
                Open Cluster <ArrowUpRightIcon />
              </Link>
              <a className="primary mobile" href="#demo">
                Try demo <ArrowUpRightIcon />
              </a>
              <a
                className="ghost"
                href="#film"
                onClick={(event) => {
                  if (
                    !watch.current ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey ||
                    event.button !== 0
                  )
                    return;
                  event.preventDefault();
                  if (location.hash !== "#film")
                    history.pushState(null, "", "#film");
                  watch.current();
                }}
              >
                <PlayIcon /> Watch film
              </a>
            </div>
          </div>
          <SongMap tracks={tracks} selected={selected} pick={pick} />
        </div>
        <div className="rail">
          <a href="#demo" aria-label="Explore demo">
            <ChevronDoubleDownIcon />
            <span>Explore demo</span>
          </a>
          <div className="ticks" aria-hidden="true">
            {tracks.map((track, i) => (
              <i key={track.name} data-lit={selected === i} />
            ))}
          </div>
          <strong aria-hidden="true">
            Track {String(selected + 1).padStart(2, "0")}{" "}
            <span>/ {tracks.length}</span>
          </strong>
          <output className="sr-only" aria-live="polite">
            Track {selected + 1} of {tracks.length}. {tracks[selected].name},{" "}
            {tracks[selected].bpm.toFixed(2)} BPM.
          </output>
          <button
            aria-label="Previous track"
            onClick={() => pick((selected + tracks.length - 1) % tracks.length)}
          >
            <ChevronLeftIcon />
          </button>
          <button
            aria-label="Next track"
            onClick={() => pick((selected + 1) % tracks.length)}
          >
            <ChevronRightIcon />
          </button>
        </div>
      </div>
      <Tempo tracks={tracks} selected={selected} pick={pick} />
      <section id="studios" className="deck">
        <div className="tag">02 / Workspaces</div>
        <StudioExamples tracks={tracks} selected={selected} pick={pick} />
        <details className="replicate">
          <summary>Repeat the film’s studio runs</summary>
          <h3>Cluster Studio</h3>
          <p>
            Keep all 25 songs and MFCC selected. Extract Features, then Process
            Data with Standardize (Z-score). Choose PCA and 2D, then Reduce
            Dimensions. Initialize Clustering at k = 3 and select Next Step five
            times. Starting centers can vary between runs.
          </p>
          <h3>Neural Network Studio</h3>
          <p>
            <a href="/launch/example.json" download>
              Download the example labels and setup
            </a>{" "}
            for the six slowest and four fastest excerpts. Save your setup and
            trained model before importing. Import Labels &amp; Setup replaces
            labels and resets training. Choose Extract Features, Process Data,
            then Train Automatic.
          </p>
          <p>
            To inspect the same weights,{" "}
            <a href="/launch/example-trained-model.json" download>
              download the model from the film
            </a>{" "}
            and choose Import Trained Model, then Infer Labels. This tempo-only
            model trained on Autumn Leaves.
          </p>
          <h3>Try a track the model hasn’t heard</h3>
          <p>
            <a href="/launch/flight-sample.wav" download>
              Download 16 seconds of the film score
            </a>{" "}
            (WAV, 1.4 MB). In Uploaded Audio Inference, choose the file and
            click Infer Uploaded Audio. Compare the score for Slow with the one
            for Autumn Leaves.
          </p>
        </details>
      </section>
      <Film watch={watch} />
      <footer>
        <Wordmark />
        <a href="#overview">Back to top ↑</a>
      </footer>
    </main>
  );
}
