import type Hls from "hls.js";
import { DecodeLimit } from "./filmQuality";
import {
  adaptiveStart,
  capabilities,
  filmSources,
  type FilmSource,
  type Orientation,
} from "./filmSource";

type Engine = typeof Hls;
type Phase = "idle" | "loading" | "ready" | "blocked" | "failed";

export type FilmStatus = {
  phase: Phase;
  mode?: FilmSource["mode"];
  resolution?: number;
  silent?: boolean;
};

let library: Promise<Engine | null> | undefined;
let installed: Engine | undefined;

function loadEngine() {
  return (library ??= import("hls.js/light")
    .then(({ default: Hls }) => {
      installed = Hls;
      return Hls;
    })
    .catch(() => {
      // A blocked or stale JS chunk must not block the MP4.
      library = undefined;
      return null;
    }));
}

// Warm only the JS decoder adapter. No video bytes are requested here.
// Safari never needs this code or a MediaSource object.
export function prepareFilm(video: HTMLVideoElement) {
  const caps = capabilities(video);
  if (caps.mse && !caps.preferNative) void loadEngine();
}

// A single element owns the playback grant, captions, controls and clock. HLS
// changes renditions inside that clock, never by replacing the video URL.
export class FilmSession {
  private readonly sources: FilmSource[];
  private source = -1;
  private generation = 0;
  private hls: Hls | null = null;
  private timer?: number;
  private position = 0;
  private restoreTime = false;
  private phase: Phase = "idle";
  private needsSound = false;
  private wanted = true;
  private started = false;
  private attached = false;
  private closed = false;
  private readonly decoder = new DecodeLimit();
  private hints: HTMLLinkElement[] = [];

  constructor(
    private readonly video: HTMLVideoElement,
    layout: Orientation,
    private readonly report: (status: FilmStatus) => void,
  ) {
    this.sources = filmSources(layout, capabilities(video));
    for (const event of Object.keys(this.handlers)) {
      video.addEventListener(event, this.handlers[event]);
    }
  }

  private handlers: Record<string, EventListener> = {
    error: (event) => {
      // In particular, a subtitle track is not a failed movie.
      if (event.target === this.video && this.video.error && this.attached)
        this.fallback();
    },
    loadedmetadata: () => {
      if (
        this.restoreTime &&
        this.position &&
        this.video.duration > this.position
      ) {
        this.video.currentTime = this.position;
      }
      this.restoreTime = false;
    },
    seeking: () => {
      this.decoder.reset();
      if (this.attached && !this.restoreTime)
        this.position = this.video.currentTime;
      // A real seek changes the target and may require a fresh buffer.
      if (this.timer !== undefined) {
        this.cancelWait();
        this.waitForData();
      }
    },
    timeupdate: () => {
      if (!this.restoreTime && this.attached && this.video.readyState >= 1) {
        this.position = this.video.currentTime;
      }
    },
    resize: () => {
      if (this.attached && this.phase === "ready") this.publish("ready");
    },
    volumechange: () => {
      if (!this.video.muted && this.needsSound) {
        this.needsSound = false;
        this.publish(this.phase);
      }
    },
    playing: () => {
      if (!this.attached || this.video.paused || this.video.error) return;
      this.started = true;
      this.wanted = true;
      this.publish("ready");
    },
    play: () => {
      if (this.attached && !this.video.paused) {
        this.wanted = true;
        if (this.video.readyState < 3) this.waitForData();
      }
    },
    waiting: () => {
      if (this.wanted && !this.video.paused) this.waitForData();
    },
    pause: () => {
      if (
        this.video.paused &&
        !this.video.error &&
        this.attached &&
        this.phase !== "blocked" &&
        this.phase !== "failed"
      ) {
        this.wanted = false;
        this.publish("ready");
      }
    },
    ended: () => {
      this.position = 0;
      this.wanted = false;
      this.publish("ready");
    },
  };

