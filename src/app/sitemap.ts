import type { MetadataRoute } from "next";
import { getAppOrigin } from "@/lib/app-url";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getAppOrigin();

  return [
    { url: base, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    { url: `${base}/sign-in`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/sign-up`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.5 },
  ];
}
