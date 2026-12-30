"""Summarise the Aogashima DEM, imagery and footprints in 250 m sectors."""
import argparse
import csv
import gzip
import json
from collections import Counter
import numpy as np
import rasterio
from bake import REGIONS, OUT, REPORT, ROOT, sheets

def audit(update_sectors=False):
    reg=REGIONS['aoga']
    h=np.load(REPORT/'aoga-height.npy')
    holes=np.load(REPORT/'aoga-holes.npy')
    ortho=np.load(REPORT/'aoga-ortho.npy')
    roads=np.load(REPORT/'aoga-roads.npy')
    footprints=json.loads(gzip.decompress((OUT/'aoga-city.bin').read_bytes()))
    areas=[]
    for path in sheets(reg,'grd50'):
        with rasterio.open('/vsizip/'+str(path)) as ds:
            b=ds.bounds
            areas.append((b.left+6800,-b.top-393000,b.right+6800,-b.bottom-393000,path.stem))
    buildings=Counter()
    for _,_,*p in footprints:
        x,z=np.array(p).reshape(-1,2).mean(axis=0)/10
        buildings[(int(x//250),int(z//250))]+=1
    records=[]
    bright=dark=0
    for j in range(-9,8):
        for i in range(-4,10):
            x,z=i*250,j*250
            v=max(0,z-reg.z);u=max(0,x-reg.x)
            hi=z+250-reg.z;right=x+250-reg.x
            if v>=reg.height or u>=reg.width:continue
            grid=h[v//2:hi//2,u//2:right//2]
            if grid.size==0 or grid.max()<=0:continue
            refs=[ref for x0,z0,x1,z1,ref in areas if x0<x+250 and x1>x and z0<z+250 and z1>z]
            missing=holes[v//2:hi//2,u//2:right//2].sum()
            col=ortho[v:hi,u:right]
            mask=(grid>2)
            rgb=col[:grid.shape[0]*2:2,:grid.shape[1]*2:2]
            white=int((mask & (rgb.min(axis=2)>=253)).sum())
            black=int((mask & (rgb.max(axis=2)<=1)).sum())
            bright+=white
            dark+=black
            records.append([f'A{i+5:02d}-{j+10:02d}',x,z,round(float(grid.max()),2),
                int(mask.sum()),int(missing),white+black,buildings[i,j],
                int(roads[v:hi,u:right].astype(bool).sum()),'coast' if grid.min()<0 else 'land',' '.join(refs)])
    file=REPORT/'terrain-audit.csv'
    with file.open('w') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow(['sector','east_m','south_m','peak_m','land_samples_gt2m','interior_no_data','unknown_color_samples','buildings','road_px','type','source_grd50'])
        w.writerows(records)
    print(len(records),'sectors',len(areas),'sheets',sum(x[7] for x in records),'buildings')
    print('Ortho samples above 2 m:',bright,'white,',dark,'black, total sampled',sum(x[4] for x in records))
    assert sum(x[7] for x in records)==len(footprints)
    if update_sectors:
        # Only the camera inputs belong in the repository. Retain the survey
        # peaks before the base grid is quantized to 1/32 metre.
        sectors=[json.dumps(dict(id=key,x=x,z=z,peak=peak)) for key,x,z,peak,*_ in records]
        fixture=ROOT/'scripts/qa/fixtures/aoga-sectors.json'
        fixture.parent.mkdir(exist_ok=True)
        fixture.write_text('[\n  '+',\n  '.join(sectors)+'\n]\n')

    def points(a,b):
        x,z=np.linspace(a,b,720).T
        r=np.rint((z-reg.z)/2-.5).astype(int)
        c=np.rint((x-reg.x)/2-.5).astype(int)
        return ' '.join(f'{k},{round(177-max(-25,min(float(h[y,x]),425))*.36,1)}' for k,(y,x) in enumerate(zip(r,c)))
    # Both sections share a vertical scale. Fit each full horizontal span to 720 samples.
    with (REPORT/'profiles.svg').open('w') as f:
        f.write('<svg xmlns="http://www.w3.org/2000/svg" width="820" height="540" viewBox="0 0 820 540">\n')
        f.write('<rect width="820" height="540" rx="9" fill="#092235"/>\n')
        for idx,(a,b,label) in enumerate([((670,-2050),(670,1800),'北岸 → 丸山近傍 → 南岸   (X = 670 m)'),
                    ((-335,1230),(1750,-610),'三宝港 → 池之沢 → 東岸')]):
            f.write(f'<g transform="translate(64,{44+idx*246})" font-family="sans-serif" fill="white" font-size="13">\n')
            f.write(f'<text x="0" y="-9" font-size="16">{label}</text>\n')
            distance=np.hypot(b[0]-a[0],b[1]-a[1])
            f.write(f'<text x="720" y="-9" text-anchor="end">水平距離　0 〜 {distance:,.0f} m</text>\n')
            for alt in [0,100,200,300,400]:
                y=177-alt*.36
                f.write(f'<path d="M0 {y}H720" stroke="#708697" stroke-width=".6"/><text x="-11" text-anchor="end" y="{y+4}">{alt} m</text>\n')
            f.write(f'<polygon points="0,194 {points(a,b)} 719,194" fill="#96dce4" fill-opacity=".74"/>\n')
            f.write('<path d="M0 177H720" stroke="#ffc27a"/></g>\n')
        f.write('<text x="64" y="515" font-size="12" fill="white">東京都デジタルツイン 島しょ地域点群データを加工　CC BY 4.0　／　ゲーム用の地形断面</text>\n</svg>\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--update-sectors',action='store_true',help='refresh the tracked camera inputs for capture.mjs sectors')
    audit(parser.parse_args().update_sectors)