  private publish(phase: Phase) {
    if (this.closed) return;
    this.phase = phase;
    if (phase !== "loading") this.cancelWait();
    const { videoWidth, videoHeight } = this.video;
    this.report({
      phase,
      mode: this.sources[this.source]?.mode,
      resolution: Math.min(videoWidth, videoHeight) || undefined,
      silent: this.needsSound && this.video.muted,
    });
  }

  private cancelWait() {
    window.clearTimeout(this.timer);
    this.timer = undefined;
  }

  // Native HLS hides individual segment failures. Allow time for the initial
  // manifest and decoder, but only a couple of missing segments mid-film.
  // Repeated waiting events must not restart the same deadline.
  private waitForData() {
    if (this.closed || !this.wanted || this.timer !== undefined) return;
    this.publish("loading");
    const at = this.video.currentTime;
    const mode = this.sources[this.source]?.mode;
    const streaming = mode === "native" || mode === "adaptive";
    const budget = this.started && !this.video.seeking ? 2400 : 6500;
    this.timer = window.setTimeout(() => {
      this.cancelWait();
      if (this.closed || !this.wanted || this.phase !== "loading") return;
      if (this.video.currentTime > at + 0.2 && !this.video.paused) {
        if (this.video.readyState >= 3) this.publish("ready");
        else this.waitForData();
      } else {
        this.fallback();
      }
    }, streaming ? budget : 10000);
  }

  private tryPlay() {
    const video = this.video;
    const token = this.generation;
    if (!this.wanted || !this.attached || this.closed) return;
    const rejected = (error: DOMException) => {
      if (this.closed || token !== this.generation || !this.wanted) return;
      if (error.name === "NotAllowedError") {
        // Mobile policy can allow an inline muted start while refusing audio.
        // If neither is allowed, keep the loaded source for another real tap.
        if (!video.muted) {
          this.needsSound = true;
          video.muted = true;
          this.tryPlay();
        } else {
          this.wanted = false;
          this.publish("blocked");
        }
      } else if (error.name === "AbortError" && !video.error) {
        if (video.paused) {
          this.wanted = false;
          this.publish(this.position > 0 ? "ready" : "blocked");
        }
      } else {
        this.fallback();
      }
    };
    try {
      video.play()?.catch(rejected);
    } catch (error) {
      rejected(error as DOMException);
    }
  }

  private removeHints() {
    for (const hint of this.hints) hint.remove();
    this.hints.length = 0;
  }

