# SimpleTimPDF — Plan de réalisation

Application web minimaliste pour annoter un PDF avec deux outils : **crayon** (tracé libre) et **signature** (insertion d'une image). Frontend React, 100 % côté client.

---

## 1. Décisions validées

| Sujet | Décision |
|---|---|
| Langage | **TypeScript** |
| Export | **Aplati** — les annotations sont gravées dans le PDF exporté, non éditables ensuite |
| Architecture des couches | Canvas PDF → couche signatures (DOM) → canvas de dessin |
| Backend | **Aucun**. Le fichier ne quitte jamais le navigateur. |
| Persistance | Aucune (pas de localStorage, pas de compte) |

## 2. Périmètre fonctionnel

**Inclus**
- Charger un PDF local (bouton + glisser-déposer)
- Afficher toutes les pages en défilement vertical
- **Crayon** : tracé libre souris/tactile, couleur et épaisseur réglables
- **Signature** : import d'une image PNG/JPG, placement libre, déplacement, redimensionnement, suppression
- **Annuler** (undo global) et effacer les annotations d'une page
- **Export** : télécharger le PDF modifié
- Fonctionne hors ligne après chargement de l'application

**Exclu**
- Texte, surlignage, formulaires, édition du contenu existant
- Signature dessinée à la main (uniquement insertion d'image)
- Sauvegarde de projet, comptes, backend, collaboration

## 3. Stack

| Besoin | Choix |
|---|---|
| Build | Vite + React 18 + TypeScript |
| Rendu PDF | `pdfjs-dist` (usage direct, sans `react-pdf`) |
| Export | `pdf-lib` |
| État | `useReducer` + contexte léger, aucune lib de state |
| Style | CSS vanilla (`src/styles.css`) |
| Tests unitaires | Vitest + Testing Library + jsdom |
| Tests E2E | Playwright (Chromium) |

## 4. Arborescence

```
simpletimpdf/
├── index.html
├── package.json
├── vite.config.ts
├── vitest.config.ts
├── playwright.config.ts
├── tsconfig*.json
├── PLAN.md
├── README.md
├── e2e/                        # specs Playwright
├── public/
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── styles.css
    ├── test/setup.ts           # setup Vitest (jest-dom)
    ├── types.ts                # modèle de données partagé
    ├── components/
    │   ├── Toolbar.tsx
    │   ├── PdfViewer.tsx
    │   ├── PdfPage.tsx
    │   ├── DrawingCanvas.tsx
    │   └── SignatureLayer.tsx
    ├── hooks/
    │   ├── usePdfDocument.ts
    │   └── useAnnotations.ts
    └── lib/
        ├── pdfjs.ts            # configuration du worker
        ├── coords.ts           # conversions d'unités
        ├── exportPdf.ts        # génération du PDF final
        └── image.ts            # normalisation des images de signature
```

## 5. Modèle de données

Toutes les géométries sont stockées en **coordonnées normalisées (0..1)**, origine en haut à gauche, pour être indépendantes du zoom et de la taille d'affichage.

```ts
export type Point = { x: number; y: number };

export type Stroke = {
  id: string;
  color: string;        // "#111111"
  width: number;        // épaisseur en points PDF
  points: Point[];      // polyligne normalisée
};

export type Signature = {
  id: string;
  dataUrl: string;      // PNG (transparence conservée)
  x: number; y: number; // coin haut-gauche normalisé
  w: number; h: number; // largeur/hauteur normalisées
};

export type PageAnnotations = {
  strokes: Stroke[];
  signatures: Signature[];
};

export type Annotations = Record<number, PageAnnotations>; // clé = index de page

export type Tool = 'pencil' | 'signature';
```

Undo : pile de snapshots de `Annotations` (profondeur ~30). Données petites, solution simple et sans bug.

## 6. Conventions de coordonnées

Trois espaces :

1. **Points PDF** — origine en **bas à gauche**, 1/72 pouce (`page.getSize()`).
2. **Pixels affichés** — origine en haut à gauche, taille dépendante de la largeur d'affichage.
3. **Normalisé (0..1)** — espace de stockage.

```
affiché   = normalisé × tailleAffichée
normalisé = (offsetX / largeurAffichée, offsetY / hauteurAffichée)
export    : x_pdf = normalisé.x × pageWidth
            y_pdf = pageHeight − normalisé.y × pageHeight
```

Règles impératives :
- **DPR** : `canvas.width = cssWidth * devicePixelRatio`, puis `ctx.scale(dpr, dpr)`.
- **Rendu PDF** : `scale = largeurCible / page.getViewport({ scale: 1 }).width`.
- **Redimensionnement** : `ResizeObserver` → redessiner depuis les données normalisées.
- **Rotation de page** : lire `page.getRotation().angle` ; transformer les coordonnées à l'export. Les PDF non pivotés sont le cas nominal, les 4 rotations doivent être gérées.

## 7. Comportements attendus

### Chargement
- Bouton « Ouvrir un PDF » et glisser-déposer sur la zone vide.
- Chargement via `getDocument({ data })` sur un `ArrayBuffer` (pas d'URL objet, pour éviter les fuites).
- PDF chiffré : message d'erreur clair.

### Rendu
- Une page = un conteneur `position: relative` avec 3 couches :
  `[canvas PDF] → [SignatureLayer] → [DrawingCanvas]`.
- `DrawingCanvas` : `pointer-events: none` sauf outil crayon actif.
- `SignatureLayer` : interactif seulement avec l'outil signature.
- Rendu paresseux (`IntersectionObserver`) optionnel, hors périmètre initial.

### Crayon
- `pointerdown` → nouvelle stroke, `setPointerCapture`.
- `pointermove` → segments dessinés directement sur le canvas (`getCoalescedEvents` pour la fluidité), **pas** de `setState` par mouvement.
- `pointerup` → commit dans le state + entrée d'historique.
- Options : 3 couleurs (noir, bleu, rouge) × 3 épaisseurs (1/2/4 pt).
- `lineCap = round`, `lineJoin = round`.

### Signature
- Import PNG/JPG ; l'image est normalisée en PNG via canvas (un seul chemin de code).
- Insertion centrée sur la page cliquée, largeur par défaut ≈ 25 % de la page.
- Drag au pointeur, poignée de redimensionnement en bas-droite (ratio conservé), suppression par bouton `×` ou touche `Suppr`.
- Curseurs adaptés (`grab`, `nwse-resize`).

### Barre d'outils
Ouvrir · Crayon · Signature · couleur/épaisseur · Annuler · Effacer la page · Télécharger.
« Télécharger » désactivé sans PDF. « Annuler » désactivé sans historique.

### Export (`lib/exportPdf.ts`)
- `PDFDocument.load(bytes)` sur le PDF original.
- Signatures : `embedPng` + `drawImage` avec conversion normalisé → points PDF.
- Tracés : `drawSvgPath` (ancre `x: 0, y: height`) avec `borderColor`, `borderWidth`, `borderLineCap: Round`.
- Résultat : annotations **vectorielles**, nettes à tout zoom, fichier léger.
- Nom : `<nom-original>-modifie.pdf`.
- Vérifier le flip Y de `drawSvgPath` par un test de non-régression.

## 8. Pièges connus

| Piège | Parade |
|---|---|
| Pages pivotées (`/Rotate`) | Transformation inverse à l'export, testée sur les 4 angles |
| PDF chiffré | Message d'erreur explicite |
| Canvas flou | DPR + `ctx.scale` |
| StrictMode / double effet | `renderTask.cancel()` dans le cleanup |
| Gros PDF | Rendu paresseux (post-MVP) |
| Ordre d'empilement | Signatures sous les tracés (z-order fixe, assumé) |
| Mémoire | Libérer les canvas hors écran si nécessaire |

## 9. Critères d'acceptation (Definition of Done)

- [ ] Ouverture d'un PDF de 3 pages, rendu net.
- [ ] Tracés noir/bleu/rouge, 3 épaisseurs, rendu correct après redimensionnement de la fenêtre.
- [ ] Signature PNG insérable, déplaçable, redimensionnable, supprimable.
- [ ] Undo pas à pas ; « effacer la page » vide la page courante.
- [ ] PDF téléchargé et rouvert : annotations présentes, nettes, correctement positionnées.
- [ ] Aucune requête réseau après chargement de l'application.
- [ ] `npm run test` et `npm run e2e` passent.
- [ ] `npm run build` passe sans erreur TypeScript.

## 10. Commandes

```bash
npm install        # dépendances
npm run dev        # serveur de développement
npm run test       # tests unitaires (Vitest)
npm run e2e        # tests Playwright
npm run build      # build de production
```

## 11. Méthode de développement

- **TDD** : un test rouge, puis l'implémentation, puis refactor.
- Chaque tâche est livrée avec une **preuve de vérification** (tests, capture, commande).
- Travail parallèle par **worktrees Git** distincts, une tâche par agent.
- Revue qualité indépendante avant intégration.
