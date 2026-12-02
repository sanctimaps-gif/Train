import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    // un seul fichier JavaScript (définitions de niveaux incluses)
    rollupOptions: { output: { inlineDynamicImports: true } },
    // version GitHub Pages : dossier play/, les modèles restent dans public/
    ...(mode === 'pages' ? { outDir: 'play', emptyOutDir: true, copyPublicDir: false } : {}),
  },
  server: { host: true },
}));
