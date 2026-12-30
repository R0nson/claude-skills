import sys; from parts import *
LOOK=dict(us=('#6d6640','#6f6a48','#4a4a2c','#8a7d56'),ua=('#7d6f49','#6b6040','#4c5233','#6b4f33'),ru=('#85764f','#77693f','#4a5030','#5e4630'),it=('#6f7358','#6b6e55','#5d6144','#4b4a35'),de=('#5a6150','#5c5f54','#474b41','#2f2c27'),jp=('#7e7349','#7a6f48','#5f5a37','#6a4a2c'),fr=('#7a6a47','#75674a','#4e5236','#5c4428'))
G=dict(E='suits03/clothes/elvs_emt_uniform_jacket_male',P='suits03/clothes/elvs_emt_uniform_pants_male',S='sys/clothes/male_casualsuit01',L='sys/clothes/male_elegantsuit01',Q='sys/clothes/male_casualsuit05',RB='shoes03/clothes/punkduck_riding_boots',BB='shoes03/clothes/mindfront_shoes_biker_boots_male',AB='shoes01/clothes/toigo_ankle_boots_male',HM='hats02/clothes/mrgreaterthan_m1_helmet')
TORSO=[0,1,16,17,18,19]; 
def comps(p): # connected component id per face
    import scipy.sparse as sp, scipy.sparse.csgraph as cg; u,ix=np.unique(p.v.round(5),axis=0,return_inverse=True); f=ix.reshape(-1)[p.f]; g=sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),shape=(len(u),)*2); n,l=cg.connected_components(g,False); return l[f[:,0]]
def upper(p,cut=1.0): # keep the shirt or jacket half of a one-piece suit
    l=comps(p); keep=np.zeros(len(p.f),bool); 
    for i in np.unique(l):
        k=l==i; y=p.v[p.f[k]][:,:,1]
        if y.max()>cut+.14: keep|=k
    return p.cut(keep)
def lower(p):
    l=comps(p); keep=np.zeros(len(p.f),bool)
    for i in np.unique(l):
        k=l==i; y=p.v[p.f[k]][:,:,1]
        if y.min()<.5 and y.max()<1.2: keep|=k
    return p.cut(keep)
def cinch(p,y,amt,h=.09,cz=0): # gather cloth under a belt, with pleats above and below
    v=p.v; arms=p.w[:,[3,4,5,6,14,15]].sum(1); dy=v[:,1]-y; g=np.exp(-(dy/h)**2)*(1-arms); a=np.arctan2(v[:,0],v[:,2]-cz); pl=(np.sin(a*17+np.sin(a*3)*2)*.0035+np.sin(a*29+1)*.002)*np.exp(-((np.abs(dy)-.045)/.05)**2)*(1-arms); k=1-amt*g; v[:,0]*=k; v[:,2]=(v[:,2]-cz)*k+cz; r=np.hypot(v[:,0],v[:,2]-cz)+1e-6; v[:,0]+=v[:,0]/r*pl; v[:,2]+=(v[:,2]-cz)/r*pl
def skirt(S,y0,y1,flare,mat,n=120,m=22,slit=True,cz=-.005): # tunic or coat tail hanging from the belt
    a=np.linspace(0,2*np.pi,n,endpoint=False); d=np.stack([np.sin(a),0*a,np.cos(a)],1); V=[];W=[]; prev=None; rs=np.random.RandomState(4); ph=rs.rand(6)*6.3
    for j in range(m):
        t=j/(m-1); y=y0+(y1-y0)*t; o=np.stack([d[:,0]*.6,0*a+y,cz+d[:,2]*.6],1); P,N,w=fill(*S.hit(o,-d)); r=np.hypot(P[:,0],P[:,2]-cz); r=np.maximum(smooth(r[:,None],5,True)[:,0],r)+.006; 
        if prev is not None: r=np.maximum(r,prev*(1-.004)); 
        prev=r.copy(); fold=(np.sin(a*9+ph[0]+t*1.2)*.5+np.sin(a*15+ph[1]-t)*.35+np.sin(a*23+ph[2]+2*t)*.22)*(.002+.013*t**1.2); r=r*(1+flare*t)+fold; V.append(np.stack([d[:,0]*r,0*a+y,cz+d[:,2]*r],1)); ww=w.copy(); 
        q=np.zeros(NB); q[0]=1; leg=np.clip((ww[:,[7,9]]).sum(1),0,1)*.75*t; L=sm(-.06,.06,V[-1][:,0]); ww=np.outer(1-leg,q); ww[:,7]+=leg*L; ww[:,9]+=leg*(1-L); W.append(ww)
    V=np.vstack(V); W=np.vstack(W); F=[]
    for j in range(m-1):
        for i in range(n):
            if slit and j>3 and i==n//2: continue
            q=[j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i]; F+=[[q[0],q[2],q[1]],[q[0],q[3],q[2]]]
    F=np.array(F); k=len(V); nn=normals(V,F); V=np.vstack([V,V-nn*.004]); return Part(V,np.vstack([F,F[:,::-1]+k]),np.vstack([W,W]),mat)
