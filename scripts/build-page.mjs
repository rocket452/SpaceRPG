/** Builds the game as a self-contained folder for a hosted page: node scripts/build-page.mjs <output folder> */
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'vite';

const out = process.argv[2] && path.resolve(process.argv[2]);
if (!out) throw new Error('Name an output folder');
if (existsSync(out) && readdirSync(out).length && !existsSync(path.join(out, 'index.html'))) {
  throw new Error(`${out} holds something else`);
}

await build({ base: './', publicDir: false, logLevel: 'warn', build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 2000 } });

// Only what the game loads: public/ also holds large previews and source files
for (const ship of ['RedFighter', 'Transtellar', 'Warship', 'InfraredFurtive', 'MicroRecon']) {
  for (const type of ['obj', 'mtl', 'png']) {
    const file = `assets/spaceships/${ship}/Package/${ship}.${type}`;
    cpSync(path.join('public', file), path.join(out, file));
  }
}

const page = path.join(out, 'index.html');
writeFileSync(page, readFileSync(page, 'utf8')
  .replace('<html lang="en">', '<html lang="en" data-start="zone">')
  .replace(/<title>.*<\/title>/, `<title>SpaceRPG</title>
    <meta name="claude:search" content="SpaceRPG, a low-poly 3D starship game played in the browser. Pick one of three ships and hunt common mobs in Haven Reach, an open zone with levels, gear and contracts in the style of an MMO, or fight a boss raid and four other missions. Single-player, with keyboard and mouse.">`));
