import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === 'development';

const backendOrigin = (process.env.BACKEND_URL || 'http://localhost:5000').replace(/\/$/, '');

const cspHeader = `
  default-src 'self';
  script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''};
  style-src 'self' 'unsafe-inline';
  img-src 'self' https: blob: data:;
  media-src 'self' https:;
  font-src 'self' data:;
  connect-src 'self' ws: wss:;
  frame-src 'self' https: blob:;
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'none';
`;

const nextConfig: NextConfig = {
  experimental: {
    proxyClientMaxBodySize: '30mb',
    proxyTimeout: 120000,
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: cspHeader.replace(/\n/g, '').trim(),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
