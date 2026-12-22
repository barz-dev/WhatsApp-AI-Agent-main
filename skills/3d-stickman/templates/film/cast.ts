// The Vasa cast as lit flat cards in the 3D world (same machinery as the bridge short): a canvas pool shared by equal
// drawings, yaw billboards shaded by cardShade(), soft multiply contact blobs, unlit effect cards on the NOINK layer.
// stage(id, t, cam) says who stands where in shot `id` at time t: the king and the envoys, the crew running across the
// rolling deck, the admiral, thousands on the quay, the kid and his two toy boats, the court, the 1961 tourists.
import * as THREE from "three";
import { Pen, bodyFront, bodySide, INK, SKINS, fxBurst, fxSplash, fxPuff, fxStars, fxCreak, fxRing, fxShadow, fxContact, Outfit, Expr, FrontOpts, SideOpts } from "./toon";
import { FPS, D0, SHOTS, V3, smooth, clamp01, shipAt, onShip, RUNS, RUN_DUR, STOP_T, KING_AT, ENVOYS, ADMIRAL_L, KIDAT, COURT, COURT_KING, CHAIR_AT,
  MUSEUM, SINK, SALUTE, GUST1, GUST2, FLOOD_T, SINK_T1, MAIN_DECK } from "./story";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";
import { PORT_X, PORT_ROWS, hullZ } from "./ship";

// ---------------- canvas pool ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { cv, tex, w, h };
};
export class Pool {
  private live = new Map<string, Entry>();
  private free: Entry[] = [];
  private reqs: Req[] = [];
  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void) {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }
  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) { const l = want.get(r.key); if (l) l.push(r); else want.set(r.key, [r]); }
    for (const [key, e] of this.live) if (!want.has(key)) { this.live.delete(key); this.free.push(e); }
    for (const [key, rs] of want) {
      let e = this.live.get(key);
      if (!e) {
        const r = rs[0], i = this.free.findIndex((x) => x.w === r.w && x.h === r.h);
        e = i >= 0 ? this.free.splice(i, 1)[0] : makeEntry(r.w, r.h);
        const g = e.cv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.w, e.h); g.setTransform(r.k, 0, 0, r.k, 0, 0);
        r.draw(new Pen(g));
        e.tex.needsUpdate = true;
        this.live.set(key, e);
      }
      for (const r of rs) r.tex = e.tex;
    }
    this.reqs = [];
  }
}

// ---------------- sprite meshes ----------------
const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();
export const SU = 0.00216; // metres per design unit: 1000 units = 2.16 m
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);
const ROOTS = new Set<THREE.Object3D>();
export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false;
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = rt ? Math.min(rt.width, rt.height) / 1080 : Math.min(r.domElement.width, r.domElement.height) / 1080; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}
export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; soft: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false;
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean) { this.mesh.material = soft ? this.soft : this.mat; }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
      this.blob.map = t; this.mesh.material = this.blob; this.mesh.renderOrder = 0.5;
    }
    else { this.mat.map = t; this.soft.map = t; this.mesh.renderOrder = 0; }
  }
}

// ---------------- placements ----------------
export type Place = {
  key: string; draw: (p: Pen) => void; x: number; y: number; z: number;
  scale?: number; mirror?: boolean; yaw?: number; roll?: number; size?: [number, number, number];
};
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean };
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; fwd: THREE.Vector3; sun?: THREE.Vector3 };
export type Stage = { places: Place[]; fx: FxPlace[] };

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const q = (v: number, n = 120) => Math.round(v * n) / n;
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : d < 45 ? [240, 400, 0.4] : [150, 250, 0.25];

// ---------------- outfits (1628 + 1961-today) ----------------
const SAIL_COATS = ["#8a5a3c", "#3f6fb5", "#b5653f", "#5d7a3a", "#c9b48a", "#7a4b6a"], CAPS = ["#c0353a", "#3f6fb5", "#e0a83a", "#5d7a3a", "#e9e2d0"];
const SAILOR = (v: number): Outfit => ({ jacket: SAIL_COATS[v % 6], pants: v % 2 ? "#4a4a5a" : "#6a5a48", boots: "#3a2a22", hat: "beanie", cap: CAPS[v % 5],
  skin: SKINS[v % 4], ...(v % 3 === 1 ? { moustache: "#4a3426" } : {}), ...(v % 5 === 3 ? { moustache: "#2a201a" } : {}) });
const SAILORS = Array.from({ length: 12 }, (_, v) => SAILOR(v));
const ADMIRAL: Outfit = { jacket: "#2f3f6a", pants: "#3b3f52", boots: INK, hat: "brim", hatCol: "#2a2630", feather: "#f2ece0", cap: "#c9a24a", sash: "#3f8fd0",
  buttons: "#e8c45a", moustache: "#cfc8bd", build: "stout", sword: true };
