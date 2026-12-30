# small arms: barrel along +z, up +y, trigger hand at the origin
import sys; from bake import *
B=11; WD='#5b3a20'
def loft(S,n=18,mat='wood',tint=None,caps=True): # sections (z, y, half width, half height, squareness)
    V=[];F=[]; a=np.linspace(0,2*np.pi,n,endpoint=False)
    for z,y,w,h,*q in S:
        p=q[0] if q else 2.6; c,s=np.cos(a),np.sin(a); r=(np.abs(c)**p+np.abs(s)**p)**(-1/p); V.append(np.stack([c*r*w,y+s*r*h,0*a+z],1))
    m=len(S)
    for j in range(m-1):
        for i in range(n): b=[j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i]; F+=[[b[0],b[1],b[2]],[b[0],b[2],b[3]]]
    V=np.vstack(V); 
    if caps:
        k=len(V); V=np.vstack([V,V[:n].mean(0),V[-n:].mean(0)]); 
        for i in range(n): F+=[[k,(i+1)%n,i],[k+1,(m-1)*n+i,(m-1)*n+(i+1)%n]]
    return Part(V,F,B,mat,tint=tint)
def dens(S,k=6): # refine sections smoothly
    S=np.array([list(s)+[2.6]*(5-len(s)) for s in S],float); t=np.arange(len(S)); u=np.linspace(0,len(S)-1,(len(S)-1)*k+1); return np.stack([np.interp(u,t,S[:,i]) for i in range(5)],1).tolist()
tube=lambda z0,z1,r,y=0,x=0,mat='gun',n=16,r1=None: (lambda p:(setattr(p,'v',p.v+[x,0,0]),p)[1])(loft([(z0,y,r*.9,r*.9,2),(z0+.002,y,r,r,2),(z1-.002,y,r1 or r,r1 or r,2),(z1,y,(r1 or r)*.85,(r1 or r)*.85,2)],n,mat))
def bx(x,y,z,w,h,d,mat='gun',rx=0,r=.25,rz=0,tint=None):
    v,f=soft(w,h,d,r,(4,5,6)); v[:,2]-=d/2; v=v@rod(np.array([1.,0,0]),rx).T; v=v@rod(np.array([0,0,1.]),rz).T; return Part(v+[x,y,z],f,B,mat,tint=tint)
def rodp(a,b,r,mat='gun',n=10):
    a,b=np.array(a,float),np.array(b,float); L=np.linalg.norm(b-a); v,f=lathe([(0,0),(r,0),(r,L),(0,L)],n,'y'); y=(b-a)/L; x=np.cross(y,[0.3,.1,1]); x/=np.linalg.norm(x); return Part(v@np.stack([x,y,np.cross(x,y)],0)+a,f,B,mat)
def guard(z=.035,y=-.03): return [rodp([0,y+.02,z-.035],[0,y-.018,z-.028],.0028),rodp([0,y-.018,z-.028],[0,y-.018,z+.022],.0028),rodp([0,y-.018,z+.022],[0,y+.02,z+.032],.0028),rodp([0,y+.015,z-.004],[0,y-.012,z+.003],.0025)]
def butt(y0=-.005,z1=-.34,drop=.075,w=.021,h0=.022,h1=.062,tint=None): return loft(dens([(.0,y0,w*.95,h0),(-.05,y0-.01,w*.85,h0*.95),(-.1,y0-drop*.3,w*.9,h0*1.25),(-.2,y0-drop*.62,w*1.05,h1*.75),(z1+.012,y0-drop,w*1.05,h1),(z1,y0-drop,w*.95,h1*.96)]),mat='wood',tint=tint)
pad=lambda z=-.345,y=-.08,h=.062,w=.021: loft([(z-.006,y,w,h),(z+.004,y,w,h)],mat='gun')
mag=lambda z,L,w=.022,d=.04,cur=0,y=-.004,mat='gun',sg=-1: loft([(0,0,w/2,d/2,5)]*2,mat=mat) if L==0 else Part(*(lambda q:(np.stack([q.v[:,0],y+sg*q.v[:,2],z+q.v[:,1]+cur*(q.v[:,2]/L)**2*L],1),q.f if sg>0 else q.f[:,::-1]))(loft([(t*L,0,w/2,d/2,5) for t in np.linspace(0,1,7)],16,mat)),B,mat)
sight=lambda z,y=.045,h=.018: bx(0,y+h/2,z,.006,h,.008)
def bipod(z,L=.27,sp=.13,y=0): return [rodp([0,y,z],[s*sp,y-L,z+.05],.006) for s in(1,-1)]+[bx(s*sp,y-L,z+.05,.03,.006,.03) for s in(1,-1)]
def ph(name,skip,T): 
    s=trimesh.load(f'{SRC}ph/{name}/{name}.gltf'); out=[]
    for nd in s.graph.nodes_geometry:
        M_,g=s.graph[nd]; m=s.geometry[g]; 
        if any(k in g for k in skip): continue
        v=trimesh.transform_points(m.vertices,M_); p=Part(T(v),m.faces,B,'scan',np.array(m.visual.uv),m.faces.copy(),'scan'); pr=f'{SRC}ph/{name}/textures/'; q={}
        for a in [x for x in __import__('os').listdir(pr) if 'accesor' not in x]: q['d' if '_diff' in a else 'n' if '_nor' in a else 'a' if '_arm' in a or '_rough' in a else '?']=pr+a
        p.src=q; p.nm=g; out.append(p)
    return out
