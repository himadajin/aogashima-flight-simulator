"""Generate the north-up relief insets used in the route selector from the playable DEM."""
import numpy as np
from rasterio.features import shapes
from shapely.geometry import shape
from bake import OUT, REPORT

for island,step in (('aoga',80),('hachi',160)):
    field=np.load(REPORT/(island+'-height.npy'))
    height,width=field.shape
    paths=[]
    for elevation in range(0,int(field.max()),step):
        lines=[]
        for geo,value in shapes((field[::3,::3]>elevation).astype('uint8')):
            if value!=1:continue
            polygon=shape(geo).simplify(2.2)
            if polygon.area<40:continue
            lines.append('M'+' '.join(f'{round(x*3000/width)},{round(y*3000/width)}' for x,y in polygon.exterior.coords)+'Z')
        paths.append(f'<path opacity="{.19 if elevation==0 else .083}" d="{"".join(lines)}"/>')
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 {round(height/width*1000)}">'
    svg+='<g fill="#bce5e5" stroke="#b8f4ff" stroke-width="4" stroke-linejoin="round">'+''.join(paths)+'</g>'
    svg+='</svg>'
    (OUT/(island+'-chart.svg')).write_text(svg+'\n')
