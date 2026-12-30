"""Compare the release terrain at every survey centre, not at the
vertices used to fit the heightfield. Run audit.py and scripts/qa/elevations.ts first.
"""
import csv
import gzip
import json
import numpy as np
from rasterio.features import shapes
from shapely.geometry import shape
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from bake import REPORT, OUT, REGIONS
from relief import load

reg=REGIONS['aoga']
source=load()
land=source>0
base,play=(np.memmap(REPORT/f'aoga-{name}.f32',mode='r',dtype='<f4',shape=land.shape)
           for name in ('base','play'))
cover=np.frombuffer(gzip.decompress((OUT/'aoga-cover.bin').read_bytes()),dtype='uint8').reshape(2048,1536)
with (REPORT/'terrain-audit.csv').open() as audit:
    reference=list(csv.DictReader(audit))
assert np.isfinite(base).all() and np.isfinite(play).all()


def metric(values):
    if not len(values):return {}
    return dict(samples=int(values.size),mae=round(float(np.mean(values,dtype='float64')),4),
                p95=round(float(np.percentile(values,95)),4),max=round(float(values.max()),4))


def edge(condition):
    # Positive side of the four-neighbour still-water boundary. Tides and
    # wave displacement are excluded. Keep rocks and the engineered deck.
    return np.array(np.nonzero(condition & ~ndi.binary_erosion(condition))).T


def shore(a,b):
    distance=cKDTree(a).query(b)[0]*.5
    return metric(distance),b[distance.argmax()].tolist()


def path(x,z,x2,z2):
    samples=np.ceil(np.hypot(x2-x,z2-z)*2).astype(int)
    c=((np.linspace(x,x2,samples)-reg.x)*2).astype(int)
    r=((np.linspace(z,z2,samples)-reg.z)*2).astype(int)
    ok=land[r,c]
    return metric(np.abs(source[r,c]-play[r,c])[ok])


def pos(r,c):
    return [reg.x+.5*c+.25,reg.z+.5*r+.25]


def area(i,j):
    u,v=i-reg.x,j-reg.z
    return np.s_[max(0,v)*2:(v+250)*2,max(0,u)*2:(u+250)*2]


def chart(rows):
    display=[]
    display.append('<svg xmlns="http://www.w3.org/2000/svg" width="830" height="934" viewBox="0 0 830 934">')
    display.append('<rect width="830" height="934" rx="10" fill="#092235"/>')
    display.append('<g font-family="sans-serif" fill="#f3f6f4"><text x="50" y="48" font-size="22">青ヶ島　地形と検査区画</text>')
    display.append(f'<text x="50" y="74" font-size="13">検査対象 {len(rows)} 区画　　1 マス 250 m　　等高線 80 m　　北が上</text>')
    display.append('<g transform="translate(50,100)">')
    scale=.18
    for row in rows:
        x,z=int(row['east_m']),int(row['south_m'])
        highlight=row['construction']!='-'
        tint='#96673f' if highlight else '#22465a' if row['type']=='coast' else '#1b5163'
        display.append(f'<rect x="{(x-reg.x)*scale:.1f}" y="{(z-reg.z)*scale:.1f}" width="45" height="45" fill="{tint}"/>')
    for elev in range(0,401,80):
        for geo,value in shapes((play[::8,::8]>elev).astype('uint8')):
            if value!=1:continue
            polygon=shape(geo).simplify(1.05)
            if polygon.area<3:continue
            points=' '.join(f'{x*4*scale:.1f},{z*4*scale:.1f}' for x,z in polygon.exterior.coords)
            display.append(f'<polygon points="{points}" fill="#a2daca" fill-opacity=".12" stroke="#adede4" stroke-opacity=".65" stroke-width=".7"/>')
    for row in rows:
        x,z=int(row['east_m']),int(row['south_m'])
        display.append(f'<g transform="translate({(x-reg.x)*scale:.1f},{(z-reg.z)*scale:.1f})"><rect width="45" height="45" stroke="#b5d2df" stroke-width=".45" fill="none"/>')
        display.append(f'<text x="22.5" y="26" font-size="10.5" text-anchor="middle" stroke="#163850" stroke-width="2.2" paint-order="stroke">{row["sector"][1:]}</text></g>')
    display.append('</g><g transform="translate(644,230)" font-size="13">')
    for k,(color,title) in enumerate([('#1b5163','内陸'),('#22465a','海岸・岩礁'),('#96673f','着陸場・港の整形')]):
        display.append(f'<rect y="{k*35}" width="19" height="19" fill="{color}"/><text x="28" y="{k*35+15}">{title}</text>')
    display.append('<path d="M0 170v5h90v-5" stroke="white" fill="none"/><text y="195">500 m</text>')
    display.append('<text y="248">A ＋ 区画番号で</text><text y="269">台帳を参照</text></g>')
    display.append('<text x="50" y="892" font-size="13">東京都デジタルツイン 島しょ地域点群データを加工　CC BY 4.0</text></g></svg>')
    (REPORT/'coverage.svg').write_text('\n'.join(display)+'\n')


def run():
    rows=[]
    highpoints=[]
    total=0
    for record in reference:
        x,z=int(record['east_m']),int(record['south_m'])
        idx=area(x,z)
        valid=land[idx]
        assert valid.any()
        total+=int(valid.sum())
        difference=np.abs(play[idx]-source[idx])
        fine=metric(difference[valid])
        main=metric(np.abs(base[idx]-source[idx])[valid])
        top=np.unravel_index(np.argmax(difference*valid),valid.shape)
        east,south=pos(top[0]+idx[0].start,top[1]+idx[1].start)
        highpoints.append((fine['max'],record['sector'],east,south,float(source[idx][top]),float(play[idx][top])))
        trees=cover[idx[0].start//4:idx[0].stop//4,idx[1].start//4:idx[1].stop//4]
        area_type='-'
        if x<-19 and x+250>-91 and z<-1193 and z+250>-1269:area_type='heliport'
        if x<0 and x+250>-310 and z<1248 and z+250>910:area_type='quay-region'
        rows.append(dict(sector=record['sector'],east_m=x,south_m=z,type=record['type'],native_land=fine['samples'],
                         native_peak_m=round(float(source[idx].max()),3),play_peak_m=round(float(play[idx].max()),3),
                         base_mae_m=main['mae'],play_mae_m=fine['mae'],play_p95_m=fine['p95'],
                         play_max_m=fine['max'],max_east_m=east,max_south_m=south,
                         tree_cells=int(((trees>0)&(trees<62)).sum()),buildings=record['buildings'],
                         construction=area_type))
    assert total==land.sum()
    assert all(int(r['interior_no_data'])==0 for r in reference)
    a,b=edge(land),edge(play>0)
    o,d=shore(a,b);p,s=shore(b,a)
    summary=dict(sectors=len(rows),samples=total,base=metric(np.abs(base[land]-source[land])),
                 play=metric(np.abs(play[land]-source[land])),ref_to_play=p,play_to_ref=o,
                 farthest_coast_ref=pos(*s),farthest_coast_play=pos(*d),
                 north_south=path(670,-2050,670,1800),west_east=path(-335,1230,1750,-610),
                 source_peak_m=round(float(source.max()),4),play_peak_m=round(float(play.max()),4))
    print(json.dumps(summary,indent=2))
    print('Largest deviations by sector',sorted(highpoints,reverse=True)[:6])
    (REPORT/'comparison.json').write_text(json.dumps(summary,indent=2)+'\n')
    with (REPORT/'terrain-comparison.csv').open('w') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)
    chart(rows)


if __name__=='__main__':run()
