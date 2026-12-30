// The parts of the picture that belong to nations, ships and construction. Mixed into View.
import { shade } from './shade.js';
import * as THREE from 'three';
import { G, std, patch, depthMat } from './shared.js';
import { Kit, kitMat, box, cyl, rot, lathe, limb, scale } from './kit.js';
import { MODELS, gunModel, mortarModel, mgModel, marks } from './vehicles.js';
import { gun, maxim } from './armour.js';
import { planeModel, planeLook } from './planes.js';
import { shipModel, shipLook, transport, craftModel } from './ships.js';
import { workModel, scaffold, rubble, flagPole, PIECE } from './works.js';
import { frame } from './soldiers.js';
import { Pool } from './pool.js';
import { T as TH } from './theme.js';
import { UNITS, WEAPONS, NATIONS, BUILDS, TEAMS, ROSTER } from '../data.js';
import { shore } from '../map.js';
import { TAU, clamp, lerp, angDiff, dist } from '../util.js';

const W3 = new THREE.Vector3(), EU = new THREE.Euler(), V3 = THREE.Vector3, D3 = new THREE.Object3D(), R = Math.random, NONE = new THREE.Matrix4().makeScale(0, 0, 0), GUNM = { m1: 1, pak: 1 };
export const modelKey = d => d.ship ? 's:' + d.model : d.bld ? `w:${d.key}:${d.nat}` : d.model ? 'v:' + d.model : d.gun ? `g:${d.gun}:${d.nat}` : d.icon === 'mor' ? 'mor' : d.look === 'maxim' ? 'mx' : 'mg:' + (['de', 'it', 'jp', 'fr'].includes(d.nat) ? 1 : 0);
const make = key => {
  const [t, a, b] = key.split(':'), pt = n => ({ c: NATIONS[n].paint.base, c2: NATIONS[n].paint.alt, nat: n });
  switch (t) {
    case 'v': return MODELS[a](); case 's': return shipModel(a); case 'tr': return transport(a); case 'lc': return craftModel(+a, b); case 'g': return GUNM[a] ? gunModel(a) : gun(a, b); case 'mor': return mortarModel(); case 'mx': return maxim(); case 'mg': return mgModel(+a);
    case 'pl': return planeModel(a); case 'pm': return planeModel(a, 1); case 'w': return workModel(a, pt(b)); case 'sc': return { hull: scaffold(BUILDS[a].bw, BUILDS[a].bd, BUILDS[a].bh * .8) }; case 'rb': return { hull: rubble(BUILDS[a].bw, BUILDS[a].bd, BUILDS[a].bh) };
  }
};

