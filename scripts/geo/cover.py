"""Build a compact vegetation height field and road mask from the survey.
Aogashima uses classified lidar returns. Hachijo uses an orthophoto-based estimate
plus surveyed crown heights on the two high ridges.
Run after bake.py. Raw point clouds never enter the public build.
"""
import argparse
import gzip
import json
from zipfile import ZipFile

import laspy
from PIL import Image
import numpy as np
from scipy import ndimage as ndi
from rasterio.features import rasterize
from rasterio import Affine
from shapely import Polygon

from bake import REGIONS,REPORT,OUT,compress
from fetch import CACHE
from uplands import blend as upland_cover

RESOLUTION={'aoga':2,'hachi':6}


def lidar(reg,h,partial=False):
    cache=REPORT/'aoga-returns.npy'
    if cache.is_file():
        return np.load(cache)
    progress=REPORT/'aoga-canopy-progress.npz'
    if progress.exists():
        with np.load(progress) as saved:
            fine=saved['fine']
            completed=dict(json.loads(str(saved['counts'])))
    else:
        fine=np.zeros((reg.height,reg.width),dtype=np.float32)
        completed={}
    returns=sum(completed.values())
    base=CACHE/reg.name/'lp'
    paths=[base/(key+'.zip') for key in sorted(json.loads((base/'index.json').read_text()))]
    if not partial and not all(p.exists() for p in paths):raise FileNotFoundError('Incomplete lidar cache')
    for i,path in enumerate(paths):
        if path.stem in completed or not path.is_file():continue
        with ZipFile(path) as z:
            filename=next(k for k in z.namelist() if k.lower().endswith('.las'))
            with z.open(filename) as file, laspy.open(file) as las:
                returns+=las.header.point_count
                completed[path.stem]=int(las.header.point_count)
                for pts in las.chunk_iterator(500_000):
                    top=(np.asarray(pts.classification)==1)&(np.asarray(pts.return_number)==1)
                    if not np.any(top):continue
                    x=(np.asarray(pts.x)[top]+6800-reg.x).astype(np.float32)
                    zcoord=(-np.asarray(pts.y)[top]-393000-reg.z).astype(np.float32)
                    y=np.asarray(pts.z)[top].astype(np.float32)
                    valid=(x>=0)&(zcoord>=0)&(x<reg.width)&(zcoord<reg.height)&(y>2)
                    x,zcoord,y=x[valid],zcoord[valid],y[valid]
                    ground=ndi.map_coordinates(h,[zcoord/reg.step-.5,x/reg.step-.5],order=1,mode='nearest')
                    np.maximum.at(fine,(zcoord.astype(np.int32),x.astype(np.int32)),np.clip(y-ground,0,26))
        if i%5==0 or i==len(paths)-1:print(path.stem,i+1,'/',len(paths),returns,'returns',flush=True)
    if len(completed)!=len(paths):
        np.savez(progress,fine=fine,counts=json.dumps(completed))
        print(len(completed),'sheets processed and cached',flush=True)
        return
    result=fine.reshape(reg.height//2,2,reg.width//2,2).max(axis=(1,3))
    np.save(cache,result)
    (REPORT/'lidar.json').write_text(json.dumps(dict(returns=int(returns),tiles=len(paths))))
    return result


def export(reg):
    step=RESOLUTION[reg.name]
    rows,cols=round(reg.height/step),round(reg.width/step)
    height=np.load(REPORT/(reg.name+'-height.npy'))
    def fit(source):
        return np.asarray(Image.fromarray(source).resize((cols,rows),Image.Resampling.BILINEAR))
    ortho=fit(np.load(REPORT/(reg.name+'-ortho.npy')))
    roads=fit(np.load(REPORT/(reg.name+'-roads.npy')))
    buildings=json.loads(gzip.decompress((OUT/(reg.name+'-city.bin')).read_bytes()))
    transform=Affine(step,0,reg.x,0,step,reg.z)
    footprints=[Polygon(np.array(points).reshape(-1,2)/10).buffer(1.45) for _,_,*points in buildings]
    structures=rasterize(footprints,(rows,cols),transform=transform,dtype='uint8',all_touched=True)
    ground=fit(height[:-1,:-1])
    dz,dx=np.gradient(ground,step)
    slope=np.hypot(dx,dz)
    r,g,b=[a.astype(np.float32) for a in np.moveaxis(ortho,2,0)]
    green=((g>r*1.015)&(g>b*1.09)&(g>18)&(r<199))
    if reg.name=='aoga':
        signal=lidar(reg,height)
        # Suppress isolated thin objects and false vegetation on cliff edges.
        base=ndi.median_filter(signal,size=3)
        computed=np.minimum(signal*.37+base*.63,base+2)
        estimated=np.where(green|(base>4),np.clip(computed,0,20),0)
        estimated=np.where(green&((computed<.8)|(slope>1.2)),.63,estimated)
        estimated=np.where((slope>1.1)&(~green),0,estimated)
        # Rocks in the surf and the foot of a cliff can have tall first
        # returns relative to an averaged DEM. Require local foliage colour
        # as well. Roads and footprints still override the vegetation class.
        exposed=(ground<42)|(slope>.82)
        nearby=ndi.uniform_filter(green.astype(np.float32),size=5)
        estimated=np.where(exposed&~green&(nearby<.25),0,estimated)
        estimated=np.where((ground<17)&(nearby<.46),0,estimated)
    else:
        canopy=ndi.gaussian_filter(green.astype(np.float32),1.13)
        darkness=ndi.gaussian_filter(np.clip((157-g)/91,0,1),.75)
        estimated=np.where(green,.5+np.clip(canopy*1.53-.67,0,1)*(2.1+9.4*darkness),0)
        estimated=upland_cover(estimated,green,ground,slope,step)
    x=reg.x+(np.arange(cols,dtype=np.float32)+.5)*step
    z=reg.z+(np.arange(rows,dtype=np.float32)[:,None]+.5)*step
    if reg.name=='aoga':
        angle=np.deg2rad(-14)
        u=(x+55)*np.cos(angle)+(z+1231.2)*np.sin(angle)
        v=-(x+55)*np.sin(angle)+(z+1231.2)*np.cos(angle)
        cleared=(np.abs(u)<25)&(np.abs(v)<32)
        hard=(np.abs(u)<18)&(np.abs(v)<27)
        # Mobile cranes, elevated ramps and stored fishing boats are not trees.
        docks=Polygon([(-310,1082),(-230,930),(-142,942),(-46,1007),(4,1120),
                       (-101,1185),(-155,1247),(-225,1228),(-225,1130)])
        harbor=rasterize([docks],(rows,cols),transform=transform,dtype='uint8')
        estimated[harbor.astype(bool)]=0
    else:
        # Remove the summit masts and their maintenance pads from the canopy.
        towers=((x-4796.62)**2+(z+70465.25)**2<11**2)|((x-4820.86)**2+(z+70492.76)**2<7**2)
        estimated[towers]=0
        angle=np.deg2rad(-20.48)
        u=(x-2110)*np.cos(angle)+(z+73075)*np.sin(angle)
        v=-(x-2110)*np.sin(angle)+(z+73075)*np.cos(angle)
        border=18*np.sin(.012*u)+10*np.sin(.041*u+.037*v)
        cleared=((np.abs(v-159)<78+border*.5)&(np.abs(u-222)<1140))|((np.abs(u)<224)&(v>-165+border)&(v<105))
        hard=((np.abs(v-159)<27)&(np.abs(u-222)<1070))|((np.abs(u)<100)&(v>-136)&(v<60))
    estimated[cleared]=np.minimum(.24,estimated[cleared])
    estimated[hard|(roads>52)|(structures>0)|(slope>1.65)|(ground<3)]=0
    # 0-61 heights in 1/3 m, 62 building/made ground, 63 road.
    packed=np.clip(np.rint(estimated*3),0,61).astype(np.uint8)
    packed[roads>98]=63
    packed[(structures>0)|hard]=62
    compress(packed.tobytes(),OUT/(reg.name+'-cover.bin'))
    print(reg.name,'cover',packed.shape,'tree cells',np.count_nonzero((packed>7)&(packed<62)),
          'grass cells',np.count_nonzero((packed>0)&(packed<8)),flush=True)
    img=Image.fromarray(np.minimum(255,packed.astype(np.int16)*6).astype(np.uint8))
    img.thumbnail((960,960))
    img.save(REPORT/(reg.name+'-cover.png'))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('island',choices=REGIONS)
    parser.add_argument('--cache-only',action='store_true',help='process acquired lidar before the last download finishes')
    args=parser.parse_args()
    if args.cache_only:
        reg=REGIONS['aoga']
        lidar(reg,np.load(REPORT/'aoga-height.npy'),True)
    else:export(REGIONS[args.island])
