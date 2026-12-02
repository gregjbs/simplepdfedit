# SimpleTimPDF

Annotez un PDF directement dans le navigateur : un **crayon** pour dessiner, une **signature** par insertion d'image. Aucun serveur, le fichier ne quitte jamais la machine.

## Démarrage

```bash
npm install
npm run dev        # http://localhost:5173
```

## Scripts

| Commande | Description |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Vérification TypeScript + build de production |
| `npm run test` | Tests unitaires (Vitest) |
| `npm run e2e` | Tests de bout en bout (Playwright) |
| `npm run fixtures` | Régénère les PDF/images de test dans `public/fixtures/` |
| `npm run lint` | Lint (oxlint) |

## Stack

- React 19 + TypeScript + Vite
- `pdfjs-dist` pour le rendu des pages
- `pdf-lib` pour l'export du PDF modifié
- Vitest + Testing Library (unitaire), Playwright (E2E)

## Documentation

Le plan de réalisation complet, les conventions de coordonnées et les critères d'acceptation se trouvent dans [`PLAN.md`](./PLAN.md).
