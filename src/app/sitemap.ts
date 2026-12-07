import type { MetadataRoute } from "next";

import { siteConfig } from "@/config/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteConfig.url, changeFrequency: "weekly", priority: 1 },
    { url: `${siteConfig.url}/universidades`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${siteConfig.url}/privacidad`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${siteConfig.url}/terminos`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
