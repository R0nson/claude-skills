// A small modelling kit: shapes are triangle soups, merged into one mesh with colour, surface layer and animation data per vertex.
import * as THREE from 'three';
import { TAU, clamp } from '../util.js';
import { patch, std, depthMat, layers } from './shared.js';
import { VOX } from './vox.js';

const quad = (o, a, b, c, d) => o.push(...a, ...b, ...c, ...a, ...c, ...d), tri = (o, a, b, c) => o.push(...a, ...b, ...c);
// connect rings of equal length; flat caps at both ends
export function loft(rings, caps = true, closed = true) {
  const o = [], n = rings[0].length; for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n; quad(o, rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]); }
  if (caps) { const cap = (R, f) => { const c = [0, 1, 2].map(k => R.reduce((s, p) => s + p[k], 0) / n); for (let i = 0; i < n; i++) { const j = (i + 1) % n; f ? tri(o, c, R[j], R[i]) : tri(o, c, R[i], R[j]); } }; cap(rings[0], true); cap(rings[rings.length - 1], false); } return o;
}
const inset = (P, b) => { const cz = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length; return P.map(([z, y]) => { const dz = z - cz, dy = y - cy, l = Math.hypot(dz, dy) || 1, k = Math.max(0, 1 - b * 1.3 / l); return [cz + dz * k, cy + dy * k]; }); };
// side profile [[z,y]...] (counter-clockwise seen from +x) extruded across x; w may depend on (z,y)
export function prism(P, w, b = .03) { const W = typeof w === 'function' ? w : () => w / 2, I = inset(P, b), R = (Q, s, d) => Q.map(([z, y], i) => [s * (W(...P[i]) - d), y, z]); return fix(loft([R(I, -1, 0), R(P, -1, b), R(P, 1, b), R(I, 1, 0)])); }
export function box(w, h, d, b = .02, x = 0, y = 0, z = 0) { return move(prism([[-d / 2, -h / 2], [d / 2, -h / 2], [d / 2, h / 2], [-d / 2, h / 2]], w, Math.min(b, w / 3, h / 3, d / 3)), x, y, z); }
export function cyl(r0, r1, h, n = 12, axis = 'y', b = 0) { const R = (r, y) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * TAU) * r, y, -Math.sin(i / n * TAU) * r]); let o = fix(loft(b ? [R(r0 - b, -h / 2), R(r0, -h / 2 + b), R(r1, h / 2 - b), R(r1 - b, h / 2)] : [R(r0, -h / 2), R(r1, h / 2)])); if (axis === 'x') o = rot(o, 0, 0, -Math.PI / 2); if (axis === 'z') o = rot(o, Math.PI / 2, 0, 0); return o; }
export function lathe(P, n = 16) { return fix(loft(P.map(([r, y]) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * TAU) * r, y, -Math.sin(i / n * TAU) * r])), true)); }
export function ell(rx, ry, rz, n = 12, m = 8) { const o = lathe(Array.from({ length: m + 1 }, (_, i) => { const a = -Math.PI / 2 + i / m * Math.PI; return [Math.max(.001, Math.cos(a)), Math.sin(a)]; }), n); return scale(o, rx, ry, rz); }
export function limb(a, b, r0, r1, n = 8) { const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = v.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), m = new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1)); return xf(lathe([[.01, -r0 * .8], [r0 * .7, -r0 * .5], [r0, 0], [r1, L], [r1 * .7, L + r1 * .5], [.01, L + r1 * .8]], n), m); }
export const xf = (o, m) => { const v = new THREE.Vector3(), r = new Array(o.length); for (let i = 0; i < o.length; i += 3) { v.set(o[i], o[i + 1], o[i + 2]).applyMatrix4(m); r[i] = v.x; r[i + 1] = v.y; r[i + 2] = v.z; } return r; };
export const move = (o, x, y, z) => { for (let i = 0; i < o.length; i += 3) { o[i] += x; o[i + 1] += y; o[i + 2] += z; } return o; };
export const scale = (o, x, y, z) => { for (let i = 0; i < o.length; i += 3) { o[i] *= x; o[i + 1] *= y; o[i + 2] *= z; } return x * y * z < 0 ? flipT(o) : o; };
// a filled sandbag lying along x: slumped, flat where it is loaded, pinched and tied at both ends
export function sack(R, L = .66, W = .35, H = .235) {
  const o = [], n = 8, S = [-1, -.93, -.72, -.25, .3, .74, .94, 1], b1 = R() * 6, b2 = R() * 6, sag = .85 + R() * .2, ring = S.map((t, i) => { const e = i === 0 || i === 7 ? .32 : i === 1 || i === 6 ? .62 : i === 2 || i === 5 ? .97 : 1.03, h = i === 0 || i === 7 ? .16 : i === 1 || i === 6 ? .5 : i === 2 || i === 5 ? .95 : sag; return Array.from({ length: n }, (_, k) => { const a = (k + .5) / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = 1 + .05 * Math.sin(a * 2 + b1 + t * 3) + .035 * Math.sin(a * 3 + b2 - t * 5); return [t * L / 2 + (Math.abs(t) === 1 ? .012 * Math.sin(a * 3 + b1) : 0), Math.sign(s) * Math.pow(Math.abs(s), .62) * H / 2 * h * q - (Math.abs(t) > .9 ? .025 : 0), Math.sign(c) * Math.pow(Math.abs(c), .7) * W / 2 * e * q]; }); });
  for (let i = 0; i < 7; i++) for (let k = 0; k < n; k++) { const a = ring[i][k], b = ring[i][(k + 1) % n], c = ring[i + 1][(k + 1) % n], d = ring[i + 1][k]; o.push(...a, ...c, ...b, ...a, ...d, ...c); }
  for (let k = 1; k < n - 1; k++) { o.push(...ring[0][0], ...ring[0][k], ...ring[0][k + 1]); o.push(...ring[7][0], ...ring[7][k + 1], ...ring[7][k]); } return o;
}
export const rot = (o, x, y, z) => xf(o, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, 'YXZ')));
const flipT = o => { for (let i = 0; i < o.length; i += 9) for (let k = 0; k < 3; k++) { const t = o[i + 3 + k]; o[i + 3 + k] = o[i + 6 + k]; o[i + 6 + k] = t; } return o; };
export const mirror = o => flipT(scale3(o)); const scale3 = o => { const r = o.slice(); for (let i = 0; i < r.length; i += 3) r[i] = -r[i]; return r; };
export function fix(o) { let v = 0; for (let i = 0; i < o.length; i += 9) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = o.slice(i, i + 9); v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx); } return v < 0 ? flipT(o) : o; } // make winding face outward

