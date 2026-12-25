# Boink

A 100% client-side chess analysis and game review studio powered by Stockfish 18 WASM, Chessground, and a custom paper-cut halftone visual identity.

## Features

- **Live Sandbox Analysis**: Start on a clean board with Stockfish running in the browser and real-time move grading.
- **Full Game Review**: Automatic batch review (`MultiPV 2`, depth 14) with Win% curve, accuracy scores, performance-based Elo estimate, and move-by-move coaching explanations.
- **Opening Recognition**: Transposition-aware 3,865-opening ECO database (A00–E99) compiled from Lichess opening data.
- **Direct Imports**: Load recent games directly from Chess.com or Lichess usernames, paste/upload PGN/FEN, or open included classic games.
- **Board Interactions**: Full Chessground drawing support with L-shaped knight arrows, coral-red right-click square highlights, keyboard navigation, and drag-and-drop.
- **Local Caching**: Games and reviews are cached in IndexedDB for instant reopening—no backend or accounts required.

## Tech Stack

- Vite, React 19, TypeScript, Tailwind CSS v4
- `chess.js` & `chessground`
- `stockfish` 18 lite single-threaded WASM (Web Worker)
- `framer-motion` & `lucide-react`

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```
