import { canPlace, finishSimulation, HZ, POCKETS, rackBalls, spotBall, startSimulation } from './physics.js';

export const playerLabel = player => `Гравець ${player + 1}`;
export const groupLabel = group => ({ solid: 'Суцільні', stripe: 'Смугасті' })[group] ?? 'Групу не визначено';
export const ballGroup = id => id > 8 ? 'stripe' : id > 0 && id < 8 ? 'solid' : null;

export function newGame(turn = 0, players = 2) {
  return {
    balls: rackBalls(), turn, groups: Array(players).fill(null), scores: Array(players).fill(0),
    mode: players === 2 ? 'eight' : 'points', finalists: null,
    breaking: true, hand: null, winner: null, count: 0, log: [],
  };
}

export function onEight(state) {
  if (state.mode === 'points') return false;
  const group = state.groups[state.turn];
  return group !== null && !state.balls.some(ball => !ball.out && ballGroup(ball.id) === group);
}

export function placeCue(state, x, y) {
  if (!state.hand || !canPlace(state.balls, x, y, state.hand === 'kitchen')) return null;
  const balls = state.balls.map(ball => ball.id === 0 ? { id: 0, x, y } : ball);
  return { ...state, balls, hand: null };
}

export function readShot(data, state) {
  if (!data || state.hand || state.winner !== null) return null;
  const { angle, power, side, vertical, call } = data;
  if (![angle, power, side, vertical].every(Number.isFinite) || Math.abs(angle) > Math.PI * 2
    || power < 0.05 || power > 1 || Math.hypot(side, vertical) > 1.00001) return null;
  if (onEight(state) && (!Number.isInteger(call) || !POCKETS[call])) return null;
  return { angle, power, side, vertical, call: onEight(state) ? call : null };
}

export function resultOfShot(state, shot, sim) {
  const balls = sim.balls.map(({ id, x, y, out }) => ({ id, x, y, out: Boolean(out) }));
  const objectBalls = sim.pocketed.filter(ball => ball.id !== 0);
  const eight = objectBalls.find(ball => ball.id === 8);
  const scratch = sim.pocketed.some(ball => ball.id === 0);
  const player = state.turn;
  const group = state.groups[player];
  const eligible = onEight(state);
  let foul = '';
  if (scratch) foul = 'Биток у лузі';
  else if (sim.first === null) foul = 'Немає контакту з прицільною кулею';
  else if (state.breaking && !objectBalls.length && sim.cushions.size < 4) foul = 'Під час розбою менше чотирьох куль торкнулися бортів';
  else if (!state.breaking && state.mode === 'points') {
    if (!objectBalls.length && !sim.railAfterContact) foul = 'Після контакту жодна куля не дійшла до борту';
  } else if (!state.breaking) {
    const validFirst = eligible ? sim.first === 8 : group ? ballGroup(sim.first) === group : sim.first !== 8;
    if (!validFirst) foul = 'Перший контакт із чужою кулею';
    else if (!objectBalls.length && !sim.railAfterContact) foul = 'Після контакту жодна куля не дійшла до борту';
  }
  if (state.mode === 'points') return pointsResult(state, balls, objectBalls, foul);

  const groups = [...state.groups];
  let winner = null;
  let hand = null;
  let turn = 1 - player;
  let message;
  if (eight && !state.breaking) {
    winner = !foul && eligible && eight.pocket === shot.call ? player : 1 - player;
    message = winner === player ? 'Вісімка в замовленій лузі' : foul || (eligible ? 'Вісімка в іншій лузі' : 'Вісімку забито завчасно');
  } else if (foul) {
    hand = state.breaking ? 'kitchen' : 'table';
    const cue = balls.find(ball => ball.id === 0);
    cue.out = true;
    message = foul;
  } else {
    if (!state.breaking && !group && objectBalls.length) {
      groups[player] = ballGroup(objectBalls[0].id);
      groups[1 - player] = groups[player] === 'solid' ? 'stripe' : 'solid';
    }
    if (objectBalls.some(ball => state.breaking || ballGroup(ball.id) === groups[player])) turn = player;
    message = objectBalls.length ? `Забиті кулі: ${objectBalls.map(ball => ball.id).join(', ')}` : 'Без забитих куль';
  }
  if (eight && state.breaking) {
    spotBall(balls, 8);
    message += ' · Вісімка повертається на стіл';
  }
  const entry = { turn: player, message, foul: Boolean(foul), pocketed: objectBalls.map(ball => ball.id) };
  return { ...state, balls, turn, groups, breaking: false, hand, winner, count: state.count + 1, log: [entry, ...state.log].slice(0, 12) };
}

function pointsResult(state, balls, pocketed, foul) {
  const player = state.turn;
  const scores = [...state.scores];
  let finalists = state.finalists;
  let nextBalls = balls;
  let winner = null;
  let hand = null;
  const points = foul ? 0 : pocketed.length;
  let message = 'Без забитих куль';
  if (foul) {
    hand = state.breaking ? 'kitchen' : 'table';
    balls.find(ball => ball.id === 0).out = true;
    for (const ball of pocketed) spotBall(balls, ball.id);
    message = foul;
  } else if (points) {
    scores[player] += points;
    message = pocketed.map(ball => ball.id).join(', ') + ' · +' + points;
    if (finalists) {
      winner = player;
      message = 'Вирішальну кулю забито';
    } else if (balls.every(ball => ball.id === 0 || ball.out)) {
      const high = Math.max(...scores);
      finalists = scores.flatMap((score, i) => score === high ? [i] : []);
      if (finalists.length === 1) winner = finalists[0];
      else {
        nextBalls = [{ id: 0, x: 242, y: 250, out: true }, { id: 8, x: 748, y: 250 }];
        hand = 'kitchen';
        message = 'Нічия · вирішальна куля';
      }
    }
  }
  const eligible = finalists ?? scores.map((_, i) => i);
  let turn = player;
  if (!points || (hand && finalists)) {
    do { turn = (turn + 1) % scores.length; } while (!eligible.includes(turn));
  }
  const entry = { turn: player, message, foul: Boolean(foul), pocketed: foul ? [] : pocketed.map(ball => ball.id) };
  return { ...state, balls: nextBalls, turn, scores, finalists, winner, hand, breaking: false, count: state.count + 1, log: [entry, ...state.log].slice(0, 12) };
}

export function resolveShot(state, shot) {
  const sim = finishSimulation(startSimulation(state.balls, shot));
  return { game: resultOfShot(state, shot, sim), ticks: sim.tick, duration: Math.ceil(sim.tick * 1000 / HZ) + 360 };
}
