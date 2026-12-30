// The river: a true mirrored render of the scene, bent by moving ripples, over a view of the bed that darkens with depth.
import * as THREE from 'three';
import { G, COMMON, FOG } from './shared.js';
import { riverZ } from '../map.js';
export function makeWater(q) {
  const rt = new THREE.WebGLRenderTarget(q.refl, q.refl >> 1, { type: THREE.HalfFloatType }); const cam = new THREE.PerspectiveCamera(), tm = new THREE.Matrix4();
  const U = { ...G, tRefl: { value: rt.texture }, uTM: { value: tm }, uRefl: { value: 1 }, tDepth: { value: null }, tScene: { value: null }, uRes: { value: new THREE.Vector2() }, uIVP: { value: new THREE.Matrix4() } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    vertexShader: 'uniform mat4 uTM; varying vec3 vP; varying vec4 vR; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vR=uTM*w; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'precision highp sampler2DArray;\n' + COMMON.replace('uniform vec3 uSun,uSunCol,uSunV,uFocus,uCam;', 'uniform vec3 uSun,uSunCol,uCam;') + FOG + `uniform sampler2D tRefl,tDepth,tScene,tSky; uniform vec2 uRes; uniform mat4 uIVP; uniform float uRefl; varying vec3 vP; varying vec4 vR;
 vec3 wAt(vec2 uv){ float d=texture2D(tDepth,uv).r; vec4 p=uIVP*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }
 void main(){ vec2 uv=gl_FragCoord.xy/uRes; vec3 bed=wAt(uv), V=vP-uCam; float dw=length(V); if(distance(bed,uCam)<dw-.02) discard; V/=dw;
  vec2 f=vec2(1.,.12)*uTime; vec2 n=(texture(tSurfN,vec3(vP.xz/7.+f*.035,11.)).rg*2.-1.)+(texture(tSurfN,vec3(vP.zx/3.3-f.yx*.05+f*.02,11.)).rg*2.-1.)*.7+(texture(tSurfN,vec3(vP.xz/23.+f*.012,11.)).rg*2.-1.)*.6; n*=mix(.12,1.,uNrm)*.13/(1.+dw*.004)*mix(1.,.18,smoothstep(90.,330.,dw)); vec3 N=normalize(vec3(n.x,1.,n.y));
  float depth=max(0.,vP.y-bed.y), thick=distance(bed,vP); vec2 ruv=uv+n*.05*clamp(depth,0.,1.); vec3 b2=wAt(ruv); if(b2.y>vP.y) ruv=uv; else thick=distance(b2,vP); vec3 under=texture2D(tScene,ruv).rgb; vec3 ab=exp(-thick*vec3(.62,.36,.44)); vec3 body=vec3(.030,.046,.034)*(.55+.6*max(uSun.y,0.))*cloudSh(vP.xz)*1.3; under=under*ab+body*(1.-ab);
  vec3 R=reflect(V,N); R.y=abs(R.y); vec2 suv=vec2(atan(R.z,R.x)*.15915494+.5,acos(clamp(-R.y,-1.,1.))*.31830989); vec3 sky=mix(vec3(.42,.5,.6),textureLod(tSky,suv,0.).rgb,uSkyOn); vec2 rv=vR.xy/vR.w+n*vec2(.55,.9)*.22; vec3 refl=mix(sky*.62,texture2D(tRefl,clamp(rv,.002,.998)).rgb,uRefl);
  refl=mix(refl,vec3(dot(refl,vec3(.35,.45,.2))),.3)*vec3(1.,.96,.92); float F=.02+.98*pow(1.-max(dot(-V,N),0.),5.); F=clamp(F*1.35+.05,0.,1.); vec3 H=normalize(uSun-V); float sp=pow(max(dot(N,H),0.),mix(60.,420.,uRgh))*mix(1.2,7.,uRgh)*cloudSh(vP.xz); vec3 c=mix(under,refl,F)+uSunCol*sp*F*4.;
  float edge=smoothstep(.34,.0,depth+n.x*.7); float fo=texture2D(tNoise,vP.xz/2.6+f*.02).g; c=mix(c,vec3(.42,.42,.36)*(.4+.6*cloudSh(vP.xz)),edge*smoothstep(.52,.72,fo)*.5); c=haze(c,uCam,vP); gl_FragColor=vec4(c,smoothstep(0.,.09,depth)); }` });
  const g = new THREE.PlaneGeometry(1, 1, 220, 1); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 1500, s = p.getY(i) > 0 ? 1 : -1; p.setXYZ(i, x, 0, riverZ(x) + s * 19); } } const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 1;
  const plane = new THREE.Plane(), cp = new THREE.Vector4(), qv = new THREE.Vector4(), v = new THREE.Vector3(), n = new THREE.Vector3(0, 1, 0), fr = new THREE.Frustum(), pv = new THREE.Matrix4();
  return {
    mesh, mat, U, rt,
    seen(c) { pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); fr.setFromProjectionMatrix(pv); for (let x = -320; x <= 320; x += 14) if (fr.intersectsSphere(new THREE.Sphere(v.set(x, 0, riverZ(x)), 13)) && c.position.distanceTo(v) < 420) return true; return false; },
    render(r, scene, c, hide) { // mirror the camera in the water plane and clip everything beneath it
      const w = c.position; cam.fov = c.fov; cam.aspect = c.aspect; cam.near = c.near; cam.far = 900; cam.position.set(w.x, -w.y, w.z); c.getWorldDirection(v); v.y *= -1; const up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion).reflect(n); cam.up.copy(up); cam.lookAt(cam.position.x + v.x, cam.position.y + v.y, cam.position.z + v.z); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); tm.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      plane.setFromNormalAndCoplanarPoint(n, v.set(0, -.05, 0)).applyMatrix4(cam.matrixWorldInverse); cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const e = cam.projectionMatrix.elements; qv.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(qv)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const vis = hide.map(m => m.visible); hide.forEach(m => m.visible = false); r.setRenderTarget(rt); r.clear(); r.render(scene, cam); hide.forEach((m, i) => m.visible = vis[i]); r.setRenderTarget(null);
    }
  };
}
