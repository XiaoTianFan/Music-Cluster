import cache from "../../public/default_features.json";
import Launch from "./Launch";
import { studioProbe } from "@/lib/studioProbe";
import { siteMetadata } from "@/lib/siteMetadata";

export const metadata = siteMetadata("/");

export default function Home() {
  const tracks = Object.entries(cache.songData)
    .map(([id, { bpm }]) => ({
      name: id
        .split(" - ")
        .slice(1)
        .join(" - ")
        .replace(/\.mp3$/i, "")
        .replace(/_/g, " "),
      bpm,
      ...studioProbe(id),
    }))
    .sort((a, b) => a.bpm - b.bpm);
  return <Launch tracks={tracks} />;
}
