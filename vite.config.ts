import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { wifiScanPlugin } from './tools/wifi-scan.mjs';

export default defineConfig({
  plugins: [react(), tailwindcss(), wifiScanPlugin()],
});