const cA = new THREE.Color();
const spot = (x, y, z) => { x = Math.round(x * 1500); y = Math.round(y * 1500); z = Math.round(z * 1500); return Math.abs(x) < 65536 && Math.abs(y) < 65536 && Math.abs(z) < 262144 ? ((x + 65536) * 131072 + y + 65536) * 524288 + z + 262144 : x + ',' + y + ',' + z; };
export class Kit {
  // `men` lists crew places: [x, y, z, pose], filled with real soldiers when the model is drawn
  man(x, y, z, pose = 'sit') { (this.men ||= []).push([x, y, z, pose]); return this; }
  constructor() { this.P = []; this.N = []; this.C = []; this.S = []; this.K = []; this.V = []; }
  // o: c colour, l layer, k tile scale, m metal, r rough, crease degrees, f animation flag, p pivot/tangent (or function)
  add(tris, { c = '#777', l = 'metal', k = .5, m = 0, r = .7, crease = 38, f = 0, p = null } = {}) {
    if (Array.isArray(tris[0])) { for (const t of tris) this.add(t, { c, l, k, m, r, crease, f, p }); return this; }
    const n = tris.length / 3, cos = Math.cos(crease * Math.PI / 180), F = new Float32Array(n * 3), map = new Map(), key = new Array(n);
    for (let i = 0; i < n; i += 3) { const q = i * 3, ux = tris[q + 3] - tris[q], uy = tris[q + 4] - tris[q + 1], uz = tris[q + 5] - tris[q + 2], vx = tris[q + 6] - tris[q], vy = tris[q + 7] - tris[q + 1], vz = tris[q + 8] - tris[q + 2]; const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (let k2 = 0; k2 < 3; k2++) { const w = i + k2; F[w * 3] = x; F[w * 3 + 1] = y; F[w * 3 + 2] = z; const s = spot(tris[w * 3], tris[w * 3 + 1], tris[w * 3 + 2]); key[w] = s; let a = map.get(s); a ? a.push(w) : map.set(s, [w]); } }
    cA.set(c); const L = layers[l]; for (let i = 0; i < n; i++) {
      const ax = F[i * 3], ay = F[i * 3 + 1], az = F[i * 3 + 2], al = Math.hypot(ax, ay, az); if (al < 1e-10) { /* sliver */ } let x = 0, y = 0, z = 0; for (const j of map.get(key[i])) { const bx = F[j * 3], by = F[j * 3 + 1], bz = F[j * 3 + 2], bl = Math.hypot(bx, by, bz); if (bl > 1e-10 && (j === i || (ax * bx + ay * by + az * bz) / (al * bl || 1) > cos)) { x += bx; y += by; z += bz; } } const h = Math.hypot(x, y, z) || 1;
      this.P.push(tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]); this.N.push(x / h, y / h, z / h); this.C.push(cA.r, cA.g, cA.b); this.S.push(L, k, m, r); this.K.push(f); const pv = typeof p === 'function' ? p(tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]) : p; this.V.push(...(pv || [0, 0, 0]));
    } return this;
  }
  merge(o, x = 0, y = 0, z = 0, a = 0, tip = 0) { // fold another kit in, tipped, turned by `a` and moved
    const c = Math.cos(a), s = Math.sin(a), ct = Math.cos(tip), st = Math.sin(tip), T = (A, out, t) => { for (let i = 0; i < A.length; i += 3) { const Y = A[i + 1] * ct - A[i + 2] * st, Z = A[i + 1] * st + A[i + 2] * ct; out.push(A[i] * c + Z * s + (t ? x : 0), Y + (t ? y : 0), -A[i] * s + Z * c + (t ? z : 0)); } }; T(o.P, this.P, 1); T(o.N, this.N, 0); for (const k of ['C', 'S', 'K', 'V']) for (const v of o[k]) this[k].push(v); return this;
  }
  build(anim = true) {
    const n = this.P.length / 3, idx = new Array(n), keep = []; const { P, N, C, S, K, V } = this; let bits = 10; while (1 << bits < n * 2) bits++; const T = new Int32Array(1 << bits).fill(-1), mask = T.length - 1, Q = new Int32Array(n * 10);
    for (let i = 0; i < n; i++) { const q = i * 10; let h = 7; for (let k = 0; k < 3; k++) { Q[q + k] = P[i * 3 + k] * 2000; Q[q + 3 + k] = N[i * 3 + k] * 60; } Q[q + 6] = C[i * 3] * 255; Q[q + 7] = C[i * 3 + 1] * 255; Q[q + 8] = S[i * 4]; Q[q + 9] = K[i] * 64; for (let k = 0; k < 10; k++) h = Math.imul(h ^ Q[q + k], 0x9E3779B1) ^ h >>> 13; h &= mask; for (;;) { const j = T[h]; if (j < 0) { T[h] = keep.length; idx[i] = keep.length; keep.push(i); break; } const e = keep[j] * 10; let k = 0; while (k < 10 && Q[e + k] === Q[q + k]) k++; if (k === 10) { idx[i] = j; break; } h = h + 1 & mask; } }
    const g = new THREE.BufferGeometry(), A = (src, w) => { const a = new Float32Array(keep.length * w); keep.forEach((i, j) => { for (let k = 0; k < w; k++) a[j * w + k] = src[i * w + k]; }); return new THREE.BufferAttribute(a, w); };
    g.setAttribute('position', A(P, 3)); g.setAttribute('normal', A(N, 3)); g.setAttribute('color', A(C, 3)); g.setAttribute('aS', A(S, 4)); if (anim) { g.setAttribute('aK', A(K, 1)); g.setAttribute('aV', A(V, 3)); } g.setIndex(idx); g.computeBoundingSphere(); return g;
  }
}

