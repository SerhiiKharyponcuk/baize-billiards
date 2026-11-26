import * as T from './vendor/three.module.js';
import { BALL_COLORS, canPlace, POCKETS, RADIUS } from './physics.js';
import { CUES, TABLES } from './equipment.js';

const SCALE = .01;
const R = RADIUS * SCALE;
const vec = (x, y, z) => new T.Vector3(x, y, z);
const fieldPoint = (x, z, y = 0) => vec((x - 500) * SCALE, y, (z - 250) * SCALE);

function texture(w, h, draw, color = true) {
  const image = document.createElement('canvas');
  image.width = w;
  image.height = h;
  draw(image.getContext('2d'), w, h);
  const result = new T.CanvasTexture(image);
  result.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
  result.anisotropy = 8;
  return result;
}

function clothTexture(theme) {
  const color = theme.cloth.slice(1).match(/../g).map(value => parseInt(value, 16));
  return texture(512, 256, (ctx, w, h) => {
    const data = ctx.createImageData(w, h);
    let seed = 774541;
    for (let i = 0; i < w * h; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      const variation = (seed >>> 27) - 16 + ((i + Math.floor(i / w)) % 2 ? 3 : -3);
      data.data.set([color[0] + variation * .42, color[1] + variation * .67, color[2] + variation * .57, 255], i * 4);
    }
    ctx.putImageData(data, 0, 0);
  });
}

function woodTexture(theme) {
  return texture(512, 128, (ctx, w, h) => {
    const paint = ctx.createLinearGradient(0, 0, 0, h);
    paint.addColorStop(0, theme.wood[0]);
    paint.addColorStop(.34, theme.wood[1]);
    paint.addColorStop(.67, theme.wood[2]);
    paint.addColorStop(1, theme.wood[3]);
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 205; i++) {
      const y = (i * 31.35) % h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * .35, y + Math.sin(i) * 13, w * .61, y + Math.cos(i * 1.7) * 10, w, y + Math.sin(i / 4) * 5);
      ctx.strokeStyle = i % 4 ? theme.accent + '29' : '#100b0d80';
      ctx.lineWidth = i % 3 === 0 ? 1.5 : .55;
      ctx.stroke();
    }
  });
}

function ballTexture(id) {
  const color = BALL_COLORS[id > 8 ? id - 8 : id];
  return texture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = id > 8 ? '#eee7d5' : color;
    ctx.fillRect(0, 0, w, h);
    if (id > 8) {
      ctx.fillStyle = color;
      ctx.fillRect(0, h * .27, w, h * .46);
    }
    if (id === 0) return;
    for (const x of [64, 192, 320, 448]) {
      ctx.beginPath();
      ctx.ellipse(x, h * .5, 23, 26, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fff4d9';
      ctx.fill();
      ctx.font = 'bold 33px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1b1817';
      ctx.fillText(String(id), x, h * .5 + 2);
    }
  });
}

function shadowTexture() {
  return texture(64, 64, (ctx) => {
    const shade = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
    shade.addColorStop(0, '#010906e0');
    shade.addColorStop(.42, '#01090688');
    shade.addColorStop(1, '#01090600');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 64, 64);
  });
}

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function box(parent, material, width, height, depth, x, y, z) {
  return mesh(parent, new T.BoxGeometry(width, height, depth), material, x, y, z);
}

function surface(points, bottom, depth, bevel = 0) {
  const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
  const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, steps: 1 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bottom, 0);
  return geo;
}

function environment(renderer, scene) {
  const room = new T.Scene();
  room.background = new T.Color('#222b38');
  const light = new T.MeshBasicMaterial({ color: new T.Color(2.8, 2.4, 1.9) });
  for (const x of [-4, 0, 4]) box(room, light, 2.3, .08, 1.25, x, 4.7, -.65);
  box(room, new T.MeshBasicMaterial({ color: new T.Color(.32, 1.2, 1.4) }), 13, .12, .20, 0, 1.2, -4.5);
  const generator = new T.PMREMGenerator(renderer);
  const map = generator.fromScene(room, .10, .1, 40);
  scene.environment = map.texture;
  scene.environmentIntensity = .73;
  room.traverse(object => { object.geometry?.dispose(); object.material?.dispose(); });
  generator.dispose();
}

