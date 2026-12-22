// The whole Vasa world as one three.js scene: sky, harbour water, the quay and the town (harbour.ts), the Vasa
// (ship.ts) posed every frame from the story, her museum twin on the cradle, the kid's tub with two toy boats, the
// inquiry table, the 1961 pontoons, clouds and the cast. update(id, f, camera) poses everything for shot `id` at
// frame f (a pure function of id + f).
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, Ray } from "./build";
import { buildHarbour } from "./harbour";
import { ctex, cobbleHD, grassHD, stoneHD, waterNear, waterFar, cloudHD } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, LFB, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage, STONE_ON, POKE, FLIP } from "./cast";
import { Ship, swedenFlagTex } from "./ship";
import { ASPECT } from "./format";
import { FPS, D0, SHOTS, camAt, shipAt, onShip, V3, smooth, ShotDef, KIDAT, COURT, CHAIR_AT, MUSEUM, SINK } from "./story";

export const loadKit = () => Promise.resolve({} as Kit);

const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});
/** per-shot sun override (camera-relative az / el in degrees) */
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 2: { az: 110 }, 4: { az: 120, el: 40 }, 9: { az: 60 }, 19: { az: 150, el: 16 }, 21: { az: 145, el: 40 } };

/** every lens position of the film looking at its subject (houses in the way are left out) */
const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) for (let f = s.a - 8; f < s.b + 8; f += 3) {
    const c = camAt(s.id, Math.max(0, Math.min(f, SHOTS[SHOTS.length - 1].b - 1))), o = V(...c.pos), look = V(...c.look);
    const fw = look.clone().sub(o), len = fw.length();
    fw.normalize();
    const rt = fw.clone().cross(V(0, 1, 0)).normalize(), up = rt.clone().cross(fw);
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * ASPECT;
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4], [-0.85, -0.3], [0.85, -0.3]])
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
  }
  return out;
};

