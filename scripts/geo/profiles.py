"""Fit simple ridge / hip / shed / flat forms to the Aogashima aerial laser returns.
Store a few parameters per roof. No raw points are distributed by this stage.
"""
import gzip
import json
from zipfile import ZipFile

import laspy
import numpy as np
import shapely as shp
from rasterio import Affine
from rasterio.features import rasterize
from bake import OUT, REPORT, REGIONS, sheets, compress


# Zero-based footprint in the 2024 model. Fit only the building below the mast.
RADIO_STATION=237


def acquire(reg, polygons):
    cache = REPORT / (reg.name + '-rooftops.npz')
    if cache.is_file():
        with np.load(cache) as f:
            return [f[str(i)] for i in range(len(polygons))]
    # Use a 1/4 m footprint stencil. Neighbouring roads and trees would distort
    # fitting at low eaves, so keep only the interior and first returns.
    step = .25
    mask = rasterize([(s.buffer(-.18),i+1) for i,s in enumerate(polygons)],
        (round(reg.height/step),round(reg.width/step)),
        transform=Affine(step,0,reg.x,0,step,reg.z),dtype='uint16')
    groups = [[] for _ in polygons]
    for p in sheets(reg,'lp'):
        with ZipFile(p) as z:
            name = next(n for n in z.namelist() if n.lower().endswith('.las'))
            with z.open(name) as stream, laspy.open(stream) as f:
                h = f.header
                left,right = (int((x+6800-reg.x)/step) for x in (h.x_min,h.x_max))
                top,bottom = (int((-y-393000-reg.z)/step) for y in (h.y_max,h.y_min))
                if not mask[top:bottom+1,left:right+1].any():
                    continue
                for pts in f.chunk_iterator(500000):
                    x = np.asarray(pts.x)+6800
                    zc = -np.asarray(pts.y)-393000
                    index = mask[((zc-reg.z)/step).astype(int),((x-reg.x)/step).astype(int)]
                    valid = (index>0)&(np.asarray(pts.classification)==1)&(np.asarray(pts.return_number)==1)
                    if not valid.any():
                        continue
                    positions = np.column_stack((x[valid],zc[valid],np.asarray(pts.z)[valid])).astype(np.float32)
                    ids = index[valid]
                    for i in np.unique(ids):
                        groups[i-1].append(positions[ids==i])
        print(p.stem,flush=True)
    data = [np.concatenate(g,axis=0) if g else np.empty((0,3)) for g in groups]
    np.savez(cache,**{str(i):g for i,g in enumerate(data)})
    return data


def source():
    rows = json.loads(gzip.decompress((OUT/'aoga-city.bin').read_bytes()))
    polygons = [shp.Polygon(np.array(row[2:]).reshape(-1,2)*.1).buffer(0) for row in rows]
    clouds = acquire(REGIONS['aoga'],polygons)
    return rows,polygons,clouds

def fit(shape, cloud, height):
    # Evaluate the two principal axes of the footprint. Robust score discounts
    # antennas, vegetation behind the house, and shadows in the point returns.
    rect = np.array(shape.minimum_rotated_rectangle.exterior.coords)[:-1]
    centre = rect.mean(axis=0)
    points = cloud[::max(1,len(cloud)//1024)]
    level = points[:,2]
    best = (0.,0,0.,0.,0.,np.array([1.,0.]))
    if len(level)<18 or shape.area<6:
        return centre,best
    def score(y):
        diff = np.abs(y-np.median(y))
        return np.minimum(.85,diff).mean()
    best = (score(level)*.871,0,0.,0.,0.,np.array([1.,0.]))
    for axis in range(2):
        delta = rect[axis+1]-rect[axis]
        side = delta/np.linalg.norm(delta)
        along = np.array([-side[1],side[0]])
        a = np.max((rect-centre)@side)
        b = np.max((rect-centre)@along)
        u,v = (points[:,:2]-centre)@side,(points[:,:2]-centre)@along
        for kind in (1,2,3,4):
            # mono-pitch left/right, gable or hip
            if kind==4 and a>b+.05:
                continue
            hip = max(0,b-a) if kind==4 else b+1
            offset = (a+u if kind==1 else a-u) if kind<3 else np.maximum(np.abs(u),np.abs(v)-hip)
            width = a*2 if kind<3 else a
            for pitch in (.07,.103,.15,.2,.25,.30,.36,.42,.49,.58):
                if pitch*width>min(4.18,height*.365) or pitch*width<.20:
                    continue
                value = score(level+pitch*offset)+(.009 if kind<4 else .021)
                if value<best[0]:
                    best = (value,kind,pitch,a,hip,side)
    return centre,best


def mesh(shape, centre, model):
    # A watertight course of gable infill around the measured footprint and
    # separate cladding, projected 18 cm past each wall.
    _,kind,pitch,a,hip,side = model
    along = np.array([-side[1],side[0]])
    def drop(p):
        u,v = (np.array(p)-centre)@side,(np.array(p)-centre)@along
        return pitch*((a+u if kind==1 else a-u) if kind<3 else max(abs(u),abs(v)-hip))
    def line(u,v):
        return centre+u*side+v*along
    def vertex(p):
        return [round(p[0]*100),round(p[1]*100),round(drop(p)*100)]
    # Clip a simple planar roof against the true, often non-rectangular, rim.
    sectors = []
    s = 250
    if kind==4:
        for sign in (1,-1):
            sectors.append([line(0,-hip),line(0,hip),line(sign*s,hip+s),line(sign*s,-hip-s)])
            sectors.append([line(0,sign*hip),line(s,sign*(hip+s)),line(-s,sign*(hip+s))])
    elif kind==3:
        for sign in (1,-1):
            sectors.append([line(0,-s),line(0,s),line(sign*s,s),line(sign*s,-s)])
    else:
        sectors.append([line(-s,-s),line(-s,s),line(s,s),line(s,-s)])
    eaves = shape.buffer(.18,join_style='mitre',mitre_limit=2.3)
    roof, infill = [],[]
    for boundary in sectors:
        zone = shp.Polygon(boundary)
        for part in shp.get_parts(eaves.intersection(zone)):
            if part.geom_type=='Polygon' and part.area>.005:
                roof.append(sum([vertex(p) for p in list(part.exterior.coords)[:-1]],[]))
        if kind:
            for edge in shp.get_parts(shape.exterior.intersection(zone)):
                if edge.geom_type!='LineString':
                    continue
                pts = list(edge.coords)
                for p,q in zip(pts,pts[1:]):
                    infill.append(vertex(p)+vertex(q))
    return [kind,round(a*pitch*(2 if kind<3 else 1)*100),infill,roof]


def write():
    import csv
    from collections import Counter
    rows,polygons,clouds = source()
    models, records = [],[]
    for i,(row,shape,cloud) in enumerate(zip(rows,polygons,clouds)):
        centre, model = fit(shape,cloud,5.25 if i==RADIO_STATION else row[0]/10)
        if i==RADIO_STATION:
            model = (0,0,0,0,0,np.array([1.,0.]))
        models.append(mesh(shape,centre,model))
        records.append([i,len(cloud),model[1],model[2],round(float(model[0]),3),models[-1][1]])
    with (REPORT/'aoga-profiles.csv').open('w',newline='') as f:
        w = csv.writer(f)
        w.writerow(['id','lidar_samples','shape','pitch','cost','ridge_cm'])
        w.writerows(records)
    print(Counter(m[0] for m in models), 'points',sum(len(g) for g in clouds))
    compress(json.dumps(models,separators=(',',':')).encode(),OUT/'aoga-profiles.bin')


if __name__=='__main__':
    write()
