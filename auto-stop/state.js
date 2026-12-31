// AUTO STOP — أوطوستوب · HITCH & GO
// Data-driven role-swap state model (stage 01–02 slice). Pure logic: no DOM,
// no Three.js, no storage — unit-testable in Node (see qa-state.mjs).
// Geography: station names + route km copied from the existing verified route
// data (stylized-v2/data/route.js: OSRM/OpenStreetMap geometry, Nominatim
// station positions). Distances in the slice are compressed for playability
// and labelled as such in the UI; real km between stations is shown as-is.

export const CITIES = [
  { id: 'guelmim',  name: 'كلميم',  latin: 'Guelmim',  km: 0.1 },
  { id: 'tantan',   name: 'طانطان', latin: 'Tan-Tan',  km: 128.2 },
  { id: 'tarfaya',  name: 'طرفاية', latin: 'Tarfaya',  km: 341.7 },
  { id: 'laayoune', name: 'العيون', latin: 'Laâyoune', km: 442.4 },
  { id: 'boujdour', name: 'بوجدور', latin: 'Boujdour', km: 630.4 },
  { id: 'dakhla',   name: 'الداخلة', latin: 'Dakhla',  km: 978.8 },
];

// Every state the role-swap loop can be in. `role` is derived, never stored twice.
export const STATES = {
  CHOOSE_START:      { role: 'none',      ar: 'اختيار مدينة البداية' },
  WAITING:           { role: 'hitchhiker', ar: 'انتظار عند نقطة آمنة' },
  VEHICLE_APPROACH:  { role: 'hitchhiker', ar: 'مركبة تقترب' },
  RIDE_OFFER:        { role: 'hitchhiker', ar: 'عرض ركوب' },
  BOARDING:          { role: 'passenger',  ar: 'صعود إلى المركبة' },
  PASSENGER:         { role: 'passenger',  ar: 'راكب أثناء الرحلة' },
  STOP_REQUESTED:    { role: 'passenger',  ar: 'طلب توقف' },
  DROP_OFF:          { role: 'hitchhiker', ar: 'نزول آمن والعودة للعالم' },
  DRIVER:            { role: 'driver',     ar: 'سائق على الطريق' },
  PICKUP_PREVIEW:    { role: 'driver',     ar: 'معاينة مسافر' },
  PICKING_UP:        { role: 'driver',     ar: 'التقاط راكب' },
  PASSENGERS_ONBOARD:{ role: 'driver',     ar: 'ركاب على متن المركبة' },
  DROPPING_PASSENGER:{ role: 'driver',     ar: 'إنزال راكب عند وجهته' },
};

// Legal transitions only. Anything else is rejected and reported, never faked.
export const TRANSITIONS = {
  CHOOSE_START:       ['WAITING', 'DRIVER'],
  WAITING:            ['VEHICLE_APPROACH', 'DRIVER', 'CHOOSE_START'],
  VEHICLE_APPROACH:   ['RIDE_OFFER', 'WAITING'],          // driver may pass: no guaranteed acceptance
  RIDE_OFFER:         ['BOARDING', 'WAITING'],            // reject = back to waiting, no penalty
  BOARDING:           ['PASSENGER'],
  PASSENGER:          ['STOP_REQUESTED', 'DROP_OFF'],     // request stop, or arrive at destination
  STOP_REQUESTED:     ['DROP_OFF'],
  DROP_OFF:           ['WAITING', 'DRIVER', 'CHOOSE_START'],
  DRIVER:             ['PICKUP_PREVIEW', 'WAITING', 'CHOOSE_START'],
  PICKUP_PREVIEW:     ['PICKING_UP', 'DRIVER', 'PASSENGERS_ONBOARD'], // decline = drive on, no penalty
  PICKING_UP:         ['PASSENGERS_ONBOARD'],
  PASSENGERS_ONBOARD: ['PICKUP_PREVIEW', 'DROPPING_PASSENGER', 'DRIVER'],
  DROPPING_PASSENGER: ['PASSENGERS_ONBOARD', 'DRIVER'],
};

