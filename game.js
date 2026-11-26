import { BALL_COLORS, canPlace, HEIGHT, HZ, POCKETS, previewShot, RADIUS, startSimulation, stepSimulation, WIDTH } from './physics.js';
import { ballGroup, groupLabel, newGame, onEight, placeCue, playerLabel, readShot, resultOfShot } from './rules.js';
import { createTable, VIEW } from './table.js';
import { createScene } from './scene.js';
import { CUES, TABLES } from './equipment.js';
import { playResultSound, playSound, rollingSound, unlockSound } from './sound.js';

const $ = id => document.getElementById(id);
let canvas = $('table');
let view;
try {
  view = createScene(canvas);
  $('camera-switch').hidden = false;
} catch {
  const replacement = canvas.cloneNode();
  canvas.replaceWith(replacement);
  canvas = replacement;
  canvas.dataset.renderer = 'flat';
  view = createTable(canvas);
}
const stage = $('game-stage');
const hasServer = document.documentElement.dataset.hosting !== 'pages';
const powerInput = $('power');
const spinButton = $('spin');
const pocketSelect = $('pocket');
const onlineDialog = $('online-dialog');
const onlineFeedback = $('online-feedback');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const initialURL = new URL(location.href);
const requestedRoom = initialURL.searchParams.get('room')?.toUpperCase();
const dialogs = Array.from(document.querySelectorAll('dialog'));

let localPlayers = 3;
let state = newGame(0, localPlayers);
let account = null;
let authMode = 'login';
let animation = null;
let room = null;
let pending = false;
let disconnected = false;
let pollId;
let angle = 0;
const breakPower = .85;
let power = breakPower;
let side = 0;
let vertical = 0;
let cursor = null;
let selection = null;
let aimLocked = false;
let rackKey = 0;
let guideCache;
let guide = readPreference('guide', true);
let sound = readPreference('sound', true);
let tableChoice = readPreference('table', 'club');
let cueChoice = readPreference('cue', 'maple');
let toastTimer;
let draftFrame = 0;

function readPreference(key, fallback) {
  try { return JSON.parse(localStorage.getItem('baize-' + key)) ?? fallback; }
  catch { return fallback; }
}

function writePreference(key, value) {
  try { localStorage.setItem('baize-' + key, JSON.stringify(value)); } catch {}
}

function seatSecret(code, value) {
  try {
    if (value) sessionStorage.setItem('baize-seat-' + code, value);
    return sessionStorage.getItem('baize-seat-' + code);
  } catch { return null; }
}

function notify(text) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3600);
}

function canPlay() {
  return !animation && !pending && !disconnected && state.winner === null
    && (!room || (room.ready && room.seat === state.turn));
}

function displayName(player) {
  if (!room) return playerLabel(player);
  if (room.seat === player) return account?.name ?? 'Ви';
  return room.players[player]?.name ?? 'Вільне місце';
}

const playersLabel = count => count < 5 ? count + ' гравці' : count + ' гравців';

function setPower(value) {
  power = value;
  const percent = Math.round(value * 100);
  powerInput.value = percent;
  $('power-value').firstChild.textContent = percent;
  powerInput.parentElement.style.setProperty('--power', percent + '%');
  requestDraw();
}

function setSpin(x, y) {
  const length = Math.max(1, Math.hypot(x, y));
  side = x / length;
  vertical = y / length;
  spinButton.style.setProperty('--spin-x', (50 + side * 38) + '%');
  spinButton.style.setProperty('--spin-y', (50 - vertical * 38) + '%');
  const labels = [vertical > .12 ? 'Накат' : vertical < -.12 ? 'Відтяжка' : '', side > .12 ? 'правий закрут' : side < -.12 ? 'лівий закрут' : ''].filter(Boolean);
  $('spin-caption').textContent = Math.hypot(side, vertical) < .05
    ? 'Торкніться битка, щоб задати обертання'
    : labels.join(' · ') || 'Легке зміщення';
  requestDraw();
}