const KING: Outfit = { jacket: "#2c4a96", pants: "#e3d3a8", boots: "#5a3b2a", hat: "crown", sash: "#f2c445", buttons: "#f2c445", moustache: "#9a6a34", build: "stout", skin: "#ffe2c2" };
const ENVOY: Outfit[] = [
  { jacket: "#7a2a3a", pants: "#3b3f52", boots: INK, hat: "brim", hatCol: "#3a2a30", feather: "#d23b3b", cap: "#d9b45a", moustache: "#2a201a", skin: SKINS[1] },
  { jacket: "#2f6a5a", pants: "#4a3a32", boots: INK, hat: "brim", hatCol: "#26302c", feather: "#f3d35a", cap: "#c9a24a", moustache: "#6a4a2a", build: "stout", skin: SKINS[2] },
];
const FOLK_COATS = ["#3f6fb5", "#8c3b4a", "#5d7a3a", "#b5653f", "#2f5f6a", "#7b5ac9", "#a8742e", "#4a5a7a"];
const FOLK = Array.from({ length: 12 }, (_, v): Outfit => {
  const o: Outfit = { jacket: FOLK_COATS[v % 8], pants: "#3b3f52", boots: "#4a3426", skin: SKINS[v % 4] };
  if (v % 2) return { ...o, hat: "bonnet", dress: ["#d9a441", "#c25a7a", "#5a8fc2", "#6aa05a"][v % 4] };
  return { ...o, hat: "brim", hatCol: ["#2e2a36", "#4a3426", "#3a3d47"][v % 3], cap: ["#c9a24a", "#8c3b4a", "#3f6fb5"][v % 3], ...(v % 4 === 0 ? { feather: "#f2ece0" } : {}),
    ...(v % 3 === 2 ? { moustache: "#4a3426" } : {}) };
});
const KID: Outfit = { jacket: "#f08a2c", pants: "#3b5b9a", boots: "#5a3b2a", hat: "beanie", cap: "#e2453c", build: "kid" };
const JUDGE = (v: number): Outfit => ({ jacket: ["#26222e", "#2e2a3a", "#3a2a2a"][v % 3], pants: "#26222e", boots: INK, hat: "brim", hatCol: "#1d1b22", cap: "#26222e",
  moustache: ["#cfc8bd", "#4a3426", "#8a8078"][v % 3], skin: SKINS[v % 4], build: v === 1 ? "stout" : "adult" });
const TOURIST = Array.from({ length: 10 }, (_, v): Outfit => {
  const j = ["#e85d75", "#3fb0c9", "#f2c14e", "#6bbf59", "#8e6ad8", "#f08a2c", "#2f6fb5", "#e9e2d0", "#c94f4f", "#4fb39a"][v];
  const o: Outfit = { jacket: j, pants: v % 3 ? "#3b5b9a" : "#3b3f52", boots: v % 2 ? "#f4f1ea" : "#3a2a22", skin: SKINS[(v + 1) % 4] };
  if (v % 3 === 0) return { ...o, hat: "cap", cap: ["#2f6fb5", "#e2453c", "#f2c14e"][v % 3] };
  if (v % 4 === 1) return { ...o, hat: "hair", hair: ["#5a3b2a", "#2a201a", "#c9a24a"][v % 3], dress: ["#5a8fc2", "#e85d75"][v % 2] };
  return { ...o, hat: "hair", hair: ["#5a3b2a", "#2a201a", "#c9a24a", "#8a5a34"][v % 4] };
});
const WORKER = (v: number): Outfit => ({ jacket: v % 2 ? "#3f6fb5" : "#e07a2c", pants: "#3b3f52", boots: "#3a2a22", hat: "cap", cap: "#f2c14e", skin: SKINS[v % 4] });

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" = "day";
const sunOf = (root: THREE.Object3D) => {
  let s: THREE.DirectionalLight | null = null;
  root.traverse((o) => { if (!s && o instanceof THREE.DirectionalLight && o.castShadow) s = o; });
  return s as THREE.DirectionalLight | null;
};
const findSun = (cam: CamInfo, out: THREE.Vector3) => {
  if (cam.sun) return out.copy(cam.sun).normalize();
  let best: THREE.DirectionalLight | null = null, err = Infinity;
  for (const r of ROOTS) {
    if (!r.parent) continue;
    const s = sunOf(r);
    if (!s) continue;
    const d = tmp.copy(s.target.position).sub(cam.pos), e = Math.abs(d.dot(cam.right)) / (d.length() || 1);
    if (e < err) { err = e; best = s; }
  }
  return best ? out.copy(best.position).sub(best.target.position).normalize() : out;
};
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1), sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};
const viewOf = (cam: CamInfo, x: number, z: number, dx: number, dz: number) => {
  const tx = cam.pos.x - x, tz = cam.pos.z - z, tl = Math.hypot(tx, tz) || 1;
  const c = (tx * dx + tz * dz) / tl;
  return { side: Math.abs(c) < 0.57, mirror: dx * cam.right.x + dz * cam.right.z < 0, fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20 };
};

