// Cross-check the artifacts from the browser, independent input replays,
// physical bridge cases and the player that resumed the final checkpoint.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const bytes=path=>readFileSync('dist/'+path)
const json=path=>JSON.parse(bytes(path+'.json'))
const score=json('proof/original'), changed=json('proof/alterado')
assert.deepEqual(json('proof/reaberto'),changed)
assert.deepEqual(JSON.parse(readFileSync('games/divina-comedia/projects/Divina-Comedia.json')),score)
for(const [name,document] of [['original',score],['alterado',changed]]){
 const html=bytes('proof/'+name+'.html').toString()
 assert.deepEqual(JSON.parse(html.match(/id="adventure-data" type="application\/json">([^<]+)/)[1]),document)
 assert.doesNotMatch(html,/id="studio-runtime"|id="adv-code"|id="travessia-studio-start"/)
}
assert.notEqual(changed.recordings.v0[3],score.recordings.v0[3])
assert.equal(changed.regions[0].cues[0].when,'item:0')
const before=json('proof/ref'),after=json('proof/studio'),edit=json('proof/edit')
assert.deepEqual(before,after)
assert.ok(after.complete.done)
assert.deepEqual(after.complete,edit.complete)
assert.equal(after.regions.length,8)
const {final,errors}=json('proof/flora')
assert.deepEqual(errors,[])
assert.equal(final.done,true)
assert.deepEqual(final.choices,after.complete.choices)
for(const [i,region] of after.regions.entries()){
 const modified=edit.regions[i]
 assert.equal(modified.points,region.points+1)
 assert.deepEqual(modified.paid.filter(k=>k==='cue-0-0'),['cue-0-0'])
 assert.deepEqual(modified.cues,i===0?[0]:[])
 assert.deepEqual({...modified,cues:region.cues,paid:region.paid,points:region.points},region)
 if(i===7)continue
 const link=json('bridges/'+region.link)
 assert.equal(link.from,i)
 assert.equal(link.to,i+1)
 assert.equal(link.seed,region.seed)
 assert.equal(link.destinationSeed,after.regions[i+1].seed)
 assert.equal(link.arrivals,1)
 assert.equal(link.loading,false)
 assert.ok(link.ranksPreserved)
 assert.equal(link.terrain.glError,0)
 assert.ok(link.terrain.sourceDisposed.length&&link.terrain.sourceDisposed.every(n=>n===1))
}
for(const i of [0,1,7]){
 const key='visual/'+i+'-'
 assert.deepEqual(json(key+'reference'),json(key+'document'))
 assert.ok(bytes(key+'reference.png').equals(bytes(key+'document.png')),'Imagem divergente no quadro '+i)
}
const {traces}=json('proof/action')
assert.equal(traces.length,16)
assert.equal(new Set(traces.map(q=>q.id+':'+q.heavy)).size,16)
console.log('Autoria e publicação, 8 regiões, 7 pontes, 3 quadros A/B, 16 usos dos dons e epílogo verificados.')
