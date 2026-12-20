// بين الرمل والبحر (SAND & SEA ROAD) — Guelmim -> Tarfaya -> Laayoune driving game.
// Route geometry: OSRM over OpenStreetMap (ODbL). Elevation: Open-Meteo.
// Engine: Three.js (MIT, vendor/THREE-LICENSE.txt). Scale: 1 game km = 20 real km.
import * as THREE from './vendor/three.module.min.js';

const GAME_NAME = 'بين الرمل والبحر'; // SAND & SEA ROAD — approved name
document.getElementById('gameName').textContent = GAME_NAME;
document.getElementById('cardName').textContent = GAME_NAME;
document.title = GAME_NAME + ' — طريق كلميم – طرفاية – العيون | SAND & SEA ROAD';

const DATA = window.ROUTE_DATA;
const PTS = DATA.points;            // [lon, lat, realKm, elevM, zone, coastKm]
const STATIONS = DATA.stations;     // {name, lat, lon, km, off_km}
const TOTAL_KM = DATA.meta.distance_km;
const SCALE = 50;                   // game metres per real km (1:20)
const TOTAL_M = TOTAL_KM * SCALE;
const ZONE_AR = { desert: 'منطقة صحراوية', coastal: 'منطقة ساحلية', both: 'منطقة صحراوية-ساحلية' };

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
const renderer = new THREE.WebGLRenderer({ antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('scene').appendChild(renderer.domElement);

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
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 1.5; sun.shadow.radius = 4;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xffe3c0, 0x8a5a33, 0.95));
// sky dome gradient + sun disc (west)
{
  const skyGeo = new THREE.SphereGeometry(4200, 24, 12);
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; void main(){ vec3 d=normalize(vP); float h=d.y;'
      + ' vec3 c=mix(vec3(1.0,0.62,0.34),vec3(0.93,0.47,0.42),smoothstep(0.0,0.18,h));'
      + ' c=mix(c,vec3(0.42,0.27,0.48),smoothstep(0.14,0.62,h));'
      + ' c=mix(vec3(0.82,0.52,0.34),c,smoothstep(-0.08,0.015,h));'
      + ' float s=max(dot(d,normalize(vec3(-0.93,0.13,0.28))),0.0);'
      + ' c+=vec3(1.0,0.55,0.22)*pow(s,18.0)*0.38+vec3(1.0,0.78,0.45)*pow(s,160.0)*1.1;'
      + ' gl_FragColor=vec4(c,1.0); }' });
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.name = 'sky'; scene.add(sky);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(190, 32),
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
  glow.scale.set(1050, 1050, 1); glow.name = 'sunGlow'; scene.add(glow);
}

// ---------- procedural canvas textures (generated, zero download) ----------
function makeTex(size, draw, rx, ry) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1);
  t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const grain = (g, size, n, cols, aMax) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[i % cols.length];
    g.globalAlpha = 0.12 + Math.random() * aMax;
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2.4, 1 + Math.random() * 2.4);
  }
  g.globalAlpha = 1;
};
const asphaltTex = makeTex(256, (g, z) => {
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
}, 1, 1);
const sandTex = makeTex(256, (g, z) => {
  g.fillStyle = '#e7ba7d'; g.fillRect(0, 0, z, z);
  for (let y = 0; y < z; y += 7) {                                // wind ripples
    g.strokeStyle = (y / 7) % 2 ? 'rgba(190,138,80,0.5)' : 'rgba(255,226,170,0.55)';
    g.lineWidth = 2.4; g.beginPath();
    for (let x = 0; x <= z; x += 8) g.lineTo(x, y + Math.sin(x * 0.09 + y) * 2.6);
    g.stroke();
  }
  grain(g, z, 2600, ['#d69a5b', '#f4d29a', '#c98d52'], 0.4);
}, 1, 1);
const rockTex = makeTex(128, (g, z) => {
  g.fillStyle = '#9a7a56'; g.fillRect(0, 0, z, z);
  for (let i = 0; i < 46; i++) {
    g.fillStyle = ['#7d5f3e', '#b08c60', '#8a6a48', '#c2a071'][i % 4];
    g.globalAlpha = 0.35 + Math.random() * 0.4;
    g.beginPath(); g.ellipse(Math.random() * z, Math.random() * z, 6 + Math.random() * 22, 4 + Math.random() * 13, Math.random() * 3, 0, 7); g.fill();
  }
  g.globalAlpha = 1; grain(g, z, 900, ['#6e5236', '#cbb086'], 0.45);
});
const seaTex = makeTex(256, (g, z) => {
  g.fillStyle = '#2b8b9e'; g.fillRect(0, 0, z, z);
  for (let i = 0; i < 90; i++) {                                  // wavelets + sun glitter
    const y = Math.random() * z, x = Math.random() * z, len = 14 + Math.random() * 52;
    g.strokeStyle = i % 3 ? 'rgba(190,235,240,0.5)' : 'rgba(255,205,140,0.75)';
    g.lineWidth = 1.6 + Math.random() * 1.8;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + len / 2, y - 3 - Math.random() * 4, x + len, y); g.stroke();
  }
}, 3, 1);
const treadTex = makeTex(128, (g, z) => {
  g.fillStyle = '#17181a'; g.fillRect(0, 0, z, z);
  g.fillStyle = '#26282c';
  for (let x = 0; x < z; x += 16) { g.save(); g.translate(x, 0); g.transform(1, 0.35, 0, 1, 0, 0); g.fillRect(0, -20, 8, z + 40); g.restore(); }
}, 6, 1);

