// Ground: chunked height mesh, baked field colours, and a live "state" texture that remembers craters, tracks and trampled crops.
import * as THREE from 'three';
import { SIZE, HALF, HS, HV, HC, parcel, baseH, shore, DEF } from '../map.js';
import { T as TH } from './theme.js';
import { Noise, clamp, lerp, smoothstep, hash2 } from '../util.js';
import { G, patch, std, COMMON } from './shared.js';

const N = new Noise(303), N2 = new Noise(77);
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function fieldAt(x, z, inner, map) { // colour + [road, tilled, wheat, grass]
  const COL = TH, p = parcel(x, z), n = N.fbm(x / 34, z / 34, 4), n2 = N2.fbm(x / 9, z / 9, 3), v = p.tint - .5; let c, road = 0, till = 0, wheat = 0, gr = 1;
  const lawn = mix(COL.grass, COL.dry, clamp(TH.dryK + n * .75 + v * .5 + n2 * .25)); const e = smoothstep(.8, 2.6, p.edge); const V = DEF.village, vil = inner && V ? smoothstep(6, -5, Math.max(Math.abs(x) - V[0], Math.abs(z) - V[1]) + n * 14 + n2 * 4) : 0;
  if (p.type === 0) { c = mix(COL.wheat, COL.dry, clamp(.18 + n * .5)); wheat = e; gr = 1 - e; } else if (p.type === 2) { c = mix(COL.soil, COL.mud, clamp(.4 + n)); till = e; gr = 1 - e; } else if (p.type === 3) { c = mix(COL.stubble, COL.dry, clamp(.2 + n * .7)); till = e * .35; gr = 1 - e * .75; } else if (p.type === 5) c = mix(COL.clover, COL.grass, clamp(.3 + n)); else c = lawn;
  c = mix(mix(lawn, c, e), lawn, vil); wheat *= 1 - vil; till *= 1 - vil; gr = lerp(gr, 1, vil); const q = .84 + n2 * .24 + v * .22; c = c.map(k => k * q);
  if (inner) { const rd = map.roadD(x, z); road = smoothstep(.7, -.7, rd + n2 * 1.1); const verge = smoothstep(3.4, .4, rd + n2); c = mix(c, COL.road, road); gr *= 1 - road; wheat *= 1 - smoothstep(4, 1, rd); c = mix(c, mix(COL.road, COL.grass, .5), verge * (1 - road) * .5); }
  const sh = shore(x, z), sea = DEF.sea, w = TH.beach, bank = sea ? smoothstep(w + 5, w - 4, sh + n2 * 3 + n * 6) : DEF.river ? smoothstep(6, 1.5, sh + n2 * 1.6) : 0;
  if (sea) { const t = .86 + n2 * .22 + n * .3, bed = smoothstep(-1, -9, sh); c = mix(c, mix(TH.sand.map(k => k * t), TH.bed, bed), bank); gr *= 1 - smoothstep(w + 6, w, sh + n2 * 3 + n * 6); wheat *= 1 - smoothstep(w + 16, w + 8, sh); till *= 1 - smoothstep(w + 14, w + 6, sh); road *= 1 - bank * .75; }
  else if (DEF.river) { c = mix(c, COL.mud, bank); gr *= 1 - smoothstep(3.2, 1.6, sh + n2); wheat *= 1 - smoothstep(14, 8, sh); }
  return [c, road, till, wheat, gr, p.ang, bank];
}
export async function makeTerrain(scene, renderer, map, q, progress) {
  const T = q.map, D = new Uint8Array(T * T * 4), M = new Uint8Array(T * T * 4), S8 = v => Math.round(Math.sqrt(clamp(v)) * 255); // gamma-2 storage keeps dark greens smooth
  for (let j = 0; j < T; j++) { for (let i = 0; i < T; i++) { const x = (i + .5) / T * SIZE - HALF, z = (j + .5) / T * SIZE - HALF, [c, r, t, w, g, a] = fieldAt(x, z, 1, map), o = (j * T + i) * 4; D[o] = S8(c[0]); D[o + 1] = S8(c[1]); D[o + 2] = S8(c[2]); D[o + 3] = a / Math.PI * 255; M[o] = r * 255; M[o + 1] = t * 255; M[o + 2] = w * 255; M[o + 3] = g * 255; } if (j % 64 === 0) await progress?.(j / T); }
  for (const b of map.buildings) { if (b.st) continue; const c = Math.cos(b.rot), s = Math.sin(b.rot), R = Math.hypot(b.w, b.d) / 2 + 5; for (let z = b.z - R; z < b.z + R; z += SIZE / T) for (let x = b.x - R; x < b.x + R; x += SIZE / T) { const dx = x - b.x, dz = z - b.z, d = Math.max(Math.abs(dx * c - dz * s) - b.w / 2, Math.abs(dx * s + dz * c) - b.d / 2) + N.at(x / 3, z / 3) * 1.4, k = smoothstep(4, .6, d), o = ((((z + HALF) / SIZE * T) | 0) * T + (((x + HALF) / SIZE * T) | 0)) * 4; if (k > 0) { for (let i = 0; i < 3; i++) D[o + i] = lerp(D[o + i], S8(TH.yard[i]), k * .8); M[o + 3] *= 1 - k; M[o + 2] *= 1 - k; M[o + 1] *= 1 - k; } } }
  const tex = (d, n, mip = true) => { const t = new THREE.DataTexture(d, n, n); t.magFilter = THREE.LinearFilter; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mip; t.anisotropy = 8; t.needsUpdate = true; return t; };
  G.tAlb.value = tex(D, T); G.tMask.value = tex(M, T);
  const OS = 2560, ON = 384, O = new Uint8Array(ON * ON * 4); for (let j = 0; j < ON; j++) for (let i = 0; i < ON; i++) { const x = ((i + .5) / ON - .5) * OS, z = ((j + .5) / ON - .5) * OS, [c, , , , , a] = fieldAt(x, z, 0), o = (j * ON + i) * 4, wd = smoothstep(.1, .25, N.fbm(x / 160, z / 160, 3)) * .7; const h = parcel(x, z).edge < 4 ? .55 : 1, sh = shore(x, z); for (let k = 0; k < 3; k++) O[o + k] = S8(lerp(c[k], TH.wood[k], wd * (sh > 14 ? TH.farK > .5 ? 1 : .35 : 0)) * h); O[o + 3] = a / Math.PI * 255; }
  const tOut = tex(O, ON);
  const F = new Uint16Array(HV * HV), hf = THREE.DataUtils.toHalfFloat, tH = new THREE.DataTexture(F, HV, HV, THREE.RedFormat, THREE.HalfFloatType); tH.magFilter = tH.minFilter = THREE.LinearFilter; G.tHeight.value = tH; const H = map.H; for (let i = 0; i < H.length; i++) F[i] = hf(H[i]); tH.needsUpdate = true;

  const mk = outer => patch(std({ roughness: .95 }), {
    uniforms: { tOut: { value: tOut }, uBed: { value: new THREE.Vector3(...TH.bed) }, uRock: { value: new THREE.Vector3(...TH.rock) }, uCliff: { value: TH.seaMap ? 1 : 0 } }, defines: (outer ? '#define OUTER\n' : '') + (q.state < 1100 ? '#define FAST\n' : ''),
    fpars: `uniform sampler2D tAlb,tMask,tState,tOut; uniform vec3 uBed,uRock; uniform float uCliff; uniform float uAO; vec3 gN; float gR,gA=1.; vec4 nrot(vec4 n){ vec2 d=n.xy*2.-1.; return vec4(vec2(.8*d.x-.6*d.y,.6*d.x+.8*d.y)*.5+.5,n.zw); }
 vec4 sq(sampler2D t,vec2 u){vec4 c=texture2D(t,u);c.rgb*=c.rgb;return c;}`,
    color: `{ vec2 p=vWP.xz; float dist=length(vWP-uCam); float nearK=smoothstep(260.,40.,dist);
#ifdef OUTER
 vec4 al=sq(tOut,p/2560.+.5); vec4 mk=vec4(0.,0.,0.,1.),st=vec4(0.);
#else
 vec2 uv=p/640.+.5; vec4 al=sq(tAlb,uv); vec4 mk=texture2D(tMask,uv),st=texture2D(tState,uv);
#endif
 vec4 nz=texture2D(tNoise,p/37.),nl=texture2D(tNoise,p/210.+.3); vec2 q=mat2(.8,.6,-.6,.8)*p;
 // two rotated samples of each material, swapped by noise, so that no tile repeats visibly
 float sw=smoothstep(.40,.60,texture2D(tNoise,p/17.+.71).g);
#ifdef FAST
 #define TX(s,L,k) texture(s,vec3(p/(k),L))
 #define TN(L,k) texture(tSurfN,vec3(p/(k),L))
#else
 #define TX(s,L,k) mix(texture(s,vec3(p/(k),L)),texture(s,vec3(q/((k)*1.13)+.37,L)),sw)
 #define TN(L,k) mix(texture(tSurfN,vec3(p/(k),L)),nrot(texture(tSurfN,vec3(q/((k)*1.13)+.37,L))),sw)
#endif
 float an=al.a*3.14159265; vec2 fd=vec2(cos(an),sin(an)); float ph=dot(p,fd)*5.2+nz.r*1.6,fur=sin(ph); float wet=smoothstep(1.35,.1,vWP.y+nz.g*.5-.25);
 float till=mk.g*(1.-mk.r), scorch=st.r, churn=clamp(st.g*1.15,0.,1.); float sand=clamp(1.-mk.a-mk.r-mk.g-mk.b*1.4,0.,1.);
 vec4 g1=TX(tSurf,0.,2.6),d1=TX(tSurf,22.,3.4),s1=TX(tSurf,1.,3.2),b1=TX(tSurf,19.,2.9),r1=TX(tSurf,2.,3.1); vec4 gn=TN(0.,2.6),dn2=TN(22.,3.4),sn=TN(1.,3.2),bn=TN(19.,2.9),rn=TN(2.,3.1);
 vec3 far1=tone(texture(tSurf,vec3(q/19.,0.))),far2=tone(texture(tSurf,vec3(p/27.+.2,22.)));
 float dry=smoothstep(.02,.10,al.r-al.g*.72+(nl.r-.5)*.10)*.85; float bare=clamp(till+churn+scorch*.8,0.,1.); bare=smoothstep(.25,.75,max(bare,sand)+(sn.b-gn.b)*.45);
 vec3 gt=mix(tone(g1),tone(d1),dry)*mix(far1,far2,dry*.6); vec3 grass=al.rgb*mix(vec3(1.),gt,uNoise)*mix(vec3(1.),mix(vec3(1.14,1.,.72),vec3(.84,1.,.95),nl.g),uNoise);
 vec3 soilC=mix(al.rgb,vec3(.100,.070,.045),max(churn,scorch)*.85); vec3 soil=soilC*mix(vec3(1.),mix(tone(s1),tone(b1)*(.8+.2*far2.g),sand*(1.-churn)),uNoise);
 soil*=1.-(.42*(1.-(fur*.5+.5))*mk.g*(1.-churn)*uNoise*nearK); vec3 c=mix(grass,soil,bare);
 float worn=smoothstep(.35,.75,nz.b*.6+nl.r*.6); vec3 rc=al.rgb*mix(vec3(1.),mix(tone(r1),tone(s1)*.86,worn*.55)*(.82+.18*far2),uNoise);
#ifndef OUTER
 float rut=smoothstep(.55,.72,nz.r+.12*nl.g); rc*=1.-.25*rut*uNoise; 
#endif
 c=mix(c,rc,smoothstep(.25,.75,mk.r+(rn.b-gn.b)*.35*step(.02,mk.r))); float stalk=mk.b*(1.-bare)*uNoise; c=mix(c,c*(.42+.75*smoothstep(.2,.8,texture(tSurf,vec3(q/1.7,0.)).r)),stalk*nearK); float trod=st.b*mk.b; c=mix(c,c*.72+vec3(.03,.02,.006),trod); 
 c=mix(c,vec3(.020,.017,.014)*(.5+.5*tone(s1).r),scorch*smoothstep(.15,.7,scorch+sn.b*.35-.1)*.92); c*=mix(1.,.5,wet); if(vWP.y<0.) c=mix(c,uBed*(.4+.6*tone(b1)),smoothstep(0.,-2.,vWP.y));
 vec3 wn3=inverseTransformDirection(normalize(vNormal),viewMatrix); float cl=max(uCliff,.0)*smoothstep(.80,.62,wn3.y+(nz.g-.5)*.16)*smoothstep(-.5,1.5,vWP.y); vec2 cu=vec2(q.x+q.y,vWP.y*1.6)/9.; vec4 k1=texture(tSurf,vec3(cu,8.)),kn=texture(tSurfN,vec3(cu,8.)); c=mix(c,uRock*tone(k1)*mix(vec3(1.05,1.,.92),vec3(.92,1.,1.04),nl.r),cl);
 diffuseColor.rgb=c;
 vec4 N1=mix(mix(gn,dn2,dry),mix(sn,bn,sand*(1.-churn)),bare); N1=mix(N1,rn,mk.r); N1=mix(N1,kn,cl); vec2 nd=(N1.rg*2.-1.)*mix(1.,1.5,bare*(1.-sand)); nd*=1.-.35*sand*(1.-churn); nd-=fd*cos(ph)*.45*mk.g*(1.-churn)*(1.-mk.r); gA=mix(1.,N1.a,uAO*nearK);
#ifndef OUTER
 float e=.35/640.; vec2 cg=vec2(texture2D(tState,uv+vec2(e,0.)).g-texture2D(tState,uv-vec2(e,0.)).g,texture2D(tState,uv+vec2(0.,e)).g-texture2D(tState,uv-vec2(0.,e)).g); nd+=cg*1.4;
#endif
 gN=vec3(nd.x,0.,nd.y)*uNrm*mix(.35,1.,nearK); gR=clamp(mix(.95,mix(.92*s1.a*2.,.95,sand),bare),.5,1.); gR=mix(gR,.9,mk.r); gR=mix(gR,.56,wet*.8); gR=mix(gR,.97,smoothstep(.12,-.05,vWP.y)); gR=mix(gR,.42,churn*smoothstep(.45,.25,sn.b)*.8); }`,
    surf: 'roughnessFactor=gR;', normal: 'normal=normalize(normal+mat3(viewMatrix)*gN);', light: 'reflectedLight.indirectDiffuse*=gA; reflectedLight.indirectSpecular*=gA*gA; reflectedLight.directDiffuse*=mix(1.,gA,.35);'
  });
  const mat = mk(false), matO = mk(true);
  // chunks
  const CN = 8, CS = HS / CN, V1 = CS + 1, lods = [1, 2, 4, 8].map(st => { const I = [], id = (i, j) => j * V1 + i; for (let j = 0; j < CS; j += st) for (let i = 0; i < CS; i += st) { const a = id(i, j), b = id(i + st, j), c = id(i, j + st), d = id(i + st, j + st); I.push(a, c, b, b, c, d); } const sk = V1 * V1, edge = (f, s, rev) => { for (let i = 0; i < CS; i += st) { const a = f(i), b = f(i + st), c = sk + s * V1 + i, d = sk + s * V1 + i + st; rev ? I.push(a, b, c, b, d, c) : I.push(a, c, b, b, c, d); } }; edge(i => id(i, 0), 0, true); edge(i => id(i, CS), 1, false); edge(i => id(0, i), 2, false); edge(i => id(CS, i), 3, true); return new THREE.BufferAttribute(new Uint16Array(I), 1); });
  const chunks = []; const nrm = (i, j, o, a) => { const l = H[j * HV + Math.max(0, i - 1)], r = H[j * HV + Math.min(HS, i + 1)], u = H[Math.max(0, j - 1) * HV + i], d = H[Math.min(HS, j + 1) * HV + i], x = (l - r) / (2 * HC), z = (u - d) / (2 * HC), n = 1 / Math.sqrt(x * x + z * z + 1); a[o] = x * n; a[o + 1] = n; a[o + 2] = z * n; };
  const fill = c => { const P = c.g.attributes.position.array, Q = c.g.attributes.normal.array; for (let j = 0; j < V1; j++) for (let i = 0; i < V1; i++) { const gi = c.i * CS + i, gj = c.j * CS + j, o = (j * V1 + i) * 3; P[o] = gi * HC - HALF; P[o + 1] = H[gj * HV + gi]; P[o + 2] = gj * HC - HALF; nrm(gi, gj, o, Q); } for (let s = 0; s < 4; s++) for (let i = 0; i < V1; i++) { const k = s === 0 ? i : s === 1 ? CS * V1 + i : s === 2 ? i * V1 : i * V1 + CS, o = (V1 * V1 + s * V1 + i) * 3; for (let m = 0; m < 3; m++) { P[o + m] = P[k * 3 + m]; Q[o + m] = Q[k * 3 + m]; } P[o + 1] -= 1.6; } c.g.attributes.position.needsUpdate = c.g.attributes.normal.needsUpdate = true; };
  for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) { const n = (V1 * V1 + 4 * V1) * 3, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3)); g.setIndex(lods[1]); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; const c = { i, j, g, m, lod: 1, x: (i + .5) * CS * HC - HALF, z: (j + .5) * CS * HC - HALF }; fill(c); g.computeBoundingSphere(); g.boundingSphere.radius += 4; scene.add(m); chunks.push(c); }
  // land beyond the battlefield
  const rings = []; { const P = [], I = [], L = [HALF, 345, 375, 415, 470, 540, 640, 780, 980, 1280, 1700, 2300], E = 96; L.forEach(r => { for (let s = 0; s < 4; s++) for (let k = 0; k < E; k++) { const t = k / E * 2 - 1, a = [[t, -1], [1, t], [-t, 1], [-1, -t]][s]; const x = a[0] * r, z = a[1] * r; P.push(x, r === HALF ? map.hAt(clamp(x, -HALF + .01, HALF - .01), clamp(z, -HALF + .01, HALF - .01)) - .02 : baseH(x, z), z); } }); const W = E * 4; for (let r = 0; r < L.length - 1; r++) for (let k = 0; k < W; k++) { const a = r * W + k, b = r * W + (k + 1) % W, c = a + W, d = b + W; I.push(a, b, c, b, d, c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const nn = g.attributes.normal.array; if (nn[1] < 0) { for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; g.setIndex(I); g.computeVertexNormals(); } const m = new THREE.Mesh(g, matO); m.receiveShadow = true; scene.add(m); rings.push(m); }

  // ---- state texture: r scorch, g churned mud, b trampled
  const SS = q.state, rt = new THREE.WebGLRenderTarget(SS, SS, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); G.tState.value = rt.texture; const pc = renderer.getClearColor(new THREE.Color()).clone(), pa = renderer.getClearAlpha(); renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.setRenderTarget(null); renderer.setClearColor(pc, pa);
  const MAXS = 256, sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); const a0 = new THREE.InstancedBufferAttribute(new Float32Array(MAXS * 4), 4), a1 = new THREE.InstancedBufferAttribute(new Float32Array(MAXS * 4), 4); sg.setAttribute('a0', a0); sg.setAttribute('a1', a1);
  const sm = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { tNoise: G.tNoise }, vertexShader: 'attribute vec4 a0,a1;varying vec2 vP;varying vec4 vA;varying vec2 vW;void main(){vP=position.xy;vA=a1;float c=cos(a1.x),s=sin(a1.x);vec2 l=position.xy*a0.zw;vec2 w=a0.xy+vec2(c*l.x+s*l.y,-s*l.x+c*l.y);vW=w;gl_Position=vec4(w/320.,0.,1.);}',
    fragmentShader: 'uniform sampler2D tNoise;varying vec2 vP;varying vec4 vA;varying vec2 vW;void main(){float t=vA.y,k=vA.z;vec4 n=texture2D(tNoise,vW/14.),n2=texture2D(tNoise,vW/3.7);float r=length(vP);vec4 o=vec4(0.);if(t<.5){float a=atan(vP.y,vP.x);float ray=texture2D(tNoise,vec2(a*.9,vA.w)).r;float e=r*(1.15-.5*(ray-.5)*2.)+ (n.g-.5)*.35;o.r=k*smoothstep(1.,.25,e);o.g=k*smoothstep(.75,.3,e)*.9;o.b=smoothstep(1.,.6,e);}else if(t<1.5){float x=abs(abs(vP.x)-vA.w);float b=smoothstep(.24,.16,x)*smoothstep(1.,.85,abs(vP.y));o.g=k*b*(.55+.45*n2.r);o.b=b;}else if(t<2.5){o.b=k*smoothstep(1.,.5,r);o.g=.12*k*smoothstep(1.,.2,r);}else if(t<3.5){o.g=k*smoothstep(1.,.4,r+(n2.g-.5));}else{vec2 e=(1.-abs(vP))*vec2(vA.w,k);float d=min(e.x,e.y)+(n2.g-.5)*1.1;o.a=smoothstep(.35,.9,d);o.g=.5*smoothstep(.1,2.4,d);}gl_FragColor=o;}' });
  const stamp = new THREE.Mesh(sg, sm); stamp.frustumCulled = false; const sq = [], sc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    mat, chunks, stamp: (x, z, sx, sz, rot, type, k = 1, w = 0) => { if (sq.length < 2000) sq.push([x, z, sx, sz, rot, type, k, w]); },
    flush() { if (!sq.length) return; const n = Math.min(MAXS, sq.length); for (let i = 0; i < n; i++) { const s = sq[i]; a0.array.set(s.slice(0, 4), i * 4); a1.array.set(s.slice(4), i * 4); } sq.splice(0, n); a0.needsUpdate = a1.needsUpdate = true; sg.instanceCount = n; const ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(stamp, sc); renderer.setRenderTarget(null); renderer.autoClear = ac; },
    dig(e) { const r = new Set(); for (const c of chunks) if (e.i1 + 1 >= c.i * CS && e.i0 - 1 <= (c.i + 1) * CS && e.j1 + 1 >= c.j * CS && e.j0 - 1 <= (c.j + 1) * CS) r.add(c); for (const c of r) fill(c); for (let j = e.j0; j <= e.j1; j++) for (let i = e.i0; i <= e.i1; i++) F[j * HV + i] = hf(H[j * HV + i]); tH.needsUpdate = true; },
    lod(cam) { for (const c of chunks) { const d = Math.max(0, Math.hypot(c.x - cam.x, c.z - cam.z, cam.y) - 60), l = d < q.lod ? 0 : d < q.lod * 2.4 ? 1 : d < q.lod * 5 ? 2 : 3; if (l !== c.lod) { c.lod = l; c.g.setIndex(lods[l]); } } }
  };
}