// NPC drivers who may offer a ride. Terms are always fair: contribution is
// optional, never a forced fare; a partial ride says so before acceptance.
export const DRIVER_OFFERS = [
  { id: 'd1', driver: 'سالم', vehicle: 'بيك أب أبيض', seatsFree: 2, luggageSpace: 2,
    direct: true,  terms: 'مساعدة مجانية — مساهمة الوقود اختيارية فقط', stopsAt: 'استراحة في الطريق عند الحاجة' },
  { id: 'd2', driver: 'مريم', vehicle: 'سيارة عائلية زرقاء', seatsFree: 1, luggageSpace: 1,
    direct: false, terms: 'رحلة جزئية: تُنزلك عند أقرب نقطة آمنة قبل وجهتها', stopsAt: 'توقف قصير للماء' },
  { id: 'd3', driver: 'يوسف', vehicle: 'دفع رباعي رملي', seatsFree: 3, luggageSpace: 3,
    direct: true,  terms: 'مساعدة مجانية — بلا أي دفع', stopsAt: 'لا توقفات مخططة' },
];

// NPC hitchhikers the player-driver can meet at safe points (slice positions
// in compressed metres along the test segment; destinations are safe points).
export const TRAVELERS = [
  { id: 't1', name: 'خديجة', at: 180, destAt: 650, destName: 'استراحة الظل', luggage: 1,
    need: 'تحتاج ماءً وظلاً عند الوصول', contribution: 'تعرض مساهمة اختيارية في الوقود' },
  { id: 't2', name: 'عمر', at: 420, destAt: 980, destName: 'محطة الوقود', luggage: 2,
    need: 'يحمل أدوات عمل خفيفة', contribution: 'رحلة مساعدة مجانية' },
  { id: 't3', name: 'فاطمة', at: 720, destAt: 1150, destName: 'مخرج المدينة التالية', luggage: 4,
    need: 'أمتعة كثيرة — تحتاج سعة كبيرة', contribution: 'تعرض مساهمة اختيارية في الوقود' },
];

export const PLAYER_VEHICLE = { seats: 3, luggageCapacity: 3 };

export function createSession(startCityId = 'laayoune') {
  return {
    state: 'CHOOSE_START',
    startCityId,
    direction: 1,              // +1 toward Dakhla (south), -1 toward Guelmim (north)
    offerIndex: 0,             // rotates NPC drivers; some pass without stopping
    passesBeforeStop: 1,       // first waved vehicle passes: acceptance is not guaranteed
    currentOffer: null,
    onboard: [],               // traveler ids currently in the player's vehicle
    declinedTravelers: [],
    deliveredTravelers: [],
    stats: { ridesTaken: 0, offersDeclined: 0, pickups: 0, pickupsDeclined: 0, delivered: 0 },
    log: [],
  };
}

export function cityById(id) { return CITIES.find(c => c.id === id) || CITIES[3]; }

// Next real station in the chosen direction, or null at the route end.
export function nextCity(fromId, direction) {
  const i = CITIES.findIndex(c => c.id === fromId);
  const j = i + (direction >= 0 ? 1 : -1);
  return j >= 0 && j < CITIES.length ? CITIES[j] : null;
}

export function canTransition(session, to) {
  return (TRANSITIONS[session.state] || []).includes(to);
}

export function transition(session, to, note = '') {
  if (!canTransition(session, to)) {
    return { ok: false, reason: `انتقال غير مسموح: ${session.state} ← ${to}` };
  }
  session.log.push({ from: session.state, to, note });
  session.state = to;
  return { ok: true };
}

// Capacity check for the player-driver: seats AND luggage, both hard limits.
export function pickupCapacity(session, traveler) {
  const seatsUsed = session.onboard.length;
  const luggageUsed = session.onboard.reduce(
    (sum, id) => sum + (TRAVELERS.find(t => t.id === id)?.luggage || 0), 0);
  if (seatsUsed + 1 > PLAYER_VEHICLE.seats)
    return { ok: false, reason: `لا مقعد حر (${seatsUsed}/${PLAYER_VEHICLE.seats})` };
  if (luggageUsed + traveler.luggage > PLAYER_VEHICLE.luggageCapacity)
    return { ok: false, reason: `أمتعة المسافر (${traveler.luggage}) تتجاوز السعة الحرة (${PLAYER_VEHICLE.luggageCapacity - luggageUsed}/${PLAYER_VEHICLE.luggageCapacity})` };
  return { ok: true, seatsUsed, luggageUsed };
}
