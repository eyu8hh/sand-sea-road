// طونر' بوند — منطق نقي بلا DOM وبلا Three.js (قابل للاختبار في Node).
// الأساس الموحد: مسافرون/حمولة من contraband المنشورة، تحكم/شارع AUTO STOP
// الأولى والفان من contraband-quality، طريق حقيقي كلميم←العيون (data/route.js).
// قواعد ملزمة: الرفض بلا عقوبة، السعة بسبب صريح، المساهمة اختيارية،
// انقلاب عند صدمة عنيفة فقط، لا مال حقيقي.

export const ROUTE_TOTAL_KM = 446.9; // محور كلميم←العيون (نطاق أيوب 2027-01-02)
export const COMPRESSION = 20; // كل كم لعب = 20 كم حقيقياً (معلن في الواجهة)

// محطات حقيقية على مسار N1 (مواضعها من بيانات contraband/data، Nominatim/OSM).
// fuel/workshop: تصنيف لعب عند مواضع المدن/القرى الحقيقية، لا إحداثيات مضخات مخترعة.
export const STATIONS = [
  // مواضع ووقود من OpenStreetMap/Overpass (ODbL) مُسقطة على محور OSRM، 2027-01-02
  { id: 'guelmim',  name: 'كلميم',      km: 0,     fuel: true,  workshop: true },
  { id: 'labyar',   name: 'لبيار',      km: 42.1,  fuel: false, workshop: false },
  { id: 'ras-oumlil', name: 'رأس أمليل', km: 71.0, fuel: false, workshop: false },
  { id: 'tantan',   name: 'طانطان',     km: 128.0, fuel: true,  workshop: true },
  { id: 'ben-khlil', name: 'بن خليل',   km: 135.8, fuel: false, workshop: false },
  { id: 'el-ouatia', name: 'الوطية',    km: 150.0, fuel: true,  workshop: false },
  { id: 'chbika',   name: 'الشبيكة',    km: 184.3, fuel: false, workshop: false },
  { id: 'fuel-221', name: 'محطة وقود (كم 221)', km: 220.8, fuel: true, workshop: false },
  { id: 'akhfennir', name: 'أخفنير',    km: 240.3, fuel: true,  workshop: false },
  { id: 'naila',    name: 'نايلة',      km: 260.7, fuel: true,  workshop: false },
  { id: 'khnifiss', name: 'خنيفيس',     km: 291.9, fuel: false, workshop: false },
  { id: 'fuel-303', name: 'محطة وقود (كم 303)', km: 303.1, fuel: true, workshop: false },
  { id: 'tarfaya',  name: 'طرفاية',     km: 342.0, fuel: true,  workshop: true },
  { id: 'tah',      name: 'الطاح',      km: 378.9, fuel: true,  workshop: false },
  { id: 'ed-doura', name: 'الدورة',     km: 402.9, fuel: false, workshop: false },
  { id: 'laayoune', name: 'العيون',     km: 446.0, fuel: true,  workshop: true },
];
export const stationById = id => STATIONS.find(s => s.id === id);
export const nearestStation = km =>
  STATIONS.reduce((a, b) => (Math.abs(b.km - km) < Math.abs(a.km - km) ? b : a));
export const nextStation = km => STATIONS.find(s => s.km > km + 0.5) || null;

export const PLAYER_VEHICLE = { seats: 2, luggageCapacity: 3 }; // مقعدان فارغان فوق الحمولة
export const TANK = 100;              // وحدات وقود
export const FUEL_PER_KM = 0.16;      // استهلاك لكل كم حقيقي (مدى ~625 كم بالخزان)
// لا مال في اللعبة كاملة: التبادل وقود/معلومة طريق/مختصر يبدل الرحلة فعلاً
export const VIOLENT_CLOSING_KMH = 55; // عتبة الانقلاب: صدمة عنيفة فقط

