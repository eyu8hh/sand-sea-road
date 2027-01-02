// طونر' بوند — الأساس الموحد (محلي فقط، بلا نشر).
// تحكم وشارع AUTO STOP الأولى + فان فضي صغير بحمولة دقيق وسكر مرئية
// (contraband-quality) + طريق حقيقي كلميم←العيون وحلقة وقود/حمولة/مهمات/
// مسافرين (contraband المنشورة). النماذج إجرائية منخفضة المضلعات مسترشدة
// ببطاقات مرجعية مصورة. وصلت لاحقاً ملفات GLB فعلية (assets/*.glb) فتُحمّل
// بـGLTFLoader محلياً وتستبدل النماذج الإجرائية، مع بقائها احتياطاً عند الفشل.
// لا Rig ولا أنيميشن في GLB: حركات إجرائية بسيطة فقط (تمايل/تنفس/عجلات).
// مؤجل بقرار أيوب: درفت/كراج تزويد/داينو/سباق كيلو/تحدي يومي. بلا service
// worker (إطلاق باتصال)، مطر اختياري مطفأ افتراضياً، تصوير خفيف، لوحة قابلة
// للكتابة، رمل وتغريز وورشة باقية. السلاحان عنصرا مشهد بجانب الشخصيتين فقط،
// بلا أي إطلاق نار. لا حسابات ولا خوادم ولا مدفوع؛ حفظ محلي فقط.
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js'; // local copy (MIT), no CDN
import { STATIONS, stationById, nearestStation, nextStation, createSession,
  previewTraveler, acceptTraveler, declineTraveler, dropOffTraveler,
  pickupCapacity, consumeFuel, refuel, towToStation, loadCargo, deliverCargo,
  currentMission, applyCrash, workshopRepair, arrivalSummary,
  extraMassKg, totalMassKg, accelKmhPerSec, brakeKmhPerSec, fuelMassFactor,
  measurePerformance, candidateInfo, nextFuelStation, roadsideHelp,
  ROUTE_TOTAL_KM, TANK } from './state.js';

const $ = id => document.getElementById(id);
const QA = new URLSearchParams(location.search).has('qa');
const SAVE_KEY = 'tonerBondSaveV1';
const UNITS_PER_KM = 50;                 // ضغط المسافة المعلن: 1 كم حقيقي = 50 وحدة
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- settings + save (local only) ----------
let settings = { quality: 'balanced', plate: 'eyuniq.one', rain: false, reduceShake: false, muted: false };
let savedProgress = null;
try {
  const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
  if (raw.settings) settings = { ...settings, ...raw.settings };
  if (raw.progress && raw.progress.km > 1) savedProgress = raw.progress;
} catch (e) { /* fresh */ }
const QUALITY = { // ثلاث درجات: منخفض/متوازن/عالي، الافتراضي متوازن
  eco:      { pr: 1,   shadow: 0, traffic: 10, props: 14 },
  balanced: { pr: 1.5, shadow: 0, traffic: 14, props: 22 },
  high:     { pr: 2,   shadow: 0, traffic: 18, props: 30 },
}; // بلا ظلال فورية على الهاتف في كل الدرجات (ظل تماس بسيط تحت الفان)
let qualityTier = ['eco', 'balanced', 'high'].includes(settings.quality) ? settings.quality : 'balanced';
if (!QUALITY[qualityTier]) qualityTier = 'balanced';
let Q = QUALITY[qualityTier];

const session = createSession();
function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ settings, progress: {
      km: session.km, fuel: session.fuel, knowledge: session.knowledge,
      missionIndex: session.missionIndex, cargoLoaded: session.cargoLoaded,
      cargoIntegrity: session.cargoIntegrity, vehicleDamage: session.vehicleDamage,
      travelers: session.travelers.map(t => t.status), onboard: session.onboard,
      stats: session.stats } }));
  } catch (e) { /* private mode */ }
}

// ---------- procedural SFX (jsfxr principle: WebAudio, zero files) ----------
let AC = null, engineOsc = null, engineGain = null, windGain = null, windFilter = null;
const sfxCounts = {};
// نقطة دمج الموسيقى القابلة للاستبدال: المرجع يوتيوب محمي، ممنوع تنزيله أو
// تضمينه. الأصل الناقص صراحة: ملف موسيقى مرخّص أو مسلّم من أيوب يوضع في
// assets/music/radio-theme.mp3 ثم يُكتب مساره هنا. بلا ملف = صمت موسيقي معلن،
// بلا بديل متنكر. عند وجوده: يبدأ من راديو المركبة (bandpass ضيق) ثم يتوسع
// سينمائياً (فتح المرشح ورفع المستوى) ثم يعود للراديو، بمزج لا يخنق الحوار.
const MUSIC = { src: 'assets/music/radio-theme.mp3', el: null, filter: null, gain: null, stage: 'off',
  baseGain: 0, blocked: false, error: null, missing: null }; // ملف سلّمه أيوب في 2027-01-02 وقال «تكلف»
// تشغيل الموسيقى مع توثيق الرفض: autoplay قد يرفض لأن بدء المرحلة D يأتي
// بعد اللمسة بزمن، فلا يبتلع الرفض بصمت بل يعاد عند أول pointerdown.
function musicTryPlay() {
  if (!MUSIC.el || MUSIC.stage === 'off' || settings.muted) return;
  if (AC && AC.state === 'suspended') AC.resume();
  const p = MUSIC.el.play();
  if (p && p.catch) p.then(() => { MUSIC.blocked = false; MUSIC.error = null; })
    .catch(err => { MUSIC.blocked = true; MUSIC.error = (err && err.name) || String(err); });
}
addEventListener('pointerdown', () => {
  initSfx(); // يستأنف AudioContext إن كان موقوفاً
  if (MUSIC.el && MUSIC.el.paused) musicTryPlay();
});
// مستوى الموسيقى الفعلي: أساس المرحلة، مخفّضاً تحت الحوار المسموع (ducking)
// حتى لا يخنق الكلام، ويعود وحده عند انتهاء السطر أو إيقافه.
function musicApplyGain(ramp = 0.35) {
  if (!MUSIC.gain || !AC) return;
  const duck = (typeof VOICE !== 'undefined' && VOICE.playing) ? 0.30 : 1;
  const target = (MUSIC.stage === 'off' || settings.muted) ? 0 : MUSIC.baseGain * duck;
  MUSIC.gain.gain.cancelScheduledValues(AC.currentTime);
  MUSIC.gain.gain.linearRampToValueAtTime(target, AC.currentTime + ramp);
}
function musicSetStage(stage) { // 'off' | 'radio' | 'cinematic'
  MUSIC.stage = stage;
  if (!MUSIC.src) return; // الأصل الناقص: لا صوت ولا ادعاء
  try {
    initSfx(); if (!AC) return;
    if (!MUSIC.el) {
      MUSIC.el = new Audio(MUSIC.src); MUSIC.el.loop = true;
      const srcNode = AC.createMediaElementSource(MUSIC.el);
      MUSIC.filter = AC.createBiquadFilter(); MUSIC.filter.type = 'bandpass';
      MUSIC.filter.frequency.value = 900; MUSIC.filter.Q.value = 0.8;
      MUSIC.gain = AC.createGain(); MUSIC.gain.gain.value = 0;
      srcNode.connect(MUSIC.filter).connect(MUSIC.gain).connect(AC.destination);
    }
    const t = AC.currentTime, muted = settings.muted;
    // مستويات مسموعة فعلياً على سماعة هاتف: 0.05/0.11 السابقة عبر مرشح
    // bandpass كانت خافتة حتى الاختفاء (عطل أيوب على هاتفه 2027-01-02).
    // الخفض يكون تحت الحوار فقط (ducking في musicApplyGain).
    MUSIC.baseGain = stage === 'radio' ? 0.22 : stage === 'cinematic' ? 0.38 : 0;
    if (stage === 'off' || muted) {
      musicApplyGain(0.8);
      setTimeout(() => { if (MUSIC.stage === 'off' && MUSIC.el) MUSIC.el.pause(); }, 900);
    } else {
      musicTryPlay();
      MUSIC.filter.type = stage === 'radio' ? 'bandpass' : 'lowpass';
      MUSIC.filter.frequency.linearRampToValueAtTime(stage === 'radio' ? 900 : 16000, t + 1.6);
      musicApplyGain(1.6);
    }
  } catch (e) { /* music optional */ }
}
// ---------- الحوار المسموع في الافتتاحية (assets/voice/line-01..16.mp3) ----------
// كل سطر ملف مستقل بالنص الحرفي نفسه من data/cinematic-dialogue.js، يبدأ مع
// ظهور ترجمته، ويخفض الموسيقى تحته، ويوقف فوراً عند التخطي أو الكتم أو نهاية
// الافتتاحية. المدد مقاسة من الملفات (ffprobe) بعد قص صمت الطرفين، وتطيل
// نبضة السطرين 3 و4 فقط حتى لا ينقطع الكلام. مصدر التوليد وترخيصه موثقان
// في REPORT-CINEMATIC-OPENING.md قسم الصوت.
const VOICE_DUR = [2.88, 2.26, 4.05, 4.29, 2.27, 1.20, 2.74, 1.22,
                   2.69, 1.47, 1.18, 2.69, 2.79, 1.15, 2.52, 1.24];
const VOICE = { buffers: [], source: null, gain: null, current: -1,
  playing: false, startedAt: 0, stoppedAt: 0, log: [] };
function voiceSrc(i) { return 'assets/voice/line-' + String(i + 1).padStart(2, '0') + '.mp3'; }
// فك ترميز الأسطر مسبقاً في الذاكرة: تشغيل MP3 بالبث يتقطع ويتأخر عن
// الترجمة (قياس Chromium: ملف 2.88ث انتهى بعد 6.6ث)، والذاكرة أدق على
// الهاتف أيضاً. المجموع نحو 285KB فقط.
function voicePreload() {
  VOICE.log = []; VOICE.current = -1; VOICE.playing = false;
  VOICE.buffers = new Array(VOICE_DUR.length).fill(null);
  initSfx(); if (!AC) return;
  if (!VOICE.gain) { VOICE.gain = AC.createGain(); VOICE.gain.gain.value = 1;
    VOICE.gain.connect(AC.destination); }
  VOICE_DUR.forEach((_, i) => {
    fetch(voiceSrc(i)).then(r => { if (!r.ok) throw new Error('http-' + r.status);
      return r.arrayBuffer(); })
      .then(buf => AC.decodeAudioData(buf))
      .then(decoded => { VOICE.buffers[i] = decoded; })
      .catch(err => { VOICE.buffers[i] = null;
        const rec = VOICE.log.find(r => r.n === i + 1);
        if (rec && rec.status === 'requested') {
          rec.status = 'error'; rec.error = String(err && err.message || err); } });
  });
}
function voiceElapsed() {
  if (VOICE.current < 0 || !AC) return 0;
  return VOICE.playing ? AC.currentTime - VOICE.startedAt : VOICE.stoppedAt;
}
function voiceStop(reason) {
  const i = VOICE.current;
  if (i >= 0) {
    const rec = VOICE.log.find(r => r.n === i + 1);
    // سطر انتهى طبيعياً قبل وصول السطر التالي يوثق ended لا stopped
    const finished = !VOICE.playing || voiceElapsed() >= (VOICE_DUR[i] || 0);
    if (rec && finished && rec.status === 'playing') rec.status = 'ended';
    else if (rec && rec.status === 'playing') rec.status = 'stopped-' + reason;
    if (VOICE.playing) VOICE.stoppedAt = voiceElapsed();
  }
  if (VOICE.source) { try { VOICE.source.onended = null; VOICE.source.stop(); }
    catch (e) { /* انتهى أصلاً */ } VOICE.source = null; }
  VOICE.playing = false;
  musicApplyGain(0.4);
}
function voicePlayLine(i) {
  voiceStop('next-line');
  VOICE.current = i; VOICE.stoppedAt = 0;
  const rec = { n: i + 1, src: voiceSrc(i), status: 'requested' };
  VOICE.log.push(rec);
  if (settings.muted) { rec.status = 'muted'; return; }
  initSfx();
  if (!AC || !VOICE.buffers[i]) { // لم يكتمل الفك بعد: لا ادعاء، سبب موثق
    rec.status = 'blocked'; rec.error = !AC ? 'no-audiocontext' : 'buffer-not-ready';
    return;
  }
  if (AC.state === 'suspended') AC.resume();
  const src = AC.createBufferSource();
  src.buffer = VOICE.buffers[i];
  src.connect(VOICE.gain);
  src.onended = () => {
    if (VOICE.current === i && VOICE.source === src) {
      VOICE.playing = false; VOICE.source = null;
      VOICE.stoppedAt = VOICE_DUR[i];
      if (rec.status === 'playing') rec.status = 'ended';
      musicApplyGain(0.5); // الموسيقى تعود لمستواها بعد الكلام
    }
  };
  VOICE.source = src; VOICE.playing = true;
  VOICE.startedAt = AC.currentTime;
  musicApplyGain(0.15); // خفض الموسيقى قبل الكلام
  src.start();
  rec.status = 'playing';
}
function initSfx() {
  if (AC) { AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineGain = AC.createGain();
    engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55; engineGain.gain.value = 0;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    engineOsc.connect(f).connect(engineGain).connect(AC.destination); engineOsc.start();
    // رياح صحراوية إجرائية: ضجيج أبيض مرشح، مستواها حسب المشهد والسرعة
    const len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate);
    const d = buf.getChannelData(0); let lastV = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1;
      lastV = (lastV + 0.02 * w) / 1.02; d[i] = lastV * 3.2; } // brown-ish
    const wind = AC.createBufferSource(); wind.buffer = buf; wind.loop = true;
    windFilter = AC.createBiquadFilter(); windFilter.type = 'bandpass';
    windFilter.frequency.value = 480; windFilter.Q.value = 0.55;
    windGain = AC.createGain(); windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(AC.destination); wind.start();
  } catch (e) { /* audio optional */ }
}
addEventListener('pointerdown', initSfx, { once: true });
addEventListener('pointerdown', e => {
  if (drive.phase === 'poster' && drive.phaseT > 0.35) endPoster();
  // الافتتاحية قابلة للتخطي بلمسة في أي لحظة بعد مهلة قصيرة، ولا تحبس اللاعب
  if (drive.phase === 'cinematic' && cine.t > 0.6 && !cine.skipping) skipCinematic();
});
function tone(f0, f1, dur, type = 'sine', gain = 0.05, delay = 0) {
  if (!AC || settings.muted) return;
  const t0 = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function sfx(name) {
  sfxCounts[name] = (sfxCounts[name] || 0) + 1;
  if (settings.muted) return; initSfx();
  const rich = qualityTier !== 'eco';
  if (name === 'offer') { tone(660, 660, .09, 'square', .04); tone(880, 880, .14, 'square', .04, .1); }
  else if (name === 'accept') { tone(988, 988, .08, 'square', .05); tone(1319, 1319, .22, 'square', .05, .08); }
  else if (name === 'decline') tone(330, 220, .2, 'triangle', .05); // soft: refusal never punished
  else if (name === 'blocked') tone(160, 140, .18, 'square', .05);
  else if (name === 'success') { tone(988, 988, .08, 'square', .05); tone(1319, 1319, .2, 'square', .05, .08);
    if (rich) { tone(1568, 1568, .26, 'sine', .06, .2); tone(2093, 2093, .3, 'sine', .04, .3); } }
  else if (name === 'crash') tone(120, 45, .35, 'sawtooth', .12);
  else if (name === 'thud') tone(90, 55, .18, 'triangle', .09);
  else if (name === 'fuel') { tone(523, 784, .25, 'triangle', .06); }
  // بيئة الافتتاحية إجرائياً: باب، مضخة وقود، فرملة، عصافير صباح، تشغيل محرك
  else if (name === 'door') { tone(140, 70, .16, 'triangle', .10); tone(70, 45, .22, 'sine', .08, .03); }
  else if (name === 'pump') { tone(880, 880, .07, 'square', .025); tone(1175, 1175, .09, 'square', .025, .12); }
  else if (name === 'brake') tone(2400, 1500, .7, 'sine', .012);
  else if (name === 'bird') { const f0 = 2600 + Math.random() * 900;
    tone(f0, f0 * 1.25, .09, 'sine', .016); tone(f0 * 1.1, f0 * 0.9, .11, 'sine', .014, .13); }
  else if (name === 'engineStart') { tone(60, 130, .55, 'sawtooth', .05); tone(45, 90, .6, 'square', .03, .05); }
}

// ---------- route geometry (real Guelmim -> Dakhla, OSRM/OSM data) ----------
const RP = window.ROUTE_DATA.points; // [lon, lat, km, elev, zone, coastKm]
const LON0 = RP[0][0], LAT0 = RP[0][1];
const toXZ = (lon, lat) => ({ x: (lon - LON0) * 99 * UNITS_PER_KM, z: -(lat - LAT0) * 110.6 * UNITS_PER_KM });
function pointAt(km) {
  km = clamp(km, 0, ROUTE_TOTAL_KM);
  let lo = 0, hi = RP.length - 1;
  while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (RP[mid][2] <= km) lo = mid; else hi = mid; }
  const a = RP[lo], b = RP[Math.min(hi, RP.length - 1)];
  const t = b[2] > a[2] ? (km - a[2]) / (b[2] - a[2]) : 0;
  const lon = lerp(a[0], b[0], t), lat = lerp(a[1], b[1], t);
  const p = toXZ(lon, lat);
  const pa = toXZ(a[0], a[1]), pb = toXZ(b[0], b[1]);
  let dx = pb.x - pa.x, dz = pb.z - pa.z; const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
  return { x: p.x, z: p.z, dx, dz, zone: a[4], coastKm: a[5] };
}
const rightOf = p => ({ x: -p.dz, z: p.dx }); // facing travel direction, right hand side
function placeOnRoute(obj, km, lat, y = 0) {
  const p = pointAt(km), r = rightOf(p);
  obj.position.set(p.x + r.x * lat, y, p.z + r.z * lat);
  obj.rotation.y = Math.atan2(p.dx, p.dz);
  return p;
}

// ---------- renderer / scene: pink-purple sunset ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false; // بلا ظلال فورية على الهاتف
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // Tone Mapping
renderer.toneMappingExposure = 1.08;
$('scene').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd96a8a, 90, 430);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1200);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- فروع حقيقية: آسا / السمارة / الوطية (OSRM/OSM، ODbL) ----------
const branchGroup = new THREE.Group(); scene.add(branchGroup);
function branchRibbon(pts, label, km) {
  const pos = [], idx = [];
  pts.forEach(([lon, lat], i) => {
    const p = toXZ(lon, lat);
    const q = toXZ(...pts[Math.min(i + 1, pts.length - 1)]);
    let dx = q.x - p.x, dz = q.z - p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    pos.push(p.x - dz * 3.4, 0.03, p.z + dx * 3.4, p.x + dz * 3.4, 0.03, p.z - dx * 3.4);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x3a3340, roughness: .95 }));
  branchGroup.add(mesh);
  // تجمع مبانٍ عند نهاية الفرع (مدينة حقيقية الموضع، كتل إجرائية)
  const end = toXZ(...pts[pts.length - 1]);
  const town = new THREE.Group(); town.position.set(end.x, 0, end.z);
  const bm = new THREE.MeshStandardMaterial({ color: 0xe8d9c4, roughness: .9 });
  for (let i = 0; i < 42; i++) {
    const h = 2.5 + ((i * 37) % 10) * .55;
    const b = new THREE.Mesh(new THREE.BoxGeometry(4 + (i % 4), h, 4 + ((i * 3) % 4)), bm);
    const a = i * 2.399, r = 7 + (i % 9) * 3.2;
    b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r); town.add(b);
  }
  branchGroup.add(town);
  return mesh;
}
if (window.GEO_BRANCHES) {
  branchRibbon(window.GEO_BRANCHES.assa.pts, 'آسا', window.GEO_BRANCHES.assa.km);
  branchRibbon(window.GEO_BRANCHES.smara.pts, 'السمارة', window.GEO_BRANCHES.smara.km);
  branchRibbon(window.GEO_BRANCHES.elouatia.pts, 'الوطية', window.GEO_BRANCHES.elouatia.km);
}

const hemi = new THREE.HemisphereLight(0xffc4d8, 0xc98a5a, 1.15); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffc98a, 2.1);
sun.castShadow = false; // إضاءة اتجاهية واحدة، بلا ظلال فورية
if (Q.shadow) sun.shadow.mapSize.set(Q.shadow, Q.shadow);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, far: 260 });
scene.add(sun); scene.add(sun.target);

