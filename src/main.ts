import {measureCadence} from './player/budget'
import {World} from './graphics/world'
import {Terrain} from './world/terrain'
import {Game} from './player/game'
import {loading,loadingFailed} from './ui/title'
import './ui/core.css'
import './ui/title.css'
import './ui/hud.css'
import './ui/panels.css'

async function start(){
  const ui=document.querySelector<HTMLElement>('#ui')!
  const canvas=document.querySelector<HTMLCanvasElement>('#world')!
  ui.innerHTML=loading
  if(!window.WebGL2RenderingContext)throw Error('WebGL 2 に対応したブラウザで開いてください。')
  const cadence=measureCadence()
  const world=new World(canvas,await Terrain.load())
  await world.load()
  const game=new Game(world,ui,cadence())
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    game.stop()
    loadingFailed('3D描画が中断されました。画質を下げて再試行してください。')
  })
  if(import.meta.env.DEV)(await import('./inspect')).inspection(game)
  game.run()
}
start().catch(error=>{
  console.error(error)
  loadingFailed('接続とブラウザの3D描画設定を確認してください。')
})
