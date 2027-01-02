// طونر' بوند — حمولة دقيق وسكر ومسافرون على طريق كلميم – الداخلة (دمج دقيق وسكر + AUTO STOP، السائق دائماً).
// Route geometry: OSRM over OpenStreetMap (ODbL). Elevation: Open-Meteo.
// Engine: Three.js (MIT, vendor/THREE-LICENSE.txt). Scale: 1 game km = 20 real km.
import * as THREE from './vendor/three.module.min.js';
import { createSession, previewTraveler, acceptTraveler, declineTraveler,
  dropOffTraveler, closeSummary, pickupCapacity, onboardTravelers } from './state.js';

const GAME_NAME = "طونر' بوند"; // name chosen by Ayoub 2027-01-02
const GAME_NAME_EN = 'حمولة دقيق وسكر ومسافرون';
const GAME_SUB = 'حمولة دقيق وسكر ومسافرون على طريق كلميم – الداخلة';
document.getElementById('gameName').textContent = GAME_NAME;
document.getElementById('gameSub').textContent = GAME_SUB;
document.getElementById('cardName').textContent = GAME_NAME;
document.title = GAME_NAME + ' — ' + GAME_NAME_EN + ' · ' + GAME_SUB;

const DATA = window.ROUTE_DATA;
const PTS = DATA.points;            // [lon, lat, realKm, elevM, zone, coastKm]
const STATIONS = DATA.stations;     // {name, lat, lon, km, off_km}
const TOTAL_KM = DATA.meta.distance_km;
const SCALE = 50;                   // game metres per real km (1:20)
// V2.1 unified speed reference: state.speed is world metres/second.
// HUD km/h = speed * 3.6 exactly (40.3 m/s = 145.08 km/h). Route km are
// compressed (SCALE game m per route km), so route-km rate = speed/SCALE;
// the old HUD used speed/58*168 (x2.897, a leftover 168 km/h cap) = 116.
const KMH = 3.6;
const speedKmh = () => state.speed * KMH;
const TOTAL_M = TOTAL_KM * SCALE;
const ZONE_AR = { desert: 'منطقة صحراوية', coastal: 'منطقة ساحلية', both: 'منطقة صحراوية-ساحلية' };
// route segments: north (original), south (Laayoune -> Dakhla), or the full road
const LAAYOUNE_KM = (STATIONS.find(s => s.name === 'العيون') || { km: 442.4 }).km;
const SEGMENTS = {
  north: { from: 0, to: LAAYOUNE_KM, fromName: 'كلميم', toName: 'العيون', label: 'كلميم ← العيون' },
  south: { from: LAAYOUNE_KM, to: TOTAL_KM, fromName: 'العيون', toName: 'الداخلة', label: 'العيون ← الداخلة' },
  full: { from: 0, to: TOTAL_KM, fromName: 'كلميم', toName: 'الداخلة', label: 'الرحلة الكاملة: كلميم ← الداخلة' }
};
let segmentKind = localStorage.getItem('sandSeaSegment') || 'north';
if (!SEGMENTS[segmentKind]) segmentKind = 'north';
const seg = () => SEGMENTS[segmentKind];
const segFromM = () => seg().from * 50, segToM = () => seg().to * 50; // SCALE=50 m per real km

// ---------- route frame ----------
const lon0 = PTS[0][0], lat0 = PTS[0][1];
let route = PTS.map(p => ({
  x: (p[0] - lon0) * 4900, z: -(p[1] - lat0) * 5550,
  y: Math.max(2, p[3] * 0.22), km: p[2], zone: p[4], coast: p[5]
}));
// smooth XZ + Y (moving average, endpoints kept)
for (let pass = 0; pass < 2; pass++) {
  route = route.map((p, i) => {
    if (i === 0 || i === route.length - 1) return p;
    const a = route[i - 1], b = route[i + 1];
    return { ...p, x: (a.x + p.x * 2 + b.x) / 4, z: (a.z + p.z * 2 + b.z) / 4, y: (a.y + p.y * 2 + b.y) / 4 };
  });
}
route.forEach((p, i) => {
  const a = route[Math.max(0, i - 1)], b = route[Math.min(route.length - 1, i + 1)];
  let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
  p.tx = tx; p.tz = tz; p.nx = -tz; p.nz = tx;             // normal (points west when heading south)
  p.west = (p.nx < 0) ? 1 : -1;                            // sign of normal toward the sea (west)
});
function frameAt(s) { // s in game metres along route
  const f = Math.max(0, Math.min(route.length - 1.001, s / SCALE / 0.5));
  const i = Math.floor(f), t = f - i, a = route[i], b = route[i + 1];
  const L = (u, v) => u + (v - u) * t;
  return { x: L(a.x, b.x), y: L(a.y, b.y), z: L(a.z, b.z), tx: L(a.tx, b.tx), tz: L(a.tz, b.tz),
           nx: L(a.nx, b.nx), nz: L(a.nz, b.nz), west: a.west, zone: t < 0.5 ? a.zone : b.zone, km: L(a.km, b.km) };
}
const seeded = (() => { let s = 1234567; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();

// ---------- renderer / scene ----------
const isMobile = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
// V2 review: MSAA was OFF on phones and balanced pixelRatio capped at 1.5
// while phone DPR is ~2.6-3 -> upscaled, jagged, blurry image (main cause).
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.75 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('scene').appendChild(renderer.domElement);

// ---------- graphics quality profiles + adaptive auto ----------
// eco / balanced / high + auto (default). Auto starts balanced and steps
// down/up on measured FPS with hysteresis + cooldown, so it cannot oscillate.
// Selective shadows: tighter shadow frustum + smaller map on lower profiles,
// so the pickup and near props keep shadows while distant cost drops.
const QUALITY = {
  eco:      { label: 'اقتصادي', pr: 1.25, shadow: 512,  extent: 150, fogFar: 0.82, aniso: 2, fogLayers: 0, rain: 250, glow: 0.55, srad: 2, particles: 0, rays: 0, blur: 0, nm: 0, ao: 0, sss: 0, foam: 0, street: 0, view: 1500, beamShadow: 0 },
  balanced: { label: 'متوازن',  pr: 1.75, shadow: 1024, extent: 210, fogFar: 1,    aniso: 4, fogLayers: 2, rain: 450, glow: 0.8, srad: 3, particles: 150, rays: 2, blur: 0.55, nm: 0.55, ao: 0.30, sss: 0.5, foam: 0.55, street: 0.55, view: 2300, beamShadow: 0 },
  high:     { label: 'مرتفع',   pr: 2.25, shadow: 2048, extent: 270, fogFar: 1.12, aniso: 8, fogLayers: 3, rain: 700, glow: 1, srad: 4, particles: 280, rays: 3, blur: 0.8, nm: 0.8, ao: 0.38, sss: 0.8, foam: 0.85, street: 0.85, view: 3000, beamShadow: 512 },
  // Ultra (optional, never default, auto never climbs here): render at the
  // device's native DPR capped at 3. HONOR 90 panel is ~2664x1200, so this
  // is native-panel sharpness + MSAA, NOT physical 4K on that screen.
  ultra:    { label: 'فائق',    pr: 3,    shadow: 2048, extent: 300, fogFar: 1.18, aniso: 99, fogLayers: 4, rain: 950, glow: 1.15, srad: 5, particles: 420, rays: 4, blur: 1, nm: 1, ao: 0.45, sss: 1, foam: 1, street: 1, view: 3600, beamShadow: 1024 }
};
const texRegistry = []; // procedural textures, anisotropy follows quality
const QUALITY_ORDER = ['eco', 'balanced', 'high'];
let qualitySetting = localStorage.getItem('sandSeaQuality') || 'auto';
if (!['auto', ...QUALITY_ORDER, 'ultra'].includes(qualitySetting)) qualitySetting = 'auto';
let qualityLevel = qualitySetting === 'auto' ? 'balanced' : qualitySetting;
let qualityDropped = false;           // eco also thins traffic/sand (existing hooks)
let fogFarScale = 1;
let viewDist = 2300; // perf-words: culling radius by quality (route metres)
function applyQuality(level) {
  qualityLevel = level;
  const q = QUALITY[level];
  const dpr = devicePixelRatio || 1;
  renderer.setPixelRatio(level === 'ultra' ? Math.min(dpr, 3) : Math.min(dpr, isMobile ? q.pr : q.pr + 0.25));
  if (sun.shadow.mapSize.x !== q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  sun.shadow.camera.left = -q.extent; sun.shadow.camera.right = q.extent;
  sun.shadow.camera.top = q.extent; sun.shadow.camera.bottom = -q.extent;
  sun.shadow.camera.updateProjectionMatrix();
  fogFarScale = q.fogFar; viewDist = q.view;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  for (const t of texRegistry) { t.anisotropy = Math.min(maxAniso, q.aniso); t.needsUpdate = true; }
  sun.shadow.radius = q.srad; // softer, longer golden-hour shadows on higher profiles
  applyBeamShadow(level);
  qualityDropped = level === 'eco';
  if (window.__applyBeauty) window.__applyBeauty(level);
  (window.__v2Eco || []).forEach(mm => mm.visible = level !== 'eco');
  document.querySelectorAll('#qualityBtns button').forEach(b =>
    b.classList.toggle('sel', b.dataset.quality === qualitySetting));
}
// Headlight shadow mapping (pizza-words reel #6): the spot beam itself casts
// long shadows at dusk/night (traffic, bumps, posts ahead). It is an extra
// shadow pass, so only high (512) / ultra (1024) pay for it; eco/balanced
// keep the beam shadowless exactly as before. Player is built after this
// section, so the beam registers itself on window (same pattern as
// __applyBeauty) and applyQuality re-applies on every quality change.
function applyBeamShadow(level) {
  const beam = window.__playerBeam;
  if (!beam) return;
  const size = QUALITY[level].beamShadow || 0;
  beam.castShadow = size > 0;
  if (size && beam.shadow.mapSize.x !== size) {
    beam.shadow.mapSize.set(size, size);
    if (beam.shadow.map) { beam.shadow.map.dispose(); beam.shadow.map = null; }
  }
}
function setQualitySetting(v) {
  qualitySetting = v; localStorage.setItem('sandSeaQuality', v);
  applyQuality(v === 'auto' ? 'balanced' : v);
}
let autoQ = { acc: 0, n: 0, cool: 0 };
function stepAutoQuality(dt) {
  if (qualitySetting !== 'auto' || !state.playing || photo.active) return;
  autoQ.cool -= dt; autoQ.acc += dt; autoQ.n++;
  if (autoQ.n < 140) return;                       // ~2.3s at 60fps sample
  const avg = autoQ.acc / autoQ.n; autoQ.acc = 0; autoQ.n = 0;
  if (autoQ.cool > 0) return;
  const idx = QUALITY_ORDER.indexOf(qualityLevel);
  if (avg > 0.026 && idx > 0) { applyQuality(QUALITY_ORDER[idx - 1]); autoQ.cool = 7; }
  else if (avg < 0.016 && idx < 2) { applyQuality(QUALITY_ORDER[idx + 1]); autoQ.cool = 9; }
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf2a56b);
scene.fog = new THREE.Fog(0xeaa06e, 260, 2500);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 6000);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
const sun = new THREE.DirectionalLight(0xffd9a8, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
sun.shadow.camera.left = -260; sun.shadow.camera.right = 260;
sun.shadow.camera.top = 260; sun.shadow.camera.bottom = -260;
sun.shadow.camera.far = 1100;
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.9; sun.shadow.radius = 3;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffe3c0, 0x8a5a33, 0.95); scene.add(hemi);
// HDRI-sky approximation, fully local (zero download): two PMREM
// environments generated from the game's own sky palette — golden day and
// sunset — each with a bright sun blob on the west (-x) face so paint,
// glass, chrome and the PBR sea reflect a directional sky, not a flat
// gradient. applyEnvironment swaps them by time-of-day phase; generating
// both once at load costs no per-frame work.
{
  const face = (top, mid, bot, sunBlob) => { const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, top); gr.addColorStop(0.52, mid); gr.addColorStop(1, bot);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    if (sunBlob) { const rg = g.createRadialGradient(64, 74, 2, 64, 74, 52);
      rg.addColorStop(0, 'rgba(255,244,214,1)'); rg.addColorStop(0.25, 'rgba(255,196,120,0.85)');
      rg.addColorStop(1, 'rgba(255,160,90,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128); }
    return cv; };
  const pmrem = new THREE.PMREMGenerator(renderer);
  const makeEnv = faces => { const cube = new THREE.CubeTexture(faces); cube.needsUpdate = true;
    const tex = pmrem.fromCubemap(cube).texture; cube.dispose(); return tex; };
  window.__envTex = {
    day: makeEnv([
      face('#2e7fd9', '#bfe6f5', '#e0aa6a'), face('#3a8fd9', '#ffd9a8', '#c98d52', true),
      face('#57a8e8', '#ffe3b3', '#ffe3b3'), face('#8a5a33', '#6e4526', '#4a2f1a'),
      face('#3a8fd9', '#ffc98a', '#c98d52'), face('#2e7fd9', '#ffb36b', '#a97c50')]),
    sunset: makeEnv([
      face('#4a4a9e', '#c96a7a', '#c47a4e'), face('#5a4a9e', '#ffab66', '#a8643c', true),
      face('#6a5aae', '#f0a56e', '#f0a56e'), face('#6e4526', '#4a2f1a', '#33200f'),
      face('#55489e', '#e08a5e', '#9a5f3c'), face('#4a4a9e', '#d97c52', '#7d5230')])
  };
  scene.environment = window.__envTex.day;
  pmrem.dispose();
}
// faint warm bounce from the sand opposite the sun (no shadow, near-zero cost)
const bounce = new THREE.DirectionalLight(0xffc98a, 0.35);
bounce.position.set(300, 120, -200); scene.add(bounce);
const nightWindowMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0, fog: false });
// sky dome gradient + sun disc (west)
{
  const skyGeo = new THREE.SphereGeometry(4200, 24, 12);
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x6b4a7d) }, mid: { value: new THREE.Color(0xed7a6b) },
      horizon: { value: new THREE.Color(0xff9e57) }, ground: { value: new THREE.Color(0xd18557) },
      sunDir: { value: new THREE.Vector3(-0.93, 0.24, 0.28).normalize() },
      sunCol: { value: new THREE.Color(0xffb36b) }, sunAmt: { value: 1 } },
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 ground;'
      + ' uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunAmt;'
      + ' void main(){ vec3 d=normalize(vP); float h=d.y;'
      + ' vec3 c=mix(horizon,mid,smoothstep(0.0,0.18,h));'
      + ' c=mix(c,top,smoothstep(0.14,0.62,h));'
      + ' c=mix(ground,c,smoothstep(-0.08,0.015,h));'
      + ' float s=max(dot(d,normalize(sunDir)),0.0);'
      + ' c+=sunCol*(pow(s,6.0)*0.16+pow(s,18.0)*0.38+pow(s,160.0)*1.1)*sunAmt;'
      + ' c+=horizon*0.12*exp(-abs(h-0.015)*38.0);'
      + ' float dith=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);'
      + ' c+=(dith-0.5)/255.0;'
      + ' gl_FragColor=vec4(c,1.0); }' });
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.name = 'sky'; scene.add(sky);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(118, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff3cf, fog: false, toneMapped: false }));
  disc.name = 'sunDisc'; scene.add(disc);
  const glowCv = document.createElement('canvas'); glowCv.width = glowCv.height = 128;
  const gg = glowCv.getContext('2d');
  const grad = gg.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,226,170,0.95)'); grad.addColorStop(0.35, 'rgba(255,180,105,0.45)');
  grad.addColorStop(1, 'rgba(255,160,90,0)');
  gg.fillStyle = grad; gg.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(glowCv), transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: 0.85 }));
  glow.scale.set(720, 720, 1); glow.name = 'sunGlow'; scene.add(glow);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(105, 32),
    new THREE.MeshBasicMaterial({ color: 0xf4ecd8, transparent: true, opacity: 0, fog: false, toneMapped: false }));
  moon.name = 'moon'; scene.add(moon);
  const dotCv = document.createElement('canvas'); dotCv.width = dotCv.height = 64;
  const dg = dotCv.getContext('2d');
  const dgrad = dg.createRadialGradient(32, 32, 2, 32, 32, 30);
  dgrad.addColorStop(0, 'rgba(255,255,255,1)'); dgrad.addColorStop(0.55, 'rgba(255,255,255,0.55)');
  dgrad.addColorStop(1, 'rgba(255,255,255,0)');
  dg.fillStyle = dgrad; dg.fillRect(0, 0, 64, 64);
  window.__dotTex = new THREE.CanvasTexture(dotCv);
  const starPos = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) {
    const a = seeded() * Math.PI * 2, y = 0.12 + seeded() * 0.85, r = Math.sqrt(1 - y * y) * 3900;
    starPos.set([Math.cos(a) * r, y * 3900, Math.sin(a) * r], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xfff6dd, size: 3, sizeAttenuation: false, map: window.__dotTex, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  stars.name = 'stars'; stars.frustumCulled = false; scene.add(stars);
}

// ---------- procedural canvas textures (generated, zero download) ----------
function makeTex(size, draw, rx, ry) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1);
  t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; texRegistry.push(t);
  return t;
}
const grain = (g, size, n, cols, aMax) => {
  n = Math.round(n * (size / 512) * (size / 512));
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[i % cols.length];
    g.globalAlpha = 0.12 + Math.random() * aMax;
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2.4, 1 + Math.random() * 2.4);
  }
  g.globalAlpha = 1;
};
// ---------- twelve-words layer (2026-12-31, isolated stylized-v2 only) ----
// Procedural noise: tileable value-noise fbm (integer lattice periods wrap,
// so every generated map tiles seamlessly). One heightfield per surface
// feeds BOTH its normal map (Sobel) and its roughness map, so sand, asphalt,
// rock and sea get real PBR micro-relief at 256px with zero download.
const _hash2 = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
function vnoise(x, y, per) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (a, b) => _hash2(((a % per) + per) % per, ((b % per) + per) % per);
  return w(xi, yi) * (1 - u) * (1 - v) + w(xi + 1, yi) * u * (1 - v)
       + w(xi, yi + 1) * (1 - u) * v + w(xi + 1, yi + 1) * u * v;
}
function fbm(u, v, base) { let a = 0.5, f = base, s = 0, n = 0;
  for (let o = 0; o < 4; o++) { s += a * vnoise(u * f, v * f, f); n += a; a *= 0.5; f *= 2; } return s / n; }
function heightMaps(hFn, strength, rLo, rHi) {
  const S = 256, H = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) H[y * S + x] = hFn(x / S, y / S);
  const mk = fill => { const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d'), img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4, rgb = fill(x, y);
      img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; texRegistry.push(t); return t; };
  const at = (x, y) => H[((y + S) % S) * S + ((x + S) % S)];
  const n = mk((x, y) => { const dx = (at(x + 1, y) - at(x - 1, y)) * strength,
      dy = (at(x, y + 1) - at(x, y - 1)) * strength, inv = 1 / Math.hypot(dx, dy, 1);
    return [(-dx * inv * 0.5 + 0.5) * 255, (dy * inv * 0.5 + 0.5) * 255, (inv * 0.5 + 0.5) * 255]; });
  const r = mk((x, y) => { const v = (rLo + (rHi - rLo) * Math.min(1, Math.max(0, at(x, y)))) * 255; return [v, v, v]; });
  return { n, r };
}
const sandMaps = heightMaps((u, v) => 0.5 * fbm(u, v, 6)
  + 0.5 * (0.5 + 0.5 * Math.sin((v * 40 + fbm(u, v, 4) * 2.5) * Math.PI * 2)), 1.9, 0.82, 1);
const asphaltMaps = heightMaps((u, v) => 0.68 * fbm(u, v, 24) + 0.32 * fbm(u, v, 3), 1.5, 0.7, 1);
const rockMaps = heightMaps((u, v) => 0.75 * (1 - Math.abs(2 * fbm(u, v, 5) - 1))
  + 0.25 * (0.5 + 0.5 * Math.sin(v * 44 + fbm(u, v, 3) * 4)), 2.6, 0.85, 1);
const seaMaps = heightMaps((u, v) => 0.6 * fbm(u, v, 8) + 0.4 * vnoise(u * 4, v * 24, 24), 1.0, 0.5, 1);
// tag a material with its normal/roughness pair; the quality selector
// removes the normal map entirely on eco (no sampling cost there)
function tagNM(mat, maps, scale) {
  mat.normalMap = maps.n; mat.roughnessMap = maps.r;
  mat.normalScale.set(scale, scale); mat.userData.nm = { map: maps.n, scale }; return mat;
}
// fbm blotch overlay for the colour textures (breaks flat canvas fills)
const _noiseCv = (() => { const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = fbm(x / S, y / S, 4) * 255, i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0); return cv; })();
const overlayNoise = (g, z, alpha) => { g.save(); g.globalAlpha = alpha;
  g.globalCompositeOperation = 'overlay'; g.drawImage(_noiseCv, 0, 0, z, z); g.restore(); };
// Subsurface-scattering approximation: warm backlight through thin material
// (palm fronds, scrub, dune crests) when looking toward the low sun. One
// patched chunk, no extra pass; strength follows the quality selector.
const sssEntries = [];
function addSSS(mat, color, strength) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uSssColor = { value: new THREE.Color(color) };
    sh.uniforms.uSssStrength = { value: strength * QUALITY[qualityLevel].sss };
    sh.uniforms.uSunDirW = { value: new THREE.Vector3(-0.88, 0.2, 0.34).normalize() };
    sh.vertexShader = 'varying vec3 vWNormal; varying vec3 vWPos;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n'
        + '{ mat3 _m = mat3(modelMatrix);\n#ifdef USE_INSTANCING\n_m = _m * mat3(instanceMatrix);\n#endif\n'
        + 'vWNormal = normalize(_m * objectNormal); }')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n'
        + '{ vec4 _wp = modelMatrix * vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n'
        + '_wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);\n#endif\nvWPos = _wp.xyz; }');
    sh.fragmentShader = 'varying vec3 vWNormal; varying vec3 vWPos;'
      + ' uniform vec3 uSssColor; uniform float uSssStrength; uniform vec3 uSunDirW;\n' + sh.fragmentShader
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n'
        + '{ vec3 _vd = normalize(cameraPosition - vWPos);'
        + ' float _back = pow(clamp(dot(_vd, -uSunDirW) * 0.5 + 0.5, 0.0, 1.0), 3.0);'
        + ' float _thin = clamp(dot(-normalize(vWNormal), uSunDirW) * 0.5 + 0.5, 0.0, 1.0);'
        + ' reflectedLight.indirectDiffuse += uSssColor * (_back * _thin * uSssStrength); }');
    sssEntries.push({ u: sh.uniforms, base: strength });
  };
  mat.customProgramCacheKey = () => 'sss1';
  return mat;
}
const asphaltTex = makeTex(1024, (g, z) => {
  g.fillStyle = '#434347'; g.fillRect(0, 0, z, z);
  grain(g, z, 5200, ['#55565c', '#333338', '#62636a', '#2b2b30'], 0.5);
  g.strokeStyle = 'rgba(20,20,24,0.55)'; g.lineWidth = 1.4;      // hairline cracks
  for (let i = 0; i < 7; i++) {
    g.beginPath(); let x = Math.random() * z, y = Math.random() * z; g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 44; y += Math.random() * 30; g.lineTo(x, y); }
    g.stroke();
  }
  g.fillStyle = 'rgba(0,0,0,0.16)';                              // tyre-polished bands
  g.fillRect(z * 0.16, 0, z * 0.2, z); g.fillRect(z * 0.64, 0, z * 0.2, z);
  for (let i = 0; i < 9; i++) {                                   // repair patches + tar seams
    g.fillStyle = i % 2 ? 'rgba(24,24,28,0.35)' : 'rgba(90,90,98,0.28)';
    g.fillRect(Math.random() * z, Math.random() * z, 26 + Math.random() * 60, 14 + Math.random() * 30);
  }
  overlayNoise(g, z, 0.32);                                       // fbm blotches (procedural noise)
  g.fillStyle = 'rgba(210,170,110,0.20)';                         // wind-blown sand dusting
  for (let i = 0; i < 26; i++) g.fillRect(Math.random() * z, Math.random() * z, 20 + Math.random() * 70, 2 + Math.random() * 4);
}, 1, 1);
const sandTex = makeTex(1024, (g, z) => {
  g.fillStyle = '#e7ba7d'; g.fillRect(0, 0, z, z);
  for (let y = 0; y < z; y += 7) {                                // wind ripples
    g.strokeStyle = (y / 7) % 2 ? 'rgba(190,138,80,0.5)' : 'rgba(255,226,170,0.55)';
    g.lineWidth = 2.4; g.beginPath();
    for (let x = 0; x <= z; x += 8) g.lineTo(x, y + Math.sin(x * 0.09 + y) * 2.6);
    g.stroke();
  }
  overlayNoise(g, z, 0.26);
  grain(g, z, 2600, ['#d69a5b', '#f4d29a', '#c98d52'], 0.4);
  grain(g, z, 500, ['#fff3d0', '#ffffff'], 0.75);                 // quartz sparkle
  for (let i = 0; i < 14; i++) {                                  // darker pebble flecks
    g.fillStyle = 'rgba(110,76,44,0.5)';
    g.beginPath(); g.ellipse(Math.random() * z, Math.random() * z, 2 + Math.random() * 4, 1.5 + Math.random() * 3, 0, 0, 7); g.fill();
  }
}, 1, 1);
const rockTex = makeTex(1024, (g, z) => {
  g.fillStyle = '#9a7a56'; g.fillRect(0, 0, z, z);
  for (let i = 0; i < 46; i++) {
    g.fillStyle = ['#7d5f3e', '#b08c60', '#8a6a48', '#c2a071'][i % 4];
    g.globalAlpha = 0.35 + Math.random() * 0.4;
    g.beginPath(); g.ellipse(Math.random() * z, Math.random() * z, 6 + Math.random() * 22, 4 + Math.random() * 13, Math.random() * 3, 0, 7); g.fill();
  }
  g.globalAlpha = 1; overlayNoise(g, z, 0.3); grain(g, z, 900, ['#6e5236', '#cbb086'], 0.45);
  for (let y = 6; y < z; y += 11 + Math.random() * 9) {            // sedimentary strata
    g.strokeStyle = 'rgba(90,64,40,0.4)'; g.lineWidth = 1.6; g.beginPath();
    g.moveTo(0, y); for (let x = 0; x <= z; x += 10) g.lineTo(x, y + Math.sin(x * 0.11 + y) * 2.2); g.stroke();
  }
});
const seaTex = makeTex(1024, (g, z) => {
  g.fillStyle = '#2b8b9e'; g.fillRect(0, 0, z, z);
  for (let i = 0; i < 90; i++) {                                  // wavelets + sun glitter
    const y = Math.random() * z, x = Math.random() * z, len = 14 + Math.random() * 52;
    g.strokeStyle = i % 3 ? 'rgba(190,235,240,0.5)' : 'rgba(255,205,140,0.75)';
    g.lineWidth = 1.6 + Math.random() * 1.8;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + len / 2, y - 3 - Math.random() * 4, x + len, y); g.stroke();
  }
  for (let i = 0; i < 22; i++) {                                  // foam flecks
    g.fillStyle = 'rgba(240,252,252,0.65)';
    g.beginPath(); g.ellipse(Math.random() * z, Math.random() * z, 3 + Math.random() * 9, 1 + Math.random() * 2, 0, 0, 7); g.fill();
  }
}, 3, 1);
const treadTex = makeTex(512, (g, z) => {
  g.fillStyle = '#17181a'; g.fillRect(0, 0, z, z);
  g.fillStyle = '#26282c';
  for (let x = 0; x < z; x += 16) { g.save(); g.translate(x, 0); g.transform(1, 0.35, 0, 1, 0, 0); g.fillRect(0, -20, 8, z + 40); g.restore(); }
}, 6, 1);

// ---------- ribbon builder ----------
function ribbon(offsets, yFn, colorFn, skipFn, step) { step = step || 1;
  const pos = [], col = [], uv = [], idx = []; let vi = 0;
  const c = new THREE.Color();
  for (let i = 0; i < route.length; i += step) {
    const p = route[i];
    for (const off of offsets) {
      pos.push(p.x + p.nx * off, yFn(p, off, i), p.z + p.nz * off);
      colorFn(p, off, i, c); col.push(c.r, c.g, c.b);
      uv.push(off / 13, i * 1.9);
    }
    if (i > 0 && !(skipFn && skipFn(route[i - step], p))) {
      const a = vi - offsets.length, b = vi;
      for (let k = 0; k < offsets.length - 1; k++) idx.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1);
    }
    vi += offsets.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const vcol = extra => new THREE.MeshLambertMaterial({ vertexColors: true, ...extra });

// terrain: layered cross-section — dune ridges inland, rocky terraces on the
// high ground, a real cliff drop to the beach on coastal stretches, and far
// layered ridges for depth. Vertex-colour bands read the height (crest light,
// strata, wet shore) so the landform itself carries the stylized shading.
function terrainInfo(p, off, i) {
  const d = Math.abs(off), westSide = Math.sign(off) === p.west;
  let y = p.y - 1.4, ridge = 0;
  if (d > 11) {
    ridge = Math.pow(Math.abs(Math.sin(i * 0.30 + off * 0.030) * 0.65 +
                               Math.sin(i * 0.11 - off * 0.013) * 0.35), 1.4);
    const amp = Math.min(34, Math.pow(Math.max(0, d - 20), 0.72) * 1.05);
    y += amp * (0.22 + 0.78 * ridge) * (westSide && p.zone !== 'desert' ? 0.12 : 1);
    if (d < 30) y = Math.max(y, p.y - 0.6 - (d - 8.5) * 0.035);  // shoulder meets road, no trench
    if (p.y > 26 && d > 40) y = Math.round(y / 5.5) * 5.5;      // rocky terraces / mesa steps
    if (westSide && p.zone === 'coastal') {                      // cliff -> beach -> sea
      if (d > 34) y = Math.min(y, p.y - 1.2 - (d - 34) * 0.16);
      if (d > 78) y = Math.min(y, 1.0);
    }
    if (westSide && p.zone === 'both' && d > 110) y = Math.min(y, 1.4);
  }
  return [y, ridge];
}
{
  const offs = [-520, -340, -220, -150, -100, -64, -40, -25, -15, -11, -8.5,
                 8.5, 11, 15, 25, 40, 64, 100, 150, 220, 340, 520];
  const sand = new THREE.Color(0xf0bd76), sand2 = new THREE.Color(0xdd9a4e),
        crest = new THREE.Color(0xffe0a8), rock = new THREE.Color(0xa96a3e),
        strata = new THREE.Color(0xc98a54), wet = new THREE.Color(0xe8c890),
        scrub = new THREE.Color(0xa8a052), cliff = new THREE.Color(0xb87a48),
        aoCol = new THREE.Color(0x6e4526);
  const geo = ribbon(offs,
    (p, off, i) => terrainInfo(p, off, i)[0],
    (p, off, i, c) => {
      const d = Math.abs(off), westSide = Math.sign(off) === p.west;
      const [y, ridge] = terrainInfo(p, off, i);
      c.copy(sand).lerp(sand2, (Math.sin(i * 0.7 + off) * 0.5 + 0.5) * 0.65);
      c.lerp(crest, ridge * 0.55);                                            // lit dune crests
      if (y > p.y + 9) c.lerp(strata, Math.min(0.8, (y - p.y - 9) / 34));     // high ground strata
      if (p.y > 26 && d > 40) c.lerp(Math.floor(y / 5.5) % 2 ? rock : strata, 0.55); // terrace bands
      if (westSide && p.zone === 'coastal' && d > 26 && d < 80) c.lerp(cliff, 0.6);   // cliff face
      if (westSide && p.zone !== 'desert' && d >= 80) c.lerp(wet, 0.75);      // wet beach band
  // wet beach band
      if (p.zone === 'both' && d > 24 && d < 170) c.lerp(scrub, 0.30);        // sparse scrub tint
      if (d > 240) c.lerp(new THREE.Color(0xe8b98a), 0.35);                   // aerial perspective
      if (d < 17) c.lerp(aoCol, (17 - d) / 17 * 0.3);                         // baked contact AO at road edge
    }, null, 2);
  const terrain = new THREE.Mesh(geo, addSSS(tagNM(new THREE.MeshStandardMaterial({
    vertexColors: true, map: sandTex, roughness: 1, metalness: 0, envMapIntensity: 0.25, flatShading: true }),
    sandMaps, 0.65), 0xff9e57, 0.22));
  terrain.name = 'terrain'; terrain.receiveShadow = true; scene.add(terrain);
}
// sea on the west side of coastal / mixed stretches
{
  const geo = ribbon([20, 32, 52, 85, 140, 240, 430],
    () => 1.1,
    (p, off, i, c) => c.set(off < 40 ? 0x7fe0d8 : off < 100 ? 0x2fb3c8 : 0x1478b8).lerp(new THREE.Color(0xf6b26b), Math.min(0.16, off / 4200)),
    (a, b) => a.zone === 'desert' && b.zone === 'desert', 2);
  // offsets above are signed along normal; flip to west per-point by rebuilding with west sign baked:
  const pos = geo.getAttribute('position');
  for (let i = 0, row = 0; i < route.length; i += 2, row++) {
    const p = route[i];
    let wx = 0, wz = 0; // smoothed west direction (no flips at heading changes)
    for (let j = Math.max(0, i - 8); j <= Math.min(route.length - 1, i + 8); j++) {
      wx += route[j].nx * route[j].west; wz += route[j].nz * route[j].west;
    }
    const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
    [20, 32, 52, 85, 140, 240, 430].forEach((off, k) => {
      pos.setXYZ(row * 7 + k, p.x + wx * off, 1.1, p.z + wz * off);
    });
  }
  geo.computeVertexNormals();
  // PBR sea: low roughness + generated-environment reflection (light planar
  // substitute; no extra reflector render pass on the phone)
  const sea = new THREE.Mesh(geo, tagNM(new THREE.MeshStandardMaterial({ vertexColors: true, map: seaTex,
    transparent: true, opacity: 0.96, roughness: 0.16, metalness: 0.04, envMapIntensity: 1.25 }), seaMaps, 0.8));
  sea.name = 'sea'; scene.add(sea);
}
// road + edge lines + centre dashes
let dashMat = null; const edgeMats = [];
{
  const road = new THREE.Mesh(
    ribbon([-7, 7], p => p.y + 0.12, (p, off, i, c) => c.set(i % 2 ? 0xb9b9bc : 0xc4c4c7)),
    tagNM(new THREE.MeshStandardMaterial({ vertexColors: true, map: asphaltTex, roughness: 0.94, metalness: 0, envMapIntensity: 0.3 }), asphaltMaps, 0.7));
  road.name = 'road'; road.receiveShadow = true; scene.add(road);
  for (const side of [-1, 1]) {
    const edgeMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    edgeMats.push(edgeMat);
    const edge = new THREE.Mesh(
      ribbon([side * 6.35, side * 6.95], p => p.y + 0.2,
        (p, off, i, c) => c.set(Math.floor(i / 2) % 2 ? 0xfcf6ea : 0xc0392b)), edgeMat);
    scene.add(edge);
  }
  const dashGeo = new THREE.PlaneGeometry(0.38, 6.4);
  dashMat = new THREE.MeshBasicMaterial({ color: 0xffd23e });
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, Math.floor(route.length / 2));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  let di = 0;
  for (let i = 0; i < route.length - 1; i += 2) {
    const p = route[i];
    e.set(-Math.PI / 2, 0, Math.atan2(p.tx, p.tz) + Math.PI); q.setFromEuler(e);
    v.set(p.x, p.y + 0.22, p.z); m.compose(v, q, sc); dashes.setMatrixAt(di++, m);
  }
  dashes.count = di; dashes.name = 'centreDashes'; scene.add(dashes);
}

// guardrail along the sea-side edge of coastal / mixed stretches
{
  const pos = [], idx = []; let vi = 0;
  const westDir = i => { let wx = 0, wz = 0;
    for (let j = Math.max(0, i - 8); j <= Math.min(route.length - 1, i + 8); j++) {
      wx += route[j].nx * route[j].west; wz += route[j].nz * route[j].west; }
    const l = Math.hypot(wx, wz) || 1; return [wx / l, wz / l]; };
  for (let i = 0; i < route.length; i += 2) {
    const p = route[i], [wx, wz] = westDir(i);
    pos.push(p.x + wx * 8.8, p.y + 0.52, p.z + wz * 8.8, p.x + wx * 8.8, p.y + 0.92, p.z + wz * 8.8);
    if (i >= 2 && p.zone !== 'desert' && route[i - 2].zone !== 'desert')
      idx.push(vi - 2, vi - 1, vi, vi, vi - 1, vi + 1);
    vi += 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const rail = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    color: 0xb9bec6, metalness: 0.65, roughness: 0.4, side: THREE.DoubleSide }));
  rail.name = 'guardrail'; scene.add(rail);
  const postPts = [];
  for (let i = 0; i < route.length; i += 4) {
    const p = route[i]; if (p.zone === 'desert') continue;
    const [wx, wz] = westDir(i);
    postPts.push([p.x + wx * 8.8, p.y + 0.45, p.z + wz * 8.8]);
  }
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.95, 0.16),
    new THREE.MeshLambertMaterial({ color: 0x6b7078 }), postPts.length);
  const m4 = new THREE.Matrix4();
  postPts.forEach((pt, k) => { m4.makeTranslation(pt[0], pt[1], pt[2]); posts.setMatrixAt(k, m4); });
  posts.name = 'guardrailPosts'; scene.add(posts);
}

