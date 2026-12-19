import { env } from "node:process";

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    const api = env.TASKFLOW_API_INTERNAL;
    return api ? [
      { source: "/api/v1/:path*", destination: `${api}/api/v1/:path*` },
      { source: "/health/:path*", destination: `${api}/health/:path*` },
    ] : [];
  },
  // Keep native `next build` enabled alongside the Windows webpack fallback.
  turbopack: {},
  webpack(config, { isServer }) {
    if (isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        "msw/browser": false,
      };
    }
    return config;
  },
};

export default nextConfig;