function setLocked(locked) {
  aimLocked = locked;
  const button = $('aim-lock');
  button.setAttribute('aria-pressed', String(locked));
  const label = locked ? 'Розблокувати приціл' : 'Зафіксувати приціл';
  button.setAttribute('aria-label', label);
  button.title = label + ' (A)';
  button.querySelector('use').setAttribute('href', locked ? '#i-lock' : '#i-unlock');
  $('aim-lock-label').textContent = locked ? 'Зафіксовано' : 'Приціл';
}

function updateEquipment() {
  const table = Object.hasOwn(TABLES, tableChoice) ? tableChoice : 'club';
  const cue = Object.hasOwn(CUES, cueChoice) ? cueChoice : 'maple';
  view.setTable(table);
  view.setCue(cue);
  $('table-chip').style.setProperty('--cloth', TABLES[table].cloth);
  $('equipment-summary').textContent = CUES[cue].name + ' · ' + TABLES[table].name;
  for (const item of document.querySelectorAll('[data-equipment]')) {
    item.setAttribute('aria-pressed', String(item.dataset.value === (item.dataset.equipment === 'cue' ? cue : table)));
  }
  requestDraw();
}

function equipmentCards(kind, presets) {
  const host = $(kind + '-choices');
  for (const [key, theme] of Object.entries(presets)) {
    const fragment = $('equipment-choice').content.cloneNode(true);
    const button = fragment.querySelector('button');
    const sample = fragment.querySelector('.equipment-sample');
    button.dataset.equipment = kind;
    button.dataset.value = key;
    sample.classList.add(kind + '-sample');
    sample.style.setProperty('--sample', theme.cloth ?? theme.grip);
    sample.style.setProperty('--sample-light', theme.highlight ?? theme.shaft);
    sample.style.setProperty('--rail', theme.metal ?? theme.trim);
    fragment.querySelector('strong').textContent = theme.name;
    fragment.querySelector('small').textContent = theme.description;
    host.append(fragment);
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      if (kind === 'table') tableChoice = key;
      else cueChoice = key;
      writePreference(kind, key);
      updateEquipment();
    });
  }
}

function showOutcome() {
  const panel = $('win-panel');
  const finished = !animation && state.winner !== null;
  if (!finished) {
    panel.hidden = true;
    return;
  }
  if (!panel.hidden) return;
  const won = state.winner === (room?.seat ?? state.log[0]?.turn ?? state.turn);
  panel.dataset.outcome = won ? 'win' : 'loss';
  $('result-icon').setAttribute('href', won ? '#i-trophy' : '#i-shield');
  $('win-title').textContent = room ? (won ? 'Ви перемогли!' : 'Ви програли') : displayName(state.winner) + ' перемагає';
  $('win-reason').textContent = room && !won
    ? 'Переможець · ' + displayName(state.winner)
    : state.log[0]?.message ?? '';
  const standings = $('result-standings');
  standings.replaceChildren();
  if (state.mode === 'points') {
    const scores = state.scores.map((points, player) => ({ player, points }));
    scores.sort((a, b) => b.points - a.points || Number(b.player === state.winner) - Number(a.player === state.winner));
    for (const { player, points } of scores) {
      const row = document.createElement('li');
      const name = document.createElement('span');
      const value = document.createElement('strong');
      name.textContent = displayName(player);
      value.textContent = points;
      row.append(name, value);
      standings.append(row);
    }
  }
  const particles = $('result-particles');
  particles.replaceChildren();
  if (won && !reducedMotion.matches) {
    const colors = ['#e6ad68', '#e1ddac', '#fcf1db', '#6ebbb0'];
    for (let i = 0; i < 34; i++) {
      const particle = document.createElement('i');
      particle.style.cssText = '--x:' + ((i * 137.5) % 100) + '%;--tint:' + colors[i % colors.length]
        + ';--size:' + (6 + i % 7) + 'px;--time:' + (1100 + (i * 79) % 700)
        + 'ms;--delay:' + ((i * 47) % 720) + 'ms;--drift:' + ((i * 67) % 220 - 110) + 'px;--twist:' + ((i * 138) % 910) + 'deg';
      particles.append(particle);
    }
  }
  panel.hidden = false;
  if (sound) playResultSound(won);
}