// gradient sky dome (procedural, follows player). ألوانها uniforms حتى تتبدل
// بين ليل الافتتاحية وصباحها وغروب اللعب بلا إعادة بناء.
const skyUniforms = {
  uHorizon: { value: new THREE.Color(1.0, 0.62, 0.42) },
  uPink: { value: new THREE.Color(0.94, 0.42, 0.62) },
  uViolet: { value: new THREE.Color(0.36, 0.20, 0.55) },
};
const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 16, 10),
  new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: skyUniforms,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 uHorizon; uniform vec3 uPink; uniform vec3 uViolet;
      void main(){ float h=clamp(normalize(vP).y,0.0,1.0);
      vec3 c=mix(uHorizon,uPink,smoothstep(0.0,0.22,h)); c=mix(c,uViolet,smoothstep(0.2,0.75,h));
      gl_FragColor=vec4(c,1.0); }` }));
scene.add(sky);
const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(46, 24),
  new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }));
scene.add(sunDisc);


const matCache = new Map();
const mat = (c, r = 0.9, extra = {}) => {
  const key = c + '|' + r + '|' + (extra.metalness || 0) + '|' + (extra.emissive || 0);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra }));
  return matCache.get(key);
};
function box(w, h, d, c, x = 0, y = 0, z = 0, r) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, r));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
function cyl(rt, rb, h, c, x = 0, y = 0, z = 0, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(c));
  m.position.set(x, y, z); m.castShadow = true; return m;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 2; return t;
}

// ---------- ground, sea, road ribbon pool ----------
const sandTex = canvasTex(128, 128, (g) => {
  g.fillStyle = '#d9a066'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < .5 ? '#c98d52' : '#e8b57e';
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
});
sandTex.wrapS = sandTex.wrapT = THREE.RepeatWrapping; sandTex.repeat.set(60, 60);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900),
  new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 900, 56, 56),
  new THREE.MeshStandardMaterial({ color: 0x2e6f9e, roughness: 0.35, metalness: 0.1 }));
sea.rotation.x = -Math.PI / 2; sea.position.y = -0.15; scene.add(sea);

const roadMats = [];
const roadTex = canvasTex(128, 128, (g) => {
  g.fillStyle = '#3c3a40'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) { g.fillStyle = Math.random() < .5 ? '#45434b' : '#333138';
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  g.fillStyle = '#f5e9d0'; g.fillRect(3, 0, 4, 128); g.fillRect(121, 0, 4, 128);
  g.fillRect(61, 8, 6, 52); // centre dash
});
roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
// Volumetric Light تقريبي خفيف: توهج شمسي إضافي + ضباب، بلا post-processing
const glowTex = canvasTex(128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,214,160,0.85)'); gr.addColorStop(0.4, 'rgba(255,150,120,0.35)');
  gr.addColorStop(1, 'rgba(255,120,150,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
sunGlow.scale.set(520, 520, 1); scene.add(sunGlow);
// نجوم وقمر لليل الافتتاحية (A): نقاط واحدة، العدد حسب الجودة
const starGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) {
    const a = Math.random() * Math.PI * 2, e = 0.12 + Math.random() * 1.25, r = 760;
    pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    pos[i * 3 + 1] = Math.sin(e) * r;
    pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
}
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
  color: 0xdfe8ff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 }));
stars.frustumCulled = false; scene.add(stars);
const moon = new THREE.Mesh(new THREE.CircleGeometry(30, 24),
  new THREE.MeshBasicMaterial({ color: 0xe8eef8, fog: false, transparent: true, opacity: 0 }));
scene.add(moon);
sunGlow.material.transparent = true;
// أوقات اليوم: ليل غامض (A) / صباح صحراوي (B-E) / غروب اللعب المعتمد (F فصاعداً)
const TOD = {
  night:   { hemi: 0.45, hemiC: 0x44548a, sun: 0.35, sunC: 0x8fa8d8, fog: 0x141c33,
             horizon: [0.10, 0.12, 0.24], pink: [0.13, 0.14, 0.32], violet: [0.03, 0.04, 0.12],
             exposure: 0.92, stars: 1, sunDisc: 0, glow: 0 },
  morning: { hemi: 1.25, hemiC: 0xcfe0f2, sun: 2.3, sunC: 0xffe3b8, fog: 0xd8c9b8,
             horizon: [0.98, 0.82, 0.62], pink: [0.72, 0.78, 0.90], violet: [0.38, 0.55, 0.82],
             exposure: 1.02, stars: 0, sunDisc: 0.55, glow: 0.35 },
  sunset:  { hemi: 1.15, hemiC: 0xffc4d8, sun: 2.1, sunC: 0xffc98a, fog: 0xd96a8a,
             horizon: [1.0, 0.62, 0.42], pink: [0.94, 0.42, 0.62], violet: [0.36, 0.20, 0.55],
             exposure: 1.08, stars: 0, sunDisc: 1, glow: 1 },
};
const _todA = new THREE.Color(), _todB = new THREE.Color();
function setTimeOfDay(from, to, k) {
  const A = TOD[from], B = TOD[to]; k = clamp(k, 0, 1);
  hemi.intensity = lerp(A.hemi, B.hemi, k);
  hemi.color.copy(_todA.set(A.hemiC)).lerp(_todB.set(B.hemiC), k);
  sun.intensity = lerp(A.sun, B.sun, k);
  sun.color.copy(_todA.set(A.sunC)).lerp(_todB.set(B.sunC), k);
  scene.fog.color.copy(_todA.set(A.fog)).lerp(_todB.set(B.fog), k);
  for (const [u, key] of [[skyUniforms.uHorizon, 'horizon'], [skyUniforms.uPink, 'pink'],
                          [skyUniforms.uViolet, 'violet']])
    u.value.set(lerp(A[key][0], B[key][0], k), lerp(A[key][1], B[key][1], k),
                lerp(A[key][2], B[key][2], k));
  renderer.toneMappingExposure = lerp(A.exposure, B.exposure, k);
  const starK = lerp(A.stars, B.stars, k);
  stars.material.opacity = starK; stars.visible = starK > 0.02;
  starGeo.setDrawRange(0, qualityTier === 'eco' ? 180 : qualityTier === 'balanced' ? 340 : 500);
  moon.material.opacity = starK * 0.95; moon.visible = starK > 0.02;
  sunDisc.material.transparent = true;
  sunDisc.material.opacity = lerp(A.sunDisc, B.sunDisc, k);
  sunDisc.visible = sunDisc.material.opacity > 0.02;
  sunGlow.material.opacity = lerp(A.glow, B.glow, k);
}
const ROAD_W = 7.6, SEG_KM = 0.25, SEG_N = 44;
const roadSegs = [];
for (let i = 0; i < SEG_N; i++) {
  const rm = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95 });
  roadMats.push(rm);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, SEG_KM * UNITS_PER_KM + 0.6), rm);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; scene.add(m); roadSegs.push(m);
}
// Instancing: عواكس جانبية بمثيلات InstancedMesh (نداء رسم واحد)
const reflectorGeo = new THREE.BoxGeometry(0.09, 0.75, 0.09);
const reflectors = new THREE.InstancedMesh(reflectorGeo,
  new THREE.MeshStandardMaterial({ color: 0xf5e9d0, roughness: 0.5, emissive: 0x664422 }), SEG_N * 2);
reflectors.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(reflectors);
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1);
function layoutRoad(centerKm) {
  const startKm = Math.floor((centerKm - 1.5) / SEG_KM) * SEG_KM;
  for (let i = 0; i < SEG_N; i++) {
    const km = startKm + i * SEG_KM + SEG_KM / 2;
    const p = pointAt(clamp(km, 0, ROUTE_TOTAL_KM));
    const m = roadSegs[i];
    m.position.set(p.x, 0.02, p.z);
    m.rotation.z = -Math.atan2(p.dx, p.dz);
    m.visible = km > -0.4 && km < ROUTE_TOTAL_KM + 0.4;
    for (let sIdx = 0; sIdx < 2; sIdx++) {
      const r = rightOf(p), lat = sIdx === 0 ? 4.15 : -4.15;
      _e.set(0, Math.atan2(p.dx, p.dz), 0); _q.setFromEuler(_e);
      _v.set(p.x + r.x * lat, 0.37, p.z + r.z * lat);
      _m4.compose(_v, _q, _s1);
      reflectors.setMatrixAt(i * 2 + sIdx, _m4);
    }
  }
  reflectors.instanceMatrix.needsUpdate = true;
}

// صخور ونخل وحشائش وكثبان وأعمدة بـInstancedMesh (نداء رسم لكل نوع)
const PROP_N = 30;
function instancedOf(geo, color, rough = 1) {
  const m = new THREE.InstancedMesh(geo,
    new THREE.MeshStandardMaterial({ color, roughness: rough }), PROP_N);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false; scene.add(m); return m;
}
const propMeshes = [
  instancedOf(new THREE.ConeGeometry(9, 3.2, 7), 0xe0aa6e),              // dune
  instancedOf(new THREE.DodecahedronGeometry(1.0, 0), 0x9a7a5c),         // rock
  instancedOf(new THREE.CylinderGeometry(0.14, 0.22, 4.6, 6), 0x8a6a48), // palm trunk
  instancedOf(new THREE.ConeGeometry(1.9, 0.7, 7), 0x4a7a4a),            // palm crown
  instancedOf(new THREE.ConeGeometry(0.55, 0.9, 6), 0x7a9a4e),           // grass tuft
  instancedOf(new THREE.CylinderGeometry(0.09, 0.11, 6.4, 6), 0x6a5a4a), // pole
];
const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(),
      _pe = new THREE.Euler(), _pv = new THREE.Vector3(), _ps = new THREE.Vector3();
function layoutProps(centerKm) {
  const base = Math.floor(centerKm / 0.5);
  for (let i = 0; i < PROP_N; i++) {
    const idx = base - 3 + i, km = idx * 0.5 + hash(idx) * 0.3;
    const type = ((idx % 6) + 6) % 6;
    const visible = i < Q.props && km > 0 && km < ROUTE_TOTAL_KM;
    const p = pointAt(clamp(km, 0, ROUTE_TOTAL_KM)), r = rightOf(p);
    const side = hash(idx * 3) < 0.72 ? 1 : -1;
    const lat = side * (10 + hash(idx * 7) * 26);
    const s = 0.8 + hash(idx * 13) * 0.9;
    const yBase = [1.2, 0.5, 2.3, 4.75, 0.4, 3.2][type];
    _pe.set(0, hash(idx * 11) * 3, type === 2 ? 0.1 : 0); _pq.setFromEuler(_pe);
    _pv.set(p.x + r.x * lat, yBase * s, p.z + r.z * lat);
    for (let t = 0; t < propMeshes.length; t++) {
      const on = visible && (t === type || (type === 2 && t === 3));
      _ps.setScalar(on ? s : 0.0001);
      if (t === 3 && type === 2) _pv.y = 4.75 * s; else _pv.y = yBase * s;
      _pm.compose(_pv, _pq, _ps);
      propMeshes[t].setMatrixAt(i, _pm);
    }
  }
  for (const m of propMeshes) m.instanceMatrix.needsUpdate = true;
}

// Splines: أسلاك كهرباء/هاتف بمنحنيات QuadraticBezier (تدلٍّ طبيعي) على أعمدة
// بمحاذاة الطريق قرب المحطات فقط، خفيفة ومقصوصة بالمسافة (تختفي في eco).
const wireGroup = new THREE.Group(); scene.add(wireGroup);
const wireMat = new THREE.LineBasicMaterial({ color: 0x2a2030, transparent: true, opacity: 0.85 });
let wireBucket = '';
function layoutWires(centerKm) {
  const st = nearestStation(centerKm);
  const near = Math.abs(st.km - centerKm) < 1.15 && qualityTier !== 'eco';
  wireGroup.visible = near;
  if (!near) return;
  const bucket = st.id;
  if (bucket === wireBucket) return;
  wireBucket = bucket;
  while (wireGroup.children.length) {
    const c = wireGroup.children.pop();
    c.geometry?.dispose(); wireGroup.remove(c);
  }
  const poleKm = [];
  for (let k = st.km - 0.9; k <= st.km + 0.9; k += 0.18)
    if (k > 0.05 && k < ROUTE_TOTAL_KM - 0.05) poleKm.push(k);
  const tops = poleKm.map(k => {
    const p = pointAt(k), r = rightOf(p);
    const base = new THREE.Vector3(p.x + r.x * 6.4, 0, p.z + r.z * 6.4);
    const pole = cyl(0.07, 0.09, 6.6, 0x5a4a3a, base.x, 3.3, base.z, 6);
    wireGroup.add(pole);
    const cross = box(1.5, 0.09, 0.09, 0x5a4a3a, base.x, 6.25, base.z);
    cross.rotation.y = Math.atan2(p.dx, p.dz); wireGroup.add(cross);
    return { base, p, r };
  });
  for (let i = 0; i < tops.length - 1; i++) {
    // حزم غير متساوية: عدد الأسلاك وإزاحاتها وتدلّيها يختلف من مقطع لآخر،
    // وكلها عند lat 6.4 بعيداً عن مسار الكاميرا (~lat 1.9)
    const bundle = [[-0.62, 0.85], [0.62, 0.7], [0.1, 1.05], [-0.25, 0.6]]
      .filter((_, bi) => hash(i * 13 + bi * 7 + st.km) > (bi < 2 ? 0 : 0.45));
    for (const [off, sag] of bundle) {
      const a = tops[i], b = tops[i + 1];
      const pa = a.base.clone(); pa.y = 6.28; pa.x += a.r.x * off; pa.z += a.r.z * off;
      const pb = b.base.clone(); pb.y = 6.28; pb.x += b.r.x * off; pb.z += b.r.z * off;
      const mid = pa.clone().lerp(pb, 0.5); mid.y -= sag; // catenary sag by weight
      const curve = new THREE.QuadraticBezierCurve3(pa, mid, pb);
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(10));
      wireGroup.add(new THREE.Line(geo, wireMat));
    }
  }
}

// ---------- procedural figures guided by the reference sheets ----------
// Man: light-blue daraa, brown embroidery, beard, sunglasses, sandals.
// Woman: black satin melhfa floor-length wrap, gold earrings. Camel: sandy
// dromedary, single hump, darker mane, rope halter. Van: silver kei minivan,
// black bumpers/rails, steel wheels, NO brand logo.
function makeMan(seated = false) {
  const g = new THREE.Group();
  const robeH = seated ? 0.95 : 1.5;
  const robe = cyl(0.30, seated ? 0.42 : 0.46, robeH, 0x74b4ea, 0, robeH / 2 + (seated ? 0.42 : 0.06), 0, 9);
  robe.material = mat(0x74b4ea, 0.55); g.add(robe);
  // brown embroidery panel on chest
  const emb = box(0.30, 0.62, 0.05, 0xa06828, 0, robeH - 0.18 + (seated ? 0.42 : 0.06), 0.27);
  emb.rotation.x = -0.1; g.add(emb);
  g.add(box(0.16, 0.16, 0.05, 0xa06828, -0.24, robeH + (seated ? 0.30 : -0.06), 0.22));
  g.add(box(0.16, 0.16, 0.05, 0xa06828, 0.24, robeH + (seated ? 0.30 : -0.06), 0.22));
  const headY = robeH + (seated ? 0.62 : 0.28);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), mat(0xc98d64, 0.7));
  head.position.y = headY; head.castShadow = true; g.add(head);
  const beard = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), mat(0x2a1c12, 0.95));
  beard.position.set(0, headY - 0.09, 0.05); beard.scale.set(0.92, 0.85, 0.92); g.add(beard);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.172, 12, 8), mat(0x3a2a1a, 0.95));
  hair.position.set(0, headY + 0.045, -0.02); hair.scale.set(1, 0.72, 1); g.add(hair);
  g.add(box(0.30, 0.085, 0.05, 0x14141a, 0, headY + 0.02, 0.155, 0.3)); // sunglasses
  const armL = cyl(0.075, 0.10, 0.78, 0x74b4ea, -0.40, robeH - 0.25 + (seated ? 0.42 : 0.06), seated ? 0.22 : 0, 7);
  const armR = armL.clone(); armR.position.x = 0.40;
  if (seated) { armL.rotation.x = armR.rotation.x = -0.95; }
  else { armL.rotation.z = 0.16; armR.rotation.z = -0.16; }
  g.add(armL, armR);
  if (!seated) { g.add(box(0.13, 0.05, 0.30, 0x8a5a30, -0.16, 0.03, 0.05)); g.add(box(0.13, 0.05, 0.30, 0x8a5a30, 0.16, 0.03, 0.05)); }
  g.userData.headY = headY;
  return g;
}
function makeWoman(seated = false) {
  const g = new THREE.Group();
  const satin = mat(0x17171c, 0.38);
  const robeH = seated ? 0.95 : 1.52;
  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.27, seated ? 0.40 : 0.44, robeH, 10), satin);
  robe.position.y = robeH / 2 + (seated ? 0.42 : 0.05); robe.castShadow = true; g.add(robe);
  // diagonal wrap fold
  const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.36, 0.55, 10, 1, true), satin);
  fold.position.y = robeH - 0.35 + (seated ? 0.42 : 0.05); fold.rotation.z = 0.28; g.add(fold);
  const headY = robeH + (seated ? 0.60 : 0.26);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), mat(0xd9a075, 0.7));
  head.position.y = headY; head.castShadow = true; g.add(head);
  const wrap = new THREE.Mesh(new THREE.SphereGeometry(0.185, 12, 10), satin);
  wrap.position.set(0, headY + 0.035, -0.045); wrap.scale.set(1, 1.12, 1); g.add(wrap);
  const drape = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 9), satin);
  drape.position.set(0, headY - 0.42, -0.13); g.add(drape);
  // gold earrings
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 6, 12), mat(0xd9a441, 0.35, { metalness: 0.7 }));
    e.position.set(sx * 0.16, headY - 0.10, 0.02); g.add(e);
  }
  if (!seated) {
    const arm = cyl(0.065, 0.09, 0.7, 0x17171c, 0.36, robeH - 0.3, 0.05, 7);
    arm.rotation.z = -0.5; arm.rotation.x = -0.4; g.add(arm); // signalling arm
    g.userData.waveArm = arm;
    g.add(box(0.12, 0.05, 0.27, 0x8a5a30, -0.15, 0.03, 0.04)); g.add(box(0.12, 0.05, 0.27, 0x8a5a30, 0.15, 0.03, 0.04));
  }
  return g;
}
function makeCamel() {
  const g = new THREE.Group();
  const coat = 0xc99a68, dark = 0x8a5f38;
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 9), mat(coat, 0.95));
  body.scale.set(0.72, 0.78, 1.35); body.position.y = 1.72; body.castShadow = true; g.add(body);
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), mat(coat, 0.95));
  hump.scale.set(0.75, 0.85, 1.0); hump.position.set(0, 2.28, -0.08); hump.castShadow = true; g.add(hump);
  const mane = box(0.16, 0.30, 0.85, dark, 0, 2.62, -0.08); g.add(mane);
  // U-shaped neck: two angled cylinders + head
  const neck1 = cyl(0.17, 0.23, 1.05, coat, 0, 1.95, 1.12, 8); neck1.rotation.x = 0.55; g.add(neck1);
  const neck2 = cyl(0.14, 0.17, 0.95, coat, 0, 2.55, 1.42, 8); neck2.rotation.x = -0.28; g.add(neck2);
  const neckMane = box(0.10, 1.15, 0.22, dark, 0, 2.35, 1.18); neckMane.rotation.x = 0.18; g.add(neckMane);
  const head = box(0.30, 0.34, 0.72, coat, 0, 3.02, 1.72); head.rotation.x = 0.25; g.add(head);
  g.add(box(0.24, 0.20, 0.30, 0xd9b183, 0, 2.92, 2.08)); // muzzle
  for (const sx of [-1, 1]) g.add(cyl(0.045, 0.06, 0.16, dark, sx * 0.14, 3.24, 1.52, 6)); // ears
  for (const [lx, lz] of [[-0.34, 0.72], [0.34, 0.72], [-0.34, -0.78], [0.34, -0.78]]) {
    g.add(cyl(0.10, 0.075, 1.05, coat, lx, 0.95, lz, 7));
    g.add(cyl(0.07, 0.06, 0.85, coat, lx, 0.42, lz + (lz > 0 ? 0.05 : -0.05), 7));
    g.add(box(0.20, 0.09, 0.30, dark, lx, 0.05, lz + 0.08));
  }
  const tail = cyl(0.035, 0.05, 0.95, dark, 0, 1.55, -1.22, 6); tail.rotation.x = -0.25; g.add(tail);
  // rope halter / chest loop
  const rope = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.028, 6, 16), mat(0x5a4632, 1));
  rope.position.set(0, 2.05, 1.28); rope.rotation.x = 0.5; g.add(rope);
  g.userData.headParts = [head];
  return g;
}
// Scene prop only (decision: two rifles stay beside the characters, never fired,
// no interaction, no ammo, no aiming).
function makeRifleProp() {
  // معلّق فقط بحزام على عمود المظلة، لا في اليد أبداً، بلا مؤشر تصويب،
  // ولا يظهر في صور التصوير أو الواجهة (يُخفى عند الالتقاط).
  const g = new THREE.Group();
  const barrel = cyl(0.022, 0.022, 0.95, 0x2c2c30, 0, -0.1, 0, 6); g.add(barrel);
  g.add(box(0.055, 0.55, 0.11, 0x6a4a2a, 0, -0.62, 0.02));
  g.add(box(0.045, 0.20, 0.07, 0x3a3a3e, 0, -0.32, 0.05));
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 6, 14), mat(0x5a4632, 1));
  strap.position.y = 0.42; g.add(strap);
  g.rotation.z = 0.06;
  return g;
}
function makeCrate() { const g = new THREE.Group();
  g.add(box(0.62, 0.5, 0.62, 0x9a7a4e, 0, 0.25, 0)); g.add(box(0.66, 0.07, 0.66, 0x8a6a40, 0, 0.52, 0)); return g; }

// ---------- the silver kei van (no brand logo) + visible flour/sugar ----------
const plateCanvas = document.createElement('canvas'); plateCanvas.width = 256; plateCanvas.height = 64;
const plateTex = new THREE.CanvasTexture(plateCanvas);
function drawPlate(text) {
  const g = plateCanvas.getContext('2d');
  g.fillStyle = '#f4f1e6'; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = '#222'; g.lineWidth = 5; g.strokeRect(3, 3, 250, 58);
  g.fillStyle = '#1a1a2e'; g.font = 'bold 34px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText((text || 'eyuniq.one').slice(0, 14), 128, 34);
  plateTex.needsUpdate = true;
}
function sackTexture(label, stripe) {
  return canvasTex(128, 128, (g) => {
    g.fillStyle = '#efe6d4'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = stripe; g.fillRect(0, 14, 128, 18); g.fillRect(0, 96, 128, 18);
    g.fillStyle = '#4a3620'; g.font = 'bold 40px system-ui, sans-serif';
    g.textAlign = 'center'; g.fillText(label, 64, 78);
  });
}
const flourTex = sackTexture('دقيق', '#b83a3a'), sugarTex = sackTexture('سكر', '#2a6ab8');
function makeSack(kind) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.34),
    new THREE.MeshStandardMaterial({ map: kind === 'flour' ? flourTex : sugarTex, roughness: 0.95 }));
  m.castShadow = true; return m;
}
function makeVan() {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  const silver = mat(0xe2e6ec, 0.38, { metalness: 0.35 });
  const glass = mat(0x1c2733, 0.18, { metalness: 0.4 });
  const black = mat(0x1e1e22, 0.8);
  const add = (mesh, parent = body) => { parent.add(mesh); return mesh; };
  // main shell: cab + cargo box with open rear so sacks stay visible
  const shell = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.28, 3.1), silver);
  shell.position.set(0, 1.28, -0.55); shell.castShadow = true; add(shell);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.05, 1.15), silver);
  cab.position.set(0, 1.12, 1.55); cab.castShadow = true; add(cab);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.62, 0.42), silver);
  nose.position.set(0, 0.82, 2.28); nose.castShadow = true; add(nose);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.78, 0.06), glass);
  windshield.position.set(0, 1.52, 2.06); windshield.rotation.x = -0.32; add(windshield);
  for (const sx of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.95), glass);
    win.position.set(sx * 0.94, 1.42, 1.55); add(win);                       // cab window
    const win2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 1.05), glass);
    win2.position.set(sx * 0.94, 1.48, 0.28); add(win2);                     // sliding-door window
    const win3 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.85), glass);
    win3.position.set(sx * 0.94, 1.48, -1.05); add(win3);                    // rear window
    add(box(0.05, 0.09, 2.9, 0x2a2a2e, sx * 0.945, 0.92, -0.5));             // black side stripe
    add(box(0.05, 0.07, 0.34, 0x2a2a2e, sx * 0.95, 1.12, 0.95));             // door handle
    const mirror = box(0.09, 0.30, 0.18, 0x1e1e22, sx * 1.06, 1.48, 2.02); add(mirror);
    const rail = cyl(0.035, 0.035, 2.5, 0x1e1e22, sx * 0.72, 2.02, -0.4, 6);
    rail.rotation.x = Math.PI / 2; add(rail);                                 // roof rail
  }
  add(box(1.9, 0.34, 0.22, 0x1e1e22, 0, 0.48, 2.5));                          // front bumper
  add(box(1.9, 0.34, 0.22, 0x1e1e22, 0, 0.48, -2.18));                        // rear bumper
  for (const sx of [-1, 1]) {
    add(box(0.42, 0.24, 0.07, 0xffe9b0, sx * 0.62, 0.92, 2.5, 0.3));         // headlights
    add(box(0.16, 0.42, 0.07, 0xc22e2e, sx * 0.82, 1.05, -2.12));            // tail lights
  }
  // open rear: dark interior + stacked sacks (visible cargo)
  const interior = box(1.7, 1.2, 0.1, 0x241a14, 0, 1.26, -1.72); interior.castShadow = false; add(interior);
  const sacks = new THREE.Group(); sacks.position.set(0, 0, -1.95); add(sacks);
  const sackSpots = [[-0.45, 0.88, 0], [0.2, 0.88, 0], [-0.12, 1.3, 0], [0.5, 1.3, -0.05], [-0.45, 1.3, -0.05], [0.05, 1.68, 0]];
  sackSpots.forEach(([x, y, z], i) => { const s = makeSack(i % 2 ? 'sugar' : 'flour');
    s.position.set(x, y, z); s.rotation.y = (i % 3 - 1) * 0.12; sacks.add(s); });
  // writable plate, rear + front
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  const plateR = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.2), plateMat);
  plateR.position.set(0, 0.52, -2.3); plateR.rotation.y = Math.PI; add(plateR);
  const plateF = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.2), plateMat);
  plateF.position.set(0, 0.5, 2.62); add(plateF);
  // wheels: steel rim + hubcap, rotate while driving
  const wheels = [];
  for (const [wx, wz] of [[-0.88, 1.62], [0.88, 1.62], [-0.88, -1.42], [0.88, -1.42]]) {
    const w = new THREE.Group(); w.position.set(wx, 0.37, wz);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.26, 14), black);
    tyre.rotation.z = Math.PI / 2; tyre.castShadow = true; w.add(tyre);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.28, 12),
      mat(0xb9bcc2, 0.35, { metalness: 0.6 }));
    rim.rotation.z = Math.PI / 2; w.add(rim);
    body.add(w); wheels.push(w);
  }
  // seats + steering wheel + seated driver (visible in cab) + passenger figure
  add(box(0.58, 0.16, 0.55, 0x3a3f4a, -0.46, 0.86, 1.42));
  add(box(0.58, 0.16, 0.55, 0x3a3f4a, 0.46, 0.86, 1.42));
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 8, 18), black);
  wheel.position.set(-0.46, 1.22, 1.92); wheel.rotation.x = -0.5; add(wheel);
  const driver = makeMan(true); driver.position.set(-0.46, 0.55, 1.38); driver.scale.setScalar(0.92);
  add(driver);
  const passenger = makeWoman(true); passenger.position.set(0.46, 0.55, 1.38);
  passenger.scale.setScalar(0.9); passenger.visible = false; add(passenger);
  // توهج مصابيح أمامية لليل الافتتاحية (Sprite خفيف، بلا إضاءة إضافية مكلفة)
  const headGlows = [];
  for (const sx of [-0.62, 0.62]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    sp.position.set(sx, 0.92, 2.75); sp.scale.set(2.3, 2.3, 1); add(sp); headGlows.push(sp);
  }
  g.userData = { body, wheels, sacks, driver, passenger, wheel, plateR, plateF, headGlows,
    cabParts: [cab, windshield] };
  return g;
}
const van = makeVan(); scene.add(van);
// ظل تماس بسيط بدل الظلال الفورية
const blobShadow = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20),
  new THREE.MeshBasicMaterial({ color: 0x2a1030, transparent: true, opacity: 0.32, depthWrite: false }));
blobShadow.rotation.x = -Math.PI / 2; blobShadow.scale.set(0.75, 1.5, 1);
blobShadow.position.y = 0.04; scene.add(blobShadow);
drawPlate(settings.plate);

// ---------- traffic: relatively dense, avoids the player ----------
const TRAFFIC_COLORS = [0xd8d8dc, 0xb83a3a, 0x2a6ab8, 0xe0a83a, 0x4a7a5a, 0x8a8f98, 0xf0ead8];
function makeTrafficVehicle(i) {
  const g = new THREE.Group(); const truck = i % 4 === 3;
  const c = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
  if (truck) {
    g.add(box(2.1, 1.5, 1.6, c, 0, 1.25, 2.2));
    g.add(box(2.2, 2.0, 4.6, 0xe8e2d4, 0, 1.55, -1.2));
    g.add(box(1.9, 0.7, 0.08, 0x1c2733, 0, 1.6, 3.02));
  } else {
    g.add(box(1.8, 0.62, 3.9, c, 0, 0.68, 0));
    g.add(box(1.66, 0.58, 2.0, 0x1c2733, 0, 1.22, -0.15));
  }
  for (const [wx, wz] of [[-0.85, 1.35], [0.85, 1.35], [-0.85, -1.35], [0.85, -1.35]]) {
    const w = cyl(0.36, 0.36, 0.26, 0x1a1a1e, wx, 0.36, wz, 10); w.rotation.z = Math.PI / 2; g.add(w);
  }
  // Emission: مصابيح أمامية وخلفية مضيئة عند الغسق
  const hl = new THREE.MeshStandardMaterial({ color: 0xffe9b0, emissive: 0xffd98a, emissiveIntensity: 2.4 });
  const tl = new THREE.MeshStandardMaterial({ color: 0xc22e2e, emissive: 0xff2e2e, emissiveIntensity: 1.6 });
  for (const sx of [-0.58, 0.58]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.06), hl);
    h.position.set(sx, truck ? 0.95 : 0.72, truck ? 3.02 : 1.97); g.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.06), tl);
    t.position.set(sx, truck ? 0.95 : 0.72, truck ? -3.52 : -1.97); g.add(t);
  }
  scene.add(g);
  return { mesh: g, km: 0, lat: 1.9, laneLat: 1.9, speed: 60, dir: 1, avoidShift: 0 };
}
const traffic = [];
for (let i = 0; i < 18; i++) traffic.push(makeTrafficVehicle(i));
function spawnTraffic(v, playerKm, aheadBias = 0) {
  v.dir = Math.random() < 0.55 ? 1 : -1;
  v.laneLat = v.dir > 0 ? 1.9 : -1.9;
  v.lat = v.laneLat; v.avoidShift = 0;
  v.speed = v.dir > 0 ? 45 + Math.random() * 35 : 55 + Math.random() * 40;
  const span = 2.6;
  v.km = clamp(playerKm + (Math.random() * span - span * 0.32) + aheadBias, 0.3, ROUTE_TOTAL_KM - 0.3);
  if (Math.abs(v.km - playerKm) < 0.35) v.km += v.km > playerKm ? 0.5 : -0.5;
}

// ---------- station scenery + safe points + Laayoune landmark ----------
function signMesh(text, w = 3.4) {
  const tex = canvasTex(512, 128, (g) => {
    g.fillStyle = '#14532d'; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(6, 6, 500, 116);
    g.fillStyle = '#fff'; g.font = 'bold 58px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 68);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  return m;
}
const stationGroups = new Map();
function buildStation(st, idx) {
  const g = new THREE.Group();
  const sign = signMesh(st.name + '  ' + Math.round(st.km) + ' كم');
  sign.position.set(0, 3.1, 0); g.add(sign);
  g.add(cyl(0.07, 0.09, 3.1, 0x777777, -1.3, 1.55, 0, 6));
  g.add(cyl(0.07, 0.09, 3.1, 0x777777, 1.3, 1.55, 0, 6));
  // Instancing بروحه: مبانٍ بتنويع ارتفاع/عرض/تراجع حتى لا يتشابه جاران،
  // PBR بتنويع لون وخشونة وبقع داكنة حتى لا يبدو سطح جديداً مسطحاً.
  const winSpots = [];
  let bx = 6.2;
  for (let bi = 0; bi < 6; bi++) {
    const h1 = hash(idx * 31 + bi * 7), h2 = hash(idx * 17 + bi * 13), h3 = hash(idx * 23 + bi * 3);
    const bw = 2.6 + h1 * 2.6, bh = 2.0 + h2 * 2.6, bd = 3 + h3 * 1.8;
    const setback = 7.2 + h3 * 3.4;                 // تراجع متفاوت عن الطريق
    const bz = -9 + bi * 3.6 + h1 * 1.2;
    const tone = [0xe8dcc4, 0xdcc39e, 0xe2d2b2, 0xd8c8a8, 0xead9bc, 0xcdb894][(idx + bi) % 6];
    const b = box(bw, bh, bd, tone, setback, bh / 2, bz, 0.82 + h2 * 0.16);
    g.add(b);
    g.add(box(bw + 0.18, 0.16, bd + 0.18, 0xb89a72, setback, bh + 0.08, bz, 0.95)); // roof lip
    if (h1 > 0.45) g.add(box(0.9, 0.55, 0.9, 0xcbb894, setback, bh + 0.4, bz)); // roof tank/box
    // stain patch low on wall (worn, not new)
    g.add(box(0.06, bh * 0.4, bd * 0.5, 0xa8895e, setback - bw / 2 - 0.02, bh * 0.22, bz, 1));
    // windows on road-facing wall; ~60% lit warm at dusk (Emission)
    const cols = Math.max(1, Math.floor(bd / 1.1)), rowsN = Math.max(1, Math.floor(bh / 1.15));
    for (let cx = 0; cx < cols; cx++) for (let ry = 0; ry < rowsN; ry++) {
      const lit = hash(idx * 101 + bi * 37 + cx * 11 + ry * 5) < 0.6;
      winSpots.push({ x: setback - bw / 2 - 0.04, y: 0.85 + ry * 1.12,
        z: bz - bd / 2 + 0.65 + cx * 1.1, lit,
        warm: hash(idx * 7 + bi + cx + ry) });
    }
    bx += bw;
  }
  g.add(box(1.1, 1.7, 0.1, 0x4a3620, 5.6, 0.85, -1.4));
  // Emission windows: one InstancedMesh per station, warm varied colours
  const winGeo = new THREE.PlaneGeometry(0.52, 0.68);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const wins = new THREE.InstancedMesh(winGeo, winMat, winSpots.length);
  const wm = new THREE.Matrix4(), wq = new THREE.Quaternion()
    .setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0));
  const warmA = new THREE.Color(0xffc98a), warmB = new THREE.Color(0xff9d5c),
        darkWin = new THREE.Color(0x27313d), tmpC = new THREE.Color();
  winSpots.forEach((w, i) => {
    wm.compose(new THREE.Vector3(w.x, w.y, w.z), wq, new THREE.Vector3(1, 1, 1));
    wins.setMatrixAt(i, wm);
    wins.setColorAt(i, w.lit ? tmpC.copy(warmA).lerp(warmB, w.warm) : darkWin);
  });
  if (wins.instanceColor) wins.instanceColor.needsUpdate = true;
  g.add(wins);
  // street lamp with emissive head at dusk
  g.add(cyl(0.06, 0.08, 4.6, 0x555a60, 4.6, 2.3, 5.5, 6));
  const lampHead = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb45c, emissiveIntensity: 2.2 }));
  lampHead.position.set(4.6, 4.65, 5.5); g.add(lampHead);
  if (st.fuel) { // fuel canopy + pumps (at the town's real position, not invented pump coords)
    g.add(box(5.5, 0.22, 4.5, 0xb83a7d, 5.6, 3.4, 4.5));
    for (const px of [3.6, 7.6]) g.add(cyl(0.09, 0.09, 3.4, 0x999999, px, 1.7, 4.5, 6));
    g.add(box(0.55, 1.25, 0.45, 0xc22e2e, 4.8, 0.62, 4.5));
    g.add(box(0.55, 1.25, 0.45, 0xe0a83a, 6.4, 0.62, 4.5));
  }
  if (st.workshop) {
    g.add(box(4.6, 2.8, 4, 0x9aa0a8, 8, 1.4, -8));
    g.add(box(3.2, 2.1, 0.12, 0x3a3f4a, 5.75, 1.05, -8));
    const ws = signMesh('ورشة', 2.2); ws.position.set(5.7, 3.1, -8); ws.rotation.y = -Math.PI / 2; g.add(ws);
  }
  // safe stopping shelter: shade + bench, off the carriageway
  g.add(box(2.6, 0.14, 2.2, 0xa06828, -0.5, 2.35, 7));
  for (const [px, pz] of [[-1.6, 6.1], [0.6, 6.1], [-1.6, 7.9], [0.6, 7.9]])
    g.add(cyl(0.06, 0.06, 2.35, 0x6a5a4a, px, 1.17, pz, 6));
  g.add(box(1.9, 0.12, 0.5, 0x8a6a48, -0.5, 0.55, 7.4));
  if (st.id === 'laayoune') { // landmark gate + two towers (identity, neutral)
    for (const sx of [-1, 1]) {
      g.add(box(1.6, 9, 1.6, 0xe8dcc4, sx * 5.2, 4.5, -14));
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.8, 4), mat(0x2a7a6a, 0.8));
      cap.position.set(sx * 5.2, 9.9, -14); cap.rotation.y = Math.PI / 4; cap.castShadow = true; g.add(cap);
    }
    g.add(box(12, 1.1, 1.4, 0xe8dcc4, 0, 7.6, -14));
    const arch = signMesh('العيون', 4.5); arch.position.set(0, 6.2, -13.2); g.add(arch);
  }
  if (idx % 3 === 1) { const camel = makeCamel(); camel.position.set(4.5, 0, 10.5);
    camel.rotation.y = 0.7; camel.scale.setScalar(0.92); camel.name = 'stationCamel'; g.add(camel); }
  placeOnRoute(g, st.km, 8.6);
  g.visible = false; scene.add(g); stationGroups.set(st.id, g);
  return g;
}
STATIONS.forEach(buildStation);

// heroine safe point (km 6): woman in black melhfa + her camel + crate with
// the second rifle prop beside her; first rifle prop beside the driver at start.
const heroinePoint = new THREE.Group();
const heroineFigure = makeWoman(false); heroineFigure.position.set(0, 0, 0);
heroinePoint.add(heroineFigure);
const heroineCamel = makeCamel(); heroineCamel.position.set(2.6, 0, 2.2);
heroineCamel.rotation.y = -0.5; heroinePoint.add(heroineCamel);
heroinePoint.add(box(2.6, 0.14, 2.2, 0xa06828, 0, 2.35, 0.6));
for (const [px, pz] of [[-1.1, -0.3], [1.1, -0.3], [-1.1, 1.5], [1.1, 1.5]])
  heroinePoint.add(cyl(0.06, 0.06, 2.35, 0x6a5a4a, px, 1.17, pz, 6));
const heroineCrate = makeCrate(); heroineCrate.position.set(-0.85, 0, 0.45); heroinePoint.add(heroineCrate);
const rifle2 = makeRifleProp(); rifle2.position.set(-1.1, 1.85, -0.3); heroinePoint.add(rifle2); // معلّق على عمود المظلة
placeOnRoute(heroinePoint, 6, 6.8); scene.add(heroinePoint);

// start loading scene figures (Guelmim): driver loading sacks, crate + rifle1
const loadingGroup = new THREE.Group();
const loaderMan = makeMan(false); loadingGroup.add(loaderMan);
const sackPile = new THREE.Group();
[[-0.4, 0.22, 0], [0.3, 0.22, 0.1], [-0.05, 0.64, 0]].forEach(([x, y, z], i) => {
  const s = makeSack(i % 2 ? 'sugar' : 'flour'); s.position.set(x, y, z); sackPile.add(s);
});
sackPile.position.set(2.6, 0, -1.6); loadingGroup.add(sackPile);
const carrySack = makeSack('flour'); carrySack.visible = false; loadingGroup.add(carrySack);
const startCrate = makeCrate(); startCrate.position.set(-1.7, 0, 1.9); loadingGroup.add(startCrate);
loadingGroup.add(cyl(0.06, 0.08, 2.6, 0x6a5a4a, -1.7, 1.3, 1.9, 6));
const rifle1 = makeRifleProp(); rifle1.position.set(-1.7, 2.05, 2.05); loadingGroup.add(rifle1); // معلّق على عمود
placeOnRoute(loadingGroup, 0, 1.9); scene.add(loadingGroup);

// waiting figures for generic travelers at their stations
const travelerFigures = new Map();
for (const t of session.travelers) {
  if (t.heroine) continue;
  const f = t.id === 'khadija' || t.id === 'fatima' || t.id === 'aicha' ? makeWoman(false) : makeMan(false);
  placeOnRoute(f, t.fromKm, 6.4); scene.add(f); travelerFigures.set(t.id, f);
}

// optional rain (off by default), light points
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(600 * 3);
for (let i = 0; i < 600; i++) { rainPos[i * 3] = (Math.random() - .5) * 70;
  rainPos[i * 3 + 1] = Math.random() * 26; rainPos[i * 3 + 2] = (Math.random() - .5) * 70; }
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xbfd9ff, size: 0.14, transparent: true, opacity: 0.75 }));
rain.visible = settings.rain; scene.add(rain);
// انعكاس طريق مبلل عند المطر الاختياري: لمعان إضافي تحت الفان + أسفلت أملس
const wetSheen = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 9),
  new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.35,
    blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffb4c8 }));
wetSheen.rotation.x = -Math.PI / 2; wetSheen.position.y = 0.045;
wetSheen.visible = settings.rain; scene.add(wetSheen);
function applyWetRoad() {
  for (const m of roadMats) {
    m.roughness = settings.rain ? 0.3 : 0.95;      // PBR: مبلل يعكس أكثر
    m.metalness = settings.rain ? 0.35 : 0;
    m.color.set(settings.rain ? 0x8f9bb0 : 0xffffff);
  }
  wetSheen.visible = settings.rain;
}
applyWetRoad();

// ---------- GLB assets (real files, GLTFLoader local, procedural fallback) ----------
// الأصول المحسّنة (Bob 3D، المصادر assets-src/bob/*.pipe): Y لأعلى، +Z للأمام
// في الأربعة بمحاور صحيحة بلا إصلاحات دوران. فان نحو 9.8k مثلث 3.32م طولاً
// بعجلات wheel_0..3 وhubcap_0..3 منفصلة بمحاورها، رجل نحو 5k مثلث 1.80م،
// امرأة نحو 6.4k، جمل نحو 5.4k وارتفاعه 2.64م. لا Rig ولا أنيميشن ولا
// خامات صور (Bob لا يضمّنها في GLB): PBR متنوع لون/خشونة/معدن/sheen/clearcoat
// وطيّات هندسية. الحركة إجرائية بمحاور عقد فقط.
const assetsState = { loaded: [], failed: [], ready: false };
function loadProgress(pct, text) {
  const bar = $('loadBar'), txt = $('loadText');
  if (bar) bar.style.width = pct + '%';
  if (txt) txt.textContent = text;
}
loadProgress(45, 'الطريق الحقيقي جاهز — جارٍ تحميل الفان والشخصيات والجمل…');
function pivotize(mesh, pivotY = null) {
  mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox, c = new THREE.Vector3();
  bb.getCenter(c);
  const py = pivotY === null ? c.y : pivotY;
  mesh.geometry.translate(-c.x, -py, -c.z);
  mesh.position.set(c.x, py, c.z);
  return c;
}
function prepGLB(root) {
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return root;
}
// محور دوران مشترك لعدة عقد (رأس وملحقاته، ذراع ويدها) بلا Rig
function pivotizeAt(mesh, px, py, pz) {
  mesh.geometry = mesh.geometry.clone();
  mesh.geometry.translate(-px, -py, -pz);
  mesh.position.set(px, py, pz);
}
const gltfLoader = new GLTFLoader();
async function loadGLB(name) {
  const gltf = await gltfLoader.loadAsync('assets/' + name + '.glb');
  assetsState.loaded.push(name);
  loadProgress(45 + assetsState.loaded.length * 13, `حُمّل ${assetsState.loaded.length} من 4 نماذج…`);
  return prepGLB(gltf.scene);
}
(async () => {
  try {
    const [vanGLB, maleGLB, femaleGLB, camelGLB] = await Promise.all(
      ['van', 'male-driver', 'female-melhfa', 'camel'].map(loadGLB));
    // --- van: hide procedural shell, keep labelled sacks/plate/seated figures
    const body = van.userData.body;
    const keep = new Set([van.userData.sacks, van.userData.driver,
      van.userData.passenger, van.userData.wheel, van.userData.plateR, van.userData.plateF]);
    for (const child of [...body.children]) if (!keep.has(child)) child.visible = false;
    vanGLB.scale.setScalar(1.18);
    const cargoNode = vanGLB.getObjectByName('cargo_sacks');
    if (cargoNode) cargoNode.visible = false; // أكياسنا الموسومة دقيق/سكر تظهر بدلها
    body.add(vanGLB);
    // عقد المقصورة للقطات الداخلية في الافتتاحية (قطع سينمائي: تُخفى مؤقتاً)
    van.userData.cabParts = ['van_body', 'van_cabin', 'glass_all']
      .map(n => vanGLB.getObjectByName(n)).filter(Boolean);
    // wheels: pivotize wheel_i + hubcap_i pairs so they spin on their axles
    const pivots = [];
    for (let i = 0; i < 4; i++) {
      const w = vanGLB.getObjectByName('wheel_' + i);
      const h = vanGLB.getObjectByName('hubcap_' + i);
      if (!w) continue;
      const c = pivotize(w); if (h) pivotize(h);
      const pivot = new THREE.Group();
      pivot.position.copy(w.position);
      vanGLB.add(pivot); pivot.add(w); if (h) pivot.add(h);
      w.position.set(0, 0, 0); if (h) h.position.set(0, 0, 0);
      pivots.push(pivot);
    }
    if (pivots.length === 4) van.userData.wheels = pivots;
    van.userData.sacks.position.set(0, -0.08, -1.98);
    van.userData.plateR.position.set(0, 0.52, -2.02);
    van.userData.plateF.position.set(0, 0.5, 2.02);
    // --- seated driver/passenger: GLB figures, lower body hidden in cab (no Rig)
    const mkSeated = (src, x) => {
      const grp = new THREE.Group();
      const fig = src.clone(true); fig.scale.setScalar(0.68);
      grp.add(fig); grp.position.set(x, 0.32, 1.18);
      // رأس وملحقاته بمحور مشترك للالتفات الإجرائي في الحوار (بلا Rig)
      const head = fig.getObjectByName('head');
      if (head && head.geometry) {
        head.geometry.computeBoundingBox();
        const bb = head.geometry.boundingBox, c = new THREE.Vector3();
        bb.getCenter(c);
        const py = bb.min.y + 0.04;
        const headGroup = new THREE.Group();
        headGroup.position.set(c.x, py, c.z); fig.add(headGroup);
        for (const n of ['head', 'hair', 'beard', 'sunglasses', 'head_wrap',
                         'face_detail', 'lips']) {
          const part = fig.getObjectByName(n);
          if (!part || !part.geometry) continue;
          part.geometry = part.geometry.clone();
          part.geometry.translate(-c.x, -py, -c.z);
          part.position.set(0, 0, 0); headGroup.add(part);
        }
        grp.userData.head = headGroup;
      }
      return grp;
    };
    const glbDriver = mkSeated(maleGLB, -0.46);
    van.userData.driver.visible = false; body.add(glbDriver);
    van.userData.driver = glbDriver; van.userData.driverBaseY = 0.32;
    const glbPassenger = mkSeated(femaleGLB, 0.46);
    glbPassenger.visible = van.userData.passenger.visible;
    van.userData.passenger.visible = false; body.add(glbPassenger);
    van.userData.passenger = glbPassenger; van.userData.passengerBaseY = 0.32;
    // --- loader man in opening sequence
    loaderMan.clear(); loaderMan.add(maleGLB.clone(true));
    // --- heroine at safe point + signalling arm pivot (procedural motion)
    heroineFigure.clear();
    const heroineGLB = femaleGLB.clone(true);
    heroineFigure.add(heroineGLB);
    const arm = heroineGLB.getObjectByName('arm_R');
    if (arm) {
      arm.geometry.computeBoundingBox();
      const bb = arm.geometry.boundingBox, c = new THREE.Vector3();
      bb.getCenter(c);
      const py = bb.max.y - 0.05;
      const waveGroup = new THREE.Group();
      waveGroup.position.set(c.x, py, c.z); heroineGLB.add(waveGroup);
      for (const n of ['arm_R', 'hand_R']) {
        const part = heroineGLB.getObjectByName(n);
        if (!part || !part.geometry) continue;
        part.geometry = part.geometry.clone();
        part.geometry.translate(-c.x, -py, -c.z);
        part.position.set(0, 0, 0); waveGroup.add(part);
      }
      heroineFigure.userData.waveArm = waveGroup;
    }
    // --- camels: heroine's + station camels, head sway pivot
    const swapCamel = (holder) => {
      const c = camelGLB.clone(true);
      const headParts = ['head', 'muzzle', 'ear_L', 'ear_R', 'face_detail']
        .map(n => c.getObjectByName(n)).filter(Boolean);
      const headGroup = new THREE.Group();
      headGroup.position.set(0, 2.30, 1.10); c.add(headGroup);
      for (const part of headParts) {
        part.geometry = part.geometry.clone();
        part.geometry.translate(0, -2.30, -1.10);
        part.position.set(0, 0, 0); headGroup.add(part);
      }
      c.userData.headGroup = headGroup;
      holder.clear(); holder.add(c);
      return c;
    };
    heroineCamel.userData.glb = swapCamel(heroineCamel);
    for (const grp of stationGroups.values()) {
      const sc = grp.getObjectByName('stationCamel');
      if (sc) { const holder = new THREE.Group();
        holder.position.copy(sc.position); holder.rotation.copy(sc.rotation);
        holder.scale.copy(sc.scale); grp.add(holder); sc.visible = false;
        swapCamel(holder); }
    }
    // جمل موشن الافتتاح عند كلميم (نفس أصل GLB، رقبته تتحرك عند الاقتراب)
    const posterCamel = heroineCamel.clone(true);
    posterCamel.position.set(5.2, 0, 2.8); posterCamel.rotation.y = -0.7;
    posterCamel.visible = true; loadingGroup.add(posterCamel);
    drive.posterCamel = posterCamel;
    assetsState.ready = true;
    loadProgress(100, 'جاهز — لمسة واحدة وتبدأ الرحلة');
    msg('طونر\' بوند — حمّل وانطلق من كلميم', 2.5);
  } catch (e) {
    assetsState.failed.push(String(e && e.message || e));
    assetsState.ready = true; loadProgress(100, 'جاهز بالنماذج الإجرائية'); // fallback
    console.warn('GLB load failed, procedural fallback kept:', e);
  }
})();

// ---------- driving state ----------
const drive = {
  phase: 'poster',            // poster -> loading -> boarding -> driving
  phaseT: 0, speed: 0, lat: 1.9, latVel: 0, steerVis: 0,
  rolled: false, rollT: 0, bogged: false, bogT: 0, deflated: false,
  shake: 0, crashCool: 0, offeredFor: null, offerCool: 0, finished: false,
  camMode: 'chase', fpsEMA: 60, adaptT: 0, saveT: 0, glanceT: 0, cockpit: false, gustDone: false,
};
const input = { gas: false, brake: false, left: false, right: false };
function bindCtl(id, key) {
  const el = $(id);
  const on = e => { e.preventDefault(); input[key] = true; el.classList.add('on'); initSfx(); };
  const off = e => { e.preventDefault(); input[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off); el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bindCtl('btnGas', 'gas'); bindCtl('btnBrake', 'brake');
bindCtl('btnLeft', 'left'); bindCtl('btnRight', 'right');
const KEYMAP = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
addEventListener('keydown', e => { const k = KEYMAP[e.code]; if (k) { input[k] = true; e.preventDefault(); } });
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) input[k] = false; });

// ---------- UI helpers ----------
let msgTimer = 0;
function msg(text, hold = 3.2) { $('msg').textContent = text; msgTimer = hold; }
function rowsHTML(rows) {
  return rows.map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}</b></div>`).join('');
}
const track = $('progressTrack');
for (const st of STATIONS) {
  const t = document.createElement('div'); t.className = 'tick';
  t.style.right = (st.km / ROUTE_TOTAL_KM * 100) + '%'; track.appendChild(t);
}
function hud() {
  $('hudSpeed').textContent = Math.round(Math.abs(drive.speed));
  $('hudFuel').textContent = Math.round(session.fuel);
  const bar = $('fuelBar'); bar.style.width = session.fuel + '%';
  bar.classList.toggle('low', session.fuel < 18);
  const seatsFree = 2 - session.onboard.length;
  $('hudSeats').textContent = seatsFree === 2 ? '2 فارغان' : seatsFree === 1 ? '1 فارغ' : 'ممتلئان';
  const nf = nextFuelStation(session.km);
  $('hudNextFuel').textContent = nf
    ? `محطة وقود: ${nf.name} بعد ${Math.max(0, nf.km - session.km).toFixed(0)} كم`
    : 'لا محطة وقود أخرى — العيون قريبة';
  $('progressFill').style.width = (session.km / ROUTE_TOTAL_KM * 100) + '%';
  const m = currentMission(session);
  const dest = session.cargoLoaded && m ? stationById(m.destId) : nextStation(session.km);
  const onboard = session.onboard.length;
  $('hudDest').textContent = dest
    ? `${dest.name} ${Math.max(0, dest.km - session.km).toFixed(0)} كم`
    : 'العيون — وصلت';
}
function showSummary(title, rows) {
  $('summaryTitle').textContent = title;
  $('summaryRows').innerHTML = rowsHTML(rows);
  $('summaryPanel').classList.add('open');
  const el = $('successCheck'); el.classList.remove('play');
  void el.getBoundingClientRect(); el.classList.add('play');
  sfx('success');
}
$('summaryOk').onclick = () => { $('summaryPanel').classList.remove('open'); persist(); };

