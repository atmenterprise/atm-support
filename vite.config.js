import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss()],
  esbuild: { jsx: 'automatic' },
  // NEON_AUTH_URL is public (it's where the browser signs in), so the client reads it as import.meta.env.NEON_AUTH_URL.
  envPrefix: ['VITE_', 'NEON_AUTH_URL'],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    proxy: { '/api': 'http://localhost:3000' },
  },
});