function buildVenue(scene, contactMap) {
  const floorMap = woodTexture({ wood: ['#242121', '#393233', '#352b29', '#221d1d'], accent: '#a38972' });
  floorMap.wrapS = floorMap.wrapT = T.RepeatWrapping;
  floorMap.repeat.set(16, 32);
  const floor = new T.MeshStandardMaterial({ map: floorMap, color: '#a9a5a1', roughness: .72 });
  const seam = new T.MeshBasicMaterial({ color: '#101519' });
  box(scene, floor, 170, .25, 110, 0, -3.34, 0).receiveShadow = true;
  for (let i = -9; i <= 9; i++) {
    box(scene, seam, 68, .008, .019, 0, -3.208, i * 1.37);
  }
  const diffuse = new T.MeshBasicMaterial({ map: contactMap, transparent: true, depthWrite: false, opacity: .89 });
  const shadow = mesh(scene, new T.PlaneGeometry(16, 10), diffuse, .35, -3.205, .5);
  shadow.rotation.x = -Math.PI / 2;
  scene.add(new T.HemisphereLight('#aae6e4', '#34251b', 1.4));
  const main = new T.DirectionalLight('#ffe0ad', 1.95);
  main.position.set(-4, 8, -3);
  scene.add(main);
  const fill = new T.DirectionalLight('#91c7ef', .9);
  fill.position.set(6, 4, 5);
  scene.add(fill);
  const back = new T.PointLight('#3df0d4', 54, 15, 2);
  back.position.set(1, 1.7, -5.5);
  scene.add(back);

  const downlight = new T.SpotLight('#ffe4b7', 94, 24, Math.PI * .31, .85);
  downlight.position.set(-1.5, 7.2, -2.5);
  downlight.castShadow = true;
  downlight.shadow.mapSize.set(1024, 1024);
  downlight.shadow.normalBias = .025;
  downlight.shadow.camera.near = 3;
  downlight.shadow.camera.far = 18;
  scene.add(downlight, downlight.target);

  const brass = new T.MeshStandardMaterial({ color: '#a17b52', metalness: .65, roughness: .37 });
  const upholstery = new T.MeshStandardMaterial({ color: '#263836', roughness: .62 });
  const cabinet = new T.MeshStandardMaterial({ map: woodTexture(TABLES.club), roughness: .53 });
  const backWall = new T.MeshStandardMaterial({ color: '#161f25', roughness: .88 });
  box(scene, backWall, 35, 10, .21, 0, .8, -9.55);
  box(scene, cabinet, 35, .98, .17, 0, -2.62, -9.38);
  box(scene, brass, 35, .026, .042, 0, -2.1, -9.25);
  for (const x of [-13, -7.7, -.3, 7.1, 12.5]) box(scene, cabinet, .18, 8.8, .19, x, .7, -9.26);

  for (const x of [-3.2, 2.2]) {
    box(scene, upholstery, 4.8, .58, 1.23, x, -2.60, -7.75);
    box(scene, upholstery, 4.8, 1.24, .22, x, -2.03, -8.30);
    box(scene, cabinet, 4.72, .27, 1.22, x, -2.94, -7.76);
    for (let seat = -1; seat <= 1; seat++) box(scene, upholstery, 1.56, .22, 1.09, x + seat * 1.58, -2.27, -7.72);
  }
  box(scene, cabinet, 2.1, .16, .17, 5.75, -.15, -9.03);
  box(scene, cabinet, 2.1, .22, .17, 5.75, -2.48, -9.03);
  for (let index = 0; index < 5; index++) {
    const x = 4.92 + index * .40;
    const shaft = new T.MeshStandardMaterial({ color: ['#ae8155', '#855a43', '#dec6a2', '#6b7783', '#b49467'][index], roughness: .47 });
    mesh(scene, new T.CylinderGeometry(.021, .061, 2.31, 13), shaft, x, -1.23, -8.91).rotation.z = .025;
    mesh(scene, new T.CylinderGeometry(.059, .067, .57, 13), cabinet, x + .02, -2.06, -8.91).rotation.z = .025;
  }
  const lamp = new T.MeshStandardMaterial({ color: '#262326', metalness: .56, roughness: .4 });
  const glow = new T.MeshBasicMaterial({ color: '#f5bd80' });
  for (const x of [-5.6, .7, 6.7]) {
    mesh(scene, new T.CylinderGeometry(.022, .022, 3.1, 10), brass, x, 4.7, -6.72);
    mesh(scene, new T.CylinderGeometry(.17, .54, .42, 28), lamp, x, 3.01, -6.72);
    mesh(scene, new T.CylinderGeometry(.475, .475, .025, 26), glow, x, 2.81, -6.72);
  }
}