// مسافرون محددون بذرة ثابتة (قابلية إعادة الاختبار). الأول هو المرأة بالملحفة
// عند نقطة آمنة قرب كلميم بجانب جملها (التسلسل الافتتاحي).
export const TRAVELERS = [
  { id: 'melhfa', name: 'امرأة بالملحفة', fromKm: 6,    fromName: 'نقطة آمنة بعد كلميم', destId: 'tantan',   luggage: 1, heroine: true,
    exchange: { type: 'info', label: 'معلومة طريق: تعرف محطات الوقود والمنعرجات (استهلاك أقل)' } },
  { id: 'youssef', name: 'يوسف',         fromKm: 6,    fromName: 'نقطة آمنة بعد كلميم', destId: 'ras-oumlil', luggage: 2,
    exchange: { type: 'fuel', value: 14, label: 'قارورة وقود احتياطية (+14 وحدة عند النزول)' } },
  { id: 'khadija', name: 'خديجة',        fromKm: 42.1, fromName: 'لبيار',              destId: 'ras-oumlil', luggage: 1,
    exchange: { type: 'fuel', value: 10, label: 'وقود من أهلها (+10 وحدات)' } },
  { id: 'omar',    name: 'عمر',          fromKm: 42.1, fromName: 'لبيار',              destId: 'tantan',   luggage: 1,
    exchange: { type: 'shortcut', value: 6, label: 'مختصر يعرفه: يختصر 6 كم من الطريق' } },
  { id: 'salem',   name: 'سالم',          fromKm: 128.0, fromName: 'طانطان',            destId: 'akhfennir', luggage: 2,
    exchange: { type: 'info', label: 'معلومة معالم الساحل والشبيكة' } },
  { id: 'noura',   name: 'نورة',          fromKm: 128.0, fromName: 'طانطان',            destId: 'laayoune', luggage: 1,
    exchange: { type: 'fuel', value: 18, label: 'وقود (+18 وحدة عند النزول)' } },
  { id: 'fatima',  name: 'فاطمة',         fromKm: 184.3, fromName: 'الشبيكة',           destId: 'tarfaya',   luggage: 1,
    exchange: { type: 'shortcut', value: 8, label: 'مختصر ساحلي يختصر 8 كم' } },
  { id: 'mohamed', name: 'محمد',          fromKm: 342.0, fromName: 'طرفاية',            destId: 'laayoune',  luggage: 4,
    exchange: { type: 'fuel', value: 20, label: 'وقود (+20 وحدة) — لكن أمتعته كثيرة' } },
];

// مهمات حمولة متسلسلة: دقيق وسكر مرئيان في الفان.
export const CARGO_MISSIONS = [
  { id: 'm1', destId: 'tantan',   flour: 6, sugar: 4, fuelReward: 16 },
  { id: 'm2', destId: 'tarfaya',  flour: 5, sugar: 5, fuelReward: 22 },
  { id: 'm3', destId: 'laayoune', flour: 8, sugar: 4, fuelReward: 20 },
];

export function createSession() {
  return {
    km: 0, fuel: 70, knowledge: 0, cargoIntegrity: 100, vehicleDamage: 0,
    travelers: TRAVELERS.map(t => ({ ...t, status: 'waiting', cool: 0 })),
    onboard: [], previewId: null,
    missionIndex: 0, cargoLoaded: false, cargoDeliveredCount: 0,
    stats: { pickups: 0, declined: 0, delivered: 0, exchanges: 0,
             cargoDelivered: 0, refuels: 0, crashesLight: 0, rollovers: 0, bogged: 0 },
    log: [],
  };
}
export const travelerById = (s, id) => s.travelers.find(t => t.id === id);
export const onboardTravelers = s => s.onboard.map(id => travelerById(s, id)).filter(Boolean);
export const currentMission = s => CARGO_MISSIONS[s.missionIndex] || null;

