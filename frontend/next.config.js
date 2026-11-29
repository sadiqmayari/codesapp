/** @type {import('next').NextConfig} */
const nextConfig = {
  // Don't advertise the framework (security headers are set in backend main.ts).
  poweredByHeader: false,
  reactStrictMode: true,
};

module.exports = nextConfig;