// Shared look for everything built with the kit: object-space surface detail, relief, dust and burning.
const KV = `attribute vec4 aS; attribute float aK; attribute vec3 aV;
#ifdef KIT_MANY
attribute vec4 iQ,iK; attribute vec3 iC; varying vec4 vI; varying vec3 vIC;
#define uRoll iQ.xy
#else
uniform vec2 uRoll;
#endif
 varying vec4 vS; varying vec3 vOP,vON,vBP; varying mat3 vNM; varying float vKK;
void gear(inout vec3 p,inout vec3 n){ if(aK<.5)return; float r=p.x>0.?uRoll.x:uRoll.y; if(aK<1.5){float a=r/max(aV.x,.05),c=cos(a),s=sin(a);vec2 q=p.yz-aV.yz;p.yz=aV.yz+vec2(c*q.x-s*q.y,s*q.x+c*q.y);n.yz=vec2(c*n.y-s*n.z,s*n.y+c*n.z);} else if(aK<2.5){p+=aV*fract(r/.17)*.17;} }`;
const KVN = `#ifdef KIT_GEAR
 vec3 kp=position,kn=objectNormal; gear(kp,kn); objectNormal=kn;
#endif
 vON=normal; vOP=position; vBP=position; vS=aS; vKK=aK; mat3 nm3=normalMatrix;
#ifdef USE_INSTANCING
 nm3=normalMatrix*mat3(normalize(instanceMatrix[0].xyz),normalize(instanceMatrix[1].xyz),normalize(instanceMatrix[2].xyz));
 #ifdef KIT_MANY
 vOP+=vec3(iK.z,0.,iK.w)*7.; vI=vec4(iQ.zw,iK.xy); vIC=iC;
 #else
 vOP+=vec3(fract(instanceMatrix[3].x*.37),0.,fract(instanceMatrix[3].z*.41))*7.;
 #endif
#endif
 vNM=nm3;`;
