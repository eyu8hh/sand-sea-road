// AUTO STOP — أوطوستوب · HITCH & GO · stage 01–02 playable slice.
// Isolated from the live «دقيق وسكر» root and stylized-v2: this folder copies
// only the Three.js vendor build and reads (never writes) the existing
// sandSea* localStorage keys so P11 colour/upgrades carry over untouched.
// New progress lives under its own key: autoStopSaveV1.
import * as THREE from './vendor/three.module.min.js';
import { CITIES, STATES, DRIVER_OFFERS, TRAVELERS, PLAYER_VEHICLE,
         createSession, cityById, nextCity, transition, pickupCapacity } from './state.js';

const $ = id => document.getElementById(id);
const QA = new URLSearchParams(location.search).has('qa');
const TIME_SCALE = QA ? 8 : 1;
const SAVE_KEY = 'autoStopSaveV1';

// ---- save: own key only; sandSea* read-only (P11 compatibility) ----
let save = { startCityId: 'laayoune', stats: null };
try { save = { ...save, ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }; } catch (e) { /* fresh */ }
const p11Color = localStorage.getItem('sandSeaColor');
let p11Upgrades = {};
try { p11Upgrades = JSON.parse(localStorage.getItem('sandSeaUpgrades') || '{}'); } catch (e) { /* none */ }
const p11Levels = Object.values(p11Upgrades).reduce((a, b) => a + (b | 0), 0);
function persist() {
  save.startCityId = session.startCityId;
  save.stats = session.stats;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ }
}

const session = createSession(save.startCityId);
if (save.stats) session.stats = { ...session.stats, ...save.stats };
if (!nextCity(session.startCityId, session.direction)) session.direction = -1;

// ---- renderer / scene (light: capped pixel ratio, no post-processing) ----
// perf-words: quality follows the main game's selector (read-only key);
// view counts cap how many pooled instances draw (LOD by distance).
const QUALITY = {
  eco:      { pr: 1,   shadow: 512,  dashes: 24, poles: 10, dunes: 12, palms: 7, susp: 0.55 },
  balanced: { pr: 1.5, shadow: 1024, dashes: 36, poles: 14, dunes: 18, palms: 10, susp: 0.8 },
  high:     { pr: 2,   shadow: 1024, dashes: 44, poles: 16, dunes: 22, palms: 12, susp: 1 },
  ultra:    { pr: 2.5, shadow: 2048, dashes: 44, poles: 16, dunes: 22, palms: 12, susp: 1 },
};
const qualityLevel = QUALITY[localStorage.getItem('sandSeaQuality')] ? localStorage.getItem('sandSeaQuality') : 'balanced';
const Q = QUALITY[qualityLevel];
// ---- solo-tools feedback pack (2027-01-01): jsfxr-style procedural SFX ----
// Zero audio files: pitch-slide tones synthesized in WebAudio, the same
// principle jsfxr uses. Mute lives under this slice's own key; the main
// game's sandSeaMute is only read once as the initial value (never written).
// Eco quality plays single tones; balanced and above add the arpeggio layer.
let AC = null;
let sfxMuted = localStorage.getItem('autoStopMute') !== null
  ? localStorage.getItem('autoStopMute') === '1'
  : localStorage.getItem('sandSeaMute') === '1';
const sfxCounts = {};
function initSfx() {
  if (AC) { AC.resume(); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); }
  catch (e) { /* audio optional */ }
}
addEventListener('pointerdown', initSfx, { once: true });
function tone(f0, f1, dur, type, gain, delay = 0) {
  if (!AC || sfxMuted) return;
  const t0 = AC.currentTime + delay;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(AC.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
function sfx(name) {
  sfxCounts[name] = (sfxCounts[name] || 0) + 1;
  if (sfxMuted) return;
  initSfx();
  const rich = qualityLevel !== 'eco';
  if (name === 'wave') tone(520, 940, 0.16, 'sine', 0.05);
  else if (name === 'offer') { tone(660, 660, 0.09, 'square', 0.045); tone(880, 880, 0.14, 'square', 0.045, 0.1); }
  else if (name === 'accept') { tone(988, 988, 0.08, 'square', 0.05); tone(1319, 1319, 0.22, 'square', 0.05, 0.08); }
  else if (name === 'decline') tone(330, 220, 0.2, 'triangle', 0.06); // soft: refusal is never punished
  else if (name === 'blocked') tone(160, 140, 0.18, 'square', 0.05);
  else if (name === 'pickup') { tone(523, 523, 0.1, 'triangle', 0.07); if (rich) { tone(659, 659, 0.1, 'triangle', 0.07, 0.09); tone(784, 784, 0.18, 'triangle', 0.07, 0.18); } }
  else if (name === 'success') { tone(988, 988, 0.08, 'square', 0.05); tone(1319, 1319, 0.2, 'square', 0.05, 0.08); if (rich) { tone(1568, 1568, 0.26, 'sine', 0.06, 0.2); tone(2093, 2093, 0.3, 'sine', 0.04, 0.3); } }
}
const soundBtn = $('soundBtn');
const soundLabel = () => { if (soundBtn) soundBtn.textContent = sfxMuted ? 'الصوت: صامت' : 'الصوت: يعمل'; };
soundLabel();
if (soundBtn) soundBtn.onclick = () => {
  sfxMuted = !sfxMuted;
  try { localStorage.setItem('autoStopMute', sfxMuted ? '1' : '0'); } catch (e) { /* private mode */ }
  soundLabel();
  if (!sfxMuted) sfx('accept');
};
document.body.dataset.quality = qualityLevel; // gates the success-check animation in CSS
// Lottie-style success check: replay the stroke draw each time a summary opens
function showSummary() {
  setPanel('summaryPanel');
  const el = $('successCheck');
  if (el) { el.classList.remove('play'); void el.getBoundingClientRect(); el.classList.add('play'); }
  sfx('success');
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('scene').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd3e8);
scene.fog = new THREE.Fog(0xe8cf9f, 120, 420);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 900);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0xe0b878, 1.05));
const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
sun.position.set(-40, 70, -30); sun.castShadow = true;
sun.shadow.mapSize.set(Q.shadow, Q.shadow);
sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
scene.add(sun);

