"""Bake the Tokyo islands into local, metre-scaled height grids, orthomosaics and footprints.
Run from repo root after fetch.py. Coordinate convention: EPSG:6677 E+6800, height, -N-393000.
"""
from __future__ import annotations
import argparse
import gzip
import json
import zipfile
from dataclasses import dataclass
from pathlib import Path
from xml.etree import ElementTree as ET
import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.features import rasterize
import scipy.ndimage as ndi
from pyproj import Transformer
from shapely import Polygon
from PIL import Image
from fetch import CACHE, ROOT

OUT = ROOT/'public/geo'
REPORT = ROOT/'.cache/reports'
PROJ=Transformer.from_crs(4326,6677,always_xy=True)

@dataclass
class Region:
    name:str
    x:int
    z:int
    width:int
    height:int
    step:int
    tex:int

REGIONS={
    'aoga': Region('aoga',-1024,-2176,3072,4096,2,1),
    'hachi':Region('hachi',-8704,-78848,18432,14336,8,4),
}
NODATA=-2048
AIRFIELDS=json.loads((ROOT/'src/world/airfields.json').read_text())


def airfield_coordinates(island,x,z):
    """Convert east/south metres to the axes of the site model (inverse of Site.world)."""
    origin=AIRFIELDS[island]
    angle=np.deg2rad(origin['bearing'])
    dx,dz=x-origin['x'],z-origin['z']
    return dx*np.cos(angle)+dz*np.sin(angle), -dx*np.sin(angle)+dz*np.cos(angle)


def sheets(region: Region, layer:str):
    root=CACHE/region.name/layer
    for key in sorted(json.loads((root/'index.json').read_text())):
        path=root/(key+'.zip')
        if not path.exists():
            raise FileNotFoundError(path)
        yield path