// contextual action bar near a station / safe point while slow
let actionSignature = '';
function refreshActions() {
  const bar = $('actionBar');
  const st = nearestStation(session.km);
  const nearStation = Math.abs(st.km - session.km) < 0.9;
  const slow = Math.abs(drive.speed) < 7 && drive.phase === 'driving' && !drive.rolled;
  const acts = [];
  if (drive.bogged) {
    if (!drive.deflated) acts.push(['نفّس الإطارات (ضغط 0.55)', () => {
      drive.deflated = true; msg('نُفّست الإطارات — اخرج ببطء بالبنزين'); refreshActions(true); }]);
    acts.push(['اطلب مساعدة أهل الطريق للخروج', () => doTow()]);
  } else if (session.fuel <= 0 && Math.abs(drive.speed) < 2 && drive.phase === 'driving') {
    acts.push(['انتظر مساعدة على الطريق', () => {
      msg('تنتظر… مركبة تقترب من بعيد'); dialogue('السائق: الوقود خلص، لكن الطريق لا يترك أحداً وحده.');
      setTimeout(() => { const r = roadsideHelp(session, 'wait');
        msg(`توقف سائق وشاركك ${r.units} وحدة وقود — الرحلة تطول لا تنتهي`);
        dialogue('سائق عابر: خذ، ووصّل سلامي لأهل العيون.'); sfx('fuel');
        persist(); hud(); refreshActions(true); }, 2600);
    }]);
    acts.push(['امشِ للمحطة وعد بقارورة', () => {
      const nf = nextFuelStation(session.km) || nearestStation(session.km);
      dialogue(`السائق يمشي نحو ${nf.name}… الفان ينتظر والغروب ينتظر معه.`, false, 4);
      drive.phase = 'passenger_boarding'; setFsm('passenger_boarding');
      const pp = pointAt(session.km), pr = rightOf(pp);
      const door = van.position.clone().add(new THREE.Vector3(pr.x * 1.4, 0, pr.z * 1.4));
      const away = van.position.clone().add(new THREE.Vector3(pp.dx * 14 + pr.x * 5, 0, pp.dz * 14 + pr.z * 5));
      startWalkSeq(walkerMan, door, away, () => {
        startWalkSeq(walkerMan, away, door, () => {
          const r = roadsideHelp(session, 'walk');
          drive.phase = 'driving'; setFsm('driving');
          msg(`عدت بقارورة: +${r.units} وحدة وقود`); sfx('fuel');
          persist(); hud(); refreshActions(true);
        });
      });
    }]);
  } else if (slow && nearStation) {
    const m = currentMission(session);
    if (!session.cargoLoaded && m) acts.push([`حمّل دقيق وسكر ← ${stationById(m.destId).name}`, () => {
      const r = loadCargo(session); if (r.ok) { msg('حُمّلت الأكياس — مرئية في مؤخرة الفان'); sfx('accept'); } refreshActions(true); hud(); }]);
    if (session.cargoLoaded && m && m.destId === st.id) acts.push(['سلّم الحمولة', () => doDeliverCargo()]);
    for (const id of [...session.onboard]) {
      const t = session.travelers.find(x => x.id === id);
      if (t && t.destId === st.id) acts.push([`أنزل ${t.name}`, () => doDropOff(id)]);
    }
    if (st.fuel) acts.push([`تزود بالوقود (${st.name})`, () => {
      const r = refuel(session, st);
      if (r.ok) { msg(`تزوّدت ${r.units} وحدة وقود بالتبادل`); sfx('fuel'); }
      else { msg(r.reason); sfx('blocked'); }
      persist(); hud(); refreshActions(true); }]);
    if (st.workshop) acts.push(['ورشة: إصلاح الفان والحمولة', () => {
      const r = workshopRepair(session, st);
      if (r.ok) { msg('أُصلح الفان والحمولة بالتبادل'); sfx('success'); }
      else { msg(r.reason); sfx('blocked'); }
      persist(); hud(); refreshActions(true); }]);
  }
  if (drive.rolled && drive.rollT > 1.6) acts.push(['استعد الفان على الطريق', () => recoverRoll()]);
  const sig = acts.map(a => a[0]).join('|');
  if (sig === actionSignature) return;
  actionSignature = sig;
  bar.innerHTML = '';
  bar.classList.toggle('show', acts.length > 0);
  for (const [label, fn] of acts) {
    const b = document.createElement('button'); b.className = 'actBtn'; b.textContent = label;
    b.onclick = () => { fn(); }; bar.appendChild(b);
  }
}
function doTow() {
  const r = towToStation(session);
  drive.lat = 1.9; drive.speed = 0; drive.bogged = false; drive.deflated = false; drive.bogT = 0;
  msg(`ساعدك أهل الطريق إلى ${r.station.name} — بلا مال وبلا نهاية للرحلة`); sfx('fuel');
  persist(); hud(); refreshActions(true);
}
function doDeliverCargo() {
  const r = deliverCargo(session);
  if (!r.ok) { msg(r.reason); sfx('blocked'); return; }
  showSummary('سُلّمت الحمولة', [
    ['الوجهة', stationById(r.mission.destId).name],
    ['أكياس دقيق / سكر', `${r.mission.flour} / ${r.mission.sugar}`],
    ['سلامة الحمولة', Math.round(r.integrity) + '%'],
    ['تبادل التسليم', `+${r.fuelGain} وحدة وقود`],
    ['المهمة التالية', r.next ? 'حمّل من هنا ← ' + stationById(r.next.destId).name : 'اكتملت مهمات الحمولة'],
  ]);
  persist(); hud(); refreshActions(true);
}
function doDropOff(id) {
  const t = session.travelers.find(x => x.id === id);
  const r = dropOffTraveler(session, id);
  if (!r.ok) { msg(r.reason); return; }
  van.userData.passenger.visible = false;
  const pp2 = pointAt(session.km), pr2 = rightOf(pp2);
  const door2 = van.position.clone()
    .add(new THREE.Vector3(pr2.x * 1.35 + pp2.dx * 1.1, 0, pr2.z * 1.35 + pp2.dz * 1.1));
  const shelter = van.position.clone()
    .add(new THREE.Vector3(pr2.x * 6.2, 0, pr2.z * 6.2));
  drive.phase = 'dropoff'; drive.speed = 0; setFsm('dropoff');
  startWalkSeq(t.heroine ? walkerWoman : walkerMan, door2, shelter, () => {
    drive.phase = 'driving'; setFsm('driving'); drive.glanceT = 2.2;
    dialogue(`وصل ${t.name}. ${r.applied}. الطريق يكمل بمن يركب ومن ينزل.`, true, 5);
    if (session.onboard.length) van.userData.passenger.visible = true;
    showSummary('وصل المسافر', [
    ['المسافر', t.name], ['الوجهة', stationById(t.destId).name],
    ['التبادل بلا مال', r.exchange.label],
    ['أثره على الرحلة', r.applied],
    ['ركاب على المتن', session.onboard.length],
    ]);
    persist(); hud(); refreshActions(true);
  });
}
function recoverRoll() {
  drive.rolled = false; drive.rollT = 0; drive.speed = 0; drive.lat = 1.9; drive.latVel = 0;
  msg('استُعيد الفان — أكمل بحذر'); setFsm('driving'); persist(); refreshActions(true);
}

