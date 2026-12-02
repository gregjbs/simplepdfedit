import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Pré-bundle les grosses dépendances dès le démarrage du serveur : évite un
  // rechargement de page à froid qui casserait les tests E2E.
  optimizeDeps: {
    include: ['pdfjs-dist', 'pdf-lib'],
  },
  server: {
    port: 5173,
  },
})
