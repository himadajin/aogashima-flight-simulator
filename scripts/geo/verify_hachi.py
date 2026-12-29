"""Compare the actual terrain query on both Hachijo islands with the 2 m
aggregate of the original 0.50 m Tokyo grid. Metrics are game approximation
errors, not accuracies of the survey. Run scripts/qa/elevations.ts hachi first.
"""
import csv
import json
from pathlib import Path
import numpy as np
from bake import OUT, REPORT
from hachi_relief import N, SPACING, native_grid, reg

reference=native_grid()
source={label:np.memmap(REPORT/('hachi-'+label+'.f32'),mode='r',dtype='<f4',shape=reference.shape)
        for label in ['base','play']}


def metric(samples):
    if len(samples)==0:return [0,0,0]
    return [round(float(n),4) for n in (samples.mean(dtype=np.float64),np.percentile(samples,95),samples.max())]


def check():
    keys=json.loads((OUT/'detail/hachi.json').read_text())
    results=[]
    errors={name:[] for name in source}
    maximum=0
    peak=[]
    land=0
    for i,j in keys:
        area=np.s_[j*N:(j+1)*N,i*N:(i+1)*N]
        ref=reference[area]
        mask=np.isfinite(ref)&(ref>2)&(ref<1100)
        count=int(mask.sum())
        land+=count
        row=[i,j,reg.x+i*N*SPACING,reg.z+j*N*SPACING,count]
        for label,height in source.items():
            delta=np.abs(height[area][mask]-ref[mask])
            stats=metric(delta)
            errors[label].append(delta)
            row+=stats
            if label=='play' and maximum<stats[2]:
                maximum=stats[2]
                r,c=np.unravel_index(np.flatnonzero(mask)[delta.argmax()],ref.shape)
                peak=[float(row[2]+(c+.5)*SPACING),float(row[3]+(r+.5)*SPACING)]
        results.append(row)
    all_land=sum(int(((rows>2)&(rows<1100)).sum()) for rows in np.array_split(reference,56))
    print('Above 2 m in detail tiles / region',land,all_land)
    for name,samples in errors.items():print(name,'mean p95 max',metric(np.concatenate(samples)))
    print('Largest game deviation at',peak)
    labels=['i','j','east_m','south_m','samples']
    labels += [name+'_'+key+'_m' for name in source for key in ['mean','p95','max']]
    with Path('docs/hachi-terrain.csv').open('w',newline='') as output:
        writer=csv.writer(output,lineterminator='\n')
        writer.writerow(labels)
        writer.writerows(results)


if __name__=='__main__':
    check()