function buildTable(scene) {
  const wood = new T.MeshPhysicalMaterial({ color: '#eadace', roughness: .41, clearcoat: .45, clearcoatRoughness: .23, bumpScale: .018 });
  const frame = new T.MeshStandardMaterial({ color: '#262324', metalness: .42, roughness: .48 });
  const metal = new T.MeshStandardMaterial({ color: '#9b7346', metalness: .71, roughness: .41 });
  const cushion = new T.MeshStandardMaterial({ color: '#176350', roughness: .93 });
  const leather = new T.MeshStandardMaterial({ color: '#211c19', roughness: .53 });
  const black = new T.MeshBasicMaterial({ color: '#030607' });
  const marker = new T.MeshBasicMaterial({ color: '#bbb29a' });
  const underside = new T.MeshStandardMaterial({ emissive: '#7ac2e5', emissiveIntensity: .95 });
  const basePoints = [[-5.45, -2.66], [-5.19, -2.93], [5.19, -2.93], [5.45, -2.66], [5.45, 2.66], [5.19, 2.93], [-5.19, 2.93], [-5.45, 2.66]];
  mesh(scene, surface(basePoints, -.76, .32, .06), frame);
  mesh(scene, surface(basePoints, -.66, .18, .06), wood);
  mesh(scene, surface(basePoints, -.37, .020, .013), metal);
  const edgeLights = [-1, 1].map(sign => box(scene, underside, 9.8, .022, .016, 0, -.50, sign * 2.90));
  for (const x of [-4.85, 4.85]) for (const z of [-2.86, 2.86]) {
    const plate = box(scene, leather, .46, .19, .24, x, -.32, z);
    plate.rotation.y = (x * z > 0 ? -1 : 1) * .28;
    for (const side of [-1, 1]) {
      const rivet = mesh(scene, new T.SphereGeometry(.027, 9, 7), metal, x + side * .13, -.317, z + Math.sign(z) * .13);
      rivet.scale.z = .60;
    }
  }
  for (const x of [-3.55, 3.55]) {
    for (const z of [-1.9, 1.9]) {
      const leg = mesh(scene, new T.CylinderGeometry(.31, .42, 2.39, 8), wood, x, -1.95, z);
      leg.rotation.y = Math.PI / 8;
      leg.castShadow = true;
      mesh(scene, new T.CylinderGeometry(.37, .37, .065, 12), metal, x, -2.89, z);
      mesh(scene, new T.CylinderGeometry(.28, .38, .18, 12), frame, x, -3.08, z);
    }
  }
  box(scene, wood, 7.1, .36, .46, 0, -2.03, 0);
  for (const z of [-1, 1]) {
    for (const [from, to] of [[-4.72, -.29], [.29, 4.72]]) {
      box(scene, wood, to - from, .29, .29, (from + to) / 2, -.14, z * 2.7);
      mesh(scene, surface([[from, z * 2.50], [to, z * 2.50], [to + .07, z * 2.64], [from - .07, z * 2.64]], -.025, .10, .021), cushion);
      box(scene, metal, to - from - .04, .014, .021, (from + to) / 2, .004, z * 2.83);
    }
    for (const x of [-3.75, -2.5, -1.25, 1.25, 2.5, 3.75]) {
      box(scene, marker, .07, .014, .07, x, .014, z * 2.72).rotation.y = Math.PI / 4;
    }
  }
  for (const x of [-1, 1]) {
    box(scene, wood, .30, .29, 4.45, x * 5.19, -.14, 0);
    mesh(scene, surface([[x * 5.0, -2.22], [x * 5.0, 2.22], [x * 5.15, 2.31], [x * 5.15, -2.31]], -.025, .10, .023), cushion);
    box(scene, metal, .022, .014, 4.45, x * 5.32, .004, 0);
    for (const z of [-1.25, 0, 1.25]) box(scene, marker, .07, .014, .07, x * 5.2, .014, z).rotation.y = Math.PI / 4;
  }
  const cloth = new T.MeshStandardMaterial({ roughness: .98, metalness: 0, bumpScale: .019 });
  const field = [
    [-4.76,-2.50], [-.27,-2.50], [-.19,-2.39], [.19,-2.39], [.27,-2.50], [4.76,-2.50],
    [5,-2.26], [5,2.26], [4.76,2.50], [.27,2.50], [.19,2.39], [-.19,2.39], [-.27,2.50], [-4.76,2.50], [-5,2.26], [-5,-2.26],
  ];
  const shape = new T.Shape(field.map(([x, z]) => new T.Vector2(x, -z)));
  const feltGeo = new T.ShapeGeometry(shape);
  feltGeo.rotateX(-Math.PI / 2);
  mesh(scene, feltGeo, cloth).receiveShadow = true;

  const pocketRings = POCKETS.map((pocket, i) => {
    const v = fieldPoint(pocket.x, pocket.y);
    const radius = i % 3 === 1 ? .247 : .264;
    mesh(scene, new T.CylinderGeometry(radius, radius * .77, .27, 40), black, v.x, -.105, v.z);
    const ring = mesh(scene, new T.TorusGeometry(radius + .018, .034, 12, 48), leather, v.x, .014, v.z);
    ring.rotation.x = -Math.PI / 2;
    const trim = mesh(scene, new T.TorusGeometry(radius + .049, .012, 10, 48), metal, v.x, .002, v.z);
    trim.rotation.x = -Math.PI / 2;
    const selection = mesh(scene, new T.TorusGeometry(radius + .091, .012, 8, 42), new T.MeshBasicMaterial({ color: '#fae6a6', transparent: true }), v.x, .049, v.z);
    selection.rotation.x = -Math.PI / 2;
    selection.visible = false;
    return selection;
  });
  const tape = new T.MeshBasicMaterial({ color: '#c4dcc7', transparent: true, opacity: .18, depthWrite: false });
  box(scene, tape, .011, .002, 4.86, -2.5, .003, 0);
  for (const x of [-2.5, 0, 2.48]) {
    mesh(scene, new T.CylinderGeometry(.021, .021, .002, 18), tape, x, .005, 0);
  }
  const textures = new Map();
  function setTable(key) {
    const theme = TABLES[key];
    if (!theme) return;
    if (!textures.has(key)) {
      const map = clothTexture(theme);
      map.wrapS = map.wrapT = T.RepeatWrapping;
      map.repeat.set(.46, .46);
      textures.set(key, { felt: map, wood: woodTexture(theme) });
    }
    const maps = textures.get(key);
    wood.map = wood.bumpMap = maps.wood;
    cloth.map = cloth.bumpMap = maps.felt;
    for (const material of [wood, cloth]) material.needsUpdate = true;
    cushion.color.set(theme.cushion);
    frame.color.set(theme.body);
    leather.color.set(theme.leather);
    metal.color.set(theme.metal);
    edgeLights.forEach(edge => { edge.visible = key === 'tour'; });
  }
  setTable('club');
  return { pocketRings, setTable };
}