// ---------- ribbon builder ----------
function ribbon(offsets, yFn, colorFn, skipFn) {
  const pos = [], col = [], uv = [], idx = []; let vi = 0;
  const c = new THREE.Color();
  for (let i = 0; i < route.length; i++) {
    const p = route[i];
    for (const off of offsets) {
      pos.push(p.x + p.nx * off, yFn(p, off, i), p.z + p.nz * off);
      colorFn(p, off, i, c); col.push(c.r, c.g, c.b);
      uv.push(off / 13, i * 1.9);
    }
    if (i > 0 && !(skipFn && skipFn(route[i - 1], p))) {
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

// terrain: cross-section strips, dunes inland, shore toward sea
{
  const offs = [-190, -130, -82, -48, -26, -14, -8.5, 8.5, 14, 26, 48, 82, 130, 190];
  const sand = new THREE.Color(0xe3b273), sand2 = new THREE.Color(0xd69a5b),
        rock = new THREE.Color(0xa97c50), wet = new THREE.Color(0xc9a06b), scrub = new THREE.Color(0xb7a05e);
  const geo = ribbon(offs,
    (p, off, i) => {
      const d = Math.abs(off), westSide = Math.sign(off) === p.west;
      let y = p.y - 1.4;
      if (d > 12) {
        const dune = Math.sin(i * 0.55 + off * 0.045) * 0.5 + Math.sin(i * 0.13 - off * 0.02) * 0.5;
        y += Math.min(19, (d - 12) * 0.06) * (0.55 + 0.45 * dune) * (westSide && p.zone !== 'desert' ? 0.25 : 1);
        if (westSide && p.zone === 'coastal') y = Math.min(y, p.y - 1 - (d - 12) * 0.05);
        if (westSide && p.zone !== 'desert' && d > 90) y = Math.min(y, 0.6);
      }
      return y;
    },
    (p, off, i, c) => {
      const d = Math.abs(off), westSide = Math.sign(off) === p.west;
      c.copy(sand).lerp(sand2, (Math.sin(i * 0.7 + off) * 0.5 + 0.5) * 0.7);
      if (p.y > 34) c.lerp(rock, Math.min(0.75, (p.y - 34) / 60));            // rocky heights near Guelmim
      if (westSide && p.zone === 'coastal' && d > 26) c.lerp(wet, 0.65);      // shore
      if (p.zone === 'both' && d > 30 && d < 170) c.lerp(scrub, 0.28);        // sparse scrub
    });
  const terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: sandTex }));
  terrain.receiveShadow = true; scene.add(terrain);
}
// sea on the west side of coastal / mixed stretches
{
  const geo = ribbon([22, 80, 200, 430],
    () => 1.1,
    (p, off, i, c) => c.set(p.zone === 'coastal' ? 0x9fd4dc : 0xb7dde2).lerp(new THREE.Color(0xf6b26b), Math.min(0.22, off / 3200)),
    (a, b) => a.zone === 'desert' && b.zone === 'desert');
  // offsets above are signed along normal; flip to west per-point by rebuilding with west sign baked:
  const pos = geo.getAttribute('position');
  for (let i = 0; i < route.length; i++) {
    const p = route[i];
    let wx = 0, wz = 0; // smoothed west direction (no flips at heading changes)
    for (let j = Math.max(0, i - 8); j <= Math.min(route.length - 1, i + 8); j++) {
      wx += route[j].nx * route[j].west; wz += route[j].nz * route[j].west;
    }
    const wl = Math.hypot(wx, wz) || 1; wx /= wl; wz /= wl;
    [22, 80, 200, 430].forEach((off, k) => {
      pos.setXYZ(i * 4 + k, p.x + wx * off, 1.1, p.z + wz * off);
    });
  }
  geo.computeVertexNormals();
  const sea = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, map: seaTex,
    transparent: true, opacity: 0.95, shininess: 160, specular: 0xffc98a }));
  sea.name = 'sea'; scene.add(sea);
}
// road + edge lines + centre dashes
{
  const road = new THREE.Mesh(
    ribbon([-7, 7], p => p.y + 0.12, (p, off, i, c) => c.set(i % 2 ? 0xb9b9bc : 0xc4c4c7)),
    new THREE.MeshLambertMaterial({ vertexColors: true, map: asphaltTex }));
  road.receiveShadow = true; scene.add(road);
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(
      ribbon([side * 6.35, side * 6.95], p => p.y + 0.2,
        (p, off, i, c) => c.set(Math.floor(i / 2) % 2 ? 0xfcf6ea : 0xc0392b)), vcol());
    scene.add(edge);
  }
  const dashGeo = new THREE.PlaneGeometry(0.32, 6);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf09b39 });
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, Math.floor(route.length / 2));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  let di = 0;
  for (let i = 0; i < route.length - 1; i += 2) {
    const p = route[i];
    e.set(-Math.PI / 2, 0, Math.atan2(p.tx, p.tz) + Math.PI); q.setFromEuler(e);
    v.set(p.x, p.y + 0.22, p.z); m.compose(v, q, sc); dashes.setMatrixAt(di++, m);
  }
  dashes.count = di; scene.add(dashes);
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
  scene.add(rail);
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
  scene.add(posts);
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
function groundY(p, off) {
  const d = Math.abs(off), westSide = Math.sign(off) === p.west;
  let y = p.y - 1.4;
  if (d > 12) y += Math.min(19, (d - 12) * 0.06) * 0.6 * (westSide && p.zone !== 'desert' ? 0.25 : 1);
  if (westSide && p.zone !== 'desert' && d > 90) y = Math.min(y, 0.6);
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
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.3, 6.4, 6),
    new THREE.MeshLambertMaterial({ color: 0x7a5230 }), palmPts.length);
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 1.5, 8),
    new THREE.MeshLambertMaterial({ color: 0x2e6b3e }), palmPts.length);
  trunk.castShadow = crown.castShadow = !isMobile;
  setInst(trunk, palmPts, 3.2, 0.8, 1.35);
  palmPts.forEach((it, k) => { // crowns sit on trunk tops (same seed order approx: reuse scale band)
    e.set(0, k * 1.7, 0); q.setFromEuler(e); v.set(it.x, it.y + 6.6, it.z); sc.set(1.05, 1, 1.05);
    m.compose(v, q, sc); crown.setMatrixAt(k, m);
  });
  crown.count = palmPts.length; scene.add(crown);
  const rockPts = scatter(isMobile ? 300 : 520, (p, off) => at(p, off));
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.5, 0),
    new THREE.MeshLambertMaterial({ map: rockTex }), rockPts.length);
  rocks.castShadow = !isMobile; setInst(rocks, rockPts, 0.5, 0.5, 2.6);
  { const rc = new THREE.Color();
    rockPts.forEach((_, k) => { rc.setHSL(0.08 + seeded() * 0.03, 0.32, 0.42 + seeded() * 0.3); rocks.setColorAt(k, rc); });
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true; }
  const scrubPts = scatter(isMobile ? 260 : 440, (p, off) => p.zone !== 'coastal' ? at(p, off) : null);
  const scrubM = new THREE.InstancedMesh(new THREE.ConeGeometry(1.1, 1.3, 6),
    new THREE.MeshLambertMaterial({ color: 0x6d7a3a }), scrubPts.length);
  setInst(scrubM, scrubPts, 0.45, 0.45, 1.15);
  // large soft dune mounds inland (east), sand-textured
  const dunePts = scatter(isMobile ? 90 : 150, (p, off) =>
    Math.sign(off) !== p.west && Math.abs(off) > 55 ? at(p, off) : null);
  const dunes = new THREE.InstancedMesh(new THREE.ConeGeometry(16, 5.5, 9),
    new THREE.MeshLambertMaterial({ map: sandTex, color: 0xe8bd82 }), dunePts.length);
  setInst(dunes, dunePts, 1.1, 0.8, 2.1);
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
  color: 0xe6c08a, size: 1.5, transparent: true, opacity: 0.5, depthWrite: false }));
