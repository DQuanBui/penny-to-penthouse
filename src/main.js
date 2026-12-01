// Entry point.
import './ui/styles.css';
import './ui/creator.css';
import './ui/game.css';
import './ui/extra.css';
import { Game } from './core/Game.js';

const game = new Game();
game.start();
// Handy for debugging and the automated smoke test.
window.__game = game;
// mini-games load on first use (their own chunk)
window.__mg = (id, level = 0) => import('./minigames/index.js').then((m) => m.runMiniGame(game, id, level));
