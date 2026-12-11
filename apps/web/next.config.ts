import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The e2e run builds into its own directory so it cannot clash with a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // Dev only: lets a phone on the home network load the dev server (Next blocks other origins).
  // ponytail: one fixed LAN IP; add yours if DHCP gives the Mac another address.
  allowedDevOrigins: ['192.168.1.54'],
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
