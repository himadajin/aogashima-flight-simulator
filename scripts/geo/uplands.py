"""Read first returns on Hachijo's two high ridges against the 0.5 m DTM.

Run after bake.py. Only sheet-derived canopy heights enter the cover map.
"""
from concurrent.futures import ThreadPoolExecutor
from zipfile import ZipFile
import argparse
import json

import rasterio
import laspy
import numpy as np
from scipy import ndimage as ndi

from bake import REPORT, REGIONS
from fetch import CACHE, get, index

SITE=REGIONS['hachi']
ROOT=CACHE/'hachi'/'lp'


def sheets():
    # Zone IX 1:500 sheets in the 09UD block. Use the same pixel centres as
    # the base height field, then cross-check the bounds against the LAS headers.
    ground=np.load(REPORT/'hachi-height.npy',mmap_mode='r')
    row,col=np.where(ground>620)
    x=SITE.x+(col+.5)*SITE.step
    z=SITE.z+(row+.5)*SITE.step
    i=(x+33200).astype(int)//400
    j=(z+93000).astype(int)//300
    return {f'09UD{r//10}{c//10}{r%10}{c%10}':(int(c*400-33200),int(r*300-93000))
            for c,r in np.unique(np.column_stack((i,j)),axis=0)}


def download():
    urls=index('hachi','lp')
    def request(key):
        path=get(urls[key],ROOT/(key+'.zip'),True)
        print(key,path.stat().st_size,flush=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(request,sorted(sheets())))


def canopy(key,x0,z0):
    """Highest unclassified first return per square metre, relative to ground."""
    path=ROOT.parent/'grd50'/(key+'.zip')
    with rasterio.open('/vsizip/'+str(path)) as ds:
        assert ds.shape==(600,800) and ds.crs.to_epsg()==6677
        assert (ds.bounds.left+6800,-ds.bounds.top-393000)==(x0,z0)
        ground=ds.read(1,masked=True).filled(np.nan)
    bins=np.zeros((300,400),np.float32)
    with ZipFile(ROOT/(key+'.zip')) as z:
        name=next(k for k in z.namelist() if k.lower().endswith('.las'))
        with z.open(name) as f,laspy.open(f) as las:
            info=las.header
            size=int(info.point_count)
            assert x0-1<=info.mins[0]+6800<=info.maxs[0]+6800<=x0+401
            assert z0-1<=-info.maxs[1]-393000<=-info.mins[1]-393000<=z0+301
            for pts in las.chunk_iterator(500_000):
                top=(np.asarray(pts.classification)==1)&(np.asarray(pts.return_number)==1)
                if not top.any():continue
                x=(np.asarray(pts.x)[top]+6800-x0).astype(np.float32)
                v=(-np.asarray(pts.y)[top]-393000-z0).astype(np.float32)
                y=np.asarray(pts.z)[top].astype(np.float32)
                dz=y-ndi.map_coordinates(ground,[2*v-.5,2*x-.5],order=1,mode='nearest')
                ok=(x>=0)&(x<400)&(v>=0)&(v<300)&(dz>0)&(dz<24)
                np.maximum.at(bins,(v[ok].astype(int),x[ok].astype(int)),dz[ok])
    return bins,size


def survey():
    cache=REPORT/'uplands'
    cache.mkdir(parents=True,exist_ok=True)
    stats={}
    for key,(x,z) in sorted(sheets().items()):
        path=cache/(key+'.npz')
        if not path.is_file():
            h,count=canopy(key,x,z)
            np.savez(path,h=h,count=count)
        with np.load(path) as item:
            stats[key]=int(item['count'])
            print(key,stats[key],np.percentile(item['h'],[10,50,90,98]).round(2),flush=True)
    (REPORT/'upland-returns.json').write_text(json.dumps(stats,indent=2)+'\n')
    print('total',sum(stats.values()),'returns in',len(stats),'sheets')


def blend(estimated,green,ground,slope,step):
    """Aggregate metre samples to the game's six-metre cover cells.

    One sheet can start partway through a cover cell. Combining the moments of
    *all* its samples before estimating crown height avoids a visible seam.
    """
    cache=REPORT/'uplands'
    shape=ground.shape
    count=np.zeros(ground.size,np.uint8)
    total=np.zeros(ground.size,np.float32)
    squares=np.zeros_like(total)
    for key,(x,z) in sheets().items():
        with np.load(cache/(key+'.npz')) as data:
            h=data['h']
        # Suppress isolated poles, power lines and extreme returns over drops.
        median=ndi.median_filter(h,3)
        h=np.minimum(h*.31+median*.69,median+1.35).ravel()
        col=(np.arange(400)+x-SITE.x)//step
        row=(np.arange(300)+z-SITE.z)//step
        index=(row[:,None]*shape[1]+col).ravel()
        np.add.at(count,index,1)
        np.add.at(total,index,h)
        np.add.at(squares,index,h*h)
    n=np.maximum(1,count)
    mean=total/n
    std=np.sqrt(np.maximum(0,squares/n-mean*mean))
    crown=np.clip(mean+.69*std,0,18).reshape(shape)
    # The summit radio masts are modelled separately. Low green areas keep
    # a grass layer. Do not turn rocky cliffs into trees.
    crown=np.where(green,np.maximum(.37,crown),np.where((crown>2.5)&(slope<.84),crown,0))
    # Blend into the orthophoto estimate below the ridges. This also avoids
    # a change in height at the outer boundary of the measured area.
    inside=count.reshape(shape)==step**2
    blend=np.minimum(1,ndi.distance_transform_edt(inside)/10).astype(np.float32)
    blend*=np.clip((ground-525)/86,0,1)
    blend=blend*blend*(3-2*blend)
    print('upland cells',np.count_nonzero(blend),'with full weight',np.count_nonzero(blend==1))
    return estimated+(crown-estimated)*blend


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--download',action='store_true')
    if cli.parse_args().download:download()
    survey()