/** toy boat: hull, deck, mast, sail, pennant; a group whose `roll` child rolls about the boat's long axis (local z) */
const toyBoat = (hullCol: string, sailCol: string) => {
  const g = new THREE.Group(), r = new THREE.Group();
  g.add(r);
  const hull = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.07, 0.075, 0.23);
  const m = (c: string) => lam("toy" + c, () => ({ color: c, side: THREE.DoubleSide }));
  r.add(new THREE.Mesh(hull, m(hullCol)));
  const deck = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(0.068, 1, 0.225);
  r.add(new THREE.Mesh(deck, m(hullCol)));
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.34, 6).translate(0, 0.17, 0), m("#7a4a2c"));
  r.add(mast);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12).translate(0, 0.2, 0.008), m(sailCol));
  r.add(sail);
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.025).translate(0, 0.2, 0.009), m(hullCol));
  r.add(stripe);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.035).translate(0.03, 0.32, 0), lam("toyFlag", () => ({ map: swedenFlagTex(), side: THREE.DoubleSide })));
  r.add(flag);
  const stone = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 8), m("#8a8a94"));
  r.add(stone);
  g.traverse((o) => { const mm = o as THREE.Mesh; if (mm.isMesh) { mm.castShadow = true; mm.receiveShadow = true; } });
  return { g, r, stone };
};

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private WU: Record<string, THREE.IUniform>;
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private ship = new Ship(); private museumShip = new Ship();
  private boatA: ReturnType<typeof toyBoat>; private boatB: ReturnType<typeof toyBoat>;
  private pontoons = new THREE.Group();
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit) {
    const R = this.root;
    // ---- sky + light ----
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true,
      transparent: true, blending: THREE.AdditiveBlending }));
    this.sunDisc.renderOrder = -0.5; this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    R.add(this.hemi, this.sun, this.sun.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)) };
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 140 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 110 + (i % 4) * 34, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- ground: the quay and town, the quay wall, the far shore ----
    const b = new Batch();
    const cobble = lam("cobbleHD", () => ({ map: cobbleHD() })), grass = lam("grassHD", () => ({ map: grassHD() }));
    const wall = lam("wallHD", () => ({ map: stoneHD("wallHD", ["#c9bcaa", "#bfb19f", "#d1c5b4", "#b8aa97"], "#958776") }));
    const cope = lam("copeHD", () => ({ map: stoneHD("copeHD", ["#e6dccd", "#ddd3c3", "#ece4d6", "#d6cbba"], "#aea293") }));
    b.add(quadUp(-700, 900, -700, -30.6, 400, 167), cobble);
    b.add(boxGeo(V(-700, D0 - 0.05, -30.6), V(900, D0 + 0.06, -29.95), 2), cope);
    b.add(wallQuad(-700, 900, -30, 1), wall);
    b.add(quadUp(-700, 900, 200, 900, 175, 87, 0.6), grass);
    b.add(wallQuad(900, -700, 200, -1, 0.6), wall);
    // the kid's half-barrel tub, water inside
    const staves = lam("tubWood", () => ({ map: tubTex() }));
    b.add(new THREE.CylinderGeometry(0.78, 0.7, 0.6, 28, 1, true).translate(0, 0.3, 0), staves, new THREE.Matrix4().makeTranslation(KIDAT[0], D0, KIDAT[2]));
    b.add(new THREE.CylinderGeometry(0.8, 0.8, 0.05, 28, 1, true).translate(0, 0.58, 0), lam("tubHoop", () => ({ color: "#4a4f5a", side: THREE.DoubleSide })), new THREE.Matrix4().makeTranslation(KIDAT[0], D0, KIDAT[2]));
    b.add(new THREE.CircleGeometry(0.74, 28).rotateX(-Math.PI / 2), lam("tubWater", () => ({ color: "#2f7fb5" })), new THREE.Matrix4().makeTranslation(KIDAT[0], D0 + 0.5, KIDAT[2]));
    // the inquiry: a long table with a green cloth, papers, a candle, the empty chair, a big flag on the palace wall
    const cloth = lam("cloth", () => ({ color: "#2f6a43" })), oak = lam("chairOak", () => ({ color: "#6a4228" })), paper = lam("paper", () => ({ color: "#f3ecd8" }));
    b.add(boxGeo(V(COURT[0] - 1.6, D0, COURT[2] - 0.5), V(COURT[0] + 3.6, D0 + 0.85, COURT[2] + 0.5)), cloth);
    for (const [dx, dz] of [[-0.6, 0.1], [1.0, -0.1], [2.4, 0.15]]) b.add(boxGeo(V(COURT[0] + dx, D0 + 0.85, COURT[2] + dz - 0.15), V(COURT[0] + dx + 0.42, D0 + 0.87, COURT[2] + dz + 0.15)), paper);
    b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8).translate(0, 0.15, 0), paper, new THREE.Matrix4().makeTranslation(COURT[0] + 3.2, D0 + 0.85, COURT[2] + 0.2));
    b.add(boxGeo(V(CHAIR_AT[0] - 0.3, D0, CHAIR_AT[2] - 0.3), V(CHAIR_AT[0] + 0.3, D0 + 0.5, CHAIR_AT[2] + 0.3)), oak);
    b.add(boxGeo(V(CHAIR_AT[0] - 0.3, D0 + 0.5, CHAIR_AT[2] - 0.34), V(CHAIR_AT[0] + 0.3, D0 + 1.5, CHAIR_AT[2] - 0.26)), oak);
    for (let j = 0; j < 3; j++) b.add(boxGeo(V(COURT[0] - 0.7 + j * 1.6, D0 + 0.45, COURT[2] - 1.5), V(COURT[0] - 0.1 + j * 1.6, D0 + 1.7, COURT[2] - 1.42)), oak);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.1), lam("bannerSwe", () => ({ map: swedenFlagTex(), side: THREE.DoubleSide })));
    banner.position.set(COURT[0] + 1, D0 + 6.5, -69.9); R.add(banner);
    b.build(R);
    buildHarbour(R, kit, sightLines());

    // ---- water ----
    const wNear = waterNear(), wFar = waterFar();
    for (const t of [wNear, wFar]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; t.needsUpdate = true; }
    this.WU = {
      wNearC: { value: new THREE.Color() }, wMidC: { value: new THREE.Color() }, wFarC: { value: new THREE.Color() },
      wCrest: { value: new THREE.Color() }, wTrough: { value: new THREE.Color() }, wGlint: { value: new THREE.Color() },
      wShade: { value: new THREE.Vector3(0.5, 0.56, 0.72) }, wNearTex: { value: wNear }, wFarTex: { value: wFar }, wTime: { value: 0 },
    };
    const waterM = new THREE.MeshLambertMaterial({ color: 0xffffff });
    waterM.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.WU);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", WATER_DECL)
        .replace("#include <map_fragment>", WATER_COL)
        .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\n" + LFB)
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n  reflectedLight.directDiffuse = diffuseColor.rgb * mix(wShade, vec3(1.0), sunVis);\n  reflectedLight.indirectDiffuse = vec3(0.0);");
    };
    waterM.customProgramCacheKey = () => "harbour1";
    const wm = new THREE.Mesh(quadUp(-900, 900, -30, 200, 1, 1, -D0), waterM);
    wm.receiveShadow = true;
    R.add(wm);

    // ---- the ships ----
    R.add(this.ship.group, this.museumShip.group);
    this.museumShip.pose({ x: MUSEUM.x, z: MUSEUM.z, yaw: 0, heel: 0, sink: -(D0 + 4.6 + 1.1), ports: 0.35, guns: 0, sails: 0, billow: 0, t: 0, tops: false });
    this.museumShip.bare(true);
    // ---- toy boats ----
    this.boatA = toyBoat("#d23b3b", "#f4efe2"); this.boatB = toyBoat("#3f6fb5", "#f4efe2");
    this.boatA.g.scale.setScalar(1.35); this.boatB.g.scale.setScalar(1.35);
    this.boatA.g.position.set(KIDAT[0] - 0.3, D0 + 0.5, KIDAT[2] + 0.05); this.boatA.g.rotation.y = 0.85;
    this.boatB.g.position.set(KIDAT[0] + 0.3, D0 + 0.5, KIDAT[2] - 0.02); this.boatB.g.rotation.y = -0.8;
    this.boatA.stone.position.set(0, 0.0, 0.02);
    R.add(this.boatA.g, this.boatB.g);
    // ---- 1961 pontoons with A-frame cranes and lifting cables (shot 20) ----
    const grey = lam("pontoon", () => ({ color: "#7d838e" })), red = lam("pontoonRed", () => ({ color: "#b5483a" })), cable = lam("cable", () => ({ color: "#2a2a30" }));
    const pb = new Batch();
    for (const s of [-1, 1]) {
      pb.add(boxGeo(V(-24, -1.6, s * 12.5 - 4), V(24, 1.6, s * 12.5 + 4), 0, true), grey);
      pb.add(boxGeo(V(-24.05, -0.2, s * 12.5 - 4.05), V(24.05, 0.4, s * 12.5 + 4.05)), red);
      for (const x of [-14, 0, 14]) {
        for (const dz of [-2.5, 2.5]) pb.add(beamGeo(V(x, 1.6, s * 12.5 + dz), V(x, 12, s * 9.5), 0.3), grey);
        pb.add(beamGeo(V(x, 12, s * 9.5), V(x, 2.5, s * 4.5), 0.1), cable);
      }
    }
    pb.build(this.pontoons);
    this.pontoons.visible = false;
    R.add(this.pontoons);
  }

  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const az = THREE.MathUtils.degToRad(SUN_SHOT[id]?.az ?? L.az), el = THREE.MathUtils.degToRad(SUN_SHOT[id]?.el ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], L = LIGHTS[s.light];
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.1; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    // ---- light rig ----
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 110);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    this.sun.position.copy(focus).addScaledVector(sunDir, 260); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 560; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    // ---- sky, fog, sun disc, clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar + 80;
    scene.fog = this.fog; scene.background = null;
    const showSun = s.light === "golden";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }
    const W = this.WU, wc = K.water;
    untone(wc.near, W.wNearC.value); untone(wc.mid, W.wMidC.value); untone(wc.far, W.wFarC.value);
    untone(wc.crest, W.wCrest.value); untone(wc.trough, W.wTrough.value); untone(wc.glint, W.wGlint.value);
    W.wShade.value.set(...wc.shade); W.wTime.value = t;
    // ---- the ship ----
    const sp = shipAt(id, t);
    this.ship.group.visible = !sp.hidden;
    if (!sp.hidden) { this.ship.pose(sp); this.ship.bare(!!sp.bare); }
    this.museumShip.group.visible = id >= 20;
    this.pontoons.visible = id === 20;
    if (id === 20) {
      const p = onShip({ ...sp, heel: 0, sink: 0 }, [0, 0, 0]);
      this.pontoons.position.set(p[0], 0, p[2]); this.pontoons.rotation.set(0, sp.yaw, 0);
    }
    this.poseToys(t);
    // ---- cast + effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0), fwd = V(0, 0, 0); cam.getWorldDirection(fwd);
    const st = stage(id, t, { pos: cam.position, right, fwd });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
      a.mesh.castShadow = L.actorShadow;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const p of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y, p.z), Math.max(p.w, p.h)))) continue;
      const e2 = this.fx(fi++);
      e2.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      e2.use(!!p.soft);
      e2.mesh.visible = true;
      e2.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) e2.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else { e2.mesh.quaternion.copy(cam.quaternion); e2.mesh.rotateZ(p.rot ?? 0); }
      e2.mesh.scale.set(p.w, p.h, 1);
      fused.push(e2);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e3 of fused) e3.bind();
    return focus;
  }

  /** two toy boats: A (stone in the bottom) rocks back up; B (stone on the mast head) wobbles, then capsizes */
  private poseToys(t: number) {
    const bob = (k: number) => 0.006 * Math.sin(t * 2.1 + k);
    const A = this.boatA, B = this.boatB;
    A.g.position.y = D0 + 0.545 + bob(0); B.g.position.y = D0 + 0.545 + bob(1.7);
    const dA = t - POKE, dB = t - POKE;
    A.r.rotation.z = (dA > 0 ? 0.42 * Math.exp(-2.4 * dA) * Math.sin(8 * dA) : 0) + 0.02 * Math.sin(t * 1.7);
    const wob = t > STONE_ON ? 0.16 * Math.exp(-1.6 * (t - STONE_ON)) * Math.sin(10 * (t - STONE_ON)) : 0;
    let rb = wob + 0.025 * Math.sin(t * 1.5 + 1);
    if (dB > 0) rb = dB < FLIP - POKE ? 0.5 * Math.sin(Math.min(1, dB / 0.3) * Math.PI * 0.5) + (Math.PI - 0.5) * smooth((dB - 0.3) / (FLIP - POKE - 0.3)) ** 2 : Math.PI + 0.06 * Math.sin(t * 2);
    B.r.rotation.z = -rb;
    B.r.position.y = dB > 0 ? -0.05 * smooth((dB - 0.4) / 0.4) : 0;
    B.stone.visible = t > STONE_ON;
    B.stone.position.set(0, 0.36, 0);
    A.stone.visible = true;
  }
}

