import { BALL_COLORS, canPlace, HEIGHT, POCKETS, RADIUS, WIDTH } from './physics.js';
import { CUES, TABLES } from './equipment.js';

export const VIEW = { x: 55, y: 55, width: 1110, height: 610 };

function round(ctx, x, y, w, h, radius, color) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = color;
  ctx.fill();
}

function polygon(ctx, vertices, color, stroke) {
  ctx.beginPath();
  vertices.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function circle(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function line(ctx, x1, y1, x2, y2, color, width) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function gradient(ctx, x1, y1, x2, y2, stops) {
  const paint = ctx.createLinearGradient(x1, y1, x2, y2);
  for (const [point, color] of stops) paint.addColorStop(point, color);
  return paint;
}

function texture(ctx) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 148;
  const surface = tile.getContext('2d');
  const noise = surface.createImageData(148, 148);
  let seed = 9988211;
  for (let i = 0; i < noise.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const woven = ((i / 4) % 2 === Math.floor(i / 592) % 2) ? 4 : 0;
    const value = (seed >>> 28) - 8 + woven;
    noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = value < 0 ? 0 : 240;
    noise.data[i + 3] = Math.abs(value) * 2;
  }
  surface.putImageData(noise, 0, 0);
  return ctx.createPattern(tile, 'repeat');
}

function cushion(ctx, points, horizontal, theme) {
  const fill = gradient(ctx, 0, 0, horizontal ? 0 : 21, horizontal ? 21 : 0,
    [[0, theme.cloth], [.2, theme.highlight], [.74, theme.cushion], [1, theme.leather]]);
  ctx.lineWidth = 0.9;
  polygon(ctx, points, fill, '#102c22');
}

function drawCushions(ctx, theme) {
  for (const y of [0, HEIGHT]) {
    ctx.save();
    ctx.translate(0, y);
    if (y === 0) ctx.scale(1, -1);
    cushion(ctx, [[34, 0], [471, 0], [477, 16], [469, 20], [38, 20], [24, 15]], true, theme);
    cushion(ctx, [[529, 0], [966, 0], [976, 15], [962, 20], [531, 20], [523, 16]], true, theme);
    for (const [from, to] of [[37, 469], [531, 963]]) {
      line(ctx, from, 0, to, 0, '#72a18165', 1.1);
      line(ctx, from, -3, to, -3, '#00190f60', 4.5);
    }
    ctx.restore();
  }
  for (const x of [0, WIDTH]) {
    ctx.save();
    ctx.translate(x, 0);
    if (x === 0) ctx.scale(-1, 1);
    cushion(ctx, [[0, 34], [0, 466], [15, 476], [20, 462], [20, 38], [15, 24]], false, theme);
    line(ctx, 0, 37, 0, 463, '#72a18165', 1.1);
    line(ctx, -3, 37, -3, 463, '#00190f60', 4.5);
    ctx.restore();
  }
}

function drawPockets(ctx) {
  for (const [index, pocket] of POCKETS.entries()) {
    const middle = index % 3 === 1;
    const x = middle ? pocket.x : pocket.x > 500 ? 1002 : -2;
    const y = middle ? pocket.y + (index < 3 ? 1 : -1) : index < 3 ? -2 : 502;
    const rim = ctx.createRadialGradient(x, y, 19, x, y, middle ? 30 : 32);
    rim.addColorStop(0, '#070c09');
    rim.addColorStop(0.52, '#192219');
    rim.addColorStop(0.76, '#625445');
    rim.addColorStop(0.89, '#2d2820');
    rim.addColorStop(1, '#171a13');
    circle(ctx, x, y, middle ? 29.5 : 31, rim);
    const dark = ctx.createRadialGradient(x + 2, y + 6, 1, x, y, 25);
    dark.addColorStop(0, '#0a100c');
    dark.addColorStop(0.64, '#050907');
    dark.addColorStop(1, '#0c1510');
    circle(ctx, x, y, middle ? 24 : 25, dark);
    ctx.beginPath();
    ctx.arc(x, y, 26.2, Math.PI * 1.05, Math.PI * 1.70);
    ctx.strokeStyle = '#b6a17a58';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
}

function makeTable(theme) {
  const bg = document.createElement('canvas');
  bg.width = VIEW.width;
  bg.height = VIEW.height;
  const ctx = bg.getContext('2d');
  ctx.translate(VIEW.x, VIEW.y);
  ctx.shadowColor = '#000a';
  ctx.shadowBlur = 17;
  ctx.shadowOffsetY = 9;
  round(ctx, -44, -42, 1088, 584, 30, '#10130f');
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const metal = gradient(ctx, 0, -42, 0, 543, [[0, theme.metal], [.08, theme.body], [.88, theme.body], [1, theme.metal]]);
  round(ctx, -44, -42, 1088, 584, 30, metal);
  round(ctx, -42, -40, 1084, 580, 28, '#171b15');
  const mahogany = gradient(ctx, 0, -40, 0, 540, [[0, theme.wood[1]], [.035, theme.wood[2]], [.44, theme.wood[0]], [.95, theme.wood[1]], [1, theme.wood[3]]]);
  round(ctx, -39, -37, 1078, 574, 26, mahogany);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-38, -36, 1076, 572, 26);
  ctx.clip();
  for (let i = 0; i < 50; i++) {
    const y = i < 25 ? -38 + i * 1.16 : 506 + (i - 25) * 1.17;
    ctx.beginPath();
    ctx.moveTo(-40, y);
    ctx.bezierCurveTo(235, y + Math.sin(i) * 2, 700, y - Math.sin(i + 2) * 4, 1041, y + Math.cos(i));
    ctx.strokeStyle = i % 3 ? theme.accent + '35' : '#100c0a6e';
    ctx.lineWidth = i % 4 === 0 ? 1.3 : 0.55;
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(-33.5, -31, 1067, 562, 22);
  ctx.strokeStyle = '#b48e5861';
  ctx.lineWidth = 1.15;
  ctx.stroke();
  round(ctx, -25, -22, 1050, 544, 24, '#101e17');
  const felt = ctx.createRadialGradient(470, 183, 20, 500, 250, 585);
  felt.addColorStop(0, theme.highlight);
  felt.addColorStop(0.60, theme.cloth);
  felt.addColorStop(1, theme.cushion);
  round(ctx, -3, -3, 1006, 506, 19, felt);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-3, -3, 1006, 506, 19);
  ctx.clip();
  ctx.fillStyle = texture(ctx);
  ctx.globalAlpha = .62;
  ctx.fillRect(-3, -3, 1006, 506);
  ctx.restore();
  line(ctx, 250, 17, 250, 483, '#97b79e3a', 1.05);
  for (const x of [250, 500, 748]) {
    circle(ctx, x, 250, 3.5, '#102f2496');
    circle(ctx, x, 250, 1.6, '#9eae9485');
  }
  ctx.font = '600 24px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c6d5b01f';
  ctx.letterSpacing = '7px';
  ctx.fillText('BAIZE', 502, 296);
  drawCushions(ctx, theme);
  for (const x of [125, 250, 375, 625, 750, 875]) {
    for (const y of [-27, 527]) {
      polygon(ctx, [[x, y - 2.6], [x + 5, y], [x, y + 2.6], [x - 5, y]], '#ddc39a', '#322518');
    }
  }
  for (const y of [125, 250, 375]) {
    for (const x of [-27, 1027]) {
      polygon(ctx, [[x - 2.5, y], [x, y + 5], [x + 2.5, y], [x, y - 5]], '#ddc39a', '#322518');
    }
  }
  drawPockets(ctx);
  return bg;
}

function drawBall(ctx, ball, alpha = 1, shrink = 1) {
  const { x, y, id } = ball;
  const r = RADIUS * shrink;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = '#001a12ba';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetX = 1.9;
  ctx.shadowOffsetY = 3;
  const color = BALL_COLORS[id > 8 ? id - 8 : id];
  circle(ctx, x, y, r, id > 8 ? '#efe5ce' : color);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
  ctx.clip();
  ctx.translate(x, y);
  const rotation = id * 0.69 + (ball.vx || ball.vy ? (x + y * 0.53) / 32 : 0);
  ctx.save();
  ctx.rotate(rotation);
  if (id > 8) {
    ctx.fillStyle = color;
    ctx.fillRect(-r, -r * 0.59, 2 * r, r * 1.18);
  }
  if (id) {
    const labelX = 1.1 * shrink;
    const labelY = r * -.12;
    circle(ctx, labelX, labelY, r * .45, '#fff3dc');
    ctx.font = 'bold ' + Math.max(4, r * .62) + 'px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#191913';
    ctx.fillText(String(id), labelX, labelY + .4);
  }
  ctx.restore();
  const volume = ctx.createRadialGradient(-r * .32, -r * .38, r * .11, r * .19, r * .23, r * 1.17);
  volume.addColorStop(0, '#fffdf78f');
  volume.addColorStop(.35, '#fff9de30');
  volume.addColorStop(.62, '#111b0500');
  volume.addColorStop(.91, '#02070656');
  volume.addColorStop(1, '#0009');
  circle(ctx, 0, 0, r, volume);
  ctx.fillStyle = '#fffdf5ad';
  ctx.beginPath();
  ctx.ellipse(-r * .32, -r * .43, r * .21, r * .11, -.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAim(ctx, preview) {
  ctx.save();
  for (const [points, color, length] of [[preview.path, '#eef2d7bb', 5], [preview.cuePath, '#93e4d6ab', 3], [preview.objectPath, '#ffc98ee3', 5]]) {
    ctx.beginPath();
    ctx.setLineDash([length, 5]);
    points.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.lineWidth = 1.55;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  if (preview.contact) {
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(preview.contact.x, preview.contact.y, RADIUS, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#f5ecd7ba';
    ctx.stroke();
  }
  ctx.restore();
}

function drawCue(ctx, cue, angle, power, strike, side, theme) {
  ctx.save();
  ctx.translate(cue.x, cue.y);
  ctx.rotate(angle);
  ctx.translate(-20 - power * 17 + strike, side * RADIUS * .68);
  ctx.shadowColor = '#06160a9e';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2.6;
  const maple = gradient(ctx, -262, 0, 0, 0, [[0, theme.grip], [.41, theme.butt], [.53, theme.shaft], [1, theme.shaft]]);
  polygon(ctx, [[-264, -5.2], [-4, -2.25], [-4, 2.25], [-264, 5.2]], maple);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  polygon(ctx, [[-259, -5.1], [-153, -3.8], [-153, 3.8], [-259, 5.1]], theme.grip);
  line(ctx, -256, -2.4, -155, -1.55, theme.butt, 1.25);
  ctx.fillStyle = theme.trim;
  ctx.fillRect(-260, -5.3, 3.7, 10.6);
  ctx.fillRect(-156, -3.9, 3.2, 7.8);
  ctx.fillStyle = '#e4e5cc';
  ctx.fillRect(-7, -2.25, 6, 4.5);
  ctx.fillStyle = theme.tip;
  ctx.fillRect(-1.5, -2.3, 2.65, 4.6);
  ctx.restore();
}

export function createTable(canvas) {
  const ctx = canvas.getContext('2d');
  let bg;
  let cueStyle = CUES.maple;
  const backgrounds = new Map();
  function setTable(key) {
    if (!backgrounds.has(key)) backgrounds.set(key, makeTable(TABLES[key]));
    bg = backgrounds.get(key);
  }
  setTable('club');
  function render({ balls, aiming, angle, power, strike = 0, side, follow, preview, hand, cursor, selection, calling, fades = [], now }) {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * ratio);
    const h = Math.round(rect.height * ratio);
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(w / VIEW.width, 0, 0, h / VIEW.height, 0, 0);
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    ctx.drawImage(bg, 0, 0);
    ctx.translate(VIEW.x, VIEW.y);
    if (aiming && hand === 'kitchen') {
      ctx.fillStyle = '#ead99716';
      ctx.fillRect(0, 0, 250, HEIGHT);
      line(ctx, 250, 0, 250, HEIGHT, '#f0d394a8', 1.5);
    }
    if (calling && aiming) {
      for (const [index, p] of POCKETS.entries()) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, selection === index ? 33 : 30, 0, Math.PI * 2);
        ctx.lineWidth = selection === index ? 3 : 1.5;
        ctx.strokeStyle = selection === index ? '#ffe096' : '#d7ba78b5';
        ctx.stroke();
      }
    }
    const cue = follow ?? balls.find(ball => ball.id === 0 && !ball.out);
    if (cue && (aiming || follow) && !hand) {
      if (preview) drawAim(ctx, preview);
      drawCue(ctx, cue, angle, power, strike, side, cueStyle);
    }
    for (const ball of balls) if (!ball.out) drawBall(ctx, ball);
    for (const event of fades) {
      const progress = (now - event.at) / 175;
      if (progress >= 1) continue;
      const pocket = POCKETS[event.pocket] ?? event;
      const x = event.x + (pocket.x - event.x) * progress;
      const y = event.y + (pocket.y - event.y) * progress;
      drawBall(ctx, { id: event.id, x, y }, 1 - progress, 1 - progress * .38);
    }
    if (aiming && hand && cursor) {
      const valid = canPlace(balls, cursor.x, cursor.y, hand === 'kitchen');
      drawBall(ctx, { id: 0, ...cursor }, valid ? .71 : .32);
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, RADIUS + 4, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = valid ? '#f1d68a' : '#dc7358';
      ctx.stroke();
    }
  }
  return { render, setTable, setCue: key => { cueStyle = CUES[key]; } };
}
