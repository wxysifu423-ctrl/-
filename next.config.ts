import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // outputFileTracingRoot: path.resolve(__dirname, '../../'),  // Uncomment and add 'import path from "path"' if needed
  /* config options here */
  allowedDevOrigins: ['*.dev.coze.site'],
  ...(process.env.NEXT_OUTPUT_EXPORT === '1'
    ? {
        output: 'export' as const,
        trailingSlash: true,
        assetPrefix: './',
      }
    : {}),
  images: {
    unoptimized: process.env.NEXT_OUTPUT_EXPORT === '1',
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
