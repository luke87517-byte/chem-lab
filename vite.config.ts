import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// ChemLab is pinned to port 3011 (3000/3001/3002/3007/3008/3009/3010 are used by other local projects).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3011,
    strictPort: true,
  },
  preview: {
    port: 3011,
    strictPort: true,
  },
});
