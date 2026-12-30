import numpy as np, gzip, json, os, re
SRC=os.path.join(os.environ.get('MEN_SRC','sources'),''); SHIP=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../assets/men')); X=SRC+'x/'; D=X+'mpfb/mpfb/data/'
def save(path,b): # models ship as base64 text: some hosts only hand out unknown file types as downloads
    import base64; open(path,'w').write('{"b64":"'+base64.b64encode(b).decode()+'"}')
def obj(p):
    V=[];T=[];F=[];FT=[];G=[];g='';M=[];m=''
    for l in open(p,errors='replace'):
        s=l.split()
        if not s: continue
        k=s[0]
        if k=='v': V.append([float(x) for x in s[1:4]])
        elif k=='vt': T.append([float(x) for x in s[1:3]])
        elif k=='g' or k=='o': g=s[1] if len(s)>1 else ''
        elif k=='usemtl': m=s[1] if len(s)>1 else ''
        elif k=='f':
            a=[q.split('/') for q in s[1:]]; vi=[int(q[0])-1 for q in a]; ti=[int(q[1])-1 if len(q)>1 and q[1] else 0 for q in a]
            for i in range(1,len(vi)-1): F.append([vi[0],vi[i],vi[i+1]]); FT.append([ti[0],ti[i],ti[i+1]]); G.append(g); M.append(m)
    return dict(v=np.array(V),t=np.array(T) if T else np.zeros((1,2)),f=np.array(F),ft=np.array(FT),g=np.array(G),m=np.array(M))
BASE=obj(D+'3dobjs/base.obj')
def target(p,n):
    d=np.zeros((n,3)); 
    for l in gzip.open(D+'targets/'+p+'.target.gz','rt'):
        s=l.split()
        if len(s)==4 and s[0][0]!='#': d[int(s[0])]=[float(x) for x in s[1:]]
    return d
def body(mix):
    v=BASE['v'].copy()
    for p,w in mix.items(): v+=w*target(p,len(v))
    return v
W=json.load(open(D+'rigs/standard/weights.game_engine.json'))['weights']; RIG=json.load(open(D+'rigs/standard/rig.game_engine.json')); RIG=RIG.get('bones',RIG); BN=[b for b in RIG if b!='Root']
WM=np.zeros((len(BASE['v']),len(BN)))
for i,b in enumerate(BN):
    for vi,w in W[b]: WM[int(vi),i]=w
s=WM.sum(1,keepdims=True); WM/=np.where(s>0,s,1)
def joints(v):
    J={}
    for b,r in RIG.items():
        for e in('head','tail'):
            c=r[e]
            if c.get('strategy')=='CUBE': f=BASE['g']==c['cube_name']; J[(b,e)]=v[np.unique(BASE['f'][f])].mean(0)
            elif c.get('strategy')=='VERTEX': J[(b,e)]=v[c['vertex_index']]
            elif c.get('strategy')=='MEAN': J[(b,e)]=v[c['vertex_indices']].mean(0)
            else: J[(b,e)]=None
    return J
def clothes(d,v):
    fn=[f for f in os.listdir(d) if f.endswith('.mhclo')][0]; S=np.ones(3); R=[]; mode=''; dele=[]; o=None; mat=None
    for l in open(d+'/'+fn,errors='replace'):
        s=l.split()
        if not s or s[0]=='#': continue
        if s[0]=='verts': mode='v'; continue
        if s[0]=='delete_verts': mode='d'; continue
        if s[0]=='weights': mode='w'; continue
        if s[0]=='obj_file': o=s[1]; continue
        if s[0]=='material': mat=s[1]; continue
        if s[0] in('x_scale','y_scale','z_scale'): i='xyz'.index(s[0][0]); S[i]=abs(v[int(s[1]),i]-v[int(s[2]),i])/float(s[3]); continue
        if mode=='v' and re.match(r'^-?\d',s[0]): R.append([float(x) for x in s] if len(s)>=9 else [float(s[0]),0,0,1,0,0,0,0,0])
        elif mode=='d':
            j=0
            while j<len(s):
                if j+2<len(s) and s[j+1]=='-': dele+=list(range(int(s[j]),int(s[j+2])+1)); j+=3
                else: dele.append(int(s[j])); j+=1
    R=np.array(R); I=R[:,:3].astype(int); w=R[:,3:6]; ob=obj(d+'/'+o); p=(v[I]*w[:,:,None]).sum(1)+R[:,6:9]*S; ob['v']=p[:len(ob['v'])]; wm=(WM[I]*w[:,:,None]).sum(1); wm=np.clip(wm,0,None); wm/=np.maximum(wm.sum(1,keepdims=True),1e-6); ob['w']=wm[:len(ob['v'])]; ob['dele']=dele; ob['mat']=mat; return ob
def rod(axis,a):
    x,y,z=axis/np.linalg.norm(axis); c,s=np.cos(a),np.sin(a); C=1-c; return np.array([[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]])
def normals(v,f):
    n=np.zeros_like(v); a,b,c=v[f[:,0]],v[f[:,1]],v[f[:,2]]; fn=np.cross(b-a,c-a)
    for i in range(3): np.add.at(n,f[:,i],fn)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
