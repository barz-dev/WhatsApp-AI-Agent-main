// The Vasa (1628) built from code: lofted oak hull with a stepped sheer (main deck, quarterdeck, poop), two rows of
// gunports with hinged red lids (gold lion faces), bronze guns that run out, a blue-and-gold carved stern, quarter
// galleries, three masts with fighting tops, yards, sails (furled or set + billowing), shrouds, the Swedish ensign
// and pennants, a gilded lion figurehead. Local frame: x = toward the bow, y = up (0 = waterline), z = starboard.
// pose(state) moves the whole ship (sail, heel, sink) every frame; the hull itself is static geometry.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lam, V, Batch, boxGeo } from "./build";
import { ctex } from "./paint";
import { twoTone } from "./shade";

export const STERN_X = -23, BOW_X = 22, KEEL = -4.6, BEAM = 5.85;
export const MAIN_DECK = 6.6, QUARTER_DECK = 9.8, POOP_DECK = 12.8;
export const QD_X = -8, POOP_X = -15;
const PX = 80; // hull texture px per metre
const TX0 = STERN_X, TY0 = -5, TW = 45, TH = 22; // hull texture covers x -23..22, y -5..17

const sm = (a: number, b: number, x: number) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
/** maximum half-breadth at station x */
export const halfBeam = (x: number) => {
  if (x > 6) { const u = Math.min(1, (x - 6) / (BOW_X - 6)); return BEAM * Math.sqrt(Math.max(0, 1 - u * u)) + 0.02; }
  if (x < -10) { const u = (x + 10) / (STERN_X + 10); return BEAM * (1 - 0.3 * u * u); }
  return BEAM;
};
/** top of the hull side (rail) at station x: stepped sheer rising to the stern */
export const topY = (x: number) => {
  const bow = 7.4 + 1.3 * sm(8, 21, x);
  const qd = 11.0 * sm(-7.2, -8.2, x), poop = 14.0 * sm(-14.2, -15.2, x) + 1.4 * sm(-18, -23, x);
  return Math.max(bow, qd, poop);
};
const keelY = (x: number) => (x > 12 ? KEEL + (KEEL * -1 - 1.2) * sm(12, BOW_X, x) : KEEL);
/** fraction of the half-breadth at height y (round bilge below, tumblehome above) */
const sect = (y: number) => (y < 1 ? Math.max(0.06, Math.pow(Math.max(0, 1 - Math.pow((1 - y) / (1 - KEEL), 2.2)), 0.5)) : 1 - 0.2 * Math.pow((y - 1) / 9, 1.2));
export const hullZ = (x: number, y: number) => halfBeam(x) * sect(y);
/** deck height at station x */
export const deckAt = (x: number) => (x < POOP_X ? POOP_DECK : x < QD_X ? QUARTER_DECK : MAIN_DECK);

// gunports: 12 per row per side, lower and upper gun deck
export const PORT_X = Array.from({ length: 12 }, (_, k) => -10.5 + k * 2.25);
export const PORT_ROWS = [{ y0: 1.85, y1: 2.75 }, { y0: 4.25, y1: 5.15 }];

