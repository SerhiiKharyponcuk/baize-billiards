import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { accountsApi, currentAccount } from './accounts.js';
import { roomStore, roomsApi } from './rooms.js';
import { openStorage } from './storage.js';

const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/club-room.jpg', ['club-room.jpg', 'image/jpeg']],
  ...['game', 'physics', 'rules', 'table', 'scene', 'sound', 'equipment'].map(name => ['/' + name + '.js', [name + '.js', 'text/javascript; charset=utf-8']]),
  ...['three.module.js', 'three.core.js'].map(name => ['/vendor/' + name, ['../node_modules/three/build/' + name, 'text/javascript; charset=utf-8']]),
]);
const db = openStorage();
const rooms = roomStore(db);
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
const origin = process.env.BAIZE_HTTPS === '1' ? 'https://localhost' : 'http://localhost';

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    let result;
    if (url.pathname.startsWith('/api/')) {
      const options = { method: req.method, headers: req.headers };
      if (req.method === 'POST') Object.assign(options, { body: Readable.toWeb(req), duplex: 'half' });
      const request = new Request(url, options);
      if (url.pathname.startsWith('/api/account')) {
        result = await accountsApi(request, db, req.socket.remoteAddress);
      } else {
        result = await roomsApi(request, rooms, await currentAccount(request, db));
      }
    } else {
      const asset = files.get(url.pathname);
      if (asset && (req.method === 'GET' || req.method === 'HEAD')) {
        const data = await readFile(new URL('./public/' + asset[0], import.meta.url));
        result = new Response(req.method === 'HEAD' ? null : data, { headers: { 'Content-Type': asset[1], 'Cache-Control': 'no-cache' } });
      } else {
        result = new Response('Не знайдено', { status: 404 });
      }
    }
    res.writeHead(result.status, Object.fromEntries(result.headers));
    if (result.body) Readable.fromWeb(result.body).pipe(res);
    else res.end();
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Помилка сервера. Спробуйте ще раз.' }));
  }
}).listen(port, host, () => {
  const url = 'http://' + (host === '0.0.0.0' ? '127.0.0.1' : host) + ':' + port;
  console.log('BAIZE: ' + url);
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true });
  }
});