const mat = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
function box(w, h, d, c, x = 0, y = 0, z = 0, r) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, r));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}

// ---- ground: sand, sea (west/left), road. Camera stays near origin; the
// world scrolls by focusS so float precision never degrades. ----
function noiseTex(base, fleck) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  g.fillStyle = fleck;
  for (let i = 0; i < 900; i++) g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); return t;
}
const sandTex = noiseTex('#e3b877', '#cfa15e');
const sand = new THREE.Mesh(new THREE.PlaneGeometry(500, 500),
  new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }));
sand.rotation.x = -Math.PI / 2; sand.position.set(60, -0.05, -120); sand.receiveShadow = true;
scene.add(sand);
const seaTex = noiseTex('#0e6e8c', '#2b93b5'); seaTex.repeat.set(8, 30);
const sea = new THREE.Mesh(new THREE.PlaneGeometry(150, 500),
  new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.35 }));
sea.rotation.x = -Math.PI / 2; sea.position.set(-82, -0.25, -120); scene.add(sea);
const shore = box(16, 0.12, 500, 0xf0dcae, -16, -0.02, -120); shore.castShadow = false; scene.add(shore);
const road = box(9, 0.1, 500, 0x33302c, 0, 0, -120, 0.95); road.castShadow = false; scene.add(road);
for (const sx of [-4.2, 4.2]) { const e = box(0.28, 0.12, 500, 0xf3e3c2, sx, 0.02, -120); e.castShadow = false; scene.add(e); }
const dummy = new THREE.Object3D();
function pooledInst(geo, material, count, cast = false) {
  const m = new THREE.InstancedMesh(geo, material, count);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true;
  scene.add(m); return m;
}
const dashMesh = pooledInst(new THREE.BoxGeometry(0.32, 0.12, 3.2), mat(0xffb347), 44);
const polePostMesh = pooledInst(new THREE.BoxGeometry(0.18, 5.4, 0.18), mat(0x5a4a38), 16, true);
const poleArmMesh = pooledInst(new THREE.BoxGeometry(1.7, 0.14, 0.14), mat(0x5a4a38), 16, true);
const duneMesh = pooledInst(new THREE.ConeGeometry(1, 1, 7), mat(0xdda96a, 1), 22);
const palmTrunkMesh = pooledInst(new THREE.CylinderGeometry(0.16, 0.24, 4.6, 6), mat(0x7a5c3e), 12, true);
const palmLeafMesh = pooledInst(new THREE.BoxGeometry(2.6, 0.08, 0.5), mat(0x3e7d46), 72, true);
dashMesh.count = Q.dashes; polePostMesh.count = poleArmMesh.count = Q.poles;
duneMesh.count = Q.dunes; palmTrunkMesh.count = Q.palms; palmLeafMesh.count = Q.palms * 6;
// city-edge buildings (generic, no landmark claims) near s=0 — batched
const buildings = new THREE.Group();
{
  const wallMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), 9);
  const roofMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(6.4, 0.4, 6.4), mat(0xb98a56), 9);
  const c = new THREE.Color();
  for (let i = 0; i < 9; i++) {
    const h = 4 + (i % 4) * 1.8, x = 25 + (i % 3) * 10, z = -i * 11 + 18;
    dummy.position.set(x, h / 2, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(6, h, 6);
    dummy.updateMatrix(); wallMesh.setMatrixAt(i, dummy.matrix);
    wallMesh.setColorAt(i, c.setHex([0xe8d9bd, 0xdfc9a3, 0xf0e4cc][i % 3]));
    dummy.position.set(x, h + 0.2, z); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    roofMesh.setMatrixAt(i, dummy.matrix);
  }
  dummy.scale.set(1, 1, 1);
  wallMesh.castShadow = roofMesh.castShadow = true;
  wallMesh.receiveShadow = roofMesh.receiveShadow = true;
  buildings.add(wallMesh, roofMesh);
}
scene.add(buildings);

function signTexture(lines, bg = '#14100c', fg = '#f3e3c2', accent = '#f2760a') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 256);
  g.fillStyle = accent; g.fillRect(0, 0, 512, 26);
  g.fillStyle = fg; g.textAlign = 'center';
  lines.forEach((ln, i) => {
    g.font = `800 ${i === 0 ? 74 : 44}px system-ui, Tahoma, sans-serif`;
    g.fillText(ln, 256, 118 + i * 66);
  });
  return new THREE.CanvasTexture(c);
}
function makeSign(w = 4.6, h = 2.3) {
  const grp = new THREE.Group();
  grp.add(box(0.16, 2.6, 0.16, 0x5a4a38, -w / 2 + 0.4, 1.3, 0));
  grp.add(box(0.16, 2.6, 0.16, 0x5a4a38, w / 2 - 0.4, 1.3, 0));
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14),
    new THREE.MeshStandardMaterial({ roughness: 0.7 }));
  board.position.y = 2.6 + h / 2 - 0.4; board.castShadow = true; grp.add(board);
  grp.userData.setText = lines => { board.material.map = signTexture(lines); board.material.needsUpdate = true; };
  return grp;
}
const citySign = makeSign(5.4, 2.7); citySign.position.set(8.6, 0, -14); citySign.rotation.y = -0.35; scene.add(citySign);
// safe waiting point: shelter + bench, off the carriageway
const shelter = new THREE.Group();
for (const [x, z] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) shelter.add(box(0.14, 2.5, 0.14, 0x5a4a38, x, 1.25, z));
const roof = box(4, 0.14, 2.8, 0xf2760a, 0, 2.6, 0); roof.rotation.z = 0.06; shelter.add(roof);
shelter.add(box(2.6, 0.14, 0.6, 0x8a6a48, 0, 0.55, 0.5));
shelter.position.set(7.6, 0, 2); scene.add(shelter);
const waitSign = makeSign(3.4, 1.7); waitSign.position.set(6.6, 0, -4); waitSign.rotation.y = -0.3;
waitSign.userData.setText(['نقطة انتظار آمنة', 'AUTO STOP']); scene.add(waitSign);