export function pickupCapacity(s, traveler) {
  const on = onboardTravelers(s);
  const luggageUsed = on.reduce((sum, t) => sum + t.luggage, 0);
  if (on.length + 1 > PLAYER_VEHICLE.seats)
    return { ok: false, reason: `لا مقعد حر (${on.length}/${PLAYER_VEHICLE.seats})` };
  if (luggageUsed + traveler.luggage > PLAYER_VEHICLE.luggageCapacity)
    return { ok: false, reason: `أمتعة ${traveler.name} (${traveler.luggage}) تتجاوز السعة الحرة (${PLAYER_VEHICLE.luggageCapacity - luggageUsed}/${PLAYER_VEHICLE.luggageCapacity})` };
  return { ok: true };
}
export function previewTraveler(s, id) {
  const t = travelerById(s, id);
  if (!t || t.status !== 'waiting') return { ok: false, reason: 'لا مسافر منتظر هنا' };
  s.previewId = id;
  return { ok: true, traveler: t, capacity: pickupCapacity(s, t) };
}
export function acceptTraveler(s) {
  const t = travelerById(s, s.previewId);
  if (!t) return { ok: false, reason: 'لا معاينة مفتوحة' };
  const cap = pickupCapacity(s, t);
  if (!cap.ok) return cap; // تبقى المعاينة مفتوحة والسبب ظاهر
  t.status = 'onboard'; s.onboard.push(t.id); s.previewId = null; s.stats.pickups++;
  return { ok: true, traveler: t };
}
export function declineTraveler(s) { // بلا عقوبة أبداً، تبقى منتظرة
  const t = travelerById(s, s.previewId);
  if (!t) return { ok: false, reason: 'لا معاينة مفتوحة' };
  t.status = 'waiting'; t.cool = 30; s.previewId = null; s.stats.declined++;
  return { ok: true, traveler: t };
}
export function dropOffTraveler(s, id) {
  const t = travelerById(s, id);
  if (!t || t.status !== 'onboard') return { ok: false, reason: 'المسافر ليس على المتن' };
  t.status = 'done'; s.onboard = s.onboard.filter(x => x !== id);
  s.stats.delivered++; s.stats.exchanges++;
  const ex = t.exchange || { type: 'info', label: 'شكر ومعلومة طريق' };
  let applied = '';
  if (ex.type === 'fuel') { s.fuel = Math.min(TANK, s.fuel + (ex.value || 10));
    applied = `+${ex.value || 10} وحدة وقود`; }
  else if (ex.type === 'info') { s.knowledge = Math.min(3, s.knowledge + 1);
    applied = 'معرفة طريق أعمق: استهلاك وقود أقل'; }
  else if (ex.type === 'shortcut') { s.km = Math.min(ROUTE_TOTAL_KM, s.km + (ex.value || 6));
    applied = `اختصر ${ex.value || 6} كم من الطريق`; }
  return { ok: true, traveler: t, exchange: ex, applied };
}

// الوقود: استهلاك بمسافة حقيقية، نفاد لا يعلّق اللاعب (سحب لأقرب محطة).
export function consumeFuel(s, deltaKm, loadFactor = 1) {
  s.fuel = Math.max(0, s.fuel - Math.abs(deltaKm) * FUEL_PER_KM * loadFactor);
  return s.fuel;
}
export function refuel(s, station) {
  if (!station || !station.fuel) return { ok: false, reason: 'لا محطة وقود هنا' };
  const need = TANK - s.fuel;
  if (need < 1) return { ok: false, reason: 'الخزان ممتلئ' };
  s.fuel = TANK; s.stats.refuels++;
  return { ok: true, units: Math.round(need), fuel: s.fuel }; // تبادل بلا مال
}
export function towToStation(s) { // مساعدة طريق بلا مال وبلا شاشة فشل
  const st = nearestStation(s.km);
  s.km = st.km;
  if (s.fuel < 15) s.fuel = 15;
  return { ok: true, station: st };
}
export function roadsideHelp(s, kind) { // نفاد وقود: انتظار مساعدة أو مشي للمحطة
  const units = kind === 'walk' ? 22 : 15;
  s.fuel = Math.min(TANK, s.fuel + units);
  return { ok: true, units, fuel: s.fuel };
}

// الحمولة: تحميل عند محطة المهمة السابقة/البداية، تسليم عند الوجهة.
export function loadCargo(s) {
  const m = currentMission(s);
  if (!m) return { ok: false, reason: 'لا مهمة حمولة متبقية' };
  if (s.cargoLoaded) return { ok: false, reason: 'الحمولة محمّلة أصلاً' };
  s.cargoLoaded = true; s.cargoIntegrity = 100;
  return { ok: true, mission: m };
}
export function deliverCargo(s) {
  const m = currentMission(s);
  if (!m || !s.cargoLoaded) return { ok: false, reason: 'لا حمولة بانتظار التسليم' };
  const dest = stationById(m.destId);
  if (Math.abs(s.km - dest.km) > 1.2) return { ok: false, reason: `وجهة الحمولة ${dest.name} على بعد ${Math.abs(dest.km - s.km).toFixed(0)} كم` };
  const fuelGain = Math.round((m.fuelReward || 16) * (0.5 + 0.5 * s.cargoIntegrity / 100));
  s.fuel = Math.min(TANK, s.fuel + fuelGain);
  s.cargoLoaded = false; s.missionIndex++;
  s.stats.cargoDelivered++; s.cargoDeliveredCount++;
  return { ok: true, mission: m, fuelGain, integrity: s.cargoIntegrity, next: currentMission(s) };
}

