"""Bake two periodic, directional ocean spectra as slopes for the moving water shader."""
from pathlib import Path
import numpy as np

def spectrum(seed,spread,peak):
    n=512
    rng=np.random.default_rng(seed)
    k=np.fft.fftfreq(n,d=1/n)
    kx,ky=np.meshgrid(k,k)
    k2=kx*kx+ky*ky
    k2[0,0]=1
    power=np.exp(-(peak**2)/k2-1.8*k2/(n*.43)**2)*(spread+kx**2/k2)**2/k2**2
    power[0,0]=0.
    h=np.fft.fft2(rng.standard_normal((n,n)))*np.sqrt(power)
    sx=np.fft.ifft2(1j*kx*h).real
    sy=np.fft.ifft2(1j*ky*h).real
    return [x/sx.std() for x in (sx,sy)]

if __name__=='__main__':
    data=np.stack(spectrum(5893,.44,8.3)+spectrum(3211,.68,22.1),axis=-1)
    pixels=np.clip(data*36+127.5,0,255).astype('uint8')
    # raw channels, avoid premultiplied alpha or a colour-space transform
    (Path(__file__).resolve().parents[2]/'public/geo/waves.bin').write_bytes(pixels.tobytes())
