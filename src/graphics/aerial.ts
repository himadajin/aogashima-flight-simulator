import {ImageLoader,Texture} from 'three'

type Aerial=ImageBitmap|HTMLImageElement|HTMLCanvasElement

async function decode(data:Blob,width?:number):Promise<Aerial>{
  if(typeof createImageBitmap==='function'){
    try{
      // Supply the encoded file directly. Decoding an <img> in the render
      // callback can stall the first frames at an airport by several refreshes.
      const options:ImageBitmapOptions={colorSpaceConversion:'none',premultiplyAlpha:'none',imageOrientation:'none'}
      if(width)options.resizeWidth=width
      const bitmap=await createImageBitmap(data,options)
      if(!width||bitmap.width===width)return bitmap
      // Some older versions accept the options but ignore resizing.
      bitmap.close()
    }catch{/* Decode the same response through the browser's image element. */}
  }
  const url=URL.createObjectURL(data)
  try{
    const image=await new ImageLoader().loadAsync(url)
    if(!width||image.width===width)return image
    const canvas=document.createElement('canvas')
    canvas.width=width
    canvas.height=Math.round(width*image.height/image.width)
    canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height)
    return canvas
  }finally{URL.revokeObjectURL(url)}
}

/** Keep CPU-side imagery for WebGL context restoration until the tile leaves
 * the resident set. The texture owns its bitmap and frees it on eviction. */
export async function aerialTexture(url:URL|string,width?:number){
  const response=await fetch(url)
  if(!response.ok)throw Error('空中写真の読み込みに失敗しました')
  const image=await decode(await response.blob(),width)
  const texture=new Texture(image)
  if('close' in image)texture.addEventListener('dispose',()=>image.close())
  texture.flipY=false
  texture.anisotropy=4
  texture.needsUpdate=true
  return texture
}
