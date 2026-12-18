# Marque-page — appli des sorties de livres (pour la fiancée de Rub)

Appli web installable (PWA) : sorties dark romance, romantasy, fantasy en français, anglais, espagnol.
Utilisée sur iPhone (Safari → Partager → Sur l'écran d'accueil) et Mac. Séparée des autres projets.

## Fonctionnement
- `scripts/fetch.mjs` (Node, sans dépendance) collecte et classe les livres → `data/books.json`.
  Source : Open Library (sans clé). Google Books en plus si la variable/secret `GOOGLE_BOOKS_KEY` existe.
  On ne garde que les livres **avec couverture** (choix assumé : une appli de couvertures).
  Genre par priorité : dark romance > romantasy > fantasy ; jeunesse, BD et coffrets exclus.
- `.github/workflows/update.yml` relance la collecte chaque nuit et pousse `data/books.json`. Site servi par GitHub Pages.
- Front statique sans build : `index.html`, `style.css`, `app.js`, `sw.js` (hors ligne), `manifest.webmanifest`, `icons/`.
  Pile à lire et « dernière visite » (badge Nouveau) dans le localStorage du téléphone.
- Booknode bloque les robots (403) : on ne le récupère pas, on fait seulement un lien de recherche vers lui.

## Design
Chaque genre a sa palette (variables CSS sur `html[data-genre]`) : dark #2A0F17/#E0435E, romantasy #1E1A33/#E7B9D6,
fantasy #0F2421/#CFA25B. Bodoni Moda (titres, genres) + Figtree (texte), auto-hébergées dans `fonts/` (OFL).

## Tester en local
`npx serve . -l 4400` puis http://localhost:4400 ; `node scripts/fetch.mjs` pour rafraîchir la liste (~5 min).

## Limites connues
Peu de livres en français/espagnol avec Open Library seul ; beaucoup de dates « courant 2026 ».
Pistes : clé Google Books, flux des éditeurs (Hugo, BMR, Bragelonne, Chat Noir, Titania…).