function makeCue(scene) {
  const cue = new T.Group();
  scene.add(cue);
  const shaft = new T.MeshStandardMaterial({ color: '#dab174', roughness: .37 });
  const grip = new T.MeshPhysicalMaterial({ color: '#221a17', roughness: .48, clearcoat: .3 });
  const butt = new T.MeshPhysicalMaterial({ color: '#75503a', roughness: .33, clearcoat: .53 });
  const trim = new T.MeshStandardMaterial({ color: '#b19353', roughness: .31, metalness: .66 });
  const chalk = new T.MeshStandardMaterial({ color: '#3a91a7', roughness: .83 });
  const bone = new T.MeshStandardMaterial({ color: '#e6ddc7', roughness: .42 });
  for (const [start, end, front, back, material] of [
    [0, .027, .027, .027, chalk], [.027, .087, .027, .030, bone],
    [.087, 1.83, .030, .053, shaft], [1.83, 1.91, .053, .054, trim],
    [1.91, 2.19, .054, .058, butt], [2.19, 3.05, .058, .069, grip],
    [3.05, 3.25, .069, .072, butt], [3.25, 3.28, .072, .072, trim],
  ]) {
    mesh(cue, new T.CylinderGeometry(front, back, end - start, 20), material, 0, -(start + end) / 2, 0);
  }
  for (const center of [1.96, 2.10, 3.13, 3.2]) {
    const thickness = .013;
    const radius = center < 3 ? .057 : .074;
    mesh(cue, new T.CylinderGeometry(radius, radius, thickness, 20), trim, 0, -center, 0);
  }
  function setCue(key) {
    const theme = CUES[key];
    if (!theme) return;
    shaft.color.set(theme.shaft);
    shaft.roughness = key === 'carbon' ? .54 : .37;
    grip.color.set(theme.grip);
    butt.color.set(theme.butt);
    trim.color.set(theme.trim);
    chalk.color.set(theme.tip);
  }
  setCue('maple');
  return { cue, setCue };
}