// ---------------- painted textures ----------------
const GOLD = "#e8bc4c", GOLD_D = "#a9792a", RED = "#c4482c", BLUE = "#2f4f9a", OAK = "#b36d38", INKC = "rgba(34,20,24,0.9)";
const hullTex = () => ctex("vasaHull", TW * PX, TH * PX, (g, r) => {
  const X = (x: number) => (x - TX0) * PX, Y = (y: number) => (TY0 + TH - y) * PX;
  g.fillStyle = OAK; g.fillRect(0, 0, TW * PX, TH * PX);
  // planks with soft value jitter and dark seams
  for (let y = TY0; y < 17; y += 0.34) {
    let x = TX0;
    while (x < BOW_X) {
      const len = 4 + r() * 5, k = 0.92 + r() * 0.16;
      g.fillStyle = `rgba(${Math.round(179 * k)},${Math.round(109 * k)},${Math.round(56 * k)},1)`;
      g.fillRect(X(x), Y(y + 0.34), len * PX, 0.34 * PX);
      g.fillStyle = "rgba(40,20,10,0.55)"; g.fillRect(X(x + len) - 2, Y(y + 0.34), 3, 0.34 * PX);
      x += len;
    }
    g.fillStyle = "rgba(40,20,10,0.5)"; g.fillRect(0, Y(y) - 1.5, TW * PX, 3);
  }
  // below the waterline: darker, a touch of green
  g.fillStyle = "rgba(40,48,30,0.45)"; g.fillRect(0, Y(-0.15), TW * PX, (5 - 0.15) * PX);
  // wales
  for (const wy of [0.9, 3.45, 5.95]) {
    g.fillStyle = "#74401f"; g.fillRect(0, Y(wy + 0.34), TW * PX, 0.34 * PX);
    g.fillStyle = "rgba(255,220,170,0.22)"; g.fillRect(0, Y(wy + 0.34), TW * PX, 4);
    g.fillStyle = "rgba(20,10,8,0.6)"; g.fillRect(0, Y(wy) - 3, TW * PX, 3);
  }
  // upper works: red bulwarks forward, blue carved quarter aft, gold edging
  for (let x = TX0; x < BOW_X; x += 0.25) {
    const top = topY(x) + 0.2;
    g.fillStyle = x < -11 ? BLUE : RED;
    g.fillRect(X(x), Y(top), 0.25 * PX + 1, (top - 6.45) * PX);
    g.fillStyle = GOLD; g.fillRect(X(x), Y(topY(x)) - 4, 0.25 * PX + 1, 10);
  }
  g.fillStyle = GOLD; g.fillRect(0, Y(6.55), TW * PX, 0.12 * PX);
  g.fillStyle = INKC; g.fillRect(0, Y(6.43), TW * PX, 3);
  // gold rosettes between the forward bulwark panels, little statues on the blue quarter
  for (let x = -9; x < 19; x += 2.25) { const cy = Y(7.15); g.fillStyle = GOLD; g.beginPath(); g.arc(X(x), cy, 0.2 * PX, 0, 7); g.fill(); g.strokeStyle = INKC; g.lineWidth = 3; g.stroke(); }
  for (let x = -22.4; x < -11.5; x += 0.9) for (const by of [7.0, 9.6, 12.4]) {
    if (by + 1.5 > topY(x)) continue;
    statue(g, X(x), Y(by), 0.55 * PX, r);
  }
  // gunport holes with red frames
  for (const row of PORT_ROWS) for (const px of PORT_X) {
    const x0 = X(px - 0.45), y0 = Y(row.y1), w = 0.9 * PX, h = (row.y1 - row.y0) * PX;
    g.fillStyle = "#8f2a22"; g.fillRect(x0 - 7, y0 - 7, w + 14, h + 14);
    g.fillStyle = "#170f12"; g.fillRect(x0, y0, w, h);
    g.strokeStyle = INKC; g.lineWidth = 4; g.strokeRect(x0 - 7, y0 - 7, w + 14, h + 14);
  }
  // a few small quarterdeck ports
  for (const px of [-13.5, -11.5]) { g.fillStyle = "#170f12"; g.fillRect(X(px - 0.3), Y(8.1), 0.6 * PX, 0.6 * PX); }
});
/** tiny gilded figure in a niche (head, robe, raised arm) */
const statue = (g: CanvasRenderingContext2D, x: number, yb: number, h: number, r: () => number) => {
  g.fillStyle = "rgba(20,24,60,0.45)"; g.beginPath(); g.ellipse(x, yb - h * 0.55, h * 0.36, h * 0.62, 0, 0, 7); g.fill();
  g.fillStyle = r() < 0.5 ? GOLD : "#efc965"; g.strokeStyle = INKC; g.lineWidth = Math.max(2, h * 0.05);
  g.beginPath(); g.moveTo(x - h * 0.2, yb); g.lineTo(x - h * 0.12, yb - h * 0.62); g.lineTo(x + h * 0.12, yb - h * 0.62); g.lineTo(x + h * 0.2, yb); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.arc(x, yb - h * 0.76, h * 0.13, 0, 7); g.fill(); g.stroke();
  const s = r() < 0.5 ? -1 : 1;
  g.beginPath(); g.moveTo(x + s * h * 0.1, yb - h * 0.55); g.lineTo(x + s * h * 0.3, yb - h * 0.9); g.lineWidth = Math.max(2, h * 0.08); g.strokeStyle = GOLD_D; g.stroke();
};
const lidTex = () => ctex("vasaLid", 256, 256, (g) => {
  g.fillStyle = "#c94a30"; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = GOLD; g.lineWidth = 12; g.strokeRect(14, 14, 228, 228);
  // gilded lion face: mane rays, face, eyes, nose, open mouth
  g.fillStyle = "#d9a33c";
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; g.beginPath(); g.moveTo(128 + 40 * Math.cos(a - 0.2), 132 + 40 * Math.sin(a - 0.2)); g.lineTo(128 + 92 * Math.cos(a), 132 + 92 * Math.sin(a)); g.lineTo(128 + 40 * Math.cos(a + 0.2), 132 + 40 * Math.sin(a + 0.2)); g.fill(); }
  g.fillStyle = GOLD; g.strokeStyle = INKC; g.lineWidth = 6;
  g.beginPath(); g.arc(128, 132, 52, 0, 7); g.fill(); g.stroke();
  g.fillStyle = "#2a1410"; g.beginPath(); g.arc(108, 118, 7, 0, 7); g.arc(148, 118, 7, 0, 7); g.fill();
  g.beginPath(); g.ellipse(128, 160, 18, 12, 0, 0, 7); g.fill();
  g.fillStyle = "#7a2a1c"; g.beginPath(); g.moveTo(116, 136); g.lineTo(140, 136); g.lineTo(128, 146); g.fill();
});
const sternTex = () => ctex("vasaStern", 1024, 1400, (g, r) => {
  g.fillStyle = BLUE; g.fillRect(0, 0, 1024, 1400);
  g.fillStyle = "rgba(255,255,255,0.05)"; for (let y = 0; y < 1400; y += 40) g.fillRect(0, y, 1024, 2);
  // tiers of gilded statues in niches
  for (const [yb, n, h] of [[1300, 11, 120], [980, 13, 100], [420, 9, 110], [250, 7, 100]] as const)
    for (let i = 0; i < n; i++) statue(g, 60 + (i * 904) / (n - 1), yb, h, r);
  // two rows of stern windows with gold frames
  for (const wy of [1080, 1180]) for (let i = 0; i < 6; i++) {
    const x = 150 + i * 145; g.fillStyle = GOLD; g.fillRect(x - 6, wy - 6, 92, 72); g.fillStyle = "#1b2440"; g.fillRect(x, wy, 80, 60);
    g.strokeStyle = GOLD; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 40, wy); g.lineTo(x + 40, wy + 60); g.moveTo(x, wy + 30); g.lineTo(x + 80, wy + 30); g.stroke();
  }
  // the Vasa sheaf crest with two lions and a crown, centre
  g.strokeStyle = INKC; g.lineWidth = 6;
  g.fillStyle = GOLD; g.beginPath(); g.ellipse(512, 700, 170, 210, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = "#3b5fb0"; g.beginPath(); g.ellipse(512, 700, 135, 172, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = GOLD; // wheat sheaf
  for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(512, 790); g.lineTo(512 + i * 26, 600); g.lineWidth = 16; g.strokeStyle = GOLD; g.stroke(); g.beginPath(); g.ellipse(512 + i * 26, 596, 14, 32, i * 0.1, 0, 7); g.fill(); }
  g.fillStyle = GOLD_D; g.fillRect(470, 740, 84, 22);
  g.fillStyle = GOLD; g.strokeStyle = INKC; g.lineWidth = 6; // crown
  g.beginPath(); g.moveTo(420, 500); g.lineTo(440, 440); g.lineTo(476, 480); g.lineTo(512, 420); g.lineTo(548, 480); g.lineTo(584, 440); g.lineTo(604, 500); g.closePath(); g.fill(); g.stroke();
  for (const s of [-1, 1]) { // rampant lions as gold silhouettes
    const cx = 512 + s * 290;
    g.beginPath(); g.ellipse(cx, 720, 70, 120, s * 0.3, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.arc(cx - s * 20, 580, 56, 0, 7); g.fill(); g.stroke();
    g.fillStyle = "#2a1410"; g.beginPath(); g.arc(cx - s * 34, 570, 8, 0, 7); g.fill(); g.fillStyle = GOLD;
  }
  g.strokeStyle = GOLD; g.lineWidth = 14; g.strokeRect(10, 10, 1004, 1380);
});
const galleryTex = () => ctex("vasaGallery", 512, 512, (g, r) => {
  g.fillStyle = BLUE; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3; i++) { const x = 40 + i * 160; g.fillStyle = GOLD; g.fillRect(x - 8, 150, 116, 150); g.fillStyle = "#1b2440"; g.fillRect(x, 158, 100, 134); }
  for (let i = 0; i < 6; i++) statue(g, 40 + i * 86, 470, 110, r);
  for (let i = 0; i < 6; i++) statue(g, 40 + i * 86, 120, 90, r);
});
const sailTex = () => ctex("vasaSail", 512, 512, (g) => {
  g.fillStyle = "#f1e7cf"; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "rgba(120,100,70,0.35)"; g.lineWidth = 3;
  for (let x = 32; x < 512; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke(); }
  const gr = g.createLinearGradient(0, 300, 0, 512); gr.addColorStop(0, "rgba(160,130,90,0)"); gr.addColorStop(1, "rgba(160,130,90,0.25)");
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  g.fillStyle = "rgba(120,100,70,0.5)"; g.fillRect(0, 0, 512, 10); g.fillRect(0, 502, 512, 10);
});
export const swedenFlagTex = () => ctex("flagSweden", 320, 200, (g) => {
  g.fillStyle = "#1f5fae"; g.fillRect(0, 0, 320, 200);
  g.fillStyle = "#f3c623"; g.fillRect(0, 80, 320, 40); g.fillRect(100, 0, 40, 200);
});
const lionTex = () => ctex("vasaLion2", 700, 420, (g) => {
  // leaping gilded lion facing +x (canvas right = bow): hind legs stretched back, fore paws reaching, crowned head
  g.lineJoin = "round"; g.lineCap = "round"; g.strokeStyle = INKC;
  const limb = (pts: [number, number][], w: number) => { for (const [c, lw] of [[INKC, w + 16], [GOLD, w]] as const) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); } };
  limb([[150, 240], [60, 170], [40, 95], [80, 70]], 16); // tail
  g.fillStyle = "#d39a35"; g.beginPath(); g.arc(78, 66, 26, 0, 7); g.fill(); g.lineWidth = 7; g.strokeStyle = INKC; g.stroke();
  limb([[210, 300], [130, 350], [40, 380]], 34); limb([[250, 300], [200, 360], [120, 400]], 30); // hind legs
  limb([[430, 250], [540, 300], [640, 290]], 30); limb([[400, 270], [500, 340], [600, 345]], 28); // fore legs
  g.fillStyle = GOLD; g.lineWidth = 9; g.strokeStyle = INKC;
  g.beginPath(); g.ellipse(320, 255, 175, 62, -0.18, 0, 7); g.fill(); g.stroke(); // body
  g.fillStyle = "#cf9230"; g.beginPath(); // mane
  for (let i = 0; i <= 22; i++) { const a = (i / 22) * Math.PI * 2, r = i % 2 ? 72 : 98; g.lineTo(500 + r * Math.cos(a), 170 + r * Math.sin(a)); }
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = GOLD; g.beginPath(); g.ellipse(522, 172, 52, 48, 0, 0, 7); g.fill(); g.stroke(); // face
  g.fillStyle = "#2a1410"; g.beginPath(); g.arc(520, 152, 7, 0, 7); g.arc(552, 152, 7, 0, 7); g.fill(); // eyes
  g.beginPath(); g.ellipse(560, 175, 12, 9, 0, 0, 7); g.fill(); // nose
  g.fillStyle = "#8a2a1c"; g.beginPath(); g.moveTo(528, 192); g.quadraticCurveTo(552, 222, 574, 192); g.closePath(); g.fill(); g.lineWidth = 5; g.stroke(); // roaring mouth
  g.fillStyle = "#f2c445"; g.lineWidth = 7; g.beginPath(); g.moveTo(482, 112); g.lineTo(488, 70); g.lineTo(506, 92); g.lineTo(522, 62); g.lineTo(538, 92); g.lineTo(556, 70); g.lineTo(560, 112); g.closePath(); g.fill(); g.stroke(); // crown
});
const crestTopTex = () => ctex("vasaCrest", 512, 256, (g) => {
  g.strokeStyle = INKC; g.lineWidth = 8; g.fillStyle = GOLD;
  g.beginPath(); g.moveTo(20, 250); g.quadraticCurveTo(60, 60, 256, 40); g.quadraticCurveTo(452, 60, 492, 250); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = BLUE; g.beginPath(); g.moveTo(80, 245); g.quadraticCurveTo(110, 110, 256, 95); g.quadraticCurveTo(402, 110, 432, 245); g.closePath(); g.fill();
  g.fillStyle = GOLD; g.beginPath(); g.moveTo(196, 200); g.lineTo(206, 140); g.lineTo(230, 170); g.lineTo(256, 120); g.lineTo(282, 170); g.lineTo(306, 140); g.lineTo(316, 200); g.closePath(); g.fill(); g.stroke();
});

