import type { NextConfig } from 'next';
import { resolveAirmaxApiUrl } from './lib/config';

if (process.env.NODE_ENV === 'production') {
  resolveAirmaxApiUrl();
}

// standalone: the Docker image ships only the traced server, not node_modules.
const config: NextConfig = {
  output: 'standalone',
  turbopack: { root: process.cwd() },
};
export default config;
