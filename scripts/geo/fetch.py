"""Offline data preparation. Fetch only selected public Tokyo survey sheets and PLATEAU city models.

See docs/sources.md for licensing. Nothing in .cache is required to play the game.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zipfile import ZipFile
import json
import math
import threading
import time
import requests
import mapbox_vector_tile

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / '.cache/raw'
TOKYO = 'https://gic-tokyo.s3.ap-northeast-1.amazonaws.com/2023/dig/'
CITIES = {'aoga': 13402, 'hachi': 13401}
BOUNDS = {'aoga':(139.720,32.415,139.80,32.50),
          'hachi':(139.65,33.04,139.88,33.195)}
state = threading.local()


def get(url, path, zip_file=False):
    if path.is_file():
        return path
    if not hasattr(state, 'http'):
        state.http = requests.Session()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.part')
    for retry in range(4):
        try:
            with state.http.get(url, stream=True, timeout=60) as r:
                r.raise_for_status()
                with tmp.open('wb') as f:
                    for chunk in r.iter_content(1024*128):
                        f.write(chunk)
            if zip_file:
                with ZipFile(tmp) as z:
                    if not z.namelist():
                        raise ValueError('empty zip file')
            tmp.rename(path)
            return path
        except (OSError, requests.RequestException) as err:
            if isinstance(err, requests.HTTPError) and err.response.status_code in (403,404):
                raise
            if retry == 3:
                raise
            time.sleep(1.5 * 2**retry)


def tile(lon, lat, z):
    return (int((lon+180)/360*2**z),
            int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*2**(z-1)))


def index(island, layer):
    west, south, east, north = BOUNDS[island]
    z = 12
    x0,y0 = tile(west,north,z)
    x1,y1 = tile(east,south,z)
    dest = CACHE/island/layer
    urls = {}
    for x in range(x0,x1+1):
        for y in range(y0,y1+1):
            path = dest/f'{z}_{x}_{y}.pbf'
            url = f'{TOKYO}Vectortile/toushobu/{layer}/{z}/{x}/{y}.pbf'
            try:
                get(url, path)
            except requests.HTTPError as err:
                if err.response.status_code in [403,404]:
                    continue
                raise
            data=mapbox_vector_tile.decode(path.read_bytes())
            for vector in data.values():
                for item in vector['features']:
                    props = item['properties']
                    url = props['URL']
                    if not url.startswith(TOKYO) or not url.endswith('.zip'):
                        raise ValueError(f'Unexpected URL {url}')
                    urls[props['MESH_NO']] = url
    if not urls:
        raise ValueError(f'No coverage found for {layer}')
    (dest/'index.json').write_text(json.dumps(urls,ensure_ascii=False,indent=2,sort_keys=True))
    return urls


def city(island):
    path = get('https://api.plateauview.mlit.go.jp/datacatalog/citygml/'+str(CITIES[island]),CACHE/island/'city.json')
    url = next(c['url'] for c in json.loads(path.read_text())['cities'] if c['year']==2024)
    if not url.startswith('https://assets.cms.plateau.reearth.io/'):
        raise ValueError(url)
    path = get(url, CACHE/island/'city.zip', True)
    print(island, 'PLATEAU', path.stat().st_size,flush=True)


def fetch(island,layer,limit,workers):
    if layer=='city':
        city(island)
        return
    urls=index(island,layer)
    print(island,layer,'indexed',len(urls),flush=True)
    def load(sheet):
        time.sleep(.13)
        return get(urls[sheet], CACHE/island/layer/(sheet+'.zip'), True).stat().st_size
    with ThreadPoolExecutor(workers) as pool:
        jobs=sorted(urls)[:limit]
        total=0
        for n,size in enumerate(pool.map(load,jobs),1):
            total+=size
            if n%25==0 or n==len(jobs):
                print(island,layer,n,'/',len(jobs),round(total/1e6,2),'MB',flush=True)


if __name__ == '__main__':
    p=argparse.ArgumentParser()
    p.add_argument('island',choices=CITIES)
    p.add_argument('layers',choices=['grd50','grd25','ortho','lp','city'],nargs='+')
    p.add_argument('--limit',type=int,default=None,help='fetch only the first N sheets per layer. The index stays complete. No effect on city.')
    p.add_argument('--workers',type=int,default=3)
    args=p.parse_args()
    if args.limit is not None and args.limit<0:
        p.error('--limit must be non-negative')
    for layer in args.layers:
        fetch(args.island,layer,args.limit,args.workers)