// ---------------- life ----------------
const LEAD = 2 / FPS;
const LID = [0.5, 1, 1, 0.5];
const lidAt = (t: number, i: number) => {
  const f = Math.round(t * FPS);
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(15 + 54 * hh(i * 31 + n, 13));
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));
/** the expression in force at time t from a cue list [[time, expr], ...] (changes land LEAD before the word) */
const cue = <T,>(t: number, list: [number, T][]): T => { let e = list[0][1]; for (const [ts, x] of list) if (t >= ts - LEAD) e = x; return e; };

type Who = { i: number; o: Outfit; okey: string };
const person = (cam: CamInfo, who: Who, x: number, y: number, z: number, view: { side: boolean; mirror: boolean }, fo: FrontOpts, so: SideOpts, scale = 1, roll = 0): Place => {
  const d = cam.pos.distanceTo(tmp.set(x, y + 1.2, z)) / scale;
  const [w, h, k] = tier(d);
  const mirror = view.side && view.mirror, light = light2D(cam, mirror), seed = (who.i * 5 + 3) % 7 + 1;
  const f2: FrontOpts = { ...fo, light, seed }, s2: SideOpts = { ...so, light, seed };
  const key = view.side ? `S|${who.okey}|${fkey(s2)}` : `F|${who.okey}|${fkey(f2)}`;
  return { key, x, y, z, scale, mirror, roll, draw: (p) => (view.side ? bodySide(p, who.o, s2) : bodyFront(p, who.o, f2)), size: [w, h, k] };
};
const front = { side: false, mirror: false };

const CONTACT: Record<"day" | "golden", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33] };
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1, tail = true) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day" && tail) {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h;
    const tc = hexOf(TAIL, k);
    out.fx.push({ key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc), x: x + ox * c, y: y + 0.018, z: z + oz * c, w: 0.72 * sc, h, flat: true, rot });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), x: x + ox * 0.03 * sc, y: y + 0.022, z: z + oz * 0.03 * sc, w: 0.52 * sc, h: 0.4 * sc, flat: true, rot });
};

// ---------------- extra effect drawings ----------------
const fxSmoke = (p: Pen, t: number) => {
  const a = Math.min(1, 1.5 * (1 - t) ** 0.6);
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2 + 0.4, d = 40 + 120 * t, r = (70 + 30 * (i % 3)) * (0.6 + 0.6 * t);
    p.ell(250 + d * Math.cos(ang), 260 + d * 0.6 * Math.sin(ang) - 60 * t, r, r * 0.82, `rgba(236,232,226,${a.toFixed(3)})`, 0);
  }
  p.ell(250, 260 - 60 * t, 110 * (0.7 + 0.5 * t), 90 * (0.7 + 0.5 * t), `rgba(250,248,244,${a.toFixed(3)})`, 0);
};
const fxWind = (p: Pen, t: number) => {
  const g = p.g; g.lineCap = "round";
  for (let k = 0; k < 4; k++) {
    const y = 80 + k * 90, x0 = -200 + 1100 * t - k * 60, a = Math.sin(Math.min(1, t * 1.6) * Math.PI);
    if (a < 0.02) continue;
    g.beginPath(); g.moveTo(x0, y);
    for (let i = 1; i <= 20; i++) g.lineTo(x0 + i * 18, y + 14 * Math.sin(i * 0.5 + k));
    g.arc(x0 + 380, y - 30, 28, Math.PI * 0.5, Math.PI * 2.1, true);
    g.strokeStyle = `rgba(255,255,255,${(0.9 * a).toFixed(3)})`; g.lineWidth = 12; g.stroke();
  }
};
const fxHat = (p: Pen) => {
  p.ell(200, 150, 160, 34, "#3a2a30", 9);
  p.poly([[110, 150], [125, 70], [170, 48], [230, 48], [275, 70], [290, 150]], "#3a2a30", 9);
  p.poly([[112, 118], [288, 118], [290, 140], [110, 140]], "#c9a24a", 6);
};
const fxCap = (p: Pen) => { p.ell(200, 140, 120, 80, "#c0353a", 9, 180, 360); p.ell(200, 140, 125, 22, "#9a2a2a", 8); };
const fxStone = (p: Pen) => { p.ell(100, 100, 82, 70, "#8a8a94", 9); p.ell(78, 78, 26, 16, "#b4b4bc", 0); };
const fxPour = (p: Pen, t: number) => {
  // water gushing in through a gunport: a curling tongue of water + droplets, seen from outside
  const w = 1 + 0.1 * Math.sin(t * 40);
  p.poly([[60, 40], [340, 40], [330, 120 * w], [250, 300], [150, 300], [70, 120 * w]], "#bfe8ff", 9);
  p.poly([[110, 70], [290, 70], [260, 200], [140, 200]], "#7fd0f5", 0);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI + t * 10; p.ell(200 + 150 * Math.cos(a), 300 + 30 * Math.sin(a * 2), 16, 20, "#bfe8ff", 6); }
};
const fxBubbles = (p: Pen, t: number) => {
  for (let i = 0; i < 9; i++) { const x = 60 + ((i * 97) % 380), y = 420 - ((t * 300 + i * 53) % 400), r = 10 + (i % 4) * 7; p.ell(x, y, r, r, "rgba(225,245,255,0.9)", 5); }
};