// ---------------- geometry ----------------
const NX = 91, NY = 30;
const xs = Array.from({ length: NX }, (_, i) => STERN_X + (i / (NX - 1)) * (BOW_X - STERN_X));
/** one side of the hull (side = +1 starboard, -1 port), outward winding */
const hullSide = (side: number) => {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i < NX; i++) {
    const x = xs[i], y0 = keelY(x), y1 = topY(x);
    for (let j = 0; j < NY; j++) {
      const y = y0 + ((y1 - y0) * j) / (NY - 1);
      pos.push(x, y, side * hullZ(x, y));
      uv.push((x - TX0) / TW, (y - TY0) / TH);
    }
  }
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NY - 1; j++) {
    const a = i * NY + j, b = (i + 1) * NY + j, c = (i + 1) * NY + j + 1, d = i * NY + j + 1;
    if (side > 0) idx.push(a, b, c, a, c, d); else idx.push(a, d, c, a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
};
/** flat transom: rows across the stern station from y0 to the top */
const transom = (y0: number) => {
  const x = STERN_X, y1 = topY(x), n = 16, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const wmax = hullZ(x, 1);
  for (let j = 0; j <= n; j++) {
    const y = y0 + ((y1 - y0) * j) / n, w = hullZ(x, y);
    pos.push(x - 0.02, y, w, x - 0.02, y, -w);
    uv.push(0.5 + (0.5 * w) / wmax, (y - y0) / (y1 - y0), 0.5 - (0.5 * w) / wmax, (y - y0) / (y1 - y0));
  }
  for (let j = 0; j < n; j++) { const a = j * 2, b = a + 1, c = a + 3, d = a + 2; idx.push(a, d, c, a, c, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
};
/** deck plate at height y between x0 and x1, inset from the hull side */
const deckPlate = (y: number, x0: number, x1: number) => {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = Math.max(2, Math.round((x1 - x0) / 0.5));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, w = Math.max(0.05, hullZ(x, y) - 0.22);
    pos.push(x, y, -w, x, y, w);
    uv.push(x / 3, -w / 3, x / 3, w / 3);
  }
  for (let i = 0; i < n; i++) { const a = i * 2, b = a + 1, c = a + 3, d = a + 2; idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
};
const cyl = (r0: number, r1: number, a: THREE.Vector3, b: THREE.Vector3, seg = 10) => {
  const g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), seg, 1);
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1));
  return g.applyMatrix4(m);
};