def mosaic(reg:Region, layer:str, step:int):
    """Read directly into a common pixel-centred metre grid, preserving NoData."""
    dem=layer.startswith('grd')
    shape=(reg.height//step,reg.width//step)
    grid=np.full(shape,NODATA,np.float32) if dem else np.zeros((*shape,3),np.uint8)
    for path in sheets(reg,layer):
        with rasterio.open('/vsizip/'+str(path)) as ds:
            if ds.crs and ds.crs.to_epsg()!=6677:
                raise ValueError((path,ds.crs))
            x0,z0=round((ds.bounds.left+6800-reg.x)/step),round((-ds.bounds.top-393000-reg.z)/step)
            x1,z1=round((ds.bounds.right+6800-reg.x)/step),round((-ds.bounds.bottom-393000-reg.z)/step)
            if x0>=shape[1] or z0>=shape[0] or x1<=0 or z1<=0 or x1<=x0 or z1<=z0:
                continue
            data=ds.read(out_shape=(ds.count,z1-z0,x1-x0),resampling=Resampling.average,masked=dem)
            valid=data[:,max(0,-z0):shape[0]-z0,max(0,-x0):shape[1]-x0]
            target=grid[max(0,z0):z1,max(0,x0):x1]
            if dem:
                target[:]=np.maximum(target,valid[0].filled(NODATA))
            else:
                target[:]=valid.transpose(1,2,0)
    return grid

def compress(data:bytes,file:Path):
    # Opaque .bin files prevent a web server from decompressing the payload twice.
    file.write_bytes(gzip.compress(data,compresslevel=8,mtime=0))

def height(reg:Region):
    step=reg.step if reg.step==2 else 4
    raw=mosaic(reg,'grd50',step)
    # Small unsampled holes that are enclosed by land use local interpolation.
    valid=(raw!=NODATA)&np.isfinite(raw)&(raw<=1100)&(raw>-150)
    missing=~valid
    interior=ndi.binary_fill_holes(raw>0)&missing
    print(reg.name,'before fill, interior holes',interior.sum(),'peak',raw.max(),flush=True)
    if interior.any():
        rows,cols=np.nonzero(interior)
        from scipy.spatial import cKDTree
        near=np.column_stack(np.where(ndi.binary_dilation(interior)&valid))
        d,j=cKDTree(near).query(np.column_stack((rows,cols)),k=4)
        w=1/(.01+d*d)
        raw[rows,cols]=(w*raw[near[j,0],near[j,1]]).sum(axis=1)/w.sum(axis=1)
        valid|=interior
    # Offshore grid has irregular edges. Leave all measured depths intact, fill exterior as deep water.
    raw[~valid]=-45
    # Feather ONLY missing seafloor beyond the extent of the sounding survey.
    # Hard cutoffs would draw a false polygonal reef at the survey boundary.
    if reg.name=='aoga':
        dist,where=ndi.distance_transform_edt(~valid,return_indices=True)
        band=(~valid)&(dist<96/step)
        nearest=raw[where[0][band],where[1][band]]
        raw[band]=np.maximum(-45,np.minimum(-3,nearest)-dist[band]*step*.45)
    else:
        from scipy.spatial import cKDTree
        edge=np.column_stack(np.where(valid&ndi.binary_dilation(~valid)))
        band=(~valid)&ndi.maximum_filter(valid,size=35)
        dist,ids=cKDTree(edge).query(np.column_stack(np.where(band)))
        raw[band]=np.maximum(-45,np.minimum(-3,raw[edge[ids,0],edge[ids,1]])-dist*step*.65)
    if reg.step>step:
        raw=raw.reshape(raw.shape[0]//2,2,raw.shape[1]//2,2).mean(axis=(1,3))
    h=np.pad(raw,((0,1),(0,1)),constant_values=-45)
    # Store this much higher precision than a float16, with row-wise predictive coding.
    y=np.rint(h*32).astype('<i2')
    compress(np.diff(y,axis=1,prepend=np.zeros((y.shape[0],1),'<i2')).astype('<i2').tobytes(),OUT/(reg.name+'.bin'))
    np.save(REPORT/(reg.name+'-height.npy'),h)
    rz,cx=np.unravel_index(h.argmax(),h.shape)
    print('grid',h.shape,'max',float(h[rz,cx]),reg.x+(cx+.5)*reg.step,reg.z+(rz+.5)*reg.step,flush=True)
    land=Image.fromarray(np.clip((h+50)*.28,0,255).astype('uint8'))
    land.thumbnail((1100,1100))
    land.save(REPORT/(reg.name+'-height.png'))
    np.save(REPORT/(reg.name+'-holes.npy'),interior)

def project(ring):
    triplets=np.fromstring(ring.text,sep=' ').reshape(-1,3)
    east,north=PROJ.transform(triplets[:,1],triplets[:,0])
    return np.column_stack((east+6800,-north-393000))

def features(reg:Region):
    city=CACHE/reg.name/'city.zip'
    streets=[]
    buildings=[]
    counts={}
    with zipfile.ZipFile(city) as z:
        for path in sorted(z.namelist()):
            if not path.endswith('.gml') or not any('/'+k+'/' in path for k in ['bldg','tran','trk']):continue
            with z.open(path) as f:
                for _,node in ET.iterparse(f,events=['end']):
                    tag=node.tag.split('}')[-1]
                    if tag not in ('Road','Track','Building'):continue
                    counts[tag]=counts.get(tag,0)+1
                    if tag=='Building':
                        root=node.find('./{*}lod0RoofEdge')
                        if root is None:root=node.find('./{*}lod0FootPrint')
                        if root is None:
                            raise ValueError('Missing footprint in '+path)
                        height0=float(node.findtext('./{*}measuredHeight',default='4.0'))
                        floors=int(node.findtext('./{*}storeysAboveGround',default='1'))
                    else:
                        root=node.find('./{*}lod1MultiSurface')
                        if root is None:continue
                    for poly in root.iterfind('.//{*}Polygon'):
                        p=poly.find('./{*}exterior//{*}posList')
                        if p is None:continue
                        ext=project(p)
                        if len(ext)<4:continue
                        geo=Polygon(ext,[project(h) for h in poly.iterfind('./{*}interior//{*}posList')])
                        if geo.area<.5:continue
                        if tag!='Building':
                            streets.append((geo,180 if tag=='Track' else 255))
                            continue
                        verts=np.rint(np.array(geo.simplify(.16).exterior.coords)[:-1]*10).astype(int)
                        if len(verts)<3:continue
                        buildings.append([round(max(2,min(60,height0))*10),max(1,floors),*verts.flatten().tolist()])
                    node.clear()
    print(reg.name,counts,'footprints',len(buildings),'streets',len(streets),flush=True)
    compress(json.dumps(buildings,separators=(',',':')).encode('utf8'),OUT/(reg.name+'-city.bin'))
    transform=rasterio.Affine(reg.tex,0,reg.x,0,reg.tex,reg.z)
    mask=rasterize(streets,out_shape=(reg.height//reg.tex,reg.width//reg.tex),transform=transform,dtype=np.uint8)
    np.save(REPORT/(reg.name+'-roads.npy'),mask)
    (REPORT/(reg.name+'-city.json')).write_text(json.dumps(dict(counts,polygons=len(buildings),surfaces=len(streets))))

def orthos(reg:Region):
    grid=mosaic(reg,'ortho',reg.tex)
    np.save(REPORT/(reg.name+'-ortho.npy'),grid)
    im=Image.fromarray(grid)
    im.thumbnail((1200,1200))
    im.save(REPORT/(reg.name+'-ortho.jpg'),quality=96)

def color(reg:Region):
    rgb=np.load(REPORT/(reg.name+'-ortho.npy'))
    streets=np.load(REPORT/(reg.name+'-roads.npy'))
    h=np.load(REPORT/(reg.name+'-height.npy'))
    out=np.empty_like(rgb)
    # Equalise large changes in survey exposure while keeping the real ground colours.
    # Draw the PLATEAU street surfaces into the diffuse layer so they adhere to slopes.
    for y in range(0,rgb.shape[0],512):
        arr=rgb[y:y+512].astype(np.float32)
        v=arr.mean(axis=-1)
        gain=np.clip((115/(v+1))**.36,.63,1.8)
        arr=arr*gain[...,None]
        street=streets[y:y+len(arr)].astype(np.float32)/255.
        shade=np.clip(v*.4+57,80,156)
        arr=arr*(1-street[...,None]*.65)+street[...,None]*.65*shade[...,None]
        row=np.minimum((np.arange(y,y+len(arr))+.5)*reg.tex//reg.step,h.shape[0]-1).astype(int)
        col=np.minimum((np.arange(arr.shape[1])+.5)*reg.tex//reg.step,h.shape[1]-1).astype(int)
        level=h[row[:,None],col]
        arr[(level<-3.5)|(v>250)|(v<2)]=[63,68,65]
        out[y:y+len(arr)]=np.clip(arr,0,255).astype(np.uint8)
    im=Image.fromarray(out)
    if im.width>4096:im=im.resize((4096,round(4096*im.height/im.width)),Image.Resampling.LANCZOS)
    im.save(OUT/(reg.name+'.webp'),quality=86,method=6)
    im.thumbnail((768,768))
    im.save(OUT/(reg.name+'-low.webp'),quality=80)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('region',choices=REGIONS)
    parser.add_argument('parts',nargs='*')
    args=parser.parse_args()
    REPORT.mkdir(exist_ok=True,parents=True)
    OUT.mkdir(exist_ok=True,parents=True)
    ops={op.__name__:op for op in [height,features,orthos,color]}
    for k in args.parts or ops:
        ops[k](REGIONS[args.region])