W={}
rz=lambda v:np.stack([-v[:,2]-.007*0,v[:,1]-.012,v[:,0]+.30],1)
W['bolt']=ph('bolt_action_rifle_7_62',['Vert','Cylinder','Mesh','Circle'],rz)
W['garand']=[loft(dens([(-.02,.0,.021,.022),(.05,.003,.023,.028),(.16,.006,.023,.026),(.3,.01,.022,.022),(.42,.013,.019,.018)]),mat='wood'),butt(),pad(),loft([(.17,.042,.016,.014),(.3,.043,.017,.014),(.42,.04,.016,.013)],mat='wood'),bx(0,.033,.07,.036,.034,.2),tube(.42,.76,.0085,.035),tube(.43,.72,.009,.016),bx(0,.027,.72,.022,.034,.03),sight(.73),sight(-.02,.045,.014),bx(.022,.036,.09,.014,.008,.02),bx(0,-.012,.06,.026,.03,.09)]+guard()
W['thompson']=[bx(0,.02,.13,.04,.055,.3),butt(-.01,-.35,.07),pad(-.355,-.08),tube(.28,.5,.011,.022),tube(.5,.56,.016,.022),bx(0,-.02,.34,.03,.045,.13,'wood'),bx(0,-.05,-.005,.028,.085,.035,'wood',.25),mag(.135,.2,.02,.036),bx(0,.052,.16,.012,.012,.02),sight(.53,.035),sight(-.02,.047,.02)]+[tube(.285+i*.012,.291+i*.012,.0165,.022) for i in range(9)]+guard()
W['ppsh']=[loft(dens([(-.02,-.003,.021,.022),(.08,.0,.024,.026),(.2,.0,.022,.02)]),mat='wood'),butt(),pad(),loft([(.02,.03,.021,.021,3),(.2,.03,.021,.021,3),(.24,.03,.02,.021,3),(.52,.03,.019,.02,3),(.56,.022,.018,.026,3)],mat='gun'),tube(.5,.6,.008,.028),sight(.5,.05),sight(.06,.05,.012)]+[Part(lathe([(0,-.024),(.07,-.024),(.076,-.02),(.076,.02),(.07,.024),(.05,.026),(0,.027)],32,'z')[0]+[0,-.075,.18],lathe([(0,-.024),(.07,-.024),(.076,-.02),(.076,.02),(.07,.024),(.05,.026),(0,.027)],32,'z')[1],B,'gun')]+[bx(s*.0185,.032,.28+i*.055,.006,.012,.034,tint=(.02,.02,.02)) for i in range(5) for s in(1,-1)]+guard()
W['mp40']=[tube(-.12,.2,.019,.025),bx(0,.0,.05,.03,.035,.24,tint=(.10,.08,.06)),tube(.2,.44,.011,.025),bx(0,.018,.4,.016,.02,.05),bx(0,-.06,-.015,.028,.095,.036,rx=.3,tint=(.12,.07,.045)),mag(.17,.23,.02,.034,y=-.01),bx(0,-.015,.17,.034,.05,.05),sight(.42,.038),sight(.03,.045,.012),rodp([.02,.0,-.1],[.018,-.045,.13],.005),rodp([-.02,.0,-.1],[-.018,-.045,.13],.005),bx(0,-.05,.14,.045,.05,.012)]+guard()
W['beretta']=[loft(dens([(-.02,-.003,.02,.02),(.08,.0,.023,.025),(.2,.002,.022,.021),(.3,.006,.018,.016)]),mat='wood'),butt(),pad(),tube(-.02,.24,.019,.03),tube(.24,.5,.0155,.03),tube(.5,.56,.012,.03),mag(.17,.19,.02,.034,.05),sight(.5,.045),sight(.05,.048,.012)]+[bx(s*.012,.036,.27+i*.04,.012,.01,.024,tint=(.02,.02,.02)) for i in range(6) for s in(1,-1)]+guard()
W['type100']=[loft(dens([(-.02,-.003,.02,.02),(.1,.0,.023,.025),(.25,.002,.021,.02),(.34,.006,.017,.015)]),mat='wood'),butt(),pad(),tube(-.02,.26,.018,.03),tube(.26,.5,.014,.03),sight(.48,.043)]+[(lambda p:(setattr(p,'v',np.stack([-(p.v[:,1]),p.v[:,0]+.03,p.v[:,2]],1)),setattr(p,'f',p.f),p)[2])(mag(.17,.18,.02,.034,.12))]+guard()
def lmg(kind):
    if kind=='bar': return [bx(0,.02,.12,.042,.075,.32),butt(-.005,-.36,.06),pad(-.365,-.065),loft([(.28,.012,.024,.026),(.44,.012,.023,.024)],mat='wood'),tube(.4,.86,.0125,.032),tube(.44,.62,.009,.006),mag(.14,.13,.024,.07,y=-.015),sight(.82,.045),sight(.0,.057,.018),bx(0,-.05,-.005,.028,.08,.035,'wood',.25)]+bipod(.8,.26,.12,.02)+guard()
    if kind=='mg42': return [bx(0,.02,.05,.048,.075,.34),loft(dens([(-.12,.015,.02,.028),(-.22,.0,.022,.045),(-.34,-.01,.022,.062),(-.35,-.01,.02,.06)]),mat='gun',tint=(.07,.055,.04)),loft([(.22,.03,.026,.03,4),(.7,.03,.025,.029,4),(.72,.03,.022,.026,4)],mat='gun'),tube(.7,.8,.016,.03,r1=.024),bx(0,-.05,-.03,.028,.085,.035,rx=.3,tint=(.12,.07,.045)),sight(.68,.06),bx(.075,.0,.1,.10,.11,.11),bx(0,.063,.12,.05,.012,.16)]+[bx(s*.0225,.032,.27+i*.055,.01,.02,.036,tint=(.015,.015,.015)) for i in range(8) for s in(1,-1)]+[bx(.03+.012*i,.045-.0015*i*i,.1,.009,.012,.06,'brass') for i in range(6)]+bipod(.66,.27,.13,.0)+guard(.0,-.03)
    if kind=='dp': 
        pan=[(0,-.008),(.12,-.008),(.137,-.002),(.137,.012),(.12,.022),(.04,.03),(0,.03)]; v,f=lathe(pan,40); return [bx(0,.015,.1,.04,.06,.28),butt(-.005,-.36,.06),pad(-.365,-.065),Part(v+[0,.058,.12],f,B,'gun'),loft([(.24,.022,.023,.026),(.5,.022,.022,.025),(.52,.022,.018,.02)],mat='gun'),tube(.5,.8,.011,.026),tube(.78,.86,.012,.026,r1=.02),sight(.76,.04),bx(0,-.05,-.01,.026,.08,.034,'wood',.25)]+[bx(s*.021,.026,.29+i*.05,.008,.014,.03,tint=(.015,.015,.015)) for i in range(4) for s in(1,-1)]+bipod(.5,.27,.13,.0)+guard()
    top={'fm':0.02,'t96':.14}.get(kind); r=[bx(0,.018,.1,.04,.065,.3),butt(-.005,-.36,.06),pad(-.365,-.065),tube(.24,.78,.012,.026),tube(.26,.6,.009,.0),tube(.76,.84,.014,.026,r1=.018),sight(.74,.04),bx(0,-.05,-.01,.026,.08,.034,'wood',.25),loft([(.22,.0,.022,.02),(.4,.002,.02,.018)],mat='wood')]+bipod(.6,.27,.12,.0)+guard()
    if kind=='breda': return r+[bx(-.07,.02,.13,.11,.026,.075)]+[tube(.3+i*.03,.306+i*.03,.02,.026) for i in range(10)]
    return r+[mag(.12,.2,.024,.055,top,.045,sg=1)]+([tube(.3+i*.022,.305+i*.022,.019,.026) for i in range(14)] if kind=='t96' else [])