// ---------------- masts and sails ----------------
type MastDef = { x: number; base: number; top1: number; top2: number; r: number; yards: { y: number; len: number }[] };
export const MASTS: MastDef[] = [
  { x: 13, base: MAIN_DECK, top1: 22.5, top2: 34.5, r: 0.48, yards: [{ y: 18.5, len: 19 }, { y: 31, len: 13 }] },
  { x: 0.5, base: MAIN_DECK, top1: 25.5, top2: 39.5, r: 0.56, yards: [{ y: 21, len: 23 }, { y: 35.5, len: 15 }] },
  { x: -14.5, base: QUARTER_DECK, top1: 21.5, top2: 28, r: 0.4, yards: [{ y: 19.5, len: 11 }] },
];
/** set sails: [mast, yard] of the 4 sails Vasa carried when she sank */
const SET: [number, number][] = [[0, 0], [0, 1], [1, 1], [2, 0]];
type Sail = { mesh: THREE.Mesh; base: Float32Array; w: number; h: number };

export type ShipState = {
  x: number; z: number; yaw: number; heel: number; pitch?: number; sink: number;
  ports: number; guns: number; sails: number; billow: number; t: number; tops?: boolean; furled?: boolean;
};

export class Ship {
  group = new THREE.Group();
  private lids: THREE.InstancedMesh; private guns: THREE.InstancedMesh;
  private sails: Sail[] = []; private furls: THREE.Mesh[] = [];
  private topGroup = new THREE.Group();
  private flags: THREE.Mesh[] = []; private pennants: THREE.Mesh[] = [];
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();