// ---------- props (instanced): palms, rocks, dune cones, scrub ----------
function scatter(count, place) {
  const items = [];
  let guard = 0;
  while (items.length < count && guard++ < count * 30) {
    const i = Math.floor(seeded() * route.length), p = route[i];
    const side = seeded() < 0.5 ? -1 : 1;
    const off = side * (13 + seeded() * seeded() * 190);
    const it = place(p, off, i);
    if (it) items.push(it);
  }
  return items;
}
// merge transformed geometries into one (vertex colours optional) — keeps
// multi-piece stylized props at one draw call per instanced set.
function mergeGeos(parts) {
  let total = 0; const items = parts.map(([geo, mtx, col]) => {
    const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(mtx);
    total += g.getAttribute('position').count; return [g, col];
  });
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  const c = new THREE.Color(); let o = 0;
  for (const [g, colHex] of items) {
    const n = g.getAttribute('position').count;
    pos.set(g.getAttribute('position').array, o * 3);
    nor.set(g.getAttribute('normal').array, o * 3);
    c.setHex(colHex === undefined ? 0xffffff : colHex);
    for (let k = 0; k < n; k++) col.set([c.r, c.g, c.b], (o + k) * 3);
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
const M4 = (x, y, z, rx, ry, rz, sx, sy, sz) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
  new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
function groundY(p, off) {
  // approximate terrainInfo at scatter distances (route index unknown here,
  // so use the mean ridge) — close enough that props neither float nor sink
  const d = Math.abs(off), westSide = Math.sign(off) === p.west;
  let y = p.y - 1.4;
  if (d > 11) {
    y += Math.min(34, Math.pow(Math.max(0, d - 20), 0.72) * 1.05) * 0.55 * (westSide && p.zone !== 'desert' ? 0.12 : 1);
    if (d < 30) y = Math.max(y, p.y - 0.6 - (d - 8.5) * 0.035);
    if (westSide && p.zone === 'coastal') {
      if (d > 34) y = Math.min(y, p.y - 1.2 - (d - 34) * 0.16);
      if (d > 78) y = Math.min(y, 1.0);
    }
    if (westSide && p.zone === 'both' && d > 110) y = Math.min(y, 1.4);
  }
  return y;
}
{
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const setInst = (mesh, items, yOff, sMin, sMax) => {
    items.forEach((it, k) => {
      const s = sMin + seeded() * (sMax - sMin);
      e.set(0, seeded() * Math.PI * 2, 0); q.setFromEuler(e);
      v.set(it.x, it.y + yOff * s, it.z); sc.set(s, s * (0.85 + seeded() * 0.4), s);
      m.compose(v, q, sc); mesh.setMatrixAt(k, m);
    });
    mesh.count = items.length; mesh.instanceMatrix.needsUpdate = true; scene.add(mesh);
  };
  const at = (p, off) => ({ x: p.x + p.nx * off, y: groundY(p, off), z: p.z + p.nz * off });
  const palmPts = scatter(isMobile ? 260 : 420, (p, off) =>
    (p.zone !== 'desert' || STATIONS.some(st => Math.abs(st.km - p.km) < 6)) && Math.abs(off) < 120 ? at(p, off) : null);
  const trunkGeo = new THREE.CylinderGeometry(0.15, 0.32, 6.4, 6, 4);
  { const tp = trunkGeo.getAttribute('position');            // gentle bend + ring bulges
    for (let k = 0; k < tp.count; k++) {
      const y = tp.getY(k), t = (y + 3.2) / 6.4;
      tp.setX(k, tp.getX(k) * (1 + Math.sin(t * 22) * 0.10) + t * t * 0.85);
    }
    trunkGeo.computeVertexNormals(); }
  const trunk = new THREE.InstancedMesh(trunkGeo,
    new THREE.MeshStandardMaterial({ color: 0x8a5f36, roughness: 0.95, flatShading: true }), palmPts.length);
  const frondParts = [];
  for (let k = 0; k < 8; k++) {                               // drooping fronds, two greens
    const a = k / 8 * Math.PI * 2;
    frondParts.push([new THREE.BoxGeometry(0.34, 0.05, 3.6),
      M4(Math.sin(a) * 1.55, 0.55 - (k % 3) * 0.22, Math.cos(a) * 1.55, 0.62, a, 0),
      k % 2 ? 0x1e9e4e : 0x2cb85e]);
  }
  frondParts.push([new THREE.IcosahedronGeometry(0.42, 0), M4(0.3, -0.35, 0.2), 0xe08a2e]); // dates
  frondParts.push([new THREE.IcosahedronGeometry(0.36, 0), M4(-0.32, -0.4, -0.15), 0xd97c26]);
  const crown = new THREE.InstancedMesh(mergeGeos(frondParts),
    addSSS(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide }),
      0xd8a84e, 0.5), palmPts.length);
  trunk.name = 'palmTrunk'; crown.name = 'palmCrown';
  trunk.castShadow = crown.castShadow = !isMobile;
  setInst(trunk, palmPts, 3.2, 0.8, 1.35);
  palmPts.forEach((it, k) => { // crowns sit on trunk tops (same seed order approx: reuse scale band)
    e.set(0, k * 1.7, 0); q.setFromEuler(e); v.set(it.x + 0.85, it.y + 6.7, it.z); sc.set(1.05, 1, 1.05);
    m.compose(v, q, sc); crown.setMatrixAt(k, m);
  });
  crown.count = palmPts.length; scene.add(crown);
  const rockPts = scatter(isMobile ? 300 : 520, (p, off) => at(p, off));
  const rockGeo = new THREE.IcosahedronGeometry(1.5, 0);
  { const rp = rockGeo.getAttribute('position'); const seen = {};
    for (let k = 0; k < rp.count; k++) {
      const key = [rp.getX(k), rp.getY(k), rp.getZ(k)].map(v => v.toFixed(2)).join(',');
      if (!(key in seen)) seen[key] = 0.72 + seeded() * 0.55;
      const f = seen[key];
      rp.setXYZ(k, rp.getX(k) * f, rp.getY(k) * f * 0.82, rp.getZ(k) * f);
    }
    rockGeo.computeVertexNormals(); }
  const rocks = new THREE.InstancedMesh(rockGeo,
    tagNM(new THREE.MeshStandardMaterial({ map: rockTex, roughness: 1, flatShading: true }), rockMaps, 0.9), rockPts.length);
  rocks.name = 'rocks'; rocks.castShadow = !isMobile; setInst(rocks, rockPts, 0.5, 0.5, 2.6);
  { const rc = new THREE.Color();
    rockPts.forEach((_, k) => { rc.setHSL(0.08 + seeded() * 0.03, 0.32, 0.42 + seeded() * 0.3); rocks.setColorAt(k, rc); });
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true; }
  const scrubPts = scatter(isMobile ? 260 : 440, (p, off) => p.zone !== 'coastal' ? at(p, off) : null);
  const scrubGeo = mergeGeos([
    [new THREE.ConeGeometry(1.05, 1.5, 5), M4(0, 0.55, 0), 0x5e9e3a],
    [new THREE.ConeGeometry(0.75, 1.15, 5), M4(0.62, 0.35, 0.3), 0x74b84a],
    [new THREE.ConeGeometry(0.65, 1.0, 5), M4(-0.58, 0.3, -0.28), 0x4c8a34],
    [new THREE.CylinderGeometry(0.07, 0.11, 0.6, 5), M4(0, -0.1, 0), 0x6e4a2a]]);
  const scrubM = new THREE.InstancedMesh(scrubGeo,
    addSSS(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: THREE.DoubleSide }),
      0xc9a24e, 0.38), scrubPts.length);
  scrubM.name = 'scrub'; setInst(scrubM, scrubPts, 0.45, 0.45, 1.15);
  // large soft dune mounds inland (east), sand-textured
  const dunePts = scatter(isMobile ? 90 : 150, (p, off) =>
    Math.sign(off) !== p.west && Math.abs(off) > 55 ? at(p, off) : null);
  const duneGeo = new THREE.SphereGeometry(16, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  { const dp = duneGeo.getAttribute('position'); const dc = new Float32Array(dp.count * 3);
    const lo = new THREE.Color(0xdd9a4e), hi = new THREE.Color(0xffe0a8), tc = new THREE.Color();
    for (let k = 0; k < dp.count; k++) {
      const x = dp.getX(k), y = dp.getY(k), z = dp.getZ(k);
      dp.setXYZ(k, x * 1.85, y * 0.34 + Math.sin(x * 0.14) * 0.8, z);   // crescent ridge line
      tc.copy(lo).lerp(hi, Math.min(1, y / 13));
      dc.set([tc.r, tc.g, tc.b], k * 3);
    }
    duneGeo.setAttribute('color', new THREE.BufferAttribute(dc, 3));
    duneGeo.computeVertexNormals(); }
  const dunes = new THREE.InstancedMesh(duneGeo,
    addSSS(tagNM(new THREE.MeshStandardMaterial({ vertexColors: true, map: sandTex, roughness: 1, flatShading: true }),
      sandMaps, 0.5), 0xffa860, 0.26), dunePts.length);
  dunes.name = 'dunes'; setInst(dunes, dunePts, 0.2, 0.8, 2.1);
  // cheap ambient occlusion: soft contact discs baked under palms/rocks/scrub
  // (one instanced draw, no SSAO pass); quality selector fades/hides them
  const aoPts = [];
  palmPts.forEach(it => aoPts.push([it.x, it.y + 0.07, it.z, 2.7]));
  rockPts.forEach(it => aoPts.push([it.x, it.y + 0.07, it.z, 2.9]));
  scrubPts.forEach(it => aoPts.push([it.x, it.y + 0.07, it.z, 1.6]));
  const contactAO = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20),
    new THREE.MeshBasicMaterial({ map: window.__dotTex, color: 0x2a1608, transparent: true,
      opacity: 0.3, depthWrite: false }), aoPts.length);
  aoPts.forEach((pt, k) => { e.set(-Math.PI / 2, 0, 0); q.setFromEuler(e);
    v.set(pt[0], pt[1], pt[2]); sc.set(pt[3], pt[3], 1); m.compose(v, q, sc); contactAO.setMatrixAt(k, m); });
  contactAO.name = 'contactAO'; contactAO.renderOrder = 1; scene.add(contactAO);
}


// ---------- stylized B environment layer (geometry, not just colour) ----------
// Far mesas, coastal cliffs, foam + wet beach, gravel shoulders, delineator
// posts, multi-puff clouds, grass tufts. All instanced/ribbon = few draw
// calls; distant sets rely on fog + frustum culling (simple LOD by distance).
let cloudMat = null, foamMat = null, foamMesh = null, foamU = null, foamTime = 0;
{
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
        v = new THREE.Vector3(), sc = new THREE.Vector3();
  const inst = (geo, mat, items, place) => {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, k) => { place(it, k); mesh.setMatrixAt(k, m); });
    mesh.count = items.length; mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh); return mesh;
  };
  const atOff = (p, off, y) => ({ x: p.x + p.nx * off, y: y === undefined ? groundY(p, off) : y,
                                  z: p.z + p.nz * off, p, off });
  // far mesas / plateau silhouettes, strata-banded, both sides
  const mesaGeo = new THREE.CylinderGeometry(0.58, 1, 1, 8, 3);
  { const mp = mesaGeo.getAttribute('position'); const mc = new Float32Array(mp.count * 3);
    const bands = [new THREE.Color(0xc98a54), new THREE.Color(0xdda96e), new THREE.Color(0xba7c4a)];
    const seen = {};
    for (let k = 0; k < mp.count; k++) {
      const key = [mp.getX(k), mp.getZ(k)].map(t => t.toFixed(2)).join(',');
      if (!(key in seen)) seen[key] = 0.8 + seeded() * 0.45;
      mp.setX(k, mp.getX(k) * seen[key]); mp.setZ(k, mp.getZ(k) * seen[key]);
      const band = bands[Math.min(2, Math.max(0, Math.floor((mp.getY(k) + 0.5) * 3)))];
      mc.set([band.r, band.g, band.b], k * 3);
    }
    mesaGeo.setAttribute('color', new THREE.BufferAttribute(mc, 3));
    mesaGeo.computeVertexNormals(); }
  const mesaPts = scatter(isMobile ? 90 : 140, (p, off) =>
    Math.abs(off) > 150 ? atOff(p, off * 2.7, p.y - 10) : null);
  const mesaMesh = inst(mesaGeo, tagNM(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), rockMaps, 0.35),
    mesaPts, it => {
      const w = 120 + seeded() * 200, h = 18 + seeded() * 40;
      e.set(0, seeded() * Math.PI * 2, 0); q.setFromEuler(e);
      v.set(it.x, it.y + h / 2, it.z); sc.set(w, h, w * (0.55 + seeded() * 0.5));
      m.compose(v, q, sc);
    });
  // coastal cliff rocks at the shore line
  mesaMesh.name = 'mesas';
  const cliffPts = scatter(isMobile ? 130 : 200, (p, off) =>
    p.zone === 'coastal' && Math.sign(off) === p.west && Math.abs(off) > 34 && Math.abs(off) < 86
      ? atOff(p, off) : null);
  const cliffGeo = new THREE.CylinderGeometry(0.45, 1, 1, 6, 2);
  { const cp = cliffGeo.getAttribute('position');
    for (let k = 0; k < cp.count; k++)
      cp.setX(k, cp.getX(k) * (0.8 + seeded() * 0.4));
    cliffGeo.computeVertexNormals(); }
  const cliffMesh = inst(cliffGeo, tagNM(new THREE.MeshStandardMaterial({ map: rockTex, color: 0xd8a468, roughness: 1, flatShading: true }), rockMaps, 0.8),
    cliffPts, it => {
      const w = 3.5 + seeded() * 7, h = 2.5 + seeded() * 6;
      e.set(0, seeded() * Math.PI * 2, 0); q.setFromEuler(e);
      v.set(it.x, it.y + h / 2 - 1, it.z); sc.set(w, h, w * 0.8); m.compose(v, q, sc);
    });
  cliffMesh.name = 'cliffRocks';
  // grass tufts near the road on mixed/coastal stretches
  const tuftGeo = mergeGeos([0, 1, 2, 3, 4].map(k => {
    const a = k / 5 * Math.PI * 2;
    return [new THREE.ConeGeometry(0.16, 1.15, 4),
      M4(Math.sin(a) * 0.3, 0.5, Math.cos(a) * 0.3, Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4),
      k % 2 ? 0x74b84a : 0xa8b84e];
  }));
  const tuftPts = scatter(isMobile ? 160 : 280, (p, off) =>
    p.zone !== 'desert' && Math.abs(off) < 60 ? atOff(p, off) : null);
  const tuftMesh = inst(tuftGeo, addSSS(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: THREE.DoubleSide }), 0xd8b45e, 0.42),
    tuftPts, it => {
      const s = 0.7 + seeded() * 1.1;
      e.set(0, seeded() * Math.PI * 2, 0); q.setFromEuler(e);
      v.set(it.x, it.y, it.z); sc.set(s, s, s); m.compose(v, q, sc);
    });
  tuftMesh.name = 'grassTufts';
  // gravel shoulders both sides of the asphalt
  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(
      ribbon([side * 7, side * 9.4], p => p.y + 0.03,
        (p, off, i, c) => c.set(i % 2 ? 0xb98d58 : 0xa87c4c), null, 2),
      tagNM(new THREE.MeshStandardMaterial({ vertexColors: true, map: sandTex, roughness: 1 }), sandMaps, 0.6));
    sh.receiveShadow = true; scene.add(sh);
  }
  // delineator posts with red reflectors, both sides
  const postPts = [];
  for (let i = 0; i < route.length; i += 10)
    for (const side of [-1, 1]) postPts.push(atOff(route[i], side * 8.6, route[i].y));
  const postMesh = inst(new THREE.BoxGeometry(0.14, 1.05, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xfcf6ea, roughness: 0.6 }), postPts, it => {
      e.set(0, Math.atan2(it.p.tx, it.p.tz), 0); q.setFromEuler(e);
      v.set(it.x, it.y + 0.5, it.z); sc.set(1, 1, 1); m.compose(v, q, sc);
    });
  postMesh.name = 'delineatorPosts';
  const capMesh = inst(new THREE.BoxGeometry(0.2, 0.22, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xd93a2a }), postPts, it => {
      e.set(0, Math.atan2(it.p.tx, it.p.tz), 0); q.setFromEuler(e);
      v.set(it.x, it.y + 1.02, it.z); sc.set(1, 1, 1); m.compose(v, q, sc);
    });
  capMesh.name = 'delineatorCaps';
  // wet beach band + animated foam line on the west shore
  const westRibbon = (offs, y, colorFn, mat) => {
    const geo = ribbon(offs, () => y, colorFn,
      (a, b) => a.zone === 'desert' && b.zone === 'desert', 2);
    const pos = geo.getAttribute('position');
    for (let i = 0, row = 0; i < route.length; i += 2, row++) {
      const p = route[i]; let wx = 0, wz = 0;
      for (let j = Math.max(0, i - 8); j <= Math.min(route.length - 1, i + 8); j++) {
        wx += route[j].nx * route[j].west; wz += route[j].nz * route[j].west;
      }
      const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
      offs.forEach((off, k) => pos.setXYZ(row * offs.length + k, p.x + wx * off, y, p.z + wz * off));
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat); scene.add(mesh); return mesh;
  };
  const wetBeach = westRibbon([11, 21], 1.55, (p, off, i, c) => c.set(0xf0d49a),
    tagNM(new THREE.MeshStandardMaterial({ vertexColors: true, map: sandTex, roughness: 0.85, envMapIntensity: 0.5 }), sandMaps, 0.45));
  wetBeach.name = 'wetBeach';
  // sun-glitter strip on the sea: cheap planar-reflection read, quality-gated opacity
  const glitter = westRibbon([55, 170], 1.35, (p, off, i, c) => c.set(0xffffff),
    new THREE.MeshBasicMaterial({ color: 0xffb36b, transparent: true, opacity: 0.1,
      blending: THREE.AdditiveBlending, depthWrite: false }));
  glitter.name = 'sunGlitter';
  // Running sea foam (2026-12-31, Ayoub's pick, after the river-rally flow
  // map step): thin procedural crest lines drift shoreward as TWO offset
  // copies of the same pattern cross-fading over one period, so the reset
  // lands at zero weight — no jump, no stretch. Density peaks at the water
  // line, breaks up and churns around the coastal rocks (per-vertex rock
  // proximity baked from cliffPts), and fades seaward. One extra draw call,
  // no texture, no pass; quality gates it (eco off) in __applyBeauty.
  {
    const offs = [18, 20.5, 23.5, 27, 32, 39, 48, 60, 76];
    const ys   = [1.66, 1.62, 1.46, 1.34, 1.27, 1.22, 1.20, 1.18, 1.16]; // lace over wet-beach edge
    const pos = [], dat = [], zon = [], idx = []; let vi = 0;
    for (let i = 0; i < route.length; i += 2) {
      const p = route[i]; let wx = 0, wz = 0;
      for (let j = Math.max(0, i - 8); j <= Math.min(route.length - 1, i + 8); j++) {
        wx += route[j].nx * route[j].west; wz += route[j].nz * route[j].west;
      }
      const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
      const zoneF = p.zone === 'coastal' ? 1 : p.zone === 'both' ? 0.7 : 0;
      offs.forEach((off, k) => {
        const x = p.x + wx * off, z = p.z + wz * off;
        let rock = 0;
        if (zoneF > 0) for (const r of cliffPts) {
          const dx = x - r.x, dz = z - r.z, d2 = dx * dx + dz * dz;
          if (d2 < 1200) rock = Math.max(rock, Math.exp(-d2 / 338)); // r=13 m falloff
        }
        pos.push(x, ys[k], z); dat.push(i * 25, off, rock); zon.push(zoneF);
      });
      if (i >= 2 && !(route[i - 2].zone === 'desert' && p.zone === 'desert')) {
        const a = vi - offs.length, b = vi;
        for (let k = 0; k < offs.length - 1; k++)
          idx.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1);
      }
      vi += offs.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aFoam', new THREE.Float32BufferAttribute(dat, 3));
    geo.setAttribute('aZone', new THREE.Float32BufferAttribute(zon, 1));
    geo.setIndex(idx);
    foamU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uStrength: { value: 1 }, uDetail: { value: 0.55 } }]);
    foamMat = new THREE.ShaderMaterial({
      uniforms: foamU, transparent: true, depthWrite: false, fog: true,
      vertexShader: `
        attribute vec3 aFoam; attribute float aZone;
        varying vec3 vFoam; varying float vZone;
        #include <fog_pars_vertex>
        void main() {
          vFoam = aFoam; vZone = aZone;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uTime, uStrength, uDetail;
        varying vec3 vFoam; varying float vZone;
        #include <fog_pars_fragment>
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                     mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        // thin crest lines parallel to shore, broken along their length
        float pattern(float s, float d) {
          float warp = noise(vec2(s * 0.035, d * 0.03)) * 3.2
                     + noise(vec2(s * 0.11, d * 0.09)) * 1.1 * uDetail;
          float crest = pow(0.5 + 0.5 * sin((d + warp) * 1.35), 5.0);
          float breakup = smoothstep(0.30, 0.72, noise(vec2(s * 0.055, d * 0.045) + 7.3));
          float fleck = smoothstep(0.64, 0.92, noise(vec2(s * 0.35, d * 0.35))) * uDetail;
          return crest * (0.30 + 0.70 * breakup) + fleck * 0.22;
        }
        void main() {
          float s = vFoam.x, d = vFoam.y, rock = vFoam.z;
          // flow map: two copies offset by one travel length (2 crest
          // wavelengths = 9.31 m over 3.4 s, ~2.7 m/s shoreward), cross-faded
          float ph = fract(uTime / 3.4);
          float a = pattern(s, d + ph * 9.31);
          float b = pattern(s, d + (ph - 1.0) * 9.31);
          float f = mix(b, a, 1.0 - ph);
          float dens = clamp(1.18 - (d - 18.0) / 52.0, 0.10, 1.0)
                     + exp(-pow((d - 21.0) / 3.5, 2.0)) * 0.55;   // swash line
          float churn = rock * (0.45 + 0.55 * noise(vec2(s * 0.22, d * 0.22) + uTime * 0.12));
          float foam = f * dens * (1.0 - rock * 0.35) + churn * 1.0;
          float alpha = clamp(foam, 0.0, 1.0) * uStrength * vZone
                      * (0.65 + 0.35 * uDetail);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(vec3(1.0, 0.99, 0.96), alpha);
          #include <fog_fragment>
        }` });
    foamMesh = new THREE.Mesh(geo, foamMat);
    foamMesh.name = 'seaFoam'; foamMesh.renderOrder = 2; foamMesh.frustumCulled = false;
    scene.add(foamMesh);
  }
  // multi-puff stylized clouds
  const cloudGeo = mergeGeos([
    [new THREE.SphereGeometry(15, 8, 5), M4(0, 0, 0, 0, 0, 0, 1.7, 0.42, 0.9), 0xffffff],
    [new THREE.SphereGeometry(11, 8, 5), M4(15, 2.5, 2, 0, 0, 0, 1.5, 0.45, 0.85), 0xffffff],
    [new THREE.SphereGeometry(10, 8, 5), M4(-16, 1.5, -2, 0, 0, 0, 1.4, 0.4, 0.8), 0xf2f6fa],
    [new THREE.SphereGeometry(8, 7, 5), M4(4, 5, -3, 0, 0, 0, 1.3, 0.5, 0.8), 0xffffff]]);
  cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, fog: false });
  const cloudPts = scatter(isMobile ? 38 : 60, (p, off) => {
    const it = atOff(p, off * 2.6, p.y + 135 + seeded() * 90); return it;
  });
  const clouds = inst(cloudGeo, cloudMat, cloudPts, it => {
    const s = 1.7 + seeded() * 2.0;
    e.set(0, seeded() * Math.PI * 2, 0); q.setFromEuler(e);
    v.set(it.x, it.y, it.z); sc.set(s, s, s); m.compose(v, q, sc);
  });
  clouds.name = 'clouds'; clouds.frustumCulled = false;
  window.__v2Eco = [clouds, tuftMesh, postMesh, capMesh];
}

// distant birds over the coast: 12 flapping line-Vs, near-zero cost
const BIRDS = 12;
const birdGeo = new THREE.BufferGeometry();
birdGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(BIRDS * 6 * 3), 3));
const birds = new THREE.LineSegments(birdGeo,
  new THREE.LineBasicMaterial({ color: 0x3a2c33, transparent: true, opacity: 0.75 }));
birds.frustumCulled = false; scene.add(birds);
// dust kicked up offroad behind the pickup
const DUST_N = 130;
const dustGeo = new THREE.BufferGeometry();
const dustPos = new Float32Array(DUST_N * 3), dustVel = new Float32Array(DUST_N * 3),
      dustLife = new Float32Array(DUST_N);
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
  color: 0xecc08a, size: 2.3, map: window.__dotTex, transparent: true, opacity: 0.42, depthWrite: false }));
dust.frustumCulled = false; scene.add(dust);
let dustIdx = 0;
// V2.1 temporary tyre tracks on sand/shoulder: one InstancedMesh pool,
// stamped every ~1.3 m, fading by shrinking over ~16 s. Hidden on eco.
const TRACK_N = 240;
const trackMesh = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(0.44, 1.25),
  new THREE.MeshBasicMaterial({ color: 0x8a5a30, transparent: true, opacity: 0.34, depthWrite: false }),
  TRACK_N);
trackMesh.frustumCulled = false; trackMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(trackMesh);
const trackData = Array.from({ length: TRACK_N }, () => ({ life: 0, x: 0, y: -80, z: 0, rot: 0 }));
let trackIdx = 0, trackAcc = 0;
const trackDummy = new THREE.Object3D();
function stampTracks(pf, dt) {
  trackMesh.visible = qualityLevel !== 'eco';
  if (!trackMesh.visible || photo.active) return;
  if (state.surface !== 'asphalt' && Math.abs(state.speed) > 1.2) {
    trackAcc += Math.abs(state.speed) * dt;
    if (trackAcc >= 1.3) {
      trackAcc = 0;
      const heading = Math.atan2(pf.tx * state.dir, pf.tz * state.dir);
      for (const side of [-0.95, 0.95]) {
        const t = trackData[trackIdx = (trackIdx + 1) % TRACK_N];
        t.life = 1; t.rot = heading;
        t.x = pf.x + pf.nx * (state.lat + side);
        t.z = pf.z + pf.nz * (state.lat + side);
        t.y = pf.y + 0.17;
      }
    }
  }
  let dirty = false;
  for (let i = 0; i < TRACK_N; i++) {
    const t = trackData[i];
    if (t.life <= 0) continue;
    t.life -= dt / 16; dirty = true;
    const sc = Math.max(0.001, Math.min(1, t.life * 1.6));
    trackDummy.position.set(t.x, t.life <= 0 ? -80 : t.y, t.z);
    trackDummy.rotation.set(-Math.PI / 2, 0, -t.rot);
    trackDummy.scale.set(sc, sc, 1);
    trackDummy.updateMatrix();
    trackMesh.setMatrixAt(i, trackDummy.matrix);
  }
  if (dirty) trackMesh.instanceMatrix.needsUpdate = true;
}
// wind-blown sand sheets crossing the road during storms (capped count)
const SAND_N = isMobile ? 420 : 750;
const sandGeo = new THREE.BufferGeometry();
const sandPos = new Float32Array(SAND_N * 3), sandSeed = new Float32Array(SAND_N);
for (let i = 0; i < SAND_N; i++) sandSeed[i] = Math.random();
sandGeo.setAttribute('position', new THREE.BufferAttribute(sandPos, 3));
const sandStorm = new THREE.Points(sandGeo, new THREE.PointsMaterial({
  color: 0xe8b878, size: 1.55, map: window.__dotTex, transparent: true, opacity: 0, depthWrite: false }));
sandStorm.frustumCulled = false; sandStorm.visible = false; scene.add(sandStorm);

// ---------- beauty words merge (2026-12-30, isolated stylized-v2 only) ----------
// Layered volumetric-style fog banks + optional rain (OFF by default) with wet
// PBR road/sea reflections. Density follows the quality selector; no post
// chain and no extra render pass, so phone cost stays bounded and measurable.
let rainEnabled = localStorage.getItem('sandSeaRain') === '1'; // default off
let rainAmt = 0, beautyLevel = qualityLevel;
const fogBanks = [];
for (let i = 0; i < 4; i++) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: window.__dotTex, color: 0xf0c090,
    transparent: true, opacity: 0, depthWrite: false, fog: false }));
  sp.scale.set(620 + i * 160, 95 + i * 26, 1); sp.visible = false; sp.name = 'fogBank' + i;
  scene.add(sp); fogBanks.push(sp);
}
const RAIN_N = 950;
const rainPos = new Float32Array(RAIN_N * 6), rainSeed = new Float32Array(RAIN_N);
for (let i = 0; i < RAIN_N; i++) rainSeed[i] = Math.random();
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({
  color: 0xcfe4ee, transparent: true, opacity: 0.5, depthWrite: false }));
rainLines.frustumCulled = false; rainLines.visible = false; rainLines.name = 'rain';
scene.add(rainLines);
function refreshRainButtons() {
  document.querySelectorAll('#rainBtns button').forEach(b =>
    b.classList.toggle('sel', (b.dataset.rain === 'on') === rainEnabled));
}
function setRain(v) {
  rainEnabled = !!v; localStorage.setItem('sandSeaRain', rainEnabled ? '1' : '0');
  refreshRainButtons(); if (window.__applyBeauty) window.__applyBeauty(beautyLevel);
}
document.querySelectorAll('#rainBtns button').forEach(b => b.onclick = () => {
  setRain(b.dataset.rain === 'on');
  showMsg(rainEnabled ? 'المطر الاختياري يعمل — الطريق المبلل يعكس أكثر' : 'المطر الاختياري متوقف');
});
refreshRainButtons();
// Twelve-words additions: ambient drifting sand motes (particles), soft
// volumetric sun rays (additive sprites toward the sun, no raymarch pass),
// high-speed peripheral streaks (motion-blur approximation, no afterimage
// pass) and a soft contact blob under the pickup (cheap AO). Every count
// and opacity follows the quality selector; eco turns them all off.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const MOTES_N = 420;
const motePos = new Float32Array(MOTES_N * 3), moteSeed = new Float32Array(MOTES_N);
for (let i = 0; i < MOTES_N; i++) moteSeed[i] = Math.random();
const moteGeo = new THREE.BufferGeometry();
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
  color: 0xffe0b0, size: 0.55, map: window.__dotTex, transparent: true, opacity: 0.32, depthWrite: false }));
motes.frustumCulled = false; motes.name = 'motes'; scene.add(motes);
const sunRays = [];
for (let i = 0; i < 4; i++) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: window.__dotTex, color: 0xffc98a,
    transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  sp.scale.set(1050 - i * 130, 64 + i * 24, 1); sp.visible = false; sp.name = 'sunRay' + i;
  scene.add(sp); sunRays.push(sp);
}
const STREAK_N = 90;
const streakPos = new Float32Array(STREAK_N * 6);
const streakSeed = Array.from({ length: STREAK_N }, () => ({
  lat: (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 20),
  h: 0.4 + Math.random() * 6.5, sOff: Math.random() * 95 - 18 }));
const streakGeo = new THREE.BufferGeometry();
streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
const streaks = new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({
  color: 0xffe8c8, transparent: true, opacity: 0, depthWrite: false, fog: false,
  blending: THREE.AdditiveBlending }));
streaks.frustumCulled = false; streaks.visible = false; streaks.name = 'speedStreaks'; scene.add(streaks);
let streakOpacity = 0;
const playerBlob = new THREE.Mesh(new THREE.CircleGeometry(2.4, 24),
  new THREE.MeshBasicMaterial({ map: window.__dotTex, color: 0x2a1608, transparent: true,
    opacity: 0.3, depthWrite: false }));
playerBlob.rotation.x = -Math.PI / 2; playerBlob.scale.set(1.05, 1.9, 1);
playerBlob.renderOrder = 1; playerBlob.name = 'playerContactAO'; scene.add(playerBlob);
window.__applyBeauty = level => {
  beautyLevel = level; const q = QUALITY[level];
  window.__beautyGlow = q.glow;
  fogBanks.forEach((sp, i) => sp.visible = i < q.fogLayers);
  rainGeo.setDrawRange(0, Math.min(RAIN_N, q.rain) * 2);
  const gl = scene.getObjectByName('sunGlitter'); if (gl) gl.visible = level !== 'eco';
  if (foamMesh) { foamMesh.visible = q.foam > 0; foamU.uDetail.value = q.foam; }
  // twelve-words quality gates
  motes.visible = q.particles > 0; moteGeo.setDrawRange(0, Math.min(MOTES_N, q.particles));
  sunRays.forEach((sp, i) => sp.visible = i < q.rays);
  streaks.visible = q.blur > 0 && !reducedMotion.matches;
  if (!streaks.visible) { streakOpacity = 0; streaks.material.opacity = 0; }
  const ao = scene.getObjectByName('contactAO');
  if (ao) { ao.visible = q.ao > 0;
    ao.traverse(o => { if (o.material) o.material.opacity = q.ao; }); }
  for (const m of (window.__bakedAO || [])) { m.visible = q.ao > 0; m.material.opacity = q.ao; }
  playerBlob.visible = q.ao > 0; playerBlob.material.opacity = q.ao;
  for (const e of sssEntries) e.u.uSssStrength.value = e.base * q.sss;
  if (window.__applyStreet) window.__applyStreet(level);
  scene.traverse(o => { const mt = o.material;
    if (mt && mt.userData && mt.userData.nm) {
      const want = q.nm > 0 ? mt.userData.nm.map : null;
      if (mt.normalMap !== want) { mt.normalMap = want; mt.needsUpdate = true; }
      if (want) mt.normalScale.setScalar(mt.userData.nm.scale * q.nm);
    } });
};
window.__beauty = { setRain, get rainEnabled() { return rainEnabled; },
  get rainAmt() { return rainAmt; }, fogBanks, rainLines, motes, sunRays, streaks,
  get streakOpacity() { return streakOpacity; }, get sssCount() { return sssEntries.length; } };
let _roadMat = null, _seaMatB = null, _wetMat = null, _glitterMat = null;
function updateBeauty(dt, pf, now) {
  rainAmt += ((rainEnabled ? 1 : 0) - rainAmt) * Math.min(1, dt * 0.8);
  window.__rainAmt = rainAmt;
  const q = QUALITY[beautyLevel];
  // layered fog banks hugging coast/desert at staggered heights/distances
  const wx = pf.nx * pf.west, wz = pf.nz * pf.west;
  fogBanks.forEach((sp, i) => {
    if (!sp.visible) return;
    const ahead = 260 + i * 210, side = (i % 2 ? -1 : 1) * (90 + i * 70);
    sp.position.set(pf.x + pf.tx * state.dir * ahead + wx * side,
      pf.y + 16 + i * 15, pf.z + pf.tz * state.dir * ahead + wz * side);
    sp.material.color.copy(scene.fog.color);
    sp.material.opacity = (0.05 + i * 0.012 + rainAmt * 0.07 + env.storm * 0.05) * q.glow;
  });
  // rain streaks in a box around the pickup
  rainLines.visible = rainAmt > 0.02;
  if (rainLines.visible) {
    rainLines.material.opacity = 0.5 * rainAmt;
    const n = Math.min(RAIN_N, q.rain);
    for (let i = 0; i < n; i++) {
      let x = rainPos[i * 6], y = rainPos[i * 6 + 1], z = rainPos[i * 6 + 2];
      const dx = x - player.position.x, dz = z - player.position.z;
      if (!x || dx * dx + dz * dz > 55 * 55 || y < pf.y - 2) {
        x = player.position.x + (Math.random() - 0.5) * 95;
        z = player.position.z + (Math.random() - 0.5) * 95;
        y = pf.y + 26 + Math.random() * 20;
      }
      y -= dt * (46 + rainSeed[i] * 18); x += dt * wx * 7; z += dt * wz * 7;
      rainPos.set([x, y, z, x - wx * 0.22, y + 1.7, z - wz * 0.22], i * 6);
    }
    rainGeo.getAttribute('position').needsUpdate = true;
  }
  // wet PBR: rain lowers roughness and raises env reflection (road/sea/beach)
  if (!_roadMat) { // chunk groups after the perf pass: material is shared
    const matOf = n => { const o = scene.getObjectByName(n);
      return o && (o.material || (o.children[0] && o.children[0].material)); };
    _roadMat = matOf('road'); _seaMatB = matOf('sea');
    _wetMat = matOf('wetBeach'); _glitterMat = matOf('sunGlitter');
  }
  if (_roadMat) { _roadMat.roughness = 0.94 - rainAmt * 0.62;
    _roadMat.envMapIntensity = 0.3 + rainAmt * 0.95;
    _roadMat.color.setScalar(1 - rainAmt * 0.22); }
  if (_seaMatB) { _seaMatB.roughness = 0.16 - rainAmt * 0.07;
    _seaMatB.envMapIntensity = 1.25 + rainAmt * 0.45; }
  if (_wetMat) { _wetMat.roughness = 0.85 - rainAmt * 0.45;
    _wetMat.envMapIntensity = 0.5 + rainAmt * 0.7; }
  if (_glitterMat) { const day = Math.max(0, 1 - env.phase * 1.25);
    _glitterMat.opacity = 0.11 * q.glow * day * (1 - env.storm * 0.7) * (1 - rainAmt * 0.45); }
  // animated sea normal offset: reflection breakup shimmers (planar approx)
  if (_seaMatB && _seaMatB.normalMap) {
    _seaMatB.normalMap.offset.y = (now * 0.000008) % 1;
    _seaMatB.normalMap.offset.x = (now * 0.000003) % 1;
  }
  const skyU = window.__skyU, sunDir = skyU ? skyU.sunDir.value : null;
  const sunAmt = skyU ? skyU.sunAmt.value : 0;
  // running sea foam: accumulated clock (no jump on toggle), slowed under
  // prefers-reduced-motion, dimmed at night, livelier in a storm
  if (foamMesh && foamMesh.visible) {
    foamTime += dt * (reducedMotion.matches ? 0.22 : 1);
    foamU.uTime.value = foamTime;
    foamU.uStrength.value = (0.35 + 0.65 * Math.min(1, sunAmt))
      * (1 + env.storm * 0.35) * (1 - rainAmt * 0.25);
  }
  // SSS sun direction follows the real sun
  if (sunDir) for (const e of sssEntries) e.u.uSunDirW.value.copy(sunDir);
  // ambient sand motes drifting across the road (particles)
  if (motes.visible && dt > 0) {
    motes.material.opacity = 0.32 * (0.35 + 0.65 * Math.min(1, sunAmt)) * (1 - rainAmt * 0.7);
    const n = Math.min(MOTES_N, q.particles);
    for (let i = 0; i < n; i++) {
      let x = motePos[i * 3], y = motePos[i * 3 + 1], z = motePos[i * 3 + 2];
      const dx = x - player.position.x, dz = z - player.position.z;
      if (!x || dx * dx + dz * dz > 52 * 52 || y < pf.y - 2 || y > pf.y + 16) {
        x = player.position.x + (Math.random() - 0.5) * 95;
        z = player.position.z + (Math.random() - 0.5) * 95;
        y = pf.y + 0.3 + Math.random() * 9;
      }
      x += (wx * 3.2 + pf.tx * state.dir * 1.2) * dt * (0.6 + moteSeed[i]);
      z += (wz * 3.2 + pf.tz * state.dir * 1.2) * dt * (0.6 + moteSeed[i]);
      y += Math.sin(now / 700 + i * 1.7) * dt * 0.55;
      motePos[i * 3] = x; motePos[i * 3 + 1] = y; motePos[i * 3 + 2] = z;
    }
    moteGeo.getAttribute('position').needsUpdate = true;
  }
  // volumetric sun rays: soft additive sheets toward the low sun
  if (sunDir) sunRays.forEach((sp, i) => {
    if (!sp.visible) return;
    const px = -sunDir.z, pz = sunDir.x, side = (i - 1.5) * 270;
    sp.position.set(player.position.x + sunDir.x * 860 + px * side,
      pf.y + 105 + i * 38, player.position.z + sunDir.z * 860 + pz * side);
    sp.material.opacity = (0.085 - i * 0.016) * q.glow * Math.min(1.15, sunAmt)
      * (1 - env.storm * 0.7) * (1 - rainAmt * 0.6);
  });
  // contact blob under the pickup
  if (playerBlob.visible) {
    playerBlob.position.set(player.position.x, pf.y + 0.16, player.position.z);
    playerBlob.rotation.z = Math.atan2(pf.tx * state.dir, pf.tz * state.dir);
  }
  // motion-blur approximation: peripheral speed streaks only at high speed,
  // off on eco and under prefers-reduced-motion
  const spF = Math.abs(state.speed) / 58;
  const blurTarget = (dt > 0 && state.playing && q.blur > 0 && !reducedMotion.matches)
    ? Math.max(0, Math.min(1, (spF - 0.6) / 0.35)) * 0.32 * q.blur : 0;
  streakOpacity += (blurTarget - streakOpacity) * Math.min(1, dt * 3 + (dt === 0 ? 1 : 0));
  streaks.material.opacity = streakOpacity;
  if (streaks.visible && streakOpacity > 0.004 && dt > 0) {
    const hx = pf.tx * state.dir, hz = pf.tz * state.dir, len = 2 + spF * 7;
    for (let i = 0; i < STREAK_N; i++) {
      const sd = streakSeed[i];
      sd.sOff -= (Math.abs(state.speed) * 0.92 + 6) * dt;
      if (sd.sOff < -18) { sd.sOff += 95;
        sd.lat = (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 20);
        sd.h = 0.4 + Math.random() * 6.5; }
      const x = player.position.x + hx * sd.sOff + pf.nx * sd.lat;
      const z = player.position.z + hz * sd.sOff + pf.nz * sd.lat;
      const y = pf.y + sd.h;
      streakPos.set([x, y, z, x - hx * len, y, z - hz * len], i * 6);
    }
    streakGeo.getAttribute('position').needsUpdate = true;
  }
}

