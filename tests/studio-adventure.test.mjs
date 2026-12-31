import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {adventureCodec,assemble} from '../studio/workspace/adventure-document.js'
import {importScore} from '../tools/adventure-profile.mjs'
import {history} from '../studio/history.js'
import {cues} from '../studio/workspace/adventure-cues.js'
const score=importScore(),codec=adventureCodec(score)
test('documento versionado reproduz o catálogo, as cenas, os sete vínculos e as mídias do adaptador',()=>{
 const saved=codec.load(readFileSync('games/divina-comedia/projects/Divina-Comedia.json','utf8'))
 assert.deepEqual(saved,JSON.parse(JSON.stringify(score)))
 assert.equal(saved.regions.length,8)
 assert.equal(saved.connectionSpecs.length,7)
 for(const [i,c] of saved.regions.entries()){
   for(const t of ['ground','climate','paint','story','talk','movie','player','menu','gifts'])
     assert.ok(cues(saved,i,t,'guide',0)[1].length)
   for(const key of ['guide','star','item:0',...c.spawns.map((_,j)=>'mob:'+j),...(c.stranger?['friend']:[])])
     assert.ok(cues(saved,i,'actor',key,0)[1].length)
   for(const j of [0,1,2])assert.ok(cues(saved,i,'gift',String(i),j)[1].length)
 }
})
test('ações, mentor, acontecimento e paleta usam a mesma transação e sobrevivem ao round-trip',()=>{
 const h=history(score,codec)
 h.edit(d=>{
    d.regions[0].cues.push({when:'item:0',after:'',reward:2,line:'Há luz.'})
    d.spec.abilities.fire.ranks[0].cost=15
    d.names[0]='Nara';d.colors[0][0]=0x3a455c
 })
 const text=JSON.stringify(h.document)
 assert.deepEqual(codec.load(text),h.document)
 h.undo();assert.deepEqual(h.document,score)
 h.redo();assert.equal(JSON.stringify(h.document),text)
 const release=assemble(h.document,'var Adventure={play(){}}',{css:'',markup:'<h1></h1>',head:'',notes:''})
 assert.ok(release.includes('Há luz.'));assert.doesNotMatch(release,/studio-runtime|travessia-studio-start|iframe|adv-code/)
})
test('rejeita projeto hostil, referências quebradas e parâmetros estruturais fora do contrato antes de trocar o documento',()=>{
 const h=history(score,codec)
 for(const mutate of [d=>d.title='</script>',d=>d.hud.life='url(x)',d=>d.regions[0].scene[0]='inexistente',
   d=>d.regions[1].spawns.length=0,d=>d.regions[1].perception.guarda.memory=-1,d=>d.connectionSpecs[2][2]='void',
   d=>d.regions[0].cues=[{when:'victory',after:'7:1',reward:2,line:'a'}],d=>d.regions[0].props.push({kind:'rock',size:1,x:0,z:43}),
   d=>d.assets[0].file='https://example.org',d=>d.spec.world.resolution=1e9,d=>d.spec.rules.collisionResolution=0,
   d=>d.spec.abilities.fire.mastery.thresholds[0]=-3,d=>d.spec.abilities.fire.ranks[0].cost=-2]){
   assert.throws(()=>h.edit(mutate));assert.deepEqual(h.document,score)
 }
})