// ---------- passenger offers at safe points ----------
function candidatesHere() {
  return session.travelers.filter(x => x.status === 'waiting' && x.cool <= 0 &&
    Math.abs(x.fromKm - session.km) < 0.45);
}
function maybeOffer() {
  if (drive.phase !== 'driving' || drive.rolled || drive.offerCool > 0) return;
  if (Math.abs(drive.speed) > 9) return;
  if ($('paxPanel').classList.contains('open') || $('summaryPanel').classList.contains('open')) return;
  const cands = candidatesHere();
  if (!cands.length || drive.offeredFor === cands.map(c => c.id).join(',')) return;
  drive.offeredFor = cands.map(c => c.id).join(',');
  $('paxTitle').textContent = cands.length > 1
    ? 'مرشحان عند نقطة آمنة — قارن واختر' : 'مسافر عند نقطة آمنة — أو تسنى';
  const wrap = $('paxCandidates'); wrap.innerHTML = '';
  for (const t of cands) {
    const info = candidateInfo(session, t);
    const card = document.createElement('div'); card.className = 'candCard';
    card.innerHTML = `<h3>${t.name}${t.heroine ? ' — بجانبها جملها' : ''}</h3>` +
      rowsHTML([
        ['الوجهة', `${info.dest.name} (${Math.round(info.dest.km - t.fromKm)} كم)`],
        ['في طريق الحمولة؟', info.onCargoRoute ? 'نعم، على الطريق' : 'خارج وجهة الحمولة'],
        ['مسافة الانحراف', info.detourKm + ' كم'],
        ['كلفة الانحراف وقوداً', info.detourFuelUnits + ' وحدة'],
        ['الأمتعة', t.luggage + (info.luggageFits ? ' — تدخل' : ' — لا تدخل الآن')],
        ['التبادل بلا مال', t.exchange.label],
        ['المقاعد الفارغة', info.seatsFree + ' / 2'],
      ]);
    const btn = document.createElement('button');
    btn.className = 'mainBtn';
    btn.textContent = info.luggageFits ? `أركب ${t.name} — يغلق مقعداً حتى النزول`
      : `لا يمكن الآن: ${info.capacityReason}`;
    btn.disabled = !info.luggageFits; // منع واضح مفهوم، بلا رسالة خطأ
    btn.onclick = () => acceptCandidate(t.id);
    card.appendChild(btn);
    wrap.appendChild(card);
  }
  $('paxPanel').classList.add('open'); setFsm('safe_stop');
  sfx('offer');
}
function acceptCandidate(id) {
  previewTraveler(session, id);
  const t = session.travelers.find(x => x.id === id);
  const r = acceptTraveler(session);
  $('paxPanel').classList.remove('open');
  if (!r.ok) { drive.offerCool = 4; return; } // الزر معطّل أصلاً عند المنع
  const fromPos = t.heroine ? heroinePoint.position.clone()
    : (travelerFigures.get(t.id)?.position.clone() || van.position.clone());
  if (t.heroine) heroineFigure.visible = false;
  else { const f = travelerFigures.get(t.id); if (f) f.visible = false; }
  const pp = pointAt(session.km), pr = rightOf(pp);
  const doorPos = van.position.clone()
    .add(new THREE.Vector3(pr.x * 1.35 + pp.dx * 1.1, 0, pr.z * 1.35 + pp.dz * 1.1));
  drive.phase = 'passenger_boarding'; drive.speed = 0; setFsm('passenger_boarding');
  msg(`${t.name} يمشي إلى مقعد الراكب…`);
  startWalkSeq(t.heroine ? walkerWoman : walkerMan, fromPos, doorPos, () => {
    van.userData.passenger.visible = true;
    drive.phase = 'driving'; setFsm('driving');
    drive.glanceT = 2.6; // نظرة كاميرا قصيرة للراكب ثم عودة، بلا سحب تحكم
    dialogue(t.heroine ? 'المرأة: شكراً. الطريق إلى طانطان طويل، والغروب يرافقنا.'
      : `${t.name}: شكراً على الوقفة. سأدلك على ما أعرف من الطريق.`);
    msg(`ركب ${t.name} — الوجهة ${stationById(t.destId).name}`); sfx('accept'); hud();
  });
  drive.offeredFor = null; drive.offerCool = 14; persist(); hud();
}
$('paxWait').onclick = () => { // تسنى: بلا عقوبة، يبقون منتظرين
  $('paxPanel').classList.remove('open');
  for (const t of candidatesHere()) { t.cool = 8; session.stats.declined++; }
  msg('تسنيت — بلا عقوبة، ما زالوا عند النقطة الآمنة إن عدت');
  sfx('decline'); drive.offeredFor = null; drive.offerCool = 8; setFsm('driving'); persist(); hud();
};

