"use client";

import { useState, useEffect, useImperativeHandle, useRef } from "react";
import Image from "next/image";
import {
  ArrowUpRightIcon,
  PlayIcon,
  SpeakerWaveIcon,
} from "@heroicons/react/24/outline";
import { FilmSession, prepareFilm, type FilmStatus } from "@/lib/filmPlayer";
import { masterRoot } from "@/lib/filmSource";

export default function Film({ watch }: { watch: React.Ref<() => void> }) {
  const player = useRef<HTMLVideoElement>(null);
  const session = useRef<FilmSession | null>(null);
  const [portrait, setPortrait] = useState(false);
  const [status, setStatus] = useState<FilmStatus>({ phase: "idle" });
  const { phase, mode, resolution, silent } = status;
  const cover = phase === "idle" || phase === "failed";
  const layout = portrait ? "portrait" : "landscape";
  const suffix = portrait ? "-portrait.vtt" : ".vtt";
  const captionPath = "/launch/en" + suffix;
  const chinesePath = "/launch/zh-Hans" + suffix;
  const direct = "/launch/lite-" + layout + ".mp4";

  // Pick the composition and cue positions at contact, then lock them through
  // quality changes, fullscreen, orientation changes, seeks and replays.
  useEffect(() => {
    if (!cover) return;
    const media = window.matchMedia("(orientation: portrait)");
    const sync = () => setPortrait(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [cover]);

  function play() {
    const v = player.current!;
    // A tap on a partially visible poster also needs the bottom control bar.
    // A direct #film visit already shows the player, so leave it still.
    const rect = v.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      v.scrollIntoView({ block: "center", behavior: "instant" });
    }
    if (cover) {
      session.current?.destroy();
      const vertical = window.matchMedia("(orientation: portrait)").matches;
      setPortrait(vertical);
      v.playsInline = true;
      v.controls = true;
      v.muted = false;
      v.preload = "auto";
      // A direct hero tap should put the first motion segment ahead of a large still.
      const image = v.parentElement?.querySelector("img");
      if (image?.complete && image.naturalWidth) v.poster = image.currentSrc;
      else v.removeAttribute("poster");
      session.current = new FilmSession(
        v,
        vertical ? "portrait" : "landscape",
        setStatus,
      );
    }
    // No deferred effect, await or render between a real tap and Apple playback.
    session.current?.play();
    requestAnimationFrame(() => v.focus({ preventScroll: true }));
  }

  useImperativeHandle(watch, () => play);

  useEffect(() => {
    const v = player.current!;
    prepareFilm(v);
    const fullscreen = () =>
      document.fullscreenElement ||
      (v as HTMLVideoElement & { webkitDisplayingFullscreen?: boolean })
        .webkitDisplayingFullscreen;
    // The controls sit at the bottom of the video. Keep them in view when
    // rotation reflows the sections above a playing film. Never move a
    // visitor who has paused the movie or scrolled away to another section.
    const orientation = window.matchMedia("(orientation: portrait)");
    const rotate = () => {
      if (v.paused || v.ended || document.hidden || fullscreen()) return;
      // WebKit can deliver the orientation event after a visitor has gone
      // back to the top, before IntersectionObserver has paused the movie.
      // A reflow by itself can move the film past the viewport on a tablet,
      // so check for the return to the opening section as well.
      const overview = document.getElementById("overview");
      if (
        overview &&
        overview.getBoundingClientRect().bottom > 0 &&
        v.getBoundingClientRect().top >= window.innerHeight
      ) {
        session.current?.pause();
        return;
      }
      v.scrollIntoView({ block: "center", behavior: "instant" });
    };
    orientation.addEventListener("change", rotate);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting || fullscreen()) return;
      // Discard stale observations queued before a "Watch film" jump.
      const rect = v.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight)
        session.current?.pause();
    });
    observer.observe(v);
    const hide = (event: Event) => {
      if (event.type === "pagehide" || document.hidden)
        session.current?.pause();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", hide);
    return () => {
      orientation.removeEventListener("change", rotate);
      observer.disconnect();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", hide);
      session.current?.destroy();
      session.current = null;
    };
  }, []);

  return (
    <div className="deck">
      <div className="tag">03 / Transmission</div>
      <h2 id="film-heading">Launch film</h2>
      <section id="film" aria-labelledby="film-heading">
        <div className="movie">
          <video
            ref={player}
            controls={!cover}
            playsInline
            preload="none"
            tabIndex={cover ? -1 : 0}
            aria-hidden={cover}
            aria-label="Music Cluster launch film"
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
          {phase === "loading" && (
            <span className="filmStatus" role="status">
              Loading film…
            </span>
          )}
          {phase === "blocked" && (
            <button type="button" className="primary filmContinue" onClick={play}>
              <PlayIcon /> Tap to play
            </button>
          )}
          {phase === "ready" && silent && (
            <button
              type="button"
              className="ghost filmSound"
              onClick={() => session.current?.enableSound()}
            >
              <SpeakerWaveIcon /> Turn sound on
            </button>
          )}
          {cover && (
            <button className="poster" type="button" onClick={play}>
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
                  fetchPriority="low"
                  unoptimized
                />
              </picture>
              <span className="primary">
                <PlayIcon /> {phase === "failed" ? "Try again" : "Play film"}
              </span>
            </button>
          )}
        </div>
        <div className="playerMeta">
          {phase === "failed" ? (
            <span role="alert">
              The film couldn’t load. Retry or open the MP4.
            </span>
          ) : (
            <span>
              {cover
                ? "00:48"
                : mode === "mp4"
                  ? "MP4"
                  : mode === "webm"
                    ? "WebM"
                    : "Auto"}
              {!cover && resolution ? " · " + resolution + "p" : ""}
            </span>
          )}
          <a href={direct}>
            Open MP4 <ArrowUpRightIcon />
          </a>
        </div>
        <div className="downloads">
          <div>
            <span>Download film</span>
            <a href="/launch/landscape.mp4" download>
              Landscape
            </a>
            <a href="/launch/portrait.mp4" download>
              Portrait
            </a>
          </div>
          <div>
            <span>Captions</span>
            <a href={captionPath} download>
              English
            </a>
            <a href={chinesePath} download lang="zh-Hans">
              简体中文
            </a>
          </div>
          <div>
            <span>60 fps masters</span>
            <a href={masterRoot + "/music-cluster-landscape.mp4"} download>
              Landscape <span>200 MB</span>
            </a>
            <a href={masterRoot + "/music-cluster-portrait.mp4"} download>
              Portrait <span>176 MB</span>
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
    </div>
  );
}