// ---------- signs (Arabic canvas textures, regenerated per direction) ----------
const signBoards = []; // {mesh, km, kind:'station'|'distance', name}
function signTexture(lines) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#1b3420'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = '#f09b39'; g.fillRect(0, 0, 512, 34);
  g.strokeStyle = '#fcf6ea'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 240);
  g.textAlign = 'center'; g.fillStyle = '#fcf6ea';
  g.font = '700 74px system-ui, Tahoma, Arial';
  g.fillText(lines[0], 256, lines[1] ? 128 : 158);
  if (lines[1]) { g.font = '600 56px system-ui, Tahoma, Arial'; g.fillStyle = '#f09b39'; g.fillText(lines[1], 256, 208); }
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const signPostGeo = new THREE.CylinderGeometry(0.09, 0.09, 3.4, 6);
const signPostMat = new THREE.MeshLambertMaterial({ color: 0x7a5230 });
const signBoardGeo = new THREE.PlaneGeometry(6.4, 3.2);
const distCullGroups = []; // {grp, s} static groups hidden beyond viewDist
function addSign(km, kind, name, targetKm) {
  const f = frameAt(km * SCALE);
  const side = -f.west; // east side of road, facing traffic both ways (double-sided board)
  const off = side * 11.5;
  const grp = new THREE.Group();
  const post = new THREE.Mesh(signPostGeo, signPostMat);
  post.position.y = 1.7; grp.add(post);
  const boardMat = new THREE.MeshBasicMaterial();
  const board = new THREE.Mesh(signBoardGeo, boardMat);
  board.position.y = 4.4; grp.add(board);
  const boardBack = new THREE.Mesh(board.geometry, boardMat); // readable from both directions
  boardBack.position.y = 4.4; boardBack.rotation.y = Math.PI; grp.add(boardBack);
  grp.position.set(f.x + f.nx * off, f.y - 0.4, f.z + f.nz * off);
  grp.rotation.y = Math.atan2(f.tx, f.tz);
  grp.updateMatrix(); grp.matrixAutoUpdate = false;
  scene.add(grp); distCullGroups.push({ grp, s: km * SCALE });
  signBoards.push({ board, km, kind, name, targetKm });
}
STATIONS.forEach(st => addSign(Math.max(0.4, Math.min(TOTAL_KM - 0.4, st.km)), 'station', st.name));
for (let km = 25; km < TOTAL_KM - 5; km += 25) addSign(km, 'distance');
function refreshSigns(dir) {
  const destKm = dir > 0 ? seg().to : seg().from;
  const dest = STATIONS.reduce((a, b) => Math.abs(b.km - destKm) < Math.abs(a.km - destKm) ? b : a, STATIONS[0]);
  for (const s of signBoards) {
    let lines;
    if (s.kind === 'station') {
      const remain = Math.round(Math.abs(dest.km - s.km));
      lines = [s.name, remain > 0 ? dest.name + ' ' + remain : 'نهاية الطريق'];
    } else if (s.kind === 'fuel' || s.kind === 'rest') {
      const list = s.kind === 'fuel' ? FUEL_STATIONS : REST_AREAS;
      const distTo = km => (km - s.km) * dir;
      let target = s.targetKm;
      if (distTo(target) < -0.5) {
        const nxt = list.filter(x => distTo(x.km) > 0.5).sort((a, b) => distTo(a.km) - distTo(b.km))[0];
        target = nxt ? nxt.km : null;
      }
      if (target === null) lines = [s.name, 'لا محطة قادمة'];
      else {
        const d = Math.max(0, distTo(target));
        lines = [s.name, d <= 0.6 ? 'هنا' : 'بعد ' + Math.round(d) + ' كم'];
      }
    } else {
      const ahead = STATIONS.filter(st => st.km >= seg().from - 0.5 && st.km <= seg().to + 0.5 &&
        (dir > 0 ? st.km > s.km + 1 : st.km < s.km - 1))
        .sort((a, b) => dir > 0 ? a.km - b.km : b.km - a.km)[0] || dest;
      lines = [ahead.name, Math.round(Math.abs(ahead.km - s.km)) + ' كم'];
    }
    if (s.board.material.map) s.board.material.map.dispose();
    s.board.material.map = signTexture(lines); s.board.material.needsUpdate = true;
  }
}

// ---------- station buildings (generic low-poly blocks, east side) ----------
// Batched: one InstancedMesh per station for walls, one for night windows,
// one for baked contact-AO discs — was ~40 individual meshes per town with
// no distance culling at all. Seeded call order kept, so the towns are
// identical; groups hide beyond the quality view distance.
{
  const wallCols = [0xfcf6ea, 0xe8dcc4, 0xdfc9a8, 0xf0e6d2];
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const winGeo = new THREE.PlaneGeometry(1, 0.85);
  const aoGeo = new THREE.CircleGeometry(1, 20);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(),
        v4 = new THREE.Vector3(), sc4 = new THREE.Vector3(), c4 = new THREE.Color();
  window.__bakedAO = [];
  for (const st of STATIONS) {
    const f = frameAt(Math.max(0.3, Math.min(TOTAL_KM - 0.3, st.km)) * SCALE);
    const big = (st.name === 'كلميم' || st.name === 'العيون' || st.name === 'الداخلة') ? 26 : (st.name === 'طانطان' || st.name === 'طرفاية' || st.name === 'بوجدور') ? 16 : 8;
    const walls = [], wins = [], aos = [];
    for (let k = 0; k < big; k++) {
      const along = (seeded() - 0.5) * 260, off = -f.west * (26 + seeded() * 85);
      const w = 7 + seeded() * 9, h = 4 + seeded() * (big > 20 ? 11 : 6), d = 7 + seeded() * 8;
      const bx = f.x + f.tx * along + f.nx * off, bz = f.z + f.tz * along + f.nz * off;
      const rot = Math.atan2(f.tx, f.tz) + (seeded() - 0.5) * 0.5;
      walls.push({ x: bx, y: f.y + h / 2 - 1.2, z: bz, w, h, d, rot, col: wallCols[k % wallCols.length] });
      aos.push({ x: bx, y: f.y - 1.05, z: bz, r: Math.max(w, d) * 0.85 });
      for (let wy = 0; wy < Math.min(3, Math.floor(h / 3.4)); wy++) { // windows light up at night
        const face = off - Math.sign(off) * (Math.max(w, d) / 2 + 0.08);
        wins.push({ x: f.x + f.tx * along + f.nx * face, y: f.y + 0.7 + wy * 3.1,
          z: f.z + f.tz * along + f.nz * face, w: Math.min(3.6, w * 0.45),
          rot: Math.atan2(-Math.sign(off) * f.nx, -Math.sign(off) * f.nz) });
      }
    }
    const grp = new THREE.Group();
    const wallMesh = new THREE.InstancedMesh(unitBox, wallMat, walls.length);
    walls.forEach((b, k) => {
      e4.set(0, b.rot, 0); q4.setFromEuler(e4); v4.set(b.x, b.y, b.z); sc4.set(b.w, b.h, b.d);
      m4.compose(v4, q4, sc4); wallMesh.setMatrixAt(k, m4);
      wallMesh.setColorAt(k, c4.setHex(b.col));
    });
    wallMesh.castShadow = !isMobile; grp.add(wallMesh);
    if (wins.length) {
      const winMesh = new THREE.InstancedMesh(winGeo, nightWindowMat, wins.length);
      wins.forEach((b, k) => {
        e4.set(0, b.rot, 0); q4.setFromEuler(e4); v4.set(b.x, b.y, b.z); sc4.set(b.w, 1, 1);
        m4.compose(v4, q4, sc4); winMesh.setMatrixAt(k, m4);
      });
      grp.add(winMesh);
    }
    const aoMesh = new THREE.InstancedMesh(aoGeo, new THREE.MeshBasicMaterial({
      map: window.__dotTex, color: 0x2a1608, transparent: true, opacity: 0.3, depthWrite: false }), aos.length);
    aos.forEach((b, k) => {
      e4.set(-Math.PI / 2, 0, 0); q4.setFromEuler(e4); v4.set(b.x, b.y, b.z); sc4.set(b.r, b.r, 1);
      m4.compose(v4, q4, sc4); aoMesh.setMatrixAt(k, m4);
    });
    aoMesh.renderOrder = 1; grp.add(aoMesh); window.__bakedAO.push(aoMesh);
    if (big >= 16) { // minaret silhouette
      const off = -f.west * 44;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 20, 3),
        new THREE.MeshLambertMaterial({ color: 0xf0e6d2 }));
      tower.position.set(f.x + f.nx * off, f.y + 8.8, f.z + f.nz * off); grp.add(tower);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4.5, 4),
        new THREE.MeshLambertMaterial({ color: 0x1b5e4b }));
      cap.position.set(tower.position.x, f.y + 21, tower.position.z); cap.rotation.y = Math.PI / 4; grp.add(cap);
    }
    scene.add(grp); distCullGroups.push({ grp, s: st.km * SCALE });
  }
}


// ---------- fuel stations + rest areas (at real towns on the route) ----------
// Positions are the real towns' km on the route (OSM/Nominatim station list);
// exact pump coordinates were not fetched (Overpass unavailable 2026-12-20),
// so stations sit at the towns themselves. No fuel brand names or logos.
const FUEL_STATIONS = [
  { name: 'كلميم', km: 3 }, { name: 'طانطان', km: 128.2 }, { name: 'الوطية', km: 151.3 },
  { name: 'أخفنير', km: 241.6 }, { name: 'طرفاية', km: 341.7 }, { name: 'الدورة', km: 400.2 },
  { name: 'العيون', km: 440 }, { name: 'المرسى', km: 469.1 }, { name: 'لمسيد', km: 549.9 },
  { name: 'بوجدور', km: 630.4 }, { name: 'أفتيسات', km: 692.8 }, { name: 'نتيرفت', km: 910.7 },
  { name: 'الداخلة', km: 976 }
];
const REST_AREAS = [
  { name: 'لبيار', km: 41.8 }, { name: 'رأس أومليل', km: 88.5 },
  { name: 'الشبيكة', km: 185.6 }, { name: 'محمية خنيفيس', km: 291.9 },
  { name: 'الجريفية', km: 775 }
];
const serviceGroups = []; // {grp, s} for distance culling
{
  const cream = new THREE.MeshLambertMaterial({ color: 0xfcf6ea });
  const greenM = new THREE.MeshLambertMaterial({ color: 0x1b5e4b });
  const goldM = new THREE.MeshLambertMaterial({ color: 0xf09b39 });
  const darkM = new THREE.MeshLambertMaterial({ color: 0x2e2b24 });
  const slabM = new THREE.MeshLambertMaterial({ color: 0x9a958c });
  const woodM = new THREE.MeshLambertMaterial({ color: 0x7a5230 });
  const leafM = new THREE.MeshLambertMaterial({ color: 0x2e6b3e });
  const glowM = new THREE.MeshBasicMaterial({ color: 0xffe8b0 });
  const bx = (grp, w, h, d, x, y, z, mat) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, y, z); b.castShadow = !isMobile; grp.add(b); return b;
  };
  function totem(grp, label, roadSign) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 5.2, 6), darkM);
    pole.position.set(roadSign * 7.5, 2.6, 0); grp.add(pole);
    const mat = new THREE.MeshBasicMaterial({ map: signTexture([label]) });
    for (const flip of [0, Math.PI]) {
      const board = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.3), mat);
      board.position.set(roadSign * 7.5, 5.6, 0);
      board.rotation.y = roadSign * Math.PI / 2 + flip; grp.add(board);
    }
  }
  function buildFuel(st) {
    const f = frameAt(st.km * SCALE);
    const lat = -f.west * 21;               // east side of the road
    const roadSign = Math.sign(lat);        // local +x toward road when lat>0
    const grp = new THREE.Group();
    bx(grp, 22, 0.24, 30, 0, 0.12, 0, slabM);                       // forecourt
    for (const px of [-5.5, 5.5]) for (const pz of [-7, 7])
      bx(grp, 0.34, 4.6, 0.34, px, 2.3, pz, darkM);                 // canopy posts
    bx(grp, 14.5, 0.4, 18, 0, 4.85, 0, cream);                      // canopy roof
    bx(grp, 14.7, 0.34, 18.2, 0, 4.55, 0, goldM);                   // gold trim band
    bx(grp, 12, 0.12, 15, 0, 4.38, 0, glowM);                       // lit underside
    for (const pz of [-3.6, 3.6]) {                                 // pumps
      bx(grp, 0.85, 1.65, 0.6, roadSign * 1.6, 0.95, pz, cream);
      bx(grp, 0.9, 0.34, 0.65, roadSign * 1.6, 1.86, pz, greenM);
      bx(grp, 0.06, 0.55, 0.44, roadSign * 2.05, 1.25, pz, darkM);  // screen
    }
    bx(grp, 8.5, 3.6, 11, -roadSign * 8.6, 1.8, 0, cream);          // shop building
    bx(grp, 8.9, 0.35, 11.4, -roadSign * 8.6, 3.78, 0, greenM);
    bx(grp, 0.08, 1.7, 8.6, -roadSign * 4.3, 1.55, 0, darkM);       // glass front
    bx(grp, 0.08, 0.7, 8.6, -roadSign * 4.3, 2.95, 0, goldM);       // fascia
    totem(grp, 'محطة وقود', roadSign);
    grp.position.set(f.x + f.nx * lat, f.y - 0.55, f.z + f.nz * lat);
    grp.rotation.y = Math.atan2(f.tx, f.tz);
    scene.add(grp); serviceGroups.push({ grp, s: st.km * SCALE });
  }
  function buildRest(st) {
    const f = frameAt(st.km * SCALE);
    const lat = f.west * 20;                // sea side where possible
    const roadSign = Math.sign(lat);
    const grp = new THREE.Group();
    bx(grp, 18, 0.22, 26, 0, 0.11, 0, slabM);
    for (const pz of [-8, 0, 8]) {                                  // shade canopies + benches
      for (const px of [-2.6, 2.6]) bx(grp, 0.24, 2.9, 0.24, px, 1.45, pz, woodM);
      bx(grp, 6.6, 0.22, 5.6, 0, 3.05, pz, goldM);
      bx(grp, 3.4, 0.18, 0.85, 0, 0.62, pz, woodM);
      bx(grp, 3.4, 0.7, 0.16, -0.42, 1.0, pz, woodM);
      bx(grp, 0.22, 0.55, 0.8, -1.4, 0.3, pz, darkM);
      bx(grp, 0.22, 0.55, 0.8, 1.4, 0.3, pz, darkM);
    }
    for (const [px, pz] of [[-6.5, -11], [6.5, -4], [-6.5, 5], [6.5, 11]]) { // palms
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 6.2, 6), woodM);
      trunk.position.set(px, 3.1, pz); trunk.castShadow = !isMobile; grp.add(trunk);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.5, 8), leafM);
      crown.position.set(px, 6.5, pz); crown.castShadow = !isMobile; grp.add(crown);
    }
    bx(grp, 6.5, 3.1, 8, -roadSign * 7.6, 1.55, 0, cream);          // small kiosk
    bx(grp, 6.9, 0.3, 8.4, -roadSign * 7.6, 3.25, 0, greenM);
    bx(grp, 0.08, 1.5, 6.2, -roadSign * 4.32, 1.45, 0, darkM);
    totem(grp, 'استراحة', roadSign);
    grp.position.set(f.x + f.nx * lat, f.y - 0.55, f.z + f.nz * lat);
    grp.rotation.y = Math.atan2(f.tx, f.tz);
    scene.add(grp); serviceGroups.push({ grp, s: st.km * SCALE });
  }
  FUEL_STATIONS.forEach(buildFuel);
  REST_AREAS.forEach(buildRest);
  // advance warning boards 10 real km before each service, both directions,
  // plus a board at the service itself
  for (const st of FUEL_STATIONS) {
    addSign(Math.max(0.4, st.km - 10), 'fuel', 'محطة وقود', st.km);
    addSign(Math.min(TOTAL_KM - 0.4, st.km + 10), 'fuel', 'محطة وقود', st.km);
    addSign(st.km, 'fuel', 'محطة وقود', st.km);
  }
  for (const st of REST_AREAS) {
    addSign(Math.max(0.4, st.km - 10), 'rest', 'استراحة', st.km);
    addSign(Math.min(TOTAL_KM - 0.4, st.km + 10), 'rest', 'استراحة', st.km);
    addSign(st.km, 'rest', 'استراحة', st.km);
  }
}

// ---------- drive feel + street life (2026-12-31, Ayoub: car motion + street) ----------
// One coherent slice, everything quality-gated (eco: street=0 hides the
// decoration, keeps the driving physics gentler). Existing birds, delineator
// caps, town windows, sand tracks and offroad dust are strengthened, not
// duplicated. All procedural, no downloads, no extra render pass.
const streetQ = () => (QUALITY[qualityLevel].street === undefined ? 0.55 : QUALITY[qualityLevel].street);
const streetState = { bumps: 0, reflectors: 0, kmSigns: 0, speedSigns: 0,
                      parked: 0, animals: 0, townLights: 0, nightF: 0 };
// visible bumps / patched potholes on the asphalt (physics in stepBumps)
const bumpSpots = [];
{ let s = 800;
  while (s < TOTAL_M - 800) { s += 480 + seeded() * 950;
    bumpSpots.push({ s, lat: (seeded() * 2 - 1) * 4.3, h: 0.45 + seeded() * 0.95, hitAt: -9 }); } }
streetState.bumps = bumpSpots.length;
const bumpMesh = new THREE.InstancedMesh(
  new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false }),
  bumpSpots.length);
{ const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
        v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  bumpSpots.forEach((b, k) => { const f = frameAt(b.s);
    e.set(0, Math.atan2(f.tx, f.tz), 0); q.setFromEuler(e);
    v.set(f.x + f.nx * b.lat, f.y + 0.24, f.z + f.nz * b.lat);
    sc.set(0.65 + b.h * 0.45, 1, 1.05 + b.h * 0.65); m.compose(v, q, sc);
    bumpMesh.setMatrixAt(k, m);
    bumpMesh.setColorAt(k, c.setHex(k % 3 ? 0x2b2b30 : 0x5a5b60)); });
  bumpMesh.instanceMatrix.needsUpdate = true;
  if (bumpMesh.instanceColor) bumpMesh.instanceColor.needsUpdate = true;
  bumpMesh.renderOrder = 1; bumpMesh.name = 'roadBumps'; scene.add(bumpMesh); }
function stepBumps() { // returns suspension impulse 0..~1.4 when a wheel crosses one
  if (!state.playing || photo.active || Math.abs(state.speed) < 6) return 0;
  for (const b of bumpSpots) {
    if (Math.abs(b.s - state.s) > 2.6 || Math.abs(b.lat - state.lat) > 1.8) continue;
    if (state.time - b.hitAt < 2.5) return 0;
    b.hitAt = state.time;
    const imp = b.h * Math.min(1, Math.abs(state.speed) / 24) * (qualityLevel === 'eco' ? 0.6 : 1);
    if (imp > 0.5) { buzz(14); beep(57, 0.16, 'triangle', 0.16); }
    return imp;
  }
  return 0;
}
// retroreflectors: delineator caps both sides + guardrail studs on the sea
// side; per-instance colour brightens inside the headlight beam at dusk/night
const reflData = []; // {s, kind:0 amber edge | 1 red rail}
let reflMesh = (() => {
  const pts = [];
  for (let i = 0; i < route.length; i += 6) { const p = route[i];
    for (const side of [-1, 1]) { pts.push([p.x + p.nx * side * 8.6, p.y + 0.78, p.z + p.nz * side * 8.6]);
      reflData.push({ s: i * 25, kind: 0 }); }
    if (p.zone !== 'desert') { const off = p.west * 8.8;
      pts.push([p.x + p.nx * off, p.y + 0.95, p.z + p.nz * off]);
      reflData.push({ s: i * 25, kind: 1 }); } }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, toneMapped: false }), pts.length);
  const m = new THREE.Matrix4(), c = new THREE.Color(0x664411);
  pts.forEach((pt, k) => { m.makeTranslation(pt[0], pt[1], pt[2]);
    mesh.setMatrixAt(k, m); mesh.setColorAt(k, c); });
  mesh.instanceMatrix.needsUpdate = true; mesh.name = 'reflectors';
  scene.add(mesh); streetState.reflectors = pts.length; return mesh;
})();
// kilometre boards every 10 real km + speed boards near towns (shared speed
// textures; km boards are small canvases, distance-culled in updateStreet)
const streetSigns = []; // {grp, s, kind, idx}
function kmTex(km) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#fcf6ea'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#1b3420'; g.lineWidth = 14; g.strokeRect(10, 10, 236, 236);
  g.textAlign = 'center'; g.fillStyle = '#1b3420';
  g.font = '800 96px system-ui, Tahoma, Arial'; g.fillText(String(km), 128, 138);
  g.font = '700 52px system-ui, Tahoma, Arial'; g.fillStyle = '#c0392b';
  g.fillText('كم', 128, 212);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const speedTexCache = {};
function speedTex(v) {
  if (speedTexCache[v]) return speedTexCache[v];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#fcf6ea'; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.fill();
  g.strokeStyle = '#c0392b'; g.lineWidth = 30;
  g.beginPath(); g.arc(128, 128, 104, 0, 7); g.stroke();
  g.textAlign = 'center'; g.fillStyle = '#1b3420';
  g.font = '800 104px system-ui, Tahoma, Arial'; g.fillText(String(v), 128, 168);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  speedTexCache[v] = t; return t;
}
{ const postMat = new THREE.MeshLambertMaterial({ color: 0x6b7078 });
  const addStreetSign = (km, lat, size, tex, kind) => {
    const f = frameAt(km * SCALE), grp = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 6), postMat);
    post.position.y = 1.3; grp.add(post);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: kind === 'speed' });
    for (const flip of [0, Math.PI]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      b.position.y = 2.6 + size / 2; b.rotation.y = flip; grp.add(b); }
    grp.position.set(f.x + f.nx * lat, f.y - 0.3, f.z + f.nz * lat);
    grp.rotation.y = Math.atan2(f.tx, f.tz);
    scene.add(grp);
    streetSigns.push({ grp, s: km * SCALE, kind, idx: streetSigns.length });
  };
  for (let km = 10; km < TOTAL_KM - 4; km += 10) {
    const f = frameAt(km * SCALE);
    addStreetSign(km, -f.west * 10.9, 1.75, kmTex(km), 'km'); streetState.kmSigns++;
  }
  for (const st of STATIONS) { // slow near settlements, open-road limit after
    if (st.km > 4) addStreetSign(st.km - 2.2, 9.9, 1.9, speedTex(80), 'speed');
    addStreetSign(Math.max(0.6, Math.min(TOTAL_KM - 0.6, st.km)), 9.9, 1.9, speedTex(60), 'speed');
    if (st.km < TOTAL_KM - 4) addStreetSign(st.km + 2.2, 9.9, 1.9, speedTex(100), 'speed');
    streetState.speedSigns += 3;
  }
}
// parked vehicles at fuel stations + rest areas (merged geometry, 1 draw each)
const parkedCars = []; // {mesh, s, idx}
{ const cols = [0xc96f2e, 0xe8e0cc, 0x39536b, 0x7a3b2e, 0x2e6b4f, 0x8a8f96];
  const wheel = (x, z, r) => [new THREE.CylinderGeometry(r, r, 0.32, 12),
    M4(x, r, z, 0, 0, Math.PI / 2), 0x14181a];
  const buildParked = (kind, col) => {
    let parts;
    if (kind === 'truck') parts = [
      [new THREE.BoxGeometry(2.3, 1.5, 1.9), M4(0, 1.3, 3.1), col],
      [new THREE.BoxGeometry(2.5, 2.6, 5.6), M4(0, 1.95, -1.2), 0xf3ead2],
      [new THREE.BoxGeometry(2.1, 0.8, 0.1), M4(0, 1.75, 4.06), 0x8fb8c4],
      wheel(-1.05, 3.0, 0.52), wheel(1.05, 3.0, 0.52), wheel(-1.05, -2.6, 0.52), wheel(1.05, -2.6, 0.52)];
    else if (kind === 'pickup') parts = [
      [new THREE.BoxGeometry(1.9, 0.62, 5.2), M4(0, 0.78, 0), col],
      [new THREE.BoxGeometry(1.66, 0.95, 1.5), M4(0, 1.55, 0.72), 0x8fb8c4],
      [new THREE.BoxGeometry(1.78, 0.1, 1.6), M4(0, 2.06, 0.72), col],
      [new THREE.BoxGeometry(1.7, 0.42, 2.3), M4(0, 1.28, -1.35), col],
      wheel(-0.92, 1.72, 0.46), wheel(0.92, 1.72, 0.46), wheel(-0.92, -1.78, 0.46), wheel(0.92, -1.78, 0.46)];
    else parts = [
      [new THREE.BoxGeometry(1.85, 0.58, 4.4), M4(0, 0.62, 0), col],
      [new THREE.BoxGeometry(1.63, 0.52, 2.1), M4(0, 1.14, -0.25), 0x8fb8c4],
      [new THREE.BoxGeometry(1.7, 0.09, 2.3), M4(0, 1.44, -0.25), col],
      wheel(-0.82, 1.45, 0.36), wheel(0.82, 1.45, 0.36), wheel(-0.82, -1.45, 0.36), wheel(0.82, -1.45, 0.36)];
    return new THREE.Mesh(mergeGeos(parts),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 }));
  };
  const services = [...FUEL_STATIONS.map(st => ({ ...st, fuel: true })),
                    ...REST_AREAS.map(st => ({ ...st, fuel: false }))];
  services.forEach((st, si) => {
    for (let k = 0; k < 2; k++) {
      const along = (k ? 1 : -1) * (26 + seeded() * 42);
      const s = st.km * SCALE + along, f = frameAt(s);
      const baseLat = st.fuel ? -f.west * 21 : f.west * 20;
      const lat = baseLat + (k ? 4.6 : -4.2) * Math.sign(baseLat);
      const kind = (si + k) % 4 === 3 ? 'truck' : (si + k) % 2 ? 'pickup' : 'car';
      const mesh = buildParked(kind, cols[(si * 2 + k) % cols.length]);
      mesh.position.set(f.x + f.nx * lat, f.y - 0.42, f.z + f.nz * lat);
      const dir = (si + k) % 3 === 0 ? -1 : 1;
      mesh.lookAt(f.x + f.tx * dir * 10 + f.nx * lat, mesh.position.y,
                  f.z + f.tz * dir * 10 + f.nz * lat);
      scene.add(mesh);
      parkedCars.push({ mesh, s, idx: parkedCars.length });
    }
  });
  streetState.parked = parkedCars.length;
}
// distant town lights at night (one additive Points cloud, shuffled so the
// quality draw-range thins evenly instead of truncating the route)
const townLights = (() => {
  const pts = [];
  for (const st of STATIONS) {
    const f = frameAt(Math.max(0.3, Math.min(TOTAL_KM - 0.3, st.km)) * SCALE);
    const big = (st.name === 'كلميم' || st.name === 'العيون' || st.name === 'الداخلة') ? 90 : 42;
    for (let k = 0; k < big; k++) {
      const along = (seeded() - 0.5) * 560, off = -f.west * (26 + seeded() * 150);
      pts.push([f.x + f.tx * along + f.nx * off, f.y + 1.5 + seeded() * 10,
                f.z + f.tz * along + f.nz * off]);
    }
  }
  for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(seeded() * (i + 1));
    [pts[i], pts[j]] = [pts[j], pts[i]]; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  const mesh = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffc978,
    size: 3.6, map: window.__dotTex, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false }));
  mesh.frustumCulled = false; mesh.name = 'townLights'; scene.add(mesh);
  streetState.townLights = pts.length; return mesh;
})();
// camels + goats far from the asphalt in desert stretches (merged silhouettes,
// slow wander; eco hides goats and half the camel groups)
const animalGroups = []; // {grp, s, lat, phase, kind, idx}
{ const leg = (x, z, r, h, col) => [new THREE.CylinderGeometry(r, r * 0.8, h, 6),
    M4(x, h / 2, z), col];
  const camelGeo = mergeGeos([
    [new THREE.BoxGeometry(0.78, 0.88, 2.25), M4(0, 1.58, 0), 0xc99a5e],
    [new THREE.BoxGeometry(0.56, 0.52, 0.85), M4(0, 2.18, -0.12), 0xb98a4e],
    [new THREE.BoxGeometry(0.34, 1.15, 0.42), M4(0, 2.05, 1.28, -0.62), 0xc99a5e],
    [new THREE.BoxGeometry(0.34, 0.36, 0.72), M4(0, 2.52, 1.72), 0xd8aa6a],
    [new THREE.BoxGeometry(0.1, 0.8, 0.1), M4(0, 1.35, -1.28, 0.3), 0xa87c44],
    leg(-0.3, 0.85, 0.1, 1.25, 0xb98a4e), leg(0.3, 0.85, 0.1, 1.25, 0xb98a4e),
    leg(-0.3, -0.85, 0.1, 1.25, 0xb98a4e), leg(0.3, -0.85, 0.1, 1.25, 0xb98a4e)]);
  const goatGeo = mergeGeos([
    [new THREE.BoxGeometry(0.46, 0.52, 1.05), M4(0, 0.78, 0), 0xe8e0cc],
    [new THREE.BoxGeometry(0.26, 0.55, 0.3), M4(0, 1.12, 0.62, -0.5), 0xd8cbb2],
    [new THREE.BoxGeometry(0.26, 0.3, 0.44), M4(0, 1.34, 0.86), 0xe8e0cc],
    leg(-0.16, 0.38, 0.05, 0.55, 0xcbb894), leg(0.16, 0.38, 0.05, 0.55, 0xcbb894),
    leg(-0.16, -0.38, 0.05, 0.55, 0xcbb894), leg(0.16, -0.38, 0.05, 0.55, 0xcbb894)]);
  const placeGroup = (kind, geo, count, scale, tries) => {
    for (let n = 0; n < count && tries > 0; tries--) {
      const s = 1200 + seeded() * (TOTAL_M - 2400), f = frameAt(s);
      if (f.zone !== 'desert') continue;
      const side = seeded() < 0.5 ? -1 : 1;
      const lat = side * (kind === 'camel' ? 42 + seeded() * 58 : 27 + seeded() * 42);
      const grp = new THREE.Group();
      const nA = kind === 'camel' ? 3 : 5;
      for (let k = 0; k < nA; k++) {
        const a = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
          vertexColors: true, roughness: 0.95, flatShading: true }));
        a.position.set((seeded() - 0.5) * 13, 0, (seeded() - 0.5) * 13);
        a.rotation.y = seeded() * Math.PI * 2;
        const sc = scale * (0.85 + seeded() * 0.3); a.scale.set(sc, sc, sc);
        grp.add(a);
      }
      grp.position.set(f.x + f.nx * lat, f.y - 1.1, f.z + f.nz * lat);
      scene.add(grp);
      animalGroups.push({ grp, s, lat, phase: seeded() * 20, kind, idx: animalGroups.length });
      n++;
    }
  };
  placeGroup('camel', camelGeo, 7, 1.15, 300);
  placeGroup('goat', goatGeo, 6, 1.1, 300);
  streetState.animals = animalGroups.length;
}
// occasional coastal flock crossing the road (the circling flock already exists)
const CROSS_BIRDS = 7;
const crossBirdGeo = new THREE.BufferGeometry();
crossBirdGeo.setAttribute('position',
  new THREE.Float32BufferAttribute(new Float32Array(CROSS_BIRDS * 6 * 3), 3));
const crossBirds = new THREE.LineSegments(crossBirdGeo,
  new THREE.LineBasicMaterial({ color: 0x2e2430, transparent: true, opacity: 0.8 }));
crossBirds.frustumCulled = false; crossBirds.visible = false; scene.add(crossBirds);
// dark skid marks on asphalt (hard braking / drift / launch) — separate pool
// from the sand tracks so colour stays honest
const SKID_N = 260;
const skidMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 1.15),
  new THREE.MeshBasicMaterial({ color: 0x1c1c1e, transparent: true, opacity: 0.38, depthWrite: false }),
  SKID_N);
skidMesh.frustumCulled = false; skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
skidMesh.renderOrder = 1; skidMesh.name = 'skidMarks'; scene.add(skidMesh);
const skidData = Array.from({ length: SKID_N }, () => ({ life: 0, x: 0, y: -80, z: 0, rot: 0 }));
let skidIdx = 0, skidAcc = 0;
function stampSkids(pf, dt) {
  skidMesh.visible = streetQ() > 0;
  if (!skidMesh.visible || photo.active || dt <= 0) return;
  const hard = state.surface === 'asphalt' && Math.abs(state.speed) > 3 &&
    ((input.brake && drive.brakePedal > 0.72 && Math.abs(state.speed) > 11) ||
     Math.abs(drive.drift) > 0.32 || drive.wheelspin > 0.45);
  if (hard) {
    skidAcc += Math.abs(state.speed) * dt;
    if (skidAcc >= 0.8) { skidAcc = 0;
      const heading = Math.atan2(pf.tx * state.dir, pf.tz * state.dir);
      for (const side of [-0.95, 0.95]) {
        const t = skidData[skidIdx = (skidIdx + 1) % SKID_N];
        t.life = 1; t.rot = heading + drive.drift * 0.35;
        t.x = pf.x + pf.nx * (state.lat + side) - pf.tx * state.dir * 1.9;
        t.z = pf.z + pf.nz * (state.lat + side) - pf.tz * state.dir * 1.9;
        t.y = pf.y + 0.26;
      } }
  }
  let dirty = false;
  for (let i = 0; i < SKID_N; i++) { const t = skidData[i];
    if (t.life <= 0) continue;
    t.life -= dt / 18; dirty = true;
    const sc = Math.max(0.001, Math.min(1, t.life * 1.5));
    trackDummy.position.set(t.x, t.life <= 0 ? -80 : t.y, t.z);
    trackDummy.rotation.set(-Math.PI / 2, 0, -t.rot);
    trackDummy.scale.set(sc, sc, 1); trackDummy.updateMatrix();
    skidMesh.setMatrixAt(i, trackDummy.matrix);
  }
  if (dirty) skidMesh.instanceMatrix.needsUpdate = true;
}
// tyre smoke (launch / drift / hard braking), grey pool distinct from dust
const SMOKE_N = 110;
const smokeGeo = new THREE.BufferGeometry();
const smokePos = new Float32Array(SMOKE_N * 3), smokeVel = new Float32Array(SMOKE_N * 3),
      smokeLife = new Float32Array(SMOKE_N);
smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
const smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ color: 0xd8d8dc,
  size: 2.0, map: window.__dotTex, transparent: true, opacity: 0.32, depthWrite: false }));
