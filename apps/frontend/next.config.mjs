/** @type {import('next').NextConfig} */
const nextConfig = {
  // ── Image optimization ────────────────────────────
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        // Backend-served uploaded media
        protocol: 'http',
        hostname: 'localhost',
        port: '4000',
      },
      {
        // Backend-served uploaded media (Docker internal)
        protocol: 'http',
        hostname: 'backend',
        port: '4000',
      },
      {
        // Cloudflare R2 / S3 bucket images
        protocol: 'https',
        hostname: '**.r2.cloudflarestorage.com',
      },
      {
        // Fallback for any HTTPS images
        protocol: 'https',
        hostname: '**',
      },
    ],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24, // 24 hours
  },

  // ── Compression ───────────────────────────────────
  compress: true,

  // ── Powered-by header removal ─────────────────────
  poweredByHeader: false,

  // ── Performance headers ───────────────────────────
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
        ],
      },
      {
        // Cache static assets aggressively
        source: '/(.*)\\.(ico|png|jpg|jpeg|gif|svg|woff|woff2)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
