import * as T from 'three'

/** Reversed depth needs an extension. Ask before creating the real context,
 * because its antialiasing is fixed at creation and differs without it. */
export function supportsReversedDepth(){
  // This browser discarded multisampled colour that an earlier version of the
  // wet glass drew over. The current version has not been tried there.
  if(/OculusBrowser/.test(navigator.userAgent))return false
  const gl=document.createElement('canvas').getContext('webgl2')
  const supported=!!gl?.getExtension('EXT_clip_control')
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return supported
}

/** The image with a floating-point depth buffer, which a canvas cannot have.
 * Reversed depth keeps its precision from the cockpit to the horizon without
 * writing depth in the shaders, so the GPU can skip pixels hidden by others. */
export class Frame {
  readonly target=new T.WebGLRenderTarget(1,1,{
    samples:4,resolveDepthBuffer:false,generateMipmaps:false,
    // The shaders write display colours. Store them unchanged, as a canvas does.
    colorSpace:T.SRGBColorSpace,internalFormat:'RGBA8',
    depthTexture:new T.DepthTexture(1,1,T.FloatType),
  })
  private readonly size=new T.Vector2()
  private readonly camera=new T.OrthographicCamera()
  private readonly copy:T.Mesh
  /** Glass to record in the alpha of the image, where nothing hides it. Drawn
   * after everything else, so that drops can be added without the depth. */
  readonly glass=new T.Group()
  /** Drawn last in the main scene. Discard the depth before Three.js resolves
   * the samples. On tiled GPUs, writing it out would cost more than the copy. */
  readonly finish=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({transparent:true}))
  constructor(){
    this.glass.visible=false
    // Three.js otherwise asks its own materials for linear output.
    Object.assign(this.target,{isXRRenderTarget:true})
    this.copy=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{uFrame:{value:this.target.texture}},
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`uniform sampler2D uFrame;
        void main(){gl_FragColor=vec4(texelFetch(uFrame,ivec2(gl_FragCoord.xy),0).rgb,1.);}`,
      depthTest:false,depthWrite:false
    }))
    this.copy.frustumCulled=false
    this.finish.geometry.setAttribute('position',new T.Float32BufferAttribute(9,3))
    this.finish.geometry.setDrawRange(0,0)
    this.finish.frustumCulled=false
    this.finish.renderOrder=Infinity
    this.finish.onAfterRender=r=>{
      if(r.getRenderTarget()!==this.target)return
      const gl=r.getContext() as WebGL2RenderingContext
      gl.invalidateFramebuffer(gl.FRAMEBUFFER,[gl.DEPTH_ATTACHMENT])
    }
  }
  begin(r:T.WebGLRenderer){
    const {x,y}=r.getDrawingBufferSize(this.size)
    this.target.setSize(x,y)
    r.setRenderTarget(this.target)
  }
  /** Copy the finished image to the canvas. */
  present(r:T.WebGLRenderer){
    r.setRenderTarget(null)
    r.render(this.copy,this.camera)
  }
}
