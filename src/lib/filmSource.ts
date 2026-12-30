export type Orientation = "portrait" | "landscape";
export type FilmMode = "native" | "adaptive" | "mp4" | "webm";
export type FilmSource = { mode: FilmMode; url: string };
export type Capabilities = {
  native: boolean;
  preferNative: boolean;
  aligned: boolean;
  mse: boolean;
  mp4: boolean;
  webm: boolean;
  saveData: boolean;
};

export const streamRoot = "/launch/stream/v1";
export const masterRoot = "/launch/masters/v1";

export function adaptiveStart(url: string, vendor: string) {
  const standard = url.endsWith("/master.m3u8");
  const level = standard ? 1 : 0; // hls.js sorts by bandwidth.
  // Chromium reuses these same-origin hints for hls.js XHRs. WebKit can
  // issue duplicate transfers. Never speculate on a native HLS selection.
  const preload: string[] = [];
  if (vendor === "Google Inc." && (standard || url.endsWith("/save.m3u8"))) {
    const tier = standard ? 360 : 270;
    const base = url.slice(0, url.lastIndexOf("/")) + "/" + tier + "/";
    for (const file of ["index.m3u8", "init.mp4", "00.m4s"])
      preload.push(base + file);
  }
  return { level, preload };
}

export function capabilities(video: HTMLVideoElement): Capabilities {
  const can = (type: string) => !!video.canPlayType(type);
  const avc = 'video/mp4; codecs="avc1.42c01e, mp4a.40.2"';
  const native =
    can("application/vnd.apple.mpegurl") || can("application/x-mpegURL");
  const webkit = !!navigator.vendor?.startsWith("Apple");
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean };
    }
  ).connection;
  return {
    native,
    // Some Chromium builds also answer "maybe" for HLS. Use their MSE
    // implementation when available. Leave Apple playback entirely native.
    preferNative: native && webkit,
    // Linux WebKit with MediaSource but no native HLS can terminate the
    // video process when an AVC decoder exposes padded frame dimensions.
    // Safari with native HLS stays on the full five-rendition playlist.
    aligned: !native && webkit,
    mse: !!window.MediaSource?.isTypeSupported?.(avc),
    mp4: can(avc),
    webm: can('video/webm; codecs="vp9, opus"'),
    saveData: connection?.saveData === true,
  };
}

export function filmSources(
  layout: Orientation,
  caps: Capabilities,
): FilmSource[] {
  const base = streamRoot + "/" + layout;
  const manifest = base + (caps.saveData ? "/save.m3u8" : "/master.m3u8");
  const list: FilmSource[] = [];
  if (caps.native && (caps.preferNative || !caps.mse)) {
    list.push({ mode: "native", url: manifest });
  } else if (caps.mse) {
    const aligned =
      base + (caps.saveData ? "/aligned-save.m3u8" : "/aligned.m3u8");
    list.push({ mode: "adaptive", url: caps.aligned ? aligned : manifest });
  }

  // An empty capabilities response can mean an embedded web view only
  // recognizes generic MP4. Always include a direct non-streamed route.
  const first: FilmSource = { mode: "mp4", url: base + "/start.mp4" };
  const webm: FilmSource = { mode: "webm", url: base + "/compat.webm" };
  if (!caps.mp4 && caps.webm) list.push(webm);
  list.push(first);
  if (caps.mp4 && caps.webm) list.push(webm);
  list.push({ mode: "mp4", url: "/launch/lite-" + layout + ".mp4" });
  return list;
}
