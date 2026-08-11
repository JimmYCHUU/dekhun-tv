import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * Additional image hosts, supplied as a comma-separated list.
 * Example: NEXT_PUBLIC_IMAGE_HOSTS="cdn.dekhuntv.com,media.dekhuntv.com"
 *
 * This exists so production CDN hosts can be added without a wildcard.
 * Never reintroduce `hostname: '**'` here — that turns the Next.js image
 * optimizer into an open proxy that will fetch and re-encode any URL on
 * the internet, at our CPU and bandwidth cost.
 */
const extraImageHosts = (process.env.NEXT_PUBLIC_IMAGE_HOSTS ?? '')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean)
  .map((hostname) => ({ protocol: 'https', hostname }));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // ── Output mode ───────────────────────────────────
  // Dockerfile.prod copies `.next/standalone`; without this it is never emitted
  // and the production image fails to build.
  output: 'standalone',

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
      ...extraImageHosts,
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

export default withNextIntl(nextConfig);
