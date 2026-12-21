import type { NextConfig } from "next";

const backend = process.env.BACKEND_URL || "http://localhost:8000";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    // Ishlab chiqarishda /api so'rovlarini Caddy to'g'ridan-to'g'ri backendga yo'naltiradi;
    // bu qoida dev muhit va proksisiz ishga tushirish uchun.
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
