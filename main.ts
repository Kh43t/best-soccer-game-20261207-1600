// Senja Cup's hand-in (Node 22, standard library only): the game is this directory's
// game/ folder — plain static files a desktop browser loads offline (game/index.html
// and its ES modules, no library and no network request) — and this program hands it
// in. It copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun
// library. Put 3 or 4 PNG or JPEG screenshots in screenshots/ (the first by name
// is the cover) and run it.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps (from the kit's reference/gate.json): only text_max_bytes
// shapes the dossier's bytes; the rest refuse an entry the scorer would refuse —
// more than 4 screenshots or one over 256 KiB, more than 993 entries in game/ or
// 48 MiB of game files in all, a path under game/ over 1000 bytes, or an
// index.html over 1 MiB. game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json, so leave them room.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}

copyTree(join(repoRoot, 'game'), join(outputDir, 'game'));
if (existsSync(join(repoRoot, 'screenshots'))) {
  copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
} else {
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const shotCount = readdirSync(join(outputDir, 'screenshots')).filter((n) => !n.startsWith('.')).length;
  console.log(
    `main.ts: Senja Cup handed in — game/ + ${shotCount} screenshot(s) copied to ${outputDir}, `
    + `dossier.json written (${dossier.length.toLocaleString('en-US')} bytes).`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of listRefusals(outputDir, caps)) console.error(`  ${line}`);
  process.exitCode = 1;
}

// ---- local refusal report: every cap the entry breaks, not just the first ----

/** One directory's entries, as { name, isDir, bytes } rows. */
function readDir(dir: string): { name: string; isDir: boolean; bytes: number }[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).map((entry) => ({
      name: entry.name,
      isDir: entry.isDirectory(),
      bytes: entry.isFile() ? lstatSync(join(dir, entry.name)).size : 0,
    }));
  } catch {
    return [];
  }
}

/** Walk `dir` collecting every file's path (relative) and size. */
function walkFiles(dir: string, prefix: string, out: { path: string; bytes: number }[]): void {
  for (const entry of readDir(dir)) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDir) walkFiles(join(dir, entry.name), rel, out);
    else out.push({ path: rel, bytes: entry.bytes });
  }
}

/**
 * Every refusal buildDossier would make of the copied tree, one line each, so a
 * local run shows the whole list instead of stopping at the first: a cap with the
 * path over it and what was measured, or another rule a file breaks.
 */
function listRefusals(out: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const num = (v: number): string => v.toLocaleString('en-US');

  const gameDir = join(out, 'game');
  const gameFiles: { path: string; bytes: number }[] = [];
  walkFiles(gameDir, '', gameFiles);
  let entries = gameFiles.length;
  const walkDirs = (dir: string): void => {
    for (const entry of readDir(dir)) {
      if (entry.isDir) {
        entries += 1;
        walkDirs(join(dir, entry.name));
      }
    }
  };
  walkDirs(gameDir);
  const gameBytes = gameFiles.reduce((sum, f) => sum + f.bytes, 0);
  if (entries > caps.game_max_files) {
    found.push(`dossier cap: game/ has ${num(entries)} files and directories (max ${num(caps.game_max_files)})`);
  }
  if (gameBytes > caps.game_max_bytes) {
    found.push(`dossier cap: game/'s files come to ${num(gameBytes)} bytes (max ${num(caps.game_max_bytes)})`);
  }
  const longPaths = gameFiles.filter((f) => Buffer.byteLength(f.path) > caps.game_path_max_bytes);
  for (const f of longPaths.slice(0, 5)) {
    found.push(`dossier cap: game/${f.path} is a path of ${num(Buffer.byteLength(f.path))} bytes (max ${num(caps.game_path_max_bytes)})`);
  }
  const index = gameFiles.find((f) => f.path === 'index.html');
  if (!index) found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  else if (index.bytes > INDEX_HTML_MAX_BYTES) {
    found.push(`dossier cap: game/index.html is ${num(index.bytes)} bytes (max ${num(INDEX_HTML_MAX_BYTES)})`);
  }

  const shotsDir = join(out, 'screenshots');
  const shots = readDir(shotsDir).filter((e) => !e.isDir && !e.name.startsWith('.'));
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (shots.length > DOSSIER_MAX_IMAGES) {
    found.push(`dossier cap: screenshots/ has ${num(shots.length)} files (max ${num(DOSSIER_MAX_IMAGES)})`);
  }
  for (const shot of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(shot.name)) {
      found.push(`dossier: screenshots/${shot.name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    if (shot.bytes > DOSSIER_MAX_BYTES) {
      found.push(`dossier cap: screenshots/${shot.name} is ${num(shot.bytes)} bytes (max ${num(DOSSIER_MAX_BYTES)})`);
    }
    const head = readFileSync(join(shotsDir, shot.name)).subarray(0, 8);
    const isPng = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) found.push(`dossier: screenshots/${shot.name} is neither a PNG nor a JPEG`);
  }
  return found;
}
