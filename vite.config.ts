import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = import.meta.dirname;
// Maps may live outside this repo. Keep this in step with MAPS in scripts/lib.ts.
const maps = process.env.DIACHRONIC_MAPS ? resolve(process.env.DIACHRONIC_MAPS) : resolve(root, 'maps');

export default defineConfig({
  plugins: [react()],
  // Relative URLs let the built site be hosted from any folder.
  base: './',
  resolve: { alias: { '@maps': maps } },
  server: { fs: { allow: [root, maps] } },
  build: { assetsInlineLimit: 0, outDir: process.env.DIACHRONIC_OUT ? resolve(process.env.DIACHRONIC_OUT) : 'dist' },
});