export const Field = {
  // ---------------------------------------------------------------- models, built on first use
  model(key) { return this.models[key] ||= this.prep(make(key), key[0]); },
  prep(m, k) {
    const o = { ...m }, hull = m.hull; delete o.hull; delete o.turret; delete o.kits; if (m.kits) { o.main = []; for (const t of m.tur) if (t.aa) hull.merge(m.kits[t.id], t.x, t.y, t.z, t.a); else o.main.push(t); o.kitG = {}; for (const t of o.main) o.kitG[t.id] ||= m.kits[t.id].build(true); }
    o.men = hull.men; o.tmen = m.turret?.men; o.hullG = hull.build(true); o.turG = m.turret?.build(true); o.hm = m.mk || m.star || m.cross; o.tm = m.tmk || m.tstar; o.mg = {}; const P = [{ g: o.hullG }]; if (o.turG) P.push({ g: o.turG, x: m.tx, y: m.ty, z: m.tz }); if (m.detail) { o.detG = m.detail.build(true); o.finG = m.fine.build(true); delete o.detail; delete o.fine; for (const t in o.kitG) shade([[o.kitG[t], 1]], { cell: .06, reach: .9 }); shade([[o.hullG, 1], [o.detG, 1], [o.finG, 0]], { floor: -.3 }); o.hands = {}; for (const t in m.kits) o.hands[t] = m.kits[t].crew; return o; }
    this.vox.bake(P, { ground: 'vwg'.includes(k) }); for (const t in o.kitG) this.vox.bake([{ g: o.kitG[t] }]); if ('vgm'.includes(k)) for (const p of P) this.pool.ready(p.g); return o;
  },
  // every model two nations can field, so nothing has to be built in the middle of a fight
  async prepare(nats, step, a, b) {
    const L = []; for (const n of new Set(nats)) { for (const id of ROSTER[n]) { const d = UNITS[id]; if (d.ship && !this.map.def.sea) continue; if (d.cls !== 'inf') L.push(modelKey(d)); } if (!this.map.def.ships) for (const k in BUILDS) if (!BUILDS[k].line && k !== 'fleet' && !(BUILDS[k].coast && !this.map.def.navy)) L.push(`w:${k}:${n}`); L.push('pl:' + n, 'pm:' + n); if (this.map.def.sea) L.push('lc:0:' + n, 'lc:1:' + n, 'tr:' + n); }
    await step('Mustering the infantry', a); await this.troops.ensure(new Set(nats)); let t = performance.now(); for (let i = 0; i < L.length; i++) { if (performance.now() - t > 60) { await step('Assembling vehicles', a + (b - a) * i / L.length); t = performance.now(); } this.model(L[i]); }
  },
  paint(o = {}) { const b = this.vmat, m = std({ vertexColors: true }), U = {}; for (const k in b.userData.u) { const v = b.userData.u[k].value; U[k] = { value: v?.clone ? v.clone() : v }; } U.uCamo.value = o.camo || 0; U.uSeed.value = o.seed || 0; if (o.dust !== undefined) U.uDust.value = o.dust; if (o.c2) U.uCam2.value.setRGB(...o.c2); m.onBeforeCompile = s => { b.onBeforeCompile(s); Object.assign(s.uniforms, U); }; m.customProgramCacheKey = b.customProgramCacheKey; m.userData = { u: U }; return m; },
  mesh(key, nat, o = {}) {
    const M = this.model(key), root = new THREE.Group(), mat = this.paint({ camo: key[0] === 'v' || key === 'g:pak:de' ? NATIONS[nat].paint.camo : 0, ...(key[0] === 's' ? shipLook(key.slice(2)) : {}), ...o }), add = (g, m = mat) => { const q = new THREE.Mesh(g, m); q.castShadow = m === mat; q.receiveShadow = true; return q; }, mark = l => l?.length ? add(M.mg[NATIONS[nat].paint.mark + (l === M.tm)] ||= marks(l, NATIONS[nat].paint.mark), this.mmat) : null;
    const v = { root, mat, U: mat.userData.u, M, hull: add(M.hullG) }; root.add(v.hull); if (M.detG) { root.add(v.det = add(M.detG), v.fin = add(M.finG)); v.fin.castShadow = false; } const h = mark(M.hm); if (h) root.add(h); if (M.turG) { v.tur = new THREE.Group(); v.tur.position.set(M.tx || 0, M.ty, M.tz || 0); v.tur.add(add(M.turG)); const t = mark(M.tm); if (t) v.tur.add(t); root.add(v.tur); }
    if (M.kitG) v.guns = M.main.map(t => { const q = add(M.kitG[t.id]); q.position.set(t.x, t.y, t.z); q.rotation.y = t.a; root.add(q); return { m: q, t, a: t.a, k: 0 }; }); return v;
  },
  // the same thing for vehicles and guns on the battlefield: only a skeleton, drawn together with all others of its kind
  many(key, nat, id) {
    const M = this.model(key), P = NATIONS[nat].paint, root = new THREE.Group(), v = { root, M, parts: [{ g: M.hullG, at: root }], U: { uRoll: { value: new THREE.Vector2() }, uBurn: { value: 0 }, uHeat: { value: 0 }, uDust: { value: .55 }, uCamo: { value: key[0] === 'v' || key === 'g:pak:de' ? P.camo : 0 }, uCam2: { value: this.vmat.userData.u.uCam2.value }, va: [id * .3819 % 1, id * .7241 % 1] } }, mark = (l, t, at) => { if (l?.length) v.parts.push({ g: M.mg[P.mark + t] ||= marks(l, P.mark), at, mark: 1 }); };
    mark(M.hm, false, root); if (M.turG) { v.tur = new THREE.Group(); v.tur.position.set(M.tx || 0, M.ty, M.tz || 0); root.add(v.tur); v.parts.push({ g: M.turG, at: v.tur }); mark(M.tm, true, v.tur); } return v;
  },
  // seat real soldiers in a vehicle: `up` is how far a man in a hatch stands out of it (0 = down inside)
  crewIn(v, nat, id, up = 1, t = this.time) {
    const e = v.root.rotation, p = v.root.position, seat = (L, rx, ry, rz, at) => { for (let i = 0; i < L.length; i++) { const [x, y, z, k] = L[i], n = id * 7 + i * 3, s = (n * .381) % 1; if (k === 'hatch' && up < .04) continue; const w = at(x, k === 'hatch' ? y - (1 - up) * 1.1 : y, z); this.man('b_' + nat, k === 'sit' && i % 2 ? 'bolt' : null, w.x, w.y, w.z, ry + (v.M.ms && k !== 'mount' ? s * 6.3 : 0), frame(k, t * (.75 + s * .4) + n), 0, 0, s, rx, rz, v.M.ms || 1); } };
    if (v.M.men) { v.root.updateMatrixWorld(); seat(v.M.men, e.x, e.y, e.z, (x, y, z) => v.root.localToWorld(W3.set(x, y, z))); }
    if (v.M.hands && v.guns) for (const g of v.guns) { const L = v.M.hands[g.t.id]; if (L) seat(L, e.x, e.y + g.m.rotation.y, e.z, (x, y, z) => g.m.localToWorld(W3.set(x, y, z))); }
    if (v.M.tmen && v.tur) { v.tur.updateWorldMatrix(true, false); EU.setFromRotationMatrix(v.tur.matrixWorld, 'YXZ'); seat(v.M.tmen, EU.x, EU.y, EU.z, (x, y, z) => v.tur.localToWorld(W3.set(x, y, z))); }
  },
  // rails and rigging are drawn only from close by, fittings from the middle distance
  near(v, x, z) { if (!v.det) return; const e = this.troops.eye, d = Math.hypot(x - e.x, z - e.z, e.y) * (this.q.samples ? 1 : 1.7); v.det.visible = d < 330; v.det.castShadow = d < 150; v.fin.visible = d < 150; },
  flag(team, x, y, z, s = 1, pole = 0) { // flies in the wind, in the side's colour
    this.flagG ||= (() => { const g = new THREE.PlaneGeometry(1.5, .95, 9, 3); g.translate(.78, 0, 0); return g; })(); this.flagM ||= {}; const m = this.flagM[team] ||= patch(std({ color: new THREE.Color(TEAMS[team].color).multiplyScalar(.8), side: THREE.DoubleSide, roughness: .95 }), { vpos: 'float fx=position.x*2.1-uTime*6.; transformed.z+=sin(fx)*.11*position.x; transformed.y+=cos(fx*.7)*.05*position.x-position.x*position.x*.05;' });
    const r = new THREE.Group(), f = new THREE.Mesh(this.flagG, m); f.castShadow = true; f.scale.setScalar(s); f.position.y = -.5 * s; r.position.set(x, y, z); r.add(f); r.userData.wind = f; if (pole) { const p = new THREE.Mesh(this.poleG ||= flagPole(1).build(true), this.vmat); p.scale.set(1, pole, 1); p.position.y = -pole; p.castShadow = true; r.add(p); } return r;
  },
  // see-through model of a building that is about to be placed
  ghost(g) {
    let o = this.gho; if (!g || o && o.key !== g.key + g.nat) { if (o) { this.scene.remove(o.root); this.gho = o = null; } if (!g) return; } const M = this.model(`w:${g.key}:${g.nat}`); this.ghostM ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color() } }, vertexShader: 'varying vec3 n,v; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); v=p.xyz; n=normalMatrix*normal; gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform vec3 c; varying vec3 n,v; void main(){ vec3 N=normalize(n); float f=1.-abs(dot(N,normalize(v))); gl_FragColor=vec4(c*(.35+.5*max(0.,N.y)+f*.9),.4+f*.4); }' });
    if (!o) { o = this.gho = { key: g.key + g.nat, root: new THREE.Group() }; o.root.add(new THREE.Mesh(M.hullG, this.ghostM)); if (M.turG) { const t = new THREE.Mesh(M.turG, this.ghostM); t.position.set(M.tx || 0, M.ty, M.tz || 0); o.root.add(t); } o.root.traverse(q => { q.renderOrder = 3; q.frustumCulled = false; }); this.scene.add(o.root); }
    o.root.position.set(g.x, Math.max(g.y, BUILDS[g.key].coast ? .9 : -9), g.z); o.root.rotation.y = g.rot; this.ghostM.uniforms.c.value.set(g.ok ? '#8fc7ff' : '#ff5a38');
  },
  // one tiny copy of every material, so the first shot of a battle does not wait for the compiler
  primer(w) {
    const g = new THREE.Group(), t = new THREE.BufferGeometry(), k = new Kit(); k.add([0, 0, 0, .01, 0, 0, 0, 0, .01], {}); const kg = k.build(true); g.position.set(0, -60, 0); const a = this.paint({}); g.add(new THREE.Mesh(kg, a)); const ig = kg.clone(); for (const [n, w] of [['iQ', 4], ['iK', 4], ['iC', 3]]) ig.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(w), w)); const im = new THREE.InstancedMesh(ig, this.pmat, 1); im.setMatrixAt(0, new THREE.Matrix4()); g.add(im); const i = new THREE.InstancedMesh(kg, this.lmat, 1); i.setMatrixAt(0, new THREE.Matrix4()); g.add(i, this.flag(0, 0, 0, 0)); const q = new THREE.PlaneGeometry(.01, .01); g.add(new THREE.Mesh(q, this.mmat)); g.traverse(o => { o.frustumCulled = false; }); t.dispose(); w.add(g);
  },

  // ---------------------------------------------------------------- trenches, wire and mines
  piece(o) {
    const k = o.k === 'mines' ? 'mines' + o.team : o.k, key = `${k},${Math.floor(o.x / 107)},${Math.floor(o.z / 107)}`, P = this.pieceG[o.k] ||= PIECE[o.k]().build(true); let m = this.lines[key]; if (!m || m.count >= 40) { m = this.lines[key] = new THREE.InstancedMesh(P, this.lmat, 40); m.count = 0; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new V3((Math.floor(o.x / 107) + .5) * 107, 4, (Math.floor(o.z / 107) + .5) * 107), 84); m.userData = { team: o.k === 'mines' ? o.team : -1 }; this.world.add(m); this.lineL.push(m); }
    const y = this.map.ground(o.x, o.z), i = m.count++; D3.position.set(o.x, y, o.z); D3.rotation.set(0, o.rot || 0, 0); D3.scale.setScalar(1); if (o.k !== 'hog') { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0); D3.rotation.order = 'YXZ'; D3.rotation.z = Math.atan2(this.map.ground(o.x + c * 1.4, o.z - s * 1.4) - this.map.ground(o.x - c * 1.4, o.z + s * 1.4), 2.8); } D3.updateMatrix(); D3.rotation.order = 'XYZ'; m.setMatrixAt(i, D3.matrix); m.instanceMatrix.needsUpdate = true; o.im = { m, i, y };
    if (o.k === 'trench' || o.k === 'mines') this.terrain.stamp(o.x, o.z, 3.4, 3.2, o.rot || 0, 3, o.k === 'mines' ? .35 : .9); if (o.k !== 'trench' || !this.far(o.x, o.z)) this.dirt(o.x, y, o.z, 1.6);
  },

  // ---------------------------------------------------------------- buildings
  works(sim, al, dt) {
    const t = this.time, m = this.map; for (const u of sim.units) {
      if (!u.d.bld || !u.alive) continue; const b = u.b, d = u.d; u.vx = b.x; u.vz = b.z; u.vy = u.afloat ? 1 : b.y; const show = u.show = this.all || u.team === this.team || u.seen[this.team] || !!u.known?.[this.team]; let v = this.blds.get(u.id);
      if (!v) { if (!show) continue; const nat = sim.nats[u.team]; v = this.mesh(u.afloat ? 'tr:' + nat : `w:${d.key}:${nat}`, nat, u.afloat ? { dust: 0, seed: 1 + u.id % 37 } : { dust: .3 }); v.hd = u.hd; v.root.position.set(b.x, u.afloat ? 0 : b.y, b.z); v.root.rotation.set(0, u.hd, 0, 'YXZ'); v.nat = nat; v.top = u.afloat ? 1e5 : new THREE.Box3().setFromObject(v.root).getSize(new V3()).y + 1; this.scene.add(v.root); this.blds.set(u.id, v); const f = u.afloat ? [0, 9, -41] : v.M.flag; if (f && f[1]) { v.flag = this.flag(u.team, f[0], f[1], f[2], u.afloat ? 2.4 : d.group === 'base' ? 1.5 : .85, u.afloat ? 4 : f[1]); v.root.add(v.flag); } if (!u.afloat) { if (!this.map.def.ships) this.terrain.stamp(b.x, b.z, d.bw * .62, d.bd * .62, u.hd, 3, .8); this.terrain.stamp(b.x, b.z, d.bw * .5 + .9, d.bd * .5 + .9, u.hd, 4, d.bd * .5 + .9, d.bw * .5 + .9); } }
      v.root.visible = show; if (!show) continue; const near = !this.far(b.x, b.z), up = u.prog;
      if (up < 1 || v.up !== 1) { // rising course by course behind its scaffold
        if (up < 1 && !v.dep) { v.dep = depthMat({ uniforms: v.U, vpars: 'uniform float uRise;', vpos: 'transformed.y=min(transformed.y,uRise);' }); v.root.traverse(o => { if (o.isMesh && o.material === v.mat) o.customDepthMaterial = v.dep; }); if (d.bh > 3) { v.sc = new THREE.Mesh(this.model('sc:' + d.key).hullG, this.vmat); v.sc.castShadow = v.sc.receiveShadow = true; v.root.add(v.sc); } }
        v.U.uRise.value = up >= 1 ? 1e5 : .12 + v.top * up * .92; if (v.tur) v.tur.visible = up >= .98; if (v.flag) v.flag.visible = up >= 1; if (v.sc) { v.sc.visible = up < 1; v.sc.scale.y = clamp(up * 2.2 + .12, .12, 1); } v.up = up;
        if (up < 1 && up !== v.lp && near) { if (R() < dt * 7) this.dirt(b.x + (R() - .5) * b.w, b.y + up * d.bh * .7, b.z + (R() - .5) * b.d, 1.3, [.45, .4, .32]); if (t - (v.ham || 0) > .5 + R() * .8) { v.ham = t; this.sfx('hammer', b.x, b.z, .55); } } v.lp = up; if (up >= 1 && v.dep) { v.dep = null; v.root.traverse(o => { if (o.isMesh) o.customDepthMaterial = undefined; }); if (v.sc) { v.root.remove(v.sc); v.sc = null; } }
      }
      if (u.afloat) { this.heave(v, u, 84, 0); if (v.flag) v.flag.children[0].rotation.y = this.wind - v.hd; }
      else if (v.flag) v.flag.userData.wind.rotation.y = this.wind - v.hd;
      if (v.tur) { v.kick = (v.kick || 0) * Math.exp(-dt * 6); v.tur.rotation.y = v.M.spin ? t * v.M.spin : angDiff(u.hd, u.pth + angDiff(u.pth, u.th) * al); if (!v.M.spin) v.tur.position.z = (v.M.tz || 0) - v.kick * .18; }
      const hurt = 1 - u.hp / u.maxhp; v.U.uBurn.value = lerp(v.U.uBurn.value, up < 1 ? 0 : clamp(hurt * .85 - .12, 0, .7), Math.min(1, dt)); if (near) { if (up >= 1 && hurt > .45 && R() < dt * 16 * hurt) { const x = b.x + (R() - .5) * b.w * .6, z = b.z + (R() - .5) * b.d * .6, y = (u.afloat ? 5 : b.y) + b.h * (.5 + R() * .4); this.parts.add(0, x, y, z, 0, 2.4 + R(), 0, 4 + R() * 3, .8, 3.4, .1, .095, .09, .5, { drag: .3 }); if (hurt > .65 && R() < .6) this.parts.add(1, x, y, z, 0, 2, 0, .9, .5, 1.3, .1, .09, .08, .85, { heat: 1.25, drag: .5 }); } if (up >= 1 && v.M.stacks && (u.line.length || u.afloat) && R() < dt * 5) { const s = v.M.stacks[(R() * v.M.stacks.length) | 0], p = v.root.localToWorld(new V3(...s)); this.parts.add(0, p.x, p.y, p.z, 0, 1.8, 0, 5, .5, 2.8, .3, .29, .28, .3, { drag: .4 }); } if (u.afloat && R() < dt * 3) { const p = v.root.localToWorld(new V3(...v.M.fun[0])); this.parts.add(0, p.x, p.y, p.z, 0, 1.6, 0, 6, 1, 4, .2, .19, .18, .25, { drag: .4 }); } }
      if (u.afloat) this.near(v, u.x, u.z); if (u.afloat && v.M.men && near && Math.hypot(u.x - this.troops.eye.x, u.z - this.troops.eye.z) < 220) this.crewIn(v, v.nat, u.id, 1);
      if (v.M.crew && up >= 1 && near) for (const [x, z, h] of v.M.crew) { const p = v.root.localToWorld(new V3(x, 0, z)); this.man('b_' + v.nat, null, p.x, p.y + .05, p.z, u.th + h * .4, frame('crew', t + x * 3), 0, 0, .5 + x * .3); }
    }
    for (const m of this.lineL) m.visible = m.userData.team < 0 || this.all || m.userData.team === this.team;
  },
  razed(u) { // a building comes down
    const v = this.blds.get(u.id), b = u.b, d = u.d; this.blds.delete(u.id); if (u.afloat) { if (v) { v.x = b.x; v.z = b.z; v.L = 84; v.big = 1; v.t = 0; v.S = 34; this.going.push(v); this.blast(b.x, b.z, 84, u.hd, 5); } return; } if (v) this.scene.remove(v.root); if (d.group === 'base' || d.hard) for (let i = 0; i < 3; i++) this.queue.push({ t: this.time + i * .22, f: () => this.explode(b.x + (R() - .5) * b.w * .7, b.z + (R() - .5) * b.d * .7, 5 + R() * 2.4, { y: 1 + R() * b.h * .5 }) }); this.collapse({ ...b, state: 2 });
    const M = this.model('rb:' + d.key), mat = this.paint({ dust: .3 }); mat.userData.u.uBurn.value = .45; const m = new THREE.Mesh(M.hullG, mat); m.castShadow = m.receiveShadow = true; m.position.set(b.x, b.y - .1, b.z); m.rotation.y = b.rot; this.scene.add(m); this.ruins.push(m); this.terrain.stamp(b.x, b.z, d.bw * .8, d.bd * .8, u.hd, 0, .8, R());
  },

  // ---------------------------------------------------------------- the sea
  heave(v, u, L, sp, turn = 0) { const t = this.time, w = TH.wave, i = u.id, big = clamp(26 / L, .25, 1.6); v.root.position.y = Math.sin(t * .7 + i) * .13 * w * big; v.root.rotation.set(Math.sin(t * .62 + i * 2) * .016 * w * big, v.hd, Math.sin(t * .8 + i * 1.7) * .03 * w * big + turn, 'YXZ'); return v.root.position.y; },
  foam(v, x, z, hd, L, B, sp, md, small) { // bow wave, spreading arms and the churned track astern
    v.wk = (v.wk || 0) + md; const st = Math.max(.7, B * .32); if (v.wk < st || !this.water.wake) return; v.wk = 0; const W = this.water.wake, s = Math.sin(hd), c = Math.cos(hd), q = clamp(sp / (small ? 14 : 9), 0, 1), P = (f, l, w, ln, k, ch, a = 0) => W.add(x + s * f + c * l, z + c * f - s * l, w, ln, hd + a, k, ch); P(-L * .49, 0, B * .42, B * .5, .45 + .55 * q, 1); P(-L * .56, 0, B * .55, B * .5, .3 + .4 * q, 1);
    if (q > .25) for (const k of [1, -1]) { P(L * .44, k * B * .22, B * .12 + .3, L * .06 + .7, .55 + q * .45, .5, k * -.3); P(L * .26, k * B * .52, B * .1 + .25, L * .1, q * .75, .4, k * -.14); for (let i = 0; i < 4; i++) { const f = L * (.1 - i * .34); P(f, k * (B * .5 + (L * .44 - f) * .3), .35 + i * .16, L * .09, q * (.6 - i * .13), 0, k * -.32); } }
  },
  sail(sim, al, dt) {
    const t = this.time, P = this.parts, W = this.water.wake; this.wind = .9 + Math.sin(t * .1) * .2;
    for (const u of sim.units) if (u.alive && u.d.ship) {
      const d = u.d, x = lerp(u.px, u.x, al), z = lerp(u.pz, u.z, al), hd = u.phd + angDiff(u.phd, u.hd) * al, show = u.show = this.all || u.team === this.team || u.seen[this.team]; u.vx = x; u.vz = z; u.vy = 0; let v = this.ships.get(u.id); if (!v) { v = this.mesh('s:' + d.model, d.nat, { dust: 0, seed: 1 + u.id % 37 }); v.lx = x; v.lz = z; v.lean = 0; v.nat = d.nat; const M = v.M; v.flag = this.flag(u.team, 0, M.F + (M.small ? 2.1 : 3.4), -M.sL * (M.small ? .44 : .475), M.small ? .7 : 1.15, M.small ? 2 : 3.2); v.root.add(v.flag); this.scene.add(v.root); this.ships.set(u.id, v); }
      const turn = angDiff(v.hd ?? hd, hd), md = Math.hypot(x - v.lx, z - v.lz); v.hd = hd; v.lx = x; v.lz = z; v.root.visible = show; if (!show) continue; this.near(v, x, z); v.lean = lerp(v.lean, clamp(-turn / (dt || 1) * (d.light ? .5 : .28), -.2, .2), Math.min(1, dt * 1.5)); v.root.position.x = x; v.root.position.z = z; const hurt = 1 - u.hp / u.maxhp; this.heave(v, u, d.len, u.spd, v.lean + (hurt > .5 ? (hurt - .5) * .16 * (u.id % 2 ? 1 : -1) : 0)); if (d.light) { v.root.rotation.x -= clamp(u.spd / d.spd, 0, 1) * .055; v.root.position.y += clamp(u.spd / d.spd, 0, 1) * .3; } v.flag.userData.wind.rotation.y = this.wind - hd;
      if (md < 6) this.foam(v, x, z, hd, d.len, d.beam, u.spd, md, d.light); v.U.uBurn.value = lerp(v.U.uBurn.value, clamp(hurt * .7 - .2, 0, .5), Math.min(1, dt)); const gi = u.guns.findIndex(g => WEAPONS[g.w].kind === 'naval'), th = gi < 0 ? 0 : u.guns[gi].th, on = gi >= 0 && sim.t - (u.lastShot ?? -99) < 14 || Math.abs(th) > .08;
      for (const g of v.guns) { const w = on && gi >= 0 ? th : g.t.a, lim = 2.45, o = clamp(angDiff(g.t.a, w), -lim, lim); g.a += clamp(angDiff(g.a, g.t.a + o), -.8 * dt, .8 * dt); g.k *= Math.exp(-dt * 4); g.m.rotation.y = g.a; g.m.position.set(g.t.x - Math.sin(g.a) * g.k * .35, g.t.y, g.t.z - Math.cos(g.a) * g.k * .35); }
      if (!this.far(x, z)) { if (R() < dt * (d.light ? 3 : 5) * (u.spd > 1 ? 1 : .4)) { const f = v.M.fun[(R() * v.M.fun.length) | 0], p = v.root.localToWorld(new V3(...f)); P.add(0, p.x, p.y, p.z, -Math.sin(hd) * u.spd * .1, d.light ? .5 : 1.5, -Math.cos(hd) * u.spd * .1, d.light ? 1.4 : 5, d.light ? .25 : .7, d.light ? 1.2 : 3.4, .2, .19, .185, .22, { drag: .5 }); } if (u.spd > 5 && R() < dt * 9 * u.spd / d.spd) { const k = R() < .5 ? 1 : -1, bx = x + Math.sin(hd) * d.len * .45 + Math.cos(hd) * k, bz = z + Math.cos(hd) * d.len * .45 - Math.sin(hd) * k; P.add(0, bx, .5, bz, Math.cos(hd) * k * 2.4, 2 + R() * 1.6, -Math.sin(hd) * k * 2.4, .9, .3, 1.4, .78, .81, .82, .4, { g: 7, drag: .8, fl: 0 }); }
        if (u.fire > 0 || hurt > .55) { if (R() < dt * 16) { const f = (R() - .5) * d.len * .5, px = x + Math.sin(hd) * f, pz = z + Math.cos(hd) * f, y = v.M.F + 1.4; if (u.fire > 0) P.add(1, px, y, pz, 0, 2.2, 0, .9, .6, 1.6, .1, .09, .08, .85, { heat: 1.25, drag: .5 }); P.add(0, px, y + 1, pz, (R() - .5), 3, (R() - .5), 6, 1, 4.6, .09, .085, .08, .5, { drag: .25 }); } } }
      if (v.M.men && Math.hypot(x - this.troops.eye.x, z - this.troops.eye.z) < 220) this.crewIn(v, d.nat, u.id, 1);
    }
    for (const [id, v] of this.ships) { const u = sim.units.find(u => u.id === id); if (!u) { this.scene.remove(v.root); this.ships.delete(id); } }
    // landing craft
    for (const u of sim.units) if (u.alive && u.boat) {
      const x = lerp(u.px, u.x, al), z = lerp(u.pz, u.z, al), hd = u.phd + angDiff(u.phd, u.hd) * al, show = this.all || u.team === this.team || u.seen[this.team], B = u.boat, nat = sim.nats[u.team]; let v = this.crafts.get(u.id); if (!v) { v = this.mesh(`lc:${B.big ? 1 : 0}:${nat}`, nat, { dust: 0, seed: 1 + u.id % 37 }); v.lx = x; v.lz = z; v.nat = nat; this.scene.add(v.root); this.crafts.set(u.id, v); }
      v.hd = hd; v.root.visible = show; const md = Math.hypot(x - v.lx, z - v.lz); v.lx = x; v.lz = z; v.root.position.x = x; v.root.position.z = z; const aground = B.ramp > 0; if (aground) { v.root.position.y = lerp(v.root.position.y, .1, Math.min(1, dt * 4)); v.root.rotation.set(-.03, hd, 0, 'YXZ'); } else this.heave(v, u, v.M.L, u.spd); u.deck = v.root.position.y + .3; v.tur.rotation.x = B.ramp * 1.82; v.U.uBurn.value = clamp(.6 - B.hp / B.max, 0, .5); if (show && md < 5) this.foam(v, x, z, hd, v.M.L, v.M.B, u.spd, md, 1);
    }
    for (const [id, v] of this.crafts) { const u = sim.units.find(u => u.id === id); if (!u || !u.alive || !u.boat) { this.scene.remove(v.root); this.crafts.delete(id); } }
    // torpedoes: two feet of bubbles, nothing else
    if (W) for (const T of sim.torps) if (this.all || T.team === this.team || this.seenAt(sim, T.x, T.z)) { const x = lerp(T.px, T.x, al), z = lerp(T.pz, T.z, al); if (dist(x, z, T.vx ?? 1e9, T.vz ?? 0) > 1.1) { T.vx = x; T.vz = z; W.add(x - Math.sin(T.hd) * 1.5, z - Math.cos(T.hd) * 1.5, .62, 1.5, T.hd, .95, .3); } }
    // hulls going down
    for (const v of this.going) {
      v.t += dt; const k = v.t / v.S, e = k * k, s = v.root, L = v.L; s.position.y = -e * (v.M.F + 7) - (v.M.sL ? 0 : e * 2); s.rotation.set((v.big ? .34 : .2) * e * (v.dir ||= R() < .5 ? 1 : -1), v.hd, (v.roll ||= (R() < .5 ? 1 : -1) * (.3 + R() * .8)) * Math.min(1, k * 1.25) ** 1.6, 'YXZ'); v.U.uBurn.value = Math.min(.95, v.t * .2); const near = !this.far(v.x, v.z), S = Math.sin(v.hd), C = Math.cos(v.hd);
      if (W && R() < dt * (6 + 10 * k)) W.add(v.x + S * (R() - .5) * L * .9 + (R() - .5) * 4, v.z + C * (R() - .5) * L * .9 + (R() - .5) * 4, 1 + R() * 2.4, 1 + R() * 2.4, R() * 7, .9, 1); if (near && k < .8 && R() < dt * 22) { const f = (R() - .5) * L * .6, y = s.position.y + v.M.F + 1.5; if (y > 0) P.add(1, v.x + S * f, y, v.z + C * f, 0, 2.5, 0, 1, .7, 2.2, .1, .09, .08, .9, { heat: 1.3, drag: .5 }); P.add(0, v.x + S * f, Math.max(.5, y) + 1, v.z + C * f, (R() - .5), 3.4, (R() - .5), 8, 1.2, 6, .085, .08, .076, .55, { drag: .2, spin: .3 }); }
      if (near && k > .5 && R() < dt * 12) { const f = (R() - .5) * L * .7; P.add(0, v.x + S * f, .1, v.z + C * f, (R() - .5) * 2, 2 + R() * 3, (R() - .5) * 2, 1.1, .3, 1.7, .75, .8, .82, .5, { g: 7, drag: .7, fl: 0 }); } if (k >= 1) { this.scene.remove(s); v.done = 1; }
    } this.going = this.going.filter(v => !v.done); W?.flush(dt);
  },
  blast(x, z, L, hd, n) { for (let i = 0; i < n; i++) { const f = (R() - .5) * L * .7, a = x + Math.sin(hd) * f, b = z + Math.cos(hd) * f; this.queue.push({ t: this.time + i * (.25 + R() * .5), f: () => this.explode(a, b, 6 + R() * 4, { y: 3 + R() * 2 }) }); } },
  sink(u) {
    if (u.boat) { const v = this.crafts.get(u.id); this.crafts.delete(u.id); const w = this.vis.get(u.id); if (w) { this.scene.remove(w.root); this.vis.delete(u.id); } this.explode(u.x, u.z, 5.5, { y: .8 }); if (v) { v.x = u.x; v.z = u.z; v.L = v.M.L; v.t = 0; v.S = 9; v.M.F ||= 1.4; this.going.push(v); } return; }
    const v = this.ships.get(u.id); this.ships.delete(u.id); if (!v) return; v.x = v.root.position.x; v.z = v.root.position.z; v.L = u.d.len; v.t = 0; v.big = !u.d.light; v.S = u.d.light ? 9 : 26; this.going.push(v); this.blast(v.x, v.z, v.L, v.hd, u.d.light ? 2 : 6); this.sfx('groan', v.x, v.z, 1);
  },
  splash(x, z, S) { // a shell or torpedo in the water: tall column, falling curtain, ring of foam
    const P = this.parts, far = this.far(x, z) ? .4 : 1, q = Math.sqrt(S); P.add(8, x, .05, z, 0, 0, 0, 4.1 * q, 11 * S + 2.5, 11 * S + 2.5, .74, .79, .82, 1, { drag: 1, spin: 0 }); P.add(8, x + (R() - .5) * S * 1.6, .05, z + (R() - .5) * S * 1.6, 0, 0, 0, 3.2 * q, 7 * S + 1, 7 * S + 1, .74, .79, .82, .8, { drag: 1, spin: 0, delay: .09 });
    for (let i = 0; i < 14 * far; i++) { const a = R() * TAU, v = 7 + R() * 7; P.add(4, x, .3, z, Math.cos(a) * v * .45 * q, v * q, Math.sin(a) * v * .45 * q, 2.6, .07 * S + .04, .03, .6, .66, .7, .8, { g: 9.8, drag: .3, fl: 0 }); } for (let i = 0; i < 10 * far; i++) { const a = R() * TAU; P.add(0, x, .3, z, Math.cos(a) * 8 * q, 1.2, Math.sin(a) * 8 * q, 2 + R(), .6 * S, 2.3 * S, .8, .84, .86, .24, { drag: 2.2, g: 1 }); } P.add(5, x, .15, z, 0, 0, 0, 1.6, 1, 11 * S, .8, .85, .9, .7); this.water.wake?.add(x, z, 3.4 * S, 3.4 * S, R() * 7, 1, 1);
  },
  salvo(e) {
    const u = e.u; let x, y, z; if (u.d.bld) { const v = this.blds.get(u.id); if (!v) return; v.root.updateMatrixWorld(true); const m = v.M.muzzle, p = v.tur.localToWorld(new V3((e.side ? 1 : -1) * (v.M.pair || 0), m[1], m[2])); ({ x, y, z } = p); v.kick = 1; }
    else { const v = this.ships.get(u.id); if (!v || !v.guns.length) return; const n = v.guns.length, g = v.guns[n > 3 ? (e.tr * 2 + e.side) % n : e.tr % n]; v.root.updateMatrixWorld(true); const p = g.m.localToWorld(new V3(n > 3 ? 0 : (e.side ? .5 : -.5), g.t.h, g.t.m)); ({ x, y, z } = p); g.k = 1; } const big = e.W.big ? 1 : 0;
    if (e.side === 0 || Math.random() < .3) this.sfx('naval', x, z, 1.1); this.muzzle(x, y, z, e.hd, 3 + big, 1, 1);
  },

  // ---------------------------------------------------------------- parachutes
  chutes(e) { for (let i = 0; i < e.n; i++) this.drops.push({ x: e.x + (R() - .5) * 34, z: e.z + (R() - .5) * 34, h: 50 + R() * 10, t: -R() * 1.2, T: 5.2 + R(), team: e.team, hd: R() * 7, s: R() * 7 }); },
  canopy(nats, dt) {
    if (!this.drops.length && !this.chuteM?.count) return; if (!this.chuteM) { const k = new Kit(), n = 20, C = { c: '#b9b398', l: 'cloth', k: 1.4, r: .95, crease: 70 }; const prof = [[2.9, 0], [3.0, .25], [2.75, 1.0], [2.1, 1.75], [1.1, 2.2], [.2, 2.35]], o = lathe([...prof, [.2, 2.28], [1.05, 2.12], [2.0, 1.68], [2.64, .96], [2.88, .25], [2.86, .02]], n); k.add(o, C); for (let i = 0; i < n; i += 2) { const a = i / n * TAU; k.add(limb([Math.cos(a) * 2.9, .05, Math.sin(a) * 2.9], [Math.cos(a) * .12, -4.6, Math.sin(a) * .12], .012, .012, 3), { c: '#8a8570' }); } this.chuteM = new THREE.InstancedMesh(k.build(true), this.lmat, 60); this.chuteM.castShadow = this.chuteM.receiveShadow = true; this.chuteM.frustumCulled = false; this.scene.add(this.chuteM); }
    let n = 0; const M = this.chuteM; for (const c of this.drops) { c.t += dt; if (c.t < 0) continue; const g = Math.max(0, this.map.ground(c.x, c.z)), k = c.t / c.T, h = c.h * (1 - k); D3.rotation.set(0, c.hd, 0); if (k < 1) { const w = Math.sin(this.time * 1.3 + c.s) * .12, o = clamp(c.t * 2.2, .1, 1); const y = g + h; D3.rotation.set(w * .6, c.hd, w); D3.position.set(0, 4.6, 0).applyEuler(D3.rotation); D3.position.x += c.x; D3.position.y += y + 1.86; D3.position.z += c.z; D3.scale.set(.3 + .7 * o, 1, .3 + .7 * o); this.man('b_' + nats[c.team], null, c.x, y, c.z, c.hd, frame('chute', c.t + c.s), 0, 0, .5); } else { const q = clamp((c.t - c.T) * .7, 0, 1); D3.position.set(c.x + q * 2.6, g + lerp(5, .04, q), c.z + 1.4 * q); D3.scale.set(1, lerp(.8, .07, q), 1); } if (n < 60) { D3.updateMatrix(); M.setMatrixAt(n++, D3.matrix); } } D3.rotation.set(0, 0, 0); D3.scale.setScalar(1); M.count = n; M.visible = n > 0; M.instanceMatrix.needsUpdate = true; this.drops = this.drops.filter(c => c.t < c.T + 34);
  },

  // ---------------------------------------------------------------- aircraft
  bomb(x, y, z, vy, vz, life, g, size) { // a finned general-purpose bomb, nose following its fall
    this.bombG ||= (() => { const k = new Kit(), c = '#4b5038'; k.add(rot(lathe([[.01, .78], [.09, .72], [.19, .5], [.23, .2], [.23, -.2], [.16, -.55], [.07, -.8], [.01, -.82]], 16), Math.PI / 2, 0, 0), { c, r: .8 }); k.add(rot(cyl(.232, .232, .05, 16), Math.PI / 2, 0, 0), { c: '#b08a34', r: .8 }); for (let i = 0; i < 4; i++) k.add(rot(box(.02, .26, .42, .004, 0, .2, -.72), 0, 0, i * Math.PI / 2 + .78), { c, r: .8 }); return k.build(true); })();
    const m = new THREE.Mesh(this.bombG, this.vmat); m.castShadow = true; m.scale.setScalar(size); m.position.set(x, y, z); this.scene.add(m); (this.bombs ||= []).push({ m, vy, vz, g, life });
  },
  fly(dt) {
    if (this.bombs?.length) this.bombs = this.bombs.filter(b => { b.life -= dt; b.vy -= b.g * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt; b.m.rotation.set(Math.atan2(-b.vy, Math.abs(b.vz)), b.vz > 0 ? 0 : Math.PI, 0, 'YXZ'); if (b.life > 0) return true; this.scene.remove(b.m); return false; });
    const m = this.map, P = this.parts; for (const p of this.planes) {
      p.t += dt; const e = p.e, big = e.k === 'bombers' || e.k === 'paras', s = (p.t - e.tin) * p.v, r = p.root; if (!p.fall) {
        const low = { strike: 30, recon: 62, bombers: 96, paras: 66 }[e.k], h = low + Math.min(90, (s / 26) ** 2 * (e.k === 'strike' ? 1 : .15)); r.position.set(e.x + Math.sin(s * .004) * 6, Math.max(0, m.hAt(clamp(e.x, -300, 300), clamp(e.z, -300, 300))) + h, e.z + e.dir * s); const sl = e.k === 'strike' ? clamp(s / 26 / 13 * 2, -.7, .7) : 0; r.rotation.set(-sl, e.dir > 0 ? 0 : Math.PI, Math.sin(p.t * .7) * (big ? .04 : .1), 'YXZ');
        if (e.k === 'strike' && !p.drop && p.t > e.tin - .95 && !e.shot) { p.drop = 1; for (const k of [0, 1]) this.bomb(e.x + k * 3 - 1.5, r.position.y - 1, r.position.z, -4, e.dir * p.v * .9, .95 + k * .28, 20, 1); }
        if (e.k === 'bombers' && !e.shot && p.t > e.tin - 1.5 && (p.n || 0) < 6 && p.t > e.tin - 1.5 + (p.n || 0) * .2) { p.n = (p.n || 0) + 1; this.bomb(r.position.x + (p.n % 2 ? .5 : -.5), r.position.y - 1.6, r.position.z, -28, e.dir * p.v * .6, 1.6, 40, 1.25); }
        if (e.shot && p.t > 1.2 && R() < dt * 9) { const x = r.position.x + (R() - .5) * 26, y = r.position.y + (R() - .5) * 16, z = r.position.z + (R() - .5) * 30; P.add(3, x, y, z, 0, 0, 0, .1, 3, 4, 1, .7, .4, 1, { heat: 9 }); for (let i = 0; i < 4; i++) P.add(0, x, y, z, (R() - .5) * 5, (R() - .5) * 5, (R() - .5) * 5, 3.5, .8, 3, .07, .07, .07, .75, { drag: 2 }); this.sfx('flak', x, z, .6); }
      } else { const f = p.fall; f.t += dt; f.vy -= 13 * dt; r.position.x += f.vx * dt; r.position.y += f.vy * dt; r.position.z += e.dir * p.v * .92 * dt; r.rotation.x = Math.min(.9, r.rotation.x + dt * .3); r.rotation.z += f.w * dt; p.U.uBurn.value = Math.min(.8, f.t); for (let i = 0; i < 2; i++) { P.add(1, r.position.x, r.position.y, r.position.z - e.dir * R() * 3, 0, 1, 0, .6, .8, 1.8, .1, .09, .08, .9, { heat: 1.3, drag: 1 }); P.add(0, r.position.x, r.position.y, r.position.z - e.dir * R() * 3, 0, .6, 0, 5, 1, 4, .08, .075, .07, .6, { drag: .3 }); } const x = r.position.x, z = r.position.z, g = Math.max(0, m.ground(clamp(x, -319, 319), clamp(z, -319, 319))); if (r.position.y < g + .5) { const wet = shore(x, z) < 0; this.explode(x, z, 8, wet ? { wet: 1 } : {}); if (!wet) { this.fires.push({ x, y: g + .8, z, t: 0, dur: 60, k: 1.2 }); for (let i = 0; i < 16; i++) P.chunk(x, g + 1, z, (R() - .5) * 18, 4 + R() * 10, e.dir * R() * 16, .2 + R() * .5, '#4a4c46'); } this.scene.remove(r); p.done = 1; } }
      if (p.t > e.tin + 9) { this.scene.remove(r); p.done = 1; }
    } this.planes = this.planes.filter(p => !p.done);
  },

  // events that belong to this file; returns true when handled
  event(e, sim) {
    const m = this.map; switch (e.t) {
      case 'raise': if (e.u.prog < 1) this.sfx('build', e.u.x, e.u.z, .7); return true;
      case 'built': { const b = e.u.b; this.sfx('ready', b.x, b.z, .9); for (let i = 0; i < 16; i++) { const a = R() * TAU; this.parts.add(0, b.x + Math.cos(a) * b.w * .5, b.y + .3, b.z + Math.sin(a) * b.d * .5, Math.cos(a) * 3, .7, Math.sin(a) * 3, 2.2, .6, 2.6, .45, .4, .32, .35, { drag: 2 }); } return true; }
      case 'laid': this.piece(e.o); return true;
      case 'ground': this.terrain.dig(e); return true;
      case 'mine': { const o = e.m; if (o.im) { o.im.m.setMatrixAt(o.im.i, NONE); o.im.m.instanceMatrix.needsUpdate = true; } if (e.found) this.sfx('click', o.x, o.z, .6); return true; }
      case 'collapse': this.razed(e.u); return true;
      case 'salvo': this.salvo(e); return true;
      case 'torp': this.splash(e.T.x, e.T.z, .55); this.sfx('torp', e.T.x, e.T.z, .8); return true;
      case 'torphit': { this.splash(e.x, e.z, 2.5); this.explode(e.x, e.z, 10, { y: 2 }); this.queue.push({ t: this.time + .3, f: () => this.splash(e.x + 3, e.z + 2, 1.8) }); return true; }
      case 'torpend': this.splash(e.T.x, e.T.z, .8); return true;
      case 'sunk': this.sink(e.u); return true;
      case 'board': this.splash(e.u.x, e.u.z, .6); return true;
      case 'ashore': { const v = this.crafts.get(e.u.id); this.sfx('ramp', e.x, e.z, .9); if (v) { this.crafts.delete(e.u.id); v.root.position.set(e.x, .1, e.z); v.tur.rotation.x = 1.82; this.beached.push(v); if (this.beached.length > 11) this.scene.remove(this.beached.shift().root); } return true; }
      case 'chutes': this.chutes(e); return true;
      case 'plane': { const nat = sim.nats[e.team], big = e.k === 'bombers' || e.k === 'paras', p = this.mesh((big ? 'pm:' : 'pl:') + nat, nat, { dust: 0, ...planeLook(nat) }), k = big ? 1.9 : 1; for (const q of p.M.props) { const d = new THREE.Mesh(this.discG ||= new THREE.CircleGeometry(1, 40), this.discM ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: G.uTime }, vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float t; varying vec2 p; void main(){ float r=length(p),a=atan(p.y,p.x); float s=pow(.5+.5*cos(a*3.-t*23.),4.); gl_FragColor=vec4(mix(vec3(.02),vec3(.25,.2,.06),smoothstep(.9,.93,r)),(.10+.22*s)*smoothstep(1.,.97,r)); }' })); d.position.set(q[0], q[1], q[2]); d.scale.setScalar(q[3]); d.renderOrder = 4; p.root.add(d); } this.scene.add(p.root); this.planes.push({ ...p, e, t: 0, v: k > 1 ? 74 : 92 }); this.sfx('plane', e.x, e.z, k > 1 ? 1.2 : 1); return true; }
      case 'shotdown': { const p = this.planes.find(p => p.e.team === e.team && p.e.shot && !p.fall); if (p) { p.fall = { t: 0, vx: (R() - .5) * 18, vy: -2, w: (R() < .5 ? 1 : -1) * (1.2 + R() * 2) }; this.explode(p.root.position.x, p.root.position.z, 5, { y: p.root.position.y - m.ground(clamp(p.root.position.x, -319, 319), clamp(p.root.position.z, -319, 319)) }); } return true; }
      case 'boom': if (e.wet) { const h = sim.units.find(u => (u.alive || sim.t - u.hitT < .1) && (u.d.ship || u.afloat) && dist(u.x, u.z, e.x, e.z) < u.d.len && sim.hullDist(u, e.x, e.z) < 1); if (h) { this.explode(e.x, e.z, Math.max(4, e.r * .85), { y: h.d.light ? 1 : 3.4 }); this.sparks(e.x, 4, e.z, R() * 7, 16, 22); return true; } this.sfx('splash', e.x, e.z, clamp(e.r / 6, .4, 1.3)); this.splash(e.x, e.z, clamp(e.r / 5, .5, 2.4)); return true; } return false;
      case 'site': case 'tech': case 'arrive': return true;
    }
    return false;
  },
};
