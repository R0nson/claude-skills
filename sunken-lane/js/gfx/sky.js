// A high-dynamic-range sky, ray-marched once into a float panorama. It is the backdrop, the ambient light and the far reflection.
import * as THREE from 'three';
import { G, pass, FSQ, COMMON, FOG } from './shared.js';

export function makeSky(renderer, scene, steps = 40, width = 2048) {
  const sun = G.uSun.value.set(-.78, .47, -.3).normalize(); G.uSunCol.value.setRGB(1, .86, .68);
  const rt = new THREE.WebGLRenderTarget(width, width / 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  const m = pass(/* glsl */`
  uniform vec3 uSun; uniform float uDisc; 
  float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
  float fb(vec3 p,int o){float s=0.,a=.5;for(int i=0;i<o;i++){s+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
  float dens(vec3 p,int o){float h=(p.y-1.35)/1.5;if(h<0.||h>1.)return 0.;float c=fb(vec3(p.x*.55,0.,p.z*.55)+4.7,3);float s=smoothstep(.0,.12,h)*smoothstep(1.,.35,h);return max(0.,fb(p*1.25+2.,o)*s-mix(.62,.27,smoothstep(.4,.68,c)))*2.6;}
  vec3 atmo(vec3 d){float y=max(d.y,0.),s=max(dot(d,uSun),0.);vec3 c=mix(vec3(.62,.72,.84),vec3(.13,.27,.56),pow(y,.5));c=mix(c,vec3(.92,.84,.72),exp(-y*7.)*.7);c+=vec3(1.,.72,.42)*(pow(s,5.)*.16+pow(s,32.)*.35+pow(s,260.)*1.4);return c*1.05;}
  void main(){ float ph=(vUv.x-.5)*6.2831853,th=vUv.y*3.14159265; vec3 d=vec3(cos(ph)*sin(th),-cos(th),sin(ph)*sin(th)); vec3 col;
   if(d.y>-.03){ vec3 a=atmo(d); col=a; float y=max(d.y,.035); float t0=1.35/y,t1=min(2.85/y,46.); float T=1.; vec3 L=vec3(0.); float dt=(t1-t0)/float(STEPS); float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); float cs=dot(d,uSun); float pf=mix(.7+.3*cs*cs,2.6*pow(max(cs,0.),7.)+.6,.6);
     for(int i=0;i<STEPS;i++){ vec3 p=d*(t0+(float(i)+j)*dt); float q=dens(p,5); if(q>.002){ float sh=0.; for(int k=1;k<5;k++) sh+=dens(p+uSun*float(k)*.13,3); float li=exp(-sh*1.5)*pf; float pw=1.-exp(-q*3.); vec3 c=vec3(1.6,1.32,1.02)*li*1.55+mix(vec3(.30,.36,.46),vec3(.62,.70,.80),clamp((p.y-1.35)/1.2,0.,1.))*.72; float A=1.-exp(-q*dt*9.); L+=T*A*c*mix(1.,pw,.35); T*=1.-A; if(T<.02)break; } }
     float fade=exp(-t0*.045); col=mix(a,a*T+L,fade); col+=uDisc*T*fade*vec3(1.,.85,.62)*smoothstep(.99965,.99985,cs)*60.;
     col=mix(col,vec3(.60,.63,.63)+vec3(.5,.33,.15)*pow(max(cs,0.),6.)*.5,exp(-max(d.y,0.)*22.)*.62);
   } else col=vec3(.145,.155,.085)*(1.+.5*d.y);
   if(d.y<=0.) col=mix(vec3(.60,.63,.63)*.8,vec3(.15,.16,.09),smoothstep(0.,-.12,d.y)); oC=vec4(col,1.); }`, { uSun: G.uSun, uDisc: { value: 0 } }, { defines: { STEPS: steps } });
  FSQ.draw(renderer, m, rt); rt.texture.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(rt.texture); pm.dispose(); m.dispose(); renderer.setRenderTarget(null);
  rt.texture.mapping = THREE.UVMapping; G.tSky.value = rt.texture;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { tSky: G.tSky, uSun: G.uSun, uSkyOn: G.uSkyOn },
    vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position=p.xyww;}',
    fragmentShader: 'uniform sampler2D tSky;uniform vec3 uSun;uniform float uSkyOn;varying vec3 vD;void main(){vec3 d=normalize(vD);vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,acos(clamp(-d.y,-1.,1.))*.31830989);vec3 c=textureGrad(tSky,uv,vec2(.0005),vec2(.0005)).rgb;c+=vec3(1.,.85,.62)*smoothstep(.99962,.99985,dot(d,uSun))*18.*smoothstep(1.6,1.,c.b);gl_FragColor=vec4(mix(vec3(.42,.5,.6),c,uSkyOn),1.);}' }));
  dome.frustumCulled = false; dome.renderOrder = 100; scene.add(dome); scene.environment = env.texture;
  return { dome, env, rt };
}
