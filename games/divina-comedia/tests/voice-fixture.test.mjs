import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const source=readFileSync(new URL('./voice-fixture.worker.js',import.meta.url),'utf8')
function fixture(){
 const messages=[],self={postMessage:(message,transfer)=>messages.push({message,transfer})}
 vm.runInNewContext(source,{self,Float32Array})
 return {messages,send:data=>self.onmessage({data})}
}
test('test voice worker protocol is bounded, marked and preserves exact request identity',()=>{
 const f=fixture()
 f.send({id:1,text:'not initialized',speaker:0});assert.match(f.messages.at(-1).message.error,/Invalid/)
 f.send({init:'{}'});assert.equal(f.messages.at(-1).message.type,'init-error')
 f.send({init:JSON.stringify({fixture:'deterministic-voice-v1'})});assert.equal(f.messages.at(-1).message.type,'ready')
 const text='Nenhuma sombra foi vencida.'
 f.send({id:2,text,speaker:0});const {message:m,transfer}=f.messages.at(-1)
 assert.equal(m.id,2);assert.equal(m.text,text);assert.equal(m.speaker,0);assert.equal(m.fixture,'deterministic-voice-v1')
 assert.equal(m.pcm.length,27563);assert.ok(m.pcm.every(v=>v===0));assert.equal(transfer[0],m.pcm.buffer)
 f.send({id:3,text,speaker:1});assert.equal(f.messages.at(-1).message.id,3)
})

test('fixture build requires explicit --test and does not load actual model/worker bundle',async()=>{
 const {configure}=await import('../build.mjs')
 const old=process.argv
 const never=()=>{throw Error('fixture must not bundle real inference')}
 try{
  process.argv=[...old,'--voice-fixture']
  await assert.rejects(configure({bundle:never,root:'games/divina-comedia'}),/requires --test/)
  process.argv=[...old,'--test','--voice-fixture']
  // Ordinary Divina embeds independent PBR and far-terrain workers. Allow
  // only those exact entries/options; neural inference is still forbidden.
  const calls=[],farSource='self.onmessage=()=>{}',pbrSource='self.onmessage=()=>1'
  const onlyOffline=(entry,options)=>{
   if(!['engine/src/voxel-far.worker.js','engine/src/pbr.worker.js'].includes(entry))return never()
   assert.deepEqual(options,{format:'iife',platform:'browser'});calls.push(entry);return entry==='engine/src/pbr.worker.js'?pbrSource:farSource
  }
  const config=await configure({bundle:onlyOffline,root:'games/divina-comedia'})
  assert.deepEqual(calls,['engine/src/pbr.worker.js','engine/src/voxel-far.worker.js'])
  assert.equal(config.head,'<script id="neural" type="application/json">{"fixture":"deterministic-voice-v1"}</script>')
  const loaded=new Map()
  for(const plugin of config.plugins)plugin.setup({onResolve(){},onLoad(filter,load){loaded.set(plugin.name,load({path:'worker'}))}})
  assert.deepEqual(loaded.get('voice'),{contents:source,loader:'text'})
  assert.deepEqual(loaded.get('voxel-far-worker'),{contents:farSource,loader:'text'})
  assert.deepEqual(loaded.get('pbr-worker'),{contents:pbrSource,loader:'text'})
  process.argv=[...old,'--test','--voice-fixture','--voxel-preview']
  const dedicated=await configure({bundle:never,root:'games/divina-comedia'})
  assert.equal(dedicated.head,config.head)
 }finally{process.argv=old}
})
