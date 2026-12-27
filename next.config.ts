
import type { NextConfig } from 'next';

const isProduction = process.env.NODE_ENV === 'production';

const config: NextConfig = {
  ...(isProduction ? { output: 'export' as const } : {}),
  trailingSlash: true,
  ...(isProduction ? { basePath: '/dogovor-online' } : {}),
  poweredByHeader: false,
  reactStrictMode: true
};

export default config;