// ---------- قصة داخل القيادة: حوار بمعلم/مسافة، بلا زر ----------
let dialogueTimer = 0;
function dialogue(text, big = false, dur = 4.2) {
  const el = $('dialogue');
  el.textContent = text; el.style.display = 'block';
  el.classList.toggle('big', big);
  dialogueTimer = dur;
}
const STORY_LINES = [
  { km: 3, text: 'السائق: كلميم خلفنا، والدقيق والسكر أمانة. العيون بعيدة والغروب قريب.' },
  { km: 24, text: 'السائق: مقعدان فوق الحمولة. من يركب يبدل الرحلة، ومن يتسنى لا يُعاقب.' },
  { km: 88, text: 'رأس أومليل. البحر يقترب، والريح تحمل ملحاً ورملاً.' },
  { km: 151, text: 'الوطية. محطات الوقود قليلة ومعلومة، والخطة نصف الطريق.' },
  { km: 242, text: 'أخفنير. هنا يهدأ الطريق ويتكلم الصمت.' },
  { km: 342, text: 'طرفاية. نصف الرحلة تقريباً، والحمولة ما زالت سليمة إن أحسنت القيادة.' },
  { km: 442, text: 'العيون. معالم المدينة تلوح، والسماء وردية فوقها.' },
  { km: 342, text: 'طرفاية. البحر قريب والطريق يضيق بالذكريات.' },
  { km: 402, text: 'الدورة. العيون تقترب، والفان يعرف الطريق الآن.' },
];
let storyIdx = 0;
function stepStory() {
  if (drive.phase !== 'driving' || Math.abs(drive.speed) < 18) return;
  while (storyIdx < STORY_LINES.length && session.km >= STORY_LINES[storyIdx].km) {
    dialogue(STORY_LINES[storyIdx].text); storyIdx++;
  }
}

// ---------- start / resume / settings / photo / sound ----------
function startRowsHTML() {
  const m = currentMission(session);
  return rowsHTML([
    ['المسار', 'كلميم ← طانطان ← أخفنير ← الطاح ← طرفاية ← العيون · فروع: آسا والسمارة والوطية'],
    ['الحمولة الأولى', m ? `${m.flour} أكياس دقيق + ${m.sugar} سكر ← ${stationById(m.destId).name}` : '—'],
    ['الوقود', Math.round(session.fuel) + ' / ' + TANK + ' — أول محطة طانطان 128 كم'],
    ['محطات الوقود', 'كلميم 0 · طانطان 128 · الوطية 150 · كم 221 · أخفنير 240 · نايلة 261 · كم 303 · طرفاية 342 · الطاح 379 · العيون 446 (OpenStreetMap)'],
    ['المقاعد', 'مقعدان فوق الحمولة — التبادل وقود ومعلومة ومختصر، بلا مال'],
  ]);
}
$('startRows').innerHTML = startRowsHTML();
if (savedProgress) $('resumeBtn').style.display = '';
function beginDrive(resume) {
  if (resume && savedProgress) {
    Object.assign(session, { km: savedProgress.km, fuel: savedProgress.fuel,
      knowledge: savedProgress.knowledge || 0, missionIndex: savedProgress.missionIndex,
      cargoLoaded: savedProgress.cargoLoaded, cargoIntegrity: savedProgress.cargoIntegrity,
      vehicleDamage: savedProgress.vehicleDamage, onboard: savedProgress.onboard || [] });
    session.stats = { ...session.stats, ...(savedProgress.stats || {}) };
    (savedProgress.travelers || []).forEach((st, i) => { if (session.travelers[i]) session.travelers[i].status = st; });
    if (session.onboard.length) van.userData.passenger.visible = true;
    if (session.travelers[0].status !== 'waiting') heroineFigure.visible = false;
    drive.phase = 'driving'; setFsm('driving'); loadingGroup.visible = false;
    msg('أكملت رحلتك من حيث توقفت');
  } else {
    loadCargo(session);
    startCinematic(); // افتتاحية سينمائية A-F، قابلة للتخطي بلمسة
  }
  $('startPanel').classList.remove('open');
  traffic.forEach(v => spawnTraffic(v, session.km, 0.8));
  hud(); persist();
}
$('startBtn').onclick = () => { initSfx(); beginDrive(false); };
$('resumeBtn').onclick = () => { initSfx(); beginDrive(true); };

function applyQuality() {
  Q = QUALITY[qualityTier];
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.pr));
  renderer.shadowMap.enabled = Q.shadow > 0;
  sun.castShadow = Q.shadow > 0;
  if (Q.shadow) sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  document.body.dataset.quality = qualityTier;
  // محدد الجودة يبدل تفاصيل المشهد نفسه بلا إعادة بناء: توهج/أسلاك/مطر/مرور
  sunGlow.visible = qualityTier !== 'eco';
  wireBucket = ''; // يعيد تقييم الأسلاك عند الجودة الجديدة
  rainGeo.setDrawRange(0, qualityTier === 'eco' ? 250 : 600);
  dustGeo.setDrawRange(0, qualityTier === 'eco' ? 140 : qualityTier === 'balanced' ? 320 : 600);
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
}
function syncSettingsUI() {
  $('qualitySel').value = settings.quality;
  $('plateInput').value = settings.plate;
  $('rainChk').checked = settings.rain;
  $('shakeChk').checked = settings.reduceShake;
  $('muteChk').checked = settings.muted;
  $('soundBtn').textContent = settings.muted ? 'الصوت: صامت' : 'الصوت: يعمل';
}
syncSettingsUI();
const openSettings = () => { syncSettingsUI(); $('settingsPanel').classList.add('open'); };
$('settingsBtn').onclick = openSettings;
$('startSettingsBtn').onclick = openSettings;
$('settingsClose').onclick = () => {
  settings.quality = $('qualitySel').value;
  settings.plate = $('plateInput').value.trim() || 'eyuniq.one';
  settings.rain = $('rainChk').checked;
  settings.reduceShake = $('shakeChk').checked;
  settings.muted = $('muteChk').checked;
  rain.visible = settings.rain; applyWetRoad();
  drawPlate(settings.plate);
  qualityTier = settings.quality;
  applyQuality(); syncSettingsUI(); syncCineSoundBtn(); persist();
  if (settings.muted) voiceStop('mute');
  musicSetStage(MUSIC.stage);
  $('settingsPanel').classList.remove('open');
  msg('حُفظت الإعدادات محلياً');
};
const camBtn = document.createElement('button');
camBtn.className = 'toolBtn'; camBtn.id = 'camBtn'; camBtn.textContent = 'كاميرا: خلفية';
$('toolbar').appendChild(camBtn);
camBtn.onclick = () => {
  drive.cockpit = !drive.cockpit;
  camBtn.textContent = drive.cockpit ? 'كاميرا: مقصورة' : 'كاميرا: خلفية';
  msg(drive.cockpit ? 'منظور المقصورة — السائق بجانبك' : 'منظور ثالث خلف الفان');
};
// سجل رحلة بسيط
const logBtn = document.createElement('button');
logBtn.className = 'toolBtn'; logBtn.id = 'logBtn'; logBtn.textContent = 'سجل الرحلة';
$('toolbar').appendChild(logBtn);
logBtn.onclick = () => {
  const s = arrivalSummary(session);
  showSummary('سجل الرحلة', [
    ['المسافة', s.km + ' / 447 كم'], ['حمولات سُلّمت', s.cargoDelivered],
    ['مسافرون وصلوا', s.passengersDelivered], ['تبادلات بلا مال', s.exchanges],
    ['معرفة الطريق', s.knowledge + ' / 3'], ['انقلابات', s.rollovers],
    ['الوقود', s.fuel + ' / 100'],
  ]);
};
$('soundBtn').onclick = () => {
  setMuted(!settings.muted);
  if (!settings.muted) sfx('accept');
};
let photoAngle = 0;
const PHOTO_ANGLES = ['زاوية منخفضة أمامية', 'زاوية جانبية متتبعة', 'زاوية خلفية عالية'];
$('photoBtn').onclick = () => { // تصوير خفيف بزوايا سينمائية، بلا كسر التحكم
  const p = pointAt(session.km), r = rightOf(p);
  const vp = van.position;
  const angles = [
    [vp.x + p.dx * 9 - r.x * 6, 1.6, vp.z + p.dz * 9 - r.z * 6],
    [vp.x - r.x * 12, 2.6, vp.z - r.z * 12],
    [vp.x - p.dx * 13 + r.x * 5, 8.5, vp.z - p.dz * 13 + r.z * 5],
  ];
  const ang = angles[photoAngle % 3];
  camera.position.set(ang[0], ang[1], ang[2]);
  camera.lookAt(vp.x, 1.1, vp.z);
  rifle1.visible = false; rifle2.visible = false; // لا سلاح في الصور الترويجية
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  rifle1.visible = true; rifle2.visible = true;
  const img = $('photoThumb'); img.src = url; img.style.display = 'block';
  const a = document.createElement('a'); a.href = url;
  a.download = 'toner-bond-' + Math.round(session.km) + 'km.png'; a.click();
  msg('لقطة: ' + PHOTO_ANGLES[photoAngle % 3] + ' — اضغط مجدداً لزاوية أخرى'); photoAngle++; sfx('accept');
};


// ---------- تسع تقنيات حركة/مشهد بمفاتيح فحص (?fx=1 يبدأ بها مطفأة) ----------
// Walk Cycle + Foot IK + Spring Bones على نسختين إجرائيتين بأطراف منفصلة
// (GLB بلا Rig فلا مشي منها؛ تبقى للساكن والجالس)، Golden Hour، Gerstner،
// Fresnel، GPU Particles للغبار، State Machine، Spring Arm للكاميرا.
const FX_KEYS = ['walk', 'footIK', 'springBones', 'goldenHour', 'gerstner',
  'fresnel', 'particles', 'stateMachine', 'springArm'];
const FX_LABELS = { walk: 'Walk Cycle', footIK: 'Foot IK', springBones: 'Spring Bones',
  goldenHour: 'Golden Hour', gerstner: 'Gerstner Waves', fresnel: 'Fresnel',
  particles: 'GPU Particles (غبار)', stateMachine: 'State Machine', springArm: 'Spring Arm' };
const fxMode = new URLSearchParams(location.search).has('fx');
const FX = {};
for (const k of FX_KEYS) FX[k] = !fxMode; // في وضع الفحص تبدأ مطفأة، تُفعّل واحدة واحدة
if (fxMode) {
  const panel = document.createElement('div');
  panel.id = 'fxPanel';
  panel.style.cssText = 'position:fixed;z-index:30;top:120px;right:8px;background:rgba(20,5,26,.88);' +
    'border:1px solid #ffd9a0;border-radius:14px;padding:10px 12px;font-size:13px;line-height:1.9';
  panel.innerHTML = '<b style="color:#ffd9a0">فحص التقنيات التسع</b>' + FX_KEYS.map(k =>
    `<label style="display:block"><input type="checkbox" data-fx="${k}"> ${FX_LABELS[k]}</label>`).join('');
  document.body.appendChild(panel);
  panel.addEventListener('change', e => { FX[e.target.dataset.fx] = e.target.checked; applyFx(); });
}
function applyFx() {
  // Golden Hour: شمس منخفضة وسماء وردية/بنفسجية وظلال طويلة ووجوه مقروءة
  if (FX.goldenHour) {
    hemi.intensity = 1.15; hemi.color.set(0xffc4d8); sun.intensity = 2.1;
    sun.color.set(0xffc98a); renderer.toneMappingExposure = 1.08;
    scene.fog.color.set(0xd96a8a); sky.visible = true; sunGlow.visible = qualityTier !== 'eco';
  } else {
    hemi.intensity = 1.35; hemi.color.set(0xdfe8f5); sun.intensity = 2.4;
    sun.color.set(0xffffff); renderer.toneMappingExposure = 1.0;
    scene.fog.color.set(0xb8c4d4); sky.visible = false; sunGlow.visible = false;
    scene.background = new THREE.Color(0x9db8d8);
  }
  if (FX.goldenHour) scene.background = null;
  seaUniforms.uWaveAmp.value = FX.gerstner ? 1 : 0;
  seaUniforms.uFresnel.value = FX.fresnel ? 1 : 0;
  dust.visible = FX.particles;
}

// --- Gerstner + Fresnel على البحر (vertex displacement خفيف + انعكاس سماء) ---
const seaUniforms = { uTime: { value: 0 }, uWaveAmp: { value: 1 }, uFresnel: { value: 1 } };
sea.material.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, seaUniforms);
  shader.vertexShader = 'uniform float uTime; uniform float uWaveAmp;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
     // Gerstner مبسط: ثلاث موجات جيبية بإزاحة أفقية وعمودية
     vec2 wp = position.xy;
     float w1 = sin(wp.x * 0.055 + uTime * 1.15);
     float w2 = sin(wp.y * 0.042 - uTime * 0.85 + wp.x * 0.02);
     float w3 = sin((wp.x + wp.y) * 0.11 + uTime * 1.7);
     transformed.z += (w1 * 0.55 + w2 * 0.42 + w3 * 0.18) * uWaveAmp;
     transformed.x += w1 * 0.35 * uWaveAmp;
     transformed.y += w2 * 0.3 * uWaveAmp;`);
  shader.fragmentShader = 'uniform float uFresnel;\n' + shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
     // Fresnel: انعكاس وردي للسماء يزيد مع ميل زاوية النظر + خط شمس
     vec3 viewDir = normalize(vViewPosition);
     float fres = pow(1.0 - abs(dot(normalize(normal), viewDir)), 3.0);
     totalEmissiveRadiance += vec3(0.95, 0.45, 0.55) * fres * 0.55 * uFresnel;`);
};

// --- GPU Particles: غبار حول العجلات بشيدر، العدد مربوط بالجودة ---
const DUST_MAX = 600;
const dustGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(DUST_MAX * 3), seed = new Float32Array(DUST_MAX);
  for (let i = 0; i < DUST_MAX; i++) { seed[i] = Math.random();
    pos[i * 3] = (Math.random() - .5); pos[i * 3 + 1] = Math.random(); pos[i * 3 + 2] = (Math.random() - .5); }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
}
const dustUniforms = { uTime: { value: 0 }, uEmitter: { value: new THREE.Vector3() },
  uBack: { value: new THREE.Vector3(0, 0, -1) }, uIntensity: { value: 0 } };
const dust = new THREE.Points(dustGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: dustUniforms,
  vertexShader: `
    attribute float aSeed; uniform float uTime; uniform vec3 uEmitter;
    uniform vec3 uBack; uniform float uIntensity; varying float vA;
    void main() {
      float life = fract(uTime * (0.35 + aSeed * 0.4) + aSeed * 7.0);
      vec3 p = uEmitter + position * vec3(2.2, 0.4, 2.2)
        + uBack * life * 7.0 + vec3(sin(aSeed * 40.0 + uTime) * 0.6, life * 2.4, cos(aSeed * 31.0) * 0.6);
      vA = (1.0 - life) * uIntensity;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = (10.0 + life * 42.0) * (120.0 / -mv.z) * 0.14;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying float vA;
    void main() {
      vec2 c = gl_PointCoord - 0.5;
      float a = smoothstep(0.5, 0.08, length(c)) * vA * 0.4;
      gl_FragColor = vec4(0.92, 0.72, 0.5, a);
    }`,
}));
dust.frustumCulled = false; scene.add(dust);

