import { newGame, placeCue, readShot, resolveShot } from './public/rules.js';
import { bodyOf, fail, json } from './http.js';

const ROOM_TTL = 6 * 60 * 60 * 1000;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function roomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => alphabet[byte % alphabet.length]).join('');
}

function roomView(room, seat) {
  const { code, version, game, replay, seats } = room;
  const capacity = room.capacity ?? 2;
  const players = seats.map((member, i) => ({ name: member.name ?? 'Гравець ' + (i + 1) }));
  return { code, version, game, replay, seat, players, capacity, ready: seats.length === capacity, now: Date.now() };
}

function memberOf(account, index) {
  const name = account?.name ?? 'Гравець ' + (index + 1);
  return { name, accountId: account?.id ?? null, secret: account ? null : crypto.randomUUID() };
}

export async function roomsApi(request, store, account = null) {
  const url = new URL(request.url);
  const now = Date.now();
  const expires = now + ROOM_TTL;
  if (request.method === 'POST' && request.headers.get('sec-fetch-site') === 'cross-site') return fail('Недійсний запит.', 403);
  if (request.method === 'POST' && url.pathname === '/api/rooms') {
    const data = await bodyOf(request);
    const capacity = data?.capacity ?? 2;
    if (!Number.isInteger(capacity) || capacity < 2 || capacity > 6) return fail('Виберіть від 2 до 6 гравців.', 400);
    await store.sweep(now);
    const member = memberOf(account, 0);
    for (let attempt = 0; attempt < 6; attempt++) {
      const room = { code: roomCode(), version: 1, expires, capacity, seats: [member], game: newGame(0, capacity), replay: null, rack: 0 };
      if (await store.insert(room)) return json({ ...roomView(room, 0), secret: member.secret }, 201);
    }
    return fail('Не вдалося створити кімнату. Спробуйте ще раз.', 503);
  }

  const route = /^\/api\/rooms\/([A-Z2-9]{6})(?:\/(join|shot|place|restart))?$/.exec(url.pathname);
  if (!route) return fail('Кімнату не знайдено.', 404);
  const [, code, action] = route;
  if (request.method !== (action ? 'POST' : 'GET')) return fail('Непідтримуваний метод.', 405);
  const room = await store.get(code);
  if (!room || room.expires <= now) return fail('Кімнату не знайдено або її термін дії минув.', 404);
  const capacity = room.capacity ?? 2;
  const token = request.headers.get('X-Baize-Seat');
  const seat = room.seats.findIndex(member => member.accountId
    ? member.accountId === account?.id
    : Boolean(token) && (member.secret ?? member) === token);

  if (action === 'join') {
    if (seat >= 0) return json(roomView(room, seat));
    if (room.seats.length >= capacity) return fail('Усі місця за столом зайняті.', 409);
    const member = memberOf(account, room.seats.length);
    const next = { ...room, version: room.version + 1, expires, seats: [...room.seats, member] };
    if (!await store.replace(next)) return fail('До столу щойно приєднався гравець. Спробуйте ще раз.', 409);
    return json({ ...roomView(next, next.seats.length - 1), secret: member.secret });
  }
  if (seat < 0) return fail('Спочатку приєднайтеся до кімнати.', 403);
  if (!action) {
    if (url.searchParams.get('v') === String(room.version)) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    return json(roomView(room, seat));
  }

  const data = await bodyOf(request);
  if (!data || data.version !== room.version) return fail('Стіл уже змінився. Спробуйте ще раз.', 409);
  if (room.seats.length < capacity) return fail('Зачекайте, доки приєднаються всі гравці.', 409);
  if (room.replay && now < room.replay.endsAt) return fail('Зачекайте, доки кулі зупиняться.', 409);
  const next = { ...room, version: room.version + 1, expires };
  if (action === 'restart') {
    if (room.game.winner === null && seat !== 0) return fail('Під час партії стіл може скинути власник кімнати.', 403);
    next.rack++;
    next.game = newGame(next.rack % capacity, capacity);
    next.replay = null;
  } else {
    if (room.game.winner !== null || room.game.turn !== seat) return fail('Зараз хід іншого гравця.', 409);
    if (action === 'place') {
      next.game = placeCue(room.game, data.x, data.y);
      if (!next.game) return fail('Тут не можна поставити биток.', 400);
      next.replay = null;
    } else {
      const shot = readShot(data, room.game);
      if (!shot) return fail('Перевірте силу, обертання та вибір лузи.', 400);
      const result = resolveShot(room.game, shot);
      const startsAt = Date.now() + 440;
      next.game = result.game;
      next.replay = { shot, before: room.game, startsAt, endsAt: startsAt + result.duration };
    }
  }
  if (!await store.replace(next)) return fail('Стіл уже змінився. Спробуйте ще раз.', 409);
  return json(roomView(next, seat));
}

export function roomStore(database) {
  return {
    async get(code) {
      const row = await database.prepare('SELECT data FROM rooms WHERE code = ?').bind(code).first();
      return row ? JSON.parse(row.data) : null;
    },
    async insert(room) {
      const result = await database.prepare('INSERT OR IGNORE INTO rooms (code, revision, expires, data) VALUES (?, ?, ?, ?)')
        .bind(room.code, room.version, room.expires, JSON.stringify(room)).run();
      return result.meta.changes === 1;
    },
    async replace(room) {
      const result = await database.prepare('UPDATE rooms SET revision = ?, expires = ?, data = ? WHERE code = ? AND revision = ?')
        .bind(room.version, room.expires, JSON.stringify(room), room.code, room.version - 1).run();
      return result.meta.changes === 1;
    },
    sweep(now) {
      return database.prepare('DELETE FROM rooms WHERE expires <= ?').bind(now).run();
    },
  };
}