  constructor() {
    const G = this.group;
    G.rotation.order = "YXZ";
    const hullM = twoTone(new THREE.MeshLambertMaterial({ map: hullTex(), side: THREE.DoubleSide }));
    if (hullM.map) hullM.map.anisotropy = 16;
    for (const s of [-1, 1]) { const m = new THREE.Mesh(hullSide(s), hullM); m.castShadow = true; m.receiveShadow = true; G.add(m); }
    const sternM = lam("vasaStern", () => ({ map: sternTex() }));
    const st = new THREE.Mesh(transom(1.2), sternM); st.castShadow = true; st.receiveShadow = true; G.add(st);
    const b = new Batch();
    const oak = lam("vasaOak", () => ({ color: "#9a5a30" })), gold = lam("vasaGold", () => ({ color: GOLD })), dark = lam("vasaDark", () => ({ color: "#3b2a24" }));
    const red = lam("vasaRed", () => ({ color: RED })), deckM = lam("vasaDeck", () => ({ map: deckTex() }));
    // sternpost below the transom
    b.add(boxGeo(V(STERN_X - 0.1, KEEL, -0.35), V(STERN_X + 0.6, 1.3, 0.35)), oak);
    // decks + bulkheads (painted red with gold trim) at the steps
    b.add(deckPlate(MAIN_DECK, QD_X - 0.2, BOW_X - 2.2), deckM);
    b.add(deckPlate(QUARTER_DECK, POOP_X - 0.2, QD_X), deckM);
    b.add(deckPlate(POOP_DECK, STERN_X + 0.1, POOP_X), deckM);
    const bulk = lam("vasaBulk", () => ({ map: bulkTex() }));
    for (const [x, y0, y1] of [[QD_X, MAIN_DECK, QUARTER_DECK], [POOP_X, QUARTER_DECK, POOP_DECK]] as const) {
      const w = hullZ(x, y1) - 0.2;
      b.add(boxGeo(V(x - 0.15, y0, -w), V(x + 0.05, y1 + 0.05, w)), bulk);
    }
    // forecastle bulkhead + beakhead deck
    b.add(boxGeo(V(BOW_X - 2.4, MAIN_DECK, -hullZ(BOW_X - 2.4, 7.5) + 0.25), V(BOW_X - 2.2, 7.9, hullZ(BOW_X - 2.4, 7.5) - 0.25)), red);
    const beak = new THREE.Shape([new THREE.Vector2(0, -1.3), new THREE.Vector2(7, 0), new THREE.Vector2(0, 1.3)]);
    const bg = new THREE.ExtrudeGeometry(beak, { depth: 0.3, bevelEnabled: false }); bg.rotateX(Math.PI / 2);
    b.add(bg, oak, new THREE.Matrix4().makeTranslation(BOW_X - 0.6, 7.3, 0));
    // gold rail caps along the hull top (short boxes between stations), both sides
    for (let i = 0; i < NX - 1; i += 1) for (const s of [-1, 1]) {
      const xa = xs[i], xb = xs[i + 1], ya = topY(xa), yb = topY(xb);
      if (Math.abs(ya - yb) > 0.5) continue;
      b.add(cyl(0.11, 0.11, V(xa, ya + 0.05, s * hullZ(xa, ya)), V(xb, yb + 0.05, s * hullZ(xb, yb)), 6), gold);
    }
    // quarter galleries (box bulges with windows) and their roofs
    const gal = lam("vasaGal", () => ({ map: galleryTex() }));
    for (const s of [-1, 1]) {
      const zi = hullZ(-18, 11.5), zo = zi + 0.9;
      b.add(boxGeo(s > 0 ? V(-21.5, 9.6, zi - 0.3) : V(-21.5, 9.6, -zo), s > 0 ? V(-15.5, 13.6, zo) : V(-15.5, 13.6, -zi + 0.3), 0, true), gal);
      b.add(new THREE.ConeGeometry(1.1, 1.4, 4).rotateY(Math.PI / 4).scale(2.8, 1, 0.9), gold, new THREE.Matrix4().makeTranslation(-18.5, 14.3, s * (zo - 0.4)));
    }
    // deck furniture: hatches, capstan, mast partners
    for (const [x0, x1] of [[2.5, 5], [6.5, 9], [-5, -2.5]]) b.add(boxGeo(V(x0, MAIN_DECK, -1.2), V(x1, MAIN_DECK + 0.35, 1.2)), dark);
    b.add(cyl(0.45, 0.45, V(-6, MAIN_DECK, 0), V(-6, MAIN_DECK + 1.0, 0), 12), oak);
    // stern lanterns + crest on the taffrail
    for (const z of [-2.2, 0, 2.2]) {
      b.add(cyl(0.32, 0.42, V(STERN_X + 0.2, topY(STERN_X) + 0.2, z), V(STERN_X + 0.2, topY(STERN_X) + 1.3, z), 8), gold);
      b.add(new THREE.ConeGeometry(0.45, 0.6, 8), gold, new THREE.Matrix4().makeTranslation(STERN_X + 0.2, topY(STERN_X) + 1.6, z));
    }
    const crest = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), lam("vasaCrestM", () => ({ map: crestTopTex(), alphaTest: 0.5, side: THREE.DoubleSide })));
    crest.position.set(STERN_X + 0.05, topY(STERN_X) + 1.4, 0); crest.rotation.y = -Math.PI / 2; G.add(crest);
    // lion figurehead under the bowsprit
    const lion = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 3.9), lam("vasaLionM", () => ({ map: lionTex(), alphaTest: 0.5, side: THREE.DoubleSide })));
    lion.position.set(BOW_X + 3.6, 8.2, 0); lion.castShadow = true; G.add(lion);
    // masts, tops, yards (lower masts always; topmasts in topGroup so the 1961 hull can lose them)
    const mastM = lam("vasaMast", () => ({ color: "#b07a44" })), rope = lam("vasaRope", () => ({ color: "#3a2a22" }));
    const tb = new Batch();
    for (const [mi, M] of MASTS.entries()) {
      b.add(cyl(M.r, M.r * 0.8, V(M.x, M.base - 1, 0), V(M.x, M.top1 + 0.6, 0), 12), mastM);
      b.add(cyl(2.1, 2.1, V(M.x, M.top1 - 0.25, 0), V(M.x, M.top1 + 0.35, 0), 16), dark);
      b.add(cyl(2.15, 2.15, V(M.x, M.top1 + 0.35, 0), V(M.x, M.top1 + 0.85, 0), 16), red);
      tb.add(cyl(M.r * 0.6, M.r * 0.35, V(M.x, M.top1 - 2, 0), V(M.x, M.top2, 0), 10), mastM);
      tb.add(cyl(0.9, 0.9, V(M.x, M.top2 - 4.2, 0), V(M.x, M.top2 - 3.8, 0), 12), dark);
      tb.add(cyl(0.1, 0.06, V(M.x, M.top2, 0), V(M.x, M.top2 + 4, 0), 6), mastM);
      for (const [yi, Y] of M.yards.entries()) {
        const bb = yi === 0 ? b : tb;
        bb.add(cyl(0.22, 0.22, V(M.x + 0.6, Y.y, -Y.len / 2), V(M.x + 0.6, Y.y, Y.len / 2), 8), mastM);
        // furled sail: a fat cream roll on the yard (hidden when the sails are set)
        const furl = new THREE.Mesh(cyl(0.42, 0.42, V(M.x + 0.75, Y.y - 0.35, -Y.len * 0.46), V(M.x + 0.75, Y.y - 0.35, Y.len * 0.46), 10), lam("vasaFurl", () => ({ color: "#e9dcbc" })));
        furl.castShadow = true; (yi === 0 ? G : this.topGroup).add(furl); this.furls.push(furl);
      }
      // shrouds: from the rail to the top, five a side; topmast shrouds from the top rim
      for (const s of [-1, 1]) for (let k = 0; k < 5; k++) {
        const x = M.x - 2.2 + k * 1.0, y = topY(x) + 0.1;
        b.add(cyl(0.05, 0.05, V(x, y, s * hullZ(x, y)), V(M.x, M.top1, s * 0.5), 4), rope);
        if (k < 3) tb.add(cyl(0.04, 0.04, V(M.x - 1 + k, M.top1 + 0.6, s * 2.0), V(M.x, M.top2 - 3.5, s * 0.3), 4), rope);
      }
      if (mi < 2) for (const Y of M.yards) for (const s of [-1, 1]) (Y === M.yards[0] ? b : tb).add(cyl(0.035, 0.035, V(M.x + 0.6, Y.y, s * Y.len / 2), V(M.x, Y.y + 4, 0), 4), rope);
    }
    // stays + bowsprit
    b.add(cyl(0.38, 0.26, V(BOW_X - 2, 7.6, 0), V(BOW_X + 12, 14.5, 0), 10), mastM);
    b.add(cyl(0.06, 0.06, V(MASTS[1].x, MASTS[1].top1, 0), V(MASTS[0].x + 1, MAIN_DECK + 1, 0), 4), rope);
    b.add(cyl(0.06, 0.06, V(MASTS[0].x, MASTS[0].top1, 0), V(BOW_X + 6, 10.5, 0), 4), rope);
    tb.add(cyl(0.05, 0.05, V(MASTS[1].x, MASTS[1].top2 - 4, 0), V(MASTS[0].x, MASTS[0].top1 + 0.5, 0), 4), rope);
    tb.add(cyl(0.05, 0.05, V(MASTS[0].x, MASTS[0].top2 - 4, 0), V(BOW_X + 11, 14.2, 0), 4), rope);
    tb.add(cyl(0.05, 0.05, V(MASTS[2].x, MASTS[2].top1, 0), V(MASTS[1].x, MASTS[1].top1 - 3, 0), 4), rope);
    b.build(G); tb.build(this.topGroup); G.add(this.topGroup);
    // gunport lids (hinged on the top edge) + guns
    const lidM = lam("vasaLidM", () => ({ map: lidTex(), side: THREE.DoubleSide }));
    const lidG = new THREE.BoxGeometry(0.06, 1.0, 1.0).translate(0, -0.5, 0); // pivot at the top edge; local x = outward
    // map the lion face on the outside: BoxGeometry uv covers every face with the full texture
    this.lids = new THREE.InstancedMesh(lidG, lidM, PORT_X.length * 4); this.lids.castShadow = true; this.lids.receiveShadow = true;
    const gunG = new THREE.CylinderGeometry(0.16, 0.2, 2.4, 10).rotateZ(Math.PI / 2).translate(0.2, 0, 0);
    this.guns = new THREE.InstancedMesh(gunG, twoTone(new THREE.MeshPhongMaterial({ color: "#8a6a3a", specular: "#c9a46a", shininess: 40 }), 0.15), PORT_X.length * 4);
    this.guns.castShadow = true;
    for (const m of [this.lids, this.guns]) { m.frustumCulled = false; G.add(m); }
    // sails (4 set): curved planes between yards, hidden while furled
    const sailM = lam("vasaSailM", () => ({ map: sailTex(), side: THREE.DoubleSide }));
    for (const [mi, yi] of SET) {
      const M = MASTS[mi], Y = M.yards[yi];
      const below = mi === 2 ? M.base + 3 : yi === 0 ? M.base + 2.5 : M.yards[0].y + 0.6;
      const h = Y.y - below, w = Y.len * 0.92;
      const geo = new THREE.PlaneGeometry(w, h, 14, 10).rotateY(Math.PI / 2).translate(M.x + 0.9, Y.y - h / 2, 0);
      const mesh = new THREE.Mesh(geo, sailM); mesh.castShadow = true; mesh.receiveShadow = true;
      (yi === 0 ? G : this.topGroup).add(mesh);
      this.sails.push({ mesh, base: Float32Array.from(geo.attributes.position.array as Float32Array), w, h });
    }
    // ensign on the stern staff + pennants on the mast heads
    const flagM = lam("vasaFlagM", () => ({ map: swedenFlagTex(), side: THREE.DoubleSide }));
    const ens = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 14, 1), flagM);
    const staff = new THREE.Mesh(cyl(0.1, 0.08, V(STERN_X - 1.5, topY(STERN_X), 0), V(STERN_X - 3.2, topY(STERN_X) + 7, 0), 6), mastM);
    G.add(staff);
    ens.position.set(STERN_X - 3.1, topY(STERN_X) + 6.6, 0); ens.userData = { w: 6.2, h: 3.8 }; this.flags.push(ens); G.add(ens);
    const penM = lam("vasaPenM", () => ({ map: pennantTex(), side: THREE.DoubleSide }));
    for (const M of MASTS) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 16, 1), penM);
      p.position.set(M.x, M.top2 + 3.6, 0); p.userData = { w: M === MASTS[1] ? 14 : 10, h: 0.9 }; this.pennants.push(p); this.topGroup.add(p);
    }
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  }

  /** strip the rig of sails (1961 hull, museum): no furled rolls, no set sails */
  bare(b: boolean) { if (b) { for (const f of this.furls) f.visible = false; for (const sl of this.sails) sl.mesh.visible = false; } }

  /** world matrix of a point on the ship (for deck crew and effects): call after pose() */
  toWorld(x: number, y: number, z: number, out = new THREE.Vector3()) { return out.set(x, y, z).applyMatrix4(this.group.matrixWorld); }

  pose(s: ShipState) {
    const G = this.group;
    G.position.set(s.x, -s.sink, s.z);
    G.rotation.set(-s.heel, s.yaw, s.pitch ?? 0);
    G.updateMatrixWorld(true);
    this.topGroup.visible = s.tops !== false;
    // lids + guns: port side (-z) is k 0..23, starboard 24..47
    let n = 0;
    for (const side of [-1, 1]) for (const row of PORT_ROWS) for (const px of PORT_X) {
      const z = side * (hullZ(px, row.y1) + 0.04), open = Math.min(1, Math.max(0, s.ports * 1.6 - ((px + 10.5) / 25) * 0.6));
      const ang = open * 1.35;
      // lid: local +x = outward normal; rotate about the ship's x axis at the top edge
      this.e.set(side * -ang, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0, "XYZ");
      this.q.setFromEuler(this.e);
      this.m4.compose(V(px, row.y1 + 0.05, z), this.q, V(1, 0.98, 0.98));
      this.lids.setMatrixAt(n, this.m4);
      const out = Math.max(0, Math.min(1, s.guns * 1.6 - ((px + 10.5) / 25) * 0.6));
      const gz = side * (hullZ(px, (row.y0 + row.y1) / 2) - 1.0 + 1.15 * out);
      this.q.setFromEuler(this.e.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0));
      this.m4.compose(V(px, (row.y0 + row.y1) / 2 - 0.05, gz), this.q, V(out > 0.01 ? 1 : 0.001, 1, 1));
      this.guns.setMatrixAt(n, this.m4);
      n++;
    }
    this.lids.instanceMatrix.needsUpdate = true; this.guns.instanceMatrix.needsUpdate = true;
    // sails: billow forward (+x), deepest low and in the middle; hidden while furled
    const set = s.sails > 0.5;
    for (const f of this.furls) f.visible = !set;
    for (const sl of this.sails) {
      sl.mesh.visible = set;
      if (!set) continue;
      const p = sl.mesh.geometry.attributes.position as THREE.BufferAttribute, a = p.array as Float32Array;
      for (let i = 0; i < p.count; i++) {
        const z = sl.base[i * 3 + 2], y = sl.base[i * 3 + 1];
        const u = z / sl.w + 0.5, v = 1 - ((y - (sl.base[1] - sl.h)) / sl.h); // v: 0 top .. 1 bottom (first vertex is a top corner)
        const depth = s.billow * sl.h * 0.16 * Math.sin(Math.PI * u) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1)));
        a[i * 3] = sl.base[i * 3] + depth + 0.04 * Math.sin(s.t * 3 + u * 5 + v * 3);
      }
      p.needsUpdate = true; sl.mesh.geometry.computeVertexNormals();
    }
    for (const f of [...this.flags, ...this.pennants]) {
      const { w, h } = f.userData as { w: number; h: number };
      const p = f.geometry.attributes.position as THREE.BufferAttribute, nx = (p.count / 2) - 1;
      for (let i = 0; i < p.count; i++) {
        const k = i % (nx + 1), u = k / nx, top = i <= nx;
        const taper = this.pennants.includes(f) ? 1 - 0.85 * u : 1;
        p.setXYZ(i, -u * w, (top ? 0.5 : -0.5) * h * taper - u * 0.15 * h, 0.12 * w * u * Math.sin(s.t * 5 - u * 6 + f.position.x));
      }
      p.needsUpdate = true; f.geometry.computeVertexNormals();
    }
  }
}

