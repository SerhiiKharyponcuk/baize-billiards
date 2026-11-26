import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('dist/pages/', root);
const files = ['styles.css', 'club-room.jpg', 'equipment.js', 'game.js', 'physics.js', 'rules.js', 'scene.js', 'sound.js', 'table.js'];
const vendor = new URL('vendor/', output);
await mkdir(vendor, { recursive: true });

const index = await readFile(new URL('public/index.html', root), 'utf8');
const page = index.replace('<html lang="uk">', '<html lang="uk" data-hosting="pages">');
if (page === index) throw new Error('GitHub Pages hosting marker could not be applied');
await Promise.all([
  writeFile(new URL('index.html', output), page),
  writeFile(new URL('.nojekyll', output), ''),
  ...files.map(name => copyFile(new URL('public/' + name, root), new URL(name, output))),
  ...['three.core.js', 'three.module.js'].map(name =>
    copyFile(new URL('node_modules/three/build/' + name, root), new URL(name, vendor))),
  copyFile(new URL('node_modules/three/LICENSE', root), new URL('LICENSE', vendor)),
]);
console.log('GitHub Pages: dist/pages/');
