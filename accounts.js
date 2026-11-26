import { bodyOf, fail, json } from './http.js';

const encoder = new TextEncoder();
const lifetime = 14 * 24 * 3600 * 1000;
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
const secret = (size = 32) => hex(crypto.getRandomValues(new Uint8Array(size)));
const fingerprint = async token => hex(await crypto.subtle.digest('SHA-256', encoder.encode(token)));

async function passwordDigest(password, salt, iterations = 600000) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations }, key, 256));
}

function sameDigest(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function sessionToken(request) {
  return /(?:^|;\s*)baize_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.get('cookie') ?? '')?.[1];
}

function sessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return { 'Set-Cookie': 'baize_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + maxAge + secure };
}

export async function currentAccount(request, db) {
  const token = sessionToken(request);
  if (!token) return null;
  return await db.prepare(`SELECT a.id, a.username, a.display_name AS name
    FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires > ?`)
    .bind(await fingerprint(token), Date.now()).first() ?? null;
}

export async function accountsApi(request, db, ip = 'local', iterations = 600000) {
  const path = new URL(request.url).pathname;
  if (request.method === 'GET' && path === '/api/account') return json({ account: await currentAccount(request, db) });
  if (request.method !== 'POST') return fail('Непідтримуваний метод.', 405);
  if (request.headers.get('sec-fetch-site') === 'cross-site') return fail('Недійсний запит.', 403);
  if (path === '/api/account/logout') {
    const token = sessionToken(request);
    if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await fingerprint(token)).run();
    return json({ account: null }, 200, sessionCookie(request, '', 0));
  }

  const registration = path === '/api/account/register';
  if (!registration && path !== '/api/account/login') return fail('Сторінку не знайдено.', 404);
  const data = await bodyOf(request);
  const username = typeof data?.username === 'string' ? data.username.trim().toLowerCase() : '';
  const password = data?.password;
  const name = typeof data?.name === 'string' ? data.name.trim().normalize('NFC') : '';
  if (!/^[a-z0-9_.-]{3,24}$/.test(username) || typeof password !== 'string' || password.length < 8 || password.length > 160) {
    return fail('Ім’я входу має містити 3–24 латинські літери, цифри або . _ -. Пароль має містити щонайменше 8 символів.', 400);
  }
  if (registration && !/^[\p{L}\p{M}\p{N} ._'’\-]{2,24}$/u.test(name)) return fail('Введіть ім’я на 2–24 символи.', 400);

  const now = Date.now();
  const window = Math.floor(now / 300000);
  const key = await fingerprint(ip + '|' + username);
  const attempt = await db.prepare(`INSERT INTO auth_attempts (key, window, count) VALUES (?, ?, 1)
    ON CONFLICT(key) DO UPDATE SET window = excluded.window,
      count = CASE WHEN auth_attempts.window = excluded.window THEN auth_attempts.count + 1 ELSE 1 END RETURNING count`)
    .bind(key, window).first();
  if (attempt.count > 10) return fail('Забагато спроб. Спробуйте ще раз за кілька хвилин.', 429);
  if (attempt.count === 1) await db.prepare('DELETE FROM auth_attempts WHERE window < ?').bind(window - 1).run();

  let account;
  if (registration) {
    const salt = secret(16);
    const digest = String(iterations) + ':' + await passwordDigest(password, salt, iterations);
    account = { id: crypto.randomUUID(), username, name };
    const result = await db.prepare('INSERT OR IGNORE INTO accounts (id, username, display_name, salt, digest, created) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(account.id, username, name, salt, digest, now).run();
    if (result.meta.changes !== 1) return fail('Це ім’я входу вже зайнято.', 409);
  } else {
    const row = await db.prepare('SELECT id, username, display_name AS name, salt, digest FROM accounts WHERE username = ?').bind(username).first();
    const [rounds, expected] = row?.digest.split(':') ?? [iterations, '0'.repeat(64)];
    const digest = await passwordDigest(password, row?.salt ?? 'baize-login-padding', Number(rounds));
    if (!sameDigest(digest, expected) || !row) return fail('Невірне ім’я входу або пароль.', 401);
    account = { id: row.id, username: row.username, name: row.name };
  }
  const token = secret();
  const previous = sessionToken(request);
  if (previous) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await fingerprint(previous)).run();
  await db.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now).run();
  await db.prepare('INSERT INTO sessions (token_hash, account_id, expires) VALUES (?, ?, ?)').bind(await fingerprint(token), account.id, now + lifetime).run();
  return json({ account }, registration ? 201 : 200, sessionCookie(request, token, lifetime / 1000));
}
