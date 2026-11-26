export const WIDTH = 1000;
export const HEIGHT = 500;
export const RADIUS = 11.25;
export const HZ = 240;
export const MAX_TICKS = HZ * 18;
export const BALL_COLORS = ['#f3ead2', '#f3bd37', '#2466bf', '#cf443d', '#744b9b', '#e98030', '#318457', '#984139', '#24252a'];

export const POCKETS = [
  { x: -6, y: -6, sink: 22, label: 'Верхня ліва' },
  { x: 500, y: -13, sink: 23, label: 'Верхня середня' },
  { x: 1006, y: -6, sink: 22, label: 'Верхня права' },
  { x: -6, y: 506, sink: 22, label: 'Нижня ліва' },
  { x: 500, y: 513, sink: 23, label: 'Нижня середня' },
  { x: 1006, y: 506, sink: 22, label: 'Нижня права' },
];

const top = [[34, 0, 471, 0], [529, 0, 966, 0], [34, 0, 24, -15], [471, 0, 477, -16], [529, 0, 523, -16], [966, 0, 976, -15]];
const left = [[0, 34, 0, 466], [0, 34, -15, 24], [0, 466, -15, 476]];
const rails = [
  ...top, ...top.map(([x1, y1, x2, y2]) => [x1, HEIGHT - y1, x2, HEIGHT - y2]),
  ...left, ...left.map(([x1, y1, x2, y2]) => [WIDTH - x1, y1, WIDTH - x2, y2]),
].map(([x, y, endX, endY]) => ({ x, y, dx: endX - x, dy: endY - y, length2: (endX - x) ** 2 + (endY - y) ** 2 }));

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const dt = 1 / HZ;
const size = RADIUS * 2;
const gravity = 3860;
const slideAcceleration = gravity * .195;
const rollingAcceleration = 46;
const stepTravel = RADIUS * .35;

export function rackBalls() {
  const balls = [{ id: 0, x: 242, y: 250 }];
  const order = [1, 11, 4, 2, 8, 14, 13, 7, 10, 6, 3, 15, 5, 9, 12];
  const gap = size + 0.14;
  let index = 0;
  for (let column = 0; column < 5; column++) {
    for (let row = 0; row <= column; row++) {
      balls.push({ id: order[index], x: 748 + column * gap * Math.sqrt(3) / 2, y: 250 + (row - column / 2) * gap });
      index++;
    }
  }
  return balls;
}

export function canPlace(balls, x, y, kitchen = false) {
  return Number.isFinite(x) && Number.isFinite(y) && x >= RADIUS && x <= (kitchen ? 250 : WIDTH - RADIUS)
    && y >= RADIUS && y <= HEIGHT - RADIUS
    && POCKETS.every(pocket => Math.hypot(pocket.x - x, pocket.y - y) > pocket.sink + 7)
    && balls.every(ball => ball.id === 0 || ball.out || Math.hypot(ball.x - x, ball.y - y) >= size + 0.3);
}

export function spotBall(balls, id, startX = 748, startY = 250) {
  const target = balls.find(ball => ball.id === id);
  const others = balls.filter(ball => ball.id !== id && !ball.out);
  for (const direction of [1, -1]) {
    for (let x = startX; x > RADIUS && x < WIDTH - RADIUS; x += direction * 1.5) {
      if (others.every(ball => Math.hypot(ball.x - x, ball.y - startY) >= size + 0.3)) {
        Object.assign(target, { x, y: startY, out: false });
        return;
      }
    }
  }
}

export function startSimulation(balls, shot) {
  const sim = {
    balls: balls.map(ball => ({ ...ball, vx: 0, vy: 0, rollX: 0, rollY: 0, side: 0 })),
    tick: 0, done: false, first: null, pocketed: [], cushions: new Set(), railAfterContact: false, events: [],
  };
  const cue = sim.balls.find(ball => ball.id === 0);
  const speed = 28 + 2600 * shot.power ** 1.52;
  const spinLength = Math.max(1, Math.hypot(shot.side, shot.vertical));
  const tipSide = shot.side / spinLength;
  const tipVertical = shot.vertical / spinLength;
  const angle = shot.angle + tipSide * (0.011 + shot.power * 0.013);
  cue.vx = Math.cos(angle) * speed;
  cue.vy = Math.sin(angle) * speed;
  cue.rollX = cue.vx * tipVertical * 1.78;
  cue.rollY = cue.vy * tipVertical * 1.78;
  cue.side = speed * tipSide * 1.22;
  sim.events.push({ type: 'cue', strength: speed, x: cue.x });
  return sim;
}