export function createScene(canvas) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
  if (!context) throw new Error('WebGL 2 is unavailable');
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.65));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.17;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.background = new T.Color('#11171c');
  scene.fog = new T.FogExp2('#11171c', .047);
  environment(renderer, scene);
  const shadowMap = shadowTexture();
  buildVenue(scene, shadowMap);
  const { pocketRings, setTable } = buildTable(scene);
  const { cue: cueMesh, setCue } = makeCue(scene);
  const ballGeo = new T.SphereGeometry(R, 36, 24);
  const shadowGeo = new T.PlaneGeometry(.40, .35);
  const shadowMat = new T.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false });
  const balls = Array.from({ length: 16 }, (_, id) => {
    const mat = new T.MeshPhysicalMaterial({ map: ballTexture(id), roughness: .19, clearcoat: 1, clearcoatRoughness: .10 });
    const body = mesh(scene, ballGeo, mat);
    body.castShadow = true;
    body.rotation.set(-.75, id * 1.651, id * .09);
    const shadow = mesh(scene, shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    return { body, shadow, key: null };
  });
  const ghost = mesh(scene, new T.TorusGeometry(R, .009, 8, 44), new T.MeshBasicMaterial({ color: '#f4edcf', transparent: true, opacity: .72 }));
  ghost.rotation.x = -Math.PI / 2;
  const handBall = mesh(scene, ballGeo, new T.MeshPhysicalMaterial({ color: '#e2f3da', roughness: .2, transparent: true, opacity: .65 }));
  const path = makePath('#f2f2d9', .72, .056);
  const cueRun = makePath('#91dfd6', .63, .031);
  const objectRun = makePath('#ffcd83', .93, .047);
  let shownPreview;
  const ray = new T.Raycaster();
  const hitPlane = new T.Plane(vec(0, 1, 0), 0);
  const camera = new T.PerspectiveCamera(35, 1.8, .03, 200);
  const look = vec(0, -.20, .05);
  const target = look.clone();
  const desired = vec(.3, 9.7, 6.55);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let desiredFov = 35;
  let mode = 'perspective';
  let w = 0;
  let h = 0;
  let lastFrame = 0;
  camera.position.copy(desired);
  camera.lookAt(target);
  const axis = vec(0, 0, 0);
  const twist = new T.Quaternion();
  const verticalAxis = vec(0, 1, 0);
  const upAxis = vec(0, 1, 0);

  function setCamera(next, angle, ball) {
    mode = next;
    desiredFov = mode === 'cue' ? 49 : mode === 'club' ? 39 : 35;
    if (mode === 'cue' && ball) {
      const point = fieldPoint(ball.x, ball.y);
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      desired.set(point.x - dx * 3.05, 1.90, point.z - dz * 3.05);
      target.set(point.x + dx * 2.04, .07, point.z + dz * 2.04);
    } else if (mode === 'club') {
      desired.set(-7.0, 4.4, Math.max(8.8, 14.6 / camera.aspect));
      target.set(0, -.70, -.55);
    } else if (mode === 'top') {
      desired.set(0, Math.max(9.85, 17.5 / camera.aspect), .025);
      target.set(0, -.07, 0);
    } else {
      desired.set(.27, Math.max(8.95, 17.6 / camera.aspect), 6.55);
      target.set(0, -.26, .07);
    }
  }

  function makePath(color, opacity, dashSize) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(660), 3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute('lineDistance', new T.BufferAttribute(new Float32Array(220), 1).setUsage(T.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    const line = new T.Line(geometry, new T.LineDashedMaterial({ color, dashSize, gapSize: .05, transparent: true, opacity }));
    line.frustumCulled = false;
    scene.add(line);
    return line;
  }

  function drawPath(line, points = []) {
    const positions = line.geometry.attributes.position;
    const distances = line.geometry.attributes.lineDistance;
    const count = Math.min(positions.count, points.length);
    let distance = 0;
    for (let i = 0; i < count; i++) {
      const p = points[i];
      if (i > 0) distance += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) * SCALE;
      positions.setXYZ(i, (p.x - 500) * SCALE, .042, (p.y - 250) * SCALE);
      distances.setX(i, distance);
    }
    positions.needsUpdate = true;
    distances.needsUpdate = true;
    line.geometry.setDrawRange(0, count);
  }

  function render({ balls: table, aiming, angle, power, side, vertical, strike = 0, follow, preview, hand, cursor, selection, calling, fades = [], now, animate, rackKey }) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    if (w !== rect.width || h !== rect.height) {
      w = rect.width;
      h = rect.height;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (mode !== 'cue') setCamera(mode);
    }
    const dt = Math.min(40, now - lastFrame || 16);
    lastFrame = now;
    const lerp = reduceMotion.matches ? 1 : 1 - Math.exp(-dt / 105);
    camera.position.lerp(desired, lerp);
    look.lerp(target, lerp);
    const fieldOfView = desiredFov - camera.fov;
    if (Math.abs(fieldOfView) > .015) {
      camera.fov += fieldOfView * lerp;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(look);
    const moving = camera.position.distanceToSquared(desired) + look.distanceToSquared(target) > .00004 || Math.abs(fieldOfView) > .02;

    for (const [index, model] of balls.entries()) {
      const ball = table.find(ball => ball.id === index && !ball.out);
      const fade = fades.find(ball => ball.id === index);
      model.body.visible = Boolean(ball || fade);
      model.shadow.visible = Boolean(ball);
      if (!model.body.visible) continue;
      if (!ball) {
        const p = Math.max(0, Math.min(1, (now - fade.at) / 175));
        const hole = POCKETS[fade.pocket] ?? fade;
        const where = fieldPoint(fade.x + (hole.x - fade.x) * p, fade.y + (hole.y - fade.y) * p, R - .37 * p * p);
        model.body.position.copy(where);
        model.body.scale.setScalar(1 - .3 * p);
        continue;
      }
      const where = fieldPoint(ball.x, ball.y, R);
      if (model.key !== rackKey) model.body.rotation.set(-.75, index * 1.651, index * .09);
      if (animate) {
        const rollSpeed = Math.hypot(ball.rollX, ball.rollY);
        if (rollSpeed > .02) {
          axis.set(ball.rollY, 0, -ball.rollX).normalize();
          model.body.quaternion.premultiply(twist.setFromAxisAngle(axis, rollSpeed * dt / (1000 * RADIUS)));
        }
        if (ball.side) model.body.quaternion.premultiply(twist.setFromAxisAngle(verticalAxis, -ball.side * dt / (1000 * RADIUS)));
      }
      model.key = rackKey;
      model.body.position.copy(where);
      model.body.scale.setScalar(1);
      model.shadow.position.set(where.x + .036, .006, where.z + .045);
    }
    const cue = follow ?? table.find(ball => ball.id === 0 && !ball.out);
    const showCue = Boolean(cue && (aiming || follow) && !hand);
    cueMesh.visible = showCue;
    path.visible = cueRun.visible = objectRun.visible = Boolean(showCue && preview);
    ghost.visible = Boolean(showCue && preview?.contact);
    if (showCue) {
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const offset = 20 + power * 17 - strike;
      const lateral = side * RADIUS * .68;
      cueMesh.position.copy(fieldPoint(cue.x - dx * offset - dz * lateral, cue.y - dz * offset + dx * lateral, R + vertical * R * .68));
      cueMesh.quaternion.setFromUnitVectors(upAxis, vec(dx, -.028, dz).normalize());
      if (preview && preview !== shownPreview) {
        drawPath(path, preview.path);
        drawPath(cueRun, preview.cuePath);
        drawPath(objectRun, preview.objectPath);
        if (preview.contact) ghost.position.copy(fieldPoint(preview.contact.x, preview.contact.y, .044));
        shownPreview = preview;
      }
    }
    handBall.visible = Boolean(hand && cursor && aiming);
    if (handBall.visible) {
      handBall.position.copy(fieldPoint(cursor.x, cursor.y, R));
      handBall.material.color.set(canPlace(table, cursor.x, cursor.y, hand === 'kitchen') ? '#e6f9d6' : '#e16a58');
    }
    pocketRings.forEach((pocket, i) => {
      pocket.visible = Boolean(calling && aiming);
      pocket.material.opacity = selection === i ? 1 : .43;
    });
    renderer.render(scene, camera);
    return moving;
  }

  function position(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((clientX - rect.left) * 2 / rect.width - 1, 1 - (clientY - rect.top) * 2 / rect.height), camera);
    const hit = ray.ray.intersectPlane(hitPlane, vec(0, 0, 0));
    return hit ? { x: hit.x / SCALE + 500, y: hit.z / SCALE + 250 } : null;
  }

  return { render, setCamera, position, setTable, setCue };
}
