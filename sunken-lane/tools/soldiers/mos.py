import ctypes as C, numpy as np
from meshoptimizer._loader import lib
f=lib.meshopt_simplifyWithAttributes; P=C.POINTER; f2=C.CFUNCTYPE(C.c_size_t,P(C.c_uint),P(C.c_uint),C.c_size_t,P(C.c_float),C.c_size_t,C.c_size_t,P(C.c_float),C.c_size_t,P(C.c_float),C.c_size_t,P(C.c_ubyte),C.c_size_t,C.c_float,C.c_uint,P(C.c_float))(C.cast(f,C.c_void_p).value)
def simp(idx,v,at,w,n,err=.2,opt=0,lock=None):
    idx=np.ascontiguousarray(idx,np.uint32).ravel(); v=np.ascontiguousarray(v,np.float32); at=np.ascontiguousarray(at,np.float32); w=np.ascontiguousarray(w,np.float32); d=np.zeros(idx.size,np.uint32); p=lambda a,t:a.ctypes.data_as(P(t)); L=np.ascontiguousarray(lock,np.uint8) if lock is not None else None
    k=f2(p(d,C.c_uint),p(idx,C.c_uint),idx.size,p(v,C.c_float),len(v),12,p(at,C.c_float),at.shape[1]*4,p(w,C.c_float),at.shape[1],p(L,C.c_ubyte) if L is not None else None,int(n)*3,err,opt,None); return d[:k].reshape(-1,3).astype(int)
