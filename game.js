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
document.getElementById('scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf2a56b);
scene.fog = new THREE.Fog(0xf2a56b, 220, 2600);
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
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 1.5;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xffe3c0, 0x8a5a33, 0.95));
// sky dome gradient + sun disc (west)
{
  const skyGeo = new THREE.SphereGeometry(4200, 24, 12);
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h=normalize(vP).y; vec3 c=mix(vec3(0.99,0.72,0.42),vec3(0.48,0.29,0.45),smoothstep(0.0,0.55,h)); c=mix(vec3(0.85,0.55,0.35),c,smoothstep(-0.08,0.02,h)); gl_FragColor=vec4(c,1.0); }' });
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.name = 'sky'; scene.add(sky);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(190, 32),
    new THREE.MeshBasicMaterial({ color: 0xffe8b0, fog: false }));
  disc.name = 'sunDisc'; scene.add(disc);
}

// ---------- ribbon builder ----------
function ribbon(offsets, yFn, colorFn, skipFn) {
  const pos = [], col = [], idx = []; let vi = 0;
  const c = new THREE.Color();
  for (let i = 0; i < route.length; i++) {
    const p = route[i];
    for (const off of offsets) {
      pos.push(p.x + p.nx * off, yFn(p, off, i), p.z + p.nz * off);
      colorFn(p, off, i, c); col.push(c.r, c.g, c.b);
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
  const terrain = new THREE.Mesh(geo, vcol());
  terrain.receiveShadow = true; scene.add(terrain);
}
// sea on the west side of coastal / mixed stretches
{
  const geo = ribbon([22, 80, 200, 430],
    () => 1.1,
    (p, off, i, c) => c.set(p.zone === 'coastal' ? 0x146b7d : 0x2a7f8f).lerp(new THREE.Color(0xf6b26b), Math.min(0.22, off / 3200)),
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
  const sea = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.94 }));
  scene.add(sea);
}
// road + edge lines + centre dashes
{
  const road = new THREE.Mesh(
    ribbon([-7, 7], p => p.y + 0.12, (p, off, i, c) => c.set(i % 2 ? 0x3d3d40 : 0x434347)), vcol());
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
    new THREE.MeshLambertMaterial({ color: 0x8d6e52 }), rockPts.length);
  rocks.castShadow = !isMobile; setInst(rocks, rockPts, 0.5, 0.5, 2.6);
  const scrubPts = scatter(isMobile ? 260 : 440, (p, off) => p.zone !== 'coastal' ? at(p, off) : null);
  const scrubM = new THREE.InstancedMesh(new THREE.ConeGeometry(1.1, 1.3, 6),
    new THREE.MeshLambertMaterial({ color: 0x6d7a3a }), scrubPts.length);
  setInst(scrubM, scrubPts, 0.55, 0.7, 1.8);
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
function buildPickup(colorHex) {
  const car = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color: colorHex });
  const black = new THREE.MeshLambertMaterial({ color: 0x14181a });
  const glass = new THREE.MeshLambertMaterial({ color: 0x1c2b30 });
  const chrome = new THREE.MeshLambertMaterial({ color: 0xc9ced4 });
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
    const tyre = new THREE.Mesh(wheelGeo, black); tyre.rotation.z = Math.PI / 2; tyre.castShadow = true; wheel.add(tyre);
    const hub = new THREE.Mesh(hubGeo, chrome); hub.rotation.z = Math.PI / 2; wheel.add(hub);
    for (let k = 0; k < 5; k++) { // five silver spokes
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.42), chrome);
      const a = k / 5 * Math.PI * 2;
      spoke.position.set(0, Math.sin(a) * 0.16, Math.cos(a) * 0.16);
      spoke.rotation.x = -a; wheel.add(spoke);
    }
    wheel.position.set(wx, 0.46, wz); car.add(wheel); wheels.push(wheel);
  }
  car.userData = { paint, wheels };
  return car;
}
const CAR_COLORS = [['#f4f1ea', 'أبيض'], ['#17181a', 'أسود'], ['#1b5e4b', 'أخضر'], ['#c96f2e', 'برتقالي'],
                    ['#e8e0cc', 'رملي'], ['#7a3b2e', 'عنابي'], ['#39536b', 'أزرق']];
let carColor = localStorage.getItem('sandSeaColor') || CAR_COLORS[0][0];
const player = buildPickup(carColor); scene.add(player);
function setCarColor(c) {
  carColor = c; localStorage.setItem('sandSeaColor', c);
  player.userData.paint.color.set(c);
  document.querySelectorAll('#swatches button').forEach(b => b.classList.toggle('sel', b.dataset.c === c));
}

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
    state.fuel = Math.max(0, state.fuel - realKm * (100 / TANK_RANGE_KM) * (0.7 + 0.65 * state.speed / 58));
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