const WATER_DECL = `#include <common>
varying vec3 vWP;
uniform vec3 wNearC, wMidC, wFarC, wCrest, wTrough, wGlint, wShade;
uniform sampler2D wNearTex, wFarTex;
uniform float wTime;`;
const WATER_COL = `
  vec3 wV = vWP - cameraPosition;
  float wd = length(wV);
  float wDep = asin(clamp(-wV.y / wd, 0.0, 1.0));
  float wf = 1.0 - smoothstep(0.0, 0.42, wDep);
  vec3 wc = mix(mix(wNearC, wMidC, smoothstep(0.0, 0.55, wf)), wFarC, smoothstep(0.55, 1.0, wf));
  vec2 wp = vWP.xz + vec2(0.12 * wTime, 0.05 * wTime);
  vec4 mk = mix(texture2D(wNearTex, wp / 8.0), texture2D(wFarTex, wp / 40.0 + 0.37), smoothstep(25.0, 90.0, wd));
  wc = mix(wc, wTrough, mk.g * 0.6);
  wc = mix(wc, wCrest, mk.r * 0.7);
  wc = mix(wc, wGlint, mk.b * (0.3 + 0.5 * wf));
  diffuseColor.rgb = wc;`;

/** horizontal quad facing up at height D0 + dy covering x0..x1, z0..z1 (z0 < z1) */
function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const y = D0 + dy, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
/** quay wall from below the water to the land top at z, facing +z (dir 1) or -z (dir -1) */
function wallQuad(x0: number, x1: number, z: number, dir: number, top = 0) {
  const g = new THREE.BufferGeometry(), y0 = -3, y1 = D0 + top;
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(6).fill([0, 0, dir]).flat(), 3));
  const u = Math.abs(x1 - x0) / 4, v = (y1 - y0) / 4;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
function beamGeo(a: THREE.Vector3, b: THREE.Vector3, th: number) {
  const g = new THREE.BoxGeometry(th, a.distanceTo(b), th);
  return g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1)));
}
const tubTex = () => ctex("tubT", 512, 128, (g, r) => {
  for (let x = 0; x < 512; x += 32) { const k = 0.85 + r() * 0.3; g.fillStyle = `rgb(${Math.round(160 * k)},${Math.round(105 * k)},${Math.round(62 * k)})`; g.fillRect(x, 0, 32, 128); g.fillStyle = "rgba(50,28,16,0.8)"; g.fillRect(x + 30, 0, 2, 128); }
  g.fillStyle = "#4a4f5a"; g.fillRect(0, 18, 512, 12); g.fillRect(0, 98, 512, 12);
});
export type { V3 };