  private adapt(Engine: Engine | null, url: string, token: number) {
    if (token !== this.generation || this.closed) return;
    if (!Engine?.isSupported()) return this.fallback();
    try {
      // At contact, start the first small segment alongside the playlists.
      // Avoid making a high-latency connection wait for three round trips.
      const start = adaptiveStart(url, navigator.vendor);
      for (const href of start.preload) {
        const link = document.createElement("link");
        link.rel = "preload";
        link.as = "fetch";
        link.crossOrigin = "anonymous";
        link.href = href;
        document.head.appendChild(link);
        this.hints.push(link);
      }
      const hls = new Engine({
        startLevel: start.level,
        testBandwidth: false,
        lowLatencyMode: false,
        capLevelToPlayerSize: true,
        // The built-in FPS restriction lasts for the whole manifest. Use
        // a reversible limit on future requests instead of flushing frames.
        capLevelOnFPSDrop: false,
        abrEwmaFastVoD: 0.65,
        abrEwmaSlowVoD: 1.5,
        abrBandWidthFactor: 0.85,
        abrBandWidthUpFactor: 0.68,
        maxBufferLength: 6,
        maxMaxBufferLength: 7,
        backBufferLength: 18,
        // Already fragmented MP4. There is no MPEG-TS work to offload.
        enableWorker: false,
        manifestLoadPolicy: {
          default: {
            maxTimeToFirstByteMs: 3000,
            maxLoadTimeMs: 5000,
            timeoutRetry: null,
            errorRetry: null,
          },
        },
      });
      this.hls = hls;
      let failedRequests = 0;
      // One second of data can disappear while the next variant's playlist
      // and decoder configuration are fetched. Build a small reserve before
      // spending it on an upgrade. nextAutoLevel affects one request only.
      hls.on(Engine.Events.FRAG_LOADED, (_, { frag }) => {
        if (
          this.hls !== hls ||
          frag.type !== "main" ||
          typeof frag.sn !== "number"
        )
          return;
        failedRequests = 0;
        this.removeHints();
        const v = this.video;
        const limit = this.decoder.measure(
          hls.currentLevel,
          !v.paused && !v.seeking ? v.getVideoPlaybackQuality?.() : undefined,
        );
        if (frag.level <= 1 && frag.end - v.currentTime < 2.5) {
          const { start, end } = frag.stats.loading;
          hls.nextAutoLevel = Math.min(
            limit,
            end - start > 800 ? 0 : frag.level,
          );
        } else if (limit < Infinity && hls.nextAutoLevel > limit) {
          hls.nextAutoLevel = limit;
        }
      });
      hls.on(Engine.Events.ERROR, (_, data) => {
        if (this.hls !== hls || token !== this.generation) return;
        if (data.fatal) return this.fallback();
        // Allow retries and quality changes after a transient failure. If
        // consecutive requests fail without delivering a media segment,
        // recover from the independent MP4 before draining the buffer.
        const errors = Engine.ErrorDetails;
        if (
          data.details === errors.FRAG_LOAD_ERROR ||
          data.details === errors.FRAG_LOAD_TIMEOUT ||
          data.details === errors.LEVEL_LOAD_ERROR ||
          data.details === errors.LEVEL_LOAD_TIMEOUT
        ) {
          if (++failedRequests >= 3) this.fallback();
        }
      });
      hls.loadSource(url);
      if (this.hls !== hls) return;
      hls.attachMedia(this.video);
      if (this.hls !== hls) return;
      this.attached = true;
      this.tryPlay();
    } catch {
      if (token === this.generation) this.fallback();
    }
  }

  private detach() {
    this.attached = false;
    this.started = false;
    this.generation++;
    this.cancelWait();
    this.removeHints();
    const previous = this.hls;
    this.hls = null;
    previous?.destroy();
  }

  private fallback() {
    if (this.closed || this.phase === "failed") return;
    if (
      this.attached &&
      !this.restoreTime &&
      this.video.currentTime > 0 &&
      !this.video.ended
    ) {
      this.position = this.video.currentTime;
    }
    this.detach();
    const next = this.sources[++this.source];
    if (!next) {
      this.wanted = false;
      this.publish("failed");
      return;
    }
    this.restoreTime = this.position > 0;
    if (this.wanted) this.waitForData();
    else this.publish("ready");
    if (next.mode === "adaptive") {
      const token = this.generation;
      if (installed) this.adapt(installed, next.url, token);
      else
        void loadEngine().then((engine) => this.adapt(engine, next.url, token));
      return;
    }
    // Safari needs src, load and play on the original tap's synchronous stack.
    this.video.src = next.url;
    this.video.load();
    this.attached = true;
    this.tryPlay();
  }

  play() {
    if (this.closed) return;
    this.wanted = true;
    if (this.source === -1) return this.fallback();
    if (this.phase === "blocked") this.enableSound();
    if (!this.attached) return;
    if (this.video.readyState < 3) this.waitForData();
    this.tryPlay();
  }

  enableSound() {
    this.needsSound = false;
    this.video.muted = false;
    this.publish("ready");
  }

  pause() {
    this.wanted = false;
    this.video.pause();
    if (this.phase === "loading") this.publish("ready");
  }

  destroy() {
    this.closed = true;
    this.wanted = false;
    for (const event of Object.keys(this.handlers)) {
      this.video.removeEventListener(event, this.handlers[event]);
    }
    this.detach();
    this.video.pause();
  }
}
