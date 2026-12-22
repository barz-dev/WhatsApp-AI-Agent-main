// Timeline of the Vasa short (16:9, 30 fps): 21 shots timed to the Indonesian voice-over words (voice/words.json),
// the ship's story physics (moored test roll, departure path, salute, two gusts, the flood, the sinking, the 1961
// raising) and the camera grammar of the bridge short: smootherstep glides 18-40 f, cuts on big reframes, every hold
// creeps in, flip-sign impact kicks decaying over 7 f. Visual reactions land 0-3 f before their word.
import * as THREE from "three";
import { ShipState, MAIN_DECK, QUARTER_DECK } from "./ship";
import { W as FW, H as FH } from "./format";

export const FPS = 30;
export const TOTAL = 2705; // 90.17 s (voice 90.14 s)
export const D0 = 2.2; // quay top above the water (m)
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const lin = (pts: [number, number][], x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
};
/** cosine-eased keyframes (heel curves): smooth through every key */
export const ease = (pts: [number, number][], x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], u = (x - x0) / (x1 - x0);
    return y0 + (y1 - y0) * (0.5 - 0.5 * Math.cos(Math.PI * u));
  }
  return pts[pts.length - 1][1];
};

// ---------------- places ----------------
export const HOME = { x: 0, z: -23 };              // moored, port side to the quay (quay wall at z = -30)
export const SINK = { x: 105, z: 22 };              // where she goes down, in full view of the quay
export const KIDAT: V3 = [-60, D0, -33.4];          // the tub with the two toy boats
export const COURT: V3 = [-150, D0, -62];           // the inquiry table (palace courtyard)
export const MUSEUM = { x: 420, z: -72 };           // the raised ship on her cradle

// ---------------- the voyage ----------------
const P0 = [HOME.x, HOME.z], P1 = [48, -10], P2 = [SINK.x, SINK.z];
/** departure path progress: moored until 37.4 s, under way, stopped where she sinks */
export const pathU = (t: number) => easeOut((t - 37.4) / 19.5) * (t > 37.4 ? 1 : 0);
const bez = (u: number) => {
  const r = 1 - u;
  return [r * r * P0[0] + 2 * r * u * P1[0] + u * u * P2[0], r * r * P0[1] + 2 * r * u * P1[1] + u * u * P2[1]];
};
const bezD = (u: number) => [2 * (1 - u) * (P1[0] - P0[0]) + 2 * u * (P2[0] - P1[0]), 2 * (1 - u) * (P1[1] - P0[1]) + 2 * u * (P2[1] - P1[1])];
/** the stability test: 30 sailors run abreast port <-> starboard; the hull answers a beat later, bigger every run */
export const RUNS: [number, number][] = [[26.55, 1], [27.6, -1], [28.75, 1], [29.95, -1], [31.0, 1], [31.95, -1]]; // start time, target side (+1 = starboard)
export const RUN_DUR = 0.75, STOP_T = 32.62;
const TEST_HEEL: [number, number][] = [[26.6, 0], [27.45, -0.05], [28.5, 0.08], [29.7, -0.12], [30.9, 0.19], [31.75, -0.24], [32.65, 0.27],
  [33.45, -0.15], [34.2, 0.08], [34.9, -0.035], [35.6, 0]];
/** the voyage heel (+ = port side down): salute, gust 1 (46.68), back up (50.28), gust 2 (51.22), flooding, settling */
const VOY_HEEL: [number, number][] = [[44.0, 0.0], [46.55, 0.01], [47.85, 0.3], [48.7, 0.27], [50.2, 0.03], [51.2, 0.05], [52.5, 0.52],
  [54.2, 0.62], [55.6, 0.78], [57.2, 0.55], [58.9, 0.22], [62, 0.2]];
export const SINK_T0 = 55.4, SINK_T1 = 59.0, SUNK = 28;
export const sinkAt = (t: number) => SUNK * smooth((t - SINK_T0) / (SINK_T1 - SINK_T0)) ** 1.25;
export const GUST1 = 46.68, GUST2 = 51.22, SALUTE = [45.0, 45.17, 45.34, 45.51, 45.68];
export const FLOOD_T = 52.25;