// ---- figures & vehicles (original low-poly, no brands) ----
function makeFigure(coat, skin = 0xc98d5f) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.85, 4, 10), mat(coat, 0.85));
  body.position.y = 1.05; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), mat(skin, 0.7));
  head.position.y = 1.95; head.castShadow = true; g.add(head);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.16, 12), mat(0x14100c));
  cap.position.y = 2.16; g.add(cap);
  const pack = box(0.55, 0.8, 0.34, 0xf2760a, 0, 1.15, 0.42); g.add(pack);
  const arm = box(0.16, 0.85, 0.16, coat, 0.48, 1.25, 0); arm.rotation.z = -0.25; g.add(arm);
  g.userData.arm = arm;
  return g;
}
function makeVehicle(colorHex, kind = 'pickup') {
  const g = new THREE.Group();
  const color = new THREE.Color(colorHex);
  const bodyM = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 4.9), bodyM);
  body.position.y = 0.85; body.castShadow = true; g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.95, 2.1), bodyM);
  cabin.position.set(0, 1.72, kind === 'pickup' ? -0.35 : 0.1); cabin.castShadow = true; g.add(cabin);
  const glassM = new THREE.MeshStandardMaterial({ color: 0x9fd3e8, roughness: 0.15, transparent: true, opacity: 0.55 });
  const shield = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 0.08), glassM);
  shield.position.set(0, 1.78, (kind === 'pickup' ? -0.35 : 0.1) - 1.06); shield.rotation.x = 0.18; g.add(shield);
  for (const sx of [-0.99, 0.99]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 1.8), glassM);
    win.position.set(sx, 1.8, kind === 'pickup' ? -0.35 : 0.1); g.add(win);
  }
  if (kind === 'pickup') { // open bed + cargo crates (flour & sugar nod)
    g.add(box(1.9, 0.5, 1.7, 0x2e2b24, 0, 1.35, 1.55));
    g.add(box(0.8, 0.55, 0.8, 0xf3e3c2, -0.45, 1.75, 1.5));
    g.add(box(0.8, 0.55, 0.8, 0xffffff, 0.45, 1.75, 1.6));
  }
  const wheels = [];
  const wheelG = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 16);
  for (const [x, z] of [[-1.02, -1.65], [1.02, -1.65], [-1.02, 1.65], [1.02, 1.65]]) {
    const w = new THREE.Mesh(wheelG, mat(0x1c1a17, 0.95));
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.46, z); w.castShadow = true; g.add(w); wheels.push(w);
  }
  for (const sx of [-0.72, 0.72]) {
    const hl = box(0.42, 0.24, 0.08, 0xfff3c4, sx, 0.95, -2.47); hl.material.emissive = new THREE.Color(0x776633); g.add(hl);
    const tl = box(0.42, 0.24, 0.08, 0xb02a1e, sx, 0.95, 2.47); g.add(tl);
  }
  g.userData.wheels = wheels; g.userData.cabin = cabin; g.userData.shield = shield;
  return g;
}
const playerFig = makeFigure(0x0e6e8c); scene.add(playerFig);
const npcCar = makeVehicle(0xe8e2d4, 'pickup'); npcCar.visible = false; scene.add(npcCar);
npcCar.add(box(1.85, 0.2, 0.5, 0x241d16, 0, 1.34, -1.3)); // dashboard
const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 8, 20), mat(0x14100c, 0.7));
wheel.position.set(-0.55, 1.5, -1.02); wheel.rotation.x = 0.5; npcCar.add(wheel);
const npcDriverFig = makeFigure(0x8a4a2a); npcDriverFig.scale.setScalar(0.92); npcDriverFig.visible = false; scene.add(npcDriverFig);
const ownCar = makeVehicle(/^#[0-9a-f]{6}$/i.test(p11Color || '') ? p11Color : '#f2760a', 'pickup');
scene.add(ownCar);
const travelerFigs = TRAVELERS.map((t, i) => {
  const f = makeFigure([0xb02a6e, 0x3e7d46, 0x6e3e9e][i]);
  f.position.x = 6.8; scene.add(f);
  const s = makeSign(3.2, 1.6); s.position.x = 6.6; s.rotation.y = -0.3;
  s.userData.setText([t.name, 'إلى ' + t.destName]); scene.add(s);
  const marker = new THREE.Group(); // destination flag for this traveler
  marker.add(box(0.14, 4.4, 0.14, 0x14100c, 0, 2.2, 0));
  const flag = box(1.7, 0.9, 0.06, 0xf2760a, 0.9, 3.9, 0); marker.add(flag);
  marker.position.x = 6.2; marker.visible = false; scene.add(marker);
  return { fig: f, sign: s, marker };
});

// ---- world state ----
const W = {
  focusS: 0, speed: 0,           // camera focus + displayed speed m/s
  playerS: 0, playerLat: 6.7,
  npcS: -220, npcSpeed: 0, npcVisible: false, npcLeaving: false,
  ownS: 0, ownLat: 2.2, ownSpeed: 0,
  rideDestS: 900, rideFromS: 0, stopAtS: null,
  waveCount: 0, animT: 0, animKind: null, previewId: null, previewCooldown: {},
  input: { gas: false, brake: false, left: false, right: false },
  summaryKind: null,
};
const PASS_PATTERN = [true, false, false]; // first waved vehicle passes: no guaranteed acceptance

function msg(text, ms = 3400) {
  const el = $('msg'); el.textContent = text; el.style.opacity = 1;
  clearTimeout(msg._t); msg._t = setTimeout(() => el.style.opacity = 0, ms);
}
function rows(el, pairs) {
  el.innerHTML = pairs.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
}
function setPanel(id) {
  for (const p of ['startPanel', 'offerPanel', 'pickupPanel', 'summaryPanel'])
    $(p).classList.toggle('open', p === id);
}
function actionBar(buttons) {
  const bar = $('actionBar'); bar.innerHTML = '';
  bar.classList.toggle('open', buttons.length > 0);
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.textContent = b.label; btn.className = b.primary ? 'primary' : 'ghost';
    btn.id = b.id || ''; btn.onclick = b.onClick; bar.appendChild(btn);
  }
}
const SHORT_STATE = { CHOOSE_START: 'البداية', WAITING: 'انتظار', VEHICLE_APPROACH: 'تقترب مركبة',
  RIDE_OFFER: 'عرض ركوب', BOARDING: 'صعود', PASSENGER: 'راكب', STOP_REQUESTED: 'طلب توقف',
  DROP_OFF: 'نزول آمن', DRIVER: 'سائق', PICKUP_PREVIEW: 'معاينة مسافر', PICKING_UP: 'التقاط راكب',
  PASSENGERS_ONBOARD: 'ركاب معك', DROPPING_PASSENGER: 'إنزال راكب' };