function setSound(enabled) {
  sound = enabled;
  $('sound').setAttribute('aria-pressed', String(sound));
  $('sound').setAttribute('aria-label', sound ? 'Вимкнути звук' : 'Увімкнути звук');
  $('sound').querySelector('use').setAttribute('href', sound ? '#i-sound' : '#i-mute');
  $('sound-setting').checked = sound;
  if (!sound) rollingSound();
  writePreference('sound', sound);
}

function syncHUD() {
  const board = animation ? animation.before : state;
  const active = canPlay();
  const count = room?.capacity ?? localPlayers;
  const scoreboard = $('scoreboard');
  scoreboard.dataset.players = count;
  if (scoreboard.children.length !== count) {
    scoreboard.replaceChildren(...Array.from({ length: count }, () => $('player-card').content.cloneNode(true)));
  }
  for (let index = 0; index < count; index++) {
    const group = board.groups[index];
    const card = scoreboard.children[index];
    const isTurn = board.turn === index && state.winner === null && (!room || room.ready);
    const vacant = Boolean(room && !room.players[index]);
    card.classList.toggle('active', isTurn);
    card.classList.toggle('vacant', vacant);
    card.style.setProperty('--seat-color', ['#deb479', '#7cc8bc', '#a2aef3', '#dc9e9c', '#9bc193', '#c4a5e0'][index]);
    card.querySelector('strong').textContent = displayName(index);
    const subtitle = card.querySelector('.player-info > span');
    subtitle.textContent = vacant ? 'Очікуємо гравця' : board.finalists && !board.finalists.includes(index) ? 'Глядач' : group ? groupLabel(group) : isTurn ? 'Зараз грає' : room && index === room.seat ? 'Ваше місце' : 'Очікує ходу';
    const score = card.querySelector('.player-score');
    score.hidden = count === 2 || vacant;
    const points = String(board.scores?.[index] ?? 0);
    if (score.textContent !== points) {
      if (score.textContent && !score.hidden && !reducedMotion.matches) {
        score.animate([{ transform: 'scale(1.38)', color: '#fff1db' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
      }
      score.textContent = points;
    }
    const rack = card.querySelector('.player-balls');
    rack.replaceChildren();
    for (const ball of board.balls.filter(ball => group && ballGroup(ball.id) === group).sort((a, b) => a.id - b.id)) {
      const marker = document.createElement('span');
      marker.className = 'mini-ball' + (group === 'stripe' ? ' stripe' : '') + (ball.out ? ' out' : '');
      marker.title = (ball.out ? 'Забита куля ' : 'Куля ') + ball.id;
      marker.style.setProperty('--ball', BALL_COLORS[ball.id > 8 ? ball.id - 8 : ball.id]);
      rack.append(marker);
    }
  }
  $('mode-text').textContent = room ? 'Кімната ' + room.code : 'Локальна гра';
  $('heading').textContent = count === 2 ? 'Пул 8' : 'Клубний пул';
  $('mode-description').textContent = count === 2 ? 'Класична вісімка для двох гравців.' : 'Матч на очки · ' + playersLabel(count);
  $('local-mode-label').textContent = playersLabel(localPlayers);
  $('local-mode').hidden = Boolean(room);
  $('local-mode').disabled = Boolean(animation || pending);
  $('online-label').textContent = room ? 'Кімната' : 'Грати онлайн';
  $('turn-dot').classList.toggle('wait', !active);
  let status = 'Хід гравця ' + (board.turn + 1);
  if (room) status = room.seat === board.turn ? 'Ваш хід' : 'Хід · ' + displayName(board.turn);
  if (room && !room.ready) status = 'За столом ' + room.players.length + ' / ' + room.capacity;
  if (disconnected) status = 'Відновлюємо з’єднання';
  if (animation) status = 'Кулі в русі';
  if (!animation && state.winner !== null) status = 'Партію завершено';
  $('turn-text').textContent = status;
  const calling = onEight(board) && state.winner === null && !animation;
  const placing = board.hand !== null;
  canvas.setAttribute('aria-label', placing
    ? 'Стіл для пулу. Стрілки переміщують биток. Enter підтверджує положення.'
    : 'Стіл для пулу. Стрілки вліво та вправо змінюють напрямок кия, пробіл виконує удар.');
  const last = board.log[0];
  let detail = board.breaking ? 'Розбій' : last ? last.message : '';
  if (placing) detail = board.hand === 'kitchen' ? 'Поставте биток за лінією' : 'Поставте биток';
  else if (calling) detail = 'Замовте лузу';
  if ((room && !room.ready) || animation || disconnected) detail = '';
  $('turn-detail').textContent = detail;
  $('turn-detail').title = detail;
  $('turn-detail').hidden = !detail;
  $('shoot').disabled = !active || placing || (calling && selection === null);
  $('aim-lock').disabled = !active || placing;
  powerInput.disabled = !active || placing;
  spinButton.disabled = !active || placing;
  $('spin-reset').disabled = spinButton.disabled;
  $('pocket-control').hidden = !calling;
  pocketSelect.disabled = !active || placing;
  $('restart').disabled = Boolean(animation || pending || (room && (!room.ready || disconnected || (room.seat !== 0 && state.winner === null))));
  $('rematch').disabled = disconnected || pending;
  showOutcome();
  $('room-form').hidden = Boolean(room);
  $('room-details').hidden = !room;
  if (room) {
    $('invite-code').textContent = room.code;
    $('room-status').textContent = room.ready ? 'Усі гравці за столом.' : 'За столом ' + room.players.length + ' з ' + room.capacity + '. Надішліть запрошення іншим гравцям.';
  }
  requestDraw();
}

function resetControls() {
  setLocked(false);
  cursor = null;
  selection = null;
  pocketSelect.value = '';
  setSpin(0, 0);
  if (state.breaking) {
    rackKey++;
    angle = 0;
    setPower(breakPower);
  } else {
    const cue = state.balls.find(ball => ball.id === 0);
    const group = state.groups[state.turn];
    const target = state.balls.find(ball => !ball.out && (state.mode === 'points' ? ball.id > 0 : onEight(state) ? ball.id === 8 : ballGroup(ball.id) && (!group || ballGroup(ball.id) === group)));
    if (target && cue) angle = Math.atan2(target.y - cue.y, target.x - cue.x);
  }
}

function requestDraw() {
  if (!draftFrame) draftFrame = requestAnimationFrame(drawFrame);
}

function drawFrame(now) {
  draftFrame = 0;
  let strike = 0;
  let follow;
  if (animation) {
    const elapsed = now - animation.start;
    if (elapsed >= 0) {
      if (!animation.sim) animation.sim = startSimulation(animation.before.balls, animation.shot);
      if (elapsed <= 130) {
        follow = animation.before.balls.find(ball => ball.id === 0 && !ball.out);
        const contact = 20 + animation.shot.power * 17 - RADIUS;
        strike = contact + 9 * Math.sin(elapsed / 130 * Math.PI);
      }
      const sim = animation.sim;
      const ticks = Math.floor(elapsed * HZ / 1000);
      while (sim.tick < ticks && !sim.done) stepSimulation(sim);
      const audible = elapsed < 75 || sim.tick > animation.lastTick;
      if (audible) {
        if (sound && !animation.firstFrame && elapsed < 140 && sim.events[0]?.type === 'cue') playSound(sim.events[0]);
        if (sound) sim.events.filter(event => event.type !== 'cue')
          .sort((a, b) => b.strength - a.strength).slice(0, 6).forEach(playSound);
        for (const event of sim.events) if (event.type === 'pocket') animation.fades.push({ ...event, at: now });
      }
      animation.firstFrame = true;
      animation.lastTick = sim.tick;
      sim.events.length = 0;
      animation.fades = animation.fades.filter(event => now - event.at < 178);
      if (sim.done && elapsed >= sim.tick * 1000 / HZ + 280 && now >= animation.until) {
        state = animation.result ?? resultOfShot(animation.before, animation.shot, sim);
        animation = null;
        resetControls();
        syncHUD();
      }
    } else {
      const progress = Math.max(0, 1 + elapsed / 255);
      strike = progress < .55 ? -17 * Math.sin(progress / .55 * Math.PI / 2) : -17 + (progress - .55) * 80;
    }
  }
  const stroke = (follow || (animation && !animation.sim)) && animation?.shot;
  let preview;
  if (!animation && guide && canPlay() && !state.hand) {
    if (guideCache?.balls !== state.balls || guideCache.angle !== angle || guideCache.power !== power
      || guideCache.side !== side || guideCache.vertical !== vertical) {
      guideCache = { balls: state.balls, angle, power, side, vertical, preview: previewShot(state.balls, { angle, power, side, vertical }) };
    }
    preview = guideCache.preview;
  }
  if (sound) rollingSound(animation?.sim?.balls);
  const cameraMoving = view.render({
    balls: animation?.sim?.balls ?? animation?.before.balls ?? state.balls,
    aiming: Boolean(stroke) || canPlay(),
    angle: stroke ? stroke.angle : angle,
    power: stroke ? stroke.power : power,
    side: stroke ? stroke.side : side,
    vertical: stroke ? stroke.vertical : vertical,
    strike, follow, preview, hand: state.hand, cursor,
    selection, calling: !animation && onEight(state),
    fades: animation?.fades, now, animate: Boolean(animation?.sim),
    rackKey,
  });
  if (animation || cameraMoving) requestDraw();
}

function launch(before, shot, delay, until = 0, result = null) {
  animation = { before, shot, start: performance.now() + delay, until, result, sim: null, fades: [], firstFrame: false, lastTick: 0 };
  syncHUD();
}

async function request(path, method = 'GET', data, secret) {
  const headers = {};
  if (secret) headers['X-Baize-Seat'] = secret;
  if (data) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, { method, headers, cache: 'no-store', body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(7000) });
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error ?? 'Не вдалося з’єднатися з кімнатою.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function applyRoom(snapshot, secret = room?.secret) {
  if (room?.code === snapshot.code && room.version >= snapshot.version) return;
  room = {
    code: snapshot.code, secret: snapshot.secret ?? secret, seat: snapshot.seat,
    capacity: snapshot.capacity, players: snapshot.players, ready: snapshot.ready, version: snapshot.version,
  };
  if (room.secret) seatSecret(room.code, room.secret);
  disconnected = false;
  const link = new URL(location.pathname, location.origin);
  link.searchParams.set('room', room.code);
  history.replaceState(null, '', link);
  const replay = snapshot.replay;
  if (replay && replay.endsAt > snapshot.now) {
    launch(replay.before, replay.shot, replay.startsAt - snapshot.now, performance.now() + replay.endsAt - snapshot.now, snapshot.game);
  } else {
    animation = null;
    state = snapshot.game;
    resetControls();
    syncHUD();
  }
}

async function poll() {
  const current = room;
  if (!current) return;
  try {
    const data = await request('/api/rooms/' + current.code + '?v=' + current.version, 'GET', undefined, current.secret);
    if (room?.code !== current.code || room?.secret !== current.secret) return;
    if (data) applyRoom(data);
    if (disconnected) {
      disconnected = false;
      syncHUD();
    }
  } catch (error) {
    if (room?.code !== current.code || room?.secret !== current.secret) return;
    if (error.status === 403 || error.status === 404) {
      leaveRoom();
      notify(error.message);
      return;
    }
    if (!disconnected) {
      disconnected = true;
      syncHUD();
    }
  } finally {
    if (room?.code === current.code && room?.secret === current.secret) {
      pollId = setTimeout(poll, room.ready ? (animation ? 900 : 335) : 800);
    }
  }
}

function startPoll() {
  clearTimeout(pollId);
  pollId = setTimeout(poll, 250);
}

async function roomAction(action, data = {}) {
  if (!room || pending) return;
  const current = room;
  pending = true;
  syncHUD();
  try {
    const snapshot = await request('/api/rooms/' + current.code + '/' + action, 'POST', { ...data, version: current.version }, current.secret);
    if (room?.code === current.code && room.secret === current.secret) applyRoom(snapshot);
  } catch (error) {
    notify(error.status ? error.message : 'З’єднання перервано. Перевіряємо стан кімнати.');
  } finally {
    pending = false;
    syncHUD();
  }
}

async function enterRoom(code) {
  if (pending || room) return;
  pending = true;
  $('create-room').disabled = true;
  $('join-form').querySelector('button').disabled = true;
  onlineFeedback.textContent = 'З’єднуємося…';
  try {
    const secret = code ? seatSecret(code) : null;
    const path = code ? '/api/rooms/' + code + '/join' : '/api/rooms';
    const data = await request(path, 'POST', code ? {} : { capacity: Number($('room-capacity').value) }, secret);
    applyRoom(data, secret);
    onlineFeedback.textContent = '';
    if (data.ready && onlineDialog.open) onlineDialog.close();
    startPoll();
  } catch (error) {
    onlineFeedback.textContent = error.status ? error.message : 'Сервер онлайн-гри недоступний. Спробуйте ще раз.';
  } finally {
    pending = false;
    $('create-room').disabled = false;
    $('join-form').querySelector('button').disabled = false;
    syncHUD();
  }
}

function leaveRoom() {
  clearTimeout(pollId);
  animation = null;
  room = null;
  disconnected = false;
  state = newGame(0, localPlayers);
  const url = new URL(location.href);
  url.searchParams.delete('room');
  history.replaceState(null, '', url);
  resetControls();
  syncHUD();
}

function shoot() {
  if (!canPlay()) return;
  const shot = readShot({ angle, power, side, vertical, call: selection }, state);
  if (!shot) return;
  if (sound) unlockSound();
  if (room) void roomAction('shot', shot);
  else launch(state, shot, 230);
}

function restart() {
  if (animation || pending) return;
  if (room) void roomAction('restart');
  else {
    state = newGame(state.winner === null ? 0 : (state.winner + 1) % localPlayers, localPlayers);
    resetControls();
    syncHUD();
  }
}

function tablePosition(event) {
  if (view.position) return view.position(event.clientX, event.clientY);
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * VIEW.width / rect.width - VIEW.x, y: (event.clientY - rect.top) * VIEW.height / rect.height - VIEW.y };
}

function aimAt(point) {
  const cue = state.balls.find(ball => ball.id === 0);
  if (!point || !cue || Math.hypot(point.x - cue.x, point.y - cue.y) < 3) return;
  angle = Math.atan2(point.y - cue.y, point.x - cue.x);
}

function selectPocket(index) {
  selection = index;
  pocketSelect.value = index === null ? '' : String(index);
  syncHUD();
}

function placeAt(point) {
  if (!canPlace(state.balls, point.x, point.y, state.hand === 'kitchen')) {
    notify(state.hand === 'kitchen' ? 'Поставте биток на вільне місце за лінією.' : 'Тут немає місця для битка.');
    return;
  }
  if (room) void roomAction('place', point);
  else {
    state = placeCue(state, point.x, point.y);
    resetControls();
    syncHUD();
  }
}

canvas.addEventListener('pointermove', event => {
  if (!canPlay()) return;
  cursor = tablePosition(event);
  if (!state.hand && (!aimLocked || (event.pointerType !== 'mouse' && event.buttons))) aimAt(cursor);
  requestDraw();
});
canvas.addEventListener('pointerleave', () => { cursor = null; requestDraw(); });
canvas.addEventListener('pointerdown', event => {
  if (!canPlay() || event.button !== 0) return;
  if (sound) unlockSound();
  cursor = tablePosition(event);
  if (!cursor) return;
  if (state.hand) {
    placeAt(cursor);
  } else {
    const nearest = POCKETS.findIndex(pocket => Math.hypot(pocket.x - cursor.x, pocket.y - cursor.y) < 37);
    if (nearest >= 0 && onEight(state)) {
      selectPocket(nearest);
    } else {
      aimAt(cursor);
      setLocked(true);
    }
    requestDraw();
  }
});
$('aim-lock').addEventListener('click', () => setLocked(!aimLocked));

function spinAt(event) {
  const rect = spinButton.getBoundingClientRect();
  setSpin((event.clientX - rect.left - rect.width / 2) / (rect.width * .38), (rect.top + rect.height / 2 - event.clientY) / (rect.height * .38));
}
spinButton.addEventListener('pointerdown', event => {
  if (spinButton.disabled || event.button !== 0) return;
  spinButton.setPointerCapture(event.pointerId);
  spinAt(event);
});
spinButton.addEventListener('pointermove', event => {
  if (spinButton.hasPointerCapture(event.pointerId)) spinAt(event);
});
spinButton.addEventListener('keydown', event => {
  const changes = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] };
  if (!(event.key in changes)) return;
  event.preventDefault();
  event.stopPropagation();
  const [x, y] = changes[event.key];
  setSpin(side + x, vertical + y);
});
$('spin-reset').addEventListener('click', () => setSpin(0, 0));
powerInput.addEventListener('input', () => setPower(Number(powerInput.value) / 100));
pocketSelect.addEventListener('change', () => selectPocket(pocketSelect.value === '' ? null : Number(pocketSelect.value)));
POCKETS.forEach((pocket, index) => pocketSelect.add(new Option(pocket.label, index)));
$('shoot').addEventListener('click', shoot);
$('rematch').addEventListener('click', restart);
document.addEventListener('keydown', event => {
  if (dialogs.some(dialog => dialog.open) || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === 'Escape' && stage.classList.contains('maximized')) {
    void toggleFullscreen();
    return;
  }
  if (event.target instanceof HTMLElement && event.target.matches('button, input, select, textarea, a')) return;
  if (!canPlay()) return;
  if (state.hand) {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (direction) {
      event.preventDefault();
      const step = event.shiftKey ? 26 : 7;
      const limit = state.hand === 'kitchen' ? 250 : WIDTH - RADIUS;
      const point = cursor ?? { x: Math.min(180, limit), y: HEIGHT / 2 };
      cursor = {
        x: Math.max(RADIUS, Math.min(limit, point.x + direction[0] * step)),
        y: Math.max(RADIUS, Math.min(HEIGHT - RADIUS, point.y + direction[1] * step)),
      };
      requestDraw();
    } else if (event.key === 'Enter') {
      placeAt(cursor ?? { x: 180, y: HEIGHT / 2 });
    }
    return;
  }
  if (event.code === 'Space' && !event.repeat) {
    event.preventDefault();
    shoot();
  }
  if (event.code === 'KeyA' && !event.repeat) {
    event.preventDefault();
    setLocked(!aimLocked);
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' ? -1 : 1;
    const next = angle + direction * (event.shiftKey ? .055 : .009);
    angle = Math.atan2(Math.sin(next), Math.cos(next));
    setLocked(true);
    requestDraw();
  }
});