dust.frustumCulled = false; scene.add(dust);
let dustIdx = 0;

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
function addSign(km, kind, name, targetKm) {
  const f = frameAt(km * SCALE);
  const side = -f.west; // east side of road, facing traffic both ways (double-sided board)
  const off = side * 11.5;
  const grp = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.4, 6),
    new THREE.MeshLambertMaterial({ color: 0x7a5230 }));
  post.position.y = 1.7; grp.add(post);
  const boardMat = new THREE.MeshBasicMaterial();
  const board = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), boardMat);
  board.position.y = 4.4; grp.add(board);
  const boardBack = new THREE.Mesh(board.geometry, boardMat); // readable from both directions
  boardBack.position.y = 4.4; boardBack.rotation.y = Math.PI; grp.add(boardBack);
  grp.position.set(f.x + f.nx * off, f.y - 0.4, f.z + f.nz * off);
  grp.rotation.y = Math.atan2(f.tx, f.tz);
  scene.add(grp);
  signBoards.push({ board, km, kind, name, targetKm });
}
STATIONS.forEach(st => addSign(Math.max(0.4, Math.min(TOTAL_KM - 0.4, st.km)), 'station', st.name));
for (let km = 25; km < TOTAL_KM - 5; km += 25) addSign(km, 'distance');
function refreshSigns(dir) {
  const dest = dir > 0 ? STATIONS[STATIONS.length - 1] : STATIONS[0];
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
      const ahead = STATIONS.filter(st => dir > 0 ? st.km > s.km + 1 : st.km < s.km - 1)
        .sort((a, b) => dir > 0 ? a.km - b.km : b.km - a.km)[0] || dest;
      lines = [ahead.name, Math.round(Math.abs(ahead.km - s.km)) + ' كم'];
    }
    if (s.board.material.map) s.board.material.map.dispose();
    s.board.material.map = signTexture(lines); s.board.material.needsUpdate = true;
  }
}

