"""Build metre-scaled, streamable near-field orthophotos with PLATEAU road coverage.
Input is the archived Tokyo aerial ortho product, not third-party web map tiles.
"""
from collections import namedtuple
import argparse
import json
import math
import zipfile
from xml.etree import ElementTree as ET

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.windows import from_bounds
from shapely import Polygon, STRtree, box
from PIL import Image
from bake import CACHE, REGIONS, REPORT, OUT, project, sheets

SIDE=768
DETAIL=OUT/'detail'
Source=namedtuple('Source','path left top right bottom')

def road_index(reg):
    roads=[]
    with zipfile.ZipFile(CACHE/reg.name/'city.zip') as z:
        for name in sorted(z.namelist()):
            if not name.endswith('.gml') or not ('/tran/' in name or '/trk/' in name):continue
            with z.open(name) as f:
                for _,node in ET.iterparse(f,events=['end']):
                    if node.tag.split('}')[-1] not in ('Road','Track'):continue
                    parts=node.find('./{*}lod1MultiSurface')
                    if parts is not None:
                        for poly in parts.iterfind('.//{*}Polygon'):
                            p=poly.find('./{*}exterior//{*}posList')
                            if p is None:continue
                            ext=project(p)
                            if len(ext)<4:continue
                            roads.append(Polygon(ext,[project(h) for h in poly.iterfind('./{*}interior//{*}posList')]))
                    node.clear()
    return STRtree(roads)

def ortho_index(reg):
    result=[]
    for path in sheets(reg,'ortho'):
        with rasterio.open('/vsizip/'+str(path)) as im:
            a,b,c,d=im.bounds
            result.append(Source(path,a+6800,-d-393000,c+6800,-b-393000))
    return result

def sample(orthos,roads,x,z,res):
    length=round(SIDE/res)
    rgb=np.zeros((length,length,3),np.uint8)
    for path,left,top,right,bottom in orthos:
        if x+SIDE<=left or z+SIDE<=top or x>=right or z>=bottom:continue
        a,b,c,d=max(left,x),max(top,z),min(right,x+SIDE),min(bottom,z+SIDE)
        u,v=round((a-x)/res),round((b-z)/res)
        u1,v1=round((c-x)/res),round((d-z)/res)
        if u1<=u or v1<=v:continue
        with rasterio.open('/vsizip/'+str(path)) as im:
            area=from_bounds(a-6800,-d-393000,c-6800,-b-393000,im.transform)
            data=im.read(window=area,out_shape=(3,v1-v,u1-u),resampling=Resampling.average)
        rgb[v:v1,u:u1]=data.transpose(1,2,0)
    v=rgb.mean(axis=-1,dtype=np.float32)
    gain=np.clip((115/(v+1))**.36,.63,1.8)
    arr=rgb*gain[...,None]
    arr[(v>250)|(v<2)]=[63,68,65]
    # Include kerbs and roadway surfaces. Preserve fine pavement marks in the photograph.
    ids=roads.query(box(x,z,x+SIDE,z+SIDE))
    if len(ids):
        street=rasterize(roads.geometries[ids],out_shape=(length,length),
            transform=rasterio.Affine(res,0,x,0,res,z),dtype=np.uint8,default_value=1)
        select=street.astype(bool)
        shade=np.clip(49+v[select]*.408,77,147)
        arr[select]=arr[select]*.34+shade[:,None]*np.array([.635,.665,.68],np.float32)
    return Image.fromarray(np.clip(arr,0,255).astype(np.uint8))

def generate(reg,redo):
    DETAIL.mkdir(exist_ok=True)
    height=np.load(REPORT/(reg.name+'-height.npy'))
    orthos=ortho_index(reg)
    roads=road_index(reg)
    table=[]
    size=0
    n=SIDE//reg.step
    for row in range(math.ceil(reg.height/SIDE)):
        for col in range(math.ceil(reg.width/SIDE)):
            tile=height[row*n:(row+1)*n,col*n:(col+1)*n]
            if not tile.size or tile.max()<=1:continue
            key=reg.name+'-'+str(col)+'-'+str(row)
            path=DETAIL/(key+'.webp')
            x,z=reg.x+SIDE*col,reg.z+SIDE*row
            near=reg.name=='aoga' or (abs(x+SIDE/2-2200)<1550 and abs(z+SIDE/2+73100)<1090)
            if redo or not path.is_file():
                img=sample(orthos,roads,x,z,.5 if near else .8)
                img.save(path,quality=85 if near else 76,method=4)
            table.append([col,row])
            size+=path.stat().st_size
        print(reg.name,'row',row,'tiles',len(table),'bytes',size,flush=True)
    (DETAIL/(reg.name+'.json')).write_text(json.dumps(table,separators=(',',':'))+'\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('region',choices=REGIONS)
    parser.add_argument('--redo',action='store_true',help='regenerate existing WebP tiles as well as missing ones')
    args=parser.parse_args()
    generate(REGIONS[args.region],args.redo)