export type ShipPose = ShipState & { hidden?: boolean; bare?: boolean };
const sunkPose = (t: number): ShipPose => {
  const d = bezD(1), yaw = -Math.atan2(d[1], d[0]);
  return { x: SINK.x, z: SINK.z, yaw, heel: 0.2, sink: SUNK, ports: 1, guns: 1, sails: 1, billow: 0.12, t };
};
export const shipAt = (id: number, t: number): ShipPose => {
  const moored: ShipPose = { x: HOME.x, z: HOME.z, yaw: 0, heel: 0.006 * Math.sin(t * 0.9), sink: 0, ports: 0, guns: 0, sails: 0, billow: 0, t };
  if (id <= 5) {
    const ports = id === 3 ? smooth((t - 7.08) / 0.9) : id > 3 ? 1 : 0, guns = id === 3 ? smooth((t - 7.55) / 0.9) : id > 3 ? 1 : 0;
    return { ...moored, ports, guns };
  }
  if (id === 6) return sunkPose(t);
  if (id >= 7 && id <= 10) return { ...moored, heel: ease(TEST_HEEL, t) };
  if (id >= 11 && id <= 17) {
    const u = pathU(t), [x, z] = bez(u), d = bezD(Math.max(0.001, u)), yaw = -Math.atan2(d[1], d[0]) * smooth(u / 0.18);
    const gust = Math.max(0, 1 - Math.abs(t - 47.3) / 1.2) + Math.max(0, 1 - Math.abs(t - 51.8) / 1.3);
    return { x, z, yaw, heel: t < 44 ? 0.006 * Math.sin(t * 0.9) : ease(VOY_HEEL, t), sink: sinkAt(t), ports: smooth((t - 43.9) / 0.6), guns: smooth((t - 44.1) / 0.6),
      sails: t > 37.0 ? 1 : 0, billow: smooth((t - 37) / 2) * (0.55 + 0.45 * gust), t };
  }
  if (id === 20) {
    const p = sunkPose(t);
    return { ...p, heel: 0.04, sink: SUNK - (SUNK - 2.6) * smooth((t - 78.3) / 2.6), ports: 0, guns: 0, sails: 0, tops: false, bare: true };
  }
  return { ...moored, hidden: true };
};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, "YXZ"), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
/** world position of a point given in ship-local metres (x bow, y up from the waterline, z starboard) */
export const onShip = (s: ShipState, l: V3): V3 => {
  _e.set(-s.heel, s.yaw, s.pitch ?? 0, "YXZ");
  _m.compose(_v.set(s.x, -s.sink, s.z), _q.setFromEuler(_e), _one);
  const p = new THREE.Vector3(...l).applyMatrix4(_m);
  return [p.x, p.y, p.z];
};
/** the same point on the ship without heel (cameras that ride the quay, not the roll) */
export const onShipLevel = (s: ShipState, l: V3): V3 => onShip({ ...s, heel: 0, pitch: 0 }, l);

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type Crowd = "none" | "king" | "wreck" | "deck" | "admiral" | "quay" | "kid" | "court" | "raise" | "museum";
export type ShotDef = { id: number; a: number; b: number; light: Light; crowd: Crowd; tau: (t: number) => number };
const T0 = (t: number) => t;
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 148, light: "day", crowd: "none", tau: T0 },        // hook: lion figurehead -> broadside "paling megah"
  { id: 2, a: 148, b: 203, light: "day", crowd: "none", tau: T0 },      // "Vasa": establishing aerial
  { id: 3, a: 203, b: 262, light: "day", crowd: "none", tau: T0 },      // "64 meriam": ports open, guns run out
  { id: 4, a: 262, b: 320, light: "day", crowd: "none", tau: T0 },      // "500 patung ukiran": the stern
  { id: 5, a: 320, b: 499, light: "day", crowd: "king", tau: T0 },      // the proud king, envoys; "Tapi ironisnya"
  { id: 6, a: 499, b: 632, light: "day", crowd: "wreck", tau: T0 },     // flash-forward: masts out of the water
  { id: 7, a: 632, b: 795, light: "day", crowd: "deck", tau: T0 },      // the admiral, the crew lined up
  { id: 8, a: 795, b: 890, light: "day", crowd: "deck", tau: T0 },      // the crew runs across the deck
  { id: 9, a: 890, b: 978, light: "day", crowd: "deck", tau: T0 },      // bow-on: she rolls like a metronome
  { id: 10, a: 978, b: 1100, light: "day", crowd: "admiral", tau: T0 }, // stop! ... sail anyway
  { id: 11, a: 1100, b: 1325, light: "day", crowd: "quay", tau: T0 },   // 10 August 1628, thousands on the quay
  { id: 12, a: 1325, b: 1395, light: "day", crowd: "quay", tau: T0 },   // salute
  { id: 13, a: 1395, b: 1465, light: "day", crowd: "quay", tau: T0 },   // gust 1: she heels
  { id: 14, a: 1465, b: 1545, light: "day", crowd: "quay", tau: T0 },   // back upright; the crowd breathes
  { id: 15, a: 1545, b: 1650, light: "day", crowd: "quay", tau: T0 },   // gust 2: water through the gunports
  { id: 16, a: 1650, b: 1765, light: "day", crowd: "quay", tau: T0 },   // she goes down
  { id: 17, a: 1765, b: 1810, light: "day", crowd: "quay", tau: T0 },   // in front of everyone
  { id: 18, a: 1810, b: 2085, light: "day", crowd: "kid", tau: T0 },    // the kid and two toy boats
  { id: 19, a: 2085, b: 2320, light: "golden", crowd: "court", tau: T0 }, // the inquiry
  { id: 20, a: 2320, b: 2440, light: "day", crowd: "raise", tau: T0 },  // 1961: raised almost whole
  { id: 21, a: 2440, b: TOTAL, light: "day", crowd: "museum", tau: T0 }, // millions of visitors
];
/** crossfades (frames) at place/time changes; a white 4-frame flash after the hook */
export const XFADE: Record<number, number> = { 7: 10, 11: 10, 18: 10, 19: 12, 20: 12, 21: 12 };
export const FLASH_AT = 146;

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mixC = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 36, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mixC(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
const T = (f: number) => f / FPS;
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
const zoom = (pos: V3, look: V3, fov: number, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos, look, fov: (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * k), ...rest });
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const H = (x: number, y: number, z: number): V3 => [HOME.x + x, y, HOME.z + z]; // moored-ship local -> world (no heel)
const shipC = (id: number, f: number) => shipAt(id, T(f));
const shipMid = (id: number, f: number, y = 8): V3 => { const s = shipC(id, f); return [s.x, y - s.sink, s.z]; };