function populateHistory() {
  const list = $('history-list');
  $('no-history').hidden = state.log.length > 0;
  list.replaceChildren();
  for (const entry of state.log) {
    const li = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = displayName(entry.turn);
    li.append(name, ' · ' + (entry.foul ? 'Фол. ' : '') + entry.message);
    list.append(li);
  }
}
document.querySelectorAll('[data-dialog]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.dialog === 'history') populateHistory();
  $(button.dataset.dialog + '-dialog').showModal();
}));
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
for (const dialog of dialogs) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
}
$('online').addEventListener('click', () => {
  onlineFeedback.textContent = '';
  onlineDialog.showModal();
});
$('local-mode').addEventListener('click', () => { $('local-capacity').value = localPlayers; });
$('local-form').addEventListener('submit', event => {
  event.preventDefault();
  if (animation || room) return;
  localPlayers = Number($('local-capacity').value);
  state = newGame(0, localPlayers);
  resetControls();
  syncHUD();
  $('local-dialog').close();
});
$('create-room').addEventListener('click', () => void enterRoom(null));
$('join-form').addEventListener('submit', event => {
  event.preventDefault();
  void enterRoom($('room-code').value.trim().toUpperCase());
});
$('leave-room').addEventListener('click', () => {
  leaveRoom();
  onlineDialog.close();
});
async function copyInvite(link) {
  if (!room) return;
  try {
    await navigator.clipboard.writeText(link ? location.href : room.code);
    onlineFeedback.textContent = link ? 'Посилання скопійовано.' : 'Код скопійовано.';
  } catch {
    onlineFeedback.textContent = link ? location.href : room.code;
  }
}
$('copy-link').addEventListener('click', () => void copyInvite(true));
$('copy-code').addEventListener('click', () => void copyInvite(false));
$('sound').addEventListener('click', () => { setSound(!sound); if (sound) unlockSound(); });
$('sound-setting').addEventListener('change', event => { setSound(event.target.checked); if (sound) unlockSound(); });
document.addEventListener('pointerdown', () => { if (sound) unlockSound(); }, { once: true });
$('guide').checked = guide;
$('guide').addEventListener('change', event => {
  guide = event.target.checked;
  writePreference('guide', guide);
  requestDraw();
});
$('restart').addEventListener('click', () => $('restart-dialog').showModal());
$('confirm-restart').addEventListener('click', () => { $('restart-dialog').close(); restart(); });
async function toggleFullscreen() {
  if (stage.classList.contains('maximized')) {
    stage.classList.remove('maximized');
    document.body.classList.remove('stage-maximized');
    requestDraw();
    return;
  }
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await stage.requestFullscreen();
  } catch {
    stage.classList.add('maximized');
    document.body.classList.add('stage-maximized');
    requestDraw();
  }
}
$('fullscreen').addEventListener('click', toggleFullscreen);
$('exit-fullscreen').addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? 'Вийти з повноекранного режиму' : 'На весь екран';
  $('fullscreen').title = label;
  $('fullscreen').setAttribute('aria-label', label);
  requestDraw();
});
const cameraButtons = [...document.querySelectorAll('[data-camera]')];
for (const button of cameraButtons) {
  button.addEventListener('click', () => {
    const ball = (animation?.sim?.balls ?? state.balls).find(ball => ball.id === 0);
    view.setCamera(button.dataset.camera, angle, ball);
    for (const item of cameraButtons) item.setAttribute('aria-pressed', String(item === button));
    requestDraw();
  });
}