smoke.frustumCulled = false; smoke.name = 'tyreSmoke'; scene.add(smoke);
let smokeIdx = 0;
function updateSmoke(pf, dt) {
  smoke.visible = streetQ() > 0;
  if (!smoke.visible || dt <= 0) return;
  const amt = Math.max(drive.wheelspin, Math.abs(drive.drift),
    (input.brake && drive.brakePedal > 0.8 && Math.abs(state.speed) > 14) ? 0.55 : 0);
  if (!photo.active && amt > 0.3 && state.surface === 'asphalt') {
    const n = Math.round((1 + amt * 3) * (0.4 + 0.6 * streetQ()));
    for (let k = 0; k < n; k++) {
      const i = smokeIdx = (smokeIdx + 1) % SMOKE_N, side = k % 2 ? -0.95 : 0.95;
      smokePos[i * 3] = pf.x + pf.nx * (state.lat + side) - pf.tx * state.dir * 2.1;
      smokePos[i * 3 + 1] = pf.y + 0.45;
      smokePos[i * 3 + 2] = pf.z + pf.nz * (state.lat + side) - pf.tz * state.dir * 2.1;
      smokeVel[i * 3] = -pf.tx * state.dir * (1.5 + Math.random() * 2.5) + pf.nx * drive.drift * 2;
      smokeVel[i * 3 + 1] = 0.9 + Math.random() * 1.3;
      smokeVel[i * 3 + 2] = -pf.tz * state.dir * (1.5 + Math.random() * 2.5) + pf.nz * drive.drift * 2;
      smokeLife[i] = 1;
    }
  }
  for (let i = 0; i < SMOKE_N; i++) {
    if (smokeLife[i] <= 0) { smokePos[i * 3 + 1] = -60; continue; }
    smokeLife[i] -= dt * 0.7;
    smokePos[i * 3] += smokeVel[i * 3] * dt;
    smokePos[i * 3 + 1] += smokeVel[i * 3 + 1] * dt;
    smokePos[i * 3 + 2] += smokeVel[i * 3 + 2] * dt;
  }
  smokeGeo.getAttribute('position').needsUpdate = true;
}
function applyStreetQuality(level) {
  const q = QUALITY[level].street || 0;
  reflMesh.visible = q > 0; if (reflMesh.material) reflMesh.material.opacity = 0.35 + 0.65 * q;
  else reflMesh.traverse(o => { if (o.material) o.material.opacity = 0.35 + 0.65 * q; });
  bumpMesh.visible = q > 0;
  skidMesh.visible = q > 0; smoke.visible = q > 0;
  crossBirds.visible = false;
  townLights.geometry.setDrawRange(0,
    Math.floor(streetState.townLights * (q === 0 ? 0.35 : 0.45 + 0.55 * q)));
}
window.__applyStreet = applyStreetQuality;
const _reflC = new THREE.Color();
function updateStreet(dt, pf, now) {
  const q = streetQ();
  const nightF = Math.max(0, Math.min(1, (env.phase - 0.33) / 0.3));
  streetState.nightF = nightF;
  // centre dashes + edge lines catch the headlights at dusk/night
  if (dashMat) dashMat.color.setRGB(1 + nightF * 0.75, 0.82 + nightF * 0.42, 0.24 + nightF * 0.3);
  for (const m of edgeMats) { const b = 0.82 + nightF * 0.85; m.color.setRGB(b, b, b); }
  // reflectors flare inside the beam ahead, dim elsewhere. Only the beam
  // window (~40 of 913 instances) is recoloured per frame; the window that
  // just left the beam is dimmed once. reflData is sorted by s.
  if (reflMesh.visible) {
    const setRefl = (k, inten) => {
      if (reflData[k].kind) _reflC.setRGB(inten * 1.5, inten * 0.22, inten * 0.16);
      else _reflC.setRGB(inten * 1.6, inten * 0.95, inten * 0.3);
      const map = window.__reflMap;
      if (map) { map.mesh[k].setColorAt(map.idx[k], _reflC); map.dirty.add(map.mesh[k]); }
      else reflMesh.setColorAt(k, _reflC);
    };
    const dim = (0.2 + nightF * 0.65) * 0.4 * (0.45 + 0.55 * q);
    let lo = 0, hi = reflData.length;
    const sLo = state.dir > 0 ? state.s - 160 : state.s - 160, sHi = state.s + 160;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (reflData[mid].s < sLo) lo = mid + 1; else hi = mid; }
    const from = lo; hi = reflData.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (reflData[mid].s < sHi) lo = mid + 1; else hi = mid; }
    const to = lo;
    const prev = updateStreet._reflWin || [0, 0];
    for (let k = prev[0]; k < prev[1]; k++) if (k < from || k >= to) setRefl(k, dim);
    for (let k = from; k < to; k++) {
      const ahead = (reflData[k].s - state.s) * state.dir;
      const beam = ahead > 2 && ahead < 125 ? 1 - ahead / 125 : 0;
      setRefl(k, (0.2 + nightF * 0.65) * (0.4 + beam * beam * 3.2) * (0.45 + 0.55 * q));
    }
    updateStreet._reflWin = [from, to];
    if (window.__reflMap) { for (const mm of window.__reflMap.dirty)
      if (mm.instanceColor) mm.instanceColor.needsUpdate = true;
      window.__reflMap.dirty.clear(); }
    else if (reflMesh.instanceColor) reflMesh.instanceColor.needsUpdate = true;
  }
  for (const s of streetSigns)
    s.grp.visible = Math.abs(s.s - state.s) < Math.min(1750, viewDist * 0.45) && !(q === 0 && s.kind === 'km' && s.idx % 2);
  for (const p of parkedCars)
    p.mesh.visible = Math.abs(p.s - state.s) < viewDist * 0.6 && !(q === 0 && p.idx % 2);
  for (const a of animalGroups) {
    const show = Math.abs(a.s - state.s) < viewDist * 0.5 && q > 0 &&
      !(a.kind === 'goat' && q < 0.8) && !(a.kind === 'camel' && q < 0.8 && a.idx % 2);
    a.grp.visible = show;
    if (show && dt > 0 && !reducedMotion.matches) {
      const f = frameAt(a.s + Math.sin(now / 11000 + a.phase) * 16);
      a.grp.position.set(f.x + f.nx * a.lat,
        f.y - 1.1 + Math.abs(Math.sin(now / 900 + a.phase)) * 0.05,
        f.z + f.nz * a.lat);
    }
  }
  townLights.material.opacity = nightF * (0.55 + 0.45 * q);
  // crossing flock: ~14 s every ~53 s on coastal/mixed stretches
  const cyc = (now / 1000) % 53;
  const showFlock = q > 0 && pf.zone !== 'desert' && cyc < 14 && state.playing && !photo.active;
  crossBirds.visible = showFlock;
  if (showFlock) {
    const p = cyc / 14, bp = crossBirdGeo.getAttribute('position');
    const cx = pf.x + pf.tx * state.dir * 190 + pf.nx * pf.west * (250 - p * 500);
    const cz = pf.z + pf.tz * state.dir * 190 + pf.nz * pf.west * (250 - p * 500);
    const cy = pf.y + 40 + Math.sin(p * Math.PI) * 9;
    for (let k = 0; k < CROSS_BIRDS; k++) {
      const back = Math.ceil(k / 2) * 7, side = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 6;
      const bx = cx + pf.tx * state.dir * -back + pf.nx * side;
      const bz = cz + pf.tz * state.dir * -back + pf.nz * side;
      const by = cy + (k % 3) * 1.6, flap = Math.sin(now / 120 + k * 1.9) * 1.05;
      const o = k * 18, px = pf.tx * state.dir, pz = pf.tz * state.dir;
      bp.array[o] = bx - px * 2.7; bp.array[o + 1] = by + flap; bp.array[o + 2] = bz - pz * 2.7;
      bp.array[o + 3] = bx; bp.array[o + 4] = by; bp.array[o + 5] = bz;
      bp.array[o + 6] = bx; bp.array[o + 7] = by; bp.array[o + 8] = bz;
      bp.array[o + 9] = bx + px * 2.7; bp.array[o + 10] = by + flap; bp.array[o + 11] = bz + pz * 2.7;
      bp.array[o + 12] = bx; bp.array[o + 13] = by; bp.array[o + 14] = bz;
      bp.array[o + 15] = bx - pf.nx * pf.west * 2.4; bp.array[o + 16] = by - 0.2;
      bp.array[o + 17] = bz - pf.nz * pf.west * 2.4;
    }
    bp.needsUpdate = true;
  }
}

// ---------- generic desert pickup (single cab, long bed; built from scratch) ----------
// Cinematic redesign: sculpted multi-piece body, detailed grille/lamps/wheels,
// clearcoat paint + generated-environment reflections. Identity kept: single
// cab, long high bed, wide vertical grille, big headlights, hood scoop, black
// arches/mirrors/bumpers. No brand name, badge or plate text anywhere.
function buildPickup(colorHex, detailed) {
  const car = new THREE.Group();
  const paint = detailed
    ? new THREE.MeshPhysicalMaterial({ color: colorHex, metalness: 0.25, roughness: 0.32,
        clearcoat: 0.85, clearcoatRoughness: 0.14, envMapIntensity: 1.15 })
    : new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.32, roughness: 0.36, envMapIntensity: 0.7 });
  const black = new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.82, envMapIntensity: 0.35 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.62, envMapIntensity: 0.45 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x2b7f9e, metalness: 0.85, roughness: 0.05,
    envMapIntensity: 1.6, transparent: true, opacity: 0.58 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd4d9df, metalness: 0.9, roughness: 0.22, envMapIntensity: 1.1 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x3a4046, metalness: 0.75, roughness: 0.42, envMapIntensity: 0.7 });
  const lampLens = new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xffdf9e,
    emissiveIntensity: 0.55, roughness: 0.18, metalness: 0.1 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xd97c26, emissive: 0x9a4d08, emissiveIntensity: 0.5, roughness: 0.3 });
  const redLens = new THREE.MeshStandardMaterial({ color: 0xb02a1e, emissive: 0x6e1208, emissiveIntensity: 0.55, roughness: 0.25 });
  const box = (w, h, d, x, y, z, mat, rx, rz) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || paint);
    b.position.set(x, y, z); if (rx) b.rotation.x = rx; if (rz) b.rotation.z = rz;
    b.castShadow = true; car.add(b); return b;
  };
  const cyl = (r1, r2, h, x, y, z, mat, rx, rz, seg) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 14), mat || paint);
    c.position.set(x, y, z); if (rx) c.rotation.x = rx; if (rz) c.rotation.z = rz;
    c.castShadow = true; car.add(c); return c;
  };
  // forward = +Z. Overall ~5.2 long, 1.9 wide, high stance.
  // --- sculpted lower body: tub, rockers, tapered nose, fender crowns ---
  box(1.86, 0.58, 5.2, 0, 0.8, 0);                                   // main tub / bed sides base
  box(1.9, 0.2, 3.1, 0, 0.52, -0.9, plastic);                        // rocker / lower cladding
  box(1.78, 0.3, 1.15, 0, 1.02, 2.12, paint, -0.1);                 // sloped nose clip
  box(1.84, 0.16, 1.5, 0, 1.24, 1.82, paint, -0.055);               // hood, gently crowned slope
  box(0.86, 0.07, 1.05, 0, 1.335, 1.86, paint, -0.055);             // hood power dome
  box(0.6, 0.12, 0.66, 0, 1.38, 2.02, black, -0.055);               // hood scoop housing
  box(0.46, 0.05, 0.4, 0, 1.43, 2.14, darkMetal, -0.35);            // scoop intake mouth
  for (const sx of [-1, 1]) {
    box(0.34, 0.1, 1.5, sx * 0.82, 1.16, 1.72, paint);              // front fender crowns
    box(0.34, 0.1, 1.6, sx * 0.82, 1.16, -1.78, paint);             // rear fender crowns
    box(0.05, 0.34, 1.06, sx * 0.945, 0.98, 0.62, paint);           // door skin proud of tub
    box(0.03, 0.05, 1.1, sx * 0.96, 1.17, 0.62, plastic);           // door shut-line top
    box(0.03, 0.62, 0.045, sx * 0.96, 0.92, 1.14, plastic);         // door shut-line front
    box(0.03, 0.62, 0.045, sx * 0.96, 0.92, 0.1, plastic);          // door shut-line rear
    box(0.16, 0.07, 1.15, sx * 0.99, 0.44, 0.62, black);            // side step
    box(0.04, 0.12, 3.3, sx * 0.95, 0.98, -0.55, chrome);           // side trim spear
  }
  // --- long open bed ---
  box(1.7, 0.1, 2.5, 0, 1.12, -1.28, black);                        // bed floor
  for (const sx of [-1, 1]) {
    box(0.09, 0.44, 2.55, sx * 0.9, 1.29, -1.26);                   // bed walls
    box(0.15, 0.06, 2.6, sx * 0.9, 1.53, -1.26, plastic);           // bed rail caps
    box(0.04, 0.3, 2.4, sx * 0.845, 1.3, -1.26, plastic);           // inner bed liner
  }
  box(1.86, 0.44, 0.09, 0, 1.29, -2.56);                            // tailgate
  box(1.7, 0.05, 0.04, 0, 1.42, -2.615, plastic);                   // tailgate crease
  box(0.42, 0.07, 0.05, 0, 1.47, -2.62, black);                     // tailgate handle
  box(1.86, 0.44, 0.09, 0, 1.29, 0.02);                             // bed front wall (behind cab)
  // --- single cab: slanted windshield, framed glass, crowned roof ---
  box(1.8, 0.52, 1.5, 0, 1.3, 0.72);                                // cab lower / doors upper
  box(1.62, 0.66, 0.06, 0, 1.88, 1.32, glass, -0.42);               // windshield, raked
  box(1.56, 0.52, 0.05, 0, 1.9, 0.02, glass, 0.1);                  // rear glass
  for (const sx of [-1, 1]) {
    box(0.07, 0.78, 0.09, sx * 0.84, 1.88, 1.24, paint, -0.42);     // A-pillars
    box(0.07, 0.66, 0.09, sx * 0.85, 1.88, 0.08, paint);            // C-pillars
    box(0.05, 0.54, 1.02, sx * 0.86, 1.9, 0.66, glass);             // side glass
    box(0.06, 0.06, 1.1, sx * 0.87, 2.19, 0.66, black);             // window frame top
    box(0.06, 0.06, 1.1, sx * 0.87, 1.61, 0.66, black);             // window frame sill
    box(0.06, 0.6, 0.07, sx * 0.87, 1.9, 0.62, black);              // B-pillar divider
    // mirrors on arms, black housings with real mirror glass
    box(0.22, 0.05, 0.05, sx * 0.98, 1.86, 1.22, black);
    box(0.1, 0.34, 0.22, sx * 1.1, 1.8, 1.22, black);
    box(0.03, 0.28, 0.17, sx * 1.1, 1.8, 1.1, chrome);
    box(0.05, 0.07, 0.34, sx * 0.97, 1.44, 0.98, black);            // door handles
  }
  box(1.78, 0.09, 1.46, 0, 2.23, 0.64);                             // roof
  box(1.5, 0.06, 1.2, 0, 2.29, 0.64, paint);                        // roof crown
  for (const sx of [-1, 1]) box(0.05, 0.05, 1.4, sx * 0.9, 2.2, 0.64, plastic); // drip rails
  if (detailed) for (const sx of [-1, 1])                             // windshield wipers
    box(0.035, 0.5, 0.02, sx * 0.4, 1.72, 1.47, black, -0.42, sx * 0.5);
  // --- face: wide vertical grille, detailed lamps, sculpted bumper ---
  box(1.56, 0.58, 0.1, 0, 0.94, 2.58, black);                       // grille surround
  box(1.42, 0.46, 0.05, 0, 0.94, 2.62, darkMetal);                  // grille mesh backing
  const bars = detailed ? 9 : 7;
  for (let k = 0; k < bars; k++)
    box(0.07, 0.46, 0.045, -0.64 + k * (1.28 / (bars - 1)), 0.94, 2.66, chrome);
  box(1.5, 0.07, 0.05, 0, 1.21, 2.64, chrome);                      // grille top bar
  for (const sx of [-1, 1]) {
    box(0.44, 0.34, 0.1, sx * 0.74, 1.04, 2.6, black);              // headlight housing
    if (detailed) {
      cyl(0.115, 0.13, 0.07, sx * 0.66, 1.06, 2.66, chrome, Math.PI / 2);   // main reflector
      cyl(0.085, 0.085, 0.05, sx * 0.66, 1.06, 2.69, lampLens, Math.PI / 2); // main lens
      cyl(0.07, 0.08, 0.06, sx * 0.88, 1.06, 2.66, chrome, Math.PI / 2);    // secondary reflector
      cyl(0.05, 0.05, 0.04, sx * 0.88, 1.06, 2.69, lampLens, Math.PI / 2);
      box(0.4, 0.045, 0.04, sx * 0.74, 1.24, 2.66, lampLens);      // DRL strip
      box(0.4, 0.06, 0.04, sx * 0.74, 0.86, 2.66, amber);          // indicator strip
    } else {
      box(0.4, 0.28, 0.06, sx * 0.74, 1.04, 2.66, lampLens);
    }
  }
  box(1.94, 0.32, 0.26, 0, 0.44, 2.56, black);                      // front bumper
  box(1.2, 0.16, 0.06, 0, 0.34, 2.7, darkMetal, 0.25);              // skid plate
  for (const sx of [-1, 1]) {
    cyl(0.075, 0.075, 0.06, sx * 0.68, 0.46, 2.7, lampLens, Math.PI / 2); // fog lamps
    box(0.07, 0.12, 0.05, sx * 0.3, 0.3, 2.68, redLens);           // tow points
  }
  box(0.52, 0.26, 0.04, 0, 0.52, 2.71, new THREE.MeshBasicMaterial({ color: 0xfcf6ea })); // front plate (blank)
  // --- rear: segmented tail lights, step bumper, exhaust ---
  box(1.94, 0.3, 0.22, 0, 0.44, -2.62, black);
  box(1.5, 0.05, 0.2, 0, 0.61, -2.62, plastic);                     // bumper step pad
  for (const sx of [-1, 1]) {
    box(0.17, 0.46, 0.08, sx * 0.85, 0.98, -2.62, black);           // tail-light housing
    box(0.13, 0.26, 0.04, sx * 0.85, 1.08, -2.67, redLens);
    box(0.13, 0.09, 0.04, sx * 0.85, 0.88, -2.67, amber);
    box(0.13, 0.07, 0.04, sx * 0.85, 0.78, -2.67, lampLens);
    if (detailed) box(0.36, 0.5, 0.05, sx * 0.92, 0.3, -2.34, black); // mud flaps
  }
  box(0.56, 0.28, 0.04, 0, 0.68, -2.74, new THREE.MeshBasicMaterial({ color: 0xfcf6ea })); // rear plate (blank)
  // --- wheels: tread, sidewall, split-spoke rims, brake discs ---
  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, detailed ? 26 : 18);
  const tyreMat = new THREE.MeshStandardMaterial({ map: treadTex, roughness: 0.95, envMapIntensity: 0.2 });
  const wheels = [];
  for (const [wx, wz] of [[-0.92, 1.72], [0.92, 1.72], [-0.92, -1.78], [0.92, -1.78]]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.57, 0.12, 8, 16, Math.PI), black); // black wheel arch
    arch.position.set(wx, 0.52, wz); arch.rotation.y = Math.PI / 2; arch.castShadow = true; car.add(arch);
    const flare = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.075, 8, 18, Math.PI), plastic);
    flare.position.set(wx + Math.sign(wx) * 0.1, 0.52, wz); flare.rotation.y = Math.PI / 2;
    flare.castShadow = true; car.add(flare);
    const liner = new THREE.Mesh(new THREE.CircleGeometry(0.55, 18),
      new THREE.MeshBasicMaterial({ color: 0x0c0e10, side: THREE.DoubleSide }));
    liner.position.set(wx * 0.96, 0.52, wz); liner.rotation.y = Math.PI / 2; car.add(liner);
    const wheel = new THREE.Group();
    const tyre = new THREE.Mesh(wheelGeo, detailed ? tyreMat : black);
    tyre.rotation.z = Math.PI / 2; tyre.castShadow = true; wheel.add(tyre);
    const out = Math.sign(wx);
    if (detailed) {
      const sidewall = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.055, 8, 24), black);
      sidewall.rotation.y = Math.PI / 2; sidewall.position.x = out * 0.15; wheel.add(sidewall);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 18), darkMetal);
      disc.rotation.z = Math.PI / 2; disc.position.x = out * 0.1; wheel.add(disc);
      const rimLip = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 8, 22), chrome);
      rimLip.rotation.y = Math.PI / 2; rimLip.position.x = out * 0.17; wheel.add(rimLip);
    }
    for (let k = 0; k < 5; k++) { // five split silver spokes
      const a = k / 5 * Math.PI * 2;
      for (const da of (detailed ? [-0.13, 0.13] : [0])) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.4), chrome);
        spoke.position.set(out * 0.16, Math.sin(a + da) * 0.15, Math.cos(a + da) * 0.15);
        spoke.rotation.x = -(a + da); wheel.add(spoke);
      }
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.09, 12), darkMetal);
    hub.rotation.z = Math.PI / 2; hub.position.x = out * 0.17; wheel.add(hub);
    if (detailed) for (let k = 0; k < 6; k++) { // lug nuts
      const a = k / 6 * Math.PI * 2;
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 6), chrome);
      lug.rotation.z = Math.PI / 2;
      lug.position.set(out * 0.2, Math.sin(a) * 0.055, Math.cos(a) * 0.055); wheel.add(lug);
    }
    wheel.position.set(wx, 0.46, wz); car.add(wheel); wheels.push(wheel);
  }
  if (detailed) {
    cyl(0.09, 0.09, 0.03, -0.965, 1.32, -0.35, plastic, 0, Math.PI / 2); // fuel flap
    const exhaust = cyl(0.065, 0.075, 0.46, 0.68, 0.3, -2.72, chrome, Math.PI / 2);
    exhaust.castShadow = false;
    const antenna = cyl(0.01, 0.018, 1.05, 0.8, 2.78, 1.18, black, 0, -0.09, 5);
    antenna.castShadow = false;
    for (let k = 0; k < 7; k++)                              // bed liner ribs
      box(1.62, 0.045, 0.09, 0, 1.19, -2.32 + k * 0.36, black);
    // workshop upgrade visuals (toggled by upgrade levels): roof light bar,
    // cargo guard rails around the bed, auxiliary side tank
    box(1.5, 0.09, 0.12, 0, 2.46, 1.3, black);
    car.userData.lamps = [];
    for (let k = 0; k < 6; k++) {
      const lamp = box(0.19, 0.17, 0.1, -0.625 + k * 0.25, 2.46, 1.4,
        new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe9a8, emissiveIntensity: 0.7, roughness: 0.25 }));
      lamp.visible = false; car.userData.lamps.push(lamp);
    }
    car.userData.guardRails = [];
    for (let lvl = 0; lvl < 3; lvl++) {
      const rail = new THREE.Group(); const y = 1.66 + lvl * 0.34;
      const bar = (w, h, d, x, yy, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), black);
        b.position.set(x, yy, z); b.castShadow = true; rail.add(b); };
      bar(0.07, 0.07, 2.55, -0.94, y, -1.26); bar(0.07, 0.07, 2.55, 0.94, y, -1.26);
      bar(1.94, 0.07, 0.07, 0, y, -2.56); bar(1.94, 0.07, 0.07, 0, y, 0.02);
      if (lvl === 0) for (const px of [-0.94, 0.94]) for (const pz of [-2.56, -1.26, 0.02])
        bar(0.07, 1.15, 0.07, px, 1.99, pz);
      rail.visible = false; car.add(rail); car.userData.guardRails.push(rail);
    }
    const auxTank = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.7, 14), chrome);
    auxTank.rotation.x = Math.PI / 2; auxTank.position.set(-1.04, 0.62, -0.5);
    auxTank.castShadow = true; auxTank.visible = false; car.add(auxTank);
    car.userData.auxTank = auxTank;
    // --- stylized B additions: visible interior, protection, identity ---
    const fabric = new THREE.MeshStandardMaterial({ color: 0x24505e, roughness: 0.95 });
    const fabric2 = new THREE.MeshStandardMaterial({ color: 0x2e6b7a, roughness: 0.95 });
    const dashM = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.7 });
    for (const sx of [-1, 1]) {                                   // seats + headrests
      box(0.56, 0.16, 0.55, sx * 0.44, 1.18, 0.52, fabric);
      box(0.56, 0.72, 0.15, sx * 0.44, 1.58, 0.26, fabric, 0.14);
      box(0.34, 0.2, 0.12, sx * 0.44, 2.02, 0.2, fabric2, 0.14);
      box(0.58, 0.05, 0.57, sx * 0.44, 1.28, 0.52, fabric2);      // seat cushion insert
    }
    box(1.56, 0.34, 0.42, 0, 1.52, 1.22, dashM);                  // dashboard
    box(0.62, 0.3, 0.06, 0.1, 1.6, 1.4, new THREE.MeshStandardMaterial({
      color: 0x12303e, emissive: 0x1d6e8c, emissiveIntensity: 0.55, roughness: 0.3 })); // dash screen
    box(0.34, 0.42, 0.8, 0, 1.2, 0.72, dashM);                    // centre console
    const wheelT = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.035, 8, 20), dashM);
    wheelT.position.set(-0.44, 1.62, 1.02); wheelT.rotation.x = -0.5; car.add(wheelT);
    cyl(0.03, 0.03, 0.34, -0.44, 1.56, 1.14, dashM, 1.1);         // steering column
    box(0.5, 0.06, 0.05, -0.44, 1.62, 1.03, chrome);              // wheel spoke bar
    // bull bar (front protection) — tubes, not a slab
    for (const sx of [-1, 1]) cyl(0.045, 0.045, 0.78, sx * 0.62, 0.72, 2.86, black);
    cyl(0.045, 0.045, 1.34, 0, 1.08, 2.86, black, 0, Math.PI / 2);
    cyl(0.04, 0.04, 1.34, 0, 0.62, 2.88, black, 0, Math.PI / 2);
    cyl(0.04, 0.04, 0.5, 0, 0.85, 2.87, black);
    // snorkel up the right A-pillar (desert identity)
    cyl(0.07, 0.07, 1.15, 0.98, 1.72, 1.3, black, -0.18);
    box(0.2, 0.16, 0.34, 0.98, 2.34, 1.42, black);
    box(0.16, 0.1, 0.05, 0.98, 2.34, 1.6, darkMetal);
    // roof rails
    for (const sx of [-1, 1]) {
      cyl(0.032, 0.032, 1.3, sx * 0.72, 2.4, 0.64, chrome, Math.PI / 2);
      for (const pz of [0.08, 1.2]) box(0.07, 0.12, 0.09, sx * 0.72, 2.33, pz, black);
    }
    // identity decals: wave + dune stripes along the bed, angled segments
    const waveM = new THREE.MeshStandardMaterial({ color: 0x0e7c86, roughness: 0.35, envMapIntensity: 0.6 });
    const duneM = new THREE.MeshStandardMaterial({ color: 0xf09b39, roughness: 0.35, envMapIntensity: 0.6 });
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        box(0.03, 0.13, 0.62, sx * 0.955, 1.02 + (k % 2) * 0.1, -2.2 + k * 0.58, waveM, k % 2 ? 0.32 : -0.32);
        box(0.03, 0.07, 0.62, sx * 0.955, 0.84 + (k % 2) * 0.06, -2.2 + k * 0.58, duneM, k % 2 ? -0.22 : 0.22);
      }
      box(0.03, 0.2, 0.9, sx * 0.97, 0.78, 0.62, plastic);        // two-tone door cladding
    }
    // soft contact shadow under the pickup (grounds it in photo mode)
    const shCv = document.createElement('canvas'); shCv.width = shCv.height = 128;
    const sg = shCv.getContext('2d');
    const sgrad = sg.createRadialGradient(64, 64, 6, 64, 64, 62);
    sgrad.addColorStop(0, 'rgba(20,14,8,0.52)'); sgrad.addColorStop(0.7, 'rgba(20,14,8,0.28)');
    sgrad.addColorStop(1, 'rgba(20,14,8,0)');
    sg.fillStyle = sgrad; sg.fillRect(0, 0, 128, 128);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6.4),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCv), transparent: true, depthWrite: false }));
    contact.rotation.x = -Math.PI / 2; contact.position.y = 0.06; car.add(contact);
    // warm headlight beam for the sunset road
    const beam = new THREE.SpotLight(0xffe2b0, 55, 78, 0.62, 0.7, 1.35);
    beam.position.set(0, 1.05, 2.6);
    beam.target.position.set(0, 0.1, 30);
    // near plane past the grille/bumper (z<=2.71) so the pickup never
    // shadows its own beam; far covers the lit road ahead.
    beam.shadow.camera.near = 2.5;
    beam.shadow.camera.far = 90;
    beam.shadow.bias = -0.0002;
    beam.shadow.normalBias = 0.03;
    car.add(beam, beam.target);
    window.__playerBeam = beam;
    applyBeamShadow(qualityLevel);
  }
  Object.assign(car.userData, { paint, wheels, beam: car.children.find(c => c.isSpotLight) || null });
  return car;
}
const CAR_COLORS = [['#f4f1ea', 'أبيض'], ['#17181a', 'أسود'], ['#1b5e4b', 'أخضر'], ['#c96f2e', 'برتقالي'],
                    ['#e8e0cc', 'رملي'], ['#7a3b2e', 'عنابي'], ['#39536b', 'أزرق']];
let carColor = localStorage.getItem('sandSeaColor') || CAR_COLORS[0][0];
const player = buildPickup(carColor, true); scene.add(player);
function setCarColor(c) {
  carColor = c; localStorage.setItem('sandSeaColor', c);
  player.userData.paint.color.set(c);
  document.querySelectorAll('#swatches button').forEach(b => b.classList.toggle('sel', b.dataset.c === c));
}

// ---------- cargo: flour sacks + sugar cartons (generic labels, no brands) ----------
function labelTex(bg, band, word, wordColor, stamp) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 192;
  const g = cv.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 192);
  for (let i = 0; i < 700; i++) { g.fillStyle = 'rgba(120,100,70,0.16)';
    g.fillRect(Math.random() * 256, Math.random() * 192, 2, 2); }
  g.fillStyle = band; g.fillRect(0, 18, 256, 20); g.fillRect(0, 154, 256, 20);
  if (stamp) { g.strokeStyle = stamp; g.lineWidth = 7;
    g.beginPath(); g.arc(196, 56, 30, 0, 7); g.stroke();
    g.fillStyle = stamp; g.font = '800 30px system-ui, Tahoma'; g.textAlign = 'center';
    g.fillText('سكر', 196, 67); }
  g.fillStyle = wordColor; g.font = '800 74px system-ui, Tahoma, Arial'; g.textAlign = 'center';
  g.fillText(word, 128, 122);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const flourMat = new THREE.MeshStandardMaterial({
  map: labelTex('#f6f2e7', '#2e7d46', 'دقيق', '#2e7d46'), roughness: 0.92 });
const flourTopMat = new THREE.MeshStandardMaterial({ color: 0xf1ebdb, roughness: 0.95 });
const sugarMat = new THREE.MeshStandardMaterial({
  map: labelTex('#b98a5a', '#a5713f', 'سكر', '#5d3d1e', '#b03a2a'), roughness: 0.9 });
const sugarTopMat = new THREE.MeshStandardMaterial({ color: 0xc49a68, roughness: 0.92 });
const ropeMat = new THREE.MeshLambertMaterial({ color: 0x4a3a26 });
function flourSack(x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 9), flourMat);
  m.scale.set(0.82, 0.4, 0.6); m.position.set(x, y, z); m.rotation.y = ry || 0;
  m.castShadow = true; return m;
}
function sugarCarton(x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.44, 0.58),
    [sugarMat, sugarMat, sugarTopMat, sugarTopMat, sugarMat, sugarMat]);
  m.position.set(x, y, z); m.rotation.y = ry || 0; m.castShadow = true; return m;
}
function buildLoad(kind) { // full-bed load of one kind, roped down
  const grp = new THREE.Group();
  const item = kind === 'flour' ? flourSack : sugarCarton;
  const h = kind === 'flour' ? 0.4 : 0.46;
  for (let layer = 0; layer < 2; layer++)
    for (const x of [-0.44, 0.44])
      for (let r = 0; r < 4; r++)
        grp.add(item(x, 1.32 + layer * h, -2.24 + r * 0.6, (r % 2 ? 0.05 : -0.04)));
  for (const x of [-0.44, 0.44])  // top row, slightly turned, like a hand-stacked load
    grp.add(item(x, 1.32 + 2 * h, -1.55, x < 0 ? 0.1 : -0.08));
  for (const z of [-2.2, -1.25, -0.35]) {           // ropes across the load
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.95, 5), ropeMat);
    rope.rotation.z = Math.PI / 2; rope.position.set(0, 1.32 + 2.55 * h, z); grp.add(rope);
    for (const x of [-0.95, 0.95]) {
      const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.6, 5), ropeMat);
      drop.position.set(x, 1.32 + 2.55 * h - 0.3, z); grp.add(drop);
    }
  }
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.5, 5), ropeMat);
  spine.rotation.x = Math.PI / 2; spine.position.set(0, 1.32 + 2.62 * h, -1.28); grp.add(spine);
  return grp;
}
const cargoGroups = { flour: buildLoad('flour'), sugar: buildLoad('sugar') };
// mixed = flour on the left half, sugar on the right half (halves of each load)
const mixedLoad = new THREE.Group();
{
  const f = buildLoad('flour'), sg = buildLoad('sugar');
  f.children.slice().forEach(c => { if (c.position.x > 0.2) f.remove(c); });
  sg.children.slice().forEach(c => { if (c.position.x < -0.2) sg.remove(c); });
  mixedLoad.add(f, sg);
}
cargoGroups.mixed = mixedLoad;
Object.values(cargoGroups).forEach(g => { g.visible = false; player.add(g); });
const CARGO = { mixed: { label: 'دقيق وسكر', accel: 0.92, fuel: 1.08 },
                flour: { label: 'دقيق فقط', accel: 0.96, fuel: 1.04 },
                sugar: { label: 'سكر فقط', accel: 0.96, fuel: 1.04 },
                empty: { label: 'فارغ', accel: 1, fuel: 1 } };
let cargoKind = localStorage.getItem('sandSeaCargo') || 'mixed';
if (!CARGO[cargoKind]) cargoKind = 'mixed';
function setCargo(kind, save = true) {
  cargoKind = kind; if (save) localStorage.setItem('sandSeaCargo', kind);
  Object.entries(cargoGroups).forEach(([k, g]) => g.visible = k === kind);
  document.querySelectorAll('#cargoBtns button').forEach(b =>
    b.classList.toggle('sel', b.dataset.cargo === kind));
}
document.querySelectorAll('#cargoBtns button').forEach(b => {
  b.onclick = () => { setCargo(b.dataset.cargo);
    showMsg('الحمولة: ' + CARGO[b.dataset.cargo].label +
      (b.dataset.cargo === 'empty' ? ' — أخف وأسرع' : ' — تسارع أهدأ واستهلاك أعلى قليلاً')); };
});
setCargo(cargoKind);