def wraps(S,side,y0,y1,mat,turns=9,th=.004,n=40,m=70,tint=None): # puttee: a spiral of cloth round the calf
    M=[]; W=[]; a=np.linspace(0,2*np.pi,n,endpoint=False); d=np.stack([np.sin(a),0*a,np.cos(a)],1); ck=S.V[(np.abs(S.V[:,1]-(y0+y1)/2)<.12)&(S.V[:,0]*side>0)].mean(0); 
    for j in range(m):
        y=y0+(y1-y0)*j/(m-1); k=(np.abs(S.V[:,1]-y)<.03)&(S.V[:,0]*side>0); c=S.V[k].mean(0) if k.any() else ck; o=np.stack([c[0]+d[:,0]*.09,0*a+y,c[2]+d[:,2]*.09],1); P,N,w=fill(*S.hit(np.array([c[0],y,c[2]])+d*.0+0,d)); r=np.hypot(P[:,0]-c[0],P[:,2]-c[2]); r=np.maximum(smooth(r[:,None],4,True)[:,0],r-.002); ph=(j/(m-1)*turns+a/(2*np.pi)*side)%1; r=r+th*(.35+.9*(1-ph)**.6)+.002*np.sin(a*3+j*.13); M.append(np.stack([c[0]+d[:,0]*r,0*a+y,c[2]+d[:,2]*r],1)); W.append(one(8 if side>0 else 10,n))
    V=np.vstack(M); F=[]
    for j in range(m-1):
        for i in range(n): q=[j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i]; F+=[[q[0],q[1],q[2]],[q[0],q[2],q[3]]]
    return Part(V,F,np.vstack(W),mat,tint=tint)
HEL={ # rim radius multiplier and drop by direction, dome profile
 'm1':dict(R=(.118,.139),top=.171,rim=lambda c,s:(.012+.012*sm(.55,1,c),-.012-.012*sm(.3,1,-c)*0+.004*sm(.6,1,c)),pw=2.35),
 'ssh40':dict(R=(.12,.14),top=.172,rim=lambda c,s:(.016+.008*sm(.4,1,c)+.006*sm(.2,1,-c),-.03+.018*sm(.45,1,c)),pw=2.2),
 'm33':dict(R=(.119,.14),top=.166,rim=lambda c,s:(.008+.006*sm(.5,1,c)+.008*sm(.4,1,-c),-.032+.03*sm(.35,1,c)),pw=2.3),
 'stahl':dict(R=(.12,.139),top=.167,rim=lambda c,s:(.024*sm(-.35,.35,-c)+.022*np.abs(s)*sm(-.7,.2,-c)+.03*sm(.62,.98,c)+.006,-.05+.052*sm(.3,.8,c)),pw=2.5),
 't90':dict(R=(.115,.132),top=.172,rim=lambda c,s:(.013+.004*c,-.006),pw=2.0),
 'adrian':dict(R=(.114,.135),top=.15,rim=lambda c,s:(.03+.014*np.abs(c),-.014),pw=2.25)}