// --- نسختان إجرائيتان بأطراف منفصلة للمشي (دراعة / ملحفة) ---
function makeWalker(kind) {
  const isMan = kind === 'man';
  const robeC = isMan ? 0x74b4ea : 0x17171c;
  const g = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.98; g.add(hips);
  const torso = cyl(0.24, 0.34, 0.78, robeC, 0, 0.34, 0, 9); hips.add(torso);
  if (isMan) { hips.add(box(0.26, 0.5, 0.05, 0xa06828, 0, 0.42, 0.26)); }
  else { const drape = cyl(0.30, 0.40, 0.62, robeC, 0, 0.30, -0.06, 9); hips.add(drape); }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), mat(isMan ? 0xc98d64 : 0xd9a075, 0.7));
  head.position.y = 0.92; head.castShadow = true; hips.add(head);
  if (isMan) {
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat(0x2a1c12, 0.95));
    beard.position.set(0, 0.83, 0.05); beard.scale.set(0.92, 0.85, 0.92); hips.add(beard);
    hips.add(box(0.28, 0.08, 0.05, 0x14141a, 0, 0.94, 0.14, 0.3));
  } else {
    const wrap = new THREE.Mesh(new THREE.SphereGeometry(0.175, 12, 10), mat(0x17171c, 0.38));
    wrap.position.set(0, 0.96, -0.04); wrap.scale.set(1, 1.12, 1); hips.add(wrap);
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.013, 6, 12), mat(0xd9a441, 0.35, { metalness: 0.7 }));
      e.position.set(sx * 0.15, 0.82, 0.02); hips.add(e);
    }
  }
  const mkArm = (sx) => {
    const sh = new THREE.Group(); sh.position.set(sx * 0.32, 0.62, 0); hips.add(sh);
    sh.add(cyl(0.085, 0.11, 0.52, robeC, 0, -0.24, 0, 7));           // sleeve
    const el = new THREE.Group(); el.position.y = -0.48; sh.add(el);
    el.add(cyl(0.045, 0.04, 0.42, isMan ? 0xc98d64 : 0xd9a075, 0, -0.2, 0, 6));
    return { sh, el };
  };
  const mkLeg = (sx) => {
    const hip = new THREE.Group(); hip.position.set(sx * 0.14, -0.02, 0); hips.add(hip);
    hip.add(cyl(0.085, 0.07, 0.48, robeC, 0, -0.24, 0, 7));          // thigh under robe
    const knee = new THREE.Group(); knee.position.y = -0.48; hip.add(knee);
    knee.add(cyl(0.055, 0.045, 0.46, isMan ? 0xc98d64 : 0x2a2a30, 0, -0.23, 0, 6));
    knee.add(box(0.11, 0.05, 0.27, 0x8a5a30, 0, -0.47, 0.06));      // sandal
    return { hip, knee };
  };
  // Spring Bones: ألواح قماش سفلية بنوابض (أطراف الدراعة/الملحفة)
  const cloth = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(a) * 0.30, 0.06, Math.cos(a) * 0.30);
    pivot.rotation.y = a;
    const panel = box(0.34, 0.72, 0.035, robeC, 0, -0.34, 0.02);
    pivot.add(panel); hips.add(pivot);
    cloth.push({ pivot, ang: 0, vel: 0, phase: i * 1.3 });
  }
  g.userData = { hips, head, armL: mkArm(-1), armR: mkArm(1), legL: mkLeg(-1), legR: mkLeg(1),
    cloth, phase: 0, speed: 0, kind };
  return g;
}
// two-bone IK في المستوى السهمي: هدف قدم (z أمامي، y عمودي) نسبة للورك
function solveLegIK(leg, targetZ, targetY) {
  const L1 = 0.48, L2 = 0.48;
  let dy = -targetY, dz = targetZ;
  let d = Math.hypot(dy, dz); d = clamp(d, 0.2, L1 + L2 - 0.015);
  const cosKnee = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const kneeBend = Math.PI - Math.acos(cosKnee);              // انثناء الركبة
  const cosHip = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const hipToTarget = Math.atan2(dz, dy);                     // من العمودي
  leg.hip.rotation.x = -(hipToTarget - Math.acos(cosHip));
  leg.knee.rotation.x = kneeBend;
}
function animateWalker(w, dt, moveSpeed, t) {
  const u = w.userData;
  u.speed = moveSpeed;
  const stride = 0.78;
  if (FX.walk && moveSpeed > 0.05) u.phase += (moveSpeed / stride) * Math.PI * dt;
  const ph = u.phase, moving = FX.walk && moveSpeed > 0.05;
  const swing = moving ? Math.sin(ph) : 0;
  // أذرع وساقان متعاكسة + ارتفاع/انخفاض الجسم مع كل خطوة
  u.armL.sh.rotation.x = swing * 0.62; u.armR.sh.rotation.x = -swing * 0.62;
  u.armL.el.rotation.x = -0.25 - Math.max(0, -swing) * 0.4;
  u.armR.el.rotation.x = -0.25 - Math.max(0, swing) * 0.4;
  u.hips.position.y = 0.98 + (moving ? Math.abs(Math.cos(ph)) * 0.045 : Math.sin(t * 1.8) * 0.008);
  u.hips.rotation.z = moving ? Math.sin(ph) * 0.05 : 0;
  const groundY = -0.96; // نسبة للورك
  for (const [leg, off] of [[u.legL, 0], [u.legR, Math.PI]]) {
    const p = ph + off;
    if (!moving) { leg.hip.rotation.x = 0; leg.knee.rotation.x = 0.04; continue; }
    if (FX.footIK) {
      // قدم ملامسة تثبت وتتحرك للخلف بسرعة التقدم (بلا تزحلق)، وأخرى تتأرجح بقوس
      const cycle = ((p / (Math.PI * 2)) % 1 + 1) % 1;
      let fz, fy;
      if (cycle < 0.5) { const k = cycle / 0.5; fz = lerp(0.34, -0.34, k); fy = groundY; }
      else { const k = (cycle - 0.5) / 0.5; fz = lerp(-0.34, 0.34, k);
        fy = groundY + Math.sin(k * Math.PI) * 0.17; }
      solveLegIK(leg, fz, fy + 0.96);
    } else {
      leg.hip.rotation.x = Math.sin(p) * 0.58;
      leg.knee.rotation.x = Math.max(0, -Math.cos(p)) * 0.75 + 0.05;
    }
  }
  // Spring Bones: قماش يتأخر عن الجسم مع الخطوة والريح، بنابض مخمّد
  for (const c of u.cloth) {
    const target = FX.springBones
      ? Math.sin(ph * 2 + c.phase) * 0.10 * (moving ? 1 : 0.3)
        + clamp(moveSpeed * 0.09, 0, 0.22) + Math.sin(t * 2.3 + c.phase) * 0.035
      : 0;
    if (FX.springBones) {
      const accel = (target - c.ang) * 42 - c.vel * 6.5;
      c.vel += accel * dt; c.ang += c.vel * dt;
    } else { c.ang = 0; c.vel = 0; }
    c.pivot.rotation.x = c.ang;
  }
}
const walkerMan = makeWalker('man'); walkerMan.visible = false; loadingGroup.add(walkerMan);
const walkerWoman = makeWalker('woman'); walkerWoman.visible = false; scene.add(walkerWoman);

// --- State Machine صريحة: انتقالات قانونية فقط ---
const FSM = {
  poster: ['loading', 'driving', 'cinematic'],
  cinematic: ['driving'],
  loading: ['walking', 'driving'],
  walking: ['boarding', 'driving'],
  boarding: ['driving'],
  driving: ['safe_stop', 'passenger_boarding', 'dropoff', 'recovery', 'driving'],
  safe_stop: ['driving', 'passenger_boarding', 'dropoff'],
  passenger_boarding: ['driving'],
  dropoff: ['driving'],
  recovery: ['driving'],
};
drive.fsm = 'poster'; drive.fsmLog = [];
function setFsm(to) {
  if (drive.fsm === to) return true;
  if (FX.stateMachine && !(FSM[drive.fsm] || []).includes(to)) {
    console.warn(`FSM: انتقال غير قانوني ${drive.fsm} -> ${to} (رُفض)`);
    return false;
  }
  drive.fsmLog.push(drive.fsm + '->' + to);
  drive.fsm = to;
  return true;
}
// مشي مسافرة: من النقطة الآمنة إلى مقعد الراكب / من الباب إلى المظلة
const walkSeq = { active: false, t: 0, dur: 2.6, from: new THREE.Vector3(),
  to: new THREE.Vector3(), onDone: null, walker: null };
function startWalkSeq(walker, from, to, onDone) {
  walkSeq.active = true; walkSeq.t = 0; walkSeq.walker = walker;
  walkSeq.from.copy(from); walkSeq.to.copy(to); walkSeq.onDone = onDone;
  walkSeq.dur = clamp(from.distanceTo(to) / 1.35, 1.2, 4);
  walker.visible = true; walker.position.copy(from);
}
function stepWalkSeq(dt, t) {
  if (!walkSeq.active) return;
  walkSeq.t += dt;
  const k = clamp(walkSeq.t / walkSeq.dur, 0, 1);
  const w = walkSeq.walker;
  const prev = w.position.clone();
  w.position.lerpVectors(walkSeq.from, walkSeq.to, k);
  const dir = walkSeq.to.clone().sub(walkSeq.from);
  if (dir.lengthSq() > 0.01) w.rotation.y = Math.atan2(dir.x, dir.z);
  const speed = dt > 0 ? w.position.distanceTo(prev) / dt : 0;
  animateWalker(w, dt, k < 1 ? Math.max(speed, 0.8) : 0, t);
  if (k >= 1) {
    walkSeq.active = false; w.visible = false;
    const cb = walkSeq.onDone; walkSeq.onDone = null;
    if (cb) cb();
  }
}
applyFx();

function endPoster() {
  if (drive.phase !== 'poster') return;
  walkerWoman.visible = false;
  if (walkerWoman.parent === loadingGroup) scene.add(walkerWoman);
  if (drive.posterCamel) drive.posterCamel.visible = false;
  drive.phase = 'loading'; drive.phaseT = 0; setFsm('loading');
  dialogue('السائق يحمّل الدقيق والسكر. هي تسبقه إلى النقطة الآمنة عند جملها.', false, 4);
  msg('حمّل الأكياس ثم انطلق — أو المس البنزين بعد الركوب');
  // بعد التحميل القصير يركب تلقائياً إن لم يتفاعل اللاعب
  setTimeout(() => {
    if (drive.phase === 'loading') {
      drive.phase = 'boarding'; drive.phaseT = 0; setFsm('walking'); setFsm('boarding');
      msg('السائق يركب… انطلق من كلميم نحو العيون');
    }
  }, 2800);
}

// ---------- الافتتاحية السينمائية A-F (بريف 2027-01-02) ----------
// A ليل غامض من لاحق القصة + بطاقتان، B صباح وتقديم السائق والفان،
// C محطة وقود ولقاء أول، D داخل المركبة (قطع مقصورة)، E بداية التوتر،
// F عنوان ومهمة وانتقال سلس للعب من نفس الموضع والكاميرا.
// الحوار 16 مدخلاً حرفياً من data/cinematic-dialogue.js، نصاً على الشاشة
// وصوتاً مسموعاً من assets/voice/line-01..16.mp3 مع خفض الموسيقى تحته.
// الشخصيات GLB بلا Rig: التفات رأس وتمايل وإيماء إجرائي فقط، لا مشي منها
// (المشي للنسختين الإجرائيتين المفصليتين) ولا تعبير وجه.
const CINE_LINES = window.CINEMATIC_DIALOGUE || [];
// نبضة السطر لا تقصر عن مدة صوته المسموع + هامش صمت قصير
const lineDur = i => Math.max(Math.min(3.2, 1.7 + CINE_LINES[i].text.length * 0.05),
                              (VOICE_DUR[i] || 0) + 0.35);
const cineBeats = [];
{
  const add = (stage, dur, kind, extra = {}) =>
    cineBeats.push({ stage, dur, kind, ...extra });
  const line = (stage, i) => add(stage, lineDur(i), 'line', { lineIdx: i });
  const pause = (stage, dur) => add(stage, dur, 'pause');
  // A — ليل، صمت ورياح، ثم الأسطر 1-3، ثم البطاقتان على أسود
  pause('A', 2.2); line('A', 0); pause('A', 0.9); line('A', 1);
  pause('A', 0.7); line('A', 2); pause('A', 1.5);
  add('A', 2.4, 'card', { card: { big: 'SOME JOURNEYS CHANGE EVERYTHING.' } });
  add('A', 2.0, 'card', { card: { big: 'SOME TIME EARLIER' } });
  // B — صباح صحراوي، تحميل الدقيق والسكر
  pause('B', 6.5);
  // C — محطة وقود، اقترابها، الأسطر 4-9، ركوب
  pause('C', 1.8);
  for (let i = 3; i <= 8; i++) { line('C', i); if (i < 8) pause('C', 0.55); }
  add('C', 2.8, 'boarding');
  // D — داخل المركبة، الأسطر 10-13
  pause('D', 1.4);
  for (let i = 9; i <= 12; i++) { line('D', i); if (i < 12) pause('D', 0.55); }
  // E — توتر: صمت، «اوݣْف هون» وفرملة، صمت مشحون، 15، صمت، 16، حبس
  pause('E', 1.2); line('E', 13); pause('E', 1.7); line('E', 14);
  pause('E', 1.1); line('E', 15); pause('E', 1.9);
  // F — عنوان فوق المشهد، مهمة، تسليم التحكم
  add('F', 3.6, 'card', { card: { title: "CONTR'BOND",
    mid: 'TWO STRANGERS. ONE ROAD. TOO MANY SECRETS.<br>THE JOURNEY BEGINS.' },
    overScene: true });
  add('F', 2.6, 'card', { card: { big: 'MISSION 01 — THE LAST PASSENGER' },
    overScene: true });
  pause('F', 1.0);
  let acc = 0;
  for (const b of cineBeats) { b.t0 = acc; acc += b.dur; b.t1 = acc; }
}
const CINE_TOTAL = cineBeats[cineBeats.length - 1].t1;
const cineStageSpan = {};
for (const b of cineBeats) {
  if (!cineStageSpan[b.stage]) cineStageSpan[b.stage] = { t0: b.t0, t1: b.t1 };
  cineStageSpan[b.stage].t1 = b.t1;
}
const cine = { t: 0, stage: '', beatIdx: -1, skipping: false, skipT: 0, holdT: 0,
  done: false, boarded: false, brakeSfxDone: false, birdT: 0, shownLines: [] };
