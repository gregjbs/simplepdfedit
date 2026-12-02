# SimpleTimPDF

Annotez un PDF directement dans le navigateur : un **crayon** pour dessiner, une **signature** par insertion d'image et des **zones de texte**. Aucun serveur, le fichier ne quitte jamais la machine.

## Démarrage

```bash
npm install
npm run dev        # http://localhost:5173
```

## Fonctionnalités

- Ouvrir un PDF par le bouton **Ouvrir un PDF** ou par glisser-déposer.
- **Crayon** : tracé libre, 3 couleurs (noir, bleu, rouge) et 3 épaisseurs.
- **Signature** : import d'une image PNG/JPG (normalisée en PNG transparent), placement centré sur la page visible, déplacement, redimensionnement et suppression (bouton ou touche `Suppr`).
- **Texte** : clic sur la page pour créer une zone, édition multiligne (Entrée = nouvelle ligne), 3 tailles (10/14/20 pt) et 3 couleurs, déplacement, suppression et export dans les quatre rotations.
- **Annuler** pas à pas et **Effacer la page**.
- **Télécharger** le PDF aplati, sous le nom `<nom-original>-modifie.pdf`.
- Tout est local : aucune requête réseau, le document ne quitte pas la machine.

## Utilisation

1. Ouvrir un PDF (3 pages de test disponibles dans `public/fixtures/`).
2. Choisir l'outil **Crayon**, **Signature** ou **Texte** dans la barre d'outils.
3. Dessiner sur la page, importer une signature puis la déplacer/redimensionner, ou cliquer sur la page pour créer une zone de texte puis la déplacer.
4. Utiliser **Annuler** en cas d'erreur, **Effacer la page** pour repartir de zéro.
5. Cliquer sur **Télécharger** pour récupérer le PDF annoté.

## Limites connues

- Les annotations sont **aplaties** dans le PDF exporté : elles ne sont plus éditables après téléchargement.
- Toutes les pages sont rendues immédiatement (pas de rendu paresseux) : préférer des documents de taille raisonnable.
- La **page cible** (insertion de signature, effacement) est la page la plus proche du centre de l'écran ; la signature est centrée dans la partie visible de cette page.
- Pendant l'export, l'interface est verrouillée : les modifications faites après le clic ne sont pas incluses.
- Un fichier invalide (non-PDF, PDF corrompu ou protégé par mot de passe) est refusé **sans détruire** le document ni les annotations en cours.
- Un fichier invalide déposé **pendant un chargement** est ignoré : le chargement en cours continue.
- L'édition se fait au pointeur (souris/tactile) ; le redimensionnement n'a pas d'équivalent clavier.
- **Texte** : les retours à la ligne sont manuels (pas de retour automatique), la police est Helvetica et les caractères non encodables en WinAnsi (emoji, CJK) sont remplacés par `?` à l'export.
- **Texte** : une création suivie d'une saisie compte comme deux étapes d'annulation ; ouvrir un autre PDF pendant une édition peut perdre la saisie en cours.
- **Texte** : un texte très près d'un bord peut être partiellement coupé à l'écran (le PDF le clippe de la même façon) et le bouton de suppression recouvre la fin de la première ligne.
- **Texte** : la police de l'aperçu (police système) peut différer légèrement des métriques Helvetica utilisées à l'export.
- DPR plafonné à 2 pour limiter la mémoire.
- Les PDF très exotiques (polices CJK non embarquées, CMaps) peuvent ne pas s'afficher correctement : ces ressources ne sont pas embarquées.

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
| Dev 5 | `feat/text` | `../simpletimpdf-wt/text` | Extension : zone de texte |
| QA | *(HEAD détachée)* | `../simpletimpdf-wt/qa` | Audit en lecture seule, aucun commit |

Création (depuis la racine du dépôt) :

```bash
mkdir -p ../simpletimpdf-wt
git worktree add -b feat/pdf-engine ../simpletimpdf-wt/pdf-engine main
git worktree add -b feat/pencil     ../simpletimpdf-wt/pencil     main
git worktree add -b feat/signature  ../simpletimpdf-wt/signature  main
git worktree add -b feat/export     ../simpletimpdf-wt/export     main
git worktree add -b feat/text       ../simpletimpdf-wt/text       main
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

## Résultats

- **271 tests unitaires** (Vitest) et **25 tests E2E** (Playwright) verts, dont des tests de bout en bout qui rouvrent le PDF téléchargé avec `pdf-lib` et `pdf.js` pour vérifier les tracés, les couleurs, les images, les textes et les rotations.
- Build de production et lint verts.
- Audit qualité indépendant final : **GO**, extension texte incluse. Les réserves majeures (ratio des signatures, conservation du document sur PDF invalide, déterminisme E2E, synchronisation des styles de texte) ont été corrigées et revérifiées par mesure.
- Aucune requête réseau externe sur le parcours de référence.

## Stack

- React 19 + TypeScript + Vite
- `pdfjs-dist` pour le rendu des pages
- `pdf-lib` pour l'export du PDF modifié
- Vitest + Testing Library (unitaire), Playwright (E2E)

## Documentation

Le plan de réalisation complet, les conventions de coordonnées et les critères d'acceptation se trouvent dans [`PLAN.md`](./PLAN.md).