// ---------- traffic: smarter two-way vehicles + trucks (no brands) ----------
// Right-hand traffic: a vehicle travelling with td=+1 (toward Dakhla) keeps
// lat=+3.1 (its right lane); td=-1 keeps lat=-3.1. Overtaking uses the
// opposite lane only after signalling and only when it is clear far ahead.
const TRAFFIC_SPECS = {
  car:       { len: 4.4, wid: 1.85, cruise: [24, 32], accel: 5.0 },
  pickup:    { len: 5.2, wid: 1.9,  cruise: [20, 27], accel: 4.0 },
  bus:       { len: 9.0, wid: 2.45, cruise: [19, 24], accel: 2.6 },
  truckBox:  { len: 8.6, wid: 2.5,  cruise: [17, 22], accel: 2.2 },
  truckLong: { len: 11.0, wid: 2.5, cruise: [15, 20], accel: 1.8 }
};
const trafficSideTex = labelTex('#e8e0cc', '#1b3420', 'دقيق · سكر', '#1b3420');
function buildTrafficVehicle(kind, colorHex, loadKind) {
  const spec = TRAFFIC_SPECS[kind], L = spec.len, W = spec.wid;
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.3, roughness: 0.42 });
  const black = new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.88 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x8fb8c4, metalness: 0.85, roughness: 0.14 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd4d9df, metalness: 0.8, roughness: 0.3 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf3ead2, roughness: 0.7 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xf3e5bd });
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x8f1f16 });
  const indL = new THREE.MeshBasicMaterial({ color: 0x7a4d12 });
  const indR = new THREE.MeshBasicMaterial({ color: 0x7a4d12 });
  const box = (w, h, d, x, y, z, mat) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || paint);
    b.position.set(x, y, z); b.castShadow = !isMobile; g.add(b); return b;
  };
  const wheels = [], wheelR = kind === 'car' ? 0.36 : kind === 'pickup' ? 0.46 : 0.52;
  const addWheel = (x, z) => {
    const wg = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.34, 14), black);
    tyre.rotation.z = Math.PI / 2; wg.add(tyre);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.52, wheelR * 0.52, 0.37, 12), chrome);
    hub.rotation.z = Math.PI / 2; wg.add(hub);
    wg.position.set(x, wheelR, z); g.add(wg); wheels.push(wg);
  };
  const addLoad = (z0, rows, scale) => { // flour sacks / sugar cartons, generic labels
    if (!loadKind || loadKind === 'empty') return;
    const grp = new THREE.Group();
    for (let layer = 0; layer < 2; layer++)
      for (const x of [-0.5, 0.5])
        for (let r = 0; r < rows; r++) {
          const k = loadKind === 'mixed' ? (x < 0 ? 'flour' : 'sugar') : loadKind;
          grp.add(k === 'flour' ? flourSack(x, layer * 0.42, r * 0.62, 0.03)
                                : sugarCarton(x, layer * 0.46, r * 0.62, -0.02));
        }
    grp.scale.setScalar(scale); grp.position.set(0, 0, z0); g.add(grp);
  };
  if (kind === 'car') {
    box(W, 0.58, L, 0, 0.62, 0);
    box(W * 0.88, 0.52, L * 0.48, 0, 1.14, -0.25, glass);
    box(W * 0.92, 0.09, L * 0.52, 0, 1.44, -0.25);
    box(W * 0.94, 0.3, 0.18, 0, 0.42, L / 2, black);
    box(W * 0.94, 0.3, 0.18, 0, 0.42, -L / 2, black);
    for (const x of [-0.82, 0.82]) for (const z of [1.45, -1.45]) addWheel(x, z);
  } else if (kind === 'pickup') {
    box(W, 0.62, L, 0, 0.78, 0);
    box(1.7, 0.1, 2.5, 0, 1.12, -1.28, black);
    box(0.09, 0.42, 2.55, -0.9, 1.28, -1.26); box(0.09, 0.42, 2.55, 0.9, 1.28, -1.26);
    box(W, 0.42, 0.09, 0, 1.28, -2.56);
    box(1.8, 0.5, 1.5, 0, 1.32, 0.72);
    box(1.66, 0.62, 1.34, 0, 1.86, 0.66, glass);
    box(1.78, 0.1, 1.5, 0, 2.2, 0.66);
    box(1.82, 0.34, 1.25, 0, 1.12, 1.95);
    box(1.5, 0.52, 0.1, 0, 0.92, 2.6, black);
    box(1.94, 0.34, 0.24, 0, 0.42, 2.58, black);
    box(0.1, 0.3, 0.2, -1.02, 1.78, 1.28, black); box(0.1, 0.3, 0.2, 1.02, 1.78, 1.28, black);
    for (const x of [-0.92, 0.92]) for (const z of [1.72, -1.78]) addWheel(x, z);
    const load = new THREE.Group(); load.position.y = 1.32; g.add(load);
    const keep = g; // addLoad targets g; temporarily offset via wrapper below
    addLoad(-2.24, 4, 1);
    g.children.slice().forEach(c => { if (c.type === 'Group' && c !== load && !wheels.includes(c)) c.position.y += 1.32; });
    g.remove(load);
  } else if (kind === 'bus') {
    box(W, 2.25, L, 0, 1.62, 0);
    box(W + 0.04, 0.85, L * 0.92, 0, 2.18, 0, glass);       // window band
    box(W + 0.04, 0.34, L * 0.96, 0, 0.72, 0, cream);       // lower stripe
    box(W * 0.9, 0.5, 0.1, 0, 1.05, L / 2 + 0.02, black);   // grille
    for (const x of [-1.05, 1.05]) for (const z of [3.1, -3.1]) addWheel(x, z);
  } else if (kind === 'truckBox') {
    box(2.3, 1.55, 1.9, 0, 1.35, 3.3);                      // cab
    box(2.14, 0.85, 0.12, 0, 1.85, 4.24, glass);            // windscreen
    box(2.4, 0.42, 0.24, 0, 0.48, 4.3, black);              // bumper
    box(0.12, 0.5, 0.3, -1.28, 1.95, 3.9, black); box(0.12, 0.5, 0.3, 1.28, 1.95, 3.9, black);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.7, 5.9),
      [new THREE.MeshStandardMaterial({ map: trafficSideTex, roughness: 0.75 }),
       new THREE.MeshStandardMaterial({ map: trafficSideTex, roughness: 0.75 }),
       cream, black, cream, cream]);
    cargo.position.set(0, 2.0, -1.25); cargo.castShadow = !isMobile; g.add(cargo);
    box(2.3, 0.3, 6.2, 0, 0.58, -1.1, black);               // chassis
    for (const x of [-1.05, 1.05]) for (const z of [3.1, -2.3, -3.6]) addWheel(x, z);
  } else { // truckLong: cab + flatbed stacked with sacks/cartons
    box(2.3, 1.55, 1.9, 0, 1.35, 4.5);
    box(2.14, 0.85, 0.12, 0, 1.85, 5.44, glass);
    box(2.4, 0.42, 0.24, 0, 0.48, 5.5, black);
    box(0.12, 0.5, 0.3, -1.28, 1.95, 5.1, black); box(0.12, 0.5, 0.3, 1.28, 1.95, 5.1, black);
    box(2.45, 0.24, 7.8, 0, 1.02, -1.4, black);             // flatbed
    box(0.08, 0.85, 7.8, -1.22, 1.55, -1.4, chrome);        // side rails
    box(0.08, 0.85, 7.8, 1.22, 1.55, -1.4, chrome);
    for (const x of [-1.05, 1.05]) for (const z of [4.3, -2.8, -4.2]) addWheel(x, z);
    addLoad(-4.6, 8, 1.35);
    g.children.slice().forEach(c => { if (c.type === 'Group' && !wheels.includes(c)) c.position.y += 1.42; });
  }
  // lights: headlights, brake/tail lights, indicators (unique mats per vehicle)
  const lightY = kind === 'car' ? 0.72 : kind === 'pickup' ? 1.02 : 0.95;
  for (const sx of [-1, 1]) {
    box(0.4, 0.26, 0.08, sx * (W / 2 - 0.32), lightY, L / 2 + 0.04, headMat);
    box(0.34, 0.3, 0.08, sx * (W / 2 - 0.3), lightY, -L / 2 - 0.04, brakeMat);
    box(0.2, 0.2, 0.08, sx * (W / 2 - 0.12), lightY + 0.34, L / 2 + 0.04, sx < 0 ? indL : indR);
    box(0.2, 0.2, 0.08, sx * (W / 2 - 0.12), lightY + 0.34, -L / 2 - 0.04, sx < 0 ? indL : indR);
  }
  // cheap headlight glow pool for night (no extra real lights)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 13), glowMat);
  glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.16, L / 2 + 6.5); g.add(glow);
  g.userData = { wheels, wheelR, headMat, brakeMat, indL, indR, glowMat };
  return g;
}
const TRAFFIC_MAX = isMobile ? 20 : 28; // طونر' بوند: denser traffic, quality-thinned below
const traffic = [];
{
  const kinds = ['car', 'pickup', 'truckBox', 'car', 'truckLong', 'pickup', 'bus', 'car',
                 'truckBox', 'pickup', 'car', 'truckLong', 'bus', 'pickup', 'car', 'truckBox',
                 'pickup', 'car', 'truckLong', 'bus'];
  const cols = ['#c96f2e', '#e8e0cc', '#7a3b2e', '#39536b', '#f4f1ea', '#2e6b4f', '#8a8f96', '#b03a2a'];
  const loads = ['flour', 'sugar', 'mixed', 'empty'];
  for (let k = 0; k < TRAFFIC_MAX; k++) {
    const kind = kinds[k % kinds.length], spec = TRAFFIC_SPECS[kind];
    const mesh = buildTrafficVehicle(kind, cols[k % cols.length], loads[k % loads.length]);
    mesh.visible = false; scene.add(mesh);
    traffic.push({ mesh, kind, td: 1, s: 0, lat: 3.1, latVel: 0,
      cruise: spec.cruise[0] + Math.random() * (spec.cruise[1] - spec.cruise[0]),
      speed: 0, phase: 'cruise', signalT: 0, cooldown: Math.random() * 8,
      braking: false, active: false, overtaking: null,
      length: spec.len, width: spec.wid, accel: spec.accel });
  }
}
const laneLat = t => 3.1 * t.td;
const overLat = t => -3.1 * t.td;
let trafficTarget = TRAFFIC_MAX, trafficClock = 0, trafficDensityT = 0;
function trafficSpotFree(s, td, self) {
  return !traffic.some(o => o !== self && o.active && o.td === td && Math.abs(o.s - s) < 42);
}
function respawnTraffic(t) {
  // Spawn far from the player (beyond clear view where possible), never on top
  // of another vehicle; mostly ahead in the player's direction of travel.
  t.td = Math.random() < 0.52 ? state.dir : -state.dir;
  const far = Math.max(1650, (scene.fog ? scene.fog.far * 0.82 : 1800));
  for (let attempt = 0; attempt < 8; attempt++) {
    const side = attempt < 6 ? state.dir : -state.dir;
    let s = state.s + side * (far + Math.random() * 800);
    if (s < segFromM() + 260 || s > segToM() - 260) s = state.s - side * (far + Math.random() * 800);
    if (s < segFromM() + 260 || s > segToM() - 260) continue;
    if (!trafficSpotFree(s, t.td, t)) continue;
    t.s = s; break;
  }
  if (t.s < segFromM() + 200 || t.s > segToM() - 200)
    t.s = Math.max(segFromM() + 400, Math.min(segToM() - 400, state.s + state.dir * 2000));
  t.lat = laneLat(t); t.latVel = 0; t.phase = 'cruise'; t.overtaking = null;
  t.speed = t.cruise * 0.92; t.active = true; t.cooldown = 3 + Math.random() * 8;
}
function resetTraffic() {
  traffic.forEach((t, k) => {
    t.td = k % 3 === 2 ? -state.dir : state.dir;
    let s = state.s + state.dir * (320 + k * 185 + Math.random() * 110);
    if (s > segToM() - 300 || s < segFromM() + 300)
      s = segFromM() + 500 + (k * 977) % Math.max(1200, (segToM() - segFromM()) * 0.55);
    t.s = s; t.lat = laneLat(t); t.latVel = 0; t.phase = 'cruise'; t.overtaking = null;
    t.speed = t.cruise * 0.92; t.active = true; t.cooldown = 4 + Math.random() * 10;
  });
}
function overtakeClear(t) {
  const ol = overLat(t);
  for (const o of traffic) {
    if (o === t || !o.active || Math.abs(o.lat - ol) > 2.2) continue;
    const d = (o.s - t.s) * t.td;
    if (o.td !== t.td) { if (d > -40 && d < 440) return false; }        // oncoming in that lane
    else if (d > -80 && d < 100) return false;                            // already overtaking there
  }
  if (Math.abs(state.lat - ol) < 2.2) {                                   // the player
    const d = (state.s - t.s) * t.td;
    if (state.dir !== t.td) { if (d > -40 && d < 440) return false; }
    else if (d > -90 && d < 110) return false;
  }
  return true;
}
function stepTraffic(dt) {
  if (dt <= 0) return;
  trafficClock += dt;
  const night = env.phase > 0.6, glowAmt = Math.max(0, Math.min(0.32, (env.phase - 0.45) * 1.5));
  const weatherF = (1 - env.storm * 0.28) * (night ? 0.9 : 1);
  // density: fuller near towns, thinner in open country, fewer on weak phones
  trafficDensityT -= dt;
  if (trafficDensityT <= 0) {
    trafficDensityT = 1;
    const km = state.s / SCALE;
    const near = nearestService(FUEL_STATIONS, km);
    const cityD = near ? Math.abs(near.km - km) : 99;
    const cityF = cityD < 10 ? 1 : cityD < 25 ? 0.92 : 0.8;
    trafficTarget = Math.max(qualityDropped ? 8 : 12, Math.round(TRAFFIC_MAX * cityF * (qualityDropped ? 0.6 : 1)));
    let active = traffic.filter(t => t.active).length;
    if (active < trafficTarget) {
      for (let n = 0; n < 3 && active < trafficTarget; n++) {
        const idle = traffic.find(t => !t.active);
        if (!idle) break; respawnTraffic(idle); active++;
      }
    } else if (active > trafficTarget) {
      const far = traffic.filter(t => t.active && Math.abs(t.s - state.s) > 1500)
        .sort((a, b) => Math.abs(b.s - state.s) - Math.abs(a.s - state.s))[0];
      if (far) { far.active = false; far.mesh.visible = false; }
    }
  }
  for (const t of traffic) {
    if (!t.active) continue;
    t.cooldown -= dt;
    // leader in my lane (another vehicle, or the player when I follow them)
    let leader = null, leaderSpeed = 0, gap = Infinity;
    for (const o of traffic) {
      if (o === t || !o.active || o.td !== t.td || Math.abs(o.lat - t.lat) > 2.0) continue;
      const d = (o.s - t.s) * t.td - (o.length + t.length) / 2;
      if (d > -6 && d < gap) { gap = d; leader = o; leaderSpeed = o.speed; }
    }
    if (state.dir === t.td && Math.abs(state.lat - t.lat) < 2.0) {
      const d = (state.s - t.s) * t.td - (5.2 + t.length) / 2;
      if (d > -6 && d < gap) { gap = d; leader = 'player'; leaderSpeed = state.speed; }
    }
    let desired = Math.max(0, t.cruise * weatherF); // traffic never reverses
    const safeGap = 14 + t.speed * 1.15;
    if (leader && gap < safeGap + 30) {
      desired = Math.max(0, Math.min(desired, gap < safeGap
        ? Math.max(0, leaderSpeed) * Math.max(0.5, gap / safeGap)
        : Math.max(0, leaderSpeed) + (gap - safeGap) * 0.14));
    }
    // overtaking state machine: signal -> change -> pass -> signal -> return
    t.latVel = 0;
    const moveLat = target => {
      const d = target - t.lat, step = Math.sign(d) * Math.min(Math.abs(d), 2.7 * dt);
      t.lat += step; t.latVel = dt > 0 ? step / dt : 0;
      return Math.abs(target - t.lat) < 0.06;
    };
    // avoidance: same-direction traffic edges toward its shoulder when the
    // player closes fast from behind or runs alongside (give room to pass)
    if (state.dir === t.td && t.phase === 'cruise') {
      const dP = (t.s - state.s) * t.td;               // + traffic ahead of player
      const closingP = state.speed - t.speed;
      if (dP > -6 && dP < 95 && Math.abs(state.lat - t.lat) < 2.6 && closingP > 4) {
        const shoulder = laneLat(t) + t.td * 1.9;
        const step = Math.max(-1.5 * dt, Math.min(1.5 * dt, shoulder - t.lat));
        t.lat += step; t.latVel = dt > 0 ? step / dt : 0;
        desired = Math.min(desired, Math.max(0, t.speed - 1.2)); // ease off, let them by
      }
    }
    // traffic vs traffic: edge slightly when tailgating a slower leader
    if (leader && leader !== 'player' && gap < safeGap * 0.8 && t.phase === 'cruise') {
      const shoulder = laneLat(t) + t.td * 1.1;
      const step = Math.max(-0.9 * dt, Math.min(0.9 * dt, shoulder - t.lat));
      t.lat += step; t.latVel = dt > 0 ? step / dt : 0;
    }
    // wrong-lane player ahead of oncoming traffic: brake and edge out
    if (state.dir !== t.td && Math.abs(state.lat - t.lat) < 2.4) {
      const dAhead = (state.s - t.s) * t.td;
      if (dAhead > 0 && dAhead < 220) {
        desired = Math.min(desired, Math.max(0, (dAhead - 28) * 0.16));
        const shoulder = laneLat(t) + t.td * 2.3;
        const step = Math.max(-1.7 * dt, Math.min(1.7 * dt, shoulder - t.lat));
        t.lat += step; t.latVel = dt > 0 ? step / dt : 0;
      }
    }
    if (t.phase === 'cruise') {
      if (leader && leaderSpeed < t.cruise * 0.86 && gap < 58 && t.cooldown <= 0 &&
          env.storm < 0.55 && overtakeClear(t)) {
        t.phase = 'signal'; t.signalT = 0.85; t.overtaking = leader;
      }
    } else if (t.phase === 'signal') {
      desired = Math.min(Math.max(desired, leaderSpeed + 1.5), t.cruise * 1.05);
      t.signalT -= dt;
      if (!overtakeClear(t)) { t.phase = 'cruise'; t.overtaking = null; t.cooldown = 5; }
      else if (t.signalT <= 0) t.phase = 'change';
    } else if (t.phase === 'change') {
      desired = t.cruise * 1.1 * weatherF;
      if (moveLat(overLat(t))) t.phase = 'pass';
    } else if (t.phase === 'pass') {
      desired = t.cruise * 1.12 * weatherF;
      const target = t.overtaking;
      const targetS = target === 'player' ? state.s : target ? target.s : null;
      const targetLen = target === 'player' ? 5.2 : target ? target.length : 0;
      if (targetS === null || (t.s - targetS) * t.td > (t.length + targetLen) / 2 + 17) {
        t.phase = 'returnSignal'; t.signalT = 0.7;
      }
    } else if (t.phase === 'returnSignal') {
      t.signalT -= dt;
      if (t.signalT <= 0) t.phase = 'return';
    } else if (t.phase === 'return') {
      if (moveLat(laneLat(t))) {
        t.phase = 'cruise'; t.overtaking = null; t.cooldown = 6 + Math.random() * 9;
      }
    }
    // accelerate / brake toward desired speed
    t.braking = desired < t.speed - 1.6;
    if (t.speed < desired) t.speed = Math.min(desired, t.speed + t.accel * dt);
    else t.speed = Math.max(desired, t.speed - 9 * dt);
    t.speed = Math.max(0, t.speed);
    t.s += t.td * t.speed * dt;
    // recycle far away / out of segment (respawn far, never in view)
    const rel = (t.s - state.s) * state.dir;
    if (t.s < segFromM() + 160 || t.s > segToM() - 160 || rel < -1900 || rel > 3400) {
      respawnTraffic(t);
    }
    // visuals
    const ud = t.mesh.userData;
    t.mesh.visible = Math.abs(t.s - state.s) < viewDist + 400;
    // LOD: far traffic keeps body/cabin/wheels, drops small detail meshes
    const farLod = Math.abs(t.s - state.s) > 450;
    if (ud.farLod !== farLod) { ud.farLod = farLod;
      if (!ud.detail) { ud.detail = [];
        t.mesh.traverse(o => { if (o.isMesh && o.geometry && !ud.wheels.includes(o)) {
          o.geometry.computeBoundingSphere();
          if (o.geometry.boundingSphere && o.geometry.boundingSphere.radius < 0.9) ud.detail.push(o); } }); }
      for (const o of ud.detail) o.visible = !farLod; }
    if (t.mesh.visible) {
      placeOnRoad(t.mesh, t.s, t.lat, t.td);
      if (t.latVel) t.mesh.rotateY(-t.latVel * t.td * 0.028);
      ud.wheels.forEach(w => w.rotation.x += t.speed * dt / ud.wheelR);
      ud.brakeMat.color.setHex(t.braking ? 0xff2a1a : 0x8f1f16);
      ud.headMat.color.setHex(night ? 0xfff6d8 : 0xf3e5bd);
      ud.glowMat.opacity = glowAmt;
      const blink = Math.floor(trafficClock / 0.38) % 2 === 0;
      const sigL = (t.phase === 'signal' || t.phase === 'change') && blink;
      const sigR = (t.phase === 'returnSignal' || t.phase === 'return') && blink;
      ud.indL.color.setHex(sigL ? 0xffb02e : 0x7a4d12);
      ud.indR.color.setHex(sigR ? 0xffb02e : 0x7a4d12);
    }
  }
}
function arrangeTrafficDemo() { // QA/screenshot: long truck beside, oncoming car ahead
  traffic.forEach(t => { t.active = false; t.mesh.visible = false; });
  const truck = traffic.find(t => t.kind === 'truckLong') || traffic[0];
  truck.td = state.dir; truck.s = state.s + state.dir * 17; truck.lat = laneLat(truck);
  truck.speed = truck.cruise; truck.active = true; truck.phase = 'cruise';
  const car = traffic.find(t => t.kind === 'car' && t !== truck);
  if (car) { car.td = -state.dir; car.s = state.s + state.dir * 150; car.lat = laneLat(car);
    car.speed = car.cruise; car.active = true; car.phase = 'cruise'; }
  const pick = traffic.find(t => t.kind === 'pickup');
  if (pick) { pick.td = state.dir; pick.s = state.s + state.dir * 85; pick.lat = laneLat(pick);
    pick.speed = pick.cruise; pick.active = true; pick.phase = 'cruise'; }
}

const coins = [];
{
  const geo = new THREE.TorusGeometry(1.15, 0.3, 10, 22);
  const mat = new THREE.MeshBasicMaterial({ color: 0xf09b39 });
  for (let km = 12; km < TOTAL_KM - 4; km += 14) {
    const mesh = new THREE.Mesh(geo, mat); scene.add(mesh);
    coins.push({ mesh, s: km * SCALE, lat: [-3.1, 0, 3.1][coins.length % 3], taken: false });
  }
}

// ---------- audio (generated, starts after user gesture) ----------
let AC = null, engOsc = null, engGain = null, engFilter = null, windGain = null, windFilter = null, surfGain = null, surfFilter = null, tireGain = null, tireFilter = null, seaGain = null, lastCrash = 0;
let muted = localStorage.getItem('sandSeaMute') === '1';
const soundBtn = document.getElementById('soundBtn');
const soundLabel = () => soundBtn.textContent = muted ? 'الصوت: صامت' : 'الصوت: يعمل';
soundLabel();
function initAudio() {
  if (AC) { AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engOsc = AC.createOscillator(); engOsc.type = 'sawtooth';
    engFilter = AC.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 420;
    engGain = AC.createGain(); engGain.gain.value = 0;
    engOsc.connect(engFilter).connect(engGain).connect(AC.destination); engOsc.start();
    const noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const nd = noiseBuf.getChannelData(0); let lp = 0;
    for (let i = 0; i < nd.length; i++) { lp = lp * 0.72 + (Math.random() * 2 - 1) * 0.28; nd[i] = lp * 2.4; }
    const wind = AC.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    windFilter = AC.createBiquadFilter(); windFilter.type = 'bandpass';
    windFilter.frequency.value = 520; windFilter.Q.value = 0.55;
    windGain = AC.createGain(); windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(AC.destination); wind.start();
    const surf = AC.createBufferSource(); surf.buffer = noiseBuf; surf.loop = true; surf.playbackRate.value = 0.7;
    surfFilter = AC.createBiquadFilter(); surfFilter.type = 'lowpass'; surfFilter.frequency.value = 300;
    surfGain = AC.createGain(); surfGain.gain.value = 0;
    surf.connect(surfFilter).connect(surfGain).connect(AC.destination); surf.start();
    // tyre screech (drift / hard braking) + sea wash on coastal stretches:
    // same procedural noise buffer, different filters; gains driven per frame
    const tire = AC.createBufferSource(); tire.buffer = noiseBuf; tire.loop = true; tire.playbackRate.value = 1.5;
    tireFilter = AC.createBiquadFilter(); tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 950; tireFilter.Q.value = 2.2;
    tireGain = AC.createGain(); tireGain.gain.value = 0;
    tire.connect(tireFilter).connect(tireGain).connect(AC.destination); tire.start();
    const sea = AC.createBufferSource(); sea.buffer = noiseBuf; sea.loop = true; sea.playbackRate.value = 0.42;
    const seaFilter = AC.createBiquadFilter(); seaFilter.type = 'lowpass'; seaFilter.frequency.value = 430;
    seaGain = AC.createGain(); seaGain.gain.value = 0;
    sea.connect(seaFilter).connect(seaGain).connect(AC.destination); sea.start();
  } catch (e) { /* audio optional */ }
}
function beep(f, d, type, g) {
  if (!AC || muted) return;
  const o = AC.createOscillator(), gn = AC.createGain();
  o.type = type || 'sine'; o.frequency.value = f;
  gn.gain.setValueAtTime(g || 0.12, AC.currentTime);
  gn.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + d);
  o.connect(gn).connect(AC.destination); o.start(); o.stop(AC.currentTime + d);
}
function crashSound() {
  const now = performance.now(); if (now - lastCrash < 700) return; lastCrash = now;
  beep(72, 0.28, 'triangle', 0.25); beep(48, 0.35, 'sine', 0.22);
}
function hornSound() { // rare oncoming horn, two-tone, behind the mute switch
  if (!AC || muted) return;
  drive.hornCount++;
  for (const f of [392, 494]) {
    const o = AC.createOscillator(), gn = AC.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    gn.gain.setValueAtTime(0.0001, AC.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.035, AC.currentTime + 0.05);
    gn.gain.setValueAtTime(0.035, AC.currentTime + 0.3);
    gn.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.48);
    o.connect(gn).connect(AC.destination); o.start(); o.stop(AC.currentTime + 0.5);
  }
}
// light haptics (barrier / crash / near miss / leaving asphalt), own switch,
// never under prefers-reduced-motion, throttled so it cannot buzz-spam
let hapticsOn = localStorage.getItem('sandSeaHaptics') !== '0';
let lastBuzzAt = 0;
function buzz(pat) {
  if (!hapticsOn || reducedMotion.matches || !navigator.vibrate) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  const now = performance.now(); if (now - lastBuzzAt < 650) return;
  lastBuzzAt = now;
  try { navigator.vibrate(pat); } catch (e) { /* unsupported */ }
}
const hapticBtn = document.getElementById('hapticBtn');
const hapticLabel = () => { if (hapticBtn) hapticBtn.textContent = hapticsOn ? 'الاهتزاز: يعمل' : 'الاهتزاز: صامت'; };
hapticLabel();
if (hapticBtn) hapticBtn.onclick = () => {
  hapticsOn = !hapticsOn; localStorage.setItem('sandSeaHaptics', hapticsOn ? '1' : '0');
  hapticLabel(); if (hapticsOn) buzz(20);
};
soundBtn.onclick = () => {
  muted = !muted; localStorage.setItem('sandSeaMute', muted ? '1' : '0'); soundLabel();
  if (!muted) initAudio();
};

// ---------- state, input, UI ----------
const state = { playing: false, dir: 1, s: 60, lat: 0, latVel: 0, speed: 0, steer: 0, accel: 0, slip: 0, surface: 'asphalt', susp: 0, suspVel: 0, roll: 0, pitch: 0, yaw: 0, wheelSteer: 0, barrierAt: -9, time: 0, coins: 0, finished: false,
                fuel: 100, resting: false, refueling: false, warned25: false, warned12: false, restUsed: new Set() };
// drive-feel state: curved pedals, gears/RPM, rear slip, wheelspin
const drive = { pedal: 0, brakePedal: 0, gear: 1, rpm: 900, shiftT: 0, drift: 0,
                wheelspin: 0, jitter: 0, prevSurface: 'asphalt', nearMissAt: -9,
                hornAt: 0, hornCount: 0, shifts: 0 };
const GEAR_TOPS = [8.5, 15.5, 23.5, 33, 44, 999]; // m/s shift points, 6 gears
// ---------- driving camera orbit (finger / mouse drag on free screen) ----------
// yaw 0 / pitch 0 = classic chase view behind the pickup. Dragging on the
// canvas (never on buttons/HUD, which are separate DOM above it) orbits the
// camera around the pickup; after release it eases back behind the car.
// Double-tap / double-click resets instantly. Photo mode keeps its own orbit.
const camOrbit = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0, dragging: false,
                   lastRelease: 0, fastReset: false,
                   hintUsed: localStorage.getItem('sandSeaCamHintUsed') === '1',
                   hintUntil: 0 };
function resetCamOrbit(fast) {
  camOrbit.yawT = 0; camOrbit.pitchT = 0;
  camOrbit.fastReset = !!fast; camOrbit.lastRelease = performance.now();
  if (!fast) { camOrbit.yaw = 0; camOrbit.pitch = 0; }
}
let bestTime = 0;
const bestKey = () => 'sandSeaBest_' + segmentKind + '_' + (state.dir > 0 ? 'out' : 'back');
function loadBest() { bestTime = parseFloat(localStorage.getItem(bestKey()) || '0') || 0; }
// ---------- mode / time-of-day / weather settings ----------
let playMode = localStorage.getItem('sandSeaMode') === 'mission' ? 'mission' : 'free';
let startTimeKind = localStorage.getItem('sandSeaStartTime') || 'auto';
if (!['afternoon', 'sunset', 'night', 'auto'].includes(startTimeKind)) startTimeKind = 'auto';
let weatherEnabled = localStorage.getItem('sandSeaWeather') !== 'off';
const TIME_START = { afternoon: 0.08, sunset: 0.38, night: 0.8, auto: 0.2 };
const env = { phase: TIME_START[startTimeKind], label: 'عصر ذهبي', storm: 0, stormTarget: 0,
              stormTimer: 26, stormLeft: 0, warned: false, forced: false };
function resetEnvironment() {
  env.phase = TIME_START[startTimeKind]; env.storm = 0; env.stormTarget = 0;
  env.stormTimer = 24 + Math.random() * 26; env.stormLeft = 0; env.warned = false; env.forced = false;
}
function refreshSettingButtons() {
  document.querySelectorAll('#modeBtns button').forEach(b => b.classList.toggle('sel', b.dataset.mode === playMode));
  document.querySelectorAll('#timeBtns button').forEach(b => b.classList.toggle('sel', b.dataset.time === startTimeKind));
  document.querySelectorAll('#weatherBtns button').forEach(b =>
    b.classList.toggle('sel', (b.dataset.weather === 'on') === weatherEnabled));
}
document.querySelectorAll('#modeBtns button').forEach(b => b.onclick = () => {
  playMode = b.dataset.mode; localStorage.setItem('sandSeaMode', playMode); refreshSettingButtons();
  showMsg(playMode === 'mission' ? 'مهمة توصيل: دقيق وسكر بين مدن الطريق' : 'قيادة حرة على الطريق كله');
});
document.querySelectorAll('#timeBtns button').forEach(b => b.onclick = () => {
  startTimeKind = b.dataset.time; localStorage.setItem('sandSeaStartTime', startTimeKind);
  resetEnvironment(); refreshSettingButtons();
});
document.querySelectorAll('#weatherBtns button').forEach(b => b.onclick = () => {
  weatherEnabled = b.dataset.weather === 'on';
  localStorage.setItem('sandSeaWeather', weatherEnabled ? 'on' : 'off');
  if (!weatherEnabled) { env.stormTarget = 0; env.stormLeft = 0; env.forced = false; }
  refreshSettingButtons();
});
refreshSettingButtons();
// delivery mission state (filled by startMission below)
let mission = null, missionDoneOpen = false, missionMarker = null, missionBeam = null, missionSign = null;
const missionStats = {
  balance: parseInt(localStorage.getItem('sandSeaBalance') || '0', 10) || 0,
  done: parseInt(localStorage.getItem('sandSeaMissionsDone') || '0', 10) || 0,
  bestStars: parseInt(localStorage.getItem('sandSeaBestStars') || '0', 10) || 0
};
function saveMissionStats() {
  localStorage.setItem('sandSeaBalance', String(missionStats.balance));
  localStorage.setItem('sandSeaMissionsDone', String(missionStats.done));
  localStorage.setItem('sandSeaBestStars', String(missionStats.bestStars));
  const el = document.getElementById('missionStats');
  if (el) el.textContent = 'رصيد التوصيل: ' + missionStats.balance + ' درهم · مهمات منجزة: ' +
    missionStats.done + ' · أفضل تقييم: ' + (missionStats.bestStars ? '★'.repeat(missionStats.bestStars) : '—');
}
saveMissionStats();

// ---------- workshop: upgrades bought with mission dirhams (in-game only) ----------
const UPGRADES = [
  { id: 'engine', name: 'محرك أقوى', prices: [500, 1100, 2200],
    desc: 'تسارع +7٪ وسرعة قصوى +4٪ في كل درجة',
    now: l => 'التسارع ×' + (1 + 0.07 * l).toFixed(2) + ' · القصوى ' + Math.round(58 * KMH * (1 + 0.04 * l)) + ' كم/ساعة' },
  { id: 'tank', name: 'خزان وقود أكبر', prices: [450, 1000, 1900],
    desc: 'مدى الخزان +45 كم حقيقية في كل درجة (يظهر خزان إضافي جانبي)',
    now: l => 'المدى نحو ' + (260 + 45 * l) + ' كم عند السرعة المتوسطة' },
  { id: 'tyres', name: 'إطارات صحراوية أعرض', prices: [400, 900, 1800],
    desc: 'ثبات أعلى: دفعات الرياح الرملية −25٪ وانزلاق المنعطفات وخارج الأسفلت أقل في كل درجة',
    now: l => 'دفعات الرياح ×' + Math.pow(0.75, l).toFixed(2) },
  { id: 'guard', name: 'حماية الحمولة', prices: [450, 950, 1900],
    desc: 'قضبان حول الصندوق: ضرر سلامة الحمولة −22٪ في كل درجة',
    now: l => 'الضرر ×' + Math.pow(0.78, l).toFixed(2) },
  { id: 'lights', name: 'مصابيح ليلية إضافية', prices: [350, 800, 1600],
    desc: 'شريط مصابيح على السقف: حزمة ضوء أقوى وأبعد +45٪ في كل درجة ليلاً',
    now: l => 'قوة الضوء ×' + (1 + 0.45 * l).toFixed(2) }
];
let upgrades = { engine: 0, tank: 0, tyres: 0, guard: 0, lights: 0 };
try { const saved = JSON.parse(localStorage.getItem('sandSeaUpgrades') || '{}');
  for (const u of UPGRADES) upgrades[u.id] = Math.max(0, Math.min(3, saved[u.id] | 0));
} catch (e) { /* fresh workshop */ }
let workshopOpen = false, pendingBuy = null;
const upLvl = id => upgrades[id] || 0;
function maxSpeed() { return 58 * (1 + 0.04 * upLvl('engine')); }
function tankRangeKm() { return 260 + 45 * upLvl('tank'); }
function applyUpgradeVisuals() {
  const ud = player.userData;
  if (ud.wheels) ud.wheels.forEach(w => w.scale.set(1 + 0.14 * upLvl('tyres'), 1, 1));
  if (ud.guardRails) ud.guardRails.forEach((r, i) => r.visible = upLvl('guard') > i);
  if (ud.lamps) ud.lamps.forEach((l, i) => l.visible = i < upLvl('lights') * 2);
  if (ud.auxTank) { ud.auxTank.visible = upLvl('tank') > 0;
    const s = 0.8 + 0.22 * upLvl('tank'); ud.auxTank.scale.set(s, 1, s); }
  if (ud.beam) ud.beam.distance = 78 + 30 * upLvl('lights');
}
function saveUpgrades() {
  localStorage.setItem('sandSeaUpgrades', JSON.stringify(upgrades));
  applyUpgradeVisuals();
}
function renderWorkshop() {
  document.getElementById('workshopBalance').textContent =
    'الرصيد: ' + missionStats.balance + ' درهم من مهمات التوصيل';
  const list = document.getElementById('upgradeList'); list.innerHTML = '';
  for (const u of UPGRADES) {
    const lvl = upLvl(u.id), maxed = lvl >= 3, price = maxed ? null : u.prices[lvl];
    const row = document.createElement('div'); row.className = 'upRow';
    const pips = '●'.repeat(lvl) + '○'.repeat(3 - lvl);
    row.innerHTML = '<div class="grow"><h3>' + u.name + ' <span class="pips">' + pips + '</span></h3>' +
      '<p>' + u.desc + '</p><p><b>الآن:</b> ' + u.now(lvl) +
      (maxed ? ' · <b>اكتملت</b>' : ' · <b>بعد الشراء:</b> ' + u.now(lvl + 1)) + '</p></div>';
    const btn = document.createElement('button');
    if (maxed) { btn.textContent = 'مكتملة'; btn.disabled = true; }
    else if (missionStats.balance < price) { btn.textContent = price + ' درهم — الرصيد لا يكفي'; btn.disabled = true; }
    else if (pendingBuy === u.id) { btn.textContent = 'تأكيد الشراء بـ' + price + '؟'; btn.className = 'confirm'; }
    else btn.textContent = 'شراء الدرجة ' + (lvl + 1) + ' · ' + price + ' درهم';
    btn.onclick = () => buyUpgrade(u.id);
    row.appendChild(btn); list.appendChild(row);
  }
}
function buyUpgrade(id) {
  const u = UPGRADES.find(x => x.id === id); if (!u) return false;
  const lvl = upLvl(id); if (lvl >= 3) return false;
  const price = u.prices[lvl];
  if (missionStats.balance < price) {
    showMsg('الرصيد لا يكفي — أنجز مهمات توصيل لتكسب الدرهم'); beep(330, 0.18, 'triangle', 0.12);
    return false;
  }
  if (price >= 1500 && pendingBuy !== id) { pendingBuy = id; renderWorkshop(); return false; }
  pendingBuy = null;
  missionStats.balance -= price; upgrades[id] = lvl + 1;
  saveMissionStats(); saveUpgrades(); renderWorkshop();
  showMsg('رُقّي ' + u.name + ' إلى الدرجة ' + (lvl + 1) + ' — بقي ' + missionStats.balance + ' درهم');
  beep(784, 0.15); setTimeout(() => beep(1174, 0.2, 'sine', 0.1), 110);
  return true;
}
function openWorkshop() {
  workshopOpen = true; pendingBuy = null; clearDriveInputSafe();
  renderWorkshop();
  document.getElementById('workshop').classList.add('open');
}
function closeWorkshop() {
  workshopOpen = false; pendingBuy = null;
  document.getElementById('workshop').classList.remove('open');
}
function clearDriveInputSafe() { for (const k in input) input[k] = false; }
document.getElementById('workshopOpenBtn').onclick = openWorkshop;
document.getElementById('workshopClose').onclick = closeWorkshop;
document.getElementById('workshopBtn').onclick = () => {
  if (!state.playing) { openWorkshop(); return; }
  const km = state.s / SCALE, near = nearestService(FUEL_STATIONS, km);
  if (near && Math.abs(near.km - km) < 1.6 && Math.abs(state.speed) < 8) openWorkshop();
  else showMsg('الورشة عند محطات الوقود — توقف قرب محطة لفتحها');
};
applyUpgradeVisuals();
const fmtTime = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const input = { left: false, right: false, gas: false, brake: false };
function bindButton(id, key) {
  const el = document.getElementById(id);
  const on = e => { e.preventDefault(); input[key] = true; el.classList.add('on'); };
  const off = e => { e.preventDefault(); input[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bindButton('left', 'left'); bindButton('right', 'right'); bindButton('gas', 'gas'); bindButton('brake', 'brake');
const keyMap = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake' };
addEventListener('keydown', e => { const k = keyMap[e.code]; if (k) { input[k] = true; e.preventDefault(); } });
addEventListener('keyup', e => { const k = keyMap[e.code]; if (k) input[k] = false; });
const msgEl = document.getElementById('msg'); let msgTimer = 0;
function showMsg(t) {
  msgEl.textContent = t; msgEl.style.opacity = '1';
  clearTimeout(msgTimer); msgTimer = setTimeout(() => msgEl.style.opacity = '0', 2200);
}
const sw = document.getElementById('swatches');
CAR_COLORS.forEach(([c, name]) => {
  const b = document.createElement('button');
  b.style.background = c; b.dataset.c = c; b.title = name; b.setAttribute('aria-label', name);
  if (c === carColor) b.classList.add('sel');
  b.onclick = () => { setCarColor(c); showMsg('لون البيك أب: ' + name); };
  sw.appendChild(b);
});
document.getElementById('colorBtn').onclick = () => {
  const i = CAR_COLORS.findIndex(c => c[0] === carColor);
  const n = CAR_COLORS[(i + 1) % CAR_COLORS.length];
  setCarColor(n[0]); showMsg('لون البيك أب: ' + n[1]);
};
const dirOut = document.getElementById('dirOut'), dirBack = document.getElementById('dirBack');
function refreshSegmentUI() {
  document.querySelectorAll('#segmentBtns button').forEach(b =>
    b.classList.toggle('sel', b.dataset.segment === segmentKind));
  dirOut.textContent = 'ذهاباً: ' + seg().fromName + ' ← ' + seg().toName;
  dirBack.textContent = 'إياباً: ' + seg().toName + ' ← ' + seg().fromName;
  dirOut.classList.toggle('sel', state.dir > 0); dirBack.classList.toggle('sel', state.dir < 0);
}
function setDir(d) {
  state.dir = d;
  refreshSegmentUI(); refreshSigns(d); loadBest(); resetTrip();
}
function setSegment(kind) {
  if (!SEGMENTS[kind]) return;
  segmentKind = kind; localStorage.setItem('sandSeaSegment', kind);
  refreshSegmentUI(); refreshSigns(state.dir); loadBest(); resetTrip();
}
dirOut.onclick = () => setDir(1); dirBack.onclick = () => setDir(-1);
document.querySelectorAll('#segmentBtns button').forEach(b => b.onclick = () => {
  setSegment(b.dataset.segment);
  showMsg('المسار: ' + seg().label + ' — ' + Math.round(seg().to - seg().from) + ' كم حقيقية');
});


// ---------- rollover: violent impact flips the pickup, then it recovers ----------
const rollover = { active: false, t: 0, dir: 1, count: 0, recovered: 0 };
function startRollover(awaySign, closing) {
  if (rollover.active || reducedMotion.matches && closing < 22) return false;
  rollover.active = true; rollover.t = 0; rollover.dir = awaySign || 1; rollover.count++;
  crashSound(); buzz([60, 60, 90, 60, 60]);
  damageMission(14, 'انقلاب يبعثر الحمولة');
  showMsg('انقلبت السيارة! انتظر حتى تستعيد وضعها');
  return true;
}
function stepRollover(dt) {
  if (!rollover.active) return 0;
  rollover.t += dt;
  state.speed *= Math.max(0, 1 - 2.6 * dt);          // scrub speed while rolling
  state.latVel *= Math.max(0, 1 - 2.2 * dt);
  const T = 2.6;                                      // roll, settle, recover
  if (rollover.t >= T) {
    rollover.active = false; rollover.recovered++;
    state.lat = Math.max(-5.5, Math.min(5.5, state.lat)); // back on the road
    state.speed = 0; state.latVel = 0;
    showMsg('استعادت السيارة وضعها — تابع بحذر');
    return 0;
  }
  const k = rollover.t / T;                           // 0..1: full barrel roll easing out
  return rollover.dir * Math.PI * 2 * (1 - Math.pow(1 - k, 2.2));
}
window.__rollover = rollover;


// ---------- poster identity: small van, draa man, melhfa woman, camel,
// Laayoune landmarks, rifles as scene props only (no shooting mechanic) ----------
(function posterIdentity() {
  const paint = player.userData.paint;
  const black = new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.85 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x22384a, roughness: 0.15, metalness: 0.6 });
  const box = (parent, w, h, d, x, y, z, mat, rx, rz) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || paint);
    b.position.set(x, y, z); if (rx) b.rotation.x = rx; if (rz) b.rotation.z = rz;
    b.castShadow = true; parent.add(b); return b;
  };
  // boxy van shell over the pickup bed + flat nose (generic small van, no brand)
  box(player, 1.92, 1.15, 2.9, 0, 2.05, -1.15);                 // tall cargo box
  box(player, 1.92, 0.1, 3.0, 0, 2.68, -1.15);                  // roof
  for (const sx of [-1, 1]) {
    box(player, 0.04, 0.62, 1.1, sx * 0.97, 2.2, -0.55, glassM); // side windows
    box(player, 0.04, 0.62, 0.8, sx * 0.97, 2.2, -1.95, glassM);
    box(player, 0.03, 0.05, 1.5, sx * 0.98, 1.62, -0.4, black);  // sliding-door rail
  }
  box(player, 1.6, 0.7, 0.05, 0, 2.15, -2.62, glassM);          // rear window
  box(player, 1.9, 0.85, 0.35, 0, 1.05, 2.55);                  // flat van nose
  box(player, 1.7, 0.5, 0.06, 0, 1.95, 2.05, glassM, -0.18);    // upright windshield
  for (const sx of [-1, 1]) box(player, 0.42, 0.3, 0.08, sx * 0.68, 1.12, 2.74,
    new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xffdf9e, emissiveIntensity: 0.5 }));
  box(player, 1.95, 0.28, 0.18, 0, 0.55, 2.72, black);          // front bumper
  for (const sx of [-1, 1]) {                                    // roof rack
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8), black);
    rail.rotation.x = Math.PI / 2; rail.position.set(sx * 0.7, 2.82, -1.1); player.add(rail);
  }
  // procedural figures: draa man (light blue, brown trim), melhfa woman (black)
  function figure(kind) {
    const g = new THREE.Group();
    const robe = new THREE.MeshStandardMaterial({
      color: kind === 'man' ? 0xa8d4f0 : 0x17131a, roughness: 0.9 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 1.45, 10), robe);
    body.position.y = 0.78; body.castShadow = true; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10),
      new THREE.MeshStandardMaterial({ color: kind === 'man' ? 0x8a5a3b : 0xa06a42, roughness: 0.8 }));
    head.position.y = 1.68; g.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.175, 12, 8, 0, Math.PI * 2, 0, 1.5),
      new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.95 }));
    hair.position.y = 1.72; g.add(hair);
    if (kind === 'man') { // brown embroidery stripes
      const trim = new THREE.MeshStandardMaterial({ color: 0x7a4a21, roughness: 0.9 });
      box(g, 0.07, 1.2, 0.03, -0.1, 0.85, 0.34, trim); box(g, 0.07, 1.2, 0.03, 0.1, 0.85, 0.34, trim);
    }
    // rifle prop leaning by the figure (AKM curved mag / M4 straight), scene only
    const rifle = new THREE.Group();
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.6, metalness: 0.4 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a21, roughness: 0.85 });
    box(rifle, 0.06, 0.95, 0.09, 0, 0.48, 0, kind === 'man' ? wood : dark);
    box(rifle, 0.05, 0.4, 0.06, 0, 1.05, 0, dark);
    if (kind === 'man') box(rifle, 0.06, 0.34, 0.1, 0.02, 0.42, 0.1, dark, 0.5); // curved mag hint
    else box(rifle, 0.06, 0.3, 0.09, 0, 0.4, 0.09, dark, 0.18);
    rifle.position.set(0.48, 0, 0.12); rifle.rotation.z = -0.16; g.add(rifle);
    return g;
  }
  function camel() { // sitting camel, light procedural shapes
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0xb5763a, roughness: 0.95 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), fur);
    body.scale.set(0.75, 0.55, 1.25); body.position.y = 0.55; body.castShadow = true; g.add(body);
    const hump = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), fur);
    hump.position.set(0, 1.0, -0.1); g.add(hump);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.15, 8), fur);
    neck.position.set(0, 1.15, 0.95); neck.rotation.x = -0.5; g.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.62), fur);
    head.position.set(0, 1.72, 1.3); g.add(head);
    for (const sx of [-1, 1]) box(g, 0.18, 0.16, 0.9, sx * 0.42, 0.1, 0.45, fur); // folded legs
    return g;
  }
  function landmarks() { // Laayoune square tower + tent gate, simplified silhouettes
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0xc98a5a, roughness: 0.9 });
    for (const sx of [-1, 1]) box(g, 1.6, 17, 1.6, sx * 3.2, 8.5, 0, stone);
    box(g, 9, 2.2, 2.4, 0, 17.6, 0, stone);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 0.6, wireframe: true }));
    orb.position.y = 21.5; g.add(orb);
    const archShape = new THREE.Shape();
    archShape.moveTo(-13, 0); archShape.lineTo(0, 19); archShape.lineTo(13, 0);
    archShape.lineTo(8.5, 0); archShape.lineTo(0, 12.5); archShape.lineTo(-8.5, 0); archShape.closePath();
    const arch = new THREE.Mesh(new THREE.ExtrudeGeometry(archShape, { depth: 2.2, bevelEnabled: false }), stone);
    arch.position.set(30, 0, 0); arch.castShadow = true; g.add(arch);
    return g;
  }
  // figures at every safe stop (alternating), camel + landmarks at Laayoune
  const stopFigures = [];
  STATIONS.forEach((st, i) => {
    const f = figure(i % 2 ? 'woman' : 'man');
    scene.add(f); stopFigures.push({ grp: f, s: st.km * SCALE, lat: 11.5 });
    if (st.name === 'العيون') {
      const lm = landmarks(); scene.add(lm);
      stopFigures.push({ grp: lm, s: st.km * SCALE, lat: 34 });
      const cm = camel(); scene.add(cm);
      stopFigures.push({ grp: cm, s: st.km * SCALE + 60, lat: 12.5 });
      const f2 = figure('woman'); scene.add(f2);
      stopFigures.push({ grp: f2, s: st.km * SCALE + 18, lat: 11.5 });
    }
    if (i === 0) { const cm = camel(); scene.add(cm);
      stopFigures.push({ grp: cm, s: st.km * SCALE + 40, lat: 12.5 }); }
  });
  window.__posterFigures = stopFigures;
  // placed once the road frame exists; culled by distance each second
  let placed = false;
  setInterval(() => {
    for (const o of stopFigures) {
      if (!placed) placeOnRoad(o.grp, o.s, o.lat, 1);
      o.grp.visible = Math.abs(o.s - state.s) < 1600;
    }
    placed = true;
  }, 1000);
})();

