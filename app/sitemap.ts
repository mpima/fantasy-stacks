import type { MetadataRoute } from "next";

const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://fantasystacks.app").replace(/\/$/, "");

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${baseUrl}/`,
      priority: 1,
      changeFrequency: "weekly",
    },
    {
      url: `${baseUrl}/leagues`,
      priority: 0.8,
      changeFrequency: "weekly",
    },
  ];
}
