/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  // Backend URL exposed to the client. Override at build OR runtime.
  env: {
    NEXT_PUBLIC_AICO_API: process.env.NEXT_PUBLIC_AICO_API || 'http://192.168.251.122:7001',
  },
};
module.exports = nextConfig;
