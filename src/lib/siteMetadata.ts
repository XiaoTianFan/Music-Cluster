import type { Metadata } from "next";

const pages = {
  "/": {
    title: "Music Cluster | Cluster & Neural Network Studios",
    description:
      "Group songs by audio features and train a neural network with your own labels. Try a tempo map with 25 tracks.",
  },
  "/cluster": {
    title: "Cluster Studio | Music Cluster",
    description:
      "Extract audio features, plot songs in two or three dimensions and step through K-means clustering in the desktop studio.",
  },
  "/ann": {
    title: "Neural Network Studio | Music Cluster",
    description:
      "Label songs, train a neural network and test it on a new audio file in your browser.",
  },
};

export function siteMetadata(route: keyof typeof pages): Metadata {
  const { title, description } = pages[route];
  const image = {
    url: "/launch/poster.jpg",
    width: 1920,
    height: 1080,
    alt: "Music Cluster. Map songs by sound.",
  };
  return {
    title,
    description,
    alternates: { canonical: route },
    openGraph: {
      title,
      description,
      url: route,
      siteName: "Music Cluster",
      type: "website",
      images: [image],
    },
    twitter: {
      title,
      description,
      card: "summary_large_image",
      images: [image],
    },
  };
}