function moveBall(ball, time) {
  // Cloth first takes up the slip at the contact patch. A rolling ball then decelerates more slowly.
  const slipX = ball.vx - ball.rollX;
  const slipY = ball.vy - ball.rollY;
  const slip = Math.hypot(slipX, slipY);
  if (slip > 0.12) {
    const fraction = Math.min(1 / 3.5, slideAcceleration * time / slip);
    ball.vx -= slipX * fraction;
    ball.vy -= slipY * fraction;
    ball.rollX += slipX * fraction * 2.5;
    ball.rollY += slipY * fraction * 2.5;
  } else {
    const speed = Math.hypot(ball.vx, ball.vy);
    const fraction = speed > 1.1 ? Math.max(0, 1 - (rollingAcceleration + speed * .011) * time / speed) : 0;
    ball.vx *= fraction;
    ball.vy *= fraction;
    ball.rollX = ball.vx;
    ball.rollY = ball.vy;
  }
  ball.side = Math.sign(ball.side) * Math.max(0, Math.abs(ball.side) - (22 + .35 * Math.abs(ball.side)) * time);
  ball.x += ball.vx * time;
  ball.y += ball.vy * time;
}

function sinkBall(sim, ball) {
  const pocket = POCKETS.findIndex(({ x, y, sink }) => (ball.x - x) ** 2 + (ball.y - y) ** 2 < sink ** 2);
  if (pocket < 0 && ball.x > -30 && ball.x < WIDTH + 30 && ball.y > -30 && ball.y < HEIGHT + 30) return false;
  ball.out = true;
  ball.pocket = pocket;
  sim.pocketed.push({ id: ball.id, pocket });
  sim.events.push({ type: 'pocket', id: ball.id, pocket, x: ball.x, y: ball.y, strength: Math.hypot(ball.vx, ball.vy) });
  return true;
}

function bounce(sim, ball) {
  for (const rail of rails) {
    const t = clamp(((ball.x - rail.x) * rail.dx + (ball.y - rail.y) * rail.dy) / rail.length2, 0, 1);
    const dx = ball.x - rail.x - t * rail.dx;
    const dy = ball.y - rail.y - t * rail.dy;
    const distance2 = dx * dx + dy * dy;
    if (distance2 >= RADIUS ** 2 || distance2 < 1e-9) continue;
    const distance = Math.sqrt(distance2);
    const nx = dx / distance;
    const ny = dy / distance;
    ball.x += nx * (RADIUS - distance + 0.02);
    ball.y += ny * (RADIUS - distance + 0.02);
    const inbound = ball.vx * nx + ball.vy * ny;
    if (inbound >= -0.1) continue;
    const tangent = -ball.vx * ny + ball.vy * nx;
    const restitution = clamp(.84 + inbound * .00007, .68, .84);
    const normal = -inbound * (1 + restitution);
    const friction = clamp((ball.side - tangent) / 3.5, -normal * .14, normal * .14);
    ball.vx += nx * normal - ny * friction;
    ball.vy += ny * normal + nx * friction;
    // The cushion nose strikes above the equator and changes the rolling component too.
    ball.rollX += .39 * (nx * normal - ny * friction);
    ball.rollY += .39 * (ny * normal + nx * friction);
    ball.side -= friction * 2.5;
    if (sim.first !== null && inbound < -2) {
      sim.railAfterContact = true;
      if (ball.id !== 0) sim.cushions.add(ball.id);
    }
    if (inbound < -12) sim.events.push({ type: 'rail', id: ball.id, strength: -inbound, x: ball.x, y: ball.y });
  }
}

