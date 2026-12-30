import {measureCadence} from './player/budget'
import {World} from './graphics/world'
import {Terrain} from './world/terrain'
import {Game} from './player/game'
import {readOptions,save} from './player/options'
import {loading,loadingFailed,renderInterrupted} from './ui/title'
import './ui/core.css'
import './ui/title.css'
import './ui/hud.css'
import './ui/panels.css'

async function start(){
  const ui=document.querySelector<HTMLElement>('#ui')!
  const canvas=document.querySelector<HTMLCanvasElement>('#world')!
  ui.innerHTML=loading
  if(!window.WebGL2RenderingContext||!window.DecompressionStream){
    loadingFailed('WebGL 2 と圧縮データの展開に対応したブラウザで開いてください。')
    return
  }
  const cadence=measureCadence()
  const progress=ui.querySelector('progress')!
  const world=new World(canvas,await Terrain.load())
  // Count the completed base terrain alongside the world's asset requests.
  await world.load((done,total)=>{
    progress.max=1+total
    progress.value=1+done
  })
  if(world.renderer.getContext().isContextLost())throw Error('Graphics lost during loading')
  const game=new Game(world,ui,cadence())
  let notice:HTMLElement|undefined
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    if(notice)return
    game.interrupt()
    ui.inert=true
    notice=renderInterrupted(()=>{
      const options=readOptions()
      options.graphics='low'
      save(options)
      location.reload()
    })
  })
  // Three restores the context first. All flight state remains in memory.
  canvas.addEventListener('webglcontextrestored',()=>{
    if(!notice)return
    notice.remove()
    notice=undefined
    ui.inert=false
    game.restore()
  })
  if(import.meta.env.DEV)(await import('./inspect')).inspection(game)
  game.run()
}
start().catch(error=>{
  console.error(error)
  loadingFailed('接続とブラウザの3D描画設定を確認してください。')
})
