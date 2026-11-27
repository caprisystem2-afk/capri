import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* cacheComponents left off on purpose: this is a small local app where
     every page reads live JSON data behind a session check. With Cache
     Components on, every cookies() read would need a Suspense boundary
     and instant-navigation validation. Pages opt into fresh data with
     `export const dynamic = "force-dynamic"` instead. */
  experimental: {
    serverActions: {
      // Stock Excel import accepts files up to 5 MB; the default
      // Server Action body limit is 1 MB. 6 MB leaves room for the
      // multipart overhead around a 5 MB file.
      bodySizeLimit: "6mb",
    },
  },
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
