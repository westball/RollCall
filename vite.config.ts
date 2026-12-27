import { defineConfig } from 'vitest/config';
// Relative base: the build runs from any subdirectory. Fonts and voices are inlined so nothing loads late.
export default defineConfig({ base: './', test: { include: ['tests/**/*.test.ts'] }, cacheDir: process.env.ROLLCALL_CACHE, build: { target: 'es2022', assetsInlineLimit: 200000, chunkSizeWarningLimit: 1500 } });
