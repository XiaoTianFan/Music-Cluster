type Connection = {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
};

type Transfer = Pick<
  PerformanceResourceTiming,
  "transferSize" | "requestStart" | "responseEnd"
>;

export type Orientation = "portrait" | "landscape";
export type FilmTier = "lite" | "balanced" | "standard";

type Support = Pick<
  MediaCapabilitiesInfo,
  "supported" | "smooth" | "powerEfficient"
>;

export function decoderLimit(hd?: Support, medium?: Support): FilmTier {
  if (hd?.supported && hd.smooth && hd.powerEfficient) return "standard";
  if (medium && (!medium.supported || !medium.smooth)) return "lite";
  return "balanced";
}

// Ask about the actual two H.264 profiles before the gesture. No media
// or test request is needed. These answers expire when the page closes.
export async function inspectDecoder(
  orientation: Orientation,
): Promise<FilmTier> {
  const check = async (
    width: number,
    height: number,
    bitrate: number,
    level: string,
  ) => {
    if (orientation === "portrait") [width, height] = [height, width];
    try {
      return await navigator.mediaCapabilities?.decodingInfo({
        type: "file",
        video: {
          contentType: 'video/mp4; codecs="avc1.6400' + level + '"',
          width,
          height,
          bitrate,
          framerate: 30,
        },
      });
    } catch {
      // Some browsers reject the options even for playable video.
      return undefined;
    }
  };
  const [hd, medium] = await Promise.all([
    check(1920, 1080, 4_420_000, "29"),
    check(1280, 720, 2_650_000, "1f"),
  ]);
  return decoderLimit(hd, medium);
}

// Prefer a large transfer such as the poster. For a first-screen tap,
// measure the combined requests over their actual overlapping interval.
// Ignore local cache hits and privacy-filtered timing fields.
function transferSpeed(samples: Transfer[]) {
  let bytes = 0;
  let start = Infinity;
  let end = 0;
  let latest: Transfer | undefined;
  for (const sample of samples) {
    const { transferSize, requestStart, responseEnd } = sample;
    if (transferSize < 1024 || requestStart <= 0 || responseEnd <= requestStart)
      continue;
    if (transferSize >= 100_000 && responseEnd > (latest?.responseEnd ?? 0))
      latest = sample;
    bytes += transferSize;
    start = Math.min(start, requestStart);
    end = Math.max(end, responseEnd);
  }
  if (latest)
    return (
      (latest.transferSize * 8) /
      (1000 * (latest.responseEnd - latest.requestStart))
    );
  if (bytes >= 100_000) return (bytes * 8) / (1000 * (end - start));
}

export function filmTier(
  limit: FilmTier,
  connection?: Connection,
  transfers: Transfer[] = [],
): FilmTier {
  if (limit === "lite" || connection?.saveData) return "lite";
  if (["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? ""))
    return "lite";
  const speed = transferSpeed(transfers) ?? connection?.downlink;
  if (!speed || speed < 4.5) return "lite";
  return speed >= 8 && limit === "standard" ? "standard" : "balanced";
}

export function selectFilm(
  orientation: Orientation,
  retry: boolean,
  limit: FilmTier = "balanced",
) {
  const { connection } = navigator as Navigator & { connection?: Connection };
  const samples = performance
    .getEntriesByType("resource")
    .filter(
      (r): r is PerformanceResourceTiming =>
        r.name.startsWith(location.origin + "/") &&
        /\.(js|css|jpg|woff2)(?:\?|$)/.test(r.name),
    );
  const tier = retry ? "lite" : filmTier(limit, connection, samples);
  const prefix = tier === "standard" ? "" : tier + "-";
  return "/launch/" + prefix + orientation + ".mp4";
}