// الصدمة: خفيفة تضر قليلاً، عنيفة (سرعة إغلاق ≥ العتبة) تقلب فقط.
export function crashOutcome(closingKmh) {
  if (closingKmh >= VIOLENT_CLOSING_KMH)
    return { violent: true, rollover: true, cargoDamage: 18, vehicleDamage: 25 };
  if (closingKmh >= 18)
    return { violent: false, rollover: false, cargoDamage: 5, vehicleDamage: 8 };
  return { violent: false, rollover: false, cargoDamage: 1, vehicleDamage: 2 };
}
export function applyCrash(s, closingKmh) {
  const o = crashOutcome(closingKmh);
  s.cargoIntegrity = Math.max(0, s.cargoIntegrity - o.cargoDamage);
  s.vehicleDamage = Math.min(100, s.vehicleDamage + o.vehicleDamage);
  if (o.rollover) s.stats.rollovers++; else s.stats.crashesLight++;
  return o;
}
export function workshopRepair(s, station) {
  if (!station || !station.workshop) return { ok: false, reason: 'لا ورشة هنا' };
  if (s.vehicleDamage < 1 && s.cargoIntegrity > 99)
    return { ok: false, reason: 'الفان والحمولة سليمان' };
  s.vehicleDamage = 0; s.cargoIntegrity = 100;
  return { ok: true }; // ورشة بالتبادل، بلا مال
}
export const arrivalSummary = s => ({
  km: Math.round(s.km), fuel: Math.round(s.fuel), knowledge: s.knowledge,
  cargoDelivered: s.stats.cargoDelivered, passengersDelivered: s.stats.delivered,
  exchanges: s.stats.exchanges, rollovers: s.stats.rollovers,
  finished: s.km >= ROUTE_TOTAL_KM - 1,
});

// ---------- الكتلة والوزن: مقعدان فوق الحمولة، أثر محسوس لا معاقب ----------
export const VAN_BASE_KG = 900;
export function cargoMassKg(s) {
  const m = currentMission(s);
  return s.cargoLoaded && m ? m.flour * 25 + m.sugar * 20 : 0;
}
export function passengerMassKg(s) {
  return onboardTravelers(s).reduce((sum, t) => sum + 75 + t.luggage * 10, 0);
}
export const extraMassKg = s => cargoMassKg(s) + passengerMassKg(s);
export const totalMassKg = s => VAN_BASE_KG + extraMassKg(s);
// تسارع كم/س لكل ثانية عند سرعة معينة، وفرملة، وعامل استهلاك وقود
export function accelKmhPerSec(speedKmh, extraKg) {
  return 26 * (VAN_BASE_KG / (VAN_BASE_KG + extraKg)) *
    (1 - Math.max(0, speedKmh) / 128);
}
export function brakeKmhPerSec(extraKg) {
  return 52 * (VAN_BASE_KG / (VAN_BASE_KG + extraKg * 0.55));
}
export function fuelMassFactor(s) {
  return (1 + extraMassKg(s) / VAN_BASE_KG * 0.8) * (1 - s.knowledge * 0.05);
}
// قياس قابل للتكرار: 0->60 كم/س بالثواني، ومسافة فرامل من 60 كم/س بالمتر
export function measurePerformance(extraKg) {
  let v = 0, t = 0; const dt = 0.01;
  while (v < 60 && t < 60) { v += accelKmhPerSec(v, extraKg) * dt; t += dt; }
  let dist = 0; v = 60;
  while (v > 0) { dist += (v / 3.6) * dt; v -= brakeKmhPerSec(extraKg) * dt; }
  return { zeroTo60Sec: +t.toFixed(2), brake60Meters: +dist.toFixed(1), extraKg };
}
// بطاقة مرشح: وجهة، انحراف عن وجهة الحمولة، أمتعة تدخل أم لا، كلفة وقود الانحراف
export function candidateInfo(s, t) {
  const dest = stationById(t.destId);
  const m = currentMission(s);
  const cargoDestKm = s.cargoLoaded && m ? stationById(m.destId).km : null;
  const detourKm = cargoDestKm === null ? 0
    : Math.max(0, dest.km - cargoDestKm) + Math.max(0, s.km - dest.km);
  const cap = pickupCapacity(s, t);
  return {
    dest, detourKm: Math.round(detourKm),
    onCargoRoute: cargoDestKm === null || (dest.km >= s.km && dest.km <= cargoDestKm),
    luggageFits: cap.ok, capacityReason: cap.ok ? '' : cap.reason,
    detourFuelUnits: +(detourKm * FUEL_PER_KM * fuelMassFactor(s)).toFixed(1),
    seatsFree: PLAYER_VEHICLE.seats - s.onboard.length,
  };
}
export const nextFuelStation = km =>
  STATIONS.find(s => s.fuel && s.km > km + 0.5) || null;