function showAccount(data) {
  account = data ?? null;
  $('profile-label').textContent = account?.name ?? 'Увійти';
  $('account-panel').hidden = !account;
  $('auth-panel').hidden = Boolean(account);
  $('account-name').textContent = account?.name ?? '';
  $('account-user').textContent = account ? '@' + account.username : '';
  syncHUD();
}

function selectAuth(mode) {
  authMode = mode;
  const register = mode === 'register';
  $('auth-name-field').hidden = !register;
  $('auth-name').required = register;
  $('auth-password').autocomplete = register ? 'new-password' : 'current-password';
  $('auth-submit').textContent = register ? 'Створити акаунт' : 'Увійти';
  $('auth-feedback').textContent = '';
  for (const button of document.querySelectorAll('[data-auth]')) {
    button.setAttribute('aria-pressed', String(button.dataset.auth === mode));
  }
}

$('profile').addEventListener('click', () => {
  $('auth-feedback').textContent = '';
  $('profile-dialog').showModal();
});
for (const button of document.querySelectorAll('[data-auth]')) {
  button.addEventListener('click', () => selectAuth(button.dataset.auth));
}
$('auth-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('auth-submit');
  button.disabled = true;
  $('auth-feedback').textContent = 'Зачекайте…';
  try {
    const result = await request('/api/account/' + authMode, 'POST', {
      username: $('auth-user').value, password: $('auth-password').value, name: $('auth-name').value,
    });
    $('auth-form').reset();
    $('auth-feedback').textContent = '';
    showAccount(result.account);
  } catch (error) {
    $('auth-feedback').textContent = error.status ? error.message : 'Сервер акаунтів недоступний.';
  } finally { button.disabled = false; }
});
$('logout').addEventListener('click', async () => {
  try {
    const result = await request('/api/account/logout', 'POST', {});
    showAccount(result.account);
    if (room && !room.secret) leaveRoom();
  } catch { $('auth-feedback').textContent = 'Не вдалося завершити сеанс.'; }
});

new ResizeObserver(requestDraw).observe(canvas);
equipmentCards('table', TABLES);
equipmentCards('cue', CUES);
updateEquipment();
setSound(sound);
setPower(power);
syncHUD();
void (async () => {
  if (!hasServer) return;
  try { showAccount((await request('/api/account')).account); } catch {}
  if (/^[A-Z2-9]{6}$/.test(requestedRoom ?? '') && !room) {
    $('room-code').value = requestedRoom;
    if (!dialogs.some(dialog => dialog.open)) onlineDialog.showModal();
    if (seatSecret(requestedRoom) || account) void enterRoom(requestedRoom);
  }
})();
