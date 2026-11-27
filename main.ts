// Garuda Mail Run — the hand-in program (Node 22, standard library only).
// It copies this repository's game/ and screenshots/ into /output (or
// $MAKEFUN_OUTPUT_DIR outside the grader) and writes /output/dossier.json,
// the summary the judge reads, using the vendored make.fun library.
//
// Run it locally to check the entry before submitting:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function fail(message) {
  console.error(`garuda-mail-run: ${message}`);
  process.exit(1);
}

if (!existsSync(join(here, 'game', 'index.html'))) {
  fail('game/index.html is missing — nothing to hand in.');
}
if (!existsSync(join(here, 'screenshots'))) {
  fail('screenshots/ is missing — the judge needs three renders of the game.');
}
const shots = readdirSync(join(here, 'screenshots'))
  .filter((name) => !name.startsWith('.'))
  .filter((name) => statSync(join(here, 'screenshots', name)).isFile());
if (shots.length < 3 || shots.length > 4) {
  fail(`expected 3 or 4 screenshots, found ${shots.length}.`);
}
for (const name of shots) {
  if (statSync(join(here, 'screenshots', name)).size > 262144) {
    fail(`screenshot ${name} is over the 256 KiB cap.`);
  }
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
// Clear any stale screenshots first: a screenshot removed from the repo
// must not survive in the hand-in from an earlier run.
rmSync(join(out, 'screenshots'), { recursive: true, force: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps (from the kit's gate): only text_max_bytes shapes the
// bytes; the rest refuse an entry the scorer would refuse anyway, so a bad
// hand-in fails here, loudly, instead of silently at the gate.
const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(out, 'dossier.json'), dossier);
if (statSync(join(out, 'dossier.json')).size === 0) {
  fail('dossier.json came out empty.');
}
if (!existsSync(join(out, 'game', 'index.html'))) {
  fail('game/index.html did not reach /output.');
}
const gameFiles = readdirSync(join(out, 'game', 'src')).length;
console.log(`garuda-mail-run: handed in ${shots.length} screenshots, ` +
  `${gameFiles} game modules, dossier ${dossier.length} bytes.`);
