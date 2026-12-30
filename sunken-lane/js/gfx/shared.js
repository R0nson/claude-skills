// Global uniforms, the twelve live effect switches, and the GLSL every material shares.
import * as THREE from 'three';

export const FX = { // key -> [label, what you see when it is off]
  noise: ['Procedural noise', 'Weathering, soil and field variation'], normal: ['Normal maps', 'Surface relief on stone, soil, cloth and steel'], rough: ['Roughness', 'Wet, dusty and polished surfaces'],
  ao: ['Ambient occlusion', 'Contact shadows in corners and under vehicles'], sky: ['HDRI sky', 'Image-based light from a high-range sky'], shadow: ['Soft shadows', 'Shadows that blur with distance'],
  reflect: ['Planar reflection', 'The river mirrors banks, bridge and fire'], sss: ['Subsurface scattering', 'Light glowing through leaves, grass and skin'], particles: ['Particles', 'Smoke, fire, dirt, dust and tracers'],
  volume: ['Volumetric light', 'Sun shafts through haze'], blur: ['Motion blur', 'Streaking when the camera moves'], grade: ['Color grade', 'Film contrast, tint, grain and vignette']
};
export const on = Object.fromEntries(Object.keys(FX).map(k => [k, true]));

const u = v => ({ value: v });
export const G = {
  uTime: u(0), uNoise: u(1), uNrm: u(1), uRgh: u(1), uSSS: u(1), uSkyOn: u(1), uSun: u(new THREE.Vector3(.5, .5, .5)), uSunCol: u(new THREE.Color(1, 1, 1)), uSunV: u(new THREE.Vector3()),
  tSurf: u(null), tSurfN: u(null), tNoise: u(null), tHeight: u(null), tState: u(null), tAlb: u(null), tMask: u(null), tSky: u(null), tFow: u(null),
  uFocus: u(new THREE.Vector3()), uCam: u(new THREE.Vector3()), uSoft: u(1), uTexel: u(.1), uWind: u(new THREE.Vector2(.8, .35)), uBlast: u(new THREE.Vector4(0, 0, 0, 0)), tVox: u(null), tSlot: u(null), uVox: u(new THREE.Vector3(1, 1, 1)), uVoxS: u(new THREE.Vector3(1, 1, 1)), uAO: u(1),
};
export const layers = { grass: 0, soil: 1, gravel: 2, stone: 3, plaster: 4, slate: 5, wood: 6, metal: 7, rubble: 8, bark: 9, cloth: 10, water: 11, worn: 12, concrete: 13, brick: 14, tile: 15, plank: 16, corr: 17, rust: 18, sand: 19, hessian: 20, thatch: 21, dry: 22, plate: 23, cobble: 24 };

export const COMMON = /* glsl */`
uniform float uTime,uNoise,uNrm,uRgh,uSSS,uSkyOn,uSoft; uniform vec3 uSun,uSunCol,uSunV,uFocus,uCam; uniform vec2 uWind;
uniform highp sampler2DArray tSurf,tSurfN; uniform sampler2D tNoise;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float cloudSh(vec2 p){ vec2 q=p/1150.+uTime*vec2(.0021,.0009); float n=texture2D(tNoise,q).r*.65+texture2D(tNoise,q*2.7+.3).r*.35; return mix(1.,mix(.46,1.,smoothstep(.30,.42,n)),uNoise); }
vec3 tone(vec4 s){ return s.rgb*s.rgb*4.; }
void axisUV(vec3 p,vec3 n,out vec2 uv,out vec3 t,out vec3 b){ vec3 a=abs(n); if(a.y>a.x&&a.y>a.z){uv=p.xz;t=vec3(1,0,0);b=vec3(0,0,1);}else if(a.x>a.z){uv=p.zy;t=vec3(0,0,1);b=vec3(0,1,0);}else{uv=p.xy;t=vec3(1,0,0);b=vec3(0,1,0);} }
`;
// Height haze used by every pass, so smoke, water and ground sit in the same air.
export const FOG = /* glsl */`
vec3 hazeCol(vec3 rd){ float s=max(dot(rd,uSun),0.); vec3 c=mix(vec3(.50,.60,.72),vec3(.70,.70,.68),smoothstep(.35,-.05,rd.y)); return c*.62+uSunCol*(pow(s,6.)*.10+pow(s,40.)*.14); }
float hazeAmt(vec3 ro,vec3 rd,float d){ float b=.011,k=.0008; float h=max(ro.y,0.); float y=rd.y; float f=abs(y)<1e-4?d*exp(-h*b):exp(-h*b)*(1.-exp(-d*y*b))/(y*b); return 1.-exp(-k*max(f,0.)); }
vec3 haze(vec3 c,vec3 ro,vec3 p){ vec3 v=p-ro; float d=length(v); v/=max(d,1e-3); return mix(c,hazeCol(v),hazeAmt(ro,v,d)); }
`;

