import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  basePath: '/dogovor-online',
  assetPrefix: '/dogovor-online/',
  poweredByHeader: false,
  reactStrictMode: true
};

export default config;
