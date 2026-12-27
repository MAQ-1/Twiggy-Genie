import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";

const headers = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=63072000",
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
};

const config: NextConfig = {
  poweredByHeader: false,
  redirects: async () => [{ source: "/docs", destination: "/docs/mcp", permanent: false }],
  headers: async () => [{
    source: "/:path*",
    headers: Object.entries(headers).map(([key, value]) => ({ key, value })),
  }],
};
export default createMDX()(config);
