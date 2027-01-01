// Offline review of sampled skinning palettes, with no positional tween,
// reconstructed contacts or correction to the physics being reviewed.
import {episode} from './episode.mjs'
import {data} from '../../tests/body-rig.mjs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {readFileSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
import {Vector3} from 'three'
import assert from 'node:assert/strict'
const base=process.env.OUT??'dist/physical'
const {points,normals,indices,joints,weights}=data.man
const actor={points,normals,indices,joints,weights,count:data.man.rig.length}
const items=[]
for(const [name,title,last] of [['ankle','Parado · 24 N·s',482],['keep-walk','Marcha · 110,56 N·s',616],
  ['stride-slope-180','Rampa · 19,62°',650],['hands','Costas · 100 N·s',780],['stride-flat-150','Oblíquo · 150°',780]]){
  const item={title,name,last}
  for(const key of ['A','B']){
    const {take,rows,m}=JSON.parse(gunzipSync(readFileSync(base+'/panel/'+key+'/'+name+'.json.gz')))
    const e=episode(take,key==='B')
    const palettes=new Float32Array((last+1)*actor.count*16),measures=[]
    try{
      for(let i=0;i<=last;i++){
        e.sim.advance(1/60,e.apply)
        e.parent.updateMatrixWorld(true)
        e.rig.skeleton.update()
        const r=rows[i],root=e.rig.bones.pelvis.getWorldPosition(new Vector3())
        assert.ok(root.distanceTo(new Vector3().fromArray(r.root))<1e-6)
        assert.equal(e.model.state.owner,r.owner)
        palettes.set(e.rig.skeleton.boneMatrices,i*actor.count*16)
        measures.push([r.phase,r.owner,r.mm??null,r.stage,[...new Set((r.loads??[]).map(p=>p[0]))],r.root,r.margin])
      }
    }finally{e.dispose()}
    item[key]={m,measures,bones:gzipSync(Buffer.from(palettes.buffer)).toString('base64')}
    item.grade=take.terrain==='slope'?take.slopeDegrees:0
  }
  items.push(item)
}
const template=readFileSync('tools/physical/review.html','utf8')
const js=await build({entryPoints:['tools/physical/view.mjs'],bundle:true,write:false,format:'iife',minify:true,legalComments:'inline'})
const result=template.replace('<!--captures-->',()=>'<script type="application/json" id="captures">'+JSON.stringify({actor,items})+'</script>')
  .replace('<!--viewer-->',()=>'<script>'+js.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>')
writeFileSync(process.argv[2]??base+'/Travessia-Corpo-AB.html',result)