// ---------- passengers: AUTO STOP state model, driver always ----------
// Logic lives in state.js (data-driven, legal transitions, fairness rules);
// this section only mirrors session state into the UI and the world.
const PAX_NAMES = ['خديجة','عمر','فاطمة','يوسف','مريم','سالم','زينب','الحسن','آمنة','إبراهيم','نورة','عبد الله'];
const PAX_NEEDS = ['يحتاج توصيلة قبل الغروب','معه أغراض للسوق','يزور أهله في المدينة التالية','أمتعة كثيرة — يحتاج سعة كبيرة','يسافر خفيفاً','عنده موعد صباحي'];
const paxTravelers = [];
STATIONS.forEach((st, i) => {
  const dest = STATIONS[Math.min(STATIONS.length - 1, i + 2)];
  if (!dest || dest.km - st.km < 20) return;
  paxTravelers.push({ id: 'p' + i, name: PAX_NAMES[i % PAX_NAMES.length],
    need: PAX_NEEDS[i % PAX_NEEDS.length], atKm: st.km, atName: st.name,
    destKm: dest.km, destName: dest.name,
    luggage: [1, 2, 4, 1, 3, 2][i % 6], contribution: 15 + (i % 5) * 10 });
});
let paxSession = createSession(paxTravelers,
  { kind: 'mixed', destName: 'محطة الحمولة', destKm: null, delivered: false });
const passengers = paxSession.travelers;
let paxOpen = null, paxDoneOpen = false;
const paxOnboard = () => onboardTravelers(paxSession);
function paxSound(kind) { // procedural, jsfxr principle, zero files, mute respected
  if (!AC || muted) return;
  const seq = { offer: [[660,0],[880,.09]], accept: [[880,0],[1175,.08],[1568,.16]],
    decline: [[330,0],[262,.12]], blocked: [[196,0],[196,.14]],
    success: [[784,0],[988,.1],[1175,.2],[1568,.32]] }[kind] || [];
  const one = qualityLevel === 'eco' ? seq.slice(0, 1) : seq;
  one.forEach(([f, d]) => setTimeout(() => beep(f, .16, 'sine', .1), d * 1000));
}
function paxHudRefresh() {
  const on = paxOnboard(), el = document.getElementById('paxHud');
  el.style.display = on.length ? 'block' : 'none';
  el.textContent = on.length ? `على المتن: ${on.map(p => p.name + ' ← ' + p.destName).join(' · ')}` : '';
}
function paxOpenCard(p) {
  const r = previewTraveler(paxSession, p.id);
  if (!r.ok) return;
  paxOpen = r.traveler;
  const cap = r.capacity, on = paxOnboard();
  document.getElementById('paxName').textContent = p.name + ' — عند ' + p.atName;
  document.getElementById('paxNeed').textContent = p.need;
  document.getElementById('paxDest').textContent = p.destName;
  document.getElementById('paxDist').textContent = Math.round(Math.abs(p.destKm - p.atKm)) + ' كم';
  document.getElementById('paxSeats').textContent = `${cap.seatsUsed}/3 مشغولة`;
  document.getElementById('paxLuggage').textContent = `${p.luggage} (المستعمل ${cap.luggageUsed}/3)`;
  document.getElementById('paxContrib').textContent = `مساهمة اختيارية ${p.contribution} نقطة عند الوصول`;
  document.getElementById('paxReason').textContent = cap.ok ? '' : cap.reason;
  document.getElementById('paxAccept').disabled = !cap.ok;
  document.getElementById('paxCard').classList.add('open');
  paxSound(cap.ok ? 'offer' : 'blocked');
}
function paxCloseCard() { paxOpen = null; document.getElementById('paxCard').classList.remove('open'); }
function paxAccept() {
  const r = acceptTraveler(paxSession);
  if (!r.ok) { document.getElementById('paxReason').textContent = r.reason; paxSound('blocked'); return false; }
  paxCloseCard(); paxHudRefresh(); paxSound('accept');
  showMsg(r.traveler.name + ' على المتن — وجهته ' + r.traveler.destName);
  return true;
}
function paxDecline() { // no penalty, ever (AUTO STOP fairness)
  const r = declineTraveler(paxSession);
  if (!r.ok) return false;
  paxCloseCard(); paxSound('decline');
  showMsg('رفضت توصيلة ' + r.traveler.name + ' — بلا عقاب، الطريق مفتوح');
  return true;
}
function paxDropoff(p) {
  const r = dropOffTraveler(paxSession, p.id);
  if (!r.ok) return;
  state.coins += r.contribution; paxDoneOpen = true;
  const done = document.getElementById('paxDone');
  done.classList.toggle('static', qualityLevel === 'eco' || reducedMotion.matches);
  document.getElementById('paxDoneTitle').textContent = p.name + ' وصل إلى ' + p.destName;
  document.getElementById('paxDoneText').textContent =
    `أنزلته بسلامة عند وجهته، وساهم اختيارياً بـ${r.contribution} نقطة. الحمولة والطريق يكملان معك.`;
  done.classList.add('open'); paxHudRefresh(); paxSound('success');
}
document.getElementById('paxAccept').onclick = paxAccept;
document.getElementById('paxDecline').onclick = paxDecline;
document.getElementById('paxDoneBtn').onclick = () => {
  closeSummary(paxSession); paxDoneOpen = false;
  document.getElementById('paxDone').classList.remove('open');
};
function updatePassengers(dt) {
  if (!state.playing || state.finished) return;
  const km = state.s / SCALE, slow = Math.abs(state.speed) < 2;
  for (const p of passengers) if (p.cool > 0) p.cool -= dt;
  if (paxOpen || paxDoneOpen) { state.speed = 0; return; }
  if (!slow) return;
  const drop = paxOnboard().find(p => Math.abs(km - p.destKm) < 3);
  if (drop) { paxDropoff(drop); return; }
  const wait = passengers.find(p => p.status === 'waiting' && p.cool <= 0 &&
    Math.abs(km - p.atKm) < 3 && (p.destKm - km) * state.dir > 0);
  if (wait) paxOpenCard(wait);
}
window.__contraband = { session: () => paxSession, passengers, onboard: paxOnboard,
  capacity: p => pickupCapacity(paxSession, p), accept: paxAccept, decline: paxDecline,
  open: () => paxOpen, update: updatePassengers, seats: 3, luggageCap: 3 };
function resetTrip() {
  state.s = state.dir > 0 ? segFromM() + 60 : segToM() - 60;
  resetTraffic();
  state.lat = 0; state.latVel = 0; state.speed = 0; state.accel = 0; state.slip = 0; state.time = 0;
  drive.pedal = 0; drive.brakePedal = 0; drive.gear = 1; drive.rpm = 900; drive.shiftT = 0; drive.drift = 0; drive.wheelspin = 0; state.coins = 0; state.finished = false;
  state.fuel = 100; state.resting = false; state.refueling = false;
  state.warned25 = false; state.warned12 = false; state.restUsed = new Set();
  coins.forEach(c => { c.taken = false; c.mesh.visible = true; });
  resetEnvironment();
  mission = null; missionDoneOpen = false;
  paxSession = createSession(paxTravelers, paxSession.cargo);
  passengers.length = 0; passengers.push(...paxSession.travelers);
  paxCloseCard(); paxHudRefresh();
  document.getElementById('missionHud').classList.remove('open');
  document.getElementById('missionDone').classList.remove('open');
  if (missionMarker) missionMarker.visible = false;
}
document.getElementById('play').onclick = () => {
  document.getElementById('start').style.display = 'none';
  state.playing = true; initAudio();
  if (playMode === 'mission') startMission();
  else showMsg(state.dir > 0 ? 'من ' + seg().fromName + ' إلى ' + seg().toName + ' — قيادة موفقة'
                               : 'من ' + seg().toName + ' إلى ' + seg().fromName + ' — قيادة موفقة');
};
refreshSegmentUI(); refreshSigns(1); loadBest(); resetTrip();


// ---------- fuel + rest gameplay ----------
// Full tank range ~260 real km at cruise (less at full speed), so the 449 km
// trip needs one or two stops. Refuel/rest when slow near a service.
const TANK_RANGE_KM = 260;
function nearestService(list, km) {
  let best = null;
  for (const st of list) if (!best || Math.abs(st.km - km) < Math.abs(best.km - km)) best = st;
  return best;
}
function nextFuelKm(km) {
  const ahead = FUEL_STATIONS.filter(st => st.km >= seg().from - 3 && st.km <= seg().to + 0.5 &&
    (st.km - km) * state.dir > 0.4)
    .sort((a, b) => Math.abs(a.km - km) - Math.abs(b.km - km))[0];
  return ahead ? Math.abs(ahead.km - km) : null;
}
let refuelMsgShown = false;
function stepFuel(dt) {
  const km = state.s / SCALE;
  // consumption: distance-based, heavier at high speed
  if (Math.abs(state.speed) > 0.5 && state.fuel > 0) {
    const realKm = Math.abs(state.speed) * dt / SCALE;
    state.fuel = Math.max(0, state.fuel - realKm * (100 / tankRangeKm()) * (0.7 + 0.65 * Math.abs(state.speed) / 58) * CARGO[cargoKind].fuel);
  }
  if (state.fuel < 25 && !state.warned25) {
    state.warned25 = true;
    const d = nextFuelKm(km);
    showMsg('الوقود ينخفض — أقرب محطة قادمة' + (d !== null ? ' بعد ' + Math.round(d) + ' كم' : ''));
    beep(520, 0.18, 'triangle', 0.14);
  }
  if (state.fuel < 12 && !state.warned12) {
    state.warned12 = true;
    showMsg('الوقود على وشك النفاد — توقف عند أقرب محطة');
    beep(392, 0.22, 'triangle', 0.16);
  }
  if (state.fuel > 30) { state.warned25 = false; state.warned12 = false; }
  // refuel when slow near a fuel station
  const nearFuel = nearestService(FUEL_STATIONS, km);
  const atFuel = nearFuel && Math.abs(nearFuel.km - km) < 1.3 && Math.abs(state.speed) < 6;
  state.refueling = !!(atFuel && state.fuel < 99.5);
  if (state.refueling) {
    state.fuel = Math.min(100, state.fuel + 16 * dt);
    if (!refuelMsgShown) { refuelMsgShown = true; showMsg('جارٍ التزود بالوقود في ' + nearFuel.name + '…'); beep(660, 0.12); }
    if (state.fuel >= 100) { showMsg('الخزان ممتلئ — طريق السلامة'); beep(880, 0.16); setTimeout(() => beep(1174, 0.2, 'sine', 0.1), 110); }
  } else refuelMsgShown = false;
  // rest area: timer pauses while stopped there; +1 photo point once per rest
  const nearRest = nearestService(REST_AREAS, km);
  const atRest = nearRest && Math.abs(nearRest.km - km) < 1.3 && Math.abs(state.speed) < 6;
  if (atRest && !state.resting) {
    state.resting = true;
    if (!state.restUsed.has(nearRest.km)) {
      state.restUsed.add(nearRest.km); state.coins++; awardPhotoPoint();
      showMsg('استراحة ' + nearRest.name + ' — العداد متوقف، نقطة تصوير +1');
      beep(784, 0.15); setTimeout(() => beep(1046, 0.2, 'sine', 0.1), 100);
    } else showMsg('استراحة ' + nearRest.name + ' — العداد متوقف ما دمت هنا');
  } else if (!atRest) state.resting = false;
}
function assist() {
  const km = state.s / SCALE;
  const st = nearestService(FUEL_STATIONS, km);
  state.s = Math.max(segFromM() + 40, Math.min(segToM() - 40, st.km * SCALE - state.dir * 45));
  state.lat = 0; state.speed = 0; state.fuel = Math.max(state.fuel, 35);
  state.time += 30; camInit = false;
  showMsg('وصلت المساعدة — أنت قرب محطة ' + st.name + ' بوقود جزئي (+30 ثانية)');
  beep(587, 0.16); setTimeout(() => beep(880, 0.2, 'sine', 0.1), 120);
}
document.getElementById('assistBtn').onclick = assist;
addEventListener('keydown', e => { if (e.code === 'KeyH' && state.fuel <= 0.5) assist(); });

// ---------- time of day + sand weather ----------
// Phase 0 = golden afternoon, ~0.38 sunset, ~0.6 twilight, ~0.82 light night.
// It advances during the trip (about 5.5 min afternoon -> night) and the
// start screen chooses where the trip begins. Storms are scheduled episodes,
// strongest in desert stretches, with capped particles for phone safety.
const SKY_KEYS = [
  { p: 0,    label: 'نهار', top: 0x2e7fd9, mid: 0x7ec8ee, hor: 0xffe3b3, gnd: 0xe0aa6a, fog: 0xcfe4ee,
    sun: 0xfff2d8, hs: 0xbfe3ff, hg: 0xe0aa6a, sunI: 2.9, hemiI: 1.05, expo: 1.12, near: 340, far: 3400,
    elev: 0.55, sunAmt: 0.85, stars: 0, win: 0, sea: 0xffffff, spec: 0xfff0c0 },
  { p: 0.38, label: 'غروب', top: 0x4a4a9e, mid: 0xf07a5e, hor: 0xffb84e, gnd: 0xc47a4e, fog: 0xf0b183,
    sun: 0xffab66, hs: 0xffd3ac, hg: 0x8a5a33, sunI: 2.3, hemiI: 0.95, expo: 1.12, near: 300, far: 2900,
    elev: 0.1, sunAmt: 1.15, stars: 0.08, win: 0.25, sea: 0xf2c9a8, spec: 0xffab66 },
  { p: 0.6,  label: 'شفق', top: 0x35325e, mid: 0xa85f6b, hor: 0xeb9260, gnd: 0x7d5540, fog: 0xb07a68,
    sun: 0xff9a5e, hs: 0xc09cc0, hg: 0x55402e, sunI: 1.05, hemiI: 0.72, expo: 1.04, near: 200, far: 1800,
    elev: -0.03, sunAmt: 0.55, stars: 0.45, win: 0.75, sea: 0xb9a8c4, spec: 0xe07a52 },
  { p: 0.82, label: 'ليل', top: 0x10162e, mid: 0x27304f, hor: 0x4a4258, gnd: 0x2c2620, fog: 0x33364a,
    sun: 0xaFC4e8, hs: 0x5a6d96, hg: 0x2a2118, sunI: 0.55, hemiI: 0.82, expo: 1.12, near: 220, far: 2100,
    elev: -0.16, sunAmt: 0.04, stars: 1, win: 1, sea: 0x7d8fb0, spec: 0xaFC4e8 },
  { p: 1,    label: 'ليل', top: 0x0b1024, mid: 0x1d2742, hor: 0x38324a, gnd: 0x241e18, fog: 0x2a2d40,
    sun: 0xaFC4e8, hs: 0x4c5e84, hg: 0x241c14, sunI: 0.45, hemiI: 0.68, expo: 1.06, near: 160, far: 1400,
    elev: -0.2, sunAmt: 0, stars: 1, win: 1, sea: 0x6d7fa0, spec: 0xaFC4e8 }
];
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function skyLerp(a, b, t, key, target) { _c1.setHex(a[key]); _c2.setHex(b[key]); target.copy(_c1).lerp(_c2, t); }
function applyEnvironment(pf) {
  const ph = Math.max(0, Math.min(1, env.phase));
  let i = 0; while (i < SKY_KEYS.length - 2 && ph > SKY_KEYS[i + 1].p) i++;
  const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], t = Math.max(0, Math.min(1, (ph - a.p) / (b.p - a.p)));
  const L = (ka, kb) => ka + (kb - ka) * t;
  env.label = t < 0.5 ? a.label : b.label;
  const u = skyMesh.material.uniforms; window.__skyU = u;
  if (window.__envTex) { const want = ph < 0.22 ? window.__envTex.day : window.__envTex.sunset;
    if (scene.environment !== want) scene.environment = want; }
  skyLerp(a, b, t, 'top', u.top.value); skyLerp(a, b, t, 'mid', u.mid.value);
  skyLerp(a, b, t, 'hor', u.horizon.value); skyLerp(a, b, t, 'gnd', u.ground.value);
  skyLerp(a, b, t, 'sun', u.sunCol.value);
  const elev = L(a.elev, b.elev);
  u.sunDir.value.set(-0.88, elev, 0.34).normalize();
  u.sunAmt.value = L(a.sunAmt, b.sunAmt) * (1 - env.storm * 0.55);
  skyLerp(a, b, t, 'fog', scene.fog.color);
  if (env.storm > 0.02) scene.fog.color.lerp(_c1.setHex(0xc98d52), env.storm * 0.72);
  scene.background.copy(scene.fog.color);
  const clearNear = L(a.near, b.near), clearFar = L(a.far, b.far);
  scene.fog.near = clearNear * (1 - env.storm * 0.66) * (1 - (window.__rainAmt || 0) * 0.3);
  scene.fog.far = clearFar * fogFarScale * (1 - env.storm * 0.56) * (1 - (window.__rainAmt || 0) * 0.22);
  skyLerp(a, b, t, 'sun', sun.color); sun.intensity = L(a.sunI, b.sunI) * (1 - env.storm * 0.45);
  skyLerp(a, b, t, 'hs', hemi.color); skyLerp(a, b, t, 'hg', hemi.groundColor);
  hemi.intensity = L(a.hemiI, b.hemiI);
  renderer.toneMappingExposure = L(a.expo, b.expo) * (1 - env.storm * 0.06) * (1 - (window.__rainAmt || 0) * 0.05); // unified cinematic grade
  bounce.intensity = Math.max(0.06, 0.42 - Math.max(0, ph - 0.45) * 0.75) * (1 - env.storm * 0.5);
  skyLerp(a, b, t, 'spec', bounce.color);
  const sd = u.sunDir.value;
  sun.position.set(pf.x + sd.x * 520, pf.y + Math.max(28, sd.y * 520), pf.z + sd.z * 520);
  sun.target.position.set(pf.x, pf.y, pf.z);
  skyMesh.position.copy(camera.position);
  sunDisc.position.copy(camera.position).addScaledVector(sd, 3200);
  sunDisc.lookAt(camera.position);
  sunDisc.material.opacity = Math.max(0, Math.min(1, 1 - Math.max(0, ph - 0.55) * 3.2)) * (1 - env.storm * 0.8);
  sunDisc.material.transparent = true;
  sunGlow.position.copy(sunDisc.position);
  sunGlow.material.opacity = 0.85 * u.sunAmt.value * (window.__beautyGlow || 1); // constrained emissive bloom (sprite, no post chain)
  sunGlow.scale.setScalar(720 * (window.__beautyGlow || 1));
  const night = L(a.stars, b.stars);
  starsMesh.position.copy(camera.position); starsMesh.material.opacity = night * (1 - env.storm * 0.85);
  moonMesh.position.set(camera.position.x + 1500, camera.position.y + 1450, camera.position.z - 2400);
  moonMesh.lookAt(camera.position); moonMesh.material.opacity = night * 0.95 * (1 - env.storm * 0.7);
  nightWindowMat.opacity = L(a.win, b.win);
  if (cloudMat) cloudMat.color.copy(u.horizon.value).lerp(_c2.setHex(0xffffff), 0.62)
    .multiplyScalar(1 - night * 0.78);
  if (seaMesh) { const sm = seaMesh.material || (seaMesh.children[0] && seaMesh.children[0].material);
    if (sm) skyLerp(a, b, t, 'sea', sm.color); } // PBR sea (chunk group after perf pass)
  if (player.userData.beam) player.userData.beam.intensity = (40 + night * 170) * (1 + 0.45 * upLvl('lights'));
}
function stepEnvironment(dt, pf) {
  if (!state.playing || photo.active || missionDoneOpen || workshopOpen) return;
  env.phase = Math.min(0.94, env.phase + dt / 330);
  if (!weatherEnabled) { env.stormTarget = 0; env.stormLeft = 0; }
  else if (env.stormLeft > 0) {
    env.stormLeft -= dt;
    if (env.stormLeft <= 0 && !env.forced) { env.stormTarget = 0; env.warned = false; env.stormTimer = 34 + Math.random() * 42; }
  } else if (!env.forced) {
    env.stormTimer -= dt;
    if (env.stormTimer <= 0) {
      const zoneMax = pf.zone === 'desert' ? 0.95 : pf.zone === 'both' ? 0.62 : 0.38;
      env.stormTarget = zoneMax * (0.75 + Math.random() * 0.25);
      env.stormLeft = 13 + Math.random() * 11; env.warned = false;
    }
  }
  env.storm += (env.stormTarget - env.storm) * Math.min(1, dt * 0.55);
  if (env.storm > 0.34 && !env.warned && state.speed > 4) {
    env.warned = true;
    showMsg('رياح رملية — خفف السرعة وحافظ على مسارك');
    beep(440, 0.2, 'triangle', 0.12);
  }
}
function updateSandStorm(dt, pf, now) {
  const active = env.storm > 0.03;
  sandStorm.visible = active;
  if (!active) return;
  sandStorm.material.opacity = env.storm * 0.95;
  const count = Math.floor(SAND_N * Math.min(1, env.storm + 0.18) * (qualityDropped ? 0.5 : 1));
  sandGeo.setDrawRange(0, count);
  const wx = pf.nx * pf.west, wz = pf.nz * pf.west;       // inland east -> sea west, across the road
  const vx = wx * 30 + pf.tx * state.dir * 7, vz = wz * 30 + pf.tz * state.dir * 7;
  for (let i = 0; i < count; i++) {
    let x = sandPos[i * 3], y = sandPos[i * 3 + 1], z = sandPos[i * 3 + 2];
    const dx = x - player.position.x, dz = z - player.position.z;
    if (!x || dx * dx + dz * dz > 95 * 95 || y < pf.y - 4) {
      const back = 8 + sandSeed[i] * 62, side = (Math.random() - 0.5) * 76;
      x = player.position.x - vx * back / 30 + pf.tx * side;
      z = player.position.z - vz * back / 30 + pf.tz * side;
      y = pf.y + 0.2 + Math.random() * 5.2;
    }
    x += vx * dt * (0.75 + sandSeed[i] * 0.6); z += vz * dt * (0.75 + sandSeed[i] * 0.6);
    y += Math.sin(now / 240 + i) * dt * 1.7;
    sandPos[i * 3] = x; sandPos[i * 3 + 1] = y; sandPos[i * 3 + 2] = z;
  }
  sandGeo.getAttribute('position').needsUpdate = true;
}
function forceStorm(on) {
  weatherEnabled = true; refreshSettingButtons();
  env.forced = !!on; env.stormTarget = on ? 0.95 : 0; env.stormLeft = on ? 9999 : 0;
  if (on) env.storm = Math.max(env.storm, 0.75);
}
function setPhase(p) { env.phase = Math.max(0, Math.min(0.98, p)); }

