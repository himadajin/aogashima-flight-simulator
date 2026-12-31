import {crc32,deflateSync} from 'node:zlib'

/** Tightly packed 8-bit RGB, top row first. */
export interface Picture{width:number;height:number;data:Uint8Array}

/** Provisional allowance above the spread between two captures of the same
 * code, in 8-bit steps per channel. Measured only with a software renderer. */
export const TOLERANCE=2

/** WebGL returns RGBA rows from bottom to top. */
export function fromWebGL(rgba:Uint8Array,width:number,height:number):Picture{
  if(rgba.length!==width*height*4)throw Error('Unexpected pixel buffer size')
  const data=new Uint8Array(width*height*3)
  for(let y=0,to=0;y<height;y++){
    let from=(height-1-y)*width*4
    for(let x=0;x<width;x++,from+=4){
      data[to++]=rgba[from];data[to++]=rgba[from+1];data[to++]=rgba[from+2]
    }
  }
  return {width,height,data}
}

/** Largest channel difference and the share of pixels that differ at all. */
export function difference(a:Picture,b:Picture){
  if(a.width!==b.width||a.height!==b.height){
    throw Error(`Image sizes differ: ${a.width}x${a.height} and ${b.width}x${b.height}`)
  }
  let max=0,changed=0
  for(let i=0;i<a.data.length;i+=3){
    const d=Math.max(Math.abs(a.data[i]-b.data[i]),Math.abs(a.data[i+1]-b.data[i+1]),Math.abs(a.data[i+2]-b.data[i+2]))
    if(d)changed++
    if(d>max)max=d
  }
  return {max,changed:changed/(a.width*a.height)}
}

/** The first capture is the reference for both the baseline and the change. */
export function judge(before:Picture,repeat:Picture,after:Picture){
  const baseline=difference(before,repeat).max
  const {max,changed}=difference(before,after)
  const limit=baseline+TOLERANCE
  return {baseline,limit,max,changed,pass:max<=limit}
}

/** Amplify differences so that a few 8-bit steps are visible on black. */
export function highlight(a:Picture,b:Picture,gain=32):Picture{
  difference(a,b)
  return {...a,data:a.data.map((v,i)=>Math.min(255,Math.abs(v-b.data[i])*gain))}
}

export function png({width,height,data}:Picture){
  const chunk=(type:string,body:Uint8Array)=>{
    const out=Buffer.alloc(body.length+12)
    out.writeUInt32BE(body.length)
    out.write(type,4,'latin1')
    out.set(body,8)
    out.writeUInt32BE(crc32(out.subarray(4,-4)),body.length+8)
    return out
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height,4)
  header.set([8,2],8)
  const stride=width*3
  const rows=Buffer.alloc((stride+1)*height)
  for(let y=0;y<height;y++)rows.set(data.subarray(y*stride,(y+1)*stride),y*(stride+1)+1)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n','latin1'),
    chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',new Uint8Array())])
}
