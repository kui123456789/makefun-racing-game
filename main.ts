// Ember Circuit's hand-in program (Node 22, standard library only). The game is this
// directory's game/ folder — plain static files a desktop browser loads offline
// (game/index.html and its ES modules, no library, no network request) — and this program
// hands it in: it copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the bytes; the others refuse an entry
// the scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files
// in game/ or 48 MiB of game files in all, or a path under game/ over 1000 bytes: game/
// counts beside /output's own 1000-entry cap, its screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is
  // over, and exit 1. The grader keeps a run's output from you, so a local run (above) is
  // where you read this before you submit.
  for (const line of dossierRefusals(out, caps)) console.error(line);
  process.exitCode = 1;
}

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where
 * buildDossier itself stops at the first: a cap with the path over it and what was measured,
 * or another rule a file breaks. It reads only directory listings and each screenshot's
 * first 8 bytes.
 */
function dossierRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };
  // game/ files, bytes and paths.
  let gameFiles = 0;
  let gameBytes = 0;
  const walk = (path: string, shown: string) => {
    for (const entry of listing(path, shown)) {
      const child = join(path, entry.name);
      const childShown = `${shown}/${entry.name}`;
      if (entry.isDirectory()) {
        gameFiles += 1;
        walk(child, childShown);
      } else if (entry.isFile()) {
        gameFiles += 1;
        try {
          gameBytes += lstatSync(child).size;
        } catch {
          found.push(`dossier: ${childShown} cannot be read`);
        }
        if (Buffer.byteLength(childShown, 'utf8') > caps.game_path_max_bytes) {
          found.push(`dossier cap: ${childShown} path is over ${n(caps.game_path_max_bytes)} bytes`);
        }
      }
    }
  };
  walk(join(dir, 'game'), 'game');
  if (gameFiles > caps.game_max_files) {
    found.push(`dossier cap: game/ holds ${n(gameFiles)} files, over ${n(caps.game_max_files)}`);
  }
  if (gameBytes > caps.game_max_bytes) {
    found.push(`dossier cap: game/ is ${n(gameBytes)} bytes, over ${n(caps.game_max_bytes)}`);
  }
  // screenshots/ count and bytes.
  const shots = listing(join(dir, 'screenshots'), 'screenshots').filter((e) => e.isFile());
  if (shots.length > caps.screenshots.max) {
    found.push(`dossier cap: screenshots/ holds ${n(shots.length)} images, over ${n(caps.screenshots.max)}`);
  }
  for (const shot of shots) {
    try {
      const size = lstatSync(join(dir, 'screenshots', shot.name)).size;
      if (size > caps.screenshots.max_bytes) {
        found.push(`dossier cap: screenshots/${shot.name} is ${n(size)} bytes, over ${n(caps.screenshots.max_bytes)}`);
      }
    } catch {
      found.push(`dossier: screenshots/${shot.name} cannot be read`);
    }
  }
  // index.html size.
  try {
    const size = lstatSync(join(dir, 'game', 'index.html')).size;
    if (size > 1048576) found.push(`dossier cap: game/index.html is ${n(size)} bytes, over 1,048,576`);
  } catch {
    found.push('dossier: game/index.html cannot be read');
  }
  if (found.length === 0) found.push('dossier: buildDossier refused the entry (see its own message above)');
  return found;
}
