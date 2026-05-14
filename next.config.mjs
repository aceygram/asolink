/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },

  // Security headers applied to every response
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // Prevent clickjacking
          { key: "X-Frame-Options", value: "DENY" },
          // Stop MIME-type sniffing
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Only send referrer on same-origin
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Disable browser features we don't use
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          // Content Security Policy
          // Adjust connect-src if you add analytics or third-party APIs
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.paystack.co",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com data:",
              "img-src 'self' data: blob: https://*.supabase.co",
              "connect-src 'self' https://*.supabase.co https://api.paystack.co https://v3.api.termii.com",
              "frame-src https://js.paystack.co",
              "object-src 'none'",
              "base-uri 'self'",
            ].join("; "),
          },
          // HSTS – only active on HTTPS (Vercel handles this)
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
      // Webhook endpoint must be exempt from CSRF-style restrictions
      // (Paystack sends raw POST from their servers)
      {
        source: "/api/paystack-webhook",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },

  // Redirect www → non-www in production
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.asolink.ng" }],
        destination: "https://asolink.ng/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
