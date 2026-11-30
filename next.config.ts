import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image sets BUILD_STANDALONE=1 to get a minimal self-contained server.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  poweredByHeader: false,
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