for k in('bar','mg42','dp','fm','t96','breda'): W[k]=lmg(k)
OD=(.30,.305,.17); DY=(.50,.44,.27)
def ring(z0,z1,r,t,mat,tint): v,f=lathe([(r-t,z0),(r,z0),(r,z1),(r-t,z1),(r-t,z0)],28,'z'); return Part(v+[0,.09,0],f,B,mat,tint=tint)
W['bazooka']=[ring(-.55,.95,.034,.004,'tin',OD),ring(-.57,-.53,.044,.012,'tin',OD),ring(.93,.95,.038,.006,'tin',OD),bx(0,.012,.0,.028,.09,.036,'wood',.2),bx(0,.012,.33,.028,.09,.036,'wood',.1),bx(0,.0,-.22,.024,.12,.18,'wood'),bx(-.04,.13,.45,.012,.06,.012)]+guard(.03,.0)
W['schreck']=[ring(-.7,.94,.05,.004,'tin',DY),ring(-.72,-.68,.056,.008,'tin',DY),ring(.92,.94,.055,.007,'tin',DY),bx(0,.13,.42,.36,.32,.008,'tin',tint=DY,r=.9),bx(0,.0,.0,.028,.1,.036,'gun',.2),bx(0,-.0,.33,.028,.1,.036,'gun',.1),bx(0,.02,-.25,.02,.06,.16,'gun')]
W['atr']=[bx(0,.02,.1,.05,.08,.42),butt(-.01,-.36,.05),pad(-.365,-.06),tube(.3,1.28,.0135,.03),bx(0,.03,1.31,.05,.035,.08),bx(0,-.05,-.01,.028,.09,.036,'wood',.2),mag(.14,.07,.034,.12,y=-.015),sight(1.2,.045,.02),rodp([0,.05,.2],[0,.1,.26],.006),rodp([0,.1,.26],[0,.05,.34],.006)]+bipod(.52,.3,.14,.0)+guard()
v1,f1=lathe([(0,.62),(.02,.6),(.075,.62),(.078,.74),(.07,.76),(.02,.9),(0,.905)],28,'z'); W['charge']=[tube(-.45,.62,.02,.06,mat='wood'),Part(v1+[0,.06,0],f1,B,'tin',tint=OD),bx(0,-.02,0,.028,.13,.036),bx(0,-.02,.33,.028,.12,.036)]
sp=soft(.19,.27,.006,.6,(8,10,2),0,0); v2=sp[0]; v2=np.stack([v2[:,0],-v2[:,2]+.6*v2[:,0]**2,v2[:,1]+.93],1); W['spade']=[tube(-.28,.82,.0165,0,mat='wood'),Part(v2,sp[1][:,::-1],B,'steel',tint=(.33,.31,.28)),bx(0,0,-.29,.13,.028,.028,'wood'),tube(.72,.86,.02,0)]
for P in W.values():
    for p in P:
        if p.mat!='scan':
            c=p.v-p.v.mean(0); a,b,d=[c[p.f[:,i]] for i in range(3)]
            if (a*np.cross(b,d)).sum()<0: p.f=p.f[:,::-1]
if __name__=='__main__':
    G=[(k,P,{'bolt':1500,'spade':260,'charge':420,'bazooka':700,'schreck':700}.get(k,1050)) for k,P in W.items()]; 
    for p in W['bolt']: print(p.nm,p.v.min(0).round(2),p.v.max(0).round(2))
    bakeset('arms',G,dict(wood=HX(WD),gun=HX('#26262a'),steel=HX('#8a8a8c'),brass=HX('#8a713c'),tin=OD,scan=(1,1,1)),1536,1024,(.42,.12),{},SHIP,False)