// characters' spots (shared with cast.ts)
export const KING_AT: V3 = [3.6, D0, -33.2];
export const ENVOYS: V3[] = [[1.5, D0, -34.0], [6.0, D0, -34.4]];
export const ADMIRAL_L: V3 = [-8.6, QUARTER_DECK, 0.6]; // on the quarterdeck edge, ship-local
export const COURT_KING: V3 = [COURT[0] + 4.2, D0, COURT[2] + 3.2];
export const CHAIR_AT: V3 = [COURT[0] - 3.2, D0, COURT[2] - 0.9];

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: (f) => dolly(H(31.5, 7.2, 7.4), H(25.6, 8.5, 0), pushK(f, 0, 0.0025), { fov: 30, roll: -0.03 }) },
    { f: 78, cut: true, s: (f) => dolly(H(14, 1.5, 21), H(-1.5, 14, 0), pushK(f, 78, 0.0022), { fov: 44, roll: 0.035 }) }, // "paling megah"
  ],
  2: [{ f: 146, s: (f) => zoom([62, 30, 62], H(2, 9, 0), 36, pushK(f, 146, 0.0025)) }],
  3: [
    { f: 203, s: (f) => dolly(H(1.5 + 0.03 * (f - 203), 3.9, 12.5), H(1.0 + 0.03 * (f - 203), 3.6, 5.6), pushK(f, 203, 0.002), { fov: 38 }) },
    { f: 214, dur: 30, s: (f) => dolly(H(3.2 + 0.03 * (f - 203), 3.7, 11.6), H(2.4 + 0.03 * (f - 203), 3.4, 5.6), pushK(f, 214, 0.0025, 0.005, 30), { fov: 38, roll: -0.04 }) }, // "64 meriam"
  ],
  4: [
    { f: 262, s: (f) => dolly(H(-38, 8.5, -9), H(-23, 10, 0), pushK(f, 262, 0.0025), { fov: 34, roll: 0.03 }) },
    { f: 286, dur: 30, s: (f) => dolly(H(-35, 12, -6), H(-23, 14.2, 0), pushK(f, 286, 0.0028), { fov: 30, roll: -0.03 }) },
  ],
  5: [
    { f: 320, s: (f) => dolly(add(KING_AT, [2.4, 1.6, -5.4]), add(KING_AT, [-0.2, 1.55, 0]), pushK(f, 320, 0.0022), { fov: 32 }) },
    { f: 390, dur: 26, s: (f) => dolly(add(KING_AT, [3.4, 1.8, -7.6]), add(KING_AT, [-0.4, 1.4, -0.4]), pushK(f, 390, 0.002), { fov: 32, roll: 0.03 }) }, // "seluruh Eropa"
    { f: 438, cut: true, s: (f) => dolly(add(KING_AT, [1.2, 1.75, -2.6]), add(KING_AT, [0, 1.75, 0]), pushK(f, 438, 0.002, 0.006, 32), { fov: 30, roll: -0.04 }) }, // "Tapi ironisnya"
  ],
  6: [
    { f: 499, s: (f) => dolly([SINK.x + 36, 2.4, SINK.z - 14], [SINK.x, 7.5, SINK.z], pushK(f, 499, 0.0018), { fov: 32, roll: 0.03 }) },
    { f: 560, dur: 30, s: (f) => { const p = onShip(shipC(6, f), [2.3, 35.9, -5.4]); return dolly([p[0] + 5.6, p[1] - 0.7, p[2] - 3.9], [p[0], p[1] + 0.2, p[2]], pushK(f, 560, 0.002), { fov: 30, roll: -0.03 }); } }, // "20 menit"
  ],
  7: [
    { f: 627, s: (f) => dolly(H(-3.4, 8.6, 2.2), H(-8.6, 11.4, 0.6), pushK(f, 627, 0.0022), { fov: 34 }) },
    { f: 725, cut: true, s: (f) => dolly(H(-10.5, 12.6, 4.4), H(5.5, 6.5, -2.4), pushK(f, 725, 0.0022), { fov: 42 }) }, // "Dalam sebuah pengujian"
  ],
  8: [{ f: 795, s: (f) => dolly(H(-7.4, 10.3, 0.5), H(6, 7.3, 0), pushK(f, 795, 0.0015), { fov: 40 }) }],
  9: [{ f: 890, s: (f) => zoom(H(62, 7.5, 0.5), H(0, 15, 0), 34, pushK(f, 890, 0.002, 0.004, 30)) }], // "begitu hebat"
  10: [
    { f: 978, s: (f) => dolly(H(-3.6, 8.7, 2.4), H(-8.6, 11.5, 0.6), pushK(f, 978, 0.002), { fov: 34, roll: 0.04 }) },
    { f: 1043, cut: true, s: (f) => dolly(H(-4.6, 9.0, 3.2), H(-8.6, 11.3, 0.6), pushK(f, 1043, 0.0022), { fov: 36 }) }, // "Namun"
    { f: 1077, dur: 22, s: (f) => dolly(H(-5.6, 10.4, 2.4), H(-8.6, 11.6, 0.6), pushK(f, 1077, 0.002, 0.006, 24), { fov: 34, roll: -0.04 }) }, // "diperintahkan"
  ],
  11: [
    { f: 1095, s: (f) => zoom([-34, 17, -62], [42, 3, 2], 38, pushK(f, 1095, 0.0018)) },
    { f: 1204, cut: true, s: (f) => dolly([21, D0 + 1.4, -27.2], [21.5, D0 + 1.5, -36], pushK(f, 1204, 0.002), { fov: 36, roll: 0.03 }) }, // "ribuan orang"
    { f: 1258, cut: true, s: (f) => ({ pos: [12, 4.5, 6], look: shipMid(11, f, 11), fov: 40, roll: -0.02 }) }, // "meninggalkan pelabuhan"
  ],
  12: [{ f: 1325, s: (f) => { const s = shipC(12, f); return { pos: [s.x + 6, D0 + 2.0, -32.5], look: [s.x + 3, 6, s.z], fov: 38, roll: 0.02 }; } }],
  13: [{ f: 1395, s: (f) => dolly([SINK.x + 40, 6, SINK.z + 34], [SINK.x - 12, 11, SINK.z - 9], pushK(f, 1395, 0.0015), { fov: 36 }) }],
  14: [
    { f: 1465, s: (f) => dolly([SINK.x + 40, 6, SINK.z + 34], [SINK.x - 9, 11, SINK.z - 7], pushK(f, 1440, 0.0015), { fov: 36 }) },
    { f: 1510, cut: true, s: (f) => dolly([21, D0 + 1.4, -27.2], [21.5, D0 + 1.5, -36], pushK(f, 1510, 0.002), { fov: 34 }) }, // relief on the quay
  ],
  15: [
    { f: 1545, s: (f) => dolly([SINK.x + 38, 5, SINK.z + 32], [SINK.x - 5, 10, SINK.z - 4], pushK(f, 1545, 0.002), { fov: 36, roll: 0.03 }) },
    { f: 1598, cut: true, s: (f) => { const s = shipC(15, 1598), a = onShipLevel(s, [3.5, 0, -16]), b = onShipLevel(s, [1.5, 1.8, -5.6]); return dolly([a[0], 1.4, a[2]], b, pushK(f, 1598, 0.0025), { fov: 36, roll: -0.04 }); } }, // "lubang meriam"
  ],
  16: [
    { f: 1650, s: (f) => dolly([SINK.x - 62, D0 + 2.6, -38], [SINK.x - 2, 9, SINK.z], pushK(f, 1650, 0.0018), { fov: 30 }) },
  ],
  17: [{ f: 1765, s: (f) => dolly([21, D0 + 1.5, -27.6], [21.5, D0 + 1.6, -36], pushK(f, 1765, 0.003, 0.006, 30), { fov: 32, roll: -0.04 }) }],
  18: [
    { f: 1805, s: (f) => dolly(add(KIDAT, [0.5, 1.15, 3.6]), add(KIDAT, [0, 0.7, -0.4]), pushK(f, 1805, 0.0018), { fov: 34 }) },
    { f: 1902, cut: true, s: (f) => dolly(add(KIDAT, [0.1, 0.86, 1.2]), add(KIDAT, [0, 0.64, 0.0]), pushK(f, 1902, 0.0015), { fov: 34 }) }, // "Meriam terlalu berat"
    { f: 2008, dur: 24, s: (f) => dolly(add(KIDAT, [0.12, 0.82, 1.05]), add(KIDAT, [0.08, 0.64, 0.0]), pushK(f, 2008, 0.002), { fov: 34, roll: 0.035 }) },
  ],
  19: [
    { f: 2079, s: (f) => dolly(add(COURT_KING, [0.6, 1.55, 4.4]), add(COURT_KING, [0, 1.5, 0]), pushK(f, 2079, 0.0025), { fov: 32, roll: 0.03 }) },
    { f: 2160, cut: true, s: (f) => dolly(add(CHAIR_AT, [0.4, 1.3, 3.4]), add(CHAIR_AT, [0, 0.9, 0]), pushK(f, 2160, 0.0025), { fov: 32 }) }, // "pembuat kapal"
    { f: 2218, cut: true, s: (f) => dolly([COURT[0] + 0.5, D0 + 2.2, COURT[2] + 9.5], [COURT[0] + 0.5, D0 + 1.2, COURT[2] + 0.5], pushK(f, 2218, 0.0022), { fov: 38 }) }, // "dan orang yang menyetujui"
    { f: 2276, cut: true, s: (f) => dolly(add(COURT_KING, [0.3, 1.75, 2.6]), add(COURT_KING, [0, 1.72, 0]), pushK(f, 2276, 0.002, 0.007, 30), { fov: 30, roll: -0.045 }) }, // "sang Raja"
  ],
  20: [{ f: 2314, s: (f) => dolly([SINK.x - 44, 4.5, SINK.z - 30], [SINK.x, 3.5, SINK.z], pushK(f, 2314, 0.002), { fov: 36 }) }],
  21: [
    { f: 2434, s: (f) => dolly([MUSEUM.x + 13, D0 + 1.3, MUSEUM.z + 34], [MUSEUM.x + 7.5, D0 + 3.4, MUSEUM.z + 24], pushK(f, 2434, 0.002), { fov: 38 }) },
    { f: 2548, cut: true, s: (f) => dolly([MUSEUM.x - 21, D0 + 3.2, MUSEUM.z + 34], [MUSEUM.x - 1, D0 + 9, MUSEUM.z], pushK(f, 2548, 0.0015), { fov: 40 }) }, // "Kapal perang yang gagal berlayar"
    { f: 2600, dur: 100, s: () => ({ pos: [MUSEUM.x + 46, 30, MUSEUM.z + 58], look: [MUSEUM.x - 2, 12, MUSEUM.z], fov: 38, roll: 0 }) }, // crane out
  ],
};