const smooth = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
// موضع عالمي من إحداثيات الطريق: كم + إزاحة جانبية + تقدم أمامي
function anchor(km, lat, fwd = 0, up = 0) {
  const p = pointAt(km), r = rightOf(p);
  return new THREE.Vector3(p.x + r.x * lat + p.dx * fwd, up,
                           p.z + r.z * lat + p.dz * fwd);
}
// كاميرا بإزاحة من الفان (أمامي/يمين/ارتفاع) ونظر بإزاحة مماثلة
function cineCam(camOff, lookOff, k = 1) {
  const cp = anchor(session.km, drive.lat + camOff[1], camOff[0], camOff[2]);
  const lp = anchor(session.km, drive.lat + lookOff[1], lookOff[0], lookOff[2]);
  camera.position.lerp(cp, k);
  camera.lookAt(lp);
}
const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
function cineSubtitle(beat) {
  const sub = $('cineSub'), card = $('cineCard');
  if (beat && beat.kind === 'line') {
    const L = CINE_LINES[beat.lineIdx];
    $('cineSpeaker').textContent = L.speaker === 'Male' ? 'السائق' : 'المرأة';
    $('cineLine').textContent = L.text; // حرفياً، بمسافاته المقصودة
    sub.classList.add('show');
  } else sub.classList.remove('show');
  if (beat && beat.kind === 'card') {
    const c = beat.card;
    card.innerHTML = (c.title ? `<div class="title">${c.title}</div>` : '') +
      (c.big ? `<div class="big">${c.big}</div>` : '') +
      (c.mid ? `<div class="mid">${c.mid}</div>` : '');
    card.classList.add('show');
  } else card.classList.remove('show');
}
function startCinematic() {
  cine.t = 0; cine.stage = ''; cine.beatIdx = -1; cine.skipping = false;
  cine.done = false; cine.boarded = false; cine.brakeSfxDone = false;
  cine.pumpDone = false; cine.radioDone = false; cine.cineMusicDone = false;
  cine.titleMusicDone = false;
  cine.shownLines = [];
  drive.phase = 'cinematic'; drive.phaseT = 0; setFsm('cinematic');
  drive.speed = 0; drive.lat = 3.4; session.km = 2.9; // A: لاحق القصة
  document.body.classList.add('cine');
  $('dialogue').style.display = 'none'; dialogueTimer = 0;
  // المشاة في فضاء العالم أثناء الافتتاحية
  scene.add(walkerMan); scene.add(walkerWoman); scene.add(carrySack);
  walkerMan.visible = false; walkerWoman.visible = false;
  van.userData.driver.visible = true; van.userData.passenger.visible = false;
  heroineFigure.visible = false;
  musicSetStage('off');
  voicePreload(); // طلب ملفات الأسطر الستة عشر مبكراً حتى لا تتأخر عند ظهورها
  syncCineSoundBtn();
  msg('');
}
function finishCinematic(skipped) {
  if (cine.done) return; cine.done = true;
  voiceStop(skipped ? 'skip' : 'finish');
  // حالة نهاية واحدة للمشاهدة والتخطي: هي على المتن، الفان واقف على الكتف
  if (!session.onboard.includes('melhfa')) {
    previewTraveler(session, 'melhfa'); acceptTraveler(session);
  }
  if (skipped) { session.km = 3.3; drive.lat = 3.4; }
  drive.speed = 0;
  van.userData.driver.visible = true; van.userData.passenger.visible = true;
  setVanGhost(false);
  for (const sp of van.userData.headGlows || []) sp.material.opacity = 0;
  walkerMan.visible = false; walkerWoman.visible = false; carrySack.visible = false;
  loadingGroup.visible = false; heroineFigure.visible = false;
  setTimeOfDay('sunset', 'sunset', 1);
  cineSubtitle(null);
  $('cineFade').style.opacity = '0';
  document.body.classList.remove('cine');
  // الكاميرا عند هدف المطاردة نفسه: لا قفز عند تسليم التحكم
  const p = pointAt(session.km), r = rightOf(p);
  camera.position.set(p.x - p.dx * 11.5 + r.x * drive.lat * 0.25, 5.2,
                      p.z - p.dz * 11.5 + r.z * drive.lat * 0.25);
  camVel.set(0, 0, 0);
  drive.phase = 'driving'; setFsm('driving');
  traffic.forEach(v => spawnTraffic(v, session.km, 0.9));
  // الأغنية لا تنطفئ عند التخطي ولا عند نهاية المشاهدة: تستمر من راديو
  // المركبة في اللعب (إصلاح عطل «الأغنية لم تُسمع» على هاتف أيوب).
  musicSetStage('radio');
  msg('هي معك الآن — أكمل الطريق نحو طانطان، والوقود بلا مال: تبادل فقط', 5);
  hud(); persist();
}
function skipCinematic() {
  if (drive.phase !== 'cinematic' || cine.skipping) return;
  voiceStop('skip'); // الصوت يقف فوراً، لا ينتظر تلاشي الشاشة
  cine.skipping = true; cine.skipT = 0; // تلاشٍ قصير ثم نفس حالة النهاية
}
$('cineSkip').addEventListener('pointerdown', e => { e.stopPropagation(); skipCinematic(); });
// زر كتم داخل الافتتاحية: يوقف الحوار والموسيقى فوراً، ولمسه لا تخطي المشهد
function syncCineSoundBtn() {
  const b = $('cineSound');
  if (b) b.textContent = settings.muted ? 'الصوت: صامت' : 'الصوت: يعمل';
}
function setMuted(m) {
  settings.muted = m; syncSettingsUI(); syncCineSoundBtn(); persist();
  if (m) voiceStop('mute');
  musicSetStage(MUSIC.stage); // يخفض الموسيقى للصفر أو يعيدها لمستوى مرحلتها
}
$('cineSound').addEventListener('pointerdown', e => {
  e.stopPropagation(); setMuted(!settings.muted);
});
// التفات رأس إجرائي: المتكلم نحو الآخر مع إيماء خفيف، والصامت يصغي
let vanGhost = false;
function setVanGhost(on) {
  if (vanGhost === on) return; vanGhost = on;
  for (const part of van.userData.cabParts || []) {
    part.visible = true;
    const mats = Array.isArray(part.material) ? part.material : [part.material];
    for (const m of mats) if (m) {
      if (m.userData.baseOpacity === undefined) {
        m.userData.baseOpacity = m.opacity; m.userData.baseTransparent = m.transparent;
      }
      m.transparent = on || m.userData.baseTransparent;
      m.opacity = on ? 0.16 : m.userData.baseOpacity;
      m.depthWrite = !on; m.needsUpdate = true; }
  }
}
function headAct(head, speaking, toward, t) {
  if (!head) return;
  const targetY = toward * (speaking ? 0.42 : 0.30);
  head.rotation.y = lerp(head.rotation.y, targetY, 0.08);
  head.rotation.x = speaking ? Math.sin(t * 5.2) * 0.035 : 0;
}
function stepCinematic(dt, t) {
  if (drive.phase !== 'cinematic') return;
  if (cine.skipping) {
    cine.skipT += dt;
    $('cineFade').style.opacity = String(clamp(cine.skipT / 0.45, 0, 1));
    if (cine.skipT >= 0.5) finishCinematic(true);
    return;
  }
  // لا تتقدم النبضة للسطر التالي ما دام صوت السطر الحالي يتكلم (جهاز بطيء
  // أو ساعة صوت متأخرة): انتظار بسقف 3 ثوانٍ، والتخطي متاح دائماً فلا حبس.
  const curBeat = cineBeats[cine.beatIdx];
  if (curBeat && curBeat.kind === 'line' && VOICE.playing &&
      cine.t + dt >= curBeat.t1 && cine.holdT < 3) {
    cine.holdT += dt;
    cine.t = Math.min(cine.t + dt, curBeat.t1 - 0.01);
  } else cine.t += dt;
  const ct = cine.t;
  if (ct >= CINE_TOTAL) { finishCinematic(false); return; }
  const beatIdx = cineBeats.findIndex(b => ct >= b.t0 && ct < b.t1);
  const beat = cineBeats[beatIdx];
  const beatK = (ct - beat.t0) / beat.dur;
  const stage = beat.stage, span = cineStageSpan[stage];
  const stageT = ct - span.t0, stageK = stageT / (span.t1 - span.t0);
  if (beatIdx !== cine.beatIdx) {
    cine.beatIdx = beatIdx; cine.holdT = 0; cineSubtitle(beat);
    if (beat.kind === 'line') {
      cine.shownLines.push(beat.lineIdx + 1);
      voicePlayLine(beat.lineIdx); // الصوت مع ظهور الترجمة في اللحظة نفسها
    }
  }
  cine.stage = stage;
  const speaking = beat.kind === 'line' ? CINE_LINES[beat.lineIdx].speaker : null;
  const fade = $('cineFade');
  // تلاشيات: بطاقتا A على أسود، دخول B، قطع B->C، لا تلاشٍ في F
  let fadeK = 0;
  if (stage === 'A' && beat.kind === 'card') fadeK = 1;
  else if (stage === 'A' && beatIdx === cineBeats.findIndex(b => b.kind === 'card') - 1)
    fadeK = smooth(beatK);
  else if (stage === 'B') fadeK = 1 - smooth(clamp(stageT / 0.9, 0, 1));
  else if (stage === 'C' && stageT < 0.5) fadeK = 1 - smooth(stageT / 0.5);
  fade.style.opacity = String(clamp(fadeK, 0, 1));

  if (stage === 'A') {
    session.km = 2.9; drive.lat = 3.4; drive.speed = 0;
    setTimeOfDay('night', 'night', 1);
    for (const sp of van.userData.headGlows) sp.material.opacity = 1;
    van.userData.driver.visible = true; van.userData.passenger.visible = false;
    walkerMan.visible = false; loadingGroup.visible = false;
    // هي واقفة بجانب الفان في الظلام، تنظر إليه؛ هو جالس ينظر إليها
    walkerWoman.visible = true;
    walkerWoman.position.copy(anchor(2.9, 6.1, 1.6));
    walkerWoman.rotation.y = Math.atan2(
      anchor(2.9, 3.4, 1.2).x - walkerWoman.position.x,
      anchor(2.9, 3.4, 1.2).z - walkerWoman.position.z);
    animateWalker(walkerWoman, dt, 0, t);
    headAct(walkerWoman.userData.head, speaking === 'Female', 0.4, t);
    headAct(van.userData.driver.userData.head, speaking === 'Male', 0.8, t);
    const k = smooth(stageK);
    cineCam(lerp3([13, -6.5, 1.1], [8.2, -4.2, 1.7], k), [0.8, 1.2, 1.25], 1);
  } else if (stage === 'B') {
    session.km = 0; drive.lat = 1.9; drive.speed = 0;
    setTimeOfDay('morning', 'morning', 1);
    for (const sp of van.userData.headGlows) sp.material.opacity = 0;
    van.userData.driver.visible = false; van.userData.passenger.visible = false;
    walkerWoman.visible = false; loadingGroup.visible = true;
    // تحميل أكياس الدقيق والسكر ذهاباً وإياباً (مشي إجرائي مفصلي)
    const cycle = (stageT % 3.4) / 3.4, kk = cycle < 0.5 ? cycle * 2 : (1 - cycle) * 2;
    const from = anchor(0, 4.6, -3.6), to = anchor(0, 2.3, -2.4);
    walkerMan.visible = true;
    walkerMan.position.lerpVectors(from, to, smooth(kk));
    const dir = cycle < 0.5 ? to.clone().sub(from) : from.clone().sub(to);
    walkerMan.rotation.y = Math.atan2(dir.x, dir.z);
    animateWalker(walkerMan, dt, 1.25, t);
    carrySack.visible = cycle < 0.5;
    carrySack.position.copy(walkerMan.position).y = 0.95;
    carrySack.rotation.y = walkerMan.rotation.y;
    if (drive.posterCamel) {
      drive.posterCamel.visible = true;
      drive.posterCamel.rotation.y = -0.7 + Math.sin(t * 0.7) * 0.08;
    }
    cine.birdT -= dt;
    if (cine.birdT <= 0) { cine.birdT = 1.6 + Math.random() * 2.4;
      if (qualityTier !== 'eco') sfx('bird'); }
    const k = smooth(stageK);
    cineCam(lerp3([-9.5, -6.5, 3.0], [-4.5, -9.0, 2.4], k), [-1.6, 0.8, 1.05], 1);
  } else if (stage === 'C') {
    session.km = 0; drive.lat = 6.4; drive.speed = 0;
    setTimeOfDay('morning', 'morning', 1);
    loadingGroup.visible = true; carrySack.visible = false;
    const manPos = anchor(0, 5.0, 3.1), womPos = anchor(0, 7.9, 3.9);
    if (beat.kind === 'boarding') {
      // هي تركب من جهة الطريق، ثم هو من جهة المحطة، أبواب ومحرك
      const doorW = anchor(0, 5.7, 1.4), doorM = anchor(0, 7.1, 1.4);
      if (beatK < 0.45) {
        walkerWoman.visible = true;
        walkerWoman.position.lerpVectors(womPos, doorW, smooth(beatK / 0.45));
        walkerWoman.rotation.y = Math.atan2(doorW.x - womPos.x, doorW.z - womPos.z);
        animateWalker(walkerWoman, dt, 1.3, t);
      } else if (!cine.boarded) {
        cine.boarded = true; walkerWoman.visible = false;
        van.userData.passenger.visible = true; sfx('door');
        previewTraveler(session, 'melhfa'); acceptTraveler(session);
      }
      if (beatK >= 0.4 && beatK < 0.85) {
        walkerMan.visible = true;
        walkerMan.position.lerpVectors(manPos, doorM, smooth((beatK - 0.4) / 0.45));
        walkerMan.rotation.y = Math.atan2(doorM.x - manPos.x, doorM.z - manPos.z);
        animateWalker(walkerMan, dt, 1.35, t);
      } else if (beatK >= 0.85 && walkerMan.visible) {
        walkerMan.visible = false; van.userData.driver.visible = true;
        sfx('door'); sfx('engineStart');
      }
      const k = smooth(beatK);
      cineCam(lerp3([6.8, 2.8, 1.95], [1.0, 7.5, 2.6], k), [1.2, 0.4, 1.2], 1);
    } else {
      van.userData.driver.visible = false; van.userData.passenger.visible = false;
      walkerMan.visible = true; walkerMan.position.copy(manPos);
      walkerWoman.visible = true;
      if (stageT < 1.8) { // اقترابها من جهة المضخات والجمل
        const from = anchor(0, 10.5, 7.5);
        walkerWoman.position.lerpVectors(from, womPos, smooth(stageT / 1.8));
        walkerWoman.rotation.y = Math.atan2(womPos.x - from.x, womPos.z - from.z);
        animateWalker(walkerWoman, dt, 1.3, t);
        if (stageT > 0.9 && !cine.pumpDone) { cine.pumpDone = true; sfx('pump'); }
      } else {
        walkerWoman.position.copy(womPos);
        animateWalker(walkerWoman, dt, 0, t);
      }
      walkerMan.rotation.y = Math.atan2(womPos.x - manPos.x, womPos.z - manPos.z);
      if (stageT >= 1.8)
        walkerWoman.rotation.y = Math.atan2(manPos.x - womPos.x, manPos.z - womPos.z);
      animateWalker(walkerMan, dt, 0, t);
      // إيماء خفيف للمتكلم فقط (ذراع إجرائية، لا تعبير وجه)
      if (speaking === 'Male') walkerMan.userData.armR.sh.rotation.x = -0.35 + Math.sin(t * 3.4) * 0.08;
      if (speaking === 'Female') walkerWoman.userData.armL.sh.rotation.x = -0.30 + Math.sin(t * 3.1) * 0.07;
      headAct(walkerMan.userData.head, speaking === 'Male', 0.5, t);
      headAct(walkerWoman.userData.head, speaking === 'Female', -0.5, t);
      const k = smooth(stageK);
      cineCam(lerp3([8.0, 3.5, 2.2], [6.8, 2.8, 1.95], k), [3.5, 0.2, 1.25], 1);
    }
  } else if (stage === 'D' || stage === 'E') {
    // داخل المركبة: قطع سينمائي — هيكل الفان شبحي شفاف وكاميرا جانبية
    // متتبعة ترى الجالسين (لا داخلية حقيقية في النموذج)
    setVanGhost(true);
    van.userData.driver.visible = true; van.userData.passenger.visible = true;
    walkerMan.visible = false; walkerWoman.visible = false;
    loadingGroup.visible = false;
    setTimeOfDay('morning', 'morning', 1);
    if (stage === 'D') {
      drive.speed = lerp(drive.speed, 42, Math.min(1, dt * 0.55));
      drive.lat = lerp(6.4, 1.9, smooth(clamp(stageT / 3.5, 0, 1)));
      if (!cine.radioDone) { cine.radioDone = true; musicSetStage('radio'); }
    } else {
      if (!cine.cineMusicDone) { cine.cineMusicDone = true; musicSetStage('cinematic'); }
      const brakeBeat = cineBeats.find(b => b.lineIdx === 13);
      if (ct >= brakeBeat.t0 + brakeBeat.dur * 0.35) {
        if (!cine.brakeSfxDone) { cine.brakeSfxDone = true; sfx('brake'); }
        drive.speed = Math.max(0, drive.speed - 26 * dt);
        drive.lat = lerp(drive.lat, 3.4, Math.min(1, dt * 0.8));
      } else drive.speed = lerp(drive.speed, 42, Math.min(1, dt * 0.4));
    }
    session.km = clamp(session.km + drive.speed * 20 / 3600 * dt, 0, ROUTE_TOTAL_KM);
    headAct(van.userData.driver.userData.head, speaking === 'Male', 0.85, t);
    headAct(van.userData.passenger.userData.head, speaking === 'Female', -0.85, t);
    const k = smooth(stageK);
    if (stage === 'D')
      cineCam(lerp3([3.1, -4.9, 1.85], [1.6, -4.3, 1.75], k), [0.9, 0, 1.32], 1);
    else {
      const shake = drive.speed > 4 && cine.brakeSfxDone && !settings.reduceShake
        ? Math.sin(t * 31) * 0.02 : 0;
      cineCam(lerp3([1.6, -4.3, 1.75 + shake], [2.4, -3.6, 1.6], k), [0.9, 0, 1.32], 1);
    }
  } else if (stage === 'F') {
    setVanGhost(false);
    drive.speed = 0;
    setTimeOfDay('morning', 'sunset', smooth(clamp(stageT / 4.5, 0, 1)));
    if (!cine.titleMusicDone) { cine.titleMusicDone = true; musicSetStage('radio'); }
    // انسحاب الكاميرا من اللقطة القريبة إلى موضع المطاردة نفسه بلا قفز
    const k = smooth(clamp(stageT / (span.t1 - span.t0 - 0.6), 0, 1));
    cineCam(lerp3([2.4, -3.6, 1.6], [-11.5, drive.lat * 0.25 - drive.lat, 5.2], k),
            lerp3([0.9, 0, 1.32], [14, 0, 1.2], k), 1);
  }
  // رياح ومحرك حسب المشهد والسرعة (مزج هادئ لا يخنق الحوار النصي)
  if (windGain && AC) {
    const windTarget = settings.muted ? 0
      : stage === 'A' ? 0.05 : stage === 'B' || stage === 'C' ? 0.018
      : 0.015 + Math.abs(drive.speed) / 42 * 0.045;
    windGain.gain.value = lerp(windGain.gain.value, windTarget, Math.min(1, dt * 2));
    windFilter.frequency.value = 420 + Math.abs(drive.speed) * 9;
  }
}

// ---------- simulation ----------
function stepTraffic(dt) {
  const active = Q.traffic;
  traffic.forEach((v, i) => {
    v.mesh.visible = i < active &&
      !(drive.phase === 'cinematic' && cine.stage !== 'D' && cine.stage !== 'E');
    if (!v.mesh.visible) return;
    // avoidance: same-direction vehicle ahead of player shifts away + eases off;
    // oncoming vehicle shifts to its shoulder when the player drifts toward it.
    let targetLat = v.laneLat, speedFactor = 1;
    const dKm = v.km - session.km;
    if (v.dir > 0 && dKm > 0 && dKm < 0.30 && Math.abs(v.lat - drive.lat) < 2.4) {
      targetLat = drive.lat < v.lat ? 3.35 : 0.45; speedFactor = 0.72;
    } else if (v.dir > 0 && dKm <= 0 && dKm > -0.38 && Math.abs(v.lat - drive.lat) < 2.4) {
      // مركبة خلف اللاعب: تفرمل وتنحاز بدل صدمه وهو متوقف عند نقطة آمنة
      targetLat = drive.lat < v.lat ? 3.35 : 0.45;
      speedFactor = clamp(Math.max(0, drive.speed) / v.speed, 0, 0.55);
    } else if (v.dir < 0 && dKm > 0 && dKm < 0.42 && Math.abs(v.lat - drive.lat) < 2.6) {
      targetLat = -3.35; speedFactor = 0.85;
    }
    v.avoidShift = targetLat - v.laneLat;
    v.lat = lerp(v.lat, targetLat, Math.min(1, dt * 1.6));
    v.km += v.dir * v.speed * speedFactor * 20 / 3600 * dt;
    if (v.km < session.km - 1.6 || v.km > session.km + 2.2 || v.km < 0.2 || v.km > ROUTE_TOTAL_KM - 0.2)
      spawnTraffic(v, session.km);
    const p = placeOnRoute(v.mesh, clamp(v.km, 0, ROUTE_TOTAL_KM), v.lat);
    if (v.dir < 0) v.mesh.rotation.y += Math.PI;
    // collision with player
    if (drive.crashCool <= 0 && drive.phase === 'driving' && !drive.rolled &&
        Math.abs(v.km - session.km) < 0.085 && Math.abs(v.lat - drive.lat) < 1.65) {
      let closing = v.dir > 0 ? Math.abs(drive.speed - v.speed) : Math.abs(drive.speed) + v.speed;
      if (v.dir > 0 && Math.abs(drive.speed) < 10) closing = Math.min(closing, 30); // صدم خلفي أثناء التوقف: دفعة لا انقلاب
      const o = applyCrash(session, closing);
      drive.crashCool = 2.5;
      drive.shake = settings.reduceShake ? 0.15 : (o.violent ? 1 : 0.45);
      if (o.rollover) {
        drive.rolled = true; drive.rollT = 0; drive.speed = 0;
        msg('صدمة عنيفة — انقلب الفان! استعده من الزر أسفل الشاشة', 5); sfx('crash'); setFsm('recovery');
      } else {
        drive.speed *= 0.35;
        msg(`احتكاك خفيف — سلامة الحمولة ${Math.round(session.cargoIntegrity)}%`); sfx('thud');
      }
      spawnTraffic(v, session.km, 1.2); persist(); hud(); refreshActions(true);
    }
    return p;
  });
}
function stepDrive(dt) {
  if (drive.phase === 'cinematic') return; // الافتتاحية تقود السرعة والموضع
  if (drive.phase !== 'driving') { drive.speed = 0; return; }
  if (drive.rolled) { drive.rollT += dt; drive.speed = 0; return; }
  const extraKg = extraMassKg(session); // حمولة + مسافرون وأمتعتهم
  const damageFactor = 1 - session.vehicleDamage / 220;
  const offroad = Math.abs(drive.lat) > 4.0;
  const deepSand = Math.abs(drive.lat) > 6.8;
  if (input.gas && session.fuel > 0 && !drive.bogged) {
    const accel = drive.deflated ? 7
      : accelKmhPerSec(drive.speed, extraKg) * damageFactor;
    drive.speed += accel * dt;
  }
  if (input.brake) {
    if (drive.speed > 1) drive.speed -= brakeKmhPerSec(extraKg) * dt; // وزن أثقل = فرملة أطول
    else if (session.fuel > 0 && !drive.bogged) drive.speed = Math.max(-16, drive.speed - 14 * dt);
  }
  // drag + sand resistance; cargo weight lengthens braking via lower accel above
  drive.speed -= drive.speed * (offroad ? 0.55 : 0.16) * dt;
  if (!input.gas && !input.brake) drive.speed -= drive.speed * 0.25 * dt;
  if (Math.abs(drive.speed) < 0.4 && !input.gas && !input.brake) drive.speed = 0;
  drive.speed = clamp(drive.speed, -16, 115);
  // steering: lateral move scaled by speed, AUTO STOP-style touch pads
  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const steerAuthority = clamp(Math.abs(drive.speed) / 38, 0, 1) * (drive.speed < 0 ? -1 : 1);
  drive.latVel = lerp(drive.latVel, steer * 5.2 * steerAuthority, Math.min(1, dt * 7));
  drive.lat = clamp(drive.lat + drive.latVel * dt, -11, 11);
  drive.steerVis = lerp(drive.steerVis, steer * 0.16 * steerAuthority, Math.min(1, dt * 6));
  // bogging in deep sand at low speed; deflated tyres crawl out
  if (deepSand && Math.abs(drive.speed) < 9 && !drive.deflated) {
    drive.bogT += dt;
    if (drive.bogT > 1.4 && !drive.bogged) {
      drive.bogged = true; session.stats.bogged++;
      msg('تغرّز الفان في الرمل — نفّس الإطارات أو اطلب السحب', 5); sfx('thud'); refreshActions(true);
    }
  } else drive.bogT = Math.max(0, drive.bogT - dt);
  if (drive.bogged && drive.deflated && Math.abs(drive.lat) < 4.2) {
    drive.bogged = false; drive.deflated = false;
    msg('خرج الفان من الرمل — أعد ضغط الإطارات عند أقرب محطة'); refreshActions(true);
  }
  if (drive.bogged && !drive.deflated) drive.speed *= Math.max(0, 1 - dt * 3);
  // advance along the real route (compressed x20, declared)
  const prevKm = session.km;
  session.km = clamp(session.km + drive.speed * 20 / 3600 * dt, 0, ROUTE_TOTAL_KM);
  if (session.km === 0 || session.km >= ROUTE_TOTAL_KM) drive.speed = Math.min(drive.speed, 0);
  consumeFuel(session, session.km - prevKm, fuelMassFactor(session) * (input.gas ? 1.25 : 0.8));
  if (session.fuel < 18 && session.fuel > 0 && Math.random() < dt * 0.25)
    msg('الوقود منخفض — تزود عند أقرب محطة');
  if (session.fuel <= 0 && Math.abs(drive.speed) > 0) drive.speed -= drive.speed * dt * 0.8;
  // arrival at Dakhla: full-route summary once
  if (!drive.finished && session.km >= ROUTE_TOTAL_KM - 0.6) {
    drive.finished = true;
    const s = arrivalSummary(session);
    showSummary('وصلت العيون — ملخص الرحلة', [
      ['المسافة', s.km + ' كم حقيقي (كلميم ← العيون)'],
      ['حمولات سُلّمت', s.cargoDelivered], ['مسافرون وصلوا', s.passengersDelivered],
      ['تبادلات بلا مال', s.exchanges],
      ['معرفة الطريق', s.knowledge + ' / 3'], ['انقلابات', s.rollovers],
    ]);
    persist();
  }
}
function stepOpening(dt, t) {
  // playable opening: driver loads sacks (loop), then boards on start
  loaderMan.visible = false; // GLB الساكن لا يمشي (بلا Rig) — المشي للإجرائي المفصلي
  if (drive.phase === 'poster') {
    // موشن افتتاحي داخل اللعب: الشخصيتان تمشيان نحو الجمل، تسندان سلاحيهما
    // معلّقين على العمودين (لا في اليد أبداً)، تقفان، ثم يبدأ التحميل.
    drive.phaseT += dt;
    const tP = drive.phaseT;
    walkerMan.visible = true;
    if (!walkerWoman.parent || walkerWoman.parent !== loadingGroup) loadingGroup.add(walkerWoman);
    walkerWoman.visible = true;
    const walkK = clamp(tP / 2.3, 0, 1);
    const manFrom = new THREE.Vector3(-4.6, 0, 4.6), manTo = new THREE.Vector3(-2.15, 0, 2.1);
    const womFrom = new THREE.Vector3(6.8, 0, 5.6), womTo = new THREE.Vector3(3.4, 0, 2.2);
    walkerMan.position.lerpVectors(manFrom, manTo, walkK);
    walkerWoman.position.lerpVectors(womFrom, womTo, walkK);
    walkerMan.rotation.y = Math.atan2(manTo.x - manFrom.x, manTo.z - manFrom.z);
    walkerWoman.rotation.y = Math.atan2(womTo.x - womFrom.x, womTo.z - womFrom.z);
    const moving = walkK < 1;
    animateWalker(walkerMan, dt, moving ? 1.35 : 0, t);
    animateWalker(walkerWoman, dt, moving ? 1.3 : 0, t + 0.7);
    if (!moving) { // وقوف وإسناد: ذراع تلمس الحزام ثم تقفان بمواجهة الطريق
      const adj = clamp((tP - 2.3) / 0.9, 0, 1);
      walkerMan.userData.armR.sh.rotation.x = -0.9 * Math.sin(adj * Math.PI);
      walkerWoman.userData.armL.sh.rotation.x = -0.9 * Math.sin(adj * Math.PI);
      walkerMan.rotation.y = lerp(walkerMan.rotation.y, -0.5, dt * 2);
      walkerWoman.rotation.y = lerp(walkerWoman.rotation.y, -0.5, dt * 2);
    }
    // رقبة الجمل تتحرك أثناء قدومهما إليه
    const pc = drive.posterCamel;
    if (pc) {
      pc.rotation.y = -0.7 + Math.sin(t * 0.8) * 0.10 * (moving ? 1.6 : 0.7);
      pc.position.y = Math.abs(Math.sin(t * 2.2)) * 0.03;
    }
    carrySack.visible = false;
    if (tP > 3.6) endPoster();
    return;
  }
  if (drive.phase === 'loading') {
    walkerMan.visible = true;
    const cycle = (t % 4.4) / 4.4;
    const from = new THREE.Vector3(2.6, 0, -1.6), to = new THREE.Vector3(0.4, 0, -2.6);
    const k = cycle < 0.5 ? cycle * 2 : (1 - cycle) * 2;
    const pos = from.clone().lerp(to, k);
    walkerMan.position.copy(pos);
    walkerMan.rotation.y = Math.atan2((cycle < 0.5 ? to.x - from.x : from.x - to.x),
                                     (cycle < 0.5 ? to.z - from.z : from.z - to.z));
    animateWalker(walkerMan, dt, 1.25, t);
    carrySack.visible = cycle < 0.5;
    carrySack.position.set(pos.x, 0.95, pos.z + 0.35);
  } else if (drive.phase === 'boarding') {
    walkerMan.visible = true;
    drive.phaseT += dt;
    const k = clamp(drive.phaseT / 1.6, 0, 1);
    walkerMan.position.lerpVectors(new THREE.Vector3(0.4, 0, -2.6), new THREE.Vector3(-1.5, 0, 1.4), k);
    walkerMan.rotation.y = Math.atan2(-1.9, 4.0);
    animateWalker(walkerMan, dt, k < 1 ? 1.5 : 0, t);
    carrySack.visible = false;
    if (k >= 1) {
      walkerMan.visible = false; loadingGroup.visible = false;
      drive.phase = 'driving'; setFsm('driving');
      msg('انطلقت من كلميم — امرأة بالملحفة تنتظر عند نقطة آمنة بعد 6 كم', 5);
      sfx('accept');
    }
  }
}

