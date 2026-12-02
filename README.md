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

## Organisation de l'équipe (développement parallèle)

Le projet a été développé par des agents autonomes travaillant **en parallèle dans des worktrees Git distincts**, en **TDD**, avec une revue qualité indépendante en lecture seule. Ce dispositif est documenté ici pour être reproductible.

### Worktrees et branches

| Rôle | Branche | Worktree | Périmètre |
|---|---|---|---|
| Dev 1 | `feat/pdf-engine` | `../simpletimpdf-wt/pdf-engine` | Chargement + rendu pdf.js, coquille `App` |
| Dev 2 | `feat/pencil` | `../simpletimpdf-wt/pencil` | Store d'annotations, crayon, historique |
| Dev 3 | `feat/signature` | `../simpletimpdf-wt/signature` | Import, placement et manipulation de signature |
| Dev 4 | `feat/export` | `../simpletimpdf-wt/export` | Export `pdf-lib`, rotations |
| QA | *(HEAD détachée)* | `../simpletimpdf-wt/qa` | Audit en lecture seule, aucun commit |

Création (depuis la racine du dépôt) :

```bash
mkdir -p ../simpletimpdf-wt
git worktree add -b feat/pdf-engine ../simpletimpdf-wt/pdf-engine main
git worktree add -b feat/pencil     ../simpletimpdf-wt/pencil     main
git worktree add -b feat/signature  ../simpletimpdf-wt/signature  main
git worktree add -b feat/export     ../simpletimpdf-wt/export     main
git worktree add --detach           ../simpletimpdf-wt/qa         main
```

### Règles de l'équipe

- **TDD strict** : commit `test: …` (tests rouges) puis `feat: …` (implémentation verte).
- **Les tests sont conservés et relançables** après la tâche : aucun `.skip`, `.only`, `.todo`, aucun test jetable. `npm test` doit rester vert sur chaque branche et sur `main`.
- **Périmètre de fichiers verrouillé** par la carte de tâche : un seul agent touche `App.tsx` / `styles.css`, les autres n'ajoutent que de nouveaux fichiers (CSS local aux composants).
- Fichiers partagés intouchables sans validation du tech lead : `src/types.ts`, `src/lib/coords.ts`, `PLAN.md`, configurations, `package.json`.
- **QA en lecture seule** : il peut checkout une branche en detached HEAD, exécuter les vérifications et rendre un rapport, mais ne modifie rien et ne merge rien. Le tech lead trie ses retours (accepté / refusé) et décide.

### Relancer les vérifications d'une branche

```bash
export PATH="$HOME/.local/bin:$PATH"   # Node installé localement
cd ../simpletimpdf-wt/<agent>
npm ci
npm test
npm run build
npm run lint
# E2E (agent PDF uniquement, port dédié)
E2E_PORT=5181 npm run e2e
```

Ports réservés : `5173` usage manuel, `5181` agent PDF, `5182` QA. Le port est configurable via `E2E_PORT` pour éviter toute collision entre worktrees.

### Intégration

Ordre de merge : `feat/pdf-engine` → `feat/export` → `feat/pencil` → `feat/signature`, puis intégration finale (`App`, `Toolbar`) et E2E de bout en bout par le tech lead sur `main`.

## Stack

- React 19 + TypeScript + Vite
- `pdfjs-dist` pour le rendu des pages
- `pdf-lib` pour l'export du PDF modifié
- Vitest + Testing Library (unitaire), Playwright (E2E)

## Documentation

Le plan de réalisation complet, les conventions de coordonnées et les critères d'acceptation se trouvent dans [`PLAN.md`](./PLAN.md).
