import type { NextConfig } from 'next';

const pages = process.env.PAGES_BUILD === '1';
const basePath = pages ? '/lotr-middle-earth' : '';

const nextConfig: NextConfig = {
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  // Only the TSX pages are public. The TS artist-preview handler requires a local server.
  ...(pages ? { output: 'export', trailingSlash: true, pageExtensions: ['tsx'] } : {}),
  distDir: process.env.NEXT_DIST_DIR || '.next',
  images: {
    unoptimized: true,
  },
  headers: pages ? undefined : async () => {
    return [
      {
        source: '/(.*)',
        headers: [
          // Enable cross-origin isolation for WebGPU workers & SharedArrayBuffer
          // while allowing cross-origin R2 CDN assets (`access-control-allow-origin: *`).
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' },
        ],
      },
      {
        source: '/crossing/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/vendor/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
};

export default nextConfig;