// Ship plating worked out from the hull's own measurements (strakes, staggered butts, frames, rivets, weeping rust), so no plate is a copy of another. uSeed tells sister ships apart.
const SHELL = /* glsl */`
uniform float uSeed;
float hh(float n){ return fract(sin(n*12.9898+uSeed*4.137)*43758.5453); }
float hh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uSeed*4.137)*43758.5453); }
vec4 nz(vec2 p){ vec4 a=texture2D(tNoise,p),b=texture2D(tNoise,mat2(.7986,.6018,-.6018,.7986)*p*.6137+uSeed*.173+.41); return clamp((a+b-1.)*.78+.5,0.,1.); } // two turned layers: the pair only meets again far outside the model
void free2(float L,vec2 st,out vec4 c,out vec4 n){ // a scan laid at shifting offsets, so its tile never shows
 float k=nz(st*.043).r*9.,i=floor(k),f=smoothstep(.3,.7,fract(k)); vec2 a=sin(vec2(3.,7.)*i)*4.,b=sin(vec2(3.,7.)*(i+1.))*4.,dx=dFdx(st),dy=dFdy(st);
 c=mix(textureGrad(tSurf,vec3(st+a,L),dx,dy),textureGrad(tSurf,vec3(st+b,L),dx,dy),f); n=mix(textureGrad(tSurfN,vec3(st+a,L),dx,dy),textureGrad(tSurfN,vec3(st+b,L),dx,dy),f); }
float ln(float d,float w,float f){ return smoothstep(w+f,max(w-f,0.),d)*min(1.,2.*w/max(f,1e-5)); }
float weep(vec2 q,float w,float s,float sh,float f){ float i=floor(q.x/w),g=hh(i+s),cx=(i+.2+.6*hh(i+s+3.1))*w,tp=(floor(hh(i+s+5.7)*7.)+.04)*sh,d=tp-q.y,ln=mix(.25,2.1,pow(hh(i+s+9.3),2.)),wd=mix(.012,.055,hh(i+s+1.7))*(1.+d*.5); return step(g,.62)*step(0.,d)*exp(-d/ln*2.4)*smoothstep(wd+f,wd*.15,abs(q.x-cx+(texture2D(tNoise,vec2(q.y*.21,i*.37)).r-.5)*.12*d))*min(1.,wd/max(f,1e-4)); }
// col: tint of the paint. dn: tilt. ro: roughness. ru: rust. gr: grime
void shell(vec2 uv,vec3 on,vec3 p,out vec3 col,out vec2 dn,out float ro,out float ru,out float gr){
 bool dk=abs(on.y)>.7; vec2 q=dk?vec2(p.z,p.x+9.):vec2(uv.x,uv.y+3.); float sd=dk?0.:p.x>0.?31.:67.; vec2 fw=fwidth(q); fw=min(fw,vec2(.5)); vec4 w0=nz(q*.031+sd*.1),w1=nz(q*.17+sd*.13),w2=nz(q*.9);
 float sh=dk?.94:.63,r=floor(q.y/sh)+sd,y=mod(q.y,sh),len=mix(1.9,3.9,hh(r)),x=q.x+hh(r+9.)*40.,c=floor(x/len); x-=c*len; float id=hh(vec2(c,r)),id2=hh(vec2(c+.5,r+7.)),ex=min(x,len-x),ey=min(y,sh-y);
 float sm=ln(ey,.007,fw.y),bt=ln(ex,.006,fw.x); dn=vec2(0.);
 float fr=.305,fd=smoothstep(.45,.15,fw.x/fr),am=(.05+.17*id2*id2+.12*w1.r)*(dk?.45:1.)*smoothstep(0.,.12,ex); dn.x+=sin(q.x/fr*6.2832)*am*fd*sin(y/sh*3.1416); dn.y+=cos(y/sh*3.1416)*am*.55*(.5+.5*cos(q.x/fr*6.2832))*fd; // plating hollowed between the frames
 dn.y+=(y<sh*.5?-1.:1.)*exp(-ey/(.011+fw.y))*.34*min(1.,.02/max(fw.y,1e-4)); dn.x+=(x<len*.5?-1.:1.)*exp(-ex/(.009+fw.x))*.22*min(1.,.016/max(fw.x,1e-4));
 float rf=smoothstep(.022,.008,max(fw.x,fw.y)); if(rf>0.){ vec2 a=vec2((fract(q.x/.052)-.5)*.052,ey-.03),b=vec2(ex-.026,(fract(q.y/.052)-.5)*.052); if(dot(b,b)<dot(a,a)) a=b; float e=length(a); dn+=a/.011*smoothstep(.0125,.008,e)*.55*rf; }
 float t=1.+(id-.5)*.17+(w0.r-.5)*.62+(w1.g-.5)*.30+(w2.r-.5)*.14; if(id2>.9) t*=1.13; if(id2<.07) t*=.87; col=t*mix(vec3(1.05,1.,.93),vec3(.95,1.,1.05),clamp(w0.g*1.3-.15+(id2-.5)*.3,0.,1.)); col*=1.-.42*max(sm,bt*.8);
 ro=1.+(w1.b-.5)*.35+(id-.5)*.22+(w0.b-.5)*.3; ru=0.; gr=max(sm,bt)*.35*w1.r;
 if(!dk){ vec2 g=vec2(q.x+sd*13.,q.y); ru=max(weep(g,.83,sd,sh,fw.x),weep(g+vec2(.4,0.),1.97,sd+40.,sh,fw.x))*(.5+1.1*w0.b); ru=max(ru,max(sm,bt)*smoothstep(.52,.72,w1.b+w2.g*.2)*.8); gr=max(gr,smoothstep(.5,.72,nz(vec2(q.x*.42+sd,q.y*.035)).g)*.5); }
 else { gr=max(gr,smoothstep(.55,.8,w1.r)*.4); ru=smoothstep(.70,.86,w1.b*.7+w2.b*.4)*.6; }
 if(!dk&&p.y<1.7){ float wy=p.y+(w1.r-.5)*.5+(w2.g-.5)*.16; gr=max(gr,smoothstep(.95,.28,wy)*.72); float lt=smoothstep(.16,.02,abs(wy-.98))*smoothstep(.35,.65,w1.g); col=mix(col,col*1.18+.05,lt*.45); ru=max(ru,smoothstep(.70,.86,w2.b*.5+w1.b*.5+smoothstep(.9,.35,wy)*.22)*.85); } // weed, salt and rust at the waterline
}
// laid deck: narrow planks along the ship with staggered butts and tarred seams
void laid(vec3 p,out vec3 col,out vec2 dn,out float ro,out float gr){ vec2 q=vec2(p.x+9.,p.z); vec2 fw=min(fwidth(q),vec2(.5)); float w=.118,r=floor(q.x/w),x=mod(q.x,w),len=mix(1.5,2.9,hh(r)),z=q.y+hh(r+5.)*30.,c=floor(z/len); z-=c*len; float id=hh(vec2(r,c)),ex=min(x,w-x),ez=min(z,len-z),near=min(1.,.03/max(fw.x,1e-4)); vec4 w0=nz(q*.05),w1=nz(vec2(q.x*2.6+id*7.,q.y*.31+id*3.)),w2=nz(q*.27);
 float sm=max(ln(ex,.006,fw.x),ln(ez,.005,fw.y)); float t=1.+(id-.5)*.42*max(near,.25)+(w1.r-.5)*.5*near+(w0.r-.5)*.55+(w2.g-.5)*.3; col=t*mix(vec3(1.06,1.,.90),vec3(.94,1.,1.06),clamp(hh(vec2(c+2.,r))*.6+w2.r*.4,0.,1.)); col*=1.-.72*sm; dn=vec2((x<w*.5?-1.:1.)*exp(-ex/(.008+fw.x))*.4*near,(w1.g-.5)*.12); ro=1.+(w1.b-.5)*.3; gr=smoothstep(.52,.8,w2.b*.6+w0.g*.5)*.55; }
`;
export function kitMat({ gear = false, many = false, uniforms = {}, camo = 0, extra = '', side, defines = '', vpos = '', vpars = '', light = '', vnor = KVN, color2 = '' } = {}) {
  const U = { uRoll: { value: new THREE.Vector2() }, uBurn: { value: 0 }, uDust: { value: gear ? .55 : 0 }, uCamo: { value: camo }, uCam2: { value: new THREE.Color(.05, .06, .05) }, uHeat: { value: 0 }, uRise: { value: 1e5 }, uSeed: { value: 0 }, ...uniforms };
  const m = std({ vertexColors: true, side: side ?? THREE.FrontSide }); m.userData.u = U;
  patch(m, {
    uniforms: U, defines: (gear ? '#define KIT_GEAR\n' : '') + (many ? '#define KIT_MANY\n' : '') + defines, vpars: KV + vpars, vnor, vpos: (gear ? 'transformed=kp;' : '') + vpos,
    fpars: `varying vec4 vS; varying vec3 vOP,vON,vBP; varying mat3 vNM; varying float vKK;
#ifdef KIT_MANY
varying vec4 vI; varying vec3 vIC;
#define uBurn vI.x
#define uHeat vI.y
#define uDust vI.z
#define uCamo vI.w
#define uCam2 vIC
const float uRise=1e5;
#else
uniform float uBurn,uDust,uCamo,uHeat,uRise; uniform vec3 uCam2;
#endif
 vec4 kS; vec3 kN; float kA=1.,kR=1.,kM=0.;
` + SHELL + VOX, color: `if(vOP.y>uRise) discard; { vec2 uv;vec3 t,b; vec3 on=normalize(vON); axisUV(vOP,on,uv,t,b); float L=mod(floor(vS.x+.5),64.),slot=floor((vS.x+.5)/64.); vec2 st=uv*vS.y; vec4 nm; bool sp=uSeed>0.&&(L==23.||L==16.&&abs(on.y)>.7); float ru=0.,gr=0.; if(sp){ vec3 sc; vec2 sn; float so; if(L==23.) shell(uv,on,vOP,sc,sn,so,ru,gr); else { laid(vOP,sc,sn,so,gr); } vec4 mc,mn; free2(L==23.?7.:16.,L==23.?uv*.55:vOP.zx*.21,mc,mn); float ma=L==23.?.45:.0; kS=vec4(.5*sqrt(max(sc,.05))*mix(vec3(1.),mc.rgb*2.,ma),clamp(.5*so*mix(1.,mc.a*2.,.5),0.,1.)); if(L==16.) sn=sn.yx; nm=vec4(.5+sn*.5+(mn.xy-.5)*.5*step(20.,L),.5,1.); } else if(L==7.||L==23.||L==18.||L==13.) free2(L,st,kS,nm); else { kS=texture(tSurf,vec3(st,L)); nm=texture(tSurfN,vec3(st,L)); }
 if(L==13.){ float fl=.35+.35*abs(on.y); kS.rgb=mix(kS.rgb,vec3(.5),fl); nm.xy=mix(nm.xy,vec2(.5),fl*.8); }
 vec3 c=diffuseColor.rgb; float rub=L==7.?smoothstep(.024,.013,max(c.r,max(c.g,c.b)))*step(.85,vS.w):0.; vec4 wn=texture2D(tNoise,vOP.xz*.11+vOP.y*.07); vec4 wf=nz(uv*.63+.37); vec2 vx=voxAO(vBP,on,slot); float edge=smoothstep(.47,.25,vx.y),cav=smoothstep(.66,.9,vx.y);
 if(L==4.){ float w=smoothstep(.50,.60,wn.b*.7+wn.r*.45+(nm.b-.5)*.2-.06+.25*smoothstep(1.4,.1,vOP.y+kH)); vec4 s2=texture(tSurf,vec3(uv*.31,12.)),n2=texture(tSurfN,vec3(uv*.31,12.)); kS=mix(kS,s2,w); nm=mix(nm,n2,w); }
 vec2 d=(nm.xy*2.-1.)*uNrm*(L==7.?.8:1.25); kN=normalize(on+t*d.x+b*d.y); float sh=1.+min(vKK,0.); kA=mix(1.,nm.a*vx.x*sh,uAO); kR=kS.a*2.;
 if(uCamo>5.5){ if(L==23.&&dot(c,vec3(1.))>.14){ float f; if(uCamo>6.5) f=smoothstep(.04,-.04,vOP.y-1.95); else { float sd=step(0.,vOP.x)*50.,z=vOP.z*.082+hh(sd)*3.,i=floor(z)+sd,q=fract(z)+(vOP.y-1.6)*(hh(i+2.)<.5?-1.:1.)*mix(.05,.13,hh(i+4.)); f=step(mix(.17,.42,hh(i+6.)),q)*step(q,mix(.62,.86,hh(i+8.))); float k=hh(i+11.); if(k>.55) f*=1.-step(mix(.45,.55,k),q)*step(q,mix(.52,.62,k)); } c=mix(c,uCam2,f*.92); } }
 else if(uCamo>4.5){ if(L==23.){ vec2 q=vOP.zx+wn.rg*.5; float n1=texture2D(tNoise,vec2(q.x*.075,q.y*.05+q.x*.03)+.2).r; c=mix(c,uCam2,smoothstep(.49,.515,n1)*smoothstep(-.05,.35,on.y)*.92); } }
 else if(uCamo>.5&&L==7.&&vKK<.5){ vec3 q=vOP+wn.rgb*.7; float sc=uCamo>2.5?.72:1.; float n1=texture2D(tNoise,(q.zx*.105+q.y*.09)*sc).r,n2=texture2D(tNoise,(q.xz*.09+q.y*.13)*sc+.45).g;
  vec3 g1=uCamo<1.5?vec3(.105,.115,.048):uCamo<2.5?vec3(.115,.135,.06):uCamo<3.5?vec3(.075,.10,.045):vec3(.075,.095,.045),g2=uCamo<2.5?vec3(.15,.062,.032):uCamo<3.5?vec3(.15,.085,.04):vec3(.19,.12,.055);
  c=mix(c,g1,smoothstep(.49,.55,n1)*.85); c=mix(c,g2,smoothstep(.55,.6,n2)*.8); if(uCamo>2.5&&uCamo<3.5) c=mix(c,vec3(.34,.25,.065),smoothstep(.014,.006,abs(n2-.46))*.8); if(uCamo>3.5) c=mix(c,vec3(.028,.03,.022),max(smoothstep(.013,.005,abs(n1-.52)),smoothstep(.013,.005,abs(n2-.575)))*.8); }
 bool glass=L==7.&&vS.w<.15; vec3 pc=c*tone(kS); float big=sp?.5:texture(tSurf,vec3(st*.19+.31,L)).g; pc*=(L==7.?.86:.7)+big*(L==7.?.28:.6); pc*=.82+wn.g*.36;
 if(L==7.||L==23.){ // paint: worn to primer and steel on the edges, rust below it, rain streaks down the sides, grime where nothing wipes it
  vec4 rs,rn; free2(18.,uv*.7,rs,rn); float rl=dot(rs.rgb,vec3(.33)); float on2=step(vKK,1.5)*(1.-rub); float ch=smoothstep(.74,.90,edge*.5+wf.g*.42+(rl-.4)*.5)*on2; float spot=smoothstep(.80,.90,wf.g+wn.b*.2+(rl-.45)*.35)*on2*.7; if(sp){ float cl=smoothstep(.58,.78,nz(vec2(uv.x*.13,uv.y*.31)+3.).b); spot*=cl; ch*=.15+.85*cl; }
  pc=mix(pc,vec3(.13,.066,.036)*tone(rs),max(ch*.75,spot)); float bare=smoothstep(.86,1.,edge*.62+wf.r*.45)*on2*step(.15,vS.w); pc=mix(pc,vec3(.21,.20,.185),bare*.7); kM=bare*.75; kR=mix(kR,mix(1.35,.7,bare),max(ch,bare)); pc=mix(pc,pc*1.35+.012,edge*.35);
  float run=(1.-rub)*smoothstep(.46,.78,nz(vec2(uv.x*1.1,uv.y*.07)).g)*(1.-abs(on.y))*(sp?.35:1.); pc=mix(pc,pc*vec3(.62,.53,.44),run*.5); }
 if(sp){ pc=mix(pc,vec3(.034,.033,.024)*(.7+wf.r*.6),gr*.62); pc=mix(pc,mix(vec3(.17,.075,.032),vec3(.085,.036,.02),wf.g)*(.6+.8*wf.b),clamp(ru,0.,1.)*.8); kR=mix(kR,1.3,max(gr*.5,ru)); }
 if(glass){ pc=c*(.7+wf.g*.5); kR=.7+wf.g*1.2; kN=on; }
 pc*=mix(1.,.55+.45*sh,uAO); pc=mix(pc,pc*.42+vec3(.016,.012,.008),cav*.75); kR=mix(kR,1.3,cav*.6);
 float low=smoothstep(1.35,.2,vOP.y+kH+wn.r*.7-.3)*uDust*(1.-.45*rub)*(vKK>.5?.8:1.); float topd=smoothstep(.6,1.,on.y)*uDust*.35; vec4 md=texture(tSurf,vec3(uv*.55,1.)); pc=mix(pc,vec3(.225,.175,.115)*tone(md),clamp(low*(.55+wf.g*.6)+topd*wf.g+cav*uDust*.45,0.,.88)); kR=mix(kR,1.4,clamp(low+topd,0.,1.));
 pc=mix(pc,(vec3(.022,.019,.017)+vec3(.10,.043,.018)*smoothstep(.5,.8,wf.g))*(.6+.6*tone(md).g),uBurn*(.72+.28*wn.r)); c=mix(c,pc,uNoise); diffuseColor.rgb=c; }
` + color2, surf: `roughnessFactor=clamp(vS.w*kR,.08,1.); metalnessFactor=max(vS.z,kM)*(1.-uBurn); roughnessFactor=mix(roughnessFactor,.95,uBurn);`,
    normal: 'normal=normalize(vNM*kN)*faceDirection;', light: light + `reflectedLight.indirectDiffuse*=kA; reflectedLight.indirectSpecular*=kA*kA; reflectedLight.directDiffuse*=mix(1.,kA,.3); reflectedLight.directSpecular*=mix(1.,kA,.7); totalEmissiveRadiance+=vec3(1.6,.36,.05)*uHeat*uBurn*smoothstep(.55,.8,texture2D(tNoise,vOP.xz*.5+vOP.y*.3+uTime*.02).r);` + extra
  });
  if (gear) m.userData.depth = () => depthMat({ uniforms: U, vpars: KV.replace('varying vec4 vS; varying vec3 vOP,vON,vBP; varying mat3 vNM; varying float vKK;', '').replace('attribute vec4 aS;', ''), vpos: 'vec3 dn=vec3(0.);gear(transformed,dn);' });
  return m;
}