// ---------- main loop ----------
const MAX_SPEED = 58; // game m/s at 1:20 scale
let last = null, camInit = false, fpsAcc = 0, fpsN = 0, qualityDropped = false, hudTick = 0;
const skyMesh = scene.getObjectByName('sky'), sunDisc = scene.getObjectByName('sunDisc');
function frame(now) {
  requestAnimationFrame(frame);
  const dt = last === null ? 0.016 : Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  // auto quality: drop pixel ratio + shadows if struggling (phone safety)
  if (!qualityDropped && state.playing) {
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
  if (state.playing && !state.finished) {
    stepFuel(dt);
    if (!state.resting) state.time += dt;   // rest areas pause the clock
    const steerIn = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    state.steer += (steerIn - state.steer) * Math.min(1, dt * 7);
    const offroad = Math.abs(state.lat) > 7;
    if (input.gas) state.speed += 15 * dt;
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
        showMsg('نقطة تصوير +' + state.coins);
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
  // traffic movement (same direction as player trip)
  for (const t of traffic) {
    t.s += state.dir * t.speed * dt;
    if (t.s > TOTAL_M - 100) t.s = 120;
    if (t.s < 100) t.s = TOTAL_M - 120;
    // keep traffic visible near player: respawn far ahead if left far behind
    const rel = (t.s - state.s) * state.dir;
    if (state.playing && rel < -700) { t.s = state.s + state.dir * (900 + Math.random() * 1400); }
    t.mesh.visible = Math.abs(t.s - state.s) < 2400;
    if (t.mesh.visible) {
      placeOnRoad(t.mesh, t.s, t.lat, state.dir);
      t.mesh.userData.wheels.forEach(w => w.rotation.x += t.speed * dt / 0.46);
    }
  }
  for (const g of serviceGroups) g.grp.visible = Math.abs(g.s - state.s) < 2600;
  for (const c of coins) {
    c.mesh.visible = !c.taken && Math.abs(c.s - state.s) < 1800;
    if (c.mesh.visible) {
      placeOnRoad(c.mesh, c.s, c.lat, state.dir, 1.7 + Math.sin(now / 320 + c.s) * 0.25);
      c.mesh.rotation.y += dt * 2.2;
    }
  }
  // player + camera
  const pf = placeOnRoad(player, state.s, state.lat, state.dir);
  player.rotateZ(-state.steer * 0.045); // relative roll; direct Euler edit flips car on return trip
  player.position.y += Math.abs(state.lat) > 7 && state.speed > 8 ? Math.sin(now / 42) * 0.05 : 0;
  player.userData.wheels.forEach(w => w.rotation.x += state.speed * dt / 0.46);
  const camBack = 15, camUp = 6.6;
  V.set(pf.x - pf.tx * state.dir * camBack + pf.nx * state.lat * 0.82,
        pf.y + camUp,
        pf.z - pf.tz * state.dir * camBack + pf.nz * state.lat * 0.82);
  if (!camInit || camera.position.distanceTo(V) > 45) { camera.position.copy(V); camInit = true; } else camera.position.lerp(V, 1 - Math.exp(-dt * 9));
  V2.set(pf.x + pf.tx * state.dir * 26 + pf.nx * state.lat, pf.y + 2.2, pf.z + pf.tz * state.dir * 26 + pf.nz * state.lat);
  camera.lookAt(V2);
  // sun + sky follow (sun low in the west)
  sun.position.set(pf.x - 260, pf.y + 190, pf.z + 120);
  sun.target.position.set(pf.x, pf.y, pf.z);
  skyMesh.position.copy(camera.position);
  sunDisc.position.set(camera.position.x - 3000, camera.position.y + 420, camera.position.z + 900);
  sunDisc.lookAt(camera.position);
  // engine sound
  if (AC && engOsc) {
    const sp = state.speed / MAX_SPEED;
    engOsc.frequency.setTargetAtTime(55 + sp * 165 + (input.gas ? 14 : 0), AC.currentTime, 0.06);
    engFilter.frequency.setTargetAtTime(320 + sp * 900, AC.currentTime, 0.08);
    engGain.gain.setTargetAtTime(muted || !state.playing ? 0 : 0.016 + sp * 0.045, AC.currentTime, 0.09);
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
document.getElementById('loading').style.display = 'none';
requestAnimationFrame(frame);