// ---------- station buildings (generic low-poly blocks, east side) ----------
{
  const wallCols = [0xfcf6ea, 0xe8dcc4, 0xdfc9a8, 0xf0e6d2];
  for (const st of STATIONS) {
    const f = frameAt(Math.max(0.3, Math.min(TOTAL_KM - 0.3, st.km)) * SCALE);
    const big = (st.name === 'كلميم' || st.name === 'العيون') ? 26 : (st.name === 'طانطان' || st.name === 'طرفاية') ? 16 : 8;
    for (let k = 0; k < big; k++) {
      const along = (seeded() - 0.5) * 260, off = -f.west * (26 + seeded() * 85);
      const w = 7 + seeded() * 9, h = 4 + seeded() * (big > 20 ? 11 : 6), d = 7 + seeded() * 8;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
        new THREE.MeshLambertMaterial({ color: wallCols[k % wallCols.length] }));
      b.position.set(f.x + f.tx * along + f.nx * off, f.y + h / 2 - 1.2, f.z + f.tz * along + f.nz * off);
      b.rotation.y = Math.atan2(f.tx, f.tz) + (seeded() - 0.5) * 0.5;
      b.castShadow = !isMobile; scene.add(b);
    }
    if (big >= 16) { // minaret silhouette
      const off = -f.west * 44;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 20, 3),
        new THREE.MeshLambertMaterial({ color: 0xf0e6d2 }));
      tower.position.set(f.x + f.nx * off, f.y + 8.8, f.z + f.nz * off); scene.add(tower);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4.5, 4),
        new THREE.MeshLambertMaterial({ color: 0x1b5e4b }));
      cap.position.set(tower.position.x, f.y + 21, tower.position.z); cap.rotation.y = Math.PI / 4; scene.add(cap);
    }
  }
}