function hud() {
  $('hudState').textContent = SHORT_STATE[session.state] || STATES[session.state].ar;
  const city = cityById(session.startCityId);
  $('hudPlace').textContent = city.name;
  $('hudSpeed').textContent = Math.round(Math.abs(W.speed) * 3.6);
  const dest = session.state === 'PASSENGER' || session.state === 'STOP_REQUESTED'
    ? (session.currentOffer?.destName || '—')
    : session.onboard.length
      ? TRAVELERS.find(t => t.id === session.onboard[0]).destName
      : (nextCity(session.startCityId, session.direction)?.name || '—');
  $('hudDest').textContent = dest;
  $('onboard').innerHTML = session.onboard.map(id => {
    const t = TRAVELERS.find(x => x.id === id);
    return `<div class="chip">راكب: ${t.name} ← ${t.destName}</div>`;
  }).join('');
}
function go(to, note) {
  const r = transition(session, to, note);
  if (!r.ok) { msg(r.reason); console.warn(r.reason); }
  hud(); return r.ok;
}

// ---- start screen ----
function renderCities() {
  $('cityGrid').innerHTML = '';
  for (const c of CITIES) {
    const b = document.createElement('button');
    b.innerHTML = `${c.name}<small>${c.latin} · كم ${c.km} على الطريق</small>`;
    b.className = c.id === session.startCityId ? 'sel' : '';
    b.onclick = () => { session.startCityId = c.id; if (!nextCity(c.id, session.direction)) session.direction *= -1; renderCities(); refreshCitySign(); hud(); persist(); };
    $('cityGrid').appendChild(b);
  }
}
function refreshCitySign() {
  const c = cityById(session.startCityId);
  citySign.userData.setText([c.name, c.latin + ' · AUTO STOP']);
}
$('p11Note').textContent = p11Levels > 0 || p11Color
  ? `تقدم «دقيق وسكر» محفوظ كما هو: لون مركبتك وترقيات P11 (${p11Levels} درجة) تُقرأ فقط ولا تُعدَّل هنا.`
  : 'لا تقدم سابق في «دقيق وسكر» على هذا الجهاز — مركبتك بالبرتقالي الافتراضي، وحفظك هناك لن يُمسّ.';
renderCities(); refreshCitySign();

function resetWorld() {
  W.focusS = 0; W.speed = 0; W.playerS = 0; W.npcS = -220; W.npcSpeed = 0;
  W.npcVisible = false; W.npcLeaving = false; W.ownS = 0; W.ownLat = 2.2; W.ownSpeed = 0;
  W.stopAtS = null; W.previewId = null;
  npcCar.visible = false; npcDriverFig.visible = false; playerFig.visible = true;
  travelerFigs.forEach(({ fig, sign, marker }) => { fig.visible = true; sign.visible = true; marker.visible = false; });
}
function startHitchhiker() {
  resetWorld(); setPanel(null); $('controls').classList.remove('open');
  if (!go('WAITING', 'start hitchhiker')) return;
  waitingBar();
  msg(`نقطة انتظار آمنة عند مخرج ${cityById(session.startCityId).name} — لوّح للمركبات القادمة`);
}
function startDriver() {
  resetWorld(); setPanel(null);
  session.onboard = []; session.deliveredTravelers = []; session.declinedTravelers = [];
  if (!go('DRIVER', 'start driver')) return;
  $('controls').classList.add('open'); actionBar([]);
  msg('أنت السائق: قُد ببطء قرب المسافرين عند النقاط الآمنة لمعاينتهم');
  hud();
}
$('roleHitch').onclick = startHitchhiker;
$('roleDriver').onclick = startDriver;

function waitingBar() {
  const dest = nextCity(session.startCityId, session.direction);
  actionBar([
    { id: 'btnWave', label: 'لوّح لطلب توصيلة', primary: true, onClick: wave },
    { id: 'btnDir', label: dest ? `الاتجاه: نحو ${dest.name}` : 'الاتجاه', onClick: () => {
        if (nextCity(session.startCityId, -session.direction)) session.direction *= -1;
        waitingBar(); hud();
      } },
    { id: 'btnSwapDriver', label: 'بدّل إلى سائق', onClick: () => { if (go('DRIVER')) { $('controls').classList.add('open'); actionBar([]); resetWorld(); hud(); } } },
  ]);
}

