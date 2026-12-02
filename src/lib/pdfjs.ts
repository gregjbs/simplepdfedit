import { GlobalWorkerOptions } from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

/**
 * Configuration du worker pdf.js pour Vite.
 * Doit être importé une seule fois avant tout appel à getDocument().
 */
GlobalWorkerOptions.workerSrc = workerSrc
