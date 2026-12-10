// Harvest Atlas — a pre-token field guide (Node 22, standard library only).
//
// Reads the sealed snapshot at /input/snapshot.json (or --input <file|dir>),
// values every pre-token protocol with the model in lib/fieldguide.ts, writes
// the ranked board to /output/board.json and the dashboard's data to
// /output/data.js, copies dashboard/ and screenshots/ across, and seals
// /output/dossier.json last with the vendored make.fun library. Two runs on
// the same snapshot write byte-identical output: no clock, no randomness, no
// network anywhere in the program.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardProblem, buildAtlas, type Snapshot } from './lib/fieldguide.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', process.env.MAKEFUN_INPUT_DIR ?? '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`harvest atlas: no snapshot at ${inputFile}\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snap = JSON.parse(readFileSync(inputFile, 'utf8')) as Snapshot;
const atlas = buildAtlas(snap);
const problem = boardProblem(atlas.rows, snap);
if (problem !== null) {
  process.stderr.write(`harvest atlas: board refused by own gate check: ${problem}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: atlas.rows })}\n`);

const payload = {
  asOf: snap.as_of,
  source: snap.source,
  floor: snap.floor_usd,
  watchlist: snap.watchlist.length,
  live: atlas.liveCount,
  early: atlas.earlyCount,
  topValue: atlas.rows[0]?.implied_value_usd ?? 0,
  validation: atlas.validation,
  rows: atlas.rows,
};
writeFileSync(join(out, 'data.js'), `window.ATLAS = ${JSON.stringify(payload)};\n`);

function copyDir(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyDir(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyDir(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`harvest atlas: screenshots/ holds ${shots.length} images, need 3\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`harvest atlas: bad screenshot name ${name}\n`);
    process.exit(1);
  }
}

// Dossier last: the scorer rebuilds it from this output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

process.stdout.write(
  `harvest atlas: ${snap.protocols.length} protocols, ${snap.watchlist.length} watchlist, ` +
  `${atlas.rows.length} pre-token rows (${atlas.earlyCount} early, ${atlas.liveCount} live set aside)\n` +
  `harvest atlas: validation concordance ${atlas.validation.concordance.toFixed(3)} ` +
  `vs tvl-only ${atlas.validation.tvlOnly.toFixed(3)} on ${atlas.validation.sample} traded peers\n`,
);
