import json,struct; from bvh import *; from parts import *
TB=['pelvis','spine','chest','neck','head','uaL','faL','haL','uaR','faR','haR','thL','shL','ftL','thR','shR','ftR']; SB=['hip','abdomen','chest','neck','head','lShldr','lForeArm','lHand','rShldr','rForeArm','rHand','lThigh','lShin','lFoot','rThigh','rShin','rFoot']
M=Man({'macrodetails/caucasian-male-young':1,'macrodetails/universal-male-young-averagemuscle-averageweight':1}); J=M.J; jo=lambda n,e='head':J[(n,e)]
TD=dict(uaL=jo('lowerarm_l')-jo('upperarm_l'),faL=jo('hand_l')-jo('lowerarm_l'),haL=jo('middle_01_l')-jo('hand_l'),uaR=jo('lowerarm_r')-jo('upperarm_r'),faR=jo('hand_r')-jo('lowerarm_r'),haR=jo('middle_01_r')-jo('hand_r'),thL=jo('calf_l')-jo('thigh_l'),shL=jo('foot_l')-jo('calf_l'),thR=jo('calf_r')-jo('thigh_r'),shR=jo('foot_r')-jo('calf_r'))
def align(a,b): a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); v=np.cross(a,b); s=np.linalg.norm(v); return np.eye(3) if s<1e-6 else rod(v,np.arctan2(s,a@b))
def quat(R):
    q=np.zeros((len(R),4))
    for i,m in enumerate(R):
        w=np.array([1+m[0,0]+m[1,1]+m[2,2],1+m[0,0]-m[1,1]-m[2,2],1-m[0,0]+m[1,1]-m[2,2],1-m[0,0]-m[1,1]+m[2,2]]); k=w.argmax()
        r=[[w[0],m[2,1]-m[1,2],m[0,2]-m[2,0],m[1,0]-m[0,1]],[m[2,1]-m[1,2],w[1],m[1,0]+m[0,1],m[0,2]+m[2,0]],[m[0,2]-m[2,0],m[1,0]+m[0,1],w[2],m[2,1]+m[1,2]],[m[1,0]-m[0,1],m[0,2]+m[2,0],m[2,1]+m[1,2],w[3]]][k]; q[i]=np.array(r)/np.linalg.norm(r)
    for i in range(1,len(q)):
        if q[i]@q[i-1]<0: q[i]=-q[i]
    return q # w x y z
def fk(P,Q): # world joints from pose, for grounding
    def rot(q,v): w,x,y,z=q; u=np.array([x,y,z]); return v+2*np.cross(u,np.cross(u,v)+w*v)
    ank=[]
    for t,s in((11,'l'),(14,'r')): p=P+rot(Q[0],jo('thigh_'+s)-jo('pelvis')); p=p+rot(Q[t],jo('calf_'+s)-jo('thigh_'+s)); p=p+rot(Q[t+1],jo('foot_'+s)-jo('calf_'+s)); ank.append(p); ank.append(p+rot(Q[t+2],jo('ball_'+s)-jo('foot_'+s)))
    return np.array(ank)
