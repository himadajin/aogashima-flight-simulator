/** Verify the self-contained Pages payload, including tiles visited only
 * off the default flight path. Always run after a production build. */
import {DISTRIBUTION_BYTES} from './checks.ts'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync, lstatSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {join, posix} from 'node:path'

const root='dist'
const files=new Set()
let bytes=0
function walk(dir){
  for(const item of readdirSync(join(root,dir))){
    const name=posix.join(dir,item)
    const stat=lstatSync(join(root,name))
    assert(!item.startsWith('.')&&!stat.isSymbolicLink(),name)
    if(stat.isDirectory())walk(name)
    else{
      assert(stat.isFile()&&stat.nlink===1&&stat.size>0,name)
      assert(/\.(html|js|css|woff2|bin|json|webp|svg|txt|mp3|png|webmanifest)$/.test(name),name)
      files.add(name)
      bytes+=stat.size
    }
  }
}
walk('')
const read=name=>{
  assert(files.has(name),'Missing '+name)
  return readFileSync(join(root,name))
}
const text=name=>read(name).toString()
const manifest=JSON.parse(text('manifest.webmanifest'))
assert.equal(manifest.start_url,'./')
assert.equal(manifest.scope,'./')
for(const {src} of manifest.icons)assert(files.has(src),src)
const required=['licenses.txt','sound/turbine.mp3','sound/coast.mp3',
  'geo/waves.bin','geo/aoga-profiles.bin',
  ...['rock','rock-n','strata','turf','concrete','asphalt','asphalt-n','vegetation'].map(s=>'surface/'+s+'.webp')]
for(const id of ['aoga','hachi']){
  const prefix='geo/'+id
  for(const suffix of ['.bin','-cover.bin','-city.bin','-roofs.bin','.webp','-low.webp','-chart.svg'])
    required.push(prefix+suffix)
  const tiles='geo/detail/'+id
  const index=JSON.parse(text(tiles+'.json'))
  assert(index.length>0)
  assert.equal(new Set(index.map(pair=>pair.join('-'))).size,index.length)
  for(const [i,j] of index){
    const name=tiles+'-'+i+'-'+j
    required.push(name+'.webp')
    required.push(name+'.bin')
  }
}
for(const file of required)assert(files.has(file),'Missing '+file)
for(const file of files){
  if(file.endsWith('.bin')&&file!=='geo/waves.bin'){
    const decoded=gunzipSync(read(file))
    assert(decoded.byteLength>0,file)
    if(file.startsWith('geo/detail/'))assert.equal(decoded.byteLength,file.includes('aoga-')?1537**2:385**2,file)
  }
  if(file.endsWith('.webp')){
    const data=read(file)
    assert.equal(data.toString('ascii',8,12),'WEBP',file)
    assert.equal(data.readUInt32LE(4)+8,data.length,file)
  }
  if(!/\.(html|js|css)$/.test(file))continue
  const code=text(file)
  assert(!/(localhost|127\.0\.0\.1|\/Users\/|\.cache\/|\/src\/main\.ts)/.test(code),file)
  if(file.endsWith('.js'))continue
  const refs=file.endsWith('.html')?/\b(?:href|src)="([^"]+)"/g:/url\(["']?([^"')]+)["']?\)/g
  for(const [,value] of code.matchAll(refs)){
    if(value.startsWith('data:'))continue
    assert(!/^([a-z]+:|\/)/i.test(value),'Must be relative '+value)
    assert(files.has(posix.join(posix.dirname(file),value)),'Unresolved '+value)
  }
}
assert.match(text('index.html'),/type="module"/)
assert(bytes<=DISTRIBUTION_BYTES,'Distribution exceeds 80 MB')
console.log(files.size+' files, '+(bytes/1e6).toFixed(2)+' MB, all indexed terrain and imagery present.')
