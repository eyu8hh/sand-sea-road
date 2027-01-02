// طونر' بوند — نموذج حالة مدفوع بالبيانات على طريقة AUTO STOP، سائق دائماً.
// Pure logic: no DOM, no Three.js — unit-testable in Node (qa-state.mjs).
// Fairness (from AUTO STOP): contribution is always optional, declining a
// traveler costs nothing, capacity limits are explicit with a reason, and
// only legal transitions happen. Cargo (flour & sugar) rides along and is
// delivered to its station; fuel/mission driving stays in game.js.

export const STATES = {
  DRIVER:             { ar: 'سائق على الطريق' },
  PICKUP_PREVIEW:     { ar: 'معاينة مسافر عند نقطة آمنة' },
  PICKING_UP:         { ar: 'التقاط راكب' },
  PASSENGERS_ONBOARD: { ar: 'ركاب على متن المركبة' },
  DROPPING_PASSENGER: { ar: 'إنزال راكب عند وجهته — ملخص' },
  CARGO_DELIVERY:     { ar: 'تسليم حمولة الدقيق والسكر — ملخص' },
};

export const TRANSITIONS = {
  DRIVER:             ['PICKUP_PREVIEW', 'CARGO_DELIVERY'],
  PICKUP_PREVIEW:     ['PICKING_UP', 'DRIVER', 'PASSENGERS_ONBOARD'], // decline = drive on, no penalty
  PICKING_UP:         ['PASSENGERS_ONBOARD', 'DRIVER'],
  PASSENGERS_ONBOARD: ['PICKUP_PREVIEW', 'DROPPING_PASSENGER', 'CARGO_DELIVERY', 'DRIVER'],
  DROPPING_PASSENGER: ['PASSENGERS_ONBOARD', 'DRIVER'],
  CARGO_DELIVERY:     ['PASSENGERS_ONBOARD', 'DRIVER'],
};

export const PLAYER_VEHICLE = { seats: 3, luggageCapacity: 3 };

export function createSession(travelers = [], cargo = null) {
  return {
    state: 'DRIVER',
    travelers: travelers.map(t => ({ ...t, status: 'waiting', cool: 0 })),
    onboard: [],               // traveler ids
    previewId: null,
    cargo,                     // {kind:'mixed'|'flour'|'sugar', destName, destKm, delivered:false}
    stats: { pickups: 0, declined: 0, delivered: 0, contributions: 0, cargoDelivered: 0 },
    log: [],
  };
}

export const travelerById = (s, id) => s.travelers.find(t => t.id === id);
export const onboardTravelers = s => s.onboard.map(id => travelerById(s, id)).filter(Boolean);

export function canTransition(s, to) { return (TRANSITIONS[s.state] || []).includes(to); }

export function transition(s, to, note = '') {
  if (!canTransition(s, to)) return { ok: false, reason: `انتقال غير مسموح: ${s.state} ← ${to}` };
  s.log.push({ from: s.state, to, note });
  s.state = to;
  return { ok: true };
}

// Seats AND luggage, both hard limits, explicit Arabic reason (AUTO STOP rule).
export function pickupCapacity(s, traveler) {
  const on = onboardTravelers(s);
  const luggageUsed = on.reduce((sum, t) => sum + t.luggage, 0);
  if (on.length + 1 > PLAYER_VEHICLE.seats)
    return { ok: false, reason: `لا مقعد حر (${on.length}/${PLAYER_VEHICLE.seats})`, seatsUsed: on.length, luggageUsed };
  if (luggageUsed + traveler.luggage > PLAYER_VEHICLE.luggageCapacity)
    return { ok: false, seatsUsed: on.length, luggageUsed,
      reason: `أمتعة ${traveler.name} (${traveler.luggage}) تتجاوز السعة الحرة (${PLAYER_VEHICLE.luggageCapacity - luggageUsed}/${PLAYER_VEHICLE.luggageCapacity})` };
  return { ok: true, seatsUsed: on.length, luggageUsed };
}

export function previewTraveler(s, id) {
  const t = travelerById(s, id);
  if (!t || t.status !== 'waiting') return { ok: false, reason: 'لا مسافر منتظر هنا' };
  const r = transition(s, 'PICKUP_PREVIEW', t.name);
  if (!r.ok) return r;
  s.previewId = id;
  return { ok: true, traveler: t, capacity: pickupCapacity(s, t) };
}

export function acceptTraveler(s) {
  const t = travelerById(s, s.previewId);
  if (!t) return { ok: false, reason: 'لا معاينة مفتوحة' };
  const cap = pickupCapacity(s, t);
  if (!cap.ok) return cap;                       // stays in preview, reason shown
  transition(s, 'PICKING_UP', t.name);
  t.status = 'onboard'; s.onboard.push(t.id); s.previewId = null;
  s.stats.pickups++;
  transition(s, s.onboard.length ? 'PASSENGERS_ONBOARD' : 'DRIVER');
  return { ok: true, traveler: t };
}

export function declineTraveler(s) {              // no penalty, ever
  const t = travelerById(s, s.previewId);
  if (!t) return { ok: false, reason: 'لا معاينة مفتوحة' };
  t.status = 'waiting'; t.cool = 20; s.previewId = null; s.stats.declined++;
  transition(s, s.onboard.length ? 'PASSENGERS_ONBOARD' : 'DRIVER', 'رفض بلا عقاب: ' + t.name);
  return { ok: true, traveler: t };
}

export function dropOffTraveler(s, id) {
  const t = travelerById(s, id);
  if (!t || t.status !== 'onboard') return { ok: false, reason: 'المسافر ليس على المتن' };
  const r = transition(s, 'DROPPING_PASSENGER', t.name);
  if (!r.ok) return r;
  t.status = 'done';
  s.onboard = s.onboard.filter(x => x !== id);
  s.stats.delivered++; s.stats.contributions += t.contribution || 0;
  return { ok: true, traveler: t, contribution: t.contribution || 0 };
}

export function closeSummary(s) {                 // summary check -> back to driving
  if (s.state !== 'DROPPING_PASSENGER' && s.state !== 'CARGO_DELIVERY')
    return { ok: false, reason: 'لا ملخص مفتوح' };
  return transition(s, s.onboard.length ? 'PASSENGERS_ONBOARD' : 'DRIVER');
}

export function deliverCargo(s) {
  if (!s.cargo || s.cargo.delivered) return { ok: false, reason: 'لا حمولة بانتظار التسليم' };
  const r = transition(s, 'CARGO_DELIVERY', s.cargo.destName);
  if (!r.ok) return r;
  s.cargo.delivered = true; s.stats.cargoDelivered++;
  return { ok: true, cargo: s.cargo };
}