// ---------------- the crowd on the quay ----------------
const QUAY: { x: number; z: number; o: number; s: number }[] = [];
for (let i = 0; i < 96; i++) {
  const row = i % 6, x = -22 + Math.floor(i / 6) * 5.4 + hh(i) * 3.6 - (row % 2) * 1.7, z = -31.8 - row * 1.55 - hh(i, 2) * 0.7;
  QUAY.push({ x, z, o: (i * 7 + row) % 12, s: hh(i, 5) < 0.12 ? 0.72 : 1 });
}
type Mood = { expr: Expr; arms?: FrontOpts["arms"]; wave?: number; hop?: number };
const quayMood = (id: number, t: number, i: number): Mood => {
  const w = q(Math.sin(t * 9 + i * 1.3), 20), happy: Expr[] = ["grin", "smile", "laugh", "smile_closed"];
  if (id <= 4) return { expr: happy[i % 4], arms: i % 5 === 0 ? "point" : undefined };
  if (id === 11) return t < 40.2 - LEAD ? { expr: happy[i % 4] } : { expr: i % 3 ? "laugh" : "grin", arms: i % 4 === 1 ? "cheer" : undefined, wave: i % 4 === 1 ? w : undefined, hop: i % 4 === 1 ? 1 : 0 };
  if (id === 12) return { expr: i % 2 ? "laugh" : "grin", arms: i % 3 === 0 ? "cheer" : undefined, wave: w, hop: i % 3 === 0 ? 1 : 0 };
  if (id === 13) return t < 47.6 - LEAD ? { expr: "grin" } : { expr: i % 2 ? "nervous" : "shock" };
  if (id === 14) return t < 50.28 - LEAD ? { expr: "nervous" } : { expr: i % 3 ? "relief_open" : "relief", arms: i % 3 === 0 ? "cheer" : undefined, wave: w };
  if (id === 15) return { expr: i % 2 ? "shock" : "nervous", arms: i % 4 === 0 ? "up" : undefined };
  return { expr: "shock", arms: i % 3 === 0 ? "up" : i % 3 === 1 ? undefined : "shrug" };
};
const quayCrowd = (id: number, t: number, cam: CamInfo, out: Stage, xmin = -40, xmax = 80) => {
  QUAY.forEach((c, i) => {
    if (c.x < xmin || c.x > xmax) return;
    const m = quayMood(id, t, i), kid = c.s < 1, o = kid ? KID : FOLK[c.o];
    const hop = (m.hop ?? 0) * Math.max(0, Math.sin(t * 8 + i)) * 0.14;
    const fo: FrontOpts = { mode: "stand", expr: m.expr, arms: m.arms, wave: m.wave, blink: lidAt(t, i + 40), look: i % 3 - 1 };
    out.places.push(person(cam, { i: i + 200, o, okey: kid ? "kid" : `f${c.o}` }, c.x, D0 + hop, c.z, front, fo, {}, c.s));
    blob(out, c.x, D0, c.z, c.s, hop > 0.02 ? 0.6 : 1);
    if (id === 17 && i % 4 === 2 && t > 58.9) { // a hat drops
      const u = clamp01((t - 58.9 - hh(i) * 0.3) / 0.5);
      out.fx.push({ key: "hat", cw: 400, ch: 200, draw: fxHat, x: c.x, y: D0 + 2.0 - 1.9 * u * u, z: c.z + 0.05, w: 0.5, h: 0.25, rot: u * 1.2 });
    }
  });
};

