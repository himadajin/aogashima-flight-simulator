"""Measure the exposed silhouette of a few Hachijo landmarks. Does not
assume all high returns in a PLATEAU footprint are occupied floors.
Run after bake.py. Only the six listed LAS sheets are needed here.
"""
import argparse
import csv
from zipfile import ZipFile

import laspy
import numpy as np

from bake import REPORT
from fetch import CACHE,get,index

# Name, east, south, half-width, source tiles
SITES=[
    ('summit',4794,-70465,37,('09UD7954','09UD7955')),
    ('south',5050,-69030,29,('09UD7995',)),
    ('west',1655,-73666,34,('09UD6847',)),
    ('apron',2155,-73159,126,('09UD6868','09UD6858')),
]
ROOT=CACHE/'hachi/lp'


def download():
    urls=index('hachi','lp')
    for *_,sheets in SITES:
        for key in sheets:
            get(urls[key],ROOT/(key+'.zip'),True)


def bounds(east,south,half,sheets):
    samples=[]
    for sheet in sheets:
        with ZipFile(ROOT/(sheet+'.zip')) as z:
            name=next(k for k in z.namelist() if k.lower().endswith('.las'))
            with z.open(name) as f,laspy.open(f) as las:
                for pts in las.chunk_iterator(500_000):
                    x=np.asarray(pts.x)+6800
                    zcoord=-np.asarray(pts.y)-393000
                    valid=(abs(x-east)<half)&(abs(zcoord-south)<half)
                    if not valid.any():continue
                    y=np.asarray(pts.z)
                    samples.append(np.stack((x[valid],y[valid],zcoord[valid]),axis=1))
    return np.concatenate(samples)


def measure():
    REPORT.mkdir(exist_ok=True,parents=True)
    with (REPORT/'hachi-landmarks.csv').open('w',newline='') as f:
        out=csv.writer(f)
        out.writerow(['site','level_m','count','x05','x50','x95','z05','z50','z95'])
        for name,x,z,r,sheets in SITES:
            points=bounds(x,z,r,sheets)
            np.save(REPORT/('hachi-'+name+'.npy'),points)
            print(name,len(points),np.percentile(points[:,1],[1,50,95,99,100]),flush=True)
            for y in range(int(points[:,1].min()),int(points[:,1].max())+1):
                row=points[(points[:,1]>=y)&(points[:,1]<y+1)]
                if len(row):
                    intervals=np.percentile(row[:,[0,2]],[5,50,95],axis=0).T.ravel()
                    out.writerow([name,y,len(row),*np.round(intervals,2)])


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--download',action='store_true')
    if parser.parse_args().download:download()
    measure()