// ---- shadows: one directional map, percentage-closer soft shadows, plus drifting cloud shade.
const C = THREE.ShaderChunk;
C.shadowmap_pars_vertex = 'varying vec3 vWP;\n' + C.shadowmap_pars_vertex;
C.shadowmap_vertex = C.shadowmap_vertex + '\n vWP=worldPosition.xyz;\n';
C.shadowmap_pars_fragment = /* glsl */`
varying vec3 vWP; float gSh=1.;
#ifndef PCSS_B
 #define PCSS_B 7
 #define PCSS_F 13
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
 varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
 #if NUM_DIR_LIGHT_SHADOWS > 0
  uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ]; varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
  struct DirectionalLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
  uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
 #endif
 float ignS(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
 // z is the receiver plane evaluated at each stored texel centre, so a wide filter never shadows the slope it lies on
 float gZ; vec2 gG,gC;
 float plane(vec2 uv){return gZ+clamp(dot(gG,uv-gC),-.006,.006);}
 float sTap(sampler2D m,vec2 s,vec2 uv){vec2 c=(floor(uv*s)+.5)/s;return step(plane(c),unpackRGBAToDepth(texture2D(m,c)));}
 float sTapL(sampler2D m,vec2 s,vec2 uv){vec2 p=uv*s-.5,f=fract(p);p=(floor(p)+.5)/s;vec2 e=1./s;return mix(mix(sTap(m,s,p),sTap(m,s,p+vec2(e.x,0)),f.x),mix(sTap(m,s,p+vec2(0,e.y)),sTap(m,s,p+e),f.x),f.y);}
 float getShadow( sampler2D m, vec2 s, float si, float bias, float radius, vec4 c ) {
  c.xyz/=c.w; vec3 ddx=dFdx(c.xyz),ddy=dFdy(c.xyz); vec2 q=abs(c.xy-.5); float edge=smoothstep(.5,.45,max(q.x,q.y)); if(edge<=0.||c.z>1.) return 1.;
  float det=ddx.x*ddy.y-ddx.y*ddy.x; gG=abs(det)<1e-16?vec2(0.):vec2(ddy.y*ddx.z-ddx.y*ddy.z,ddx.x*ddy.z-ddy.x*ddx.z)/det; gC=c.xy; gZ=c.z+bias; float sh;
  if(radius<=0.){ sh=sTap(m,s,c.xy); }
  else { // radius carries texels per metre of penumbra; the depth range is fixed at 700 m, so (z-blocker)*700 is metres
   float a=ignS(gl_FragCoord.xy)*6.2831853, bs=0.,bn=0.; vec2 e=1./s; float R=clamp(radius*1.15,2.,22.);
   for(int i=0;i<PCSS_B;i++){float r=sqrt((float(i)+.5)/float(PCSS_B))*R,t=float(i)*2.3999632+a;vec2 o=(floor((c.xy+vec2(cos(t),sin(t))*r*e)*s)+.5)/s;float d=unpackRGBAToDepth(texture2D(m,o));if(d<plane(o)){bs+=d-plane(o)+gZ;bn++;}}
   if(bn<.5) sh=sTapL(m,s,c.xy); else { float w=max(0.,gZ-bs/bn)*700.; float P=clamp(w*.055*radius,1.1,22.); sh=0.;
    for(int i=0;i<PCSS_F;i++){float r=sqrt((float(i)+.5)/float(PCSS_F))*P,t=float(i)*2.3999632+a;vec2 o=c.xy+vec2(cos(t),sin(t))*r*e;sh+=P<2.5?sTapL(m,s,o):sTap(m,s,o);} sh/=float(PCSS_F); }
  }
  return mix(1.,sh,edge);
 }
#endif`;
C.lights_fragment_begin = C.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[^;]*;/, m => m.replace('directLight.color *=', 'gSh=').replace(/;$/, ';\n gSh*=cloudSh(vWP.xz); directLight.color*=gSh;'));
if (!C.lights_fragment_begin.includes('gSh*=')) console.warn('shadow hook did not apply');

const hash = o => { const s = JSON.stringify(o); let h = 5381, g = 7; for (let i = 0; i < s.length; i++) { h = (h * 33 ^ s.charCodeAt(i)) | 0; g = (g * 31 + s.charCodeAt(i)) | 0; } return h.toString(36) + g.toString(36); }; // same GLSL, same program: a rematch compiles nothing
// Patch a MeshStandardMaterial. Blocks are GLSL strings inserted at the named point.
export function patch(mat, { uniforms = {}, vpars = '', vpos = '', vnor = '', vend = '', fpars = '', color = '', surf = '', normal = '', light = '', out = '', defines = '' } = {}) {
  const key = 'p' + hash([vpars, vpos, vnor, vend, fpars, color, surf, normal, light, out, defines]);
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', defines + '\n#include <common>\n' + COMMON + vpars).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vnor).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vpos).replace('#include <fog_vertex>', '#include <fog_vertex>\n' + vend);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', defines + '\n#include <common>\n' + COMMON + fpars)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + surf + '\nroughnessFactor=mix(.92,clamp(roughnessFactor,.06,1.),uRgh); metalnessFactor*=uRgh;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + light)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + out);
  };
  mat.customProgramCacheKey = () => key; mat.userData.key = key; return mat;
}
export const std = o => new THREE.MeshStandardMaterial({ roughness: .85, metalness: 0, ...o });
export function depthMat({ uniforms = {}, vpars = '', vpos = '', map = null, alphaTest = 0, fpars = '', discard = '' } = {}) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest }); const key = 'd' + hash([vpars, vpos, fpars, discard, alphaTest]);
  m.onBeforeCompile = s => { Object.assign(s.uniforms, G, uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + COMMON + vpars).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vpos); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + fpars).replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + discard); };
  m.customProgramCacheKey = () => key; return m;
}
export const FSQ = (() => { // one full-screen triangle for every post pass
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const mesh = new THREE.Mesh(g); mesh.frustumCulled = false; const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return { draw(r, mat, target) { mesh.material = mat; r.setRenderTarget(target || null); r.render(mesh, cam); } };
})();
export const pass = (frag, uniforms = {}, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, depthTest: false, depthWrite: false, vertexShader: 'out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'precision highp float;precision highp sampler2DArray;in vec2 vUv;out vec4 oC;\n#define texture2D texture\n' + frag, ...o });
