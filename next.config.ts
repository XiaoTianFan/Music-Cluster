import type { NextConfig } from "next";

const media = [
  ["m3u8", "application/vnd.apple.mpegurl"],
  ["m4s", "video/mp4"],
  ["mp4", "video/mp4"],
  ["webm", "video/webm"],
];

const nextConfig: NextConfig = {
  devIndicators: false,
  async headers() {
    // Only the immutable, versioned VOD and master paths get long-lived caching.
    return media.map(([extension, type]) => ({
      source: "/launch/:media(stream|masters)/:version/:path*." + extension,
      headers: [
        { key: "Content-Type", value: type },
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        { key: "Access-Control-Allow-Origin", value: "*" },
        {
          key: "Access-Control-Expose-Headers",
          value: "Accept-Ranges, Content-Range, Content-Length",
        },
      ],
    }));
  },
};

export default nextConfig;
