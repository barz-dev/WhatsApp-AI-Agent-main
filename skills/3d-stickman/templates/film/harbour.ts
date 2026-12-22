// Stockholm harbour 1628 for the Vasa short: quay along z = -30 (top at D0), town rows behind it, the Tre Kronor palace
// around the inquiry courtyard (x -172..-128), the great church, quay furniture and a wooden crane, the far shore
// (z > 200) with bluffs, houses and trees, and the modern museum hall + cradle at x 378..466. Houses that would stand in
// front of any camera of the film are left out (sight lines from world.ts).
import * as THREE from "three";
import { Batch, V, lam, quad, boxGeo, house, prop, Kit, Ray, setSight, roofMat } from "./build";
import { rng, ctex, rep, facadeHD, stoneHD, beam } from "./paint";
import { D0 } from "./story";

const inGap = (x: number, z: number) => (x > -176 && x < -124 && z > -100) || (x > 360 && x < 482) || (x > -98 && x < -70 && z < -64);
const cylBetween = (a: THREE.Vector3, c: THREE.Vector3, rad: number) => {
  const g = new THREE.CylinderGeometry(rad, rad, a.distanceTo(c), 8);
  return g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(c).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), c.clone().sub(a).normalize()), V(1, 1, 1)));
};
const museumTex = () => ctex("museumT", 512, 512, (g, r) => {
  g.fillStyle = "#3f6458"; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 32) {
    g.fillStyle = r() < 0.5 ? "rgba(20,40,34,0.18)" : "rgba(120,170,150,0.18)"; g.fillRect(x, 0, 30, 512);
    g.fillStyle = "rgba(15,30,25,0.6)"; g.fillRect(x + 30, 0, 2, 512);
  }
});

