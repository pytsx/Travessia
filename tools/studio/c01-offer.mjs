// Isolated runtime contrast after the UI-only authorship run. Vary the
// actor's mana at the same interactable, as in paid-effect-checkpoint.
import {bindAdventure} from '../adventure-node.mjs'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
const [file,project,destination]=process.argv.slice(2)
const d=bindAdventure(file)
assert.deepEqual(d,JSON.parse(readFileSync(project,'utf8')))
const {Game}=await import('../../games/divina-comedia/src/jogo.js')
const {fresh}=await import('../../games/divina-comedia/src/memoria.js')
const observations=[]
for(const mana of [24,25]){
 const g=new Game(fresh('Dante'))
 try{
   g.mode='play'
   const o=g.trial.point
   Object.assign(g.p,{x:o.x+.7,z:o.z,y:0,mana})
   const prompt=g.trial.prompt
   g.action('use')
   const rule=d.regions[0].requirements[0]
   const accepted=g.level.taken.includes(0)
   observations.push({mana,rule,prompt,accepted,after:g.p.mana,seed:g.seed})
   assert.equal(accepted,rule.kind==='use'||mana>=rule.cost)
 }finally{g.disposeMotion();g.disposeForestVisit()}
}
writeFileSync(destination,JSON.stringify(observations,null,2))
