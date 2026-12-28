"""Estimate roof colours from the original Tokyo orthos inside each PLATEAU
polygon, and record image and LiDAR coverage independently of the game mesh.
Run after bake.py and cover.py. Raw pixel values are not used as a texture.
"""
import csv
import gzip
import json
import sys

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.features import rasterize
from shapely import Polygon, STRtree, box, contains_xy

from bake import REGIONS, REPORT, OUT, sheets, compress


def build(reg):
    rows = json.loads(gzip.decompress((OUT / (reg.name + '-city.bin')).read_bytes()))
    shapes = [Polygon(np.array(row[2:]).reshape(-1, 2) / 10).buffer(0) for row in rows]
    tree = STRtree(shapes)
    pixels = [[] for _ in rows]
    aoga = reg.name == 'aoga'
    step = .4 if aoga else .8
    # Sample the interior to avoid the ground adjacent to the building. For
    # small outbuildings, shrink the inset so some examples remain.
    inset = [s.buffer(-min(.73, np.sqrt(s.area)*.125)) for s in shapes]
    for path in sheets(reg, 'ortho'):
        with rasterio.open('/vsizip/' + str(path)) as src:
            a,b,c,d = src.bounds
            x,z = a + 6800, -d - 393000
            ids = tree.query(box(x, z, c+6800, -b-393000))
            if not len(ids):
                continue
            w,h = round((c-a)/step), round((d-b)/step)
            data = src.read(out_shape=(3,h,w), resampling=Resampling.average).transpose(1,2,0)
            for i in ids:
                shape = inset[i] if not inset[i].is_empty else shapes[i]
                left,top,right,bottom = shape.bounds
                u = np.arange(max(0, int((left-x)/step)), min(w, int((right-x)/step)+1))
                v = np.arange(max(0, int((top-z)/step)), min(h, int((bottom-z)/step)+1))
                inside = contains_xy(shape,x+(u+.5)*step,z+(v[:,None]+.5)*step)
                if inside.any():
                    pixels[i].append(data[v[:,None],u][inside])

    lid = np.load(REPORT / 'aoga-returns.npy') if aoga else None
    palette = np.zeros((len(rows),3), dtype=np.uint8)
    audit = []
    for i, ((height,_,*coords),shape) in enumerate(zip(rows,shapes)):
        samples = np.concatenate(pixels[i],axis=0) if pixels[i] else np.empty((0,3))
        samples = samples[samples.max(axis=1)>3]
        if len(samples):
            # Slightly favour the brighter slope of a pitched roof. Use a
            # restrained blue/grey on pixels dominated by adjacent foliage.
            rgb = np.percentile(samples,60,axis=0)
            r,g,b = rgb
            value = np.mean(rgb)
            chroma = rgb-value
            if g>r*1.04 and g>b*1.14:
                chroma = [0,3,6]
            paint = 56 + (value-38)*.807 + np.array(chroma)*1.13
            palette[i] = np.clip(paint,37,234).astype(np.uint8)
        lidar_h = ''
        if aoga:
            left,top,right,bottom = shape.bounds
            x0,z0 = int((left-reg.x)/2), int((top-reg.z)/2)
            x1,z1 = int((right-reg.x)/2)+1, int((bottom-reg.z)/2)+1
            mask = rasterize([shape],(z1-z0,x1-x0),transform=rasterio.Affine(
                2,0,reg.x+x0*2,0,2,reg.z+z0*2),all_touched=True)
            returns = lid[z0:z1,x0:x1][mask>0]
            if returns.size:
                lidar_h = round(float(np.percentile(returns,90)),1)
        x,z = shape.centroid.coords[0]
        audit.append([i,round(x,1),round(z,1),round(shape.area,1),height/10,lidar_h,
                      len(samples),bytes(palette[i]).hex()])
    with (REPORT/(reg.name+'-roofs.csv')).open('w',newline='') as f:
        w = csv.writer(f)
        w.writerow(['id','east','south','area','plateau_m','lidar_p90_m','ortho_samples','rgb'])
        w.writerows(audit)
    compress(palette.tobytes(),OUT / (reg.name + '-roofs.bin'))
    print(reg.name,len(shapes),'features, matched images',sum(row[6]>0 for row in audit),
          'no pixel', [row[0] for row in audit if not row[6]][:15],flush=True)


if __name__ == '__main__':
    for key in sys.argv[1:] or REGIONS.keys():
        build(REGIONS[key])
