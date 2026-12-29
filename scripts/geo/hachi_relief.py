"""Hachijojima and Hachijo-kojima near field. The 2 m mesh shares the
same four-to-one refinement and residual codec as Aogashima's 0.5 m mesh."""
import gzip
import json
import numpy as np
from scipy import ndimage as ndi
from bake import REGIONS, OUT, REPORT, NODATA, compress, mosaic
from relief import SIDE, vertex_heights

reg=REGIONS['hachi']
SPACING=2
N=SIDE//SPACING
COVER=6


def native_grid():
    path=REPORT/'hachi-detail-2m.npy'
    if not path.is_file():
        np.save(path,mosaic(reg,'grd50',SPACING))
    return np.load(path,mmap_mode='r')


def attenuation():
    # Keep the foundations of buildings (62) fixed. Roads (63) follow the
    # mesh, so they should retain the near-vertical cuts along the coast.
    shape=(round(reg.height/COVER),round(reg.width/COVER))
    cover=np.frombuffer(gzip.decompress((OUT/'hachi-cover.bin').read_bytes()),dtype='uint8').reshape(shape)
    distance=ndi.distance_transform_edt(cover!=62)
    return np.clip((distance-1)*.65,0,1).astype('f4')


def airfield(x,z):
    # Keep all hand-laid surfaces on exactly the same base triangles used
    # by the terminal, the parking area, the runway and the taxiways.
    angle=np.deg2rad(-20.48)
    u=(x-2110)*np.cos(angle)+(z+73075)*np.sin(angle)
    v=-(x-2110)*np.sin(angle)+(z+73075)*np.cos(angle)
    apron=np.maximum(np.abs(u)-200,np.abs(v+7)-179)
    runway=np.maximum(np.abs(u-221)-1098,np.abs(v-159)-52)
    return np.clip(np.minimum(runway,apron)/20,0,1)


def bake():
    root=OUT/'detail'
    native=native_grid()
    base=np.rint(np.load(REPORT/'hachi-height.npy')*32)/32
    mask=attenuation()
    stream=json.loads((root/'hachi.json').read_text())
    volume=changed=clipped=0
    for i,j in stream:
        px=np.arange(N+1,dtype=np.float32)+N*i
        pz=np.arange(N+1,dtype=np.float32)[:,None]+N*j
        u,v=px*.25-.5,pz*.25-.5
        c=np.clip(np.floor(u).astype(int),0,base.shape[1]-2)
        r=np.clip(np.floor(v).astype(int),0,base.shape[0]-2)
        a,b=u-c.astype(np.float32),v-r.astype(np.float32)
        coarse=np.where(a+b<=1,
            (1-a-b)*base[r,c]+a*base[r,c+1]+b*base[r+1,c],
            (a+b-1)*base[r+1,c+1]+(1-a)*base[r+1,c]+(1-b)*base[r,c+1])
        fine=vertex_heights(native,i,j,N)
        cells=np.broadcast_arrays(pz*SPACING/COVER-.5,px*SPACING/COVER-.5)
        coverage=ndi.map_coordinates(mask,cells,order=1,mode='nearest')
        coverage*=airfield(reg.x+px*SPACING,reg.z+pz*SPACING)
        delta=(fine-coarse)*coverage*np.clip((fine+4)*.28,0,1)
        delta[(fine<NODATA*.01)|(coarse<-5)|(np.abs(delta)<.05)]=0
        changed+=int(np.count_nonzero(delta))
        clipped+=int((np.abs(delta)>39.375).sum())
        q=np.clip(np.rint(np.sqrt(np.abs(delta)*409.6))*np.sign(delta),-127,127)
        path=root/f'hachi-{i}-{j}.bin'
        compress((q+128).astype(np.uint8).tobytes(),path)
        volume+=path.stat().st_size
    print('tiles',len(stream),'residual bytes',volume,'active vertices',changed,'clipped',clipped)


if __name__=='__main__':
    bake()