def clip(n,s,e,loop=0,fwd=0,lmin=16,lmax=60,mirror=0,nout=None):
    b=Bvh(n); leg=np.linalg.norm(b.O[b.i['lShin']])+np.linalg.norm(b.O[b.i['lFoot']]); k=(np.linalg.norm(TD['thL'])+np.linalg.norm(TD['shL']))/leg; X0=b.X[0]*k; G0=b.G; D={t:align(TD[t],b.rest[b.i[c]]-b.rest[b.i[SB[TB.index(t)]]]) for t,c in dict(uaL='lForeArm',faL='lHand',haL='lHand_end',uaR='rForeArm',faR='rHand',haR='rHand_end',thL='lShin',shL='lFoot',thR='rShin',shR='rFoot').items()}
    Q=np.stack([quat(G0[b.i[c]]@D.get(t,np.eye(3))) for t,c in zip(TB,SB)],1) # frames,bones,4
    if loop: # best matching pair of frames
        best=None
        for i in range(s,e-lmin):
            for j in range(i+lmin,min(e,i+lmax)):
                d=lambda a,c:(1-np.abs((Q[a]*Q[c]).sum(1))).sum()
                sc=d(i,j)+d(min(i+2,b.nf-1),min(j+2,b.nf-1))+abs(X0[i,1]-X0[j,1])*2
                if loop==2: sc=sc/(1+(j-i)/80)
                if best is None or sc<best[0]: best=(sc,i,j)
        sc,s,e=best
    F=np.arange(s,e+1); P=X0[F].copy(); q=Q[F].copy()
    if fwd: d=P[-1]-P[0]; yaw=np.arctan2(d[0],d[2])
    else: R=G0[0][F].mean(0); yaw=np.arctan2(R[0,2],R[2,2])
    dist=np.hypot(*(P[-1]-P[0])[[0,2]]); Ry_=Ry(np.array([-yaw]))[0]; P=P@Ry_.T; h=-yaw/2; yq=np.array([np.cos(h),0,np.sin(h),0]); w,x,y,z=np.moveaxis(q,-1,0); a,_,c,_=yq; q=np.stack([a*w-c*y,a*x+c*z,a*y+c*w,a*z-c*x],-1)
    t=np.linspace(0,1,len(F))[:,None]; 
    if loop: P-=P[0]*[1,0,1]+(P[-1]-P[0])*t; 
    P[:,[0,2]]-=P[:,[0,2]].mean(0)
    if loop: # cross-fade the seam
        m=min(5,len(F)//4); 
        for i in range(m+1):
            f=.5*(1-i/m)**1; a,c=i,len(F)-1-i
            for A,isq in((P,0),(q,1)):
                u,v=A[a].copy(),A[c].copy(); 
                if isq: v=np.where((u*v).sum(-1,keepdims=True)<0,-v,v)
                if i==0: A[a]=A[c]=(u+v)/2
        # residual seam error spread over the clip
        P=P[:-1]; q=q[:-1]
    q/=np.linalg.norm(q,axis=-1,keepdims=True); lo=np.array([fk(P[i],q[i])[:,1] for i in range(len(P))]); ank=np.minimum(lo[:,0],lo[:,2]); P[:,1]+=.105-np.percentile(ank,6 if fwd else 30); fps=1/b.dt
    if nout: # resample
        n0=len(P); u=np.arange(nout)/nout*n0 if loop else np.linspace(0,n0-1,nout); i0=np.floor(u).astype(int); f=(u-i0)[:,None]; i1=(i0+1)%n0 if loop else np.minimum(i0+1,n0-1); P=P[i0]*(1-f)+P[i1]*f; qa,qb=q[i0%n0],q[i1]; qb=np.where((qa*qb).sum(-1,keepdims=True)<0,-qb,qb); q=qa*(1-f[:,:,None])+qb*f[:,:,None]; q/=np.linalg.norm(q,axis=-1,keepdims=True)
    print(n,s,e,'len',len(P),'v %.2f'%(dist/((e-s)*b.dt)),'score %.3f'%(best[0] if loop else 0),'hip',P[:,1].min().round(2),P[:,1].max().round(2)); return P,q,dist/((e-s)*b.dt)
def low(P,Q):
    def rot(q,v): w,x,y,z=q; u=np.array([x,y,z]); return v+2*np.cross(u,np.cross(u,v)+w*v)
    y=[P[1]]; sp=P+rot(Q[0],jo('spine_01')-jo('pelvis')); ch=sp+rot(Q[1],jo('spine_03')-jo('spine_01')); nk=ch+rot(Q[2],jo('neck_01')-jo('spine_03')); hd_=nk+rot(Q[3],jo('head')-jo('neck_01')); top=hd_+rot(Q[4],np.array([0,.1,.03])); y+=[ch[1]-.02,nk[1],hd_[1],top[1]-.03]
    for i,t in((5,'l'),(8,'r')): p=ch+rot(Q[2],jo('upperarm_'+t)-jo('spine_03')); p2=p+rot(Q[i],jo('lowerarm_'+t)-jo('upperarm_'+t)); p3=p2+rot(Q[i+1],jo('hand_'+t)-jo('lowerarm_'+t)); y+=[p[1],p2[1]+.05,p3[1]+.06]
    for t,i in(('l',11),('r',14)): p=P+rot(Q[0],jo('thigh_'+t)-jo('pelvis')); y.append(p[1]); p=p+rot(Q[i],jo('calf_'+t)-jo('thigh_'+t)); y.append(p[1]+.04)
    A=fk(P,Q); y+=[A[0][1]+.03,A[2][1]+.03,A[1][1]+.07,A[3][1]+.07]; return min(y)
def fall(n,s,e,hold=0):
    b=Bvh(n); P,q,_=clip(n,s,e+1); 
    # face the way he faced at the start, start at the origin
    from numpy import arctan2
    w,x,y,z=q[0,0]; f=np.array([2*(x*z+w*y),0,1-2*(x*x+y*y)]); yaw=arctan2(f[0],f[2]); R=Ry(np.array([-yaw]))[0]; P=(P-P[0]*[1,0,1])@R.T; a,c=np.cos(-yaw/2),np.sin(-yaw/2); w,x,y,z=np.moveaxis(q.copy(),-1,0); q=np.stack([a*w-c*y,a*x+c*z,a*y+c*w,a*z-c*x],-1)
    an=fk(P[0],q[0]); P[:,1]+=.1-min(an[0,1],an[2,1]); up=np.array([.115-low(P[i],q[i]) for i in range(len(P))]); up=np.maximum(up,0) if hold else np.where(np.arange(len(P))>len(P)*.4,up,np.maximum(up,0)); k=np.ones(5)/5; up=np.convolve(np.pad(up,2,mode='edge'),k,'valid'); P[:,1]+=up; print('  fall',n,'hip',P[::4,1].round(2)); return P,q,0
C=dict(run=clip('35_22',3,34,1,1,18,26),run2=clip('16_45',2,30,1,1,17,25),ready=clip('77_03',60,240,2,0,60,150),rest=clip('77_02',20,220,2,0,70,170),dig=clip('79_04',44,200,1,0,40,84),throw=clip('113_24',56,112),crawl=clip('133_01',130,232,1,0,30,96),back=fall('90_18',15,48),tumble=fall('128_09',4,33),crumple=fall('111_12',18,62),lie=fall('113_08',150,175))
C['lie']=tuple(x[-2:] if i<2 else x for i,x in enumerate(C['lie']))
hd={'bones':TB,'clips':{}}; buf=b''; at=0
for k,(P,q,v) in C.items(): hd['clips'][k]=dict(at=at,n=len(P),v=round(v,2)); at+=len(P); a=np.concatenate([np.round(P*8192),np.round(q.reshape(len(P),-1)*32000)],1).astype('<i2'); buf+=a.tobytes()
h=json.dumps(hd).encode(); h+=b' '*((-len(h))%4); import os; from mh import SHIP; open(SHIP+'/motion.bin','wb').write(struct.pack('<I',len(h))+h+buf); print(at,'frames',len(buf)//1024,'KB')
