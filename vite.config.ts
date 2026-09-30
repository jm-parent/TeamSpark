import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// chrome79 = Chromium de LG webOS 6 ; évite la syntaxe non supportée par les vieilles TV.
export default defineConfig({
  plugins: [react()],
  build: { target: 'chrome79', cssTarget: 'chrome79' },
});
