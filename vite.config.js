import { defineConfig } from 'vite';
import { multiplayerPlugin } from './server/multiplayer.js';

export default defineConfig({
  base: './',
  plugins: [multiplayerPlugin()],
  build: {
    chunkSizeWarningLimit: 900,
  },
});
