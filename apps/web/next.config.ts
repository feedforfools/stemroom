import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@stemroom/engine", "@stemroom/shared", "@stemroom/tempo"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default nextConfig;