def helmet(kind,cy,cz,mat='helmet'):
    H=HEL[kind]; n=112; m=26; a=np.linspace(0,2*np.pi,n,endpoint=False); s,c=np.sin(a),np.cos(a); fl,dr=H['rim'](c,s); fl=np.broadcast_to(fl,a.shape); dr=np.broadcast_to(dr,a.shape); rx,rz=H['R']; base=(np.abs(s/rx)**2.15+np.abs(c/rz)**2.15)**(-1/2.15); V=[]; pw=H['pw']; hb=.03
    ys=np.linspace(0,1,m)
    for t in ys: V.append(np.stack([s*base*(1-t**pw)**(1/pw),0*a+hb+(H['top']-hb)*t,c*base*(1-t**pw)**(1/pw)],1))
    top=V; bot=[]; K=12
    for j in range(K): # wall then flared rim
        t=1-j/K; e=t**2.6 if kind not in('adrian','t90') else t**(5 if kind=='t90' else 6); bot.append(np.stack([s*(base+fl*e),hb+(dr-hb)*t-.0*e,c*(base+fl*e)],1))
    lip=[np.stack([s*(base+fl+.0025),dr-.003,c*(base+fl+.0025)],1),np.stack([s*(base+fl-.002),dr-.005,c*(base+fl-.002)],1),np.stack([s*(base+fl*.4-.006),dr*.7+hb*.3,c*(base+fl*.4-.006)],1),np.stack([s*(base-.01),0*a+hb+.02,c*(base-.01)],1),np.stack([s*.02,0*a+hb+.06,c*.02],1)]
    R=lip[::-1]+bot+top; V=np.vstack(R); q=len(R); F=[]
    for j in range(q-1):
        for i in range(n): b=[j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i]; F+=[[b[0],b[1],b[2]],[b[0],b[2],b[3]]]
    P=[Part(V+[0,cy,cz],F,2,mat)]
    if kind=='adrian':
        t=np.linspace(-1,1,30); V=[]
        for u in t:
            ang=u*1.25; z=np.sin(ang)*.135; y=hb+(.15-hb)*max(0,1-abs(np.sin(ang))**2.25)**(1/2.25); h=.021*(1-abs(u)**4)+.002
            for x,k in((-.011,-.012),(-.009,.7),(0,1),(.009,.7),(.011,-.012)): V.append([x,y+(h*k if k>0 else k),z*(1+.06*max(k,0))])
        F=[]; 
        for i in range(29):
            for j in range(4): b=[i*5+j,i*5+j+1,i*5+j+6,i*5+j+5]; F+=[[b[0],b[2],b[1]],[b[0],b[3],b[2]]]
        P.append(Part(np.array(V)+[0,cy,cz],F,2,mat)); P.append(place(soft(.036,.042,.006,.9,(6,6,2)),np.array([0,cy+.062,cz+.138]),np.array([0,.25,1]),2,'brass'))
    if kind=='t90': P.append(place(lathe([(0,0),(.013,0),(.011,.004),(0,.005)],5,'z'),np.array([0,cy+.07,cz+.128]),np.array([0,.3,1]),2,'brass'))
    if kind in('ssh40','m33','stahl'):
        for A in((.95,-.95,2.5,-2.5,1.6,-1.6) if kind=='ssh40' else (1.35,-1.35,3.14)): r=(abs(np.sin(A)/rx)**2.15+abs(np.cos(A)/rz)**2.15)**(-1/2.15); P.append(place(lathe([(0,0),(.006,0),(.004,.003),(0,.0035)],10,'z'),np.array([np.sin(A)*(r+.0005),cy+.034,cz+np.cos(A)*(r+.0005)]),np.array([np.sin(A),.05,np.cos(A)]),2,mat))
    return P
def pouchset(S,y,items,w=None):
    out=[]
    for ang,sz,fn in items:
        d=np.array([np.sin(ang),0,np.cos(ang)]); P,N,W=S.hit(np.array([d[0]*.6,y,d[2]*.6]),-d); 
        if np.isnan(P[0,0]): continue
        nn=N[0]*[1,.25,1]; q=W[0]*0; q[0]=.7; q[16]=.3; out+=fn(P[0]-nn*.006,nn,q,*sz)
    return out
def pouch(P,N,W,w,h,d,mat='web',flap=.5,stud='brass',tint=None):
    N=N/np.linalg.norm(N); r=[place(soft(w,h,d,.42,(8,10,6),d*.12,3,.0006),P,N,W,mat,tint=tint)]; F=frame(P,N); up=F[:,1]
    r.append(place(soft(w*1.05,h*flap,.007,.9,(8,6,2),.002),P+up*(h*(.5-flap/2)+.002)+F[:,2]*(d*1.02),N,W,mat,tint=tint)); r.append(place(soft(w*1.05,d*1.05,.006,.9,(8,4,2)),P+up*(h*.5)+F[:,2]*d*.5,up,W,mat,up=F[:,2],tint=tint))
    if stud: r.append(place(lathe([(0,0),(.006,0),(.004,.004),(0,.005)],8,'z'),P+up*(h*(.5-flap)+.016)+F[:,2]*(d*1.02+.006),N,W,stud))
    return r
def kpouch(P,N,W,mat='leather',**k): # three-cell rifle pouch
    F=frame(P,N); r=[]
    for i in(-1,0,1): r+=pouch(P+F[:,0]*i*.05,N,W,.047,.078,.036,mat,.42,'steel',**k)
    return r
