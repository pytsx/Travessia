import {bindAdventure} from './adventure-node.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const source=process.argv[2],out=process.argv[3],regions=[]
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
if(source!=='reference')bindAdventure(source)
const {travel}=await import('../games/divina-comedia/tests/traveller.mjs')
const {CAMPAIGN_LINKS}=await import('../games/divina-comedia/src/campaign-bridge-layout.js')
const complete=travel(process.argv[4]??'fire',(g,frame)=>{
 const {x,z,hp,mana,energy}=g.p
 const f=g.field
 const result={name:g.region.name,seed:g.seed,frame,x,z,hp,mana,energy,goal:g.goal,items:g.level.taken,dead:g.level.dead,heard:g.level.heard,
 cues:g.level.cues??[],paid:g.book.profile.rewards,points:g.book.profile.points,skills:Object.fromEntries(g.order.map(n=>[n,g.book.progress(n)])),kills:g.data.kills,assists:g.data.assists,
 weather:[g.climate.state.hour,g.climate.state.rain],scenery:digest(g.scenery.map(({x,y,z,kind,r,h})=>[x,y,z,kind,r,h])),
 terrain:digest(Array.from({length:129},(_,i)=>Array.from({length:129},(_,j)=>f.height((i-64)*.8,(j-64)*.8)))),
 link:CAMPAIGN_LINKS[g.i]?.id}
 console.log(g.i+1,result.name,frame,hp);regions.push(structuredClone(result))
},false)
writeFileSync(out,JSON.stringify({regions,complete},null,2))
if(process.argv[5])assert.deepEqual(JSON.parse(readFileSync(out)),JSON.parse(readFileSync(process.argv[5])))