// ---- hitchhiker flow ----
function wave() {
  if (session.state !== 'WAITING') return;
  const dest = nextCity(session.startCityId, session.direction);
  if (!dest) { msg('لا مدينة أخرى في هذا الاتجاه — بدّل الاتجاه'); return; }
  sfx('wave');
  W.waveCount++;
  W.willPass = PASS_PATTERN[(W.waveCount - 1) % PASS_PATTERN.length];
  W.npcS = W.playerS - 130; W.npcSpeed = 24; W.npcVisible = true; W.npcLeaving = false;
  npcCar.visible = true;
  actionBar([]);
  go('VEHICLE_APPROACH', W.willPass ? 'vehicle will pass' : 'vehicle stopping');
  msg('مركبة تقترب…');
}
function showOffer() {
  const offer = DRIVER_OFFERS[session.offerIndex % DRIVER_OFFERS.length];
  const from = cityById(session.startCityId);
  const dest = nextCity(session.startCityId, session.direction);
  const realKm = Math.abs(dest.km - from.km).toFixed(0);
  session.currentOffer = { ...offer, destName: offer.direct ? dest.name : `نقطة آمنة قبل ${dest.name}`,
                           destCity: dest.name, realKm };
  $('offerTitle').textContent = `${offer.driver} توقف لك`;
  rows($('offerRows'), [
    ['المركبة', offer.vehicle],
    ['الوجهة', session.currentOffer.destName],
    ['المسافة الحقيقية بين المدينتين', `${realKm} كم (مضغوطة في الشريحة)`],
    ['مقاعد حرة', offer.seatsFree],
    ['مساحة أمتعة', `${offer.luggageSpace} حقيبة`],
    ['الشروط', offer.terms],
    ['توقفات', offer.stopsAt],
  ]);
  setPanel('offerPanel');
  sfx('offer');
}
$('offerReject').onclick = () => {
  sfx('decline');
  session.stats.offersDeclined++; session.offerIndex++; persist();
  setPanel(null); W.npcLeaving = true;
  go('WAITING', 'offer declined, no penalty');
  waitingBar();
  msg('رفضت العرض بلا أي عقاب — انتظر المركبة التالية ولوّح من جديد');
};
$('offerAccept').onclick = () => {
  sfx('accept');
  setPanel(null);
  W.animKind = 'boarding'; W.animT = 0;
  go('BOARDING', 'accepted offer');
  msg('تصعد إلى المقعد الأمامي…');
};
function passengerBar() {
  actionBar([{ id: 'btnStop', label: 'اطلب التوقف عند أقرب نقطة آمنة', primary: true, onClick: requestStop }]);
}
function requestStop() {
  if (session.state !== 'PASSENGER') return;
  W.stopAtS = Math.ceil((W.npcS + 60) / 150) * 150;
  actionBar([]);
  go('STOP_REQUESTED', 'passenger requested stop');
  msg('السائق يخفف السرعة نحو نقطة آمنة…');
}
function dropOffPassenger(arrived) {
  session.stats.ridesTaken++; session.offerIndex++; persist();
  playerFig.visible = true; W.playerS = W.npcS; W.npcLeaving = true;
  go('DROP_OFF', arrived ? 'arrived' : 'requested stop');
  actionBar([]);
  const destName = session.currentOffer?.destName || '';
  $('summaryTitle').textContent = arrived ? `وصلت إلى ${destName}` : 'نزلت عند نقطة آمنة';
  $('summaryText').textContent = arrived
    ? 'انتهت الرحلة عند وجهتك. عدت إلى العالم حراً: انتظر توصيلة أخرى أو بدّل إلى سائق.'
    : 'طلبت التوقف فنزّلك السائق عند أقرب نقطة آمنة، بلا أي غرامة أو عقاب. عدت إلى العالم حراً.';
  rows($('summaryRows'), [
    ['رحلات كراكب', session.stats.ridesTaken],
    ['عروض رفضتها', session.stats.offersDeclined],
    ['ركاب أوصلتهم كسائق', session.stats.delivered],
  ]);
  W.summaryKind = 'passenger';
  showSummary(); hud();
}

// ---- driver flow ----
function showPickup(t) {
  W.previewId = t.id;
  const cap = pickupCapacity(session, t);
  $('pickupTitle').textContent = `${t.name} ينتظر عند نقطة آمنة`;
  rows($('pickupRows'), [
    ['الوجهة', t.destName],
    ['المسافة داخل الشريحة', `${Math.round(t.destAt - W.ownS)} م (مضغوطة)`],
    ['الأمتعة', `${t.luggage} حقيبة`],
    ['احتياج', t.need],
    ['المساهمة', t.contribution],
    ['مقاعد مركبتك', `${session.onboard.length}/${PLAYER_VEHICLE.seats} مشغولة`],
    ['سعة الأمتعة', `${PLAYER_VEHICLE.luggageCapacity} حقيبة`],
  ]);
  $('pickupAccept').disabled = !cap.ok;
  $('pickupNote').textContent = cap.ok
    ? 'الرفض خيار طبيعي بلا عقاب — يكمل المسافر انتظاره.'
    : `لا يمكن قبوله الآن: ${cap.reason}. الرفض بلا عقاب.`;
  setPanel('pickupPanel');
  sfx(cap.ok ? 'offer' : 'blocked');
}
$('pickupReject').onclick = () => {
  sfx('decline');
  const t = TRAVELERS.find(x => x.id === W.previewId);
  if (t && !session.declinedTravelers.includes(t.id)) session.declinedTravelers.push(t.id);
  session.stats.pickupsDeclined++; persist();
  W.previewCooldown[t.id] = W.ownS;
  setPanel(null);
  go(session.onboard.length ? 'PASSENGERS_ONBOARD' : 'DRIVER', 'pickup declined, no penalty');
  msg(`أكملت طريقك — ${t.name} يواصل الانتظار بلا أي عقاب عليك`);
};
$('pickupAccept').onclick = () => {
  sfx('accept');
  const t = TRAVELERS.find(x => x.id === W.previewId);
  if (!t || !pickupCapacity(session, t).ok) return;
  setPanel(null);
  W.animKind = 'pickingUp'; W.animT = 0; W.pickupTraveler = t;
  go('PICKING_UP', 'accepted ' + t.id);
  msg(`${t.name} يصعد مع أمتعته…`);
};
function finishPickup() {
  const t = W.pickupTraveler;
  session.onboard.push(t.id); session.stats.pickups++; persist();
  const idx = TRAVELERS.indexOf(t);
  travelerFigs[idx].fig.visible = false; travelerFigs[idx].sign.visible = false;
  travelerFigs[idx].marker.visible = true;
  sfx('pickup');
  go('PASSENGERS_ONBOARD', t.id + ' onboard');
  msg(`${t.name} على متن المركبة — وجهته: ${t.destName} (العلم البرتقالي)`);
  hud();
}
function dropTraveler(t) {
  session.onboard = session.onboard.filter(id => id !== t.id);
  session.deliveredTravelers.push(t.id); session.stats.delivered++; persist();
  const idx = TRAVELERS.indexOf(t);
  travelerFigs[idx].fig.visible = true; travelerFigs[idx].marker.visible = false;
  W.dropFigS = t.destAt;
  go('DROPPING_PASSENGER', 'delivered ' + t.id);
  actionBar([]);
  setTimeout(() => {
    if (session.state !== 'DROPPING_PASSENGER') return;
    go(session.onboard.length ? 'PASSENGERS_ONBOARD' : 'DRIVER', 'drop-off done');
    if (session.deliveredTravelers.length + session.declinedTravelers.length >= TRAVELERS.length
        && !session.onboard.length) driverSummary();
    hud();
  }, QA ? 350 : 1400);
  sfx('success');
  msg(`وصل ${t.name} إلى ${t.destName} — شكراً على التوصيلة`);
  hud();
}
function driverSummary() {
  $('summaryTitle').textContent = 'انتهت جولة السائق';
  $('summaryText').textContent = 'أوصلت من قبلت، ورفضت من لم يناسبك أو لم تتسع له مركبتك — بلا عقاب في الحالتين.';
  rows($('summaryRows'), [
    ['ركاب أوصلتهم', session.stats.delivered],
    ['مسافرون رفضتهم', session.stats.pickupsDeclined],
    ['رحلاتك كراكب', session.stats.ridesTaken],
  ]);
  W.summaryKind = 'driver';
  showSummary();
}
$('summaryAgain').onclick = () => {
  setPanel(null);
  if (W.summaryKind === 'passenger') { go('WAITING'); waitingBar(); }
  else { resetWorld(); session.onboard = []; session.deliveredTravelers = []; session.declinedTravelers = []; hud(); }
};
$('summarySwap').onclick = () => {
  setPanel(null);
  if (W.summaryKind === 'passenger') { if (go('DRIVER')) { resetWorld(); $('controls').classList.add('open'); actionBar([]); hud(); } }
  else { if (go('WAITING')) { $('controls').classList.remove('open'); resetWorld(); waitingBar(); hud(); } }
};
$('summaryHome').onclick = () => {
  setPanel('startPanel'); $('controls').classList.remove('open'); actionBar([]);
  session.state = 'CHOOSE_START'; resetWorld(); hud();
};

