// @ts-check
import { defineConfig } from 'astro/config';

// Static landing page — outputs fully pre-rendered HTML (best-case SEO + Core Web Vitals).
// astro:assets optimizes the screenshots into responsive WebP automatically.
export default defineConfig({
  site: 'https://chesscopilot.org',
  build: { inlineStylesheets: 'auto' },
});