// ---------------- the crew ----------------
/** where sailor i stands on the main deck (ship-local x, z) at time t of the stability test */
const crewZ = (t: number, i: number) => {
  let side = -1, from = -1, start = -99;
  for (const [ts, s] of RUNS) if (t >= ts + hh(i, 8) * 0.12) { from = side; side = s; start = ts + hh(i, 8) * 0.12; }
  const u = smooth((t - start) / RUN_DUR);
  const z = 3.7 * (from + (side - from) * u);
  return { z, running: u > 0 && u < 1, dir: Math.sign(side - from) };
};
const CREW_X = Array.from({ length: 30 }, (_, i) => -6.4 + (i % 15) * 1.55 + (i >= 15 ? 0.75 : 0));
const deckCrew = (id: number, t: number, cam: CamInfo, out: Stage) => {
  const s = shipAt(id, t), fx = Math.sign(cam.fwd.x) || 1, roll = s.heel * fx;
  for (let i = 0; i < 30; i++) {
    const lx = CREW_X[i], { z: cz, running, dir } = crewZ(t, i);
    const lz = cz + (i >= 15 ? 0.8 : -0.4) * 1 + (hh(i, 3) - 0.5) * 0.4;
    const fell = t > STOP_T + 0.1 && i % 4 === 1;
    const [x, y, z] = onShip(s, [lx, MAIN_DECK, lz]);
    const who: Who = { i, o: SAILORS[i % 12], okey: `s${i % 12}` };
    let expr: Expr = cue(t, [[0, i % 3 ? "neutral" : "smile"], [23.24, i % 2 ? "nervous" : "neutral"], [26.55, "grin"], [29.95, i % 2 ? "nervous" : "grin"], [31.0, "shock"], [STOP_T, i % 3 ? "dazed" : "shock"]]);
    if (fell) expr = "dazed";
    const phase = q((t * 2.3 + hh(i)) % 1, 40);
    if (running) {
      const view = viewOf(cam, x, z, 0, dir);
      out.places.push(person(cam, who, x, y, z, view, { mode: "march", phase, expr, blink: 0, lift: 90 }, { mode: "march", phase, expr, stomp: 1.3, stride: 1.4 * view.fs }, 1, roll));
    } else {
      out.places.push(person(cam, who, x, y, z, front, { mode: fell ? "sit" : "stand", expr, blink: lidAt(t, i), look: i % 3 - 1, arms: t > STOP_T && i % 5 === 2 ? "up" : undefined }, {}, 1, roll));
    }
    if (Math.abs(s.heel) < 0.06) blob(out, x, y, z, 1, 0.9, false);
  }
};
const admiralAt = (id: number, t: number, cam: CamInfo, out: Stage) => {
  const s = shipAt(id, t), fx = Math.sign(cam.fwd.x) || 1;
  const [x, y, z] = onShip(s, id === 8 ? [ADMIRAL_L[0], ADMIRAL_L[1], 4.2] : ADMIRAL_L);
  const expr = cue<Expr>(t, [[0, "stern"], [23.24, "nervous"], [24.36, "stern"], [31.0, "nervous"], [32.72, "shock"], [33.6, "nervous"], [34.82, "neutral"], [35.72, "stern"]]);
  const arms = cue<FrontOpts["arms"] | undefined>(t, [[0, undefined], [32.72, "up"], [34.0, undefined], [34.82, "shrug"], [35.9, "point"]]);
  out.places.push(person(cam, { i: 90, o: ADMIRAL, okey: "adm" }, x, y, z, front, { mode: "stand", expr, arms, wave: q(Math.sin(t * 14), 10), blink: lidAt(t, 90) }, {}, 1, s.heel * fx));
  if (Math.abs(s.heel) < 0.06) blob(out, x, y, z, 1.1, 1, false);
};
/** a handful of hands on deck during the voyage, gripping on as she heels */
const voyageCrew = (id: number, t: number, cam: CamInfo, out: Stage) => {
  const s = shipAt(id, t);
  if (s.sink > 6) return;
  for (let i = 0; i < 9; i++) {
    const lx = -5 + i * 2.4, lz = (i % 2 ? -1 : 1) * (2 + hh(i) * 1.5);
    const [x, y, z] = onShip(s, [lx, MAIN_DECK, lz]);
    const expr = cue<Expr>(t, [[0, "grin"], [GUST1, "nervous"], [50.28, "relief"], [GUST2, "shock"]]);
    out.places.push(person(cam, { i: 300 + i, o: SAILORS[(i + 3) % 12], okey: `s${(i + 3) % 12}` }, x, y, z, front,
      { mode: "stand", expr, blink: lidAt(t, 300 + i), arms: t < 45 && i % 3 === 0 ? "cheer" : t > GUST2 && i % 2 ? "up" : undefined, wave: q(Math.sin(t * 9 + i), 20) }, {}, 1, -s.heel * (Math.sign(cam.fwd.x) || 1) * 0.6));
  }
};