function collide(sim, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance2 = dx * dx + dy * dy;
  if (distance2 >= size ** 2 || distance2 < 1e-9) return;
  const distance = Math.sqrt(distance2);
  const nx = dx / distance;
  const ny = dy / distance;
  const overlap = (size - distance) * 0.5;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (approach < 0.05) return;
  if (sim.first === null && (a.id === 0 || b.id === 0)) {
    const cue = a.id === 0 ? a : b;
    sim.first = a.id || b.id;
    sim.impact = { x: cue.x, y: cue.y };
  }
  const normal = approach * 0.969;
  const shear = -(a.vx - b.vx) * ny + (a.vy - b.vy) * nx + a.side + b.side;
  const friction = .045 + .047 / (1 + Math.abs(shear) / 145);
  const tangent = clamp(shear / 7, -normal * friction, normal * friction);
  a.vx -= nx * normal - ny * tangent;
  a.vy -= ny * normal + nx * tangent;
  b.vx += nx * normal - ny * tangent;
  b.vy += ny * normal + nx * tangent;
  a.side -= tangent * 2.5;
  b.side -= tangent * 2.5;
  if (approach > 12) sim.events.push({ type: 'ball', strength: approach, x: (a.x + b.x) / 2 });
}

export function stepSimulation(sim) {
  if (sim.done) return;
  sim.tick++;
  const active = sim.balls.filter(ball => !ball.out);
  let speed2 = 0;
  for (const ball of active) speed2 = Math.max(speed2, ball.vx * ball.vx + ball.vy * ball.vy);
  const substeps = Math.max(1, Math.ceil(Math.sqrt(speed2) * dt / stepTravel));
  const time = dt / substeps;
  for (let step = 0; step < substeps; step++) {
    for (const ball of active) {
      if (ball.out) continue;
      moveBall(ball, time);
      if (!sinkBall(sim, ball)) bounce(sim, ball);
    }
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      if (a.out) continue;
      for (let j = i + 1; j < active.length; j++) {
        if (!active[j].out) collide(sim, a, active[j]);
      }
    }
  }
  sim.done = sim.tick >= MAX_TICKS || active.every(ball => ball.out || Math.hypot(ball.vx, ball.vy, ball.rollX, ball.rollY) < 3);
}

export function finishSimulation(sim) {
  while (!sim.done) {
    stepSimulation(sim);
    sim.events.length = 0;
  }
  return sim;
}

export function previewShot(balls, shot) {
  const sim = startSimulation(balls, shot);
  const cue = sim.balls.find(ball => ball.id === 0);
  const path = [{ x: cue.x, y: cue.y }];
  const cuePath = [];
  const objectPath = [];
  let endTick = HZ * 2.5;
  let bank = null;
  let object = null;

  function sample(points, ball, spacing = 8) {
    const previous = points.at(-1);
    if (!previous || (previous.x - ball.x) ** 2 + (previous.y - ball.y) ** 2 > spacing * spacing) {
      points.push({ x: ball.x, y: ball.y });
    }
  }

  while (!sim.done && !cue.out && sim.tick < endTick) {
    stepSimulation(sim);
    if (!object && sim.first !== null) {
      object = sim.balls.find(ball => ball.id === sim.first);
      path.push(sim.impact);
      cuePath.push(sim.impact);
      sample(objectPath, balls.find(ball => ball.id === object.id), 0);
      endTick = Math.min(endTick, sim.tick + 46);
    }
    if (object) {
      sample(cuePath, cue);
      sample(objectPath, object);
    } else {
      const rail = sim.events.find(event => event.type === 'rail' && event.id === 0);
      if (rail && !bank) {
        bank = { x: rail.x, y: rail.y };
        path.push(bank);
        endTick = Math.min(endTick, sim.tick + 56);
      } else if (rail) break;
      sample(path, cue);
    }
    sim.events.length = 0;
  }
  if (!object) sample(path, cue, 0);
  return { path, cuePath, objectPath, contact: sim.impact ?? bank };
}