export const buildHarbour = (root: THREE.Object3D, kit: Kit, rays: Ray[] = []) => {
  const b = new Batch(), r = rng(29);
  setSight(rays);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length) % a.length];
  // town rows (fronts face the water, +z)
  for (const [zc, start, dens] of [[-46, -250, 1], [-60, -246, 0.85], [-75, -252, 0.8], [-91, -248, 0.75]] as const) {
    let x = start + r() * 3;
    while (x < 380) {
      const w = pick([7, 8, 9, 10]), h = pick([8.4, 9.8, 11.2, 12.6]), cx = x + w / 2;
      if (!inGap(cx, zc) && r() < dens) house(b, cx, zc, 0, w, 8, h, Math.floor(r() * 8));
      x += w + (r() < 0.2 ? 2.5 : 0.2);
    }
  }
  // the far shore: houses on the bluffs facing the harbour
  for (const zc of [214, 230]) {
    let x = -220 + r() * 5;
    while (x < 360) { const w = pick([7, 9]), h = pick([7, 8.4, 9.8]); if (r() < 0.8) house(b, x + w / 2, zc, Math.PI, w, 8, h, Math.floor(r() * 8)); x += w + 0.5 + r() * 4; }
  }
  // Tre Kronor palace: main block, two wings around the courtyard, the tower with three crowns
  const palW = lam("palace", () => ({ map: facadeHD("palace", 44, 16, { wall: "#e4cfa2", shutter: "#3f4f7a" }) }));
  const palS = lam("palaceS", () => ({ map: facadeHD("palaceS", 18, 14, { wall: "#e4cfa2", shutter: "#3f4f7a" }) }));
  const slate = roofMat("#8f97a8");
  b.add(quad(V(-172, D0, -70), V(-128, D0, -70), V(-128, D0 + 16, -70), V(-172, D0 + 16, -70)), palW);
  b.add(boxGeo(V(-172, D0, -92), V(-128, D0 + 15.9, -70.05)), lam("palaceWall", () => ({ color: "#e4cfa2" })));
  b.add(quad(V(-172.4, D0 + 15.6, -69.6), V(-127.6, D0 + 15.6, -69.6), V(-127.6, D0 + 22, -81), V(-172.4, D0 + 22, -81), 11, 3), slate);
  for (const x0 of [-172, -136]) {
    b.add(boxGeo(V(x0, D0, -70), V(x0 + 8, D0 + 14, -52), 0, false), palS);
    b.add(quad(V(x0 - 0.4, D0 + 13.8, -51.6), V(x0 - 0.4, D0 + 13.8, -70), V(x0 + 4, D0 + 18, -70), V(x0 + 4, D0 + 18, -51.6), 5, 2), slate);
    b.add(quad(V(x0 + 8.4, D0 + 13.8, -70), V(x0 + 8.4, D0 + 13.8, -51.6), V(x0 + 4, D0 + 18, -51.6), V(x0 + 4, D0 + 18, -70), 5, 2), slate);
  }
  const tw = lam("ptower", () => ({ map: stoneHD("ptowerHD", ["#e8d6ae", "#dfcca2", "#efdfbb", "#d6c294"], "#b09a70") }));
  b.add(boxGeo(V(-155, D0, -86), V(-145, D0 + 46, -76), 4), tw);
  const copper = lam("copper", () => ({ color: "#5f9a82" }));
  const spire = new THREE.ConeGeometry(6.4, 18, 4, 1); spire.rotateY(Math.PI / 4);
  b.add(spire, copper, new THREE.Matrix4().makeTranslation(-150, D0 + 46 + 9, -81));
  const gold = lam("crownGold", () => ({ color: "#f2c445" }));
  for (const [y, s] of [[D0 + 66, 1.6], [D0 + 62.5, 1.9], [D0 + 59, 2.2]] as const) {
    b.add(new THREE.CylinderGeometry(s, s * 0.8, s * 0.7, 10, 1), gold, new THREE.Matrix4().makeTranslation(-150, y, -81));
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; b.add(new THREE.ConeGeometry(s * 0.22, s * 0.6, 6), gold, new THREE.Matrix4().makeTranslation(-150 + Math.cos(a) * s * 0.9, y + s * 0.6, -81 + Math.sin(a) * s * 0.9)); }
  }
  // the great church
  const st = lam("towerstone", () => ({ map: stoneHD("tstoneHD") }));
  b.add(boxGeo(V(-95, D0, -96), V(-81, D0 + 14, -72), 4), st);
  b.add(quad(V(-95.4, D0 + 13.8, -71.6), V(-95.4, D0 + 13.8, -96.4), V(-88, D0 + 20, -96.4), V(-88, D0 + 20, -71.6), 6, 2), roofMat("#b8644f"));
  b.add(quad(V(-80.6, D0 + 13.8, -96.4), V(-80.6, D0 + 13.8, -71.6), V(-88, D0 + 20, -71.6), V(-88, D0 + 20, -96.4), 6, 2), roofMat("#b8644f"));
  b.add(boxGeo(V(-92, D0, -72), V(-84, D0 + 36, -64), 4), st);
  const sp2 = new THREE.ConeGeometry(5.6, 16, 4, 1); sp2.rotateY(Math.PI / 4);
  b.add(sp2, copper, new THREE.Matrix4().makeTranslation(-88, D0 + 36 + 8, -68));
  // quay furniture: bollards, barrels, crates, a wooden harbour crane
  const iron = lam("bollard", () => ({ color: "#3d414c" })), wood = lam("crateWood", () => ({ map: beam() })), barrel = lam("barrel", () => ({ color: "#9a6a40" }));
  for (let x = -230; x < 360; x += 9) if (Math.abs(x - 2) > 26) b.add(new THREE.CylinderGeometry(0.22, 0.28, 0.7, 10).translate(0, 0.35, 0), iron, new THREE.Matrix4().makeTranslation(x, D0, -30.8));
  for (const [x, z] of [[-36, -33], [-46, -32.5], [70, -40], [96, -32.8], [-80, -33], [150, -33.4], [-110, -33]] as const) {
    const n = 2 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) b.add(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 12).translate(0, 0.5, 0), barrel, new THREE.Matrix4().makeTranslation(x + k * 0.9, D0, z + (k % 2) * 0.8));
    b.add(boxGeo(V(x - 1.4, D0, z - 2.4), V(x - 0.2, D0 + 1.1, z - 1.3)), wood);
  }
  for (const x of [-30.5, -27.5]) for (const z of [-33.5, -36.5]) b.add(boxGeo(V(x - 0.25, D0, z - 0.25), V(x + 0.25, D0 + 9, z + 0.25)), wood);
  b.add(boxGeo(V(-31.5, D0 + 9, -37.5), V(-26.5, D0 + 10.6, -32.5)), wood);
  b.add(cylBetween(V(-29, D0 + 10.4, -35), V(-29, D0 + 13.5, -26), 0.25), wood);
  // the museum: a dark copper hall around the plaza, three roof masts showing how tall she was
  const cu = lam("museumWall", () => ({ map: museumTex() })), cuR = lam("museumMast", () => ({ color: "#6aa58a" }));
  b.add(boxGeo(V(378, D0, -108), V(466, D0 + 30, -98), 6), cu);
  for (const x0 of [378, 456]) b.add(boxGeo(V(x0, D0, -98), V(x0 + 10, D0 + 22, -50), 6), cu);
  for (const [x, h] of [[402, 30], [420, 38], [438, 24]] as const) {
    b.add(cylBetween(V(x, D0 + 30, -103), V(x, D0 + 30 + h, -103), 0.7), cuR);
    b.add(cylBetween(V(x - h * 0.28, D0 + 30 + h * 0.62, -103), V(x + h * 0.28, D0 + 30 + h * 0.62, -103), 0.35), cuR);
  }
  const plaza = lam("plaza", () => ({ map: rep(stoneHD("plazaHD", ["#d9d2c4", "#cfc8b8", "#e2dccf", "#c8c0ae"], "#a89f8e"), 1, 1) }));
  b.add(quad(V(388, D0 + 0.03, -40), V(456, D0 + 0.03, -40), V(456, D0 + 0.03, -98), V(388, D0 + 0.03, -98), 17, 14), plaza);
  // cradle under the museum ship (keel blocks + steel struts)
  const steel = lam("steel", () => ({ color: "#4a4f5a" }));
  for (let x = -18; x <= 18; x += 4) {
    b.add(boxGeo(V(420 + x - 0.4, D0, -72 - 0.6), V(420 + x + 0.4, D0 + 1.1, -72 + 0.6)), steel);
    for (const s of [-1, 1]) b.add(cylBetween(V(420 + x, D0, -72 + s * 5.6), V(420 + x, D0 + 5.6, -72 + s * 4.4), 0.12), steel);
  }
  // trees: behind the town and on the far shore
  const trees = ["tree_oak", "tree_default", "tree_detailed", "tree_fat", "tree-high-round"];
  for (let i = 0; i < 70; i++) { const x = -260 + r() * 640, z = 240 + r() * 90; prop(b, kit, pick(trees), x, D0 + 4, z, 8 + r() * 5, r() * 6); }
  for (let i = 0; i < 40; i++) { const x = -260 + r() * 640, z = -104 - r() * 60; if (!inGap(x, z)) prop(b, kit, pick(trees), x, D0, z, 9 + r() * 5, r() * 6); }
  // bluffs and hills
  const hill = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const hm = [lam("hillA", () => ({ color: "#78b257" })), lam("hillB", () => ({ color: "#6aa24e" })), lam("rockA", () => ({ color: "#a89a86" }))];
  ([[-120, 262, 90, 22, 40, 2], [40, 272, 120, 26, 50, 0], [220, 262, 110, 20, 45, 1], [380, 280, 140, 30, 60, 0], [-300, 270, 130, 24, 60, 1],
    [-400, -220, 200, 50, 120, 0], [100, -280, 260, 60, 120, 1], [520, -240, 200, 46, 120, 0]] as const).forEach(([x, z, sx, sy, sz, m]) =>
    b.add(hill, hm[m], new THREE.Matrix4().compose(V(x, D0 - 2, z), new THREE.Quaternion(), V(sx, sy, sz))));
  b.build(root);
  setSight([]);
};
