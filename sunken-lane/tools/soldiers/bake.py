import sys,time,json,struct,io; from soldier import *; from PIL import Image; import meshoptimizer as mo, xatlas; from mos import simp
from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh; from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree
PT=SRC+'pt/'; Image.MAX_IMAGE_PIXELS=None
class Ray:
    def __init__(s,v,f): s.s=rs.EmbreeScene(); s.m=TriangleMesh(s.s,v[f].astype(np.float32)); 
    def hit(s,o,d,tmax=None):
        R=[]
        if not len(o): z=np.zeros(0); return z.astype(int),z,z,z
        for i in range(0,len(o),1<<20): r=s.s.run(o[i:i+(1<<20)].astype(np.float32),d[i:i+(1<<20)].astype(np.float32),output=1); R.append((r['primID'].copy(),r['tfar'].copy(),r['u'].copy(),r['v'].copy()))
        p,t,u,v=[np.concatenate(x) for x in zip(*R)]; return p,t,u,v
def lum(n,ch='d',size=1024): a=np.asarray(Image.open(f'{PT}{n}/{ch}.jpg').convert('L').resize((size,size)),float)/255; return a
def samp(a,u,v): # bilinear wrap
    h,w=a.shape[:2]; x=(u%1)*w-.5; y=(v%1)*h-.5; x0=np.floor(x).astype(int); y0=np.floor(y).astype(int); fx=x-x0; fy=y-y0; 
    if a.ndim==3: fx=fx[:,None]; fy=fy[:,None]
    g=lambda i,j:a[(y0+j)%h,(x0+i)%w]; return (g(0,0)*(1-fx)+g(1,0)*fx)*(1-fy)+(g(0,1)*(1-fx)+g(1,1)*fx)*fy
def tri(a,p,n,s): w=np.abs(n)**3; w/=w.sum(1,keepdims=True); return samp(a,p[:,2]/s,p[:,1]/s)*w[:,0]+samp(a,p[:,0]/s,p[:,2]/s)*w[:,1]+samp(a,p[:,0]/s,p[:,1]/s)*w[:,2]
def hp(a,s=40): return a/np.maximum(gaussian_filter(a,s,mode='wrap'),.02)
RS=np.random.RandomState(11); K=[(RS.randn(3),RS.rand()*6.3) for _ in range(40)]
def wr(p): # cloth wrinkle height: warped ridges, metres
    q=p*1.; q=q+.035*np.stack([np.sin(p@(k[0]*14)+k[1]) for k in K[:3]],1); h=0; 
    for i,(f,a) in enumerate(((22,1.),(34,.75),(52,.5),(80,.3),(22,1.),(36,.7),(60,.4))): k=K[5+i]; d=k[0]/np.linalg.norm(k[0]); s=np.sin(q@(d*f)+k[1]); h=h+a*(1-np.abs(s))**2.2
    return h/4.6
def geo(M,P,target,keepv=None):
    allv=np.vstack([p.v for p in P]); o=0; F=[]
    for p in P: F.append(p.f+o); o+=len(p.v)
    R=Ray(allv,np.vstack(F)); g=(1+5**.5)/2; n=64; i=np.arange(n)+.5; ph=np.arccos(1-2*i/n); th=2*np.pi*i*g; D=np.stack([np.cos(th)*np.sin(ph),np.sin(th)*np.sin(ph),np.cos(ph)],1); out=[]
    imp=lambda p:{'skin':2.1,'eye':.3,'helmet':1.7,'boot':.55,'cloth':1.1,'legs':.75,'brass':.5,'steel':.5,'leather':.9}.get(p.mat,.8); P2=[]
    for p in P: # drop faces nobody can ever see
        c=p.v[p.f].mean(1); a,b,e=p.v[p.f[:,0]],p.v[p.f[:,1]],p.v[p.f[:,2]]; nn=np.cross(b-a,e-a); ar=np.linalg.norm(nn,axis=1); nn/=np.maximum(ar,1e-12)[:,None]; vis=np.zeros(len(c),int)
        for d in D: k=(nn@d)>.12; q=np.where(k)[0]; pr,t,_,_=R.hit(c[q]+nn[q]*.0015,np.tile(d,(len(q),1))); vis[q]+=(pr<0)
        ok=(vis>=1)&(ar>1e-10); 
        if p.mat=='eye': ok[:]=nn[:,2]>.2
        if ok.sum()<4: continue
        p.vf=p.f[ok]; p.area=ar[ok].sum()/2; P2.append(p)
    tot=sum(p.area*imp(p)+.0012 for p in P2); res=[]
    for p in P2:
        u,ix=np.unique(p.v.round(6),axis=0,return_inverse=True); ix=ix.reshape(-1); f=ix[p.vf]; f=f[(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2])]; W=np.zeros((len(u),NB)); np.add.at(W,ix,p.w); W/=np.maximum(W.sum(1,keepdims=True),1e-9); t=max(16,int(target*(p.area*imp(p)+.0012)/tot)); dst=np.zeros(f.size,np.uint32); vv=u.astype(np.float32).copy(order='C'); N=normals(u,f).astype(np.float32).copy(order='C')
        f2=simp(f,vv,N,[.35]*3,t,.2) if len(f)>t else f; f2=f2 if len(f2) else f; us=np.unique(f2); mp=-np.ones(len(u),int); mp[us]=np.arange(len(us)); res.append((p,u[us],mp[f2],W[us]))
    return P2,res,R