// ---------- fuel stations + rest areas (at real towns on the route) ----------
// Positions are the real towns' km on the route (OSM/Nominatim station list);
// exact pump coordinates were not fetched (Overpass unavailable 2026-12-20),
// so stations sit at the towns themselves. No fuel brand names or logos.
const FUEL_STATIONS = [
  { name: 'كلميم', km: 3 }, { name: 'طانطان', km: 128.5 }, { name: 'الوطية', km: 151.5 },
  { name: 'أخفنير', km: 242 }, { name: 'طرفاية', km: 342 }, { name: 'الدورة', km: 400.5 },
  { name: 'العيون', km: 446 }
];
const REST_AREAS = [
  { name: 'لبيار', km: 42 }, { name: 'رأس أومليل', km: 88.5 },
  { name: 'الشبيكة', km: 186 }, { name: 'محمية خنيفيس', km: 292 }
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

// ---------- generic desert pickup (single cab, long bed; built from scratch) ----------
function buildPickup(colorHex, detailed) {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.32, roughness: 0.36 });
  const black = new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.85 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x8fb8c4, metalness: 0.9, roughness: 0.1 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd4d9df, metalness: 0.85, roughness: 0.28 });
  const box = (w, h, d, x, y, z, mat) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || paint);
    b.position.set(x, y, z); b.castShadow = true; car.add(b); return b;
  };
  // forward = +Z. Overall ~5.2 long, 1.9 wide, high stance.
  box(1.86, 0.62, 5.2, 0, 0.78, 0);                       // body / bed sides base
  box(1.7, 0.1, 2.5, 0, 1.12, -1.28, black);              // bed floor (open long bed)
  box(0.09, 0.42, 2.55, -0.9, 1.28, -1.26);               // bed walls
  box(0.09, 0.42, 2.55, 0.9, 1.28, -1.26);
  box(1.86, 0.42, 0.09, 0, 1.28, -2.56);                  // tailgate
  box(1.8, 0.5, 1.5, 0, 1.32, 0.72);                      // single cab lower
  box(1.66, 0.62, 1.34, 0, 1.86, 0.66, glass);            // cab glasshouse
  box(1.78, 0.1, 1.5, 0, 2.2, 0.66);                      // roof
  box(1.82, 0.34, 1.25, 0, 1.12, 1.95);                   // hood
  box(0.62, 0.13, 0.72, 0, 1.35, 1.95, black);            // hood scoop
  box(1.5, 0.52, 0.1, 0, 0.92, 2.6, black);               // vertical grille panel
  for (let k = -3; k <= 3; k++) box(0.09, 0.46, 0.05, k * 0.19, 0.92, 2.66, chrome); // grille slats
  box(0.42, 0.3, 0.08, -0.72, 1.02, 2.62, new THREE.MeshBasicMaterial({ color: 0xfff2cf })); // headlights
  box(0.42, 0.3, 0.08, 0.72, 1.02, 2.62, new THREE.MeshBasicMaterial({ color: 0xfff2cf }));
  box(1.94, 0.34, 0.24, 0, 0.42, 2.58, black);            // front bumper
  box(1.94, 0.3, 0.2, 0, 0.42, -2.62, black);             // rear bumper
  box(0.16, 0.42, 0.08, -0.84, 0.95, -2.62, new THREE.MeshBasicMaterial({ color: 0xd64533 })); // tail lights
  box(0.16, 0.42, 0.08, 0.84, 0.95, -2.62, new THREE.MeshBasicMaterial({ color: 0xd64533 }));
  box(0.1, 0.3, 0.2, -1.02, 1.78, 1.28, black);           // mirrors
  box(0.1, 0.3, 0.2, 1.02, 1.78, 1.28, black);
  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 18);
  const hubGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.37, 18);
  const wheels = [];
  for (const [wx, wz] of [[-0.92, 1.72], [0.92, 1.72], [-0.92, -1.78], [0.92, -1.78]]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.11, 8, 14, Math.PI), black); // black wheel arch
    arch.position.set(wx, 0.5, wz); arch.rotation.y = Math.PI / 2; car.add(arch);
    const wheel = new THREE.Group();
    const tyre = new THREE.Mesh(wheelGeo, detailed ? new THREE.MeshStandardMaterial({ map: treadTex, roughness: 0.95 }) : black); tyre.rotation.z = Math.PI / 2; tyre.castShadow = true; wheel.add(tyre);
    const hub = new THREE.Mesh(hubGeo, chrome); hub.rotation.z = Math.PI / 2; wheel.add(hub);
    for (let k = 0; k < 5; k++) { // five silver spokes
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.42), chrome);
      const a = k / 5 * Math.PI * 2;
      spoke.position.set(0, Math.sin(a) * 0.16, Math.cos(a) * 0.16);
      spoke.rotation.x = -a; wheel.add(spoke);
    }
    wheel.position.set(wx, 0.46, wz); car.add(wheel); wheels.push(wheel);
  }
  if (detailed) {
    box(0.05, 0.07, 0.34, -0.93, 1.42, 0.95, black);        // door handles
    box(0.05, 0.07, 0.34, 0.93, 1.42, 0.95, black);
    box(0.04, 0.13, 3.4, -0.95, 0.98, -0.4, chrome);        // side trim
    box(0.04, 0.13, 3.4, 0.95, 0.98, -0.4, chrome);
    box(0.5, 0.34, 0.05, -1.02, 1.78, 1.28, glass);         // mirror glass
    box(0.5, 0.34, 0.05, 1.02, 1.78, 1.28, glass);
    box(0.34, 0.5, 0.06, -0.92, 0.32, -2.32, black);        // mud flaps
    box(0.34, 0.5, 0.06, 0.92, 0.32, -2.32, black);
    box(0.62, 0.3, 0.04, 0, 0.66, -2.74, new THREE.MeshBasicMaterial({ color: 0xfcf6ea })); // rear plate
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8), chrome);
    exhaust.rotation.x = Math.PI / 2; exhaust.position.set(0.68, 0.3, -2.72); car.add(exhaust);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 1.15, 5), black);
    antenna.position.set(0.78, 2.7, 1.25); antenna.rotation.z = -0.1; car.add(antenna);
    for (let k = 0; k < 7; k++)                              // bed liner ribs
      box(1.62, 0.045, 0.09, 0, 1.19, -2.32 + k * 0.36, black);
    // soft contact shadow under the pickup (grounds it in photo mode)
    const shCv = document.createElement('canvas'); shCv.width = shCv.height = 128;
    const sg = shCv.getContext('2d');
    const sgrad = sg.createRadialGradient(64, 64, 6, 64, 64, 62);
    sgrad.addColorStop(0, 'rgba(20,14,8,0.5)'); sgrad.addColorStop(1, 'rgba(20,14,8,0)');
    sg.fillStyle = sgrad; sg.fillRect(0, 0, 128, 128);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6.4),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCv), transparent: true, depthWrite: false }));
    contact.rotation.x = -Math.PI / 2; contact.position.y = 0.06; car.add(contact);
    // warm headlight beam for the sunset road
    const beam = new THREE.SpotLight(0xffe2b0, 55, 46, 0.52, 0.65, 1.6);
    beam.position.set(0, 1.05, 2.6);
    beam.target.position.set(0, 0.1, 30);
    car.add(beam, beam.target);
  }
  car.userData = { paint, wheels };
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
function setCargo(kind) {
  cargoKind = kind; localStorage.setItem('sandSeaCargo', kind);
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

// ---------- traffic + photo points ----------
const traffic = [];
{
  const cols = ['#c96f2e', '#e8e0cc', '#7a3b2e', '#39536b', '#f4f1ea', '#17181a'];
  for (let k = 0; k < 10; k++) {
    const mesh = buildPickup(cols[k % cols.length]); scene.add(mesh);
    traffic.push({ mesh, s: (k + 1) * TOTAL_M / 11, lat: k % 2 ? 3.1 : -3.1, speed: 13 + (k % 4) * 3 });
  }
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
let AC = null, engOsc = null, engGain = null, engFilter = null, lastCrash = 0;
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
soundBtn.onclick = () => {
  muted = !muted; localStorage.setItem('sandSeaMute', muted ? '1' : '0'); soundLabel();
  if (!muted) initAudio();
};

// ---------- state, input, UI ----------
const state = { playing: false, dir: 1, s: 60, lat: 0, speed: 0, steer: 0, time: 0, coins: 0, finished: false,
                fuel: 100, resting: false, refueling: false, warned25: false, warned12: false, restUsed: new Set() };
let bestTime = parseFloat(localStorage.getItem('sandSeaBest') || '0') || 0;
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
function setDir(d) {
  state.dir = d;
  dirOut.classList.toggle('sel', d > 0); dirBack.classList.toggle('sel', d < 0);
  refreshSigns(d); resetTrip();
}
dirOut.onclick = () => setDir(1); dirBack.onclick = () => setDir(-1);
function resetTrip() {
  state.s = state.dir > 0 ? 60 : TOTAL_M - 60;
  state.lat = 0; state.speed = 0; state.time = 0; state.coins = 0; state.finished = false;
  state.fuel = 100; state.resting = false; state.refueling = false;
  state.warned25 = false; state.warned12 = false; state.restUsed = new Set();
  coins.forEach(c => { c.taken = false; c.mesh.visible = true; });
}
document.getElementById('play').onclick = () => {
  document.getElementById('start').style.display = 'none';
  state.playing = true; initAudio();
  showMsg(state.dir > 0 ? 'من كلميم إلى العيون — قيادة موفقة' : 'من العيون إلى كلميم — قيادة موفقة');
};
refreshSigns(1); resetTrip();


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
  const ahead = FUEL_STATIONS.filter(st => (st.km - km) * state.dir > 0.4)
    .sort((a, b) => Math.abs(a.km - km) - Math.abs(b.km - km))[0];
  return ahead ? Math.abs(ahead.km - km) : null;
}
let refuelMsgShown = false;
function stepFuel(dt) {
  const km = state.s / SCALE;
  // consumption: distance-based, heavier at high speed
  if (state.speed > 0.5 && state.fuel > 0) {
    const realKm = state.speed * dt / SCALE;
    state.fuel = Math.max(0, state.fuel - realKm * (100 / TANK_RANGE_KM) * (0.7 + 0.65 * state.speed / 58) * CARGO[cargoKind].fuel);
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
  const atFuel = nearFuel && Math.abs(nearFuel.km - km) < 1.3 && state.speed < 6;
  state.refueling = !!(atFuel && state.fuel < 99.5);
  if (state.refueling) {
    state.fuel = Math.min(100, state.fuel + 16 * dt);
    if (!refuelMsgShown) { refuelMsgShown = true; showMsg('جارٍ التزود بالوقود في ' + nearFuel.name + '…'); beep(660, 0.12); }
    if (state.fuel >= 100) { showMsg('الخزان ممتلئ — طريق السلامة'); beep(880, 0.16); setTimeout(() => beep(1174, 0.2, 'sine', 0.1), 110); }
  } else refuelMsgShown = false;
  // rest area: timer pauses while stopped there; +1 photo point once per rest
  const nearRest = nearestService(REST_AREAS, km);
  const atRest = nearRest && Math.abs(nearRest.km - km) < 1.3 && state.speed < 6;
  if (atRest && !state.resting) {
    state.resting = true;
    if (!state.restUsed.has(nearRest.km)) {
      state.restUsed.add(nearRest.km); state.coins++;
      showMsg('استراحة ' + nearRest.name + ' — العداد متوقف، نقطة تصوير +1');
      beep(784, 0.15); setTimeout(() => beep(1046, 0.2, 'sine', 0.1), 100);
    } else showMsg('استراحة ' + nearRest.name + ' — العداد متوقف ما دمت هنا');
  } else if (!atRest) state.resting = false;
}
function assist() {
  const km = state.s / SCALE;
  const st = nearestService(FUEL_STATIONS, km);
  state.s = Math.max(40, Math.min(TOTAL_M - 40, st.km * SCALE - state.dir * 45));
  state.lat = 0; state.speed = 0; state.fuel = Math.max(state.fuel, 35);
  state.time += 30; camInit = false;
  showMsg('وصلت المساعدة — أنت قرب محطة ' + st.name + ' بوقود جزئي (+30 ثانية)');
  beep(587, 0.16); setTimeout(() => beep(880, 0.2, 'sine', 0.1), 120);
}
document.getElementById('assistBtn').onclick = assist;
addEventListener('keydown', e => { if (e.code === 'KeyH' && state.fuel <= 0.5) assist(); });

// demo/QA hook: ?demo&km=200&dir=-1
const q = new URLSearchParams(location.search);
if (q.has('demo')) {
  if (q.get('dir') === '-1') setDir(-1);
  document.getElementById('start').style.display = 'none';
  state.playing = true; input.gas = true; state.speed = 30;
  if (q.has('km')) state.s = parseFloat(q.get('km')) * SCALE;
  if (q.has('fuel')) state.fuel = parseFloat(q.get('fuel'));
  if (q.has('stop')) { input.gas = false; state.speed = 0; }
}
window.__game = { state, route, STATIONS, FUEL_STATIONS, REST_AREAS, TOTAL_M, camera, player, scene, stepFuel, assist, SCALE };

// ---------- placement helpers ----------
const V = new THREE.Vector3(), V2 = new THREE.Vector3();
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
  camInit = false; // snap the chase camera back behind the pickup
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
  el.addEventListener('pointerdown', e => {
    if (!photo.active) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchD = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  el.addEventListener('pointermove', e => {
    if (!photo.active || !pointers.has(e.pointerId)) return;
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
  const drop = e => { pointers.delete(e.pointerId); pinchD = 0; };
  el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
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
  const dirTxt = state.dir > 0 ? 'كلميم ← العيون' : 'العيون ← كلميم';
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
  g.fillStyle = '#1B3420';
  g.font = '700 38px system-ui, Tahoma, Arial';
  g.fillText('eyu8hh.github.io/sand-sea-road', W / 2, H - 40);
  g.font = '600 30px system-ui, Tahoma, Arial'; g.fillStyle = '#8a6d3b';
  g.fillText('SAND & SEA ROAD', W / 2, H - 94);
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
                 text: 'بطاقتي من ' + GAME_NAME + ' — طريق كلميم – طرفاية – العيون',
                 url: 'https://eyu8hh.github.io/sand-sea-road/' };
  if (navigator.canShare && navigator.canShare({ files: [photo.file] })) {
    try { await navigator.share(data); } catch (e) { /* user cancelled */ }
  } else {
    showMsg('المشاركة المباشرة غير مدعومة هنا — نزّل الصورة وشاركها بنفسك');
  }
};
window.__game.photo = { state: photo, enter: enterPhoto, exit: exitPhoto, capture: captureCard };

// ---------- main loop ----------
const MAX_SPEED = 58; // game m/s at 1:20 scale
let last = null, camInit = false, fpsAcc = 0, fpsN = 0, qualityDropped = false, hudTick = 0;
const skyMesh = scene.getObjectByName('sky'), sunDisc = scene.getObjectByName('sunDisc'),
      sunGlow = scene.getObjectByName('sunGlow'), seaMesh = scene.getObjectByName('sea');
function frame(now) {
  requestAnimationFrame(frame);
  const dt = last === null ? 0.016 : Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  // auto quality: drop pixel ratio + shadows if struggling (phone safety)
  if (!qualityDropped && state.playing && !photo.active) {
    fpsAcc += dt; fpsN++;
    if (fpsN >= 150) {
      if (fpsAcc / fpsN > 0.026) {
        renderer.setPixelRatio(1); renderer.shadowMap.enabled = false;
        scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
        qualityDropped = true;
      }
      fpsAcc = 0; fpsN = 0;
    }
  }
  const f = frameAt(state.s);
  if (state.playing && !state.finished && !photo.active) {
    stepFuel(dt);
    if (!state.resting) state.time += dt;   // rest areas pause the clock
    const steerIn = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    state.steer += (steerIn - state.steer) * Math.min(1, dt * 7);
    const offroad = Math.abs(state.lat) > 7;
    if (input.gas) state.speed += 15 * CARGO[cargoKind].accel * dt;
    else state.speed -= 7 * dt;
    if (input.brake) state.speed -= 30 * dt;
    if (offroad && state.speed > 14) state.speed -= 20 * dt;
    const cap = state.fuel <= 0 ? 6 : MAX_SPEED;   // empty tank: limp, never stuck
    if (state.speed > cap) state.speed = Math.max(cap, state.speed - 16 * dt);
    state.speed = Math.max(0, Math.min(MAX_SPEED, state.speed));
    // lateral: steering + curve push
    const ahead = frameAt(state.s + state.dir * 90);
    const curve = (ahead.tx * f.tz - ahead.tz * f.tx);
    state.lat += state.steer * state.dir * dt * (4 + state.speed * 0.34);
    state.lat -= curve * state.speed * state.speed * dt * 0.0011 * state.dir;
    state.lat = Math.max(-26, Math.min(26, state.lat));
    state.s += state.dir * state.speed * dt;
    // traffic collision
    for (const t of traffic) {
      if (Math.abs(t.s - state.s) < 6.5 && Math.abs(t.lat - state.lat) < 2.1 && state.speed > t.speed) {
        state.speed = t.speed * 0.9; crashSound(); showMsg('اصطدام خفيف — خفف السرعة');
      }
    }
    // coins
    for (const c of coins) {
      if (!c.taken && Math.abs(c.s - state.s) < 7 && Math.abs(c.lat - state.lat) < 2.6) {
        c.taken = true; c.mesh.visible = false; state.coins++;
        beep(880, 0.14); setTimeout(() => beep(1318, 0.18, 'sine', 0.1), 90);
        showMsg('نقطة تصوير +' + state.coins + ' — زر الكاميرا لالتقاط بطاقة من هنا');
      }
    }
    // finish
    if ((state.dir > 0 && state.s >= TOTAL_M - 80) || (state.dir < 0 && state.s <= 80)) {
      state.finished = true; state.speed = 0;
      if (!bestTime || state.time < bestTime) {
        bestTime = state.time; localStorage.setItem('sandSeaBest', String(bestTime));
      }
      const dest = state.dir > 0 ? 'العيون' : 'كلميم';
      showMsg('وصلت ' + dest + ' في ' + fmtTime(state.time) + ' — اضغط الاتجاه المعاكس في القائمة لرحلة العودة');
      beep(659, 0.2); setTimeout(() => beep(988, 0.32), 170);
      setTimeout(() => { document.getElementById('start').style.display = 'grid'; state.playing = false; }, 2600);
    }
    state.s = Math.max(30, Math.min(TOTAL_M - 30, state.s));
  }
  // traffic movement (same direction as player trip; frozen in photo mode)
  const tdt = photo.active ? 0 : dt;
  for (const t of traffic) {
    t.s += state.dir * t.speed * tdt;
    if (t.s > TOTAL_M - 100) t.s = 120;
    if (t.s < 100) t.s = TOTAL_M - 120;
    // keep traffic visible near player: respawn far ahead if left far behind
    const rel = (t.s - state.s) * state.dir;
    if (state.playing && rel < -700) { t.s = state.s + state.dir * (900 + Math.random() * 1400); }
    t.mesh.visible = Math.abs(t.s - state.s) < 2400;
    if (t.mesh.visible) {
      placeOnRoad(t.mesh, t.s, t.lat, state.dir);
      t.mesh.userData.wheels.forEach(w => w.rotation.x += t.speed * tdt / 0.46);
    }
  }
  for (const g of serviceGroups) g.grp.visible = Math.abs(g.s - state.s) < 2600;
  for (const c of coins) {
    c.mesh.visible = !c.taken && Math.abs(c.s - state.s) < 1800;
    if (c.mesh.visible) {
      placeOnRoad(c.mesh, c.s, c.lat, state.dir, 1.7 + Math.sin(now / 320 + c.s) * 0.25);
      c.mesh.rotation.y += tdt * 2.2;
    }
  }
  // player + camera
  const pf = placeOnRoad(player, state.s, state.lat, state.dir);
  player.rotateZ(-state.steer * 0.045); // relative roll; direct Euler edit flips car on return trip
  player.position.y += Math.abs(state.lat) > 7 && state.speed > 8 ? Math.sin(now / 42) * 0.05 : 0;
  player.userData.wheels.forEach(w => w.rotation.x += (photo.active ? 0 : state.speed) * dt / 0.46);
  if (photo.active) photoCamera(pf);
  const camBack = 15, camUp = 6.6;
  V.set(pf.x - pf.tx * state.dir * camBack + pf.nx * state.lat * 0.82,
        pf.y + camUp,
        pf.z - pf.tz * state.dir * camBack + pf.nz * state.lat * 0.82);
  if (!photo.active) {
    if (!camInit || camera.position.distanceTo(V) > 45) { camera.position.copy(V); camInit = true; } else camera.position.lerp(V, 1 - Math.exp(-dt * 9));
    V2.set(pf.x + pf.tx * state.dir * 26 + pf.nx * state.lat, pf.y + 2.2, pf.z + pf.tz * state.dir * 26 + pf.nz * state.lat);
    camera.lookAt(V2);
  }
  // sun + sky follow (sun low in the west)
  sun.position.set(pf.x - 260, pf.y + 190, pf.z + 120);
  sun.target.position.set(pf.x, pf.y, pf.z);
  skyMesh.position.copy(camera.position);
  sunDisc.position.set(camera.position.x - 3000, camera.position.y + 420, camera.position.z + 900);
  sunDisc.lookAt(camera.position);
  sunGlow.position.copy(sunDisc.position);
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
    if (!photo.active && Math.abs(state.lat) > 7 && state.speed > 8) {
      for (let k = 0; k < 3; k++) {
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
  // engine sound
  if (AC && engOsc) {
    const sp = state.speed / MAX_SPEED;
    engOsc.frequency.setTargetAtTime(55 + sp * 165 + (input.gas ? 14 : 0), AC.currentTime, 0.06);
    engFilter.frequency.setTargetAtTime(320 + sp * 900, AC.currentTime, 0.08);
    engGain.gain.setTargetAtTime(muted || !state.playing || photo.active ? 0 : 0.016 + sp * 0.045, AC.currentTime, 0.09);
  }
  // HUD (throttled)
  if ((hudTick++ & 3) === 0) {
    const km = state.s / SCALE;
    const remainKm = state.dir > 0 ? TOTAL_KM - km : km;
    document.getElementById('speed').textContent = Math.round(state.speed / MAX_SPEED * 168);
    document.getElementById('remain').textContent = remainKm.toFixed(1) + ' كم';
    document.getElementById('dest').textContent = state.dir > 0 ? 'إلى العيون' : 'إلى كلميم';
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
    const a = areaInfo(km);
    document.getElementById('area').textContent =
      a.cur.name + ' — ' + ZONE_AR[pf.zone] +
      (a.next ? ' · التالية ' + a.next.name + ' بعد ' + Math.max(0, Math.round(Math.abs(a.next.km - km))) + ' كم' : ' · نهاية الطريق');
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