// impact kicks: salute booms, gusts, the water, the sinking, the toy boat flip
const KICKS: [number, number][] = [[45.0, 0.5], [45.34, 0.5], [45.68, 0.5], [47.6, 0.7], [52.3, 1.0], [56.2, 0.8], [68.0, 0.6], [32.7, 0.6]];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const c = run(CAMS[id], f), a = kickAt(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / (360 * FH / Math.min(FW, FH))) * Math.tan((c.fov * Math.PI) / 360) * L * a; // ~3 px x a at 720p short side
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 12 },                                                        // figurehead CU
  { f: 78, cInf: 0 },                                                        // broadside, aerial
  { f: 203, cInf: 8 },                                                       // gunports
  { f: 262, cInf: 6 },                                                       // stern
  { f: 320, cInf: 12, focus: () => [KING_AT[0], KING_AT[1] + 1.75, KING_AT[2]] }, // the king (ship soft behind him)
  { f: 499, cInf: 4 },                                                       // wreck
  { f: 560, cInf: 9 },                                                       // the survivor on the yard
  { f: 627, cInf: 11 },                                                      // admiral MS
  { f: 725, cInf: 0 },                                                       // deck wide, running, bow-on
  { f: 978, cInf: 11 },                                                      // admiral
  { f: 1100, cInf: 0 },                                                      // departure wide
  { f: 1204, cInf: 10, focus: () => [21.5, D0 + 1.75, -33] },               // crowd MS
  { f: 1258, cInf: 0 },                                                      // the voyage
  { f: 1510, cInf: 10, focus: () => [21.5, D0 + 1.75, -33] },
  { f: 1545, cInf: 0 },
  { f: 1598, cInf: 7 },                                                      // gunports at the water
  { f: 1650, cInf: 0 },
  { f: 1765, cInf: 11, focus: () => [21.5, D0 + 1.75, -33] },
  { f: 1810, cInf: 10 },                                                     // the kid
  { f: 2085, cInf: 12 },                                                     // the court
  { f: 2218, cInf: 6 },
  { f: 2276, cInf: 13 },
  { f: 2320, cInf: 0 },                                                      // raising
  { f: 2440, cInf: 9 },                                                      // museum MS
  { f: 2548, cInf: 0 },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [];
export { MAIN_DECK, QUARTER_DECK };
