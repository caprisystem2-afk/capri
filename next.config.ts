import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* cacheComponents left off on purpose: this is a small local app where
     every page reads live JSON data behind a session check. With Cache
     Components on, every cookies() read would need a Suspense boundary
     and instant-navigation validation. Pages opt into fresh data with
     `export const dynamic = "force-dynamic"` instead. */
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
