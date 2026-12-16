import type { NextConfig } from "next";

const backendUrl = (process.env.BACKEND_URL || "http://127.0.0.1:3000").replace(
  /\/+$/,
  "",
);

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/api/support/health", destination: `${backendUrl}/health` },
      {
        source: "/api/support/customers",
        destination: `${backendUrl}/customers`,
      },
      { source: "/api/support/chat", destination: `${backendUrl}/chat` },
      {
        source: "/api/support/sessions/:sessionId/close",
        destination: `${backendUrl}/sessions/:sessionId/close`,
      },
      {
        source: "/api/support/sessions/:sessionId",
        destination: `${backendUrl}/sessions/:sessionId`,
      },
    ];
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