// ---- driving input (touch + keys) ----
function bindBtn(id, key) {
  const el = $(id);
  const on = e => { e.preventDefault(); W.input[key] = true; el.classList.add('on'); };
  const off = e => { e.preventDefault(); W.input[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
}
bindBtn('btnGas', 'gas'); bindBtn('btnBrake', 'brake');
bindBtn('btnLeft', 'left'); bindBtn('btnRight', 'right');
const keyMap = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake',
                 ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
addEventListener('keydown', e => { const k = keyMap[e.code]; if (k) { W.input[k] = true; e.preventDefault(); } });
addEventListener('keyup', e => { const k = keyMap[e.code]; if (k) W.input[k] = false; });

// ---- suspension (pizza-words reel #3): spring body motion, wheels planted.
// Body parts bob on a damped spring fed by road roughness; pitch follows
// acceleration (nose up under power, dive under braking), roll leans out of
// steering. Amplitude follows the quality selector and reduced-motion.
// Purely visual: speeds, offers, capacity and role swaps are untouched.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const suspAmp = () => (Q.susp ?? 0.8) * (reducedMotion.matches ? 0.4 : 1);
function makeSusp() { return { bob: 0, vel: 0, pitch: 0, roll: 0, prevSpeed: 0, prevLat: null }; }
const ownSusp = makeSusp(), npcSusp = makeSusp();
function stepSuspension(car, susp, sPos, speed, lat, dt) {
  if (!car.userData.bodyParts) { // lazy: includes dashboard/wheel added later
    car.userData.bodyParts = car.children.filter(c => !car.userData.wheels.includes(c));
    car.userData.bodyBaseY = car.userData.bodyParts.map(c => c.position.y);
  }
  const amp = suspAmp();
  const accel = dt > 0 ? (speed - susp.prevSpeed) / dt : 0;
  const latVel = (dt > 0 && susp.prevLat !== null && lat !== null) ? (lat - susp.prevLat) / dt : 0;
  susp.prevSpeed = speed; if (lat !== null) susp.prevLat = lat;
  const spdF = Math.min(1, Math.abs(speed) / 18);
  const rough = Math.sin(sPos * 0.9) * 0.5 + Math.sin(sPos * 2.7 + 1.3) * 0.5;
  const target = rough * spdF * 0.035 * amp;
  // substep the spring so QA time-scale / long frames cannot destabilise it
  const n = Math.max(1, Math.ceil(dt / 0.016)), h = dt / n;
  for (let i = 0; i < n; i++) {
    susp.vel += ((target - susp.bob) * 90 - susp.vel * 11) * h;
    susp.bob += susp.vel * h;
  }
  const pitchT = Math.max(-0.05, Math.min(0.05, accel * 0.0035)) * amp;
  const rollT = Math.max(-0.06, Math.min(0.06, latVel * 0.02)) * amp;
  const k = Math.min(1, dt * 7);
  susp.pitch += (pitchT - susp.pitch) * k;
  susp.roll += (rollT - susp.roll) * k;
  car.rotation.x = susp.pitch;   // nose is -z: +pitch lifts it under power
  car.rotation.z = susp.roll;    // lean out of the turn
  car.userData.bodyParts.forEach((c, i) => { c.position.y = car.userData.bodyBaseY[i] + susp.bob; });
}

// ---- simulation ----
const clock = new THREE.Clock();
let elapsed = 0;
function place(obj, s, lat, focusS) { obj.position.z = -(s - focusS); if (lat !== undefined) obj.position.x = lat; }

function step(dt) {
  elapsed += dt;
  const st = session.state;
  // NPC vehicle behaviour
  if (W.npcVisible) {
    if (W.npcLeaving) {
      W.npcSpeed = Math.min(26, W.npcSpeed + 10 * dt);
      W.npcS += W.npcSpeed * dt;
      if (W.npcS - W.focusS > 260) { W.npcVisible = false; npcCar.visible = false; npcDriverFig.visible = false; }
    } else if (st === 'VEHICLE_APPROACH') {
      const stopS = W.playerS + 2;
      if (W.willPass) {
        W.npcS += W.npcSpeed * dt;
        if (W.npcS > W.playerS + 26) {
          W.npcLeaving = true;
          go('WAITING', 'driver passed without stopping');
          waitingBar();
          msg('مرّ السائق دون توقف — ليس كل سائق يقبل. لوّح من جديد');
        }
      } else {
        const dist = stopS - W.npcS;
        W.npcSpeed = Math.max(2.2, Math.min(26, dist * 0.8));
        W.npcS += W.npcSpeed * dt;
        if (dist < 0.6) {
          W.npcS = stopS; W.npcSpeed = 0;
          go('RIDE_OFFER', 'vehicle stopped');
          showOffer();
        }
      }
    } else if (st === 'BOARDING') {
      W.animT += dt / 1.6;
      const t = Math.min(1, W.animT);
      W.playerLat = 6.7 + (3.6 - 6.7) * t;
      if (t >= 1) {
        playerFig.visible = false;
        W.rideFromS = W.npcS;
        W.rideDestS = W.npcS + (session.currentOffer.direct ? 900 : 480);
        go('PASSENGER', 'ride started');
        passengerBar();
        msg(`انطلقت الرحلة نحو ${session.currentOffer.destName} — كاميرا الراكب`);
      }
    } else if (st === 'PASSENGER' || st === 'STOP_REQUESTED') {
      const target = st === 'STOP_REQUESTED' ? W.stopAtS : W.rideDestS;
      const dist = target - W.npcS;
      const cruise = 23;
      W.npcSpeed += ((dist < 90 ? Math.max(0, dist * 0.32) : cruise) - W.npcSpeed) * Math.min(1, dt * 1.6);
      W.npcS += W.npcSpeed * dt;
      if (dist < 1.2) { W.npcSpeed = 0; dropOffPassenger(st === 'PASSENGER'); }
    }
    W.speed = (st === 'PASSENGER' || st === 'STOP_REQUESTED') ? W.npcSpeed : W.speed;
  }
  // player-driver behaviour
  const driving = ['DRIVER', 'PICKUP_PREVIEW', 'PICKING_UP', 'PASSENGERS_ONBOARD', 'DROPPING_PASSENGER'].includes(st);
  if (driving) {
    if (st === 'PICKUP_PREVIEW' || st === 'PICKING_UP' || st === 'DROPPING_PASSENGER') {
      W.ownSpeed = Math.max(0, W.ownSpeed - 18 * dt);
    } else {
      if (W.input.gas) W.ownSpeed = Math.min(26, W.ownSpeed + 11 * dt);
      else if (W.input.brake) W.ownSpeed = Math.max(-6, W.ownSpeed - 20 * dt);
      else W.ownSpeed *= Math.max(0, 1 - 0.55 * dt);
      const steer = (W.input.left ? -1 : 0) + (W.input.right ? 1 : 0);
      W.ownLat = Math.max(-3.4, Math.min(3.4, W.ownLat + steer * dt * (2 + Math.abs(W.ownSpeed) * 0.22)));
    }
    W.ownS += W.ownSpeed * dt;
    if (W.ownS < -10) { W.ownS = -10; W.ownSpeed = 0; }
    W.speed = W.ownSpeed;
    if (st === 'PICKING_UP') {
      W.animT += dt / 1.4;
      const t = W.pickupTraveler, idx = TRAVELERS.indexOf(t);
      travelerFigs[idx].fig.position.x = 6.8 + (W.ownLat + 1.6 - 6.8) * Math.min(1, W.animT);
      if (W.animT >= 1) finishPickup();
    }
    // meet a traveler: near + slow -> preview (once per approach)
    if (st === 'DRIVER' || st === 'PASSENGERS_ONBOARD') {
      for (const t of TRAVELERS) {
        if (session.onboard.includes(t.id) || session.deliveredTravelers.includes(t.id)) continue;
        const near = Math.abs(W.ownS - t.at) < 15;
        if (W.previewCooldown[t.id] !== undefined && Math.abs(W.ownS - W.previewCooldown[t.id]) > 45)
          delete W.previewCooldown[t.id]; // drove away: may preview again on return
        const cooled = W.previewCooldown[t.id] === undefined;
        if (near && Math.abs(W.ownSpeed) < 3.2 && cooled) {
          W.ownSpeed = 0;
          go('PICKUP_PREVIEW', 'met ' + t.id);
          showPickup(t);
          break;
        }
      }
      // destination drop-off prompt
      const ready = session.onboard.map(id => TRAVELERS.find(t => t.id === id))
        .find(t => Math.abs(W.ownS - t.destAt) < 18 && Math.abs(W.ownSpeed) < 3.2);
      if (ready) actionBar([{ id: 'btnDrop', label: `أنزل ${ready.name} عند ${ready.destName}`, primary: true,
                               onClick: () => dropTraveler(ready) }]);
      else if (!ready && $('actionBar').querySelector('#btnDrop')) actionBar([]);
      if (W.ownS > 1280 && !session.onboard.length
          && session.deliveredTravelers.length + session.declinedTravelers.length >= TRAVELERS.length
          && !W.summaryShown) { W.summaryShown = true; driverSummary(); }
      if (W.ownS < 1200) W.summaryShown = false;
    }
  }
  if (st === 'WAITING' || st === 'RIDE_OFFER' || st === 'DROP_OFF' || st === 'CHOOSE_START') W.speed = 0;

  // focus + placement
  const focusTarget = driving ? W.ownS
    : (st === 'PASSENGER' || st === 'STOP_REQUESTED' || st === 'BOARDING') ? W.npcS
    : W.playerS;
  W.focusS += (focusTarget - W.focusS) * Math.min(1, dt * 3.2);
  const F = W.focusS;
  sandTex.offset.y = F / 16.6; seaTex.offset.y = F / 16.6 + elapsed * 0.004;
  // pooled instances wrap around the focus (object pooling, no alloc/frame)
  for (let i = 0; i < dashMesh.count; i++) {
    const s = Math.floor(F / 12) * 12 + i * 12;
    dummy.position.set(0, 0.03, -(s - F)); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.updateMatrix(); dashMesh.setMatrixAt(i, dummy.matrix);
  }
  dashMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < polePostMesh.count; i++) {
    const s = Math.floor(F / 55) * 55 + i * 55, z = -(s - F);
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.position.set(6.4, 2.7, z); dummy.updateMatrix(); polePostMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.set(5.7, 5.3, z); dummy.updateMatrix(); poleArmMesh.setMatrixAt(i, dummy.matrix);
  }
  polePostMesh.instanceMatrix.needsUpdate = poleArmMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < duneMesh.count; i++) {
    const s = Math.floor(F / 95) * 95 + i * 95 + (i % 4) * 17;
    const r = 14 + (i % 5) * 5, h = 5 + (i % 4) * 2.2;
    dummy.position.set(34 + (i % 3) * 22, 0, -(s - F)); // cone centre at ground, as before
    dummy.rotation.set(0, 0, 0); dummy.scale.set(r, h, r);
    dummy.updateMatrix(); duneMesh.setMatrixAt(i, dummy.matrix);
  }
  duneMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < palmTrunkMesh.count; i++) {
    const s = Math.floor(F / 130) * 130 + i * 130 + 40, z = -(s - F), x = i % 2 ? 11.5 : -11;
    dummy.position.set(x, 2.3, z); dummy.rotation.set(0, 0, 0.12); dummy.scale.set(1, 1, 1);
    dummy.updateMatrix(); palmTrunkMesh.setMatrixAt(i, dummy.matrix);
    for (let k = 0; k < 6; k++) {
      dummy.position.set(x + Math.cos(k * Math.PI / 3) * 1.1, 4.7, z + Math.sin(k * Math.PI / 3) * 1.1);
      dummy.rotation.set(0, k * Math.PI / 3, 0.5); dummy.updateMatrix();
      palmLeafMesh.setMatrixAt(i * 6 + k, dummy.matrix);
    }
  }
  palmTrunkMesh.instanceMatrix.needsUpdate = palmLeafMesh.instanceMatrix.needsUpdate = true;
  dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
  place(buildings, 0, undefined, F); buildings.position.x = 0;
  place(citySign, -14, 8.6, F); place(shelter, 2, 7.6, F); place(waitSign, -10, 6.6, F);
  place(playerFig, W.playerS, W.playerLat, F);
  playerFig.rotation.y = Math.PI; // face the road / camera side
  playerFig.userData.arm.rotation.z = st === 'WAITING' ? -2.4 + Math.sin(elapsed * 5) * 0.45 : -0.25;
  place(npcCar, W.npcS, 2.2, F);
  npcCar.userData.wheels.forEach(w => w.rotation.x -= W.npcSpeed * dt / 0.46);
  const showDriver = npcCar.visible && (st === 'PASSENGER' || st === 'STOP_REQUESTED' || st === 'BOARDING');
  npcCar.userData.cabin.visible = !(st === 'PASSENGER' || st === 'STOP_REQUESTED');
  npcCar.userData.shield.visible = npcCar.userData.cabin.visible;
  npcDriverFig.visible = showDriver;
  if (showDriver) place(npcDriverFig, W.npcS + 0.3, 1.68, F);
  place(ownCar, driving || st === 'CHOOSE_START' ? W.ownS : -30, driving ? W.ownLat : -2.4, F);
  ownCar.visible = driving || st === 'CHOOSE_START';
  ownCar.userData.wheels.forEach(w => w.rotation.x -= W.ownSpeed * dt / 0.46);
  stepSuspension(ownCar, ownSusp, W.ownS, driving ? W.ownSpeed : 0, driving ? W.ownLat : null, dt);
  stepSuspension(npcCar, npcSusp, W.npcS, W.npcVisible ? W.npcSpeed : 0, null, dt);
  TRAVELERS.forEach((t, i) => {
    const { fig, sign, marker } = travelerFigs[i];
    if (!(st === 'PICKING_UP' && W.pickupTraveler === t)) fig.position.x = 6.8;
    place(fig, session.deliveredTravelers.includes(t.id) ? t.destAt : t.at, fig.position.x, F);
    fig.rotation.y = Math.PI;
    fig.userData.arm.rotation.z = -2.4 + Math.sin(elapsed * 4 + i) * 0.4;
    place(sign, t.at - 5, 6.6, F);
    place(marker, t.destAt, 6.2, F);
  });

  // camera per role/state
  if (st === 'PASSENGER' || st === 'STOP_REQUESTED') {
    // passenger seat: inside the cabin, driver beside, road ahead
    camera.position.set(2.72, 2.18, -(W.npcS - F) + 1.15);
    camera.lookAt(1.35, 1.2, -(W.npcS - F) - 40);
  } else if (driving) {
    camera.position.set(W.ownLat * 0.72, 4.6, 10.5);
    camera.lookAt(W.ownLat, 1.2, -26);
  } else if (st === 'CHOOSE_START') {
    const a = elapsed * 0.12;
    camera.position.set(Math.sin(a) * 13 + 3, 5.2, Math.cos(a) * 13);
    camera.lookAt(3, 1.4, -4);
  } else {
    camera.position.set(1.0, 3.4, 18);
    camera.lookAt(5.0, 1.0, -14);
  }
  hud();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta()) * TIME_SCALE;
  step(dt);
  renderer.render(scene, camera);
}
hud();
$('loading').style.display = 'none';
animate();

// QA hooks (local testing only; no gameplay advantage, no network)
window.__autoStop = {
  session, W, TRAVELERS,
  state: () => session.state,
  teleportDriver: s => { W.ownS = s; W.ownSpeed = 0; W.focusS = s; },
  setOwnSpeed: v => { W.ownSpeed = v; },
  drawCalls: () => renderer.info.render.calls,
  triangles: () => renderer.info.render.triangles,
  quality: () => qualityLevel,
  sfx: () => ({ muted: sfxMuted, counts: { ...sfxCounts }, ctx: AC ? AC.state : null }),
  suspension: () => ({ own: { bob: +ownSusp.bob.toFixed(4), pitch: +ownSusp.pitch.toFixed(4),
                               roll: +ownSusp.roll.toFixed(4) },
                       npc: { bob: +npcSusp.bob.toFixed(4), pitch: +npcSusp.pitch.toFixed(4) },
                       amp: suspAmp() }),
};
