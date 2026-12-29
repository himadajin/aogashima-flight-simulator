"""Encode near-field Aogashima relief at half-metre vertices.

Each 768 m tile shares the last row/column with its neighbour. A signed,
quadratically scaled byte holds the residual from the two triangles of
the base 2 m height field. No image pixels are used as height samples.
"""
from pathlib import Path
import gzip
import json

import numpy as np
import rasterio
from scipy import ndimage as ndi
from bake import REGIONS, OUT, REPORT, NODATA, compress, sheets

SIDE=768
N=2*SIDE
reg=REGIONS['aoga']

def load():
    out=REPORT/'aoga-native.npy'
    if out.is_file():return np.load(out,mmap_mode='r')
    h=np.full((reg.height*2,reg.width*2),NODATA,np.float32)
    for path in sheets(reg,'grd50'):
        with rasterio.open('/vsizip/'+str(path)) as im:
            x,z=round((im.bounds.left+6800-reg.x)*2),round((-im.bounds.top-393000-reg.z)*2)
            sheet=im.read(1,masked=True).filled(NODATA)
            right,bottom=min(x+im.width,h.shape[1]),min(z+im.height,h.shape[0])
            x0,z0=max(x,0),max(z,0)
            if right>x0 and bottom>z0:
                h[z0:bottom,x0:right]=sheet[z0-z:bottom-z,x0-x:right-x]
    np.save(out,h)
    return h

def vertex_heights(native,i,j,n=N):
    # Each source pixel centre sits on the shared NE–SW diagonal.
    # Start from the four neighbours, then project the centre residual back
    # to its two endpoints. Never exceed their local measured envelope.
    # A three-sample overlap gives identical results on adjoining tiles.
    row=np.arange(j*n-3,j*n+n+4).clip(1,native.shape[0]-1)[:,None]
    col=np.arange(i*n-3,i*n+n+4).clip(1,native.shape[1]-1)
    u,v,w,x=native[row-1,col-1],native[row-1,col],native[row,col-1],native[row,col]
    low=np.minimum(np.minimum(u,v),np.minimum(w,x))
    high=np.maximum(np.maximum(u,v),np.maximum(w,x))
    height=(u+v+w+x)*.25
    valid=low>NODATA*.01
    for _ in range(2):
        error=x[:-1,:-1]-.5*(height[1:,:-1]+height[:-1,1:])
        error[~(valid[:-1,1:]&valid[1:,:-1])]=0
        height[1:-1,1:-1]+=.44*(error[:-1,1:]+error[1:,:-1])
        np.clip(height,low,high,out=height)
    height[~valid]=NODATA
    return height[3:-3,3:-3]


def bake():
    root=OUT/'detail'
    native=load()
    base=np.round(np.load(REPORT/'aoga-height.npy')*32)/32
    mask=np.frombuffer(gzip.decompress((OUT/'aoga-cover.bin').read_bytes()),dtype='uint8').reshape(2048,1536)
    keep=ndi.distance_transform_edt(mask<62)
    multiplier=np.clip((keep-1.25)*.58,0,1).astype(np.float32)
    # Preserve measured walls beside narrow lanes. Do not use sharp residuals
    # under buildings, graded surfaces or the modelled port.
    rock=np.clip((ndi.distance_transform_edt(mask!=62)-1.)*.75,0,1).astype(np.float32)
    col=np.arange(mask.shape[1],dtype=np.float32)*2+reg.x+1
    row=np.arange(mask.shape[0],dtype=np.float32)[:,None]*2+reg.z+1
    for strength in (multiplier,rock):
        strength[(col<-1)&(col>-341)&(row>922)&(row<1266)]=0
        strength[((col+55)**2+(row+1231)**2)<45**2]=0
    stream=json.loads((root/'aoga.json').read_text())
    volume=0
    altered=0
    bad=0
    max_error=0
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
        fine=vertex_heights(native,i,j)
        steep=np.clip((np.abs(fine-coarse)-.22)*1.65,0,1)
        strength=np.maximum(multiplier[r,c],rock[r,c]*steep)*np.clip((fine+4)*.28,0,1)
        delta=(fine-coarse)*strength
        delta[(fine<NODATA*.01)|(coarse<-5)|(np.abs(delta)<.047)]=0
        # The grid's quoted resolution is not a guarantee of sampling accuracy.
        bad+=int((np.abs(delta)>39.375).sum())
        altered+=int(np.count_nonzero(delta))
        delta=np.clip(delta,-39.375,39.375)
        q=np.rint(np.sqrt(np.abs(delta)*409.6))*np.sign(delta)
        q=np.clip(q,-127,127)
        max_error=max(max_error,float(np.abs(q*np.abs(q)/409.6-delta).max()))
        path=root/f'aoga-{i}-{j}.bin'
        compress((q+128).astype(np.uint8).tobytes(),path)
        volume+=path.stat().st_size
        print(path.stem,path.stat().st_size,flush=True)
    print('residual bytes',volume,'active samples',altered,'clipped',bad,'max quantization error',max_error)

if __name__=='__main__':
    bake()