def roll(c0,c1,r,mat,w,ties=2,tint=None,n=22,m=26):
    c0,c1=np.array(c0,float),np.array(c1,float); ax=c1-c0; L=np.linalg.norm(ax); ax/=L; V=[]; 
    t=np.linspace(0,1,m); f=frame(c0,ax,(0,1,.01)); 
    for u in t:
        e=1 if .05<u<.95 else .82 if .01<u<.99 else .4; tie=1-.12*sum(np.exp(-((u-q)/.025)**2) for q in(.22,.78)); 
        for i in range(n): a=i/n*2*np.pi; rr=r*e*tie*(1+.05*np.sin(a*2+u*9)+.02*np.sin(a*5+u*14)); V.append(c0+ax*L*u+f[:,0]*np.cos(a)*rr+f[:,1]*np.sin(a)*rr)
    F=[]
    for j in range(m-1):
        for i in range(n): b=[j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i]; F+=[[b[0],b[1],b[2]],[b[0],b[2],b[3]]]
    k=len(V); V.append(c0); V.append(c1)
    for i in range(n): F+=[[k,(i+1)%n,i],[k+1,(m-1)*n+i,(m-1)*n+(i+1)%n]]
    out=[Part(V,F,w,mat,tint=tint)]
    for q in(.22,.78): v,ff=lathe([(r*.86,-.009),(r*.98,-.008),(r*.98,.008),(r*.86,.009)],n); g=np.stack([f[:,0],ax,-f[:,1]],1); out.append(Part(v@g.T+c0+ax*L*q,ff,w,'leather'))
    return out
def horseshoe(S,r,mat,tint=None,n=16,m=64): # greatcoat rolled over the left shoulder
    a=np.linspace(0,2*np.pi,m,endpoint=False); V=[];W=[]; ax=np.array([.62,.785,0]); cx=np.array([0,1.17,0]); 
    pts=[]; 
    for q in a:
        d=np.sin(q)*np.array([.60,.80,0])+np.cos(q)*np.array([0,0,1.]); P,N,w=S.hit(cx+d*.7,-d); pts.append((P[0],N[0],w[0]))
    P=np.array([p[0] for p in pts]); N=np.array([p[1] for p in pts]); w=np.array([p[2] for p in pts]); P,N,w=fill(P,N,w); rad=np.linalg.norm(P-cx,axis=1); D=(P-cx)/rad[:,None]; rad=np.maximum(smooth(rad[:,None],4,True)[:,0],rad-.01); C=cx+D*(rad+r*.72)[:,None]; C=smooth(C,2,True); T=np.roll(C,-1,0)-np.roll(C,1,0); T/=np.linalg.norm(T,axis=1,keepdims=True); w=smooth(w,4,True); w[:,[3,4,5,6]]=0; w/=w.sum(1,keepdims=True)
    for i in range(m):
        z=D[i]-T[i]*(D[i]@T[i]); z/=np.linalg.norm(z); x=np.cross(T[i],z); tie=1-.16*max(np.exp(-((i-q)/1.2)**2) for q in(m*.68,m*.74)); 
        for j in range(n): b=j/n*2*np.pi; rr=r*tie*(1+.05*np.sin(b*3+i*.6)+.03*np.sin(b*5-i*.37)); V.append(C[i]+x*np.cos(b)*rr*1.05+z*np.sin(b)*rr*.9); W.append(w[i])
    F=[]
    for i in range(m):
        for j in range(n): b=[i*n+j,i*n+(j+1)%n,((i+1)%m)*n+(j+1)%n,((i+1)%m)*n+j]; F+=[[b[0],b[2],b[1]],[b[0],b[3],b[2]]]
    return Part(V,F,np.array(W),mat,tint=tint)