// ---------- delivery missions: flour + sugar between route towns ----------
const missionCities = () => FUEL_STATIONS.filter(c => c.km >= seg().from - 3 && c.km <= seg().to + 0.5);
function buildMissionMarker() {
  const grp = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.32, 10, 36),
    new THREE.MeshBasicMaterial({ color: 0xf09b39 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.5; grp.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.2, 34, 18, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xf09b39, transparent: true, opacity: 0.16,
      side: THREE.DoubleSide, depthWrite: false }));
  beam.position.y = 17; grp.add(beam); missionBeam = beam;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.4, 6),
    new THREE.MeshLambertMaterial({ color: 0x7a5230 }));
  post.position.y = 2.2; grp.add(post);
  const mat = new THREE.MeshBasicMaterial();
  for (const flip of [0, Math.PI]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 3.7), mat);
    board.position.y = 5.6; board.rotation.y = flip; grp.add(board);
  }
  missionSign = mat; grp.visible = false; scene.add(grp);
  return grp;
}
missionMarker = buildMissionMarker();
function missionCargoText(m) {
  const parts = [];
  if (m.flour) parts.push(m.flour + ' أكياس دقيق');
  if (m.sugar) parts.push(m.sugar + ' كراتين سكر');
  return parts.join(' و');
}
function startMission(originCity, spec) {
  const cities = missionCities();
  let origin = originCity || (state.dir > 0 ? cities[0] : cities[cities.length - 1]);
  let ahead = cities.filter(c => (c.km - origin.km) * state.dir >= 55);
  if (!ahead.length) { // at the far end: the next job is the return trip
    const ph = env.phase;
    setDir(-state.dir); env.phase = ph;
    document.getElementById('start').style.display = 'none'; state.playing = true;
    const cities2 = missionCities();
    origin = state.dir > 0 ? cities2[0] : cities2[cities2.length - 1];
    ahead = cities2.filter(c => (c.km - origin.km) * state.dir >= 55);
  }
  const dest = spec ? spec.dest : ahead[Math.floor(Math.random() * ahead.length)];
  if (spec) origin = spec.origin;
  const distKm = Math.abs(dest.km - origin.km);
  const kind = spec ? spec.kind : ['flour', 'sugar', 'mixed'][Math.floor(Math.random() * 3)];
  const flour = spec ? spec.flour : kind === 'sugar' ? 0 : kind === 'flour' ? 8 + Math.floor(Math.random() * 9) : 5 + Math.floor(Math.random() * 5);
  const sugar = spec ? spec.sugar : kind === 'flour' ? 0 : kind === 'sugar' ? 10 + Math.floor(Math.random() * 11) : 6 + Math.floor(Math.random() * 7);
  const deadline = spec ? spec.deadline : Math.round(distKm * SCALE / 46 * 1.18 + (distKm > 170 ? 38 : distKm > 110 ? 24 : 12));
  const reward = spec ? spec.reward : Math.round((180 + distKm * 2.2 + (flour + sugar) * 18) / 10) * 10;
  mission = { origin, dest, kind, flour, sugar, distKm, deadline, reward,
              daily: !!(spec && spec.daily), bonus: spec ? spec.bonus || 0 : 0,
              dailyDate: spec ? spec.date : null,
              elapsed: 0, integrity: 100, status: 'active', lastDamageAt: -9, lastWarnAt: -9 };
  setCargo(kind, false); // the bed shows exactly what the job carries
  const f = frameAt(dest.km * SCALE), lat = -f.west * 13;
  missionMarker.position.set(f.x + f.nx * lat, f.y - 0.3, f.z + f.nz * lat);
  missionMarker.rotation.y = Math.atan2(f.tx, f.tz);
  if (missionSign.map) missionSign.map.dispose();
  missionSign.map = signTexture(['التسليم: ' + dest.name, missionCargoText(mission)]);
  missionSign.needsUpdate = true;
  missionMarker.visible = true;
  document.getElementById('missionHud').classList.add('open');
  showMsg('مهمة: ' + missionCargoText(mission) + ' من ' + origin.name + ' إلى ' + dest.name +
          ' — الأجر ' + reward + ' درهم، المهلة ' + fmtTime(deadline));
  beep(740, 0.14); setTimeout(() => beep(1108, 0.18, 'sine', 0.1), 110);
  return mission;
}
function damageMission(amount, reason) {
  if (!mission || mission.status !== 'active') return;
  if (state.time - mission.lastDamageAt < 0.9) return;
  mission.lastDamageAt = state.time;
  mission.integrity = Math.max(0, mission.integrity - amount * Math.pow(0.78, upLvl('guard')));
  if (state.time - mission.lastWarnAt > 4) {
    mission.lastWarnAt = state.time;
    showMsg(reason + ' — سلامة الحمولة ' + Math.round(mission.integrity) + '٪');
  }
}
function completeMission() {
  if (!mission || mission.status === 'done') return null;
  const m = mission; m.status = 'done';
  const lateBy = Math.max(0, m.elapsed - m.deadline);
  const timeFactor = lateBy === 0 ? (m.elapsed < m.deadline * 0.85 ? 1.1 : 1)
                                  : Math.max(0.55, 1 - lateBy / m.deadline * 0.8);
  const integrityFactor = 0.55 + 0.45 * m.integrity / 100;
  let earned = Math.round(m.reward * timeFactor * integrityFactor / 10) * 10;
  let stars = m.integrity >= 90 && lateBy === 0 ? 3 : m.integrity >= 70 ? 2 : 1;
  if (lateBy > 0) stars = Math.min(stars, 2);
  let dailyBonus = 0;
  if (m.daily) {
    const ds = loadDailyState();
    if (!(ds.date === m.dailyDate && ds.done)) {
      dailyBonus = m.bonus;
      localStorage.setItem('sandSeaDaily', JSON.stringify(
        { date: m.dailyDate, done: true, reward: dailyBonus, stars }));
    }
    renderDaily();
  }
  earned += dailyBonus;
  missionStats.balance += earned; missionStats.done++;
  addRecord('mission', m.elapsed, m);
  onMissionProgress(m, earned, stars);
  missionStats.bestStars = Math.max(missionStats.bestStars, stars);
  saveMissionStats();
  state.speed = 0; clearDriveInput();
  missionMarker.visible = false;
  document.getElementById('missionHud').classList.remove('open');
  document.getElementById('doneStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  document.getElementById('doneText').textContent =
    missionCargoText(m) + ' وصلت ' + m.dest.name + ' في ' + fmtTime(m.elapsed) +
    ' (المهلة ' + fmtTime(m.deadline) + (lateBy ? '، تأخرت ' + fmtTime(lateBy) + ' فخُفض الأجر' : '، في الوقت') +
    ') · سلامة الحمولة ' + Math.round(m.integrity) + '٪' +
    (dailyBonus ? ' · مكافأة التحدي اليومي +' + dailyBonus + ' درهم' : '');
  document.getElementById('doneReward').textContent = '+' + earned + ' درهم';
  document.getElementById('doneStats').textContent =
    'الرصيد: ' + missionStats.balance + ' درهم · مهمات منجزة: ' + missionStats.done;
  document.getElementById('missionDone').classList.add('open');
  missionDoneOpen = true;
  beep(784, 0.16); setTimeout(() => beep(1046, 0.18, 'sine', 0.1), 130);
  setTimeout(() => beep(1318, 0.26, 'sine', 0.1), 280);
  return { earned, stars, integrity: m.integrity, elapsed: m.elapsed, lateBy, dailyBonus };
}
function stepMission(dt) {
  if (!mission || mission.status !== 'active' || photo.active || missionDoneOpen || workshopOpen) return;
  if (!state.resting) mission.elapsed += dt;   // rest + photo pause the deadline, like the trip clock
  if (mission.elapsed > mission.deadline && !mission.lateWarned) {
    mission.lateWarned = true;
    showMsg('انتهت المهلة — أكمل التسليم بأجر مخفض، أو ابدأ مهمة جديدة من القائمة');
    beep(392, 0.22, 'triangle', 0.14);
  }
  const km = state.s / SCALE;
  if (Math.abs(km - mission.dest.km) < 1.5 && Math.abs(state.speed) < 6) completeMission();
}
document.getElementById('nextMissionBtn').onclick = () => {
  const origin = mission ? mission.dest : null;
  document.getElementById('missionDone').classList.remove('open');
  missionDoneOpen = false; state.finished = false; state.playing = true;
  startMission(origin);
};
document.getElementById('freeAfterBtn').onclick = () => {
  document.getElementById('missionDone').classList.remove('open');
  missionDoneOpen = false; mission = null; state.finished = false; state.playing = true;
  playMode = 'free'; localStorage.setItem('sandSeaMode', 'free'); refreshSettingButtons();
  showMsg('قيادة حرة — الطريق كله لك');
};

// ---------- daily challenge (deterministic by date, no server) + local records ----------
// The daily challenge is derived only from today's date in Africa/Casablanca,
// so everyone opening the game today gets the same challenge with no server.
// Completion and the best-times board live only on this device (localStorage).
function dailyDateStr(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca',
    year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date());
}
function seededRng(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function dailyChallengeFor(dateStr) {
  const rng = seededRng('sand-sea-daily-' + dateStr);
  const segment = rng() < 0.6 ? 'north' : 'south';
  const dir = rng() < 0.5 ? 1 : -1;
  const sd = SEGMENTS[segment];
  const cities = FUEL_STATIONS.filter(c => c.km >= sd.from - 3 && c.km <= sd.to + 0.5);
  const origins = cities.filter(c => cities.some(o => (o.km - c.km) * dir >= 80));
  const origin = origins[Math.floor(rng() * origins.length)];
  const dests = cities.filter(c => (c.km - origin.km) * dir >= 80 && (c.km - origin.km) * dir <= 320);
  const dest = dests[Math.floor(rng() * dests.length)];
  const kind = ['flour', 'sugar', 'mixed'][Math.floor(rng() * 3)];
  const flour = kind === 'sugar' ? 0 : kind === 'flour' ? 8 + Math.floor(rng() * 9) : 5 + Math.floor(rng() * 5);
  const sugar = kind === 'flour' ? 0 : kind === 'sugar' ? 10 + Math.floor(rng() * 11) : 6 + Math.floor(rng() * 7);
  const distKm = Math.abs(dest.km - origin.km);
  const deadline = Math.round((distKm * SCALE / 46 * 1.18 +
    (distKm > 170 ? 38 : distKm > 110 ? 24 : 12)) * 0.95);
  const reward = Math.round((180 + distKm * 2.2 + (flour + sugar) * 18) / 10) * 10;
  return { date: dateStr, segment, dir, origin, dest, kind, flour, sugar, distKm,
           deadline, reward, bonus: 300 + Math.floor(rng() * 5) * 100,
           startTime: ['afternoon', 'sunset', 'night'][Math.floor(rng() * 3)],
           weather: rng() < 0.75 };
}
const TIME_AR = { afternoon: 'عصر ذهبي', sunset: 'غروب', night: 'ليل', auto: 'تلقائي' };
function loadDailyState() {
  try { return JSON.parse(localStorage.getItem('sandSeaDaily') || '{}'); } catch (e) { return {}; }
}
function renderDaily() {
  const today = dailyDateStr(), spec = dailyChallengeFor(today), ds = loadDailyState();
  const done = ds.date === today && ds.done;
  document.getElementById('dailyDate').textContent = today;
  document.getElementById('dailyText').textContent =
    (done ? 'أنجزت تحدي اليوم وكسبت مكافأته. يمكنك إعادة لعبه دون مكافأة إضافية. ' : '') +
    'انقل ' + missionCargoText(spec) + ' من ' + spec.origin.name + ' إلى ' + spec.dest.name +
    ' (' + Math.round(spec.distKm) + ' كم، ' + SEGMENTS[spec.segment].label +
    (spec.dir > 0 ? ' ذهاباً' : ' إياباً') + ') — الانطلاق ' + TIME_AR[spec.startTime] +
    (spec.weather ? ' مع رياح رملية محتملة' : ' دون رياح رملية') +
    '، المهلة ' + fmtTime(spec.deadline) + '، الأجر ' + spec.reward +
    ' درهم + مكافأة يومية ' + spec.bonus + ' درهم عند الإتمام.';
  const btn = document.getElementById('dailyBtn');
  btn.textContent = done ? 'إعادة تحدي اليوم (دون مكافأة)' : 'ابدأ تحدي اليوم';
  return spec;
}
function startDaily() {
  const spec = dailyChallengeFor(dailyDateStr());
  segmentKind = spec.segment; localStorage.setItem('sandSeaSegment', segmentKind);
  state.dir = spec.dir;
  playMode = 'mission'; localStorage.setItem('sandSeaMode', 'mission');
  startTimeKind = spec.startTime; localStorage.setItem('sandSeaStartTime', startTimeKind);
  weatherEnabled = spec.weather; localStorage.setItem('sandSeaWeather', weatherEnabled ? 'on' : 'off');
  refreshSegmentUI(); refreshSigns(state.dir); loadBest(); resetTrip(); refreshSettingButtons();
  document.getElementById('start').style.display = 'none';
  state.playing = true; initAudio();
  startMission(null, { ...spec, daily: true });
  showMsg('تحدي اليوم: ' + spec.origin.name + ' ← ' + spec.dest.name +
          ' — مكافأة إضافية ' + spec.bonus + ' درهم عند الإتمام');
  return spec;
}
document.getElementById('dailyBtn').onclick = startDaily;

// local best-times board: top 10 on this device per segment + direction
let records = [];
try { records = JSON.parse(localStorage.getItem('sandSeaRecords') || '[]'); } catch (e) { records = []; }
if (!Array.isArray(records)) records = [];
const nameInput = document.getElementById('playerName');
nameInput.value = localStorage.getItem('sandSeaPlayerName') || '';
nameInput.addEventListener('change', () => {
  localStorage.setItem('sandSeaPlayerName', nameInput.value.trim().slice(0, 24));
  renderRecords();
});
function addRecord(kind, time, missionObj) {
  if (!(time > 0)) return null;
  const entry = { name: (localStorage.getItem('sandSeaPlayerName') || '').trim().slice(0, 24),
    segment: segmentKind, dir: state.dir, kind, time: Math.round(time * 10) / 10,
    date: dailyDateStr(), cargo: cargoKind, coins: state.coins,
    mission: missionObj ? missionObj.origin.name + ' ← ' + missionObj.dest.name : '' };
  records.push(entry);
  records = records.slice(-80);
  localStorage.setItem('sandSeaRecords', JSON.stringify(records));
  renderRecords();
  return entry;
}
function renderRecords() {
  const list = document.getElementById('recordsList');
  if (!list) return;
  const mine = records.filter(r => r.segment === segmentKind && r.dir === state.dir)
    .sort((a, b) => a.time - b.time).slice(0, 5);
  list.innerHTML = '';
  if (!mine.length) {
    const p = document.createElement('p'); p.className = 'recordsEmpty';
    p.textContent = 'لا أزمنة مسجلة بعد لهذا المسار والاتجاه — أكمل رحلة أو مهمة لتظهر هنا.';
    list.appendChild(p); return;
  }
  mine.forEach((r, i) => {
    const row = document.createElement('div'); row.className = 'recordRow';
    const left = document.createElement('span');
    left.textContent = (i + 1) + '. ' + (r.name || 'لاعب') + ' — ' + fmtTime(r.time);
    const right = document.createElement('span'); right.className = 'recordMeta';
    right.textContent = (r.kind === 'mission' ? 'مهمة ' + r.mission : 'رحلة كاملة') +
      ' · ' + r.date + ' · ' + (CARGO[r.cargo] ? CARGO[r.cargo].label : '') +
      ' · نقاط تصوير ' + (r.coins || 0);
    row.append(left, right); list.appendChild(row);
  });
}
let clearRecordsArm = false;
document.getElementById('clearRecords').onclick = e => {
  if (!clearRecordsArm) {
    clearRecordsArm = true;
    e.target.textContent = 'تأكيد مسح كل الأزمنة المسجلة؟';
    setTimeout(() => { clearRecordsArm = false;
      e.target.textContent = 'مسح سجل الأزمنة'; }, 3500);
    return;
  }
  clearRecordsArm = false;
  records = []; localStorage.removeItem('sandSeaRecords');
  e.target.textContent = 'مسح سجل الأزمنة';
  renderRecords(); showMsg('مُسح سجل الأزمنة من هذا الجهاز');
};
document.querySelectorAll('#segmentBtns button').forEach(b =>
  b.addEventListener('click', renderRecords));
dirOut.addEventListener('click', renderRecords);
dirBack.addEventListener('click', renderRecords);
renderDaily(); renderRecords();

// ---------- P01: play loop, driver progress, achievements, trip log ----------
// XP: 100 per completed mission, 10 per every 3 photo points. Level up every
// 250 XP, levels 1-10. Achievements pay dirhams once. Everything is stored
// locally under a versioned key; old keys are read for migration, never wiped.
const ACHIEVEMENTS = [
  { id: 'firstTrip',   name: 'أول رحلة',                    reward: 100,
    cur: p => Math.min(1, p.trips + p.missions), target: 1 },
  { id: 'firstMission', name: 'أول مهمة توصيل',             reward: 150,
    cur: p => Math.min(1, p.missions), target: 1 },
  { id: 'missions3',   name: '3 مهمات توصيل',                reward: 300,
    cur: p => Math.min(3, p.missions), target: 3 },
  { id: 'missions10',  name: '10 مهمات توصيل',               reward: 800,
    cur: p => Math.min(10, p.missions), target: 10 },
  { id: 'fullRoute',   name: 'الرحلة الكاملة كلميم–الداخلة', reward: 1000,
    cur: p => p.fullRoute ? 1 : 0, target: 1 },
  { id: 'returnTrip',  name: 'رحلة إياب',                    reward: 250,
    cur: p => p.returnTrip ? 1 : 0, target: 1 },
  { id: 'threeStars',  name: '3 نجوم في مهمة',               reward: 300,
    cur: p => p.threeStars ? 1 : 0, target: 1 },
  { id: 'photo10',     name: '10 نقاط تصوير',                 reward: 400,
    cur: p => Math.min(10, p.photoPoints), target: 10 }
];
const levelForXp = xp => Math.min(10, 1 + Math.floor(Math.max(0, xp) / 250));
const titleForLevel = lvl => lvl <= 3 ? 'سائق مبتدئ' : lvl <= 6 ? 'سائق الطريق' : 'خبير الصحراء';
function freshProgress() {
  return { version: 1, xp: 0, trips: 0, missions: 0, stars: 0, photoPoints: 0,
           fullRoute: false, returnTrip: false, threeStars: false,
           achievements: {}, log: [] };
}
function loadProgress() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem('sandSeaProgress') || 'null'); } catch (e) { raw = null; }
  if (!raw || typeof raw !== 'object' || raw.version !== 1) {
    // safe migration from pre-P01 keys: past missions count and their XP are
    // honoured, already-earned achievements are marked without re-paying.
    const p = freshProgress();
    p.missions = Math.max(0, missionStats.done | 0);
    p.xp = p.missions * 100;
    for (const a of ACHIEVEMENTS) if (a.cur(p) >= a.target) p.achievements[a.id] = true;
    return p;
  }
  const p = freshProgress();
  const num = v => Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0;
  p.xp = num(raw.xp); p.trips = num(raw.trips); p.missions = num(raw.missions);
  p.stars = num(raw.stars); p.photoPoints = num(raw.photoPoints);
  p.fullRoute = !!raw.fullRoute; p.returnTrip = !!raw.returnTrip; p.threeStars = !!raw.threeStars;
  if (raw.achievements && typeof raw.achievements === 'object')
    for (const a of ACHIEVEMENTS) if (raw.achievements[a.id]) p.achievements[a.id] = true;
  if (Array.isArray(raw.log))
    p.log = raw.log.filter(e => e && typeof e === 'object').slice(0, 20);
  return p;
}
const progress = loadProgress();
function saveProgress() {
  try { localStorage.setItem('sandSeaProgress', JSON.stringify(progress)); }
  catch (e) { /* a failed save must never break play */ }
}
saveProgress();
function checkAchievements(announce) {
  const unlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (!progress.achievements[a.id] && a.cur(progress) >= a.target) {
      progress.achievements[a.id] = true;
      missionStats.balance += a.reward; saveMissionStats();
      unlocked.push(a);
      if (announce) {
        showMsg('إنجاز جديد: ' + a.name + ' — مكافأة ' + a.reward + ' درهم');
        beep(880, 0.16); setTimeout(() => beep(1318, 0.22, 'sine', 0.1), 140);
      }
    }
  }
  if (unlocked.length) saveProgress();
  return unlocked;
}
function grantXp(amount, why) {
  if (!(amount > 0)) return 0;
  const before = levelForXp(progress.xp);
  progress.xp += amount;
  const after = levelForXp(progress.xp);
  saveProgress(); renderProgress();
  if (after > before) {
    showMsg('مستوى جديد: ' + after + ' — ' + titleForLevel(after));
    beep(784, 0.16); setTimeout(() => beep(1174, 0.24, 'sine', 0.1), 150);
  } else if (why) showMsg('+' + amount + ' XP — ' + why);
  return amount;
}
function awardPhotoPoint() {
  const before = Math.floor(progress.photoPoints / 3);
  progress.photoPoints++;
  const after = Math.floor(progress.photoPoints / 3);
  saveProgress();
  checkAchievements(true);
  if (after > before) grantXp(10 * (after - before), 'نقاط تصوير');
  renderProgress();
}
function logProgressEntry(entry) {
  progress.log.unshift({ date: dailyDateStr(), ...entry });
  progress.log = progress.log.slice(0, 20);   // last 20 only
  saveProgress(); renderProgress();
}
function onMissionProgress(m, earned, stars) {
  progress.missions++;
  progress.stars += stars;
  if (stars >= 3) progress.threeStars = true;
  if (state.dir < 0) progress.returnTrip = true;
  logProgressEntry({ segment: segmentKind, dir: state.dir,
    from: m.origin.name, to: m.dest.name, distKm: Math.round(m.distKm),
    time: Math.round(m.elapsed), mode: m.daily ? 'تحدي يومي' : 'مهمة توصيل',
    stars, reward: earned });
  checkAchievements(true);
  grantXp(100, 'مهمة مكتملة');
  renderProgress();
}
function onTripProgress() {
  progress.trips++;
  if (segmentKind === 'full') progress.fullRoute = true;
  if (state.dir < 0) progress.returnTrip = true;
  logProgressEntry({ segment: segmentKind, dir: state.dir,
    from: state.dir > 0 ? seg().fromName : seg().toName,
    to: state.dir > 0 ? seg().toName : seg().fromName,
    distKm: Math.round(seg().to - seg().from), time: Math.round(state.time),
    mode: playMode === 'mission' ? 'مهمة توصيل' : 'قيادة حرة', stars: 0, reward: 0 });
  checkAchievements(true);
  renderProgress();
}
function nextGoal() {
  const lvl = levelForXp(progress.xp);
  const candidates = [];
  if (lvl < 10) candidates.push({ text: 'المستوى ' + (lvl + 1) + ' (' + titleForLevel(lvl + 1) + ')',
    left: lvl * 250 - progress.xp, unit: 'XP' });
  for (const a of ACHIEVEMENTS) {
    if (progress.achievements[a.id]) continue;
    candidates.push({ text: 'إنجاز: ' + a.name, left: a.target - a.cur(progress),
      unit: '', reward: a.reward });
  }
  if (!candidates.length) return 'أكملت كل الإنجازات والمستوى الأقصى — الطريق كله لك';
  candidates.sort((x, y) => x.left - y.left);
  const c = candidates[0];
  return c.text + ' — يتبقى ' + c.left + (c.unit ? ' ' + c.unit : '') +
    (c.reward ? ' · مكافأة ' + c.reward + ' درهم' : '');
}
function renderProgress() {
  const lvl = levelForXp(progress.xp);
  const into = progress.xp - (lvl - 1) * 250;
  const el = id => document.getElementById(id);
  if (!el('progressPanel')) return;
  el('driverLevel').textContent = 'المستوى ' + lvl + ' — ' + titleForLevel(lvl);
  el('driverXp').textContent = lvl >= 10 ? progress.xp + ' XP · المستوى الأقصى'
    : progress.xp + ' XP · ' + into + '/250 للمستوى التالي';
  el('xpBarFill').style.width = (lvl >= 10 ? 100 : into / 250 * 100) + '%';
  el('progressStats').textContent =
    'رحلات مكتملة: ' + progress.trips + ' · مهمات: ' + progress.missions +
    ' · مجموع النجوم: ' + progress.stars + ' · نقاط تصوير: ' + progress.photoPoints;
  el('nextGoal').textContent = 'الهدف التالي: ' + nextGoal();
  const grid = el('achievementsGrid'); grid.innerHTML = '';
  for (const a of ACHIEVEMENTS) {
    const done = !!progress.achievements[a.id];
    const d = document.createElement('div');
    d.className = 'ach' + (done ? ' done' : '');
    d.textContent = (done ? '★ ' : '☆ ') + a.name +
      (done ? '' : ' (' + a.cur(progress) + '/' + a.target + ')');
    grid.appendChild(d);
  }
  const logEl = el('tripLog'); logEl.innerHTML = '';
  if (!progress.log.length) {
    const p = document.createElement('p'); p.className = 'recordsEmpty';
    p.textContent = 'لا رحلات مسجلة بعد — أكمل رحلة أو مهمة لتظهر هنا.';
    logEl.appendChild(p);
  }
  for (const e of progress.log) {
    const row = document.createElement('div'); row.className = 'recordRow';
    const left = document.createElement('span');
    left.textContent = e.from + ' ← ' + e.to + ' · ' + fmtTime(e.time || 0);
    const right = document.createElement('span'); right.className = 'recordMeta';
    right.textContent = e.date + ' · ' + e.mode + ' · ' + e.distKm + ' كم' +
      (e.stars ? ' · ' + '★'.repeat(e.stars) : '') +
      (e.reward ? ' · +' + e.reward + ' درهم' : '');
    row.append(left, right); logEl.appendChild(row);
  }
}
renderProgress();

// optional performance counter (FPS + frame ms) so the player can measure
// on their own phone; off by default, persisted, never in photo mode
let perfEnabled = localStorage.getItem('sandSeaPerf') === '1';
let perfEmaMs = 16.7, perfUiT = 0, perfLastRaw = 0;
function refreshPerf() {
  document.getElementById('perfTag').classList.toggle('on', perfEnabled);
  document.getElementById('perfToggleBtn').textContent =
    'عداد الأداء (FPS): ' + (perfEnabled ? 'يعمل' : 'متوقف');
}
document.getElementById('perfToggleBtn').onclick = () => {
  perfEnabled = !perfEnabled;
  localStorage.setItem('sandSeaPerf', perfEnabled ? '1' : '0');
  refreshPerf();
  showMsg(perfEnabled ? 'عداد الأداء يعمل — قس FPS على هاتفك أثناء القيادة' : 'عداد الأداء متوقف');
};
refreshPerf();
document.querySelectorAll('#qualityBtns button').forEach(b => {
  b.onclick = () => { setQualitySetting(b.dataset.quality);
    showMsg('جودة الرسوميات: ' + (b.dataset.quality === 'auto'
      ? 'تلقائي — يبدأ متوازناً ويتكيف مع أداء جهازك' : QUALITY[b.dataset.quality].label)); };
});
applyQuality(qualityLevel);

// demo/QA hook: ?demo&km=200&dir=-1
const q = new URLSearchParams(location.search);
if (q.has('demo')) {
  if (q.has('segment')) setSegment(q.get('segment'));
  if (q.get('dir') === '-1') setDir(-1);
  document.getElementById('start').style.display = 'none';
  state.playing = true; input.gas = true; state.speed = 30;
  if (q.has('km')) state.s = parseFloat(q.get('km')) * SCALE;
  if (q.has('fuel')) state.fuel = parseFloat(q.get('fuel'));
  if (q.has('stop')) { input.gas = false; state.speed = 0; }
  if (q.has('phase')) setPhase(parseFloat(q.get('phase')));
  if (q.has('storm')) forceStorm(true);
  if (q.has('rain')) setRain(true); // QA hook only; rain stays off by default
  if (q.has('quality')) setQualitySetting(q.get('quality')); // QA hook only
  if (q.has('speed')) state.speed = parseFloat(q.get('speed')); // QA hook only
  if (q.has('mission')) { playMode = 'mission'; startMission(); }
  if (q.has('balance')) { missionStats.balance = parseInt(q.get('balance'), 10) || 0; saveMissionStats(); }
  if (q.has('workshop')) openWorkshop();
  if (q.has('traffic')) arrangeTrafficDemo();
}
const menuBtn = document.getElementById('menuBtn'), toolsPanel = document.getElementById('toolsPanel');
if (menuBtn) menuBtn.onclick = () => { toolsPanel.classList.toggle('open'); menuBtn.classList.toggle('on'); };
window.__game = { state, input, route, frameStep: (() => { let n = performance.now(); return () => { n += 16.7; frame(n); }; })(), STATIONS, FUEL_STATIONS, REST_AREAS, TOTAL_M, camera, player, scene, renderer,
                  quality: () => ({ setting: qualitySetting, level: qualityLevel,
                    pr: renderer.getPixelRatio(), dpr: devicePixelRatio || 1, canvas: [renderer.domElement.width, renderer.domElement.height], aniso: texRegistry[0] ? texRegistry[0].anisotropy : QUALITY[qualityLevel].aniso, shadow: sun.shadow.mapSize.x, draw: renderer.info.render }),
                  setQualitySetting,
                  stepFuel, assist, SCALE, KMH, speedKmh, env, setPhase, forceStorm, beauty: window.__beauty,
                  foam: () => ({ visible: !!(foamMesh && foamMesh.visible),
                    detail: foamU ? foamU.uDetail.value : 0, time: foamTime,
                    strength: foamU ? foamU.uStrength.value : 0,
                    reduced: reducedMotion.matches }),
                  tracks: () => ({ visible: trackMesh.visible, alive: trackData.filter(t => t.life > 0).length }),
                  drive: () => ({ pedal: drive.pedal, brakePedal: drive.brakePedal, gear: drive.gear,
                    rpm: Math.round(drive.rpm), shiftT: drive.shiftT, shifts: drive.shifts,
                    drift: drive.drift, wheelspin: drive.wheelspin, jitter: drive.jitter,
                    hornCount: drive.hornCount, nearMissAt: drive.nearMissAt,
                    hapticsOn, audio: { ac: !!AC, muted,
                      tire: tireGain ? tireGain.gain.value : null,
                      sea: seaGain ? seaGain.gain.value : null,
                      wind: windGain ? windGain.gain.value : null } }),
                  street: () => ({ ...streetState, quality: streetQ(),
                    reflVisible: reflMesh.visible, bumpVisible: bumpMesh.visible,
                    skidAlive: skidData.filter(t => t.life > 0).length,
                    signsVisible: streetSigns.filter(s => s.grp.visible).length,
                    parkedVisible: parkedCars.filter(p => p.mesh.visible).length,
                    animalsVisible: animalGroups.filter(a => a.grp.visible).length,
                    flockVisible: crossBirds.visible,
                    dashColor: dashMat ? dashMat.color.getHexString() : null }),
                  hornSound, buzz, driveObj: drive,
                  bumpSpots: () => bumpSpots.map(b => ({ s: b.s, lat: b.lat, h: b.h })),
                  animalsAt: () => animalGroups.map(a => ({ s: a.s, lat: a.lat, kind: a.kind })),
                  get mission() { return mission; }, startMission, completeMission, damageMission, missionStats,
                  upgrades, UPGRADES, buyUpgrade, openWorkshop, closeWorkshop, maxSpeed, tankRangeKm,
                  get workshopOpen() { return workshopOpen; }, SEGMENTS, setSegment, seg,
                  get segmentKind() { return segmentKind; }, traffic, stepTraffic, resetTraffic, arrangeTrafficDemo,
                  dailyChallengeFor, dailyDateStr, startDaily, renderDaily, addRecord, renderRecords,
                  get records() { return records; }, progress, grantXp, awardPhotoPoint,
                  levelForXp, titleForLevel, ACHIEVEMENTS, nextGoal, logProgressEntry, checkAchievements };

// ---------- placement helpers ----------
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
function placeOnRoad(obj, s, lat, dir, yOff) {
  const f = frameAt(s);
  obj.position.set(f.x + f.nx * lat, f.y + 0.12 + (yOff || 0), f.z + f.nz * lat);
  V.set(f.x + f.tx * dir * 10 + f.nx * lat, obj.position.y, f.z + f.tz * dir * 10 + f.nz * lat);
  obj.lookAt(V);
  return f;
}
function areaInfo(km) {
  let cur = STATIONS[0], next = null;
  const ordered = state.dir > 0 ? STATIONS : [...STATIONS].reverse();
  for (const st of ordered) {
    if (state.dir > 0 ? st.km <= km : st.km >= km) cur = st;
    else { next = st; break; }
  }
  return { cur, next };
}

// ---------- photo mode + shareable postcard ----------
// Pauses driving/timers, orbits the camera around the pickup (drag + pinch /
// wheel, preset angles), captures the real scene and composes a 1080x1350
// postcard (4:5, suits WhatsApp + Instagram) entirely on the player's device.
const photo = { active: false, relYaw: 0, pitch: 0.32, dist: 15, blob: null, url: null, file: null };
const photoUI = document.getElementById('photoUI');
function clearDriveInput() {
  for (const k in input) input[k] = false;
  document.querySelectorAll('.controls button').forEach(b => b.classList.remove('on'));
}
function enterPhoto() {
  if (!state.playing || photo.active) return;
  photo.active = true; photo.relYaw = 0; photo.pitch = 0.32; photo.dist = 15;
  clearDriveInput();
  document.body.classList.add('photo');
  showMsg('وضع التصوير — القيادة والعدادات متوقفة');
}
function exitPhoto() {
  if (!photo.active) return;
  photo.active = false;
  document.body.classList.remove('photo');
  camInit = false; resetCamOrbit(false); // snap the chase camera back behind the pickup
  showMsg('عدت إلى القيادة');
}
document.getElementById('photoBtn').onclick = enterPhoto;
document.getElementById('photoExit').onclick = exitPhoto;
const PHOTO_VIEWS = { rear: [0, 0.32, 15], side: [Math.PI / 2, 0.22, 15],
                      front: [Math.PI, 0.28, 15], wide: [0.55, 0.62, 34] };