const deckTex = () => ctex("vasaDeckT", 512, 512, (g, r) => {
  g.fillStyle = "#c9955c"; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) {
    let x = -r() * 200;
    while (x < 512) { const l = 120 + r() * 200, k = 0.9 + r() * 0.2; g.fillStyle = `rgb(${Math.round(201 * k)},${Math.round(149 * k)},${Math.round(92 * k)})`; g.fillRect(x, y, l, 32); g.fillStyle = "rgba(60,35,20,0.8)"; g.fillRect(x + l - 2, y, 3, 32); x += l; }
    g.fillStyle = "rgba(60,35,20,0.85)"; g.fillRect(0, y, 512, 3);
  }
});
const bulkTex = () => ctex("vasaBulkT", 512, 256, (g) => {
  g.fillStyle = RED; g.fillRect(0, 0, 512, 256);
  g.fillStyle = GOLD; g.fillRect(0, 0, 512, 12); g.fillRect(0, 244, 512, 12);
  for (const x of [120, 392]) { g.fillStyle = "#4a2c20"; g.fillRect(x - 36, 70, 72, 186); g.strokeStyle = GOLD; g.lineWidth = 8; g.strokeRect(x - 36, 70, 72, 186); }
  for (let x = 40; x < 512; x += 90) { g.fillStyle = GOLD; g.beginPath(); g.arc(x, 40, 12, 0, 7); g.fill(); }
});
const pennantTex = () => ctex("vasaPennant", 512, 64, (g) => {
  g.fillStyle = "#1f5fae"; g.fillRect(0, 0, 512, 64);
  g.fillStyle = "#f3c623"; g.fillRect(0, 24, 512, 16);
});
export { mergeGeometries };