// ---------- render loop ----------
let last = performance.now(), elapsed = 0;
const frameTimes = []; let perfHudOn = false, perfHudT = 0;
addEventListener('keydown', e => {
  if (e.code === 'KeyF') { perfHudOn = !perfHudOn;
    $('perfHud').style.display = perfHudOn ? 'block' : 'none'; }
});
function perfStats() {
  if (!frameTimes.length) return { min: 0, avg: 0, max: 0, fps: 0 };
  const sorted = [...frameTimes].sort((a, b) => a - b);
  const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
  return { min: +sorted[0].toFixed(1), avg: +avg.toFixed(1),
    max: +sorted[sorted.length - 1].toFixed(1), fps: Math.round(1000 / avg),
    quality: qualityTier, blur: qualityTier !== 'eco' };
}
const camVel = new THREE.Vector3();
const camRay = new THREE.Raycaster();
function frame(now) {
  requestAnimationFrame(frame);
  const rawMs = now - last;
  const dt = clamp(rawMs / 1000, 0, 0.1); last = now; elapsed += dt;
  if (rawMs > 0 && rawMs < 500) { frameTimes.push(rawMs); if (frameTimes.length > 240) frameTimes.shift(); }
  if (perfHudOn) { perfHudT += dt;
    if (perfHudT > 0.5) { perfHudT = 0; const s = perfStats();
      $('perfHud').textContent =
        `frame ms min ${s.min} avg ${s.avg} max ${s.max} | ${s.fps} fps | ${s.quality} | blur ${s.blur ? 'on' : 'off'}`;
    } }
  if (dt > 0) drive.fpsEMA = lerp(drive.fpsEMA, 1 / dt, 0.04);
  // جودة ثابتة باختيار اللاعب (منخفض/متوازن/عالي)، بلا تبديل مفاجئ
  stepOpening(dt, elapsed);
  stepCinematic(Math.min(rawMs / 1000, 0.25), elapsed); // ساعة الافتتاحية لا تتمدد على جهاز بطيء
  stepWalkSeq(dt, elapsed);
  seaUniforms.uTime.value = elapsed;
  dustUniforms.uTime.value = elapsed;
  if (FX.particles) {
    const p0 = pointAt(session.km);
    dustUniforms.uEmitter.value.set(
      van.position.x - p0.dx * 1.8, 0.35, van.position.z - p0.dz * 1.8);
    dustUniforms.uBack.value.set(-p0.dx, 0, -p0.dz);
    const offroadDust = Math.abs(drive.lat) > 4.0 ? 1 : 0.35;
    dustUniforms.uIntensity.value = clamp(Math.abs(drive.speed) / 70, 0, 1) * offroadDust
      * (drive.bogged ? 1.4 : 1);
  } else dustUniforms.uIntensity.value = 0;
  stepDrive(dt);
  stepTraffic(dt);
  if (drive.crashCool > 0) drive.crashCool -= dt;
  if (drive.offerCool > 0) drive.offerCool -= dt;
  for (const t of session.travelers) if (t.cool > 0) t.cool -= dt;
  maybeOffer();
  refreshActions();
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('msg').textContent = ''; }
  if (dialogueTimer > 0) { dialogueTimer -= dt;
    if (dialogueTimer <= 0) $('dialogue').style.display = 'none'; }
  stepStory();
  if (!drive.gustDone && session.km > 260 && drive.phase === 'driving') {
    drive.gustDone = true;
    drive.latVel += 2.6; drive.shake = settings.reduceShake ? 0.1 : 0.5;
    dialogue('هبة ريح من البحر تدفع الفان جانباً — أمسك المقود وخفف السرعة.', false, 4.5);
    sfx('thud');
  }
  if (drive.glanceT > 0) drive.glanceT -= dt;
  drive.saveT += dt;
  if (drive.saveT > 6 && drive.phase === 'driving') { drive.saveT = 0; persist(); hud(); }

  // place van + world around player
  const p = pointAt(session.km), r = rightOf(p);
  const vanPos = new THREE.Vector3(p.x + r.x * drive.lat, 0, p.z + r.z * drive.lat);
  van.position.copy(vanPos);
  blobShadow.position.set(vanPos.x, 0.04, vanPos.z);
  blobShadow.rotation.z = -Math.atan2(p.dx, p.dz);
  van.rotation.y = Math.atan2(p.dx, p.dz) + drive.steerVis;
  const body = van.userData.body;
  const offroad = Math.abs(drive.lat) > 4.0;
  body.position.y = (offroad && Math.abs(drive.speed) > 4 ? Math.sin(elapsed * 26) * 0.035 : 0)
    + Math.sin(elapsed * 2.1) * 0.008; // idle breathing
  body.rotation.z = drive.rolled
    ? Math.min(2.55, drive.rollT * 3.4)
    : -drive.steerVis * clamp(Math.abs(drive.speed) / 60, 0, 1) * 0.55;
  body.rotation.x = clamp((input.gas ? -0.012 : 0) + (input.brake ? 0.02 : 0), -0.03, 0.03);
  for (const w of van.userData.wheels) w.rotation.x += drive.speed * 20 / 3600 * UNITS_PER_KM * dt / 0.37 * 0.05;
  van.userData.wheel.rotation.z = -drive.steerVis * 2.4;
  van.userData.sacks.visible = session.cargoLoaded;
  van.userData.driver.position.y = (van.userData.driverBaseY || 0.55) + Math.sin(elapsed * 1.8) * 0.012; // breathing sway
  if (van.userData.passenger.visible)
    van.userData.passenger.position.y = (van.userData.passengerBaseY || 0.55) + Math.sin(elapsed * 1.8 + 1.2) * 0.012;
  // heroine signalling arm + camel head sway (simple procedural motion only)
  if (heroineFigure.visible && heroineFigure.userData.waveArm)
    heroineFigure.userData.waveArm.rotation.z = -0.5 + Math.sin(elapsed * 3.2) * 0.35;
  heroineCamel.rotation.y = -0.5 + Math.sin(elapsed * 0.5) * 0.06;

  layoutRoad(session.km); layoutProps(session.km); layoutWires(session.km);
  ground.position.set(vanPos.x, -0.03, vanPos.z);
  sandTex.offset.set(vanPos.x / 15, -vanPos.z / 15);
  const coastal = p.coastKm < 18;
  sea.visible = coastal;
  if (coastal) sea.position.set(vanPos.x - 330, -0.15, vanPos.z); // sea to the west
  sky.position.copy(vanPos);
  stars.position.copy(vanPos);
  moon.position.set(vanPos.x - 480, 330, vanPos.z - 520); moon.lookAt(camera.position);
  sunDisc.position.set(vanPos.x - 620, 95, vanPos.z - 260);
  sunDisc.lookAt(camera.position);
  sunGlow.position.copy(sunDisc.position);
  // Motion Blur تقريبي خفيف: اتساع مجال الرؤية مع السرعة + تأخر كاميرا،
  // بلا post-processing يثقل الهاتف
  const targetFov = 62 + clamp(Math.abs(drive.speed) / 115, 0, 1) * 7;
  if (Math.abs(camera.fov - targetFov) > 0.15) {
    camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 3));
    camera.updateProjectionMatrix();
  }
  if (wetSheen.visible) { wetSheen.position.set(vanPos.x, 0.045, vanPos.z);
    wetSheen.rotation.z = -Math.atan2(p.dx, p.dz); }
  const hc = heroineCamel.userData.glb;
  if (hc && hc.userData.headGroup)
    hc.userData.headGroup.rotation.x = Math.sin(elapsed * 0.9) * 0.07;
  sun.position.set(vanPos.x - 90, 85, vanPos.z - 40);
  sun.target.position.copy(vanPos);
  for (const st of STATIONS) {
    const g = stationGroups.get(st.id);
    g.visible = Math.abs(st.km - session.km) < 1.7 &&
      !(drive.phase === 'cinematic' && (cine.stage === 'A' || cine.stage === 'B'));
  }
  heroinePoint.visible = Math.abs(6 - session.km) < 1.7;
  if (drive.phase !== 'cinematic')
    loadingGroup.visible = (drive.phase === 'poster' || drive.phase === 'loading' || drive.phase === 'boarding') && session.km < 1.7;
  for (const [id, f] of travelerFigures) {
    const t = session.travelers.find(x => x.id === id);
    f.visible = t.status === 'waiting' && Math.abs(t.fromKm - session.km) < 1.7;
  }
  if (rain.visible) {
    rain.position.set(vanPos.x, 0, vanPos.z);
    const pos = rainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * 22; if (y < 0) y = 26; pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }
  // camera: opening side view, then chase that never fights the touch pads
  drive.shake = Math.max(0, drive.shake - dt * 1.8);
  const shakeAmp = drive.shake * (settings.reduceShake ? 0.1 : 0.35);
  const shX = (Math.random() - .5) * shakeAmp, shY = (Math.random() - .5) * shakeAmp;
  if (drive.phase === 'cinematic') {
    // الكاميرا من stepCinematic وحدها، وتسليمها للمطاردة في F بلا قفز
  } else if (drive.phase === 'poster' || drive.phase === 'loading' || drive.phase === 'boarding') {
    const side = new THREE.Vector3(p.x - r.x * 10.5 + p.dx * 3, 4.2, p.z - r.z * 10.5 + p.dz * 3);
    camera.position.lerp(side, Math.min(1, dt * 2.5));
    camera.lookAt(vanPos.x, 1.1, vanPos.z);
  } else {
    const back = drive.cockpit ? -0.4 : 11.5, up = drive.cockpit ? 1.72 : 5.2;
    const target = new THREE.Vector3(
      vanPos.x - p.dx * back + r.x * drive.lat * 0.25,
      up, vanPos.z - p.dz * back + r.z * drive.lat * 0.25);
    if (FX.springArm && !drive.cockpit) {
      // Spring Arm: نابض مخمّد يلحق الفان، ويقترب عند عائق (مبنى/مظلة)
      const toCam = target.clone().sub(vanPos);
      const dist = toCam.length();
      camRay.set(vanPos.clone().add(new THREE.Vector3(0, 1.4, 0)), toCam.clone().normalize());
      const obstacles = [];
      for (const grp of stationGroups.values()) if (grp.visible) obstacles.push(grp);
      if (heroinePoint.visible) obstacles.push(heroinePoint);
      const hits = obstacles.length ? camRay.intersectObjects(obstacles, true) : [];
      if (hits.length && hits[0].distance < dist)
        target.copy(vanPos).add(toCam.normalize().multiplyScalar(Math.max(4.5, hits[0].distance * 0.82)));
      const accel = target.clone().sub(camera.position).multiplyScalar(20)
        .addScaledVector(camVel, -8.5);
      camVel.addScaledVector(accel, dt);
      camera.position.addScaledVector(camVel, dt);
      camera.position.y = Math.max(1.35, camera.position.y); // لا تدخل الأرض
    } else {
      camera.position.lerp(target, Math.min(1, dt * 4.5));
      camVel.set(0, 0, 0);
    }
    camera.position.x += shX; camera.position.y += shY;
    if (drive.glanceT > 0 && van.userData.passenger.visible) {
      // نظرة قصيرة للراكب ثم عودة تلقائية، التحكم لا يُسحب من اللاعب
      camera.lookAt(vanPos.x + r.x * 0.5, 1.55, vanPos.z + r.z * 0.5);
    } else camera.lookAt(vanPos.x + p.dx * 14, 1.2, vanPos.z + p.dz * 14);
  }
  if (engineGain && AC) {
    const engineOn = drive.phase === 'driving' ||
      (drive.phase === 'cinematic' && ['D','E','F'].includes(cine.stage));
    engineGain.gain.value = settings.muted || !engineOn ? 0
      : 0.012 + Math.abs(drive.speed) / 115 * 0.03;
    // دورات تستجيب للسرعة والحمل (حمولة + راكبة)
    engineOsc.frequency.value = 52 + Math.abs(drive.speed) * 0.85 +
      (session.cargoLoaded ? 4 : 0) + session.onboard.length * 3;
  }
  if (windGain && AC && drive.phase === 'driving') {
    windGain.gain.value = settings.muted ? 0
      : lerp(windGain.gain.value, 0.008 + Math.abs(drive.speed) / 115 * 0.04, Math.min(1, dt * 2));
    windFilter.frequency.value = 420 + Math.abs(drive.speed) * 6;
  }
  hud();
  renderer.render(scene, camera);
}
applyQuality();
traffic.forEach(v => spawnTraffic(v, 0, 1));
hud();
$('loading').style.display = 'none';
requestAnimationFrame(frame);

// ---------- QA hooks (automated checks; not a player feature) ----------
window.__TB = {
  session, drive, input, settings, renderer, traffic, van, scene,
  get qualityTier() { return qualityTier; },
  drawCalls: () => renderer.info.render.calls,
  triangles: () => renderer.info.render.triangles,
  fps: () => Math.round(drive.fpsEMA),
  start: () => { if (drive.phase !== 'driving') beginDrive(false);
    drive.phase = 'driving'; setFsm('driving'); loadingGroup.visible = false;
    loaderMan.visible = false; walkerWoman.visible = false; },
  teleport: km => { session.km = clamp(km, 0, ROUTE_TOTAL_KM); drive.speed = 0; drive.lat = 1.9; hud(); },
  setSpeed: v => { drive.speed = v; },
  setLat: v => { drive.lat = v; },
  forceCrash: closing => { // place a same-direction vehicle at the van
    const v = traffic[0]; v.dir = 1; v.km = session.km; v.lat = drive.lat; v.laneLat = 1.9;
    v.speed = Math.max(0, drive.speed - closing); drive.crashCool = 0; },
  recover: () => recoverRoll(),
  offerNow: () => { drive.offerCool = 0; drive.offeredFor = null; maybeOffer();
    return $('paxPanel').classList.contains('open'); },
  summary: () => arrivalSummary(session),
  heroineState: () => ({ figureVisible: heroineFigure.visible,
    passengerVisible: van.userData.passenger.visible,
    camelVisible: heroinePoint.visible, status: session.travelers[0].status }),
  sfxCounts, assetsState,
  wiresVisible: () => wireGroup.visible,
  fx: FX, setFx: (k, v) => { FX[k] = v; applyFx(); return FX[k]; },
  fsm: () => drive.fsm, fsmLog: () => drive.fsmLog.slice(),
  walkerState: () => ({ manVisible: walkerMan.visible, womanVisible: walkerWoman.visible,
    walkActive: walkSeq.active, manPhase: walkerMan.userData.phase }),
  dustIntensity: () => dustUniforms.uIntensity.value,
  perfStats, measurePerformance,
  mass: () => ({ extraKg: extraMassKg(session), totalKg: totalMassKg(session),
    seatsFree: 2 - session.onboard.length }),
  candidates: () => candidatesHere().map(t => t.id),
  dialogueVisible: () => $('dialogue').style.display === 'block',
  cineState: () => ({ phase: drive.phase, stage: cine.stage, t: +cine.t.toFixed(2),
    total: +CINE_TOTAL.toFixed(2), beatIdx: cine.beatIdx,
    shownLines: cine.shownLines.slice(), skipping: cine.skipping, done: cine.done,
    km: +session.km.toFixed(3), lat: +drive.lat.toFixed(2), speed: +drive.speed.toFixed(1),
    onboard: session.onboard.slice(),
    subVisible: $('cineSub').classList.contains('show'),
    subSpeaker: $('cineSpeaker').textContent, subText: $('cineLine').textContent,
    cardText: $('cineCard').textContent.replace(/\s+/g, ' ').trim(),
    camPos: camera.position.toArray().map(v => +v.toFixed(2)) }),
  cineSkip: () => skipCinematic(),
  musicState: () => ({ src: MUSIC.src, stage: MUSIC.stage, missing: MUSIC.missing,
    baseGain: MUSIC.baseGain, gain: MUSIC.gain ? +MUSIC.gain.gain.value.toFixed(4) : null,
    paused: MUSIC.el ? MUSIC.el.paused : null, blocked: MUSIC.blocked,
    error: MUSIC.error, acState: AC ? AC.state : null,
    currentTime: MUSIC.el ? +MUSIC.el.currentTime.toFixed(2) : null }),
  voiceState: () => ({ current: VOICE.current + 1, playing: VOICE.playing,
    muted: settings.muted, buffersReady: VOICE.buffers.filter(Boolean).length,
    currentPaused: VOICE.current >= 0 ? !VOICE.playing : null,
    currentTime: +voiceElapsed().toFixed(2),
    log: VOICE.log.map(r => ({ ...r })) }),
  dialogueData: () => CINE_LINES.map(l => ({ n: l.n, speaker: l.speaker, text: l.text })),
};
if (QA) window.__TB.start();