photoUI.querySelectorAll('[data-view]').forEach(b => {
  b.onclick = () => { const v = PHOTO_VIEWS[b.dataset.view];
    photo.relYaw = v[0]; photo.pitch = v[1]; photo.dist = v[2]; };
});
// orbit input: one-finger / mouse drag rotates, two-finger pinch or wheel zooms
{
  const el = renderer.domElement, pointers = new Map();
  let pinchD = 0;
  el.style.touchAction = 'none';
  el.addEventListener('contextmenu', e => e.preventDefault());
  // driving-camera drag: one pointer on the free canvas only. Buttons and HUD
  // sit above the canvas, so a finger on steering/pedals never reaches here,
  // and a second finger can still drag the camera while holding the gas.
  let driveId = null, driveX = 0, driveY = 0, driveMoved = 0, driveT0 = 0, lastTap = null;
  el.addEventListener('pointerdown', e => {
    if (!photo.active) {
      if (!state.playing || workshopOpen || missionDoneOpen || driveId !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      driveId = e.pointerId; driveX = e.clientX; driveY = e.clientY;
      driveMoved = 0; driveT0 = e.timeStamp;
      camOrbit.dragging = true; camOrbit.fastReset = false;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* capture optional */ }
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchD = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  el.addEventListener('pointermove', e => {
    if (!photo.active) {
      if (e.pointerId !== driveId) return;
      const dx = e.clientX - driveX, dy = e.clientY - driveY;
      driveX = e.clientX; driveY = e.clientY;
      driveMoved += Math.abs(dx) + Math.abs(dy);
      // drag right: camera swings to the pickup's right; drag up: camera rises
      camOrbit.yawT = Math.max(-2.8, Math.min(2.8, camOrbit.yawT + dx * 0.0052));
      camOrbit.pitchT = Math.max(-0.22, Math.min(0.52, camOrbit.pitchT - dy * 0.0038));
      if (driveMoved > 24 && !camOrbit.hintUsed) {
        camOrbit.hintUsed = true;
        localStorage.setItem('sandSeaCamHintUsed', '1');
      }
      return;
    }
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      photo.relYaw -= dx * 0.006;
      photo.pitch = Math.max(0.04, Math.min(1.15, photo.pitch + dy * 0.005));
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchD > 0) photo.dist = Math.max(7, Math.min(42, photo.dist * pinchD / Math.max(1, d)));
      pinchD = d;
    }
  });
  const drop = e => {
    pointers.delete(e.pointerId); pinchD = 0;
    if (e.pointerId === driveId) {
      driveId = null; camOrbit.dragging = false;
      camOrbit.lastRelease = e.timeStamp;
      // double-tap / double-click on free screen: back behind the pickup now
      // (event timestamps, so a busy frame cannot stretch a tap into a press)
      const now = e.timeStamp;
      if (driveMoved < 14 && now - driveT0 < 450) {
        if (lastTap && now - lastTap.t < 500 &&
            Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 48) {
          resetCamOrbit(true); lastTap = null;
        } else lastTap = { t: now, x: e.clientX, y: e.clientY };
      } else lastTap = null;
    }
  };
  el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
  el.addEventListener('dblclick', e => { if (!photo.active && state.playing) resetCamOrbit(true); });
  el.addEventListener('wheel', e => {
    if (!photo.active) return;
    e.preventDefault();
    photo.dist = Math.max(7, Math.min(42, photo.dist * (e.deltaY > 0 ? 1.09 : 0.92)));
  }, { passive: false });
}
addEventListener('keydown', e => {
  if (e.code === 'KeyP' || e.code === 'KeyC') photo.active ? exitPhoto() : enterPhoto();
  if (e.code === 'Escape') {
    if (document.getElementById('cardUI').classList.contains('open')) closeCard();
    else exitPhoto();
  }
});
function photoCamera(pf) {
  const fx = pf.tx * state.dir, fz = pf.tz * state.dir;       // pickup forward
  const az = Math.atan2(-fx, -fz) + photo.relYaw;              // 0 = behind the pickup
  const tx = player.position.x, ty = player.position.y + 1.35, tz = player.position.z;
  const cp = Math.cos(photo.pitch);
  camera.position.set(tx + Math.sin(az) * cp * photo.dist,
                      Math.max(pf.y + 1.1, ty + Math.sin(photo.pitch) * photo.dist),
                      tz + Math.cos(az) * cp * photo.dist);
  camera.lookAt(tx, ty, tz);
}
function nearestPlaceName(km) {
  let best = STATIONS[0];
  for (const st of STATIONS) if (Math.abs(st.km - km) < Math.abs(best.km - km)) best = st;
  return best;
}
async function captureCard() {
  // Render the scene once at card-photo resolution, then draw it synchronously
  // into the card canvas (same task, so no preserveDrawingBuffer needed).
  const W = 1080, H = 1350, PH = 812;
  const pf = frameAt(state.s);
  const prevPR = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setSize(W, PH, false);
  camera.aspect = W / PH; camera.updateProjectionMatrix();
  photoCamera(pf);
  renderer.render(scene, camera);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#FCF6EA'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#1B3420'; g.lineWidth = 10; g.strokeRect(20, 20, W - 40, H - 40);
  g.save();
  g.beginPath(); g.roundRect(48, 48, W - 96, PH, 28); g.clip();
  g.drawImage(renderer.domElement, 48, 48, W - 96, PH);
  g.restore();
  renderer.setPixelRatio(prevPR);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  // caption block (game identity: deep green / gold / cream)
  const km = state.s / SCALE;
  const place = nearestPlaceName(km);
  const dirTxt = state.dir > 0 ? seg().fromName + ' ← ' + seg().toName : seg().toName + ' ← ' + seg().fromName;
  g.textAlign = 'center';
  g.fillStyle = '#1B3420';
  g.font = '800 76px system-ui, Tahoma, Arial';
  g.fillText(GAME_NAME, W / 2, PH + 150);
  g.fillStyle = '#C67E48'; g.fillRect(W / 2 - 130, PH + 178, 260, 7);
  g.fillStyle = '#2E2B24';
  g.font = '700 46px system-ui, Tahoma, Arial';
  g.fillText('قرب ' + place.name + ' — ' + ZONE_AR[pf.zone], W / 2, PH + 258);
  g.font = '600 40px system-ui, Tahoma, Arial';
  g.fillText('الكيلومتر ' + Math.round(km) + ' من كلميم · ' + dirTxt, W / 2, PH + 326);
  g.fillText('الوقت ' + fmtTime(state.time) + ' · نقاط تصوير ' + state.coins +
             ' · الوقود \u2066' + Math.round(state.fuel) + '٪\u2069', W / 2, PH + 384);
  g.font = '600 34px system-ui, Tahoma, Arial'; g.fillStyle = '#8a6d3b';
  g.fillText(env.label + (env.storm > 0.34 ? ' · رياح رملية' : '') +
    (mission && mission.status === 'active' ? ' · مهمة إلى ' + mission.dest.name : ''), W / 2, PH + 436);
  g.fillStyle = '#1B3420';
  g.font = '700 38px system-ui, Tahoma, Arial';
  g.fillText('eyu8hh.github.io/sand-sea-road', W / 2, H - 40);
  g.font = '600 30px system-ui, Tahoma, Arial'; g.fillStyle = '#8a6d3b';
  g.fillText(GAME_NAME_EN + ' · بين الرمل والبحر', W / 2, H - 94);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
  if (photo.url) URL.revokeObjectURL(photo.url);
  photo.blob = blob;
  photo.url = URL.createObjectURL(blob);
  photo.file = new File([blob], 'sand-sea-road-' + place.name + '.jpg', { type: 'image/jpeg' });
  document.getElementById('cardImg').src = photo.url;
  document.getElementById('cardUI').classList.add('open');
  beep(1046, 0.14); setTimeout(() => beep(1568, 0.2, 'sine', 0.09), 90);
  return blob;
}
function closeCard() { document.getElementById('cardUI').classList.remove('open'); }
document.getElementById('shutterBtn').onclick = () => captureCard();
document.getElementById('cardBack').onclick = closeCard;
document.getElementById('downloadBtn').onclick = () => {
  if (!photo.url) return;
  const a = document.createElement('a');
  a.href = photo.url; a.download = photo.file ? photo.file.name : 'sand-sea-road.jpg';
  a.click(); showMsg('نُزّلت البطاقة على جهازك');
};
document.getElementById('shareBtn').onclick = async () => {
  if (!photo.file) return;
  const data = { files: [photo.file], title: GAME_NAME,
                 text: 'بطاقتي من ' + GAME_NAME + ' — ' + GAME_SUB,
                 url: 'https://eyu8hh.github.io/sand-sea-road/' };
  if (navigator.canShare && navigator.canShare({ files: [photo.file] })) {
    try { await navigator.share(data); } catch (e) { /* user cancelled */ }
  } else {
    showMsg('المشاركة المباشرة غير مدعومة هنا — نزّل الصورة وشاركها بنفسك');
  }
};
window.__game.photo = { state: photo, enter: enterPhoto, exit: exitPhoto, capture: captureCard };
window.__game.camOrbit = camOrbit; window.__game.resetCamOrbit = resetCamOrbit;

// ---------- perf-words pass (2026-12-31): frustum/occlusion culling, LOD,
// draw-call batching, mesh quantization ----------
// The world was built as route-length ribbons and route-length InstancedMesh
// sets: one bounding sphere for the whole 979 km, so frustum culling never
// culled anything and every instance/triangle was vertex-processed each
// frame (measured 931 draw calls / 267k triangles at km 200, balanced).
// This pass splits those static sets into ~1 km spatial chunks (identical
// triangles, instances, materials — visuals unchanged), then hides chunks
// beyond the quality view distance each frame. Small props (tufts, posts,
// contact-AO, reflectors) drop earlier = gradual LOD instead of billboards,
// since the far sets are already silhouette-low-poly. Ribbon geometry is
// quantized per chunk: position Uint16 (mesh scale/offset dequantizes,
// ~2.6 cm step), normal Int8, colour Uint8.
const perfChunks = [];
let perfBytesBefore = 0, perfBytesAfter = 0;
function stepPerfChunks() {
  const cx = camera.position.x, cz = camera.position.z;
  for (const c of perfChunks) {
    const dx = c.cx - cx, dz = c.cz - cz, lim = viewDist * c.lod + c.r;
    c.o.visible = dx * dx + dz * dz < lim * lim;
  }
}
{
  const CELL = 1000;
  const TINY = new Set(['grassTufts', 'delineatorPosts', 'delineatorCaps', 'contactAO', 'reflectors', 'guardrailPosts']);
  const SMALL = new Set(['scrub', 'rocks', 'cliffRocks']);
  const EXCLUDE = new Set(['sky', 'sunDisc', 'moon', 'playerContactAO', 'stars']);
  const lodOf = name => name === 'clouds' ? 1.9 : TINY.has(name) ? 0.38 : SMALL.has(name) ? 0.62 : 1;
  const geoBytes = g => { let b = 0;
    for (const k in g.attributes) b += g.attributes[k].array.byteLength;
    if (g.index) b += g.index.array.byteLength; return b; };
  const candidates = scene.children.filter(o => o.isMesh && o.geometry && !EXCLUDE.has(o.name));
  for (const orig of candidates) {
    const isInst = !!orig.isInstancedMesh;
    // world-space spread of this set
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    const posAttr = orig.geometry.getAttribute('position');
    if (isInst) {
      const a = orig.instanceMatrix.array;
      for (let k = 0; k < orig.count; k++) {
        const x = a[k * 16 + 12], z = a[k * 16 + 14];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    } else {
      orig.geometry.computeBoundingBox();
      const bb = orig.geometry.boundingBox;
      minX = bb.min.x + orig.position.x; maxX = bb.max.x + orig.position.x;
      minZ = bb.min.z + orig.position.z; maxZ = bb.max.z + orig.position.z;
    }
    if (Math.max(maxX - minX, maxZ - minZ) < 1300) continue; // already cullable
    const grp = new THREE.Group();
    grp.name = orig.name; grp.visible = orig.visible;
    const lod = lodOf(orig.name);
    const addChunk = (mesh, cx, cz, r) => {
      mesh.castShadow = orig.castShadow; mesh.receiveShadow = orig.receiveShadow;
      mesh.renderOrder = orig.renderOrder; mesh.frustumCulled = true;
      mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
      grp.add(mesh); perfChunks.push({ o: mesh, cx, cz, r, lod });
    };
    if (isInst) {
      const bins = new Map();
      const a = orig.instanceMatrix.array;
      for (let k = 0; k < orig.count; k++) {
        const key = Math.floor(a[k * 16 + 12] / CELL) + ':' + Math.floor(a[k * 16 + 14] / CELL);
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(k);
      }
      const reflMap = orig.name === 'reflectors'
        ? { mesh: new Array(orig.count), idx: new Int32Array(orig.count), dirty: new Set() } : null;
      const m4 = new THREE.Matrix4(), c4 = new THREE.Color();
      for (const list of bins.values()) {
        const mesh = new THREE.InstancedMesh(orig.geometry, orig.material, list.length);
        mesh.name = orig.name + '#chunk';
        let sx = 0, sz = 0;
        list.forEach((k, j) => {
          orig.getMatrixAt(k, m4); mesh.setMatrixAt(j, m4);
          sx += a[k * 16 + 12]; sz += a[k * 16 + 14];
          if (orig.instanceColor) { orig.getColorAt(k, c4); mesh.setColorAt(j, c4); }
          if (reflMap) { reflMap.mesh[k] = mesh; reflMap.idx[k] = j; }
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        addChunk(mesh, sx / list.length, sz / list.length, CELL * 0.75);
      }
      if (reflMap) window.__reflMap = reflMap;
    } else {
      const g = orig.geometry;
      perfBytesBefore += geoBytes(g);
      const idx = g.index ? g.index.array : null;
      const triCount = (idx ? idx.length : posAttr.count) / 3;
      const bins = new Map();
      for (let t = 0; t < triCount; t++) {
        let cx = 0, cz = 0;
        for (let j = 0; j < 3; j++) {
          const vi = idx ? idx[t * 3 + j] : t * 3 + j;
          cx += posAttr.getX(vi); cz += posAttr.getZ(vi);
        }
        const key = Math.floor(cx / 3 / CELL) + ':' + Math.floor(cz / 3 / CELL);
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(t);
      }
      for (const tris of bins.values()) {
        const remap = new Map(), verts = [], outIdx = [];
        for (const t of tris) for (let j = 0; j < 3; j++) {
          const vi = idx ? idx[t * 3 + j] : t * 3 + j;
          if (!remap.has(vi)) { remap.set(vi, verts.length); verts.push(vi); }
          outIdx.push(remap.get(vi));
        }
        // quantization frame for this chunk
        let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        for (const vi of verts) for (let ax = 0; ax < 3; ax++) {
          const val = posAttr.getComponent(vi, ax);
          if (val < mn[ax]) mn[ax] = val; if (val > mx[ax]) mx[ax] = val;
        }
        const step = mn.map((v, ax) => Math.max(1e-6, (mx[ax] - v) / 65534));
        const out = new THREE.BufferGeometry();
        const qpos = new Uint16Array(verts.length * 3);
        verts.forEach((vi, j) => { for (let ax = 0; ax < 3; ax++)
          qpos[j * 3 + ax] = Math.round((posAttr.getComponent(vi, ax) - mn[ax]) / step[ax]); });
        out.setAttribute('position', new THREE.BufferAttribute(qpos, 3));
        for (const name in g.attributes) {
          if (name === 'position') continue;
          const at = g.attributes[name], n = at.itemSize;
          if (name === 'normal') {
            const arr = new Int8Array(verts.length * 3);
            verts.forEach((vi, j) => { for (let ax = 0; ax < 3; ax++)
              arr[j * 3 + ax] = Math.max(-127, Math.min(127, Math.round(at.getComponent(vi, ax) * 127))); });
            out.setAttribute(name, new THREE.BufferAttribute(arr, 3, true));
          } else if (name === 'color') {
            const arr = new Uint8Array(verts.length * n);
            verts.forEach((vi, j) => { for (let ax = 0; ax < n; ax++)
              arr[j * n + ax] = Math.max(0, Math.min(255, Math.round(at.getComponent(vi, ax) * 255))); });
            out.setAttribute(name, new THREE.BufferAttribute(arr, n, true));
          } else {
            const arr = new Float32Array(verts.length * n);
            verts.forEach((vi, j) => { for (let ax = 0; ax < n; ax++)
              arr[j * n + ax] = at.getComponent(vi, ax); });
            out.setAttribute(name, new THREE.BufferAttribute(arr, n));
          }
        }
        out.setIndex(outIdx);
        out.computeBoundingSphere();
        perfBytesAfter += geoBytes(out);
        const mesh = new THREE.Mesh(out, orig.material);
        mesh.name = orig.name + '#chunk';
        mesh.position.set(mn[0] + orig.position.x, mn[1] + orig.position.y, mn[2] + orig.position.z);
        mesh.scale.set(step[0], step[1], step[2]);
        addChunk(mesh, (mn[0] + mx[0]) / 2, (mn[2] + mx[2]) / 2,
          Math.hypot(mx[0] - mn[0], mx[2] - mn[2]) / 2);
      }
    }
    scene.remove(orig); scene.add(grp);
    if (window.__v2Eco) window.__v2Eco = window.__v2Eco.map(o => o === orig ? grp : o);
    if (orig === foamMesh) foamMesh = grp;
    if (orig === reflMesh) reflMesh = grp;
  }
  window.__game.perf = () => ({ chunks: perfChunks.length, viewDist,
    visibleChunks: perfChunks.filter(c => c.o.visible).length,
    geoBytesBefore: perfBytesBefore, geoBytesAfter: perfBytesAfter,
    calls: renderer.info.render.calls, triangles: renderer.info.render.triangles });
}

// ---------- main loop ----------
const MAX_SPEED = 58; // game m/s at 1:20 scale
let last = null, camInit = false, camLookInit = false, hudTick = 0;
const camLook = new THREE.Vector3();
const skyMesh = scene.getObjectByName('sky'), sunDisc = scene.getObjectByName('sunDisc'),
      sunGlow = scene.getObjectByName('sunGlow'), seaMesh = scene.getObjectByName('sea'),
      starsMesh = scene.getObjectByName('stars'), moonMesh = scene.getObjectByName('moon');
function frame(now) {
  requestAnimationFrame(frame);
  const dt = last === null ? 0.016 : Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  stepAutoQuality(dt); // adaptive quality: measured FPS, hysteresis, no oscillation
  const f = frameAt(state.s);
  if (state.playing && !state.finished && !photo.active && !missionDoneOpen && !workshopOpen) {
    stepEnvironment(dt, f);
    updatePassengers(dt);
    stepFuel(dt);
    if (!state.resting) state.time += dt;   // rest areas pause the clock
    const steerIn = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    // steering input smoothed (attack slower than release = no snap)
    const steerRate = steerIn !== 0 ? 5.2 : 8.5;
    state.steer += (steerIn - state.steer) * Math.min(1, dt * steerRate);
    // --- surface by |lat|: asphalt <=6.2, edge/shoulder 6.2-9.4, sand >9.4
    // (road ribbon half-width is 7, gravel shoulder ends 9.4, posts at 8.6)
    const alat = Math.abs(state.lat);
    const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const sandF = sstep(7.2, 10.5, alat);            // 0 asphalt -> 1 deep sand
    const shoulderF = sstep(6.0, 7.2, alat) * (1 - sandF);
    const grip = (1 - 0.30 * sandF - 0.12 * shoulderF) * (1 + 0.05 * upLvl('tyres'));
    state.surface = sandF > 0.55 ? 'sand' : (alat > 6.2 ? 'shoulder' : 'asphalt');
    const offroad = alat > 7;
    if (state.surface !== drive.prevSurface) {
      if (drive.prevSurface === 'asphalt' && Math.abs(state.speed) > 12) buzz(18);
      drive.prevSurface = state.surface;
    }
    // --- longitudinal: tapered engine, gradual brake, slope, surface drag
    const slope = (frameAt(state.s + state.dir * 40).y - f.y) / 40; // grade along travel
    let aTarget = 0;
    const spdAbs = Math.abs(state.speed), spdSign = Math.sign(state.speed);
    // weight: pedals ramp (gas slower than brake) and answer on a curve,
    // not linearly — soft first bite, full force only when held down
    drive.pedal += ((input.gas ? 1 : 0) - drive.pedal) * Math.min(1, dt * (input.gas ? 2.6 : 6));
    drive.brakePedal += ((input.brake ? 1 : 0) - drive.brakePedal) * Math.min(1, dt * (input.brake ? 7 : 8));
    const gasCurve = drive.pedal * drive.pedal * (3 - 2 * drive.pedal);       // smoothstep
    const brakeCurve = 1 - (1 - drive.brakePedal) * (1 - drive.brakePedal);   // early bite
    // gears: upshift cuts torque briefly and RPM falls (heard + shown in HUD)
    const gearNow = GEAR_TOPS.findIndex(t => spdAbs < t) + 1 || 6;
    if (gearNow !== drive.gear) {
      if (input.gas && spdAbs > 3 && !photo.active) { drive.shiftT = gearNow > drive.gear ? 0.3 : 0.18; drive.shifts++; }
      drive.gear = gearNow;
    }
    drive.shiftT = Math.max(0, drive.shiftT - dt);
    const gearLo = drive.gear > 1 ? GEAR_TOPS[drive.gear - 2] : 0;
    const gearHi = GEAR_TOPS[drive.gear - 1];
    const rpmF = Math.max(0, Math.min(1, (spdAbs - gearLo) / Math.max(4, Math.min(gearHi, 58) - gearLo)));
    const rpmTarget = state.speed < -0.3 ? 1400 + spdAbs * 220
      : 900 + rpmF * 4300 * (0.35 + 0.65 * gasCurve) - (drive.shiftT > 0 ? 1500 * (drive.shiftT / 0.3) : 0);
    drive.rpm += (Math.max(850, rpmTarget) - drive.rpm) * Math.min(1, dt * 7);
    const shiftCut = drive.shiftT > 0 ? 0.22 : 1;
    if (input.gas && state.speed >= -0.3) aTarget += 13.5 * CARGO[cargoKind].accel * (1 + 0.07 * upLvl('engine'))
      * (1 - Math.min(0.62, Math.max(0, state.speed) / maxSpeed() * 0.62))
      * (1 - env.storm * 0.22 * Math.pow(0.75, upLvl('tyres'))) * (1 - 0.45 * sandF)
      * (0.12 + 0.88 * gasCurve) * shiftCut;
    else if (input.gas) aTarget += 16 * (0.3 + 0.7 * gasCurve);      // gas brakes reverse, then drives
    else if (state.speed > 0.3) aTarget -= 2.2 + state.speed * 0.045; // engine braking + aero
    else if (state.speed < -0.3) aTarget -= state.speed * 0.9;       // coast back to stop
    // V2.1 reverse: holding brake past a stop reverses (max ~6 m/s = 22 km/h)
    if (input.brake) aTarget -= (state.speed > 0.4 ? 24 * (0.55 + 0.45 * grip) : 12 * grip)
      * (0.25 + 0.75 * brakeCurve); // reverse must overcome sand
    // launch wheelspin: full pedal from near-stop spins the rear tyres briefly
    const spinT = (input.gas && gasCurve > 0.72 && spdAbs < 7 && state.surface === 'asphalt') ? 1 : 0;
    drive.wheelspin += (spinT - drive.wheelspin) * Math.min(1, dt * (spinT ? 5 : 3));
    if (spdAbs > 0.3 || input.gas || input.brake) aTarget -= slope * 22;
    aTarget -= spdSign * sandF * (3.5 * Math.min(1, spdAbs / 2.5) + spdAbs * 0.55) * Math.pow(0.78, upLvl('tyres')); // sand drag, no static lock
    aTarget -= shoulderF * state.speed * 0.115; // gravel edge drags harder now
    const deepF = Math.max(0, alat - 13) / 10;                       // deep sand: bogging, no wall
    aTarget -= spdSign * Math.min(1.6, deepF) * (2.5 * Math.min(1, spdAbs / 2.5) + spdAbs * 0.5);
    state.accel += (aTarget - state.accel) * Math.min(1, dt * 6);    // jerk limiting
    state.speed += state.accel * dt;
    const sandCap = 18 + 4 * upLvl('tyres');
    const cap = state.fuel <= 0 ? 6 : Math.min(maxSpeed() * (1 - env.storm * 0.16 * Math.pow(0.75, upLvl('tyres'))),
      sandF > 0.4 ? sandCap + (1 - sandF) * 30 : 999);
    if (state.speed > cap) state.speed = Math.max(cap, state.speed - 14 * dt);
    const revCap = sandF > 0.4 ? 4.5 : 6;
    if (state.speed < -revCap) state.speed = Math.min(-revCap, state.speed + 10 * dt);
    state.speed = Math.max(-6, Math.min(maxSpeed(), state.speed));
    // --- lateral: velocity with inertia, speed-proportional steering.
    // Old model: lat += steer*dt*(4+speed*0.34) -> 23.7 m/s sideways at top
    // speed, no inertia, clamp +-26 (19 m past the road edge): that is why
    // the pickup flew off the road. Now max lateral speed ~7 m/s, reached
    // and shed gradually through grip.
    const ahead = frameAt(state.s + state.dir * 90);
    const curve = (ahead.tx * f.tz - ahead.tz * f.tx);
    // V2.1: gentler, speed/surface-proportional (was min(7.2, max(2.9, v*0.24)))
    const latMax = spdAbs < 0.5 ? 0 : Math.min(5.6, Math.max(2.2, spdAbs * 0.16));
    const steerSign = state.speed < -0.3 ? -1 : 1;                  // reversing inverts steering
    let latTarget = state.steer * state.dir * steerSign * latMax * grip;
    if (alat > 13) {                                                 // deep sand: outward fades, inward helped
      const deep = alat - 13;
      latTarget *= Math.sign(latTarget) === Math.sign(state.lat)
        ? 1 / (1 + deep * 0.10) : 1 + Math.min(0.35, deep * 0.03);
    }
    // centrifugal drift, recoverable: capped below max steering authority
    // (5.6 m/s) — uncapped it reached ~6.1 m/s at 40 m/s on the sharpest
    // curve and ~11.5 at 55, so even full counter-steer could not hold the
    // road (persistent self-test 2027-01-01, K2-K5).
    const centrif = Math.max(-3.4, Math.min(3.4,
      curve * state.speed * state.speed * 0.0038 * Math.pow(0.85, upLvl('tyres'))));
    latTarget -= centrif * state.dir;
    if (env.storm > 0.05 && state.speed > 3)
      latTarget += Math.sin(now / 620) * env.storm * Math.pow(0.75, upLvl('tyres')) * (0.5 + state.speed * 0.012) * state.dir;
    // light rear slip: hard steering at speed on asphalt steps the tail out;
    // it scrubs a little speed, corrects itself when steering eases, and
    // counter-steering kills it faster — feel, not punishment
    const driftT = (state.surface === 'asphalt' && state.speed > 24)
      ? Math.sign(state.steer) * Math.min(1, (state.speed - 24) / 17) *
        Math.min(1, Math.max(0, Math.abs(state.steer) - 0.6) / 0.4) : 0;
    const driftRate = Math.abs(driftT) > Math.abs(drive.drift) ? 2.1 : 3.6;
    drive.drift += (driftT - drive.drift) * Math.min(1, dt * driftRate);
    if (Math.abs(drive.drift) < 0.01) drive.drift = 0;
    latTarget -= drive.drift * state.dir * 1.5;                       // tail steps out, nose stays in
    if (drive.drift) state.speed -= Math.sign(state.speed) * Math.abs(drive.drift) * dt * 1.1;
    const latRate = 1.8 + 2.6 * grip;                                 // grip = how fast tyres answer
    state.latVel += (latTarget - state.latVel) * Math.min(1, dt * latRate);
    state.slip = spdAbs > 4 ? Math.abs(state.latVel) / spdAbs : 0;
    state.lat += state.latVel * dt;
    // --- boundaries: visible guardrail on sea side only. V2.1 removed the
    // invisible sand wall (hard clamp at 14 m): deep sand now bogs the car
    // down gradually (drag + cap + outward steering fade) and reverse or
    // steering back always works; nothing teleports or bounces in sand.
    const railSide = Math.sign(state.lat) === f.west && f.zone !== 'desert';
    if (railSide && Math.abs(state.lat) > 7.9) {
      const hit = Math.abs(state.latVel);
      state.lat = Math.sign(state.lat) * 7.9;
      state.latVel *= -0.22;
      if (hit > 1.2 && state.time - state.barrierAt > 1.2) {
        state.barrierAt = state.time;
        state.speed *= 0.82; crashSound(); buzz([28, 45, 28]);
        damageMission(4, 'الاحتكاك بالحاجز يهز الحمولة');
        showMsg('حاجز الطريق — عد إلى مسارك');
      } else if (hit > 0.4) state.speed *= (1 - 0.25 * dt);
    } else if (alat > 15 && state.time - state.barrierAt > 4) {
      state.barrierAt = state.time;
      showMsg('رمل عميق — خفف، وجّه نحو الطريق أو ارجع بالفرامل');
    }
    state.s += state.dir * state.speed * dt;
    // traffic collision with positional separation (persistent self-test
    // 2027-01-01: the old speed-only response let the pickup ghost through
    // a truck's side at equal speed, pen 2.18 m, and interpenetrate
    // head-on; reversing into a vehicle behind did nothing).
    for (const t of traffic) {
      if (!t.active) continue;
      const ds = (t.s - state.s) * state.dir;      // + traffic ahead of player
      const dlat = t.lat - state.lat;
      const penS = (t.length + 5.2) / 2 - Math.abs(ds);
      const penL = (t.width + 1.9) / 2 - Math.abs(dlat);
      if (penS <= 0 || penL <= 0) continue;
      const tVel = t.td * state.dir * t.speed;     // traffic velocity in player axis
      const closing = (state.speed - tVel) * Math.sign(ds || 1);
      if (penL < penS) {
        // side scrape: push the pickup out sideways, scrub a little speed;
        // it now slides along the vehicle instead of driving inside it
        const away = -Math.sign(dlat || 1);
        state.lat += away * penL;
        state.latVel = away * Math.max(Math.abs(state.latVel) * 0.35, 0.9);
        if (Math.abs(state.speed) > 34 && penL > 0.85) startRollover(away, Math.abs(state.speed));
        state.speed -= Math.sign(state.speed) * Math.min(Math.abs(state.speed), 3 * dt);
        if (state.time - (state.crashAt || -9) > 0.8 && Math.abs(state.speed) > 4) {
          state.crashAt = state.time;
          damageMission(2, 'احتكاك جانبي يهز الحمولة');
          crashSound(); buzz(30); showMsg('احتكاك جانبي — ابتعد عن المركبة');
        }
      } else {
        // longitudinal: rear-end, head-on, or reversing into one behind.
        // Separate along the road and cap speed at the other's velocity so
        // the pickup cannot push through or stay embedded.
        state.s -= state.dir * Math.sign(ds || 1) * penS;
        if (closing > 0) {
          if (t.td !== state.dir) {                // head-on
            state.speed = Math.min(state.speed * 0.3, Math.max(0, tVel + 2));
            state.latVel += -Math.sign(dlat || -1) * 1.6;
          } else if (ds > 0) {                     // rear-end ahead
            state.speed = Math.min(state.speed, Math.max(0, tVel * 0.92));
          } else {                                 // reversing into one behind
            state.speed = Math.max(state.speed, Math.min(0, tVel - 0.5));
          }
        }
        if (closing > 15 && Math.abs(state.speed) > 17) startRollover(-Math.sign(dlat || 1), closing);
        if (closing > 2.5 && state.time - (state.crashAt || -9) > 0.8) {
          state.crashAt = state.time;
          damageMission(t.td !== state.dir ? 9
            : 3 + Math.min(7, closing * 0.35),
            t.td !== state.dir ? 'اصطدام مقابل يهز الحمولة' : 'اصطدام يهز الحمولة');
          crashSound(); buzz(t.td !== state.dir ? [40, 50, 40] : 35);
          showMsg(t.td !== state.dir ? 'اصطدام مقابل — ابقَ في مسارك الأيمن'
            : 'اصطدام — خفف السرعة واترك مسافة');
        }
      }
    }
    // near miss: a vehicle flashes past close alongside at speed
    for (const t of traffic) {
      if (!t.active || Math.abs(state.speed) < 15) continue;
      const ds = Math.abs(t.s - state.s), gapLat = Math.abs(t.lat - state.lat);
      if (ds < 4.5 && gapLat > (t.width + 1.9) / 2 && gapLat < (t.width + 1.9) / 2 + 1.7 &&
          state.time - drive.nearMissAt > 6) {
        drive.nearMissAt = state.time; buzz(15);
      }
    }
    if (offroad && Math.abs(state.speed) > 24) damageMission(dt * 2.2, 'الخروج العنيف عن الطريق يتلف الحمولة');
    stepMission(dt);
    // coins
    for (const c of coins) {
      if (!c.taken && Math.abs(c.s - state.s) < 7 && Math.abs(c.lat - state.lat) < 2.6) {
        c.taken = true; c.mesh.visible = false; state.coins++; awardPhotoPoint();
        beep(880, 0.14); setTimeout(() => beep(1318, 0.18, 'sine', 0.1), 90);
        showMsg('نقطة تصوير +' + state.coins + ' — زر الكاميرا لالتقاط بطاقة من هنا');
      }
    }
    // finish
    if (!missionDoneOpen && ((state.dir > 0 && state.s >= segToM() - 80) || (state.dir < 0 && state.s <= segFromM() + 80))) {
      state.finished = true; state.speed = 0;
      if (!bestTime || state.time < bestTime) {
        bestTime = state.time; localStorage.setItem(bestKey(), String(bestTime));
      }
      addRecord('trip', state.time);
      onTripProgress();
      const dest = state.dir > 0 ? seg().toName : seg().fromName;
      showMsg('وصلت ' + dest + ' في ' + fmtTime(state.time) + ' — اضغط الاتجاه المعاكس في القائمة لرحلة العودة');
      beep(659, 0.2); setTimeout(() => beep(988, 0.32), 170);
      setTimeout(() => { document.getElementById('start').style.display = 'grid'; state.playing = false; }, 2600);
    }
    state.s = Math.max(segFromM() + 30, Math.min(segToM() - 30, state.s));
  }
  // traffic movement (two-way, smarter; frozen in photo mode)
  const tdt = photo.active ? 0 : dt;
  if (tdt > 0) stepTraffic(tdt);
  for (const g of serviceGroups) g.grp.visible = Math.abs(g.s - state.s) < viewDist + 300;
  for (const g of distCullGroups) g.grp.visible = Math.abs(g.s - state.s) < viewDist + 300;
  stepPerfChunks();
  for (const c of coins) {
    c.mesh.visible = !c.taken && Math.abs(c.s - state.s) < 1800;
    if (c.mesh.visible) {
      placeOnRoad(c.mesh, c.s, c.lat, state.dir, 1.7 + Math.sin(now / 320 + c.s) * 0.25);
      c.mesh.rotation.y += tdt * 2.2;
    }
  }
  // player + camera
  const pf = placeOnRoad(player, state.s, state.lat, state.dir);
  // suspension spring: roughness by surface, bump impulses with distance
  const motionF = reducedMotion.matches ? 0.45 : 1;                 // gentler body motion on request
  const rough = (state.surface === 'sand' ? 1.15 : state.surface === 'shoulder' ? 0.78 : 0.12) * motionF;
  const bump = Math.sin(state.s * 0.9) * 0.5 + Math.sin(state.s * 2.7 + 1.3) * 0.5;
  // rumble strip on the edge line + gravel shake: fast small jitter by surface
  const alatNow = Math.abs(state.lat);
  const rumbleF = photo.active ? 0 : Math.min(1, Math.abs(state.speed) / 20) * motionF *
    ((alatNow > 6.1 && alatNow < 7.5) ? 0.55 : state.surface === 'shoulder' ? 0.8 :
     state.surface === 'sand' ? 1 : 0);
  drive.jitter = Math.sin(now / 31) * 0.5 + Math.sin(now / 17 + 1.7) * 0.5;
  const suspTarget = photo.active ? 0 : bump * rough * Math.min(1, Math.abs(state.speed) / 22) * 0.085
    + drive.jitter * rumbleF * 0.028;
  state.suspVel += ((suspTarget - state.susp) * 90 - state.suspVel * 11) * dt;
  const bumpImp = photo.active ? 0 : stepBumps();
  if (bumpImp) state.suspVel += bumpImp * 1.15 * motionF;
  state.susp += state.suspVel * dt;
  const cargoF = cargoKind === 'empty' ? 0.55 : 1;                  // loaded = more body motion
  const spdF = Math.min(1, Math.abs(state.speed) / 28);             // turn response grows with speed
  // body roll: leans out of the turn, from lateral velocity + steering effort
  const rollT = photo.active ? 0 : THREE.MathUtils.clamp(
      -(state.latVel * 0.016 + state.steer * state.dir * spdF * 0.045) * cargoF * motionF, -0.115, 0.115)
    + Math.sin(now / 95) * env.storm * 0.01 * motionF
    - drive.drift * 0.032 * motionF + drive.jitter * rumbleF * 0.012;
  // pitch: nose rises under power, dives under braking
  const pitchT = (photo.active ? 0 : THREE.MathUtils.clamp(-state.accel * 0.0048 * cargoF * motionF, -0.07, 0.075))
    + bumpImp * 0.02 * motionF;
  // yaw: nose points into the turn (slip angle), smoothed, speed-scaled
  const yawT = photo.active ? 0 : THREE.MathUtils.clamp(
    (state.latVel * state.dir * 0.02 +
     state.steer * Math.max(-1, Math.min(1, state.speed / 28)) * 0.06 +
     drive.drift * 0.17) * motionF, -0.3, 0.3);
  state.roll += (rollT - state.roll) * Math.min(1, dt * 6);
  state.pitch += (pitchT - state.pitch) * Math.min(1, dt * 5);
  state.yaw += (yawT - state.yaw) * Math.min(1, dt * 5);
  player.position.y += state.susp - Math.min(0.18, Math.max(0, Math.abs(state.lat) - 9.4) * 0.012); // sink in deep sand
  const rollAngle = stepRollover(dt);
  if (rollover.active) player.position.y += Math.abs(Math.sin(rollAngle)) * 0.85;
  player.rotateY(state.yaw); // slip yaw into the turn
  player.rotateZ(state.roll * state.dir + rollAngle);
  player.rotateX(state.pitch * state.dir);
  // cargo lags the body slightly, clamped inside the bed (never clips out)
  for (const grp of Object.values(cargoGroups)) if (grp.visible) {
    grp.rotation.z += ((-state.roll * 0.55) - grp.rotation.z) * Math.min(1, dt * 3.2);
    grp.rotation.x += ((-state.pitch * 0.6 + state.susp * 0.35) - grp.rotation.x) * Math.min(1, dt * 3.2);
    grp.position.y = Math.max(-0.015, Math.min(0.05, state.susp * 0.45));
  }
  // front wheels: smoothed visible steer angle, inner wheel turns a touch more
  state.wheelSteer += ((photo.active ? 0 : state.steer * 0.52) - state.wheelSteer) * Math.min(1, dt * 10);
  player.userData.wheels.forEach((w, wi) => {
    w.rotation.x += (photo.active ? 0 : state.speed) * dt / 0.46;   // roll from real speed
    if (wi < 2) {
      const inner = (state.wheelSteer > 0) === (wi === 1);
      w.rotation.y = state.wheelSteer * (inner ? 1.12 : 0.92);
    }
    const wBump = Math.sin(state.s * 0.9 + (wi < 2 ? 0 : 1.4)) * 0.5 +
                  Math.sin(state.s * 2.7 + 1.3 + (wi < 2 ? 0 : 2.1)) * 0.5;
    w.position.y = 0.46 + (photo.active ? 0 : wBump * rough * 0.03 * ((wi % 2) ? 1 : -1) * Math.min(1, Math.abs(state.speed) / 20));
  });
  if (photo.active) photoCamera(pf);
  const spF = Math.min(1, Math.abs(state.speed) / maxSpeed());
  const camBack = 13.5 + spF * 4.5, camUp = 5.9 + spF * 1.1;
  // orbit damping + gradual auto-return behind the pickup after release
  if (!photo.active) {
    if (!camOrbit.dragging && (camOrbit.yawT !== 0 || camOrbit.pitchT !== 0)) {
      const waitMs = camOrbit.fastReset ? 0 : (reducedMotion.matches ? 2200 : 1400);
      if (now - camOrbit.lastRelease > waitMs) {
        const rate = camOrbit.fastReset ? 5.5
          : (reducedMotion.matches ? 0.55 : 1.05) * (0.8 + spF * 0.7);
        const k = Math.exp(-dt * rate);
        camOrbit.yawT *= k; camOrbit.pitchT *= k;
        if (Math.abs(camOrbit.yawT) < 0.002 && Math.abs(camOrbit.pitchT) < 0.002) {
          camOrbit.yawT = 0; camOrbit.pitchT = 0; camOrbit.fastReset = false;
        }
      }
    }
    const chase = 1 - Math.exp(-dt * (camOrbit.dragging ? 9 : 6.5));
    camOrbit.yaw += (camOrbit.yawT - camOrbit.yaw) * chase;
    camOrbit.pitch += (camOrbit.pitchT - camOrbit.pitch) * chase;
  }
  const lookF = frameAt(state.s + state.dir * (34 + Math.max(0, state.speed) * 1.15)); // see the curve coming
  {
    // orbit around the pickup at chase distance; yaw/pitch 0 = old chase view
    const dist = Math.hypot(camBack, camUp);
    const elev = Math.atan2(camUp, camBack) + camOrbit.pitch;
    const distH = Math.cos(elev) * dist, height = Math.sin(elev) * dist;
    const fx = pf.tx * state.dir, fz = pf.tz * state.dir;           // pickup forward
    const rx = pf.nx * state.dir, rz = pf.nz * state.dir;           // pickup right
    const cy = Math.cos(camOrbit.yaw), sy = Math.sin(camOrbit.yaw);
    V.set(player.position.x + (-fx * cy + rx * sy) * distH - pf.nx * state.lat * 0.28 * cy,
          pf.y + height,
          player.position.z + (-fz * cy + rz * sy) * distH - pf.nz * state.lat * 0.28 * cy);
  }
  if (!photo.active) {
    const orbiting = camOrbit.dragging || Math.abs(camOrbit.yaw) > 0.02 || Math.abs(camOrbit.pitch) > 0.02;
    if (!camInit || camera.position.distanceTo(V) > 45) { camera.position.copy(V); camInit = true; }
    else camera.position.lerp(V, 1 - Math.exp(-dt * (orbiting ? 16 : 4.6))); // smooth, no shake
    V2.set(lookF.x + lookF.nx * state.lat * 0.55, lookF.y + 2.0, lookF.z + lookF.nz * state.lat * 0.55);
    // while orbiting, gaze shifts from the road ahead onto the pickup itself
    const gaze = Math.max(Math.min(1, Math.abs(camOrbit.yaw) / 0.9) * 0.97,
                          Math.min(1, Math.max(0, camOrbit.pitch) / 0.52) * 0.9);
    if (gaze > 0) { V3.set(player.position.x, player.position.y + 1.5, player.position.z); V2.lerp(V3, gaze); }
    if (!camLookInit) { camLook.copy(V2); camLookInit = true; }
    camLook.lerp(V2, 1 - Math.exp(-dt * (orbiting ? 14 : 3.4)));
    camera.lookAt(camLook);
    const fovT = 60 + spF * (reducedMotion.matches ? 2 : 7);
    if (Math.abs(camera.fov - fovT) > 0.05) { camera.fov += (fovT - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix(); }
  }
  // time-of-day + weather drive sky, sun, fog, sea, windows, headlights
  applyEnvironment(pf);
  updateSandStorm(photo.active ? 0 : dt, pf, now);
  updateBeauty(photo.active ? 0 : dt, pf, now);
  updateStreet(photo.active ? 0 : dt, pf, now);
  if (missionMarker && missionMarker.visible) {
    missionMarker.rotation.y += dt * 0.7;
    if (missionBeam) missionBeam.material.opacity = 0.11 + Math.sin(now / 380) * 0.055;
  }
  seaTex.offset.y = (now / 26000) % 1; seaTex.offset.x = Math.sin(now / 9000) * 0.02; // drifting wavelets
  // birds circle above the shore when the stretch is coastal/mixed
  {
    const bp = birdGeo.getAttribute('position');
    const show = pf.zone !== 'desert';
    birds.visible = show;
    if (show) for (let k = 0; k < BIRDS; k++) {
      const a = now / 5200 + k * 0.85, r = 95 + (k % 4) * 34;
      const cx = pf.x + pf.nx * pf.west * 150 + Math.cos(a) * r;
      const cz = pf.z + pf.nz * pf.west * 150 + Math.sin(a) * r;
      const cy = pf.y + 42 + Math.sin(now / 700 + k * 2.1) * 4 + (k % 3) * 7;
      const flap = Math.sin(now / 130 + k * 1.7) * 1.15, wing = 2.6;
      const hx = -Math.sin(a), hz = Math.cos(a);            // heading tangent
      const px = -hz, pz = hx;                              // wing axis
      const o = k * 18;
      bp.array[o] = cx - px * wing; bp.array[o + 1] = cy + flap; bp.array[o + 2] = cz - pz * wing;
      bp.array[o + 3] = cx; bp.array[o + 4] = cy; bp.array[o + 5] = cz;
      bp.array[o + 6] = cx; bp.array[o + 7] = cy; bp.array[o + 8] = cz;
      bp.array[o + 9] = cx + px * wing; bp.array[o + 10] = cy + flap; bp.array[o + 11] = cz + pz * wing;
      bp.array[o + 12] = cx; bp.array[o + 13] = cy; bp.array[o + 14] = cz;
      bp.array[o + 15] = cx - hx * 2.2; bp.array[o + 16] = cy - 0.2; bp.array[o + 17] = cz - hz * 2.2;
    }
    bp.needsUpdate = true;
  }
  // offroad dust
  {
    if (!photo.active && state.surface !== 'asphalt' && Math.abs(state.speed) > 5) {
      const dustN = Math.round((state.surface === 'sand' ? 6 : 4) *
        Math.min(1.4, Math.abs(state.speed) / 22) * (0.35 + 0.65 * streetQ()));
      for (let k = 0; k < dustN; k++) {
        const i = dustIdx = (dustIdx + 1) % DUST_N;
        dustPos[i * 3] = player.position.x - pf.tx * state.dir * 2.4 + (Math.random() - 0.5) * 1.6;
        dustPos[i * 3 + 1] = player.position.y + 0.35;
        dustPos[i * 3 + 2] = player.position.z - pf.tz * state.dir * 2.4 + (Math.random() - 0.5) * 1.6;
        dustVel[i * 3] = -pf.tx * state.dir * (2 + Math.random() * 3);
        dustVel[i * 3 + 1] = 1.1 + Math.random() * 1.6;
        dustVel[i * 3 + 2] = -pf.tz * state.dir * (2 + Math.random() * 3);
        dustLife[i] = 1;
      }
    }
    for (let i = 0; i < DUST_N; i++) {
      if (dustLife[i] <= 0) { dustPos[i * 3 + 1] = -60; continue; }
      dustLife[i] -= dt * 0.55;
      dustPos[i * 3] += dustVel[i * 3] * dt;
      dustPos[i * 3 + 1] += dustVel[i * 3 + 1] * dt;
      dustPos[i * 3 + 2] += dustVel[i * 3 + 2] * dt;
    }
    dustGeo.getAttribute('position').needsUpdate = true;
  }
  stampTracks(pf, photo.active ? 0 : dt);
  stampSkids(pf, photo.active ? 0 : dt);
  updateSmoke(pf, photo.active ? 0 : dt);
  // engine sound
  if (AC && engOsc) {
    const sp = Math.abs(state.speed) / maxSpeed();
    const audible = !muted && state.playing && !photo.active && !workshopOpen;
    // engine follows RPM, so the gear-shift drop is audible
    engOsc.frequency.setTargetAtTime(48 + drive.rpm * 0.03, AC.currentTime, 0.05);
    engFilter.frequency.setTargetAtTime(300 + drive.rpm * 0.16, AC.currentTime, 0.08);
    engGain.gain.setTargetAtTime(audible ? 0.016 + sp * 0.04 + drive.pedal * 0.012 : 0, AC.currentTime, 0.09);
    if (surfGain) { const sf = state.surface === 'sand' ? 1 : state.surface === 'shoulder' ? 0.65 : 0.12;
      surfGain.gain.setTargetAtTime(audible ? sf * Math.min(0.1, Math.abs(state.speed) * 0.0026) : 0, AC.currentTime, 0.12);
      surfFilter.frequency.setTargetAtTime(state.surface === 'sand' ? 240 : 700, AC.currentTime, 0.15); }
    if (windGain) { // wind grows with road speed, storm adds on top
      windGain.gain.setTargetAtTime(audible ? sp * sp * 0.11 + env.storm * 0.16 : 0, AC.currentTime, 0.25);
      if (windFilter) windFilter.frequency.setTargetAtTime(420 + sp * 650 + env.storm * 200, AC.currentTime, 0.3);
    }
    if (tireGain) { // screech only when the tyres are actually sliding
      const slide = Math.max(Math.abs(drive.drift),
        (input.brake && drive.brakePedal > 0.82 && Math.abs(state.speed) > 15) ? 0.6 : 0,
        drive.wheelspin * 0.7);
      tireGain.gain.setTargetAtTime(audible && state.surface === 'asphalt' ? slide * 0.055 : 0, AC.currentTime, 0.07);
      if (tireFilter) tireFilter.frequency.setTargetAtTime(820 + slide * 520, AC.currentTime, 0.1);
    }
    if (seaGain) { // sea wash on coastal/mixed stretches, slow swell
      const seaF = pf.zone === 'coastal' ? 1 : pf.zone === 'both' ? 0.55 : 0;
      seaGain.gain.setTargetAtTime(audible ? seaF * 0.045 * (0.75 + 0.25 * Math.sin(now / 2600)) : 0,
        AC.currentTime, 0.6);
    }
    // rare oncoming horn when a vehicle approaches in the opposite lane
    if (audible && dt > 0 && now / 1000 > drive.hornAt) {
      const oncoming = traffic.some(t => t.active && t.td !== state.dir &&
        (t.s - state.s) * state.dir > 55 && (t.s - state.s) * state.dir < 135);
      if (oncoming && Math.random() < dt * 0.22) {
        hornSound(); drive.hornAt = now / 1000 + 35 + Math.random() * 45;
      }
    }
  }
  // HUD (throttled)
  if ((hudTick++ & 3) === 0) {
    const hintEl = document.getElementById('camHint');
    if (hintEl) {
      if (state.playing && !camOrbit.hintUsed && !camOrbit.hintUntil)
        camOrbit.hintUntil = now + 12000;
      const showHint = state.playing && !photo.active && !camOrbit.hintUsed &&
                       camOrbit.hintUntil && now < camOrbit.hintUntil;
      if (hintEl.classList.contains('show') !== !!showHint)
        hintEl.classList.toggle('show', !!showHint);
    }
    const km = state.s / SCALE;
    const remainKm = state.dir > 0 ? seg().to - km : km - seg().from;
    document.getElementById('speed').textContent = Math.round(speedKmh());
    const gb = document.getElementById('gearBox');
    if (gb) gb.textContent = state.speed < -0.3 ? 'رجوع' :
      'غيار ' + drive.gear + ' · ' + Math.round(drive.rpm / 100) * 100;
    const su = document.getElementById('speedUnit');
    if (su) { const rev = state.speed < -0.3; su.textContent = rev ? 'كم/ساعة · رجوع' : 'كم/ساعة';
      su.style.color = rev ? '#F09B39' : ''; }
    document.getElementById('remain').textContent = remainKm.toFixed(1) + ' كم';
    document.getElementById('dest').textContent = 'إلى ' + (state.dir > 0 ? seg().toName : seg().fromName);
    document.getElementById('coins').textContent = state.coins;
    document.getElementById('time').textContent = fmtTime(state.time);
    document.getElementById('best').textContent = bestTime ? 'الأفضل ' + fmtTime(bestTime) : 'الوقت';
    const fuelPct = Math.round(state.fuel);
    const bar = document.getElementById('fuelBar');
    bar.style.width = fuelPct + '%';
    bar.className = state.fuel < 12 ? 'crit' : state.fuel < 25 ? 'low' : '';
    const nf = nextFuelKm(km);
    document.getElementById('fuelText').textContent =
      'الوقود ' + fuelPct + '%' + (state.refueling ? ' · جارٍ التزود…' :
        nf !== null ? ' · محطة بعد ' + Math.round(nf) + ' كم' : ' · لا محطة قادمة');
    document.getElementById('assistBtn').style.display = state.fuel <= 0.5 ? '' : 'none';
    const wt = document.getElementById('weatherTag');
    wt.textContent = 'الطقس: ' + env.label + (rainEnabled ? ' · مطر اختياري' : '') + (env.storm > 0.34 ? ' · رياح رملية — خفف السرعة'
      : env.storm > 0.1 ? ' · رياح رملية خفيفة' : ' · رياح هادئة');
    wt.classList.toggle('storm', env.storm > 0.34);
    if (mission && mission.status === 'active') {
      const mKm = Math.abs(mission.dest.km - km);
      const left = mission.deadline - mission.elapsed;
      document.getElementById('missionTitle').textContent = 'مهمة توصيل إلى ' + mission.dest.name;
      document.getElementById('missionRoute').textContent =
        missionCargoText(mission) + ' · من ' + mission.origin.name + ' إلى ' + mission.dest.name;
      document.getElementById('missionMeta').textContent =
        'المتبقي ' + mKm.toFixed(1) + ' كم · ' +
        (left >= 0 ? 'المهلة ' + fmtTime(left) : 'تأخرت ' + fmtTime(-left) + ' — الأجر مخفض') +
        ' · الأجر ' + mission.reward + ' درهم';
      document.getElementById('missionIntegrity').textContent =
        'سلامة الحمولة ' + Math.round(mission.integrity) + '٪ · الرصيد ' + missionStats.balance + ' درهم';
      document.getElementById('missionIntegrityBar').style.width = mission.integrity + '%';
      document.getElementById('missionHud').classList.toggle('late', left < 0);
    }
    const a = areaInfo(km);
    document.getElementById('area').textContent =
      a.cur.name + ' — ' + ZONE_AR[pf.zone] +
      (a.next ? ' · التالية ' + a.next.name + ' بعد ' + Math.max(0, Math.round(Math.abs(a.next.km - km))) + ' كم' : ' · نهاية الطريق');
  }
  if (perfEnabled) {
    const rawMs = perfLastRaw ? Math.min(250, now - perfLastRaw) : 16.7;
    perfLastRaw = now;
    perfEmaMs = perfEmaMs * 0.92 + rawMs * 0.08;
    if (now - perfUiT > 500) { perfUiT = now;
      document.getElementById('perfTag').textContent =
        'FPS ' + Math.round(1000 / Math.max(1, perfEmaMs)) + ' · ' + perfEmaMs.toFixed(1) + ' ms · ' +
        QUALITY[qualityLevel].label + (qualitySetting === 'auto' ? ' (تلقائي)' : '') +
        ' · ' + renderer.domElement.width + '×' + renderer.domElement.height +
        ' · PR ' + renderer.getPixelRatio().toFixed(2);
    }
  }
  renderer.render(scene, camera);
}
if (q.has('photo')) { // QA hook: ?demo&km=342&photo=side&card=1
  enterPhoto();
  const v = PHOTO_VIEWS[q.get('photo')];
  if (v) { photo.relYaw = v[0]; photo.pitch = v[1]; photo.dist = v[2]; }
  if (q.has('card')) setTimeout(() => captureCard(), 900);
}
document.getElementById('loading').style.display = 'none';
requestAnimationFrame(frame);