def build(nat):
    face='asian' if nat=='jp' else 'caucasian'; M=Man({f'macrodetails/{face}-male-young':1,'macrodetails/universal-male-young-averagemuscle-averageweight':.75,'macrodetails/universal-male-young-averagemuscle-minweight':.25}); P=[]; hide=set(); high=nat in('de','ua','ru')
    top={'us':'S','ua':'S','ru':'S','it':'L','de':'E','jp':'S','fr':'E'}[nat]; by=1.035
    j,h=M.garment(G[top],'cloth',{'S':'S','L':'L','E':None}[top]); hide|=set(h)
    if top!='E': j=upper(j)
    if top=='S': k=j.v[j.f][:,:,1].mean(1)>(.985 if nat!='us' else 1.0); j.cut(k)
    arms=j.w[:,[3,4,5,6,14,15]].sum(1); 
    if top=='E':
        l=.0 if nat=='de' else .0; j.v[:,[0]]*=1-.05*(1-arms)[:,None]; 
        if nat=='fr': y=j.v[:,1]; low=np.maximum(0,.99-y)*(1-arms); j.v[:,1]-=low*.75; r=1+low*.35; j.v[:,0]*=r; j.v[:,2]*=r
        if nat=='de': y=j.v[:,1]; low=np.maximum(0,.99-y)*(1-arms); j.v[:,1]+=low*.12
    if nat!='us': cinch(j,by,.075 if top=='E' else .045 if top=='L' else .03,.08)
    P.append(j)
    p,h=M.garment(G['P'],'legs'); hide|=set(h); lb=p.w[:,[8,10,12,13]].sum(1)
    if True: # gather trousers into boots, puttees or leggings
        y=p.v[:,1]; edge=.385 if high else .355; k=p.v[p.f][:,:,1].max(1)>edge-.05; p.cut(k)
        for s,b in((1,'calf_l'),(-1,'calf_r')):
            A,B=M.J[(b,'head')],M.J[(b,'tail')]; q=(p.v[:,0]*s>0)&(y<edge+.12); t=(p.v[q,1]-A[1])/(B[1]-A[1]); c=A+(B-A)*t[:,None]; g=sm(edge+.09,edge-.005,p.v[q,1]); d=p.v[q]-c; r=np.hypot(d[:,0],d[:,2]); tr=.049 if high else .05; bl=np.exp(-((p.v[q,1]-edge-.075)/.03)**2)*.012; nr=r*(1-g)+np.minimum(r,tr)*g+bl; k=nr/np.maximum(r,1e-6); p.v[q,0]=c[:,0]+d[:,0]*k; p.v[q,2]=c[:,2]+d[:,2]*k
        if nat in('ua','ru','fr','jp'): # breeches
            for s in(1,-1): q=(p.v[:,0]*s>0); g=np.exp(-((p.v[q,1]-.70)/.09)**2); p.v[q,0]+=s*g*.018*sm(.06,.16,np.abs(p.v[q,0])); 
    P.append(p)
    skin,_=M.skin([],{'l':(34,42,34,8,14,12),'r':(56,66,44,16,26,22)},),0; bodyP=skin; k=(bodyP.w[:,[2,17,14,15]].sum(1)+(bodyP.w[:,[4,6]].sum(1))*(bodyP.v[:,1]<1.17)+bodyP.w[:,[1,18,19]].sum(1)*(bodyP.v[:,1]>1.38)*(np.abs(bodyP.v[:,0])<.1)>.5); full=bodyP.cp(); hs=bodyP.cp().cut(k[bodyP.f].all(1))
    boot,h=M.garment(G['RB' if high else 'BB'],'boot','RB' if high else 'BB'); y=boot.v[:,1]; boot.v[:,1]=np.where(y>.13,.13+(y-.13)*(.76 if high else .55),y)
    
    if high: 
        for s,b in((1,'calf_l'),(-1,'calf_r')): A,B=M.J[(b,'head')],M.J[(b,'tail')]; q=(boot.v[:,0]*s>0)&(boot.v[:,1]>.12); t=(boot.v[q,1]-A[1])/(B[1]-A[1]); c=A+(B-A)*t[:,None]; g=sm(.12,.3,boot.v[q,1]); d=boot.v[q]-c; cr=np.sin(boot.v[q,1]*95+np.arctan2(d[:,0],d[:,2])*2)*.003*np.exp(-((boot.v[q,1]-.14)/.07)**2); r=np.hypot(d[:,0],d[:,2]); k=1+.13*g+cr/r; boot.v[q,0]=c[:,0]+d[:,0]*k; boot.v[q,2]=c[:,2]+d[:,2]*k
    P.append(boot); legS=Surf([full,p],[7,8,9,10,12,13])
    if not high:
        bs=Surf([full],[8,10,12,13])
        for s in(1,-1): P.append(wraps(bs,s,.1,.385,'gaiter' if nat=='us' else 'wrap',9 if nat!='us' else 1,.0045 if nat!='us' else .006))
        if nat=='us':
            for s in(1,-1):
                for i in range(7): y=.13+i*.036; d=np.array([s*.95,0,.3]); q=Surf([P[-2 if s>0 else -1]]); h_,n_,w_=q.hit(np.array([M.J[('calf_l' if s>0 else 'calf_r','tail')][0],y,0])+d*.3,-d); P.append(place(lathe([(0,0),(.005,0),(.004,.003),(0,.004)],8,'z'),h_[0],n_[0],8 if s>0 else 10,'steel')) if not np.isnan(h_[0,0]) else 0
    T=Surf([j,p],TORSO+[7,9]); 
    if nat in('ua','ru'): sk=skirt(T,by+.01,.775,.10,'cloth'); P.append(sk); T=Surf([j,p,sk],TORSO+[7,9])
    if nat=='jp': sk=skirt(T,by+.01,.84,.05,'cloth'); P.append(sk); T=Surf([j,p,sk],TORSO+[7,9])
    P.append(belt(T,by,.05 if nat!='us' else .06,.0035,'leather' if nat in('de','ua','ru','it','jp','fr') else 'web')); B=Surf([j,p,P[-1]]+([sk] if nat in('ua','ru','jp') else []),TORSO+[7,9]); buckle=B.hit([0,by,.6],[0,0,-1]); 
    P.append(place(soft(.058 if nat!='us' else .05,.044,.006,.7,(8,8,2)),buckle[0][0],buckle[1][0],buckle[2][0],'steel' if nat in('de','us') else 'brass'))
    arch=lambda x,xb,f0=1.05,b0=1.05: ([[x*.8,f0,.5],[x,1.2,.55],[x*1.0,1.36,.5],[x*1.05,1.75,.35],[x*1.05,2.0,.02],[x*1.02,1.75,-.35],[(x*2+xb)/3,1.36,-.5],[(x+xb)/2,1.2,-.55],[xb,b0,-.5]],[[x*.8,f0,0],[x,1.2,0],[x,1.32,0],[x*1.05,1.35,0],[x*1.05,1.35,-.01],[x*1.02,1.34,-.02],[(x*2+xb)/3,1.32,-.02],[(x+xb)/2,1.2,-.02],[xb,b0,0]])
    if nat in('us','de','it','fr'):
        wd,mt=(.028,'web') if nat=='us' else (.03,'leather')
        for s in(1,-1): a,c=arch(s*.085,s*(.05 if nat=='us' else .02)); P.append(strap(T,a,c,wd,.011,mt))
    U=Surf([q for q in P if q.mat in('cloth','legs','web','leather')],TORSO+[7,9]); at=lambda o,d:[x[0] for x in U.hit(o,d)]
    cross=lambda s,mt,w=.026,yl=.97,tint=None: strap(T,[[s*.45,yl,.12],[s*.3,1.12,.5],[0,1.25,.55],[-s*.12,1.42,.45],[-s*.13,1.8,.2],[-s*.13,1.95,-.02],[-s*.13,1.8,-.25],[-s*.1,1.42,-.5],[0,1.25,-.55],[s*.3,1.12,-.5],[s*.45,yl,-.1]],[[0,yl,0],[0,1.12,0],[0,1.25,0],[-s*.08,1.33,0],[-s*.12,1.36,0],[-s*.12,1.36,0],[-s*.12,1.36,-.02],[-s*.08,1.33,0],[0,1.25,0],[0,1.12,0],[0,yl,0]],w,.010,mt,80,tint)
    def hang(ang,y,vf,mat,tint=None,rot=0,off=-.008,bone=None):
        d=np.array([np.sin(ang),0,np.cos(ang)]); p_,n_,w_=at([d[0]*.6,y,d[2]*.6],-d); q=np.zeros(NB); q[0]=1; n_=n_*[1,0,1]; return place(vf,p_,n_,q if bone is None else bone,mat,rot=rot,tint=tint,off=off)
    back=lambda y,vf,mat,w=None,tint=None,off=-.012: (lambda h_: place(vf,h_[0]*[0,1,1],np.array([0,.06,-1.]),np.eye(NB)[1]*.75+np.eye(NB)[16]*.25 if w is None else w,mat,tint=tint,off=off))(at([.05,y,-.6],[0,0,1]))
    if nat=='us':
        P+=pouchset(B,by,[(s*a,(.062,.082,.026),lambda *k:pouch(*k,mat='web',flap=.45,stud='steel')) for s in(1,-1) for a in(.36,.74,1.1,1.42)])
        P.append(back(1.24,soft(.27,.33,.12,.5,(14,16,8),.03,5,.003),'canvas')); P.append(back(1.345,soft(.285,.13,.15,.35,(12,8,8),.012),'canvas')); [P.append(place(soft(.022,.26,.006,.8,(3,14,2)),np.array([s*.07,1.21,-.262]),np.array([0,0,-1.]),1,'web')) for s in(1,-1)]
        P+=roll([-.19,1.435,-.215],[.19,1.435,-.215],.062,'wool',1); P.append(hang(2.3,.93,soft(.13,.17,.075,.75,(8,10,6),.008),'canvas')); P.append(hang(-2.25,.93,soft(.15,.19,.05,.6,(8,10,6),.004),'canvas')); P.append(hang(-1.9,.95,soft(.035,.27,.03,.6,(4,12,4)),'leather'))
    if nat=='de':
        for s in(1,-1): P+=pouchset(B,by-.004,[(s*.52,(),lambda p_,n_,w_:kpouch(p_,n_,w_))])
        P.append(hang(2.55,.945,soft(.21,.2,.075,.5,(12,12,6),.012,2,.002),'canvas')); P.append(hang(2.2,.95,soft(.115,.15,.075,.85,(10,10,8),.006),'wool',tint=(.35,.24,.14))); 
        v,f=lathe([(0,-.13),(.05,-.13),(.053,-.125),(.053,.085),(.058,.087),(.058,.12),(.05,.128),(0,.13)],24); rot=rod(np.array([0,0,1.]),1.05); P.append(Part(v@rot.T+at([-.06,.98,-.6],[0,0,1])[0]+[-.03,.0,-.062],f,np.eye(NB)[0]*.6+np.eye(NB)[16]*.4,'tin')); P.append(cross(1,'web',.02,1.0))
        P+=roll([-.15,1.09,-.225],[.15,1.09,-.225],.052,'shelter',16); P.append(hang(-1.75,.93,soft(.045,.24,.025,.5,(5,12,4)),'leather')); P.append(hang(-2.05,.92,soft(.15,.2,.03,.4,(8,10,3)),'leather'))
    if nat in('ua','ru'):
        P+=pouchset(B,by,[(s*.55,(.085,.075,.045),lambda *k:pouch(*k,mat='leather',flap=.5,stud='brass')) for s in(1,-1)]); P.append(back(1.2,soft(.27,.32,.15,.85,(14,16,10),.03,7,.004),'canvas')); P.append(back(1.375,soft(.07,.06,.09,.9,(6,6,6)),'canvas',off=.02)); 
        for s in(1,-1): a,c=arch(s*.1,s*.09,1.12,1.12); P.append(strap(T,a,c,.03,.008,'canvas'))
        P.append(horseshoe(U,.043,'wool')); P.append(hang(2.2,.93,soft(.11,.17,.07,.8,(8,10,6),.006),'canvas')); P.append(hang(-2.3,.92,soft(.2,.2,.07,.5,(10,10,6),.01),'canvas')); P.append(hang(-1.75,.93,soft(.15,.19,.03,.4,(8,10,3)),'canvas'))
    if nat=='it':
        P+=pouchset(B,by,[(s*.42,(.1,.075,.045),lambda *k:pouch(*k,mat='leather',flap=.55,stud='brass')) for s in(1,-1)]); P.append(back(1.2,soft(.29,.29,.12,.45,(14,14,8),.018,3,.003),'canvas')); P+=roll([-.2,1.375,-.2],[.2,1.375,-.2],.058,'shelter',1); P.append(hang(2.1,.93,soft(.12,.18,.07,.8,(8,10,6),.006),'wool')); P.append(hang(-2.2,.92,soft(.23,.2,.07,.45,(10,10,6),.012),'canvas')); P.append(cross(-1,'web',.024,.98)); P.append(hang(-1.75,.93,soft(.04,.28,.025,.5,(5,12,4)),'leather'))
    if nat=='jp':
        P+=pouchset(B,by,[(s*.45,(.12,.075,.05),lambda *k:pouch(*k,mat='leather',flap=.5,stud='brass')) for s in(1,-1)]+[(np.pi,(.15,.08,.05),lambda *k:pouch(*k,mat='leather',flap=.5,stud='brass'))]); P.append(back(1.25,soft(.31,.31,.12,.4,(14,14,8),.014,3,.003),'canvas')); P+=roll([-.2,1.425,-.16],[.2,1.425,-.16],.055,'wool',1)
        for s in(1,-1): a,c=arch(s*.105,s*.09,1.14,1.14); P.append(strap(T,a,c,.03,.008,'canvas'))
        P.append(hang(-2.1,.93,soft(.11,.16,.07,.8,(8,10,6),.006),'canvas')); P.append(cross(-1,'web',.02,.98)); P.append(cross(1,'web',.02,.98)); P.append(hang(2.1,.92,soft(.2,.18,.07,.5,(10,10,6),.012),'canvas')); P.append(hang(1.7,.88,soft(.04,.4,.02,.5,(5,14,4)),'leather'))
    if nat=='fr':
        P+=pouchset(B,by,[(s*.46,(.12,.08,.05),lambda *k:pouch(*k,mat='leather',flap=.55,stud='brass')) for s in(1,-1)]); P.append(back(1.24,soft(.31,.3,.13,.35,(14,14,8),.014,3,.003),'canvas')); P+=roll([-.21,1.43,-.2],[.21,1.43,-.2],.06,'wool',1); P.append(cross(-1,'canvas',.028,.96)); P.append(cross(1,'canvas',.028,.96)); P.append(hang(2.15,.9,soft(.26,.22,.09,.5,(12,12,6),.02),'canvas')); P.append(hang(-2.15,.9,soft(.25,.22,.1,.55,(12,12,6),.02),'canvas')); P.append(hang(-1.72,.92,soft(.15,.18,.06,.9,(10,10,6),.006),'wool'))
    P.append(hs); hj=M.J[('head','head')]; hv=full.v[full.w[:,2]>.6]; topy=hv[:,1].max(); cz=(hv[:,2].max()+hv[:,2].min())/2-.012; cy=topy-.117
    kind={'us':'m1','ua':'ssh40','ru':'ssh40','it':'m33','de':'stahl','jp':'t90','fr':'adrian'}[nat]; HP=helmet(kind,cy,cz); P+=HP
    if nat=='us': P+= [] 
    if nat=='jp': # sun flaps
        a=np.linspace(np.pi*.42,np.pi*1.58,40); V=[]; F=[]
        for j_ in range(10):
            t=j_/9
            for i,q in enumerate(a): r=.128+.018*t+.010*np.sin(q*14+t*2)*t; V.append([np.sin(q)*r*.96,cy+.0-t*.19,cz+np.cos(q)*r*1.05-.012*t])
        for j_ in range(9):
            for i in range(39): b=[j_*40+i,j_*40+i+1,(j_+1)*40+i+1,(j_+1)*40+i]; F+=[[b[0],b[2],b[1]],[b[0],b[3],b[2]]]
        V=np.array(V); F=np.array(F); n_=len(V); P.append(Part(np.vstack([V,V-normals(V,F)*.003]),np.vstack([F,F[:,::-1]+n_]),np.tile(np.eye(NB)[2]*.8+np.eye(NB)[17]*.2,(2*n_,1)),'cloth'))
    HS=Surf([hs],[2,17]); pts=[];cen=[]
    for q in np.linspace(-1.75,1.75,15): pts.append([np.sin(q)*.4,cy+.03-np.cos(q)*.4 -.0, cz+.0]); cen.append([0,cy+.0,cz+.018])
    P.append(strap(HS,pts,cen,.012,.002,'leather' if nat!='us' else 'web',50))
    ey=trimesh.creation.icosphere(2,.0125); 
    for s in('l','r'): 
        k=BASE['g']==('helper-l-eye' if s=='l' else 'helper-r-eye'); c=M.m(M.raw)[np.unique(BASE['f'][k])]; e=c.mean(0) if len(c) else None
        if e is not None: P.append(Part(np.array(ey.vertices)*(np.ptp(c[:,1])/.025)+e,ey.faces,2,'eye'))
    return M,P
