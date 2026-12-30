# building blocks for uniforms: body, garments, things wrapped onto the body surface
import numpy as np, trimesh; from mh import *
MB=['pelvis','chest','head','uaL','faL','uaR','faR','thL','shL','thR','shR','gun','ftL','ftR','haL','haR','spine','neck','clL','clR']; NB=20
def bmap(b):
    s=b[-2:]; L=s=='_l'
    if b=='pelvis': return 0
    if b in('spine_01','spine_02'): return 16
    if b=='spine_03': return 1
    if b=='neck_01': return 17
    if b=='head': return 2
    if b.startswith('clavicle'): return 18 if L else 19
    if b.startswith('upperarm'): return 3 if L else 5
    if b.startswith('lowerarm'): return 4 if L else 6
    if b.startswith('thigh'): return 7 if L else 9
    if b.startswith('calf'): return 8 if L else 10
    if b.startswith(('foot','ball')): return 12 if L else 13
    return 14 if L else 15
MAP=np.zeros((len(BN),NB)); 
for i,b in enumerate(BN): MAP[i,bmap(b)]=1
def one(b,n): w=np.zeros((n,NB)); w[:,b]=1; return w
class Part:
    def __init__(s,v,f,w,mat,uv=None,ft=None,tex=None,hard=0,tint=None): s.v=np.asarray(v,float); s.f=np.asarray(f,int); s.w=one(w,len(s.v)) if np.isscalar(w) else np.asarray(w); s.mat=mat; s.uv=uv; s.ft=ft; s.tex=tex; s.hard=hard; s.tint=tint
    def cut(s,keep):
        s.f=s.f[keep]; 
        if s.ft is not None: s.ft=s.ft[keep]
        return s
    def cp(s): return Part(s.v.copy(),s.f.copy(),s.w.copy(),s.mat,s.uv,s.ft,s.tex,s.hard,s.tint)
