import numpy as np, sys, os
R0=os.path.join(os.environ.get('MEN_SRC','sources'),'x/cmu/CMU_EcstasyMotion_BVH/')
def Rx(a): c,s=np.cos(a),np.sin(a); o=np.zeros_like(a); i=o+1; return np.stack([i,o,o,o,c,-s,o,s,c],-1).reshape(-1,3,3)
def Ry(a): c,s=np.cos(a),np.sin(a); o=np.zeros_like(a); i=o+1; return np.stack([c,o,s,o,i,o,-s,o,c],-1).reshape(-1,3,3)
def Rz(a): c,s=np.cos(a),np.sin(a); o=np.zeros_like(a); i=o+1; return np.stack([c,-s,o,s,c,o,o,o,i],-1).reshape(-1,3,3)
RR=dict(X=Rx,Y=Ry,Z=Rz)
class Bvh:
    def __init__(s,n):
        L=open(R0+n[:n.index('_')]+'/'+n+'.bvh').read().split('\n'); s.N=[];s.P=[];s.O=[];s.C=[];st=[];i=0; end=False
        while not L[i].startswith('MOTION'):
            t=L[i].split()
            if t and t[0] in('ROOT','JOINT'): s.N.append(t[1]); s.P.append(st[-1] if st else -1); cur=len(s.N)-1; end=False; s.C.append([]); s.O.append([0,0,0])
            elif t and t[0]=='End': s.N.append(s.N[cur]+'_end'); s.P.append(cur); s.O.append([0,0,0]); s.C.append([]); cur=len(s.N)-1
            elif t and t[0]=='{': st.append(cur)
            elif t and t[0]=='}': st.pop(); cur=st[-1] if st else 0
            elif t and t[0]=='OFFSET': s.O[cur]=[float(x) for x in t[1:4]]
            elif t and t[0]=='CHANNELS': s.C[cur]=t[2:]
            i+=1
        s.nf=int(L[i+1].split()[1]); s.dt=float(L[i+2].split()[-1]); D=np.array([[float(x) for x in l.split()] for l in L[i+3:i+3+s.nf] if l.strip()]); s.O=np.array(s.O); s.nf=len(D); k=0; s.G=np.zeros((len(s.N),s.nf,3,3)); s.X=np.zeros((len(s.N),s.nf,3))
        for j in range(len(s.N)):
            pos=np.tile(s.O[j],(s.nf,1)); R=np.tile(np.eye(3),(s.nf,1,1))
            for c in s.C[j]:
                v=D[:,k]; k+=1
                if c.endswith('position'): pos=pos.copy(); pos[:,'XYZ'.index(c[0])]=v if j==0 else pos[:,'XYZ'.index(c[0])]+0*v
                else: R=R@RR[c[0]](np.radians(v))
            p=s.P[j]
            if p<0: s.G[j]=R; s.X[j]=pos
            else: s.G[j]=s.G[p]@R; s.X[j]=s.X[p]+(s.G[p]@pos[:,:,None])[:,:,0]
        s.rest=np.zeros((len(s.N),3)); 
        for j in range(len(s.N)): s.rest[j]=(s.rest[s.P[j]] if s.P[j]>=0 else 0)+(s.O[j] if s.P[j]>=0 else 0)
        s.i={n:j for j,n in enumerate(s.N)}
if __name__=='__main__':
    b=Bvh('127_03'); print(b.N,b.dt); print({n:b.rest[j].round(2).tolist() for j,n in enumerate(b.N)})
    for n in sys.argv[1:]:
        try: b=Bvh(n)
        except Exception as e: print(n,'ERR',e); continue
        leg=np.linalg.norm(b.O[b.i['LeftLeg']])+np.linalg.norm(b.O[b.i['LeftFoot']]) if 'LeftLeg' in b.i else np.linalg.norm(b.O[b.i['lShin']])+np.linalg.norm(b.O[b.i['lFoot']]); k=.867/leg; h=b.X[0][:,1]*k; v=np.linalg.norm(np.diff(b.X[0][:,[0,2]],axis=0),axis=1)*k/b.dt; print(n,'f',b.nf,'dur %.1f'%(b.nf*b.dt),'hip',h[::max(1,b.nf//10)].round(2).tolist(),'spd',np.convolve(v,np.ones(5)/5)[::max(1,b.nf//10)].round(1).tolist())
