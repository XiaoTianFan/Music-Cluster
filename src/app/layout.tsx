import type { Metadata, Viewport } from "next";
import { GeistSans as geistSans } from "geist/font/sans";
import { GeistMono as geistMono } from "geist/font/mono";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const viewport: Viewport = { themeColor: "#050810" };

export const metadata: Metadata = {
  metadataBase: new URL("https://www.musicmircluster.com"),
  title: "Music Cluster",
  keywords: [
    "audio clustering",
    "music information retrieval",
    "MIR",
    "K-means",
    "machine learning",
    "Essentia.js",
    "neural networks",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
        {process.env.VERCEL && <Analytics />}
      </body>
    </html>
  );
}
