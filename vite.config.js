import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    // un seul fichier JavaScript (les définitions de niveaux incluses) :
    // permet de l'intégrer dans la page pour l'hébergement (npm run build:hosted)
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  server: { host: true },
});