lum_=lambda n,c={}: c.setdefault(n,hp(lum(n),60))
def bake(nat,TX=1536,out=1024,tris=8200,ship=None):
    M,P=build(nat); J={k[0]+('' if k[1]=='head' else '_'):[round(float(q),4) for q in v] for k,v in M.J.items() if not any(f in k[0] for f in('index','ring','pinky','thumb','Root')) }; J['palm_l']=M.palm['l'].round(4).tolist(); J['palm_r']=M.palm['r'].round(4).tolist(); bakeset(nat,[(nat,P,tris)],cols(nat),TX,out,(2300,560),dict(J=J),ship)
def bakeset(nat,groups,C,TX=1536,out=1024,lt=(2300,560),extra={},ship=None,man=True):
    t0=time.time(); P2=[];res=[];P=[];gi=[]
    for g,(gn,gp,gt) in enumerate(groups):
        for p in gp: p.v=p.v+[g*20.,0,0]
        a_,b_,_=geo(None,gp,gt); P2+=a_; res+=b_; gi+=[g]*len(b_); P+=gp
    gi=np.array(gi); allv=np.vstack([p.v for p in P]); o_=0; F_=[]
    for p in P: F_.append(p.f+o_); o_+=len(p.v)
    R=Ray(allv,np.vstack(F_)); at=xatlas.Atlas(); sc=lambda p:{'skin':1.55,'eye':.8,'boot':.8,'helmet':1.15}.get(p.mat,1.)
    for p,v,f,W in res: at.add_mesh((v*sc(p)).astype(np.float32),f.astype(np.uint32),normals(v,f).astype(np.float32))
    co=xatlas.ChartOptions(); co.max_cost=5; co.normal_deviation_weight=1.2; co.max_iterations=2; po=xatlas.PackOptions(); po.padding=4; po.resolution=TX; po.bilinear=True; at.generate(co,po); S=max(at.width,at.height); print(nat,'tris',sum(len(r[2]) for r in res),'atlas',at.width,at.height,'charts',at.chart_count,f'{time.time()-t0:.0f}s',flush=True)
    Vv=[];Ff=[];Uu=[];Ww=[];Pi=[];n=0
    for i,(p,v,f,W) in enumerate(res): vm,ix,uv=at.get_mesh(i); uv=uv*[at.width/S,at.height/S]; Vv.append(v[vm]); Ff.append(ix.astype(int)+n); Uu.append(uv); Ww.append(W[vm]); Pi.append(np.full(len(ix),i)); n+=len(vm)
    nv=[normals(v,f)[at.get_mesh(i)[0]] for i,(p,v,f,W) in enumerate(res)]; V=np.vstack(Vv);F=np.vstack(Ff);U=np.vstack(Uu);W=np.vstack(Ww);N=np.vstack(nv);PI=np.concatenate(Pi)
    T=TX; pid=-np.ones((T,T),int); px=np.zeros((T,T,3)); pn=np.zeros((T,T,3)) # rasterise the atlas
    for k,(a,b,c) in enumerate(F):
        A,B,D=U[a]*T,U[b]*T,U[c]*T; x0,y0=np.floor(np.minimum(np.minimum(A,B),D)-1).astype(int).clip(0,T-1); x1,y1=np.ceil(np.maximum(np.maximum(A,B),D)+1).astype(int).clip(0,T); X,Y=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5); den=(B[1]-D[1])*(A[0]-D[0])+(D[0]-B[0])*(A[1]-D[1]); 
        if abs(den)<1e-9: continue
        w0=((B[1]-D[1])*(X-D[0])+(D[0]-B[0])*(Y-D[1]))/den; w1=((D[1]-A[1])*(X-D[0])+(A[0]-D[0])*(Y-D[1]))/den; w2=1-w0-w1; e=-.02; m=(w0>=e)&(w1>=e)&(w2>=e); yy,xx=np.where(m); yy+=y0; xx+=x0; w=np.stack([w0[m],w1[m],w2[m]],1); pid[yy,xx]=PI[k]; px[yy,xx]=w@V[[a,b,c]]; pn[yy,xx]=w@N[[a,b,c]]
    msk=pid>=0; I=pid[msk]; X=px[msk]; NL=pn[msk]; NL/=np.maximum(np.linalg.norm(NL,axis=1,keepdims=True),1e-9); L=len(I); HN=NL.copy(); HP=X.copy(); alb=np.zeros((L,3)); rough=np.zeros(L); metal=np.zeros(L); sss=np.zeros(L)
    soil=lum('excavated_soil_wall'); soil=soil/gaussian_filter(soil,160,mode='wrap'); mud=lum('brown_mud_03'); mud=mud/mud.mean(); lin=hp(lum('rough_linen')); cab=hp(lum('denim_fabric_c' if False else 'caban')); lea=hp(lum('fabric_leather_02'),80); pnt=hp(lum('green_metal_rust'),120); rustm=lum('rusty_metal_04')
    TEX={}
    def tex(p):
        if p in TEX: return TEX[p]
        a=np.asarray(Image.open(p).convert('RGB').resize((2048,2048)),float)/255; TEX[p]=a; return a
    skint={'us':'young_caucasian_male/young_lightskinned_male_diffuse.png','de':'young_caucasian_male2/young_lightskinned_male_diffuse2.png','jp':'young_asian_male/young_lightskinned_male_diffuse3.png'}.get(nat,'middleage_caucasian_male/middleage_lightskinned_male_diffuse.png'); nmap={'S':X_+'sys/clothes/male_casualsuit01/male_casualsuit01_normal.png','RB':X_+'shoes03/clothes/punkduck_riding_boots/riding_boots_norm.png','BB':X_+'shoes03/clothes/mindfront_shoes_biker_boots_male/Shoes_Biker_Boots_NRM.png'}
    for i,(p,_,_,_) in enumerate(res):
        k=np.where(I==i)[0]; 
        if not len(k): continue
        r=Ray(p.v,p.vf); x,n=X[k],NL[k]; best=np.full(len(k),9.); tid=-np.ones(len(k),int); bu=np.zeros(len(k)); bv=np.zeros(len(k))
        for sg in(1,-1):
            e=.014; pr,t,u,v=r.hit(x+n*e*sg,-n*sg); d=np.abs(t-e); ok=(pr>=0)&(d<best)&(d<.03); best[ok]=d[ok]; tid[ok]=pr[ok]; bu[ok]=u[ok]; bv[ok]=v[ok]
        ms=tid<0
        if ms.any(): c=p.v[p.vf].mean(1); tid[ms]=cKDTree(c).query(x[ms])[1]; bu[ms]=bv[ms]=1/3
        u_,ix=np.unique(p.v.round(6),axis=0,return_inverse=True); ix=ix.reshape(-1); vn=normals(u_,ix[p.f])[ix]; f=p.vf[tid]; bc=np.stack([1-bu-bv,bu,bv],1)[:,:,None]; n2=(vn[f]*bc).sum(1); n2/=np.maximum(np.linalg.norm(n2,axis=1,keepdims=True),1e-9); hx=(p.v[f]*bc).sum(1); uv=None
        if p.uv is not None:
            fi=getattr(p,'_fi',None)
            key={tuple(q):j for j,q in enumerate(map(tuple,p.f))}; jj=np.array([key[tuple(q)] for q in map(tuple,p.vf)])[tid]; ft=p.ft[jj]; uv=(p.uv[ft]*bc).sum(1); sr=getattr(p,'src',None)
            if p.tex in nmap or sr:
                nm=tex(sr['n'] if sr else nmap[p.tex])*2-1; e1=p.v[f[:,1]]-p.v[f[:,0]]; e2=p.v[f[:,2]]-p.v[f[:,0]]; d1=p.uv[ft[:,1]]-p.uv[ft[:,0]]; d2=p.uv[ft[:,2]]-p.uv[ft[:,0]]; det=d1[:,0]*d2[:,1]-d2[:,0]*d1[:,1]; det=np.where(np.abs(det)<1e-12,1e-12,det); Tn=(e1*d2[:,1:]-e2*d1[:,1:])/det[:,None]; Tn-=n2*(Tn*n2).sum(1,keepdims=True); Tn/=np.maximum(np.linalg.norm(Tn,axis=1,keepdims=True),1e-9); Bn=np.cross(n2,Tn)*np.sign(det)[:,None]; q=samp(nm,uv[:,0],1-uv[:,1]); q[:,:2]*=1.5; n2=Tn*q[:,:1]+Bn*q[:,1:2]+n2*np.maximum(q[:,2:],.2); n2/=np.linalg.norm(n2,axis=1,keepdims=True)
        m=p.mat; cl={'cloth':1,'legs':1.1,'canvas':.55,'wool':.8,'shelter':.9,'wrap':.3,'gaiter':.45,'web':.12}.get(m,0); y=hx[:,1]
        if cl: 
            amp=.0052*cl*(.65 if p.tex=='S' else 1); jt=1+1.0*np.exp(-((y-.53)/.1)**2)*(m=='legs')+.7*np.exp(-((y-.9)/.09)**2); e=.004; h0=wr(hx); g=np.stack([wr(hx+np.eye(3)[a]*e)-h0 for a in range(3)],1)/e*amp*np.asarray(jt)[:,None]; g-=n2*(g*n2).sum(1,keepdims=True); n2=n2-np.clip(g,-.7,.7); n2/=np.linalg.norm(n2,axis=1,keepdims=True)
        HN[k]=n2; HP[k]=hx; base=np.array(p.tint if p.tint else C[m]); b=np.tile(base**2.2,(len(k),1)); s1=tri(soil,hx+i*.37,n2,.8); rg=.93; mt=0
        if m in('cloth','legs','canvas','wool','shelter','wrap','gaiter','web'): f1=tri(cab if m in('wool','cloth','legs') else lin,hx,n2,.16); h=wr(hx) if cl else .5; b*=((.6+.4*s1)**1.6*(.75+.25*f1)*(.9+.24*np.asarray(h)))[:,None]; b=b*(1-.12*np.clip(s1-1,-.3,.6)[:,None]); rg=.95
        elif m in('leather','boot'): f1=tri(lea,hx+i*.21,n2,.22); b*=(.55+.45*f1)[:,None]**1.4; rg=.52 if m=='boot' else .58
        elif m in('helmet','tin'): f1=tri(pnt,hx+.13,n2,.35); ch=sm(.40,.30,tri(rustm,hx+.4,n2,.45))*.5; b*=(.5+.5*f1)[:,None]**1.3*(.6+.4*s1)[:,None]; b=b*(1-ch[:,None])+np.array([.055,.045,.035])*ch[:,None]; rg=.68
        elif m=='steel': rg=.42; mt=.8
        elif m=='brass': rg=.45; mt=.75
        elif m=='skin': q=samp(tex(X_+'sys/skins/'+skint)**2.2,uv[:,0],1-uv[:,1]); g=np.array({'jp':(.80,.70,.60),'it':(.74,.62,.52),'fr':(.78,.68,.6)}.get(nat,(.80,.70,.63))); b=q*g*(.72+.28*s1)[:,None]; rg=.56; sss[k]=1
        elif m=='scan': q=samp(tex(p.src['d'])**2.2,uv[:,0],1-uv[:,1]); b=q*.8; ar_=samp(tex(p.src['a']),uv[:,0],1-uv[:,1]); rg=ar_[:,1]; mt=ar_[:,2]
        elif m=='wood': f1=tri(lum_('dark_wooden_planks'),hx[:,[1,0,2]]*[1,1,1]+i*.17,n2[:,[1,0,2]],.5); b*=(.35+.65*f1)[:,None]**1.2*(.7+.3*s1)[:,None]; rg=.5
        elif m=='gun': f1=tri(pnt,hx+.13,n2,.3); b*=(.75+.25*f1)[:,None]; rg=.42; mt=.65
        elif m=='eye': zz=n2[:,2]; b=np.where((zz>.965)[:,None],[.012,.01,.008],np.where((zz>.86)[:,None],[.06,.045,.03],[.42,.38,.34])); rg=.15
        # mud and dust, heaviest low down, on knees, elbows and seat
        lo=sm(.42,.0,y)*.95+.5*np.exp(-((y-.53)/.09)**2)*(n2[:,2]>-.2)*(m=='legs')+.18*sm(1.1,.5,y)+.22*(m in('canvas','shelter')); mk=sm(.62,1.15,tri(mud,hx+1.7,n2,.5)*.55+lo) if man and m not in('skin','eye') else .0*y; mk=np.clip(mk*.72,0,.8); mc=np.array([.115,.082,.052])*(.6+.4*tri(mud,hx,n2,.23))[:,None]; b=b*(1-mk[:,None])+mc*mk[:,None]; alb[k]=b; rough[k]=np.asarray(rg)*(1-mk)+.95*mk; metal[k]=mt*(1-mk)
    # ambient occlusion on a half-size grid
    step=2; gy,gx=np.where(msk); sel=(gy%step==0)&(gx%step==0); si=np.where(sel)[0]; o=HP[si]+NL[si]*.004; nq=HN[si]*.5+NL[si]*.5; nq/=np.linalg.norm(nq,axis=1,keepdims=True); hc=np.zeros(len(si)); hw=np.zeros(len(si)); n=72; j=np.arange(n)+.5; ph=np.arccos(1-2*j/n); th=2*np.pi*j*1.61803399; D=np.stack([np.cos(th)*np.sin(ph),np.sin(th)*np.sin(ph),np.cos(ph)],1)
    for d in D: c=nq@d; q=np.where(c>.05)[0]; pr,t,_,_=R.hit(o[q],np.tile(d,(len(q),1))); occ=np.where(pr>=0,np.clip(1-t/.45,0,1)**.8,0); hc[q]+=c[q]*(1-occ); hw[q]+=c[q]
    ao=hc/np.maximum(hw,1e-6); full=np.full((T//step+1,T//step+1),np.nan); full[gy[si]//step,gx[si]//step]=ao; bad=np.isnan(full); ii=distance_transform_edt(bad,return_distances=False,return_indices=True); full=full[tuple(ii)]; AO=samp(gaussian_filter(full,.6),(gx+.5)/T*(T/step)/full.shape[1],(gy+.5)/T*(T/step)/full.shape[0]); AO=np.clip(AO*1.04,0,1)
    alb*=(.62+.38*AO)[:,None]
    def img(a,c): z=np.zeros((T,T,c)); z[msk]=a.reshape(L,c); ii=distance_transform_edt(~msk,return_distances=False,return_indices=True); return z[tuple(ii)]
    A=img(alb,3); Nn=img(HN,3); O=img(np.stack([AO,rough,sss if man else metal],1),3)
    def rz(a,s): f=[np.asarray(Image.fromarray(a[:,:,c].astype(np.float32),'F').resize((s,s),Image.BOX if T%s==0 else Image.LANCZOS)) for c in range(a.shape[2])]; return np.stack(f,2)
    A=np.clip(rz(A,out),0,1)**(1/2.2); Nn=rz(Nn,out); Nn/=np.maximum(np.linalg.norm(Nn,axis=2,keepdims=True),1e-6); O=np.clip(rz(O,512),0,1); O[:,:,2]=np.maximum(O[:,:,2],0)
    im=lambda a:Image.fromarray((a*255+.5).clip(0,255).astype(np.uint8)); d=ship or 'out'; import os; os.makedirs(d,exist_ok=True); im(A).save(f'{d}/{nat}_c.webp',quality=86,method=5); im(Nn*.5+.5).save(f'{d}/{nat}_n.jpg',quality=88,subsampling=0); im(O).save(f'{d}/{nat}_m.webp',quality=80,method=5)
    # levels of detail share the vertex buffer
    VG=gi[np.concatenate([np.full(len(v),i) for i,v in enumerate(Vv)])]; FG=gi[PI]; V=V-np.stack([VG*20.,0*VG,0*VG],1); LOD=[]
    for g in range(len(groups)):
        lods=[F[FG==g]]; vv=V.astype(np.float32).copy(order='C'); at_=np.hstack([U,N*.25]).astype(np.float32).copy(order='C'); base=len(lods[0])
        for t,er in zip([x if man else max(24,int(base*x)) for x in lt],(.5,1.)):
            src=lods[-1]; f2=simp(src,vv,at_,[.6,.6,.2,.2,.2],t,er,mo.SIMPLIFY_PRUNE)
            if len(f2)>t*1.5: dst=np.zeros(src.size,np.uint32); k=mo.simplify_sloppy(dst,src.astype(np.uint32).ravel(),vv,target_index_count=t*3,target_error=1.); f3=dst[:k].reshape(-1,3).astype(int); f2=f3 if len(f3)>t*.4 else f2
            lods.append(f2 if len(f2) else src)
        LOD.append(lods)
    od=np.argsort(-W,1)[:,:4]; w4=np.take_along_axis(W,od,1); w4/=w4.sum(1,keepdims=True); w8=np.round(w4*255).astype(int); w8[:,0]+=255-w8.sum(1)
    order=np.full(len(V),-1); seq=np.concatenate([f.ravel() for L_ in LOD for f in L_[::-1]]); _,fi=np.unique(seq,return_index=True); us=seq[np.sort(fi)]; order[us]=np.arange(len(us)); V,N,U,od,w8=[a[us] for a in(V,N,U,od,w8)]; LOD=[[order[f] for f in L_] for L_ in LOD]
    bl=[(V*8192).round().astype('<i2'),(N*127).round().astype('i1'),(U*65535).round().clip(0,65535).astype('<u2'),od.astype('u1'),w8.astype('u1')]+[f.astype('<u2').ravel() for L_ in LOD for f in L_]; hd=json.dumps(dict(nv=len(V),sets={groups[g][0]:[len(f) for f in LOD[g]] for g in range(len(groups))},**extra)).encode(); hd+=b' '*((-len(hd))%4); b=struct.pack('<I',len(hd))+hd
    for a in bl: q=a.tobytes(); b+=q+b'\0'*((-len(q))%4)
    open(f'{d}/{nat}.bin','wb').write(b); print(nat,'verts',len(V),{groups[g][0]:[len(f) for f in LOD[g]] for g in range(len(groups))},'kb',len(b)//1024,[os.path.getsize(f'{d}/{nat}_{x}')//1024 for x in('c.webp','n.jpg','m.webp')],f'{time.time()-t0:.0f}s',flush=True)
    S=trimesh.Scene(); n0=0
    for g in range(len(groups)):
        for q,f in enumerate(LOD[g][:3 if man else 1]): u=U.copy(); u[:,1]=1-u[:,1]; uf=np.unique(f); mp=np.zeros(len(V),int); mp[uf]=np.arange(len(uf)); m=trimesh.Trimesh(V[uf]+([q*1.6,0,0] if man else [0,.32*(g//3),(g%3-1)*1.35]),mp[f],process=False,vertex_normals=N[uf]); m.visual=trimesh.visual.TextureVisuals(uv=u[uf],material=trimesh.visual.material.PBRMaterial(baseColorTexture=im(A),roughnessFactor=.8,metallicFactor=0,doubleSided=True)); S.add_geometry(m)
    S.export(f'bk_{nat}.glb')
X_=X
if __name__=='__main__': [bake(n,ship=SHIP) for n in sys.argv[1:]]
