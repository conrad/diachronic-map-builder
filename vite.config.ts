import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Relative URLs let the built site be hosted from any folder.
  base: './',
  build: { assetsInlineLimit: 0 },
});