// ---------------- the voyage effects ----------------
const voyageFx = (id: number, t: number, out: Stage) => {
  const s = shipAt(id, t);
  // salute: smoke from the port-side lower ports in a ripple
  SALUTE.forEach((ts, k) => {
    const u = (t - ts) / 1.6;
    if (u < 0 || u >= 1) return;
    const px = PORT_X[2 + k * 2], [x, y, z] = onShip(s, [px, 2.3, -hullZ(px, 2.3) - 1.2 - 2.4 * u]);
    out.fx.push({ key: `smoke${q(u, 30)}`, cw: 500, ch: 500, draw: (p) => fxSmoke(p, q(u, 30)), x, y: y + 1.2 + 2.5 * u, z, w: 6.5 + 7 * u, h: 6.5 + 7 * u, soft: true });
    if (u < 0.12) out.fx.push({ key: `burst${q(u / 0.12, 10)}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, q(u / 0.12, 10), "#ffe08a"), x, y, z: z - 0.3, w: 2.4, h: 2.4 });
  });
  // gusts: white wind curls sweeping in over the water toward the sails
  for (const tg of [GUST1, GUST2]) {
    const u = (t - (tg - 0.5)) / 1.5;
    if (u < 0 || u >= 1) continue;
    for (let k = 0; k < 3; k++) {
      const [x, y, z] = onShip({ ...s, heel: 0 }, [-6 + k * 9, 12 + k * 5, -14 + 22 * u]);
      out.fx.push({ key: `wind${q(u, 30)}`, cw: 800, ch: 400, draw: (p) => fxWind(p, q(u, 30)), x, y, z, w: 14, h: 7, soft: true });
    }
  }
  // water pouring in through the port lower gunports once they reach the sea
  if (t > FLOOD_T && s.sink < 4) for (const row of PORT_ROWS) for (const px of PORT_X) {
    const ly = (row.y0 + row.y1) / 2, [x, y, z] = onShip(s, [px, ly, -hullZ(px, ly) - 0.25]);
    if (y > 1.3 || y < -0.6) continue;
    out.fx.push({ key: `pour${q((t * 3 + px) % 1, 12)}`, cw: 400, ch: 340, draw: (p) => fxPour(p, q((t * 3 + px) % 1, 12)), x, y: Math.max(0.55, y + 0.2), z, w: 2.0, h: 1.7 });
  }
  // the end: splashes, rings and bubbles where she went down
  if (t > SINK_T1 - 1.4 && t < SINK_T1 + 2.5) {
    const u = clamp01((t - (SINK_T1 - 1.4)) / 2.4);
    for (const [dx, dz, sc] of [[-12, 2, 1.2], [4, -3, 1.0], [14, 4, 0.9], [-2, 6, 0.8]] as const)
      out.fx.push({ key: `splash${q(u, 30)}`, cw: 800, ch: 800, draw: (p) => fxSplash(p, q(u, 30)), x: SINK.x + dx, y: 3.2 * sc, z: SINK.z + dz, w: 9 * sc, h: 9 * sc });
    out.fx.push({ key: `ring${q(u, 30)}`, cw: 600, ch: 600, draw: (p) => fxRing(p, q(u, 30)), x: SINK.x, y: 0.05, z: SINK.z, w: 40 * (0.4 + u), h: 40 * (0.4 + u), flat: true });
    out.fx.push({ key: `bub${q((t * 0.8) % 1, 30)}`, cw: 500, ch: 500, draw: (p) => fxBubbles(p, q((t * 0.8) % 1, 30)), x: SINK.x - 4, y: 1.2, z: SINK.z, w: 6, h: 6 });
  }
};

// ---------------- the wreck (flash-forward) ----------------
const wreck = (t: number, cam: CamInfo, out: Stage) => {
  const s = shipAt(6, t);
  const [x, y, z] = onShip(s, [2.3, 35.5 + 0.05, -5.4]);
  out.places.push(person(cam, { i: 400, o: SAILORS[2], okey: "s2" }, x, y - 0.55, z, front, { mode: "sit", expr: cue<Expr>(t, [[0, "dazed"], [18.34, "pained"]]), blink: lidAt(t, 400) }, {}));
  out.fx.push({ key: `stars${q((t * 0.9) % 1, 30)}`, cw: 420, ch: 210, draw: (p) => fxStars(p, q((t * 0.9) % 1, 30)), x, y: y + 0.95, z, w: 0.8, h: 0.4 });
  const fl: [number, number, string][] = [[-20, -12, "hat"], [-11, -17, "cap"], [-26, -6, "cap"], [-6, -8, "hat"]];
  fl.forEach(([dx, dz, k], i) => {
    const bob = 0.05 * Math.sin(t * 1.8 + i * 1.3), px = SINK.x + dx, pz = SINK.z + dz;
    out.fx.push({ key: k, cw: 400, ch: 200, draw: k === "hat" ? fxHat : fxCap, x: px, y: 0.12 + bob, z: pz, w: 0.9, h: 0.45, rot: 0.2 * Math.sin(t + i) });
    const u = q(((t * 0.45 + i * 0.3) % 1), 30);
    out.fx.push({ key: `ring${u}`, cw: 600, ch: 600, draw: (p) => fxRing(p, u), x: px, y: 0.03, z: pz, w: 2.2, h: 2.2, flat: true });
  });
};

// ---------------- the kid and the two toy boats ----------------
export const STONE_ON = 64.55, POKE = 67.24, FLIP = 68.0;
const kid = (t: number, cam: CamInfo, out: Stage) => {
  const [kx, ky, kz] = [KIDAT[0], KIDAT[1], KIDAT[2] - 0.95];
  const expr = cue<Expr>(t, [[0, "neutral"], [61.54, "stern"], [62.76, "grin"], [STONE_ON, "smile"], [65.94, "neutral"], [POKE, "grin"], [FLIP, "shock"], [68.9, "laugh"]]);
  const arms = cue<FrontOpts["arms"] | undefined>(t, [[0, undefined], [62.6, "hold"], [STONE_ON + 0.1, undefined], [65.94, "point"], [66.8, undefined], [POKE - 0.2, "point"], [POKE + 0.45, undefined], [FLIP + 0.2, "up"], [69.0, undefined]]);
  out.places.push(person(cam, { i: 77, o: KID, okey: "kid" }, kx, ky, kz, front, { mode: "stand", expr, arms, blink: lidAt(t, 77), look: t > 65.9 && t < 67 ? -1 : 0 }, {}, 0.78));
  blob(out, kx, ky, kz, 0.78);
  // the stone in the kid's hands, then lifted onto boat B's mast (world.ts owns the boats; this is the card)
  if (t > 62.6 - LEAD && t < STONE_ON) {
    const u = smooth((t - 64.0) / 0.5), hx = kx + 0.0, hy = ky + 0.95;
    out.fx.push({ key: "stone", cw: 200, ch: 200, draw: fxStone, x: hx + (KIDAT[0] + 0.3 - hx) * u, y: hy + (KIDAT[1] + 1.02 - hy) * u + 0.25 * Math.sin(Math.PI * u), z: kz + 0.12 + (KIDAT[2] - kz) * u, w: 0.13, h: 0.13 });
  }
  if (t > FLIP && t < FLIP + 0.8) {
    const u = (t - FLIP) / 0.8;
    out.fx.push({ key: `splash${q(u, 30)}`, cw: 800, ch: 800, draw: (p) => fxSplash(p, q(u, 30)), x: KIDAT[0] + 0.3, y: KIDAT[1] + 0.72, z: KIDAT[2], w: 0.6, h: 0.6 });
  }
};

// ---------------- the inquiry ----------------
const court = (t: number, cam: CamInfo, out: Stage) => {
  const kexpr = cue<Expr>(t, [[0, "stern"], [70.94, "stern"], [71.78, "neutral"], [74.06, "neutral"], [75.64, "nervous"], [76.22, "shock"], [76.9, "nervous"]]);
  const karms = cue<FrontOpts["arms"] | undefined>(t, [[0, "fist"], [71.78, undefined], [76.22, "shrug"]]);
  out.places.push(person(cam, { i: 60, o: KING, okey: "king" }, ...COURT_KING, front, { mode: "stand", expr: kexpr, arms: karms, wave: q(Math.sin(t * 12), 10), blink: lidAt(t, 60) }, {}));
  blob(out, COURT_KING[0], D0, COURT_KING[2], 1.1);
  // three judges seated behind the table, eyes: king (+1) -> the empty chair (-1) -> slowly back to the king
  for (let j = 0; j < 3; j++) {
    const x = COURT[0] - 0.4 + j * 1.6, z = COURT[2] - 1.0;
    const look = cue<number>(t, [[0, 1], [72.1, -1], [74.3 + j * 0.25, 0], [75.2 + j * 0.2, 1]]);
    const expr = cue<Expr>(t, [[0, "stern"], [72.12, "neutral"], [74.52, "stern"], [76.22, "smile_closed"]]);
    out.places.push(person(cam, { i: 70 + j, o: JUDGE(j), okey: `j${j}` }, x, D0 + 0.42, z, front, { mode: "sit", expr, look, blink: lidAt(t, 70 + j) }, {}));
  }
  // the empty chair keeps the dead shipwright's hat
  out.fx.push({ key: "hat", cw: 400, ch: 200, draw: fxHat, x: CHAIR_AT[0], y: D0 + 0.62, z: CHAIR_AT[2] + 0.05, w: 0.6, h: 0.3 });
};

// ---------------- 1961 + the museum ----------------
const raise = (t: number, cam: CamInfo, out: Stage) => {
  const s = shipAt(20, t);
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1, [x, , z] = onShip({ ...s, heel: 0, sink: 0 }, [-12 + (i % 3) * 10, 0, side * 12.5]);
    const expr = cue<Expr>(t, [[0, "neutral"], [80.6, i % 2 ? "grin" : "laugh"]]);
    out.places.push(person(cam, { i: 500 + i, o: WORKER(i), okey: `w${i}` }, x, 1.6, z, front, { mode: "stand", expr, arms: t > 80.6 && i % 2 ? "cheer" : undefined, wave: q(Math.sin(t * 9 + i), 20), blink: lidAt(t, 500 + i) }, {}));
  }
  const u = clamp01((t - 79.6) / 2.4);
  if (u > 0 && u < 1) for (let k = 0; k < 7; k++) {
    const [x, , z] = onShip({ ...s, heel: 0, sink: 0 }, [-18 + k * 6, 0, (k % 2 ? 1 : -1) * 6.2]);
    const v = q((u * 2 + k * 0.13) % 1, 30);
    out.fx.push({ key: `splash${v}`, cw: 800, ch: 800, draw: (p) => fxSplash(p, v), x, y: 2.4, z, w: 6, h: 6 });
  }
};
const museum = (t: number, cam: CamInfo, out: Stage) => {
  ([[5.5, 27.2, 0], [7.4, 26.4, 1], [9.2, 27.6, 2], [11.0, 26.8, 3], [6.6, 29.0, 4], [10.2, 29.4, 5]] as const).forEach(([dx, dz, k]) => {
    const x = MUSEUM.x + dx, z = MUSEUM.z + dz, kidS = k === 4 ? 0.72 : 1;
    const expr = cue<Expr>(t, [[0, k % 2 ? "relief_open" : "smile"], [82.28, k % 2 ? "grin" : "laugh"], [85.02, "relief_open"]]);
    out.places.push(person(cam, { i: 700 + k, o: kidS < 1 ? KID : TOURIST[(k * 3) % 10], okey: kidS < 1 ? "kid" : `t${(k * 3) % 10}` }, x, D0, z, front,
      { mode: "stand", expr, prop: k === 3 ? "icecream" : null, arms: k === 1 || k === 4 ? "point" : k === 5 ? "cheer" : undefined, wave: q(Math.sin(t * 7 + k), 20), look: -1, blink: lidAt(t, 700 + k) }, {}, kidS));
    blob(out, x, D0, z, kidS);
  });
  for (let i = 0; i < 44; i++) {
    const a = hh(i, 1), row = i % 4, x = MUSEUM.x - 26 + (i / 44) * 52 + (a - 0.5) * 2, z = MUSEUM.z + 9 + row * 2.2 + hh(i, 2) * 1.2;
    const walk = i % 3 === 0, sp = 0.5 + hh(i, 3) * 0.4, dx = walk ? (i % 2 ? 1 : -1) : 0, px = x + dx * sp * (t - 81.3);
    const o = TOURIST[i % 10], kidS = i % 7 === 3 ? 0.72 : 1;
    const prop = i % 6 === 1 ? "icecream" : null;
    const expr: Expr = (["smile", "grin", "relief_open", "laugh", "smile_closed"] as Expr[])[i % 5];
    const phase = q(((t * sp) / 0.7 + hh(i, 5)) % 1, 60);
    const view = walk ? viewOf(cam, px, z, dx, 0) : front;
    out.places.push(person(cam, { i: 600 + i, o: kidS < 1 ? KID : o, okey: kidS < 1 ? "kid" : `t${i % 10}` }, px, D0, z, view,
      { mode: walk ? "stroll" : "stand", phase, expr, prop, look: walk ? 0 : -1 + (i % 3), arms: !walk && i % 5 === 2 ? "point" : undefined, blink: lidAt(t, 600 + i) },
      { mode: "march", phase, expr, stomp: 0.5, stride: 0.8 * (view as { fs?: number }).fs! || 0.8 }, kidS));
    blob(out, px, D0, z, kidS);
  }
};

// ---------------- king on the quay ----------------
const kingQuay = (t: number, cam: CamInfo, out: Stage) => {
  const expr = cue<Expr>(t, [[0, "smile"], [10.8, "grin"], [11.98, "laugh"], [13.54, "grin"], [15.14, "nervous"]]);
  const arms = cue<FrontOpts["arms"] | undefined>(t, [[0, undefined], [11.42, "point"], [13.2, "cheer"], [14.66, undefined]]);
  out.places.push(person(cam, { i: 60, o: KING, okey: "king" }, ...KING_AT, front, { mode: "stand", expr, arms, wave: q(Math.sin(t * 8), 10), blink: lidAt(t, 60) }, {}, 1));
  blob(out, KING_AT[0], D0, KING_AT[2], 1.1);
  ENVOYS.forEach((p, k) => {
    const e = cue<Expr>(t, [[0, "neutral"], [13.2 + k * 0.1, "shock"], [14.0, "nervous"]]);
    out.places.push(person(cam, { i: 61 + k, o: ENVOY[k], okey: `env${k}` }, ...p, front, { mode: "stand", expr: e, look: k ? -1 : 1, blink: lidAt(t, 61 + k) }, {}, 1));
    blob(out, p[0], D0, p[2]);
  });
};

/** everything with a face in shot `id` at time t */
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  switch (s.crowd) {
    case "none": quayCrowd(id, t, cam, out, -24, 24); break;
    case "king": kingQuay(t, cam, out); quayCrowd(1, t, cam, out, -40, -2); break;
    case "wreck": wreck(t, cam, out); break;
    case "deck": deckCrew(id, t, cam, out); admiralAt(id, t, cam, out); break;
    case "admiral": admiralAt(id, t, cam, out); deckCrew(id, t, cam, out); break;
    case "quay": quayCrowd(id, t, cam, out); voyageCrew(id, t, cam, out); voyageFx(id, t, out); break;
    case "kid": kid(t, cam, out); break;
    case "court": court(t, cam, out); break;
    case "raise": raise(t, cam, out); break;
    case "museum": museum(t, cam, out); break;
  }
  if (id === 7 && t > 23.1 && t < 24.4) { // the hull creaks: "tanda bahaya"
    const sh = shipAt(id, t);
    [[2, 7.6, -5.4], [-6, 8.0, -5.3], [9, 7.4, -5.2]].forEach(([lx, ly, lz], i) => {
      const [x, y, z] = onShip(sh, [lx, ly, lz]), u = q((t * 1.3 + i * 0.37) % 1, 30);
      out.fx.push({ key: `creak${u}`, cw: 300, ch: 300, draw: (p) => fxCreak(p, u), x, y, z, w: 0.9, h: 0.9, rot: i * 0.6 - 0.6 });
    });
  }
  return out;
};
export { FPS };