HX=lambda h:[int(h[i:i+2],16)/255 for i in(1,3,5)]
def cols(nat):
    c,l,h,g=map(HX,LOOK[nat]); return dict(cloth=c,legs=l,helmet=h,web=g if nat in('us',) else HX('#8a7b55'),leather={'de':HX('#241f1b'),'it':HX('#55604a'),'us':HX('#5a3a22')}.get(nat,HX('#5b3a22')),canvas={'us':HX('#7d734c'),'de':HX('#74704f'),'ua':HX('#6f6346'),'ru':HX('#6f6346'),'it':HX('#6a6850'),'jp':HX('#7f7149'),'fr':HX('#6e6043')}[nat],wool={'us':HX('#5b5a37'),'ua':HX('#75695a'),'ru':HX('#75695a'),'it':HX('#5f664f'),'jp':HX('#7f744c'),'fr':HX('#6f6246'),'de':HX('#59402a')}[nat],shelter={'de':HX('#5f6348'),'it':HX('#5d6048')}.get(nat,c),boot=HX('#231d18') if nat in('de','ua','ru') else HX('#4a3020'),wrap={'it':HX('#5f624b'),'fr':HX('#6b5c40'),'jp':HX('#85794f'),'us':HX('#8b8058')}.get(nat,c),gaiter=HX('#8b8058'),tin=HX('#4c4f3b'),steel=HX('#77777a'),brass=HX('#8a713c'),skin=HX('#b8896a') if nat=='jp' else HX('#c4937a'),eye=[.12,.09,.07])
if __name__=='__main__':
    for nat in sys.argv[1:]:
        M,P=build(nat); C=cols(nat); S=trimesh.Scene(); n=0
        for p in P:
            n+=len(p.f); u,ix=np.unique(p.v.round(6),axis=0,return_inverse=True); ix=ix.reshape(-1); m=trimesh.Trimesh(u,ix[p.f],process=False); m.visual=trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(baseColorFactor=[x**2.2 for x in C[p.mat]]+[1],roughnessFactor=.5 if p.mat in('leather','boot','tin','steel') else .92,metallicFactor=0,doubleSided=True)); m.vertex_normals; S.add_geometry(m)
        S.export(f'hr_{nat}.glb'); print(nat,n,'tris',len(P),'parts')
