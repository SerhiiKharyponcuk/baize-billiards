import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const read = name => readFile(resolve(root, name), 'utf8');
const browserFiles = [
  ['/', 'index.html', 'text/html'],
  ['/styles.css', 'styles.css', 'text/css'],
  ...['game', 'physics', 'rules', 'table', 'scene', 'sound', 'equipment'].map(name => ['/' + name + '.js', name + '.js', 'text/javascript']),
];
const assets = await Promise.all(browserFiles.map(async ([path, filename, type]) => [path, { type, text: await read('public/' + filename) }]));
assets.push(['/club-room.jpg', { type: 'image/jpeg', binary: (await readFile(resolve(root, 'public/club-room.jpg'))).toString('base64') }]);
for (const filename of ['three.module.js', 'three.core.js']) {
  assets.push(['/vendor/' + filename, { type: 'text/javascript', text: await read('node_modules/three/build/' + filename) }]);
}

// Sites takes a single Worker module. Keep the source modules reusable by the local server and browser.
async function inline(relative) {
  const source = await read(relative);
  const declaration = /^export (?=(?:async )?(?:const|function) (\w+))/gm;
  const exported = Array.from(source.matchAll(declaration), ([, name]) => name).join(', ');
  const body = source.replace(declaration, '').replace(/^import .+;\r?\n/gm, '');
  return '{\n' + body + '\nreturn { ' + exported + ' };\n}';
}

const worker = [
  'const physics = (() => ' + await inline('public/physics.js') + ')();',
  'const rules = (() => { const { canPlace, finishSimulation, HZ, POCKETS, rackBalls, spotBall, startSimulation } = physics; return (() => ' + await inline('public/rules.js') + ')(); })();',
  'const http = (() => ' + await inline('http.js') + ')();',
  'const accounts = (() => { const { bodyOf, fail, json } = http; return (() => ' + await inline('accounts.js') + ')(); })();',
  'const rooms = (() => { const { newGame, placeCue, readShot, resolveShot } = rules; const { bodyOf, fail, json } = http; return (() => ' + await inline('rooms.js') + ')(); })();',
  'const assets = new Map(' + JSON.stringify(assets) + ');',
  `export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/')) {
      if (!env.DB) return Response.json({ error: 'Сервер кімнат недоступний.' }, { status: 503 });
      if (path.startsWith('/api/account')) {
        return accounts.accountsApi(request, env.DB, request.headers.get('CF-Connecting-IP') ?? 'worker', 100000);
      }
      return rooms.roomsApi(request, rooms.roomStore(env.DB), await accounts.currentAccount(request, env.DB));
    }
    const asset = assets.get(path);
    if (!asset || !['GET', 'HEAD'].includes(request.method)) return new Response('Не знайдено', { status: 404 });
    const body = request.method === 'HEAD' ? null : asset.binary
      ? Uint8Array.from(atob(asset.binary), char => char.charCodeAt(0)) : asset.text;
    return new Response(body, {
      headers: { 'Content-Type': asset.binary ? asset.type : asset.type + '; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }
    });
  }
};`,
].join('\n');

await Promise.all([mkdir(resolve(dist, 'server'), { recursive: true }), mkdir(resolve(dist, '.openai'), { recursive: true })]);
const entry = resolve(dist, 'server/index.js');
const manifest = resolve(dist, '.openai/hosting.json');
await Promise.all([
  writeFile(entry, worker),
  copyFile(resolve(root, '.openai/hosting.json'), manifest).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return writeFile(manifest, '{ "d1": "DB" }\n');
  }),
]);
const { default: generated } = await import(pathToFileURL(entry));
const page = await generated.fetch(new Request('https://baize.example/'), {});
if (!page.ok || !(await page.text()).includes('id="table"')) throw new Error('Відсутня головна сторінка гри');
console.log('Worker зібрано: dist/server/index.js');