def sm(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
class Man:
    def __init__(s,mix):
        s.raw=body(mix); s.off=-s.raw[np.unique(BASE['f'][BASE['g']=='body'])][:,1].min()/10+.022; J=joints(s.raw); s.J={k:s.m(v[None])[0] for k,v in J.items() if v is not None}
    def m(s,v): v=v/10; v=v.copy(); v[:,1]+=s.off; return v
    def garment(s,d,mat,tex=None,**k): o=clothes(X+d,s.raw); return Part(s.m(o['v']),o['f'],o['w']@MAP,mat,o['t'],o['ft'],tex,**k),o['dele']
    def skin(s,hide,curl):
        k=BASE['g']=='body'; f=BASE['f'][k]; ft=BASE['ft'][k]; v=s.m(s.raw)
        for side,am in curl.items(): v=s.fingers(v,side,am)
        ok=~np.isin(f,list(hide)).all(1); return Part(v,f[ok],WM@MAP,'skin',BASE['t'],ft[ok],'skin')
    def fingers(s,v,side,am):
        J=s.J; v=v.copy(); idx={b:i for i,b in enumerate(BN)}; nat=np.cross(J[('index_01_'+side,'head')]-J[('hand_'+side,'head')],J[('pinky_01_'+side,'head')]-J[('hand_'+side,'head')]); nat/=np.linalg.norm(nat); d1=J[('middle_02_'+side,'head')]-J[('middle_01_'+side,'head')]; d3=J[('middle_03_'+side,'tail')]-J[('middle_03_'+side,'head')]; palm=nat*np.sign((d3/np.linalg.norm(d3)-d1/np.linalg.norm(d1))@nat); s.palm=getattr(s,'palm',{}); s.palm[side]=palm
        for fi in('index','middle','ring','pinky','thumb'):
            M=np.eye(4); 
            for j,a in enumerate(am if fi!='thumb' else am[3:]):
                if j>2: break
                b=f'{fi}_0{j+1}_{side}'; h=J[(b,'head')]; dr=J[(b,'tail')]-h; dr/=np.linalg.norm(dr); ax=np.cross(dr,palm) if fi!='thumb' else np.cross(dr,palm*.6+(J[('middle_01_'+side,'head')]-h)/np.linalg.norm(J[('middle_01_'+side,'head')]-h)); R=np.eye(4); R[:3,:3]=rod(ax,np.radians(a)); T=np.eye(4); T[:3,3]=h; Ti=np.eye(4); Ti[:3,3]=-h; M=M@T@R@Ti; s.__dict__.setdefault('FM',{})[b]=M.copy()
        w=WM; out=np.zeros_like(v); acc=np.zeros(len(v))
        for b,M in s.FM.items():
            if b.endswith(side): wi=w[:,idx[b]]; k=wi>0; out[k]+=wi[k,None]*(v[k]@M[:3,:3].T+M[:3,3]); acc[k]+=wi[k]
        return out+v*(1-acc)[:,None]
def join(P): # soup for ray casting
    V=[];F=[];n=0
    for p in P: V.append(p.v); F.append(p.f+n); n+=len(p.v)
    return trimesh.Trimesh(np.vstack(V),np.vstack(F),process=False)
def weld(p): return p
class Surf: # ray cast onto a set of parts, returns point, normal, weights
    def __init__(s,P,bones=None):
        s.P=P; V=np.vstack([p.v for p in P]); W=np.vstack([p.w for p in P]); n=0; F=[]
        for p in P: F.append(p.f+n); n+=len(p.v)
        F=np.vstack(F)
        if bones is not None: F=F[W[F][:,:,bones].sum(2).mean(1)>.5]
        s.V,s.W,s.F=V,W,F; s.t=trimesh.Trimesh(V,F,process=False); s.vn=normals(V,F)
    def hit(s,o,d):
        o=np.atleast_2d(o).astype(float); d=np.atleast_2d(d).astype(float); d=d/np.linalg.norm(d,axis=1,keepdims=True); L,ir,it=s.t.ray.intersects_location(o,d,multiple_hits=False); P=np.full(o.shape,np.nan); N=np.zeros(o.shape); W=np.zeros((len(o),NB))
        P[ir]=L; tr=s.F[it]; bc=trimesh.triangles.points_to_barycentric(s.V[tr],L); nn=(s.vn[tr]*bc[:,:,None]).sum(1); nn/=np.linalg.norm(nn,axis=1,keepdims=True); sg=np.sign(-(nn*d[ir]).sum(1)); N[ir]=nn*sg[:,None]; W[ir]=(s.W[tr]*bc[:,:,None]).sum(1); return P,N,W
def fill(P,N,W): # patch missed rays from neighbours along the strip
    ok=~np.isnan(P[:,0]); i=np.arange(len(P)); 
    if ok.all() or ok.sum()<2: return P,N,W
    for A in(P,N,W):
        for c in range(A.shape[1]): A[:,c]=np.interp(i,i[ok],A[ok,c])
    return P,N,W
def smooth(A,k,closed=False):
    if k<=0: return A
    B=np.vstack([A[-k:],A,A[:k]]) if closed else np.vstack([A[:1]]*k+[A]+[A[-1:]]*k); return sum(B[i:len(B)-2*k+i] for i in range(2*k+1))/(2*k+1)
def ribbon(L,R,N,W,th,mat,closed=False,tint=None,lift=.0015): # L,R edges of a strap (n,3) -> closed strip with thickness
    n=len(L); up=N*(th+lift); lo=-N*.004; mid=(L+R)/2; q=[L+lo,L+up*.8,L*.86+R*.14+up,mid+up,R*.86+L*.14+up,R+up*.8,R+lo]; V=np.stack(q,1).reshape(-1,3); m=len(q); F=[]
    for i in range(n if closed else n-1):
        a=i*m; b=((i+1)%n)*m
        for j in range(m-1): F+=[[a+j,b+j,b+j+1],[a+j,b+j+1,a+j+1]]
    if not closed:
        for e,s in((0,1),((n-1)*m,-1)):
            for j in range(1,m-1): F.append([e,e+j,e+j+1][::s])
    F=np.array(F); V0=V; fn=np.cross(V0[F[:,1]]-V0[F[:,0]],V0[F[:,2]]-V0[F[:,0]]); 
    k=[i for i in range(len(F)) if i%(2*(m-1))==6]; 
    if len(k) and (fn[k]*N[np.minimum(np.array(k)//(2*(m-1)),n-1)]).sum()<0: F=F[:,::-1]
    return Part(V,F,np.repeat(W,m,0),mat,tint=tint)
def belt(S,y,w,th,mat,c=(0,0),n=96,tint=None,tilt=0,sm_=2):
    a=np.linspace(0,2*np.pi,n,endpoint=False); d=np.stack([np.sin(a),0*a,np.cos(a)],1); e=[]
    for s in(-.5,.5):
        o=np.stack([c[0]+d[:,0]*.6,y+s*w+tilt*d[:,2],c[1]+d[:,2]*.6],1); P,N,W=fill(*S.hit(o,-d)); e.append((P,N,W))
    r=[np.linalg.norm(e[i][0][:,[0,2]]-np.array(c),axis=1) for i in(0,1)]; rm=np.maximum(*r); rm=np.maximum(smooth(rm[:,None],sm_,True)[:,0],rm-.004); P=[np.stack([c[0]+d[:,0]*rm,y+s*w+tilt*d[:,2],c[1]+d[:,2]*rm],1) for s in(-.5,.5)]; return ribbon(P[1],P[0],d,smooth(e[0][2],2,True),th,mat,True,tint)
def strap(S,pts,cen,w,th,mat,n=60,tint=None,k=2): # pts: outer way-points; rays go from each toward its centre
    pts=np.array(pts,float); cen=np.array(cen,float); t=np.linspace(0,len(pts)-1,n); I=lambda A: np.stack([np.interp(t,np.arange(len(pts)),A[:,i]) for i in range(3)],1); o,c=I(pts),I(cen); d=c-o; P,N,W=fill(*S.hit(o,d)); P=smooth(P,k); tan=np.gradient(P,axis=0); tan/=np.linalg.norm(tan,axis=1,keepdims=True); N=smooth(N,2); N/=np.linalg.norm(N,axis=1,keepdims=True); side=np.cross(tan,N); side/=np.linalg.norm(side,axis=1,keepdims=True); N=np.cross(side,tan); L=P-side*w/2; R=P+side*w/2
    PL,_,_=S.hit(L+N*.06,-N); PR,_,_=S.hit(R+N*.06,-N)
    for A,B in((L,PL),(R,PR)):
        h=((B-A)*N).sum(1); ok=~np.isnan(h)&(np.abs(h)<.03); hh=np.where(ok,np.maximum(h,-.004),0); A+=N*smooth(hh[:,None],1)
    return ribbon(L,R,N,smooth(W,2),th,mat,False,tint)
def frame(P,N,up=(0,1,0)):
    z=N/np.linalg.norm(N); y=np.array(up,float); y=y-z*(y@z); y/=np.linalg.norm(y); return np.stack([np.cross(y,z),y,z],1)
def soft(w,h,d,r=.35,n=(10,10,6),puff=.0,seed=0,noise=0.): # rounded, slightly stuffed box, base at z=0
    b=trimesh.creation.box((2,2,2)); 
    import itertools; V=[];F=[]
    def face(ax,sg,nu,nv):
        k=len(V); u=np.linspace(-1,1,nu+1); v=np.linspace(-1,1,nv+1)
        for a in u:
            for c in v: p=[0,0,0]; p[ax]=sg; p[(ax+1)%3]=a; p[(ax+2)%3]=c; V.append(p)
        for i in range(nu):
            for j in range(nv):
                q=[k+i*(nv+1)+j,k+(i+1)*(nv+1)+j,k+(i+1)*(nv+1)+j+1,k+i*(nv+1)+j+1]; q=q if sg>0 else q[::-1]; F.extend([[q[0],q[1],q[2]],[q[0],q[2],q[3]]])
    for ax in range(3):
        for sg in(1,-1): face(ax,sg,n[(ax+1)%3],n[(ax+2)%3])
    V=np.array(V,float); u,ix=np.unique(V.round(5),axis=0,return_inverse=True); F=ix.reshape(-1)[np.array(F)]; V=u; S=np.array([w,h,d])/2; rr=r*S.min(); inner=np.sign(V)*np.maximum(np.abs(V)*S-rr,0) if False else np.clip(V*S,-(S-rr),S-rr); q=V*S-inner; l=np.linalg.norm(q,axis=1,keepdims=True); out=np.where(l>1e-9,inner+q/np.maximum(l,1e-9)*rr,V*S)
    if puff: g=(1-(out[:,0]/S[0])**2)*(1-(out[:,1]/S[1])**2); out[:,2]+=np.where(out[:,2]>0,1,0)*g*puff
    if noise: rg=np.random.RandomState(seed); 
    if noise:
        for _ in range(6): k=rg.randn(3)*40; ph=rg.rand()*6.3; out+=np.sin(out@k+ph)[:,None]*noise/6*np.sign(out)
    out[:,2]+=d/2; return out,F
def place(vf,P,N,w,mat,up=(0,1,0),rot=0,tint=None,off=0.):
    v,f=vf; M=frame(P,N,up); c,s=np.cos(rot),np.sin(rot); v=v@np.array([[c,s,0],[-s,c,0],[0,0,1]]); return Part(v@M.T+P+M[:,2]*off,f,np.repeat(np.atleast_2d(w),len(v),0) if not np.isscalar(w) else w,mat,tint=tint)
def cyl_(r,h,n=20,bev=.15,axis='y'):
    b=bev*r; prof=[(0,-h/2),(r-b,-h/2),(r,-h/2+b),(r,h/2-b),(r-b,h/2),(0,h/2)]; return lathe(prof,n,axis)
def lathe(prof,n=24,axis='y'):
    V=[];F=[]; m=len(prof)
    for i in range(n):
        a=i/n*2*np.pi
        for r,y in prof: V.append([r*np.sin(a),y,r*np.cos(a)])
    for i in range(n):
        for j in range(m-1): a=i*m+j; b=((i+1)%n)*m+j; F+=[[a,b,b+1],[a,b+1,a+1]]
    V=np.array(V); F=np.array(F)
    if axis=='x': V=V[:,[1,0,2]]*[1,-1,1]
    if axis=='z': V=V[:,[0,2,1]]; F=F[:,::-1]
    return V,F
