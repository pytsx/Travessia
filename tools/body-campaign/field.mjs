// Same chapter, Cast, gait, roster, input and Rapier as the direct visits.
// No renderer or audio here. The browser suite checks the final presentation.
import {Game} from '../../games/divina-comedia/src/jogo.js'
import {fresh,save,key,remember} from '../../games/divina-comedia/src/memoria.js'
import {Cast} from '../../games/divina-comedia/src/elenco.js'
import {Art} from '../../games/divina-comedia/src/arte.js'
import {campaignPatrolState} from '../../games/divina-comedia/src/campaign-patrol.js'
import {actors} from '@travessia/engine/humans'
import {Scene,Texture} from '@travessia/engine/three'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
const library=await actors()
const motorPolicy=process.env.MOTOR?JSON.parse(readFileSync(process.env.MOTOR)):undefined
// Use the game's real checkpoint codec in isolated, ephemeral storage.
const items=new Map()
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,String(v)),removeItem:k=>items.delete(k),
  get length(){return items.size},key:i=>Array.from(items.keys())[i]??null
}})
async function visit(data){
 const g=new Game(data,(event,value)=>{if(event==='save')assert.equal(save(value),true)},{guardProtection:true,motorPolicy})
 await g.prepareMotion()
 const texture=new Texture()
 const cast=new Cast(new Scene(),new Art({actors:library,armor:Array(4).fill(texture),tiles:Array(7).fill(texture),light:texture}),g)
 for(const job of cast.preparation())job()
 g.mode='play'
 return {g,cast}
}
// Frozen after training. Never use these visits for optimizer input.
const visits=process.env.TRANSFER_VISITS==='1'?[
  ['diagonal',234891,2.15,3.6,13],['margem',237802,-2.15,3.45,5],
  ['outra-rota',234898,4.9,.6,12]
]:[
  ['frente',234891,5.65,0,20],['lateral',234891,0,3.2,1],
  ['degrau',237802,-1.95,3.65,7],['segundo',234891,5.65,0,20,true],
  ['duplo-lateral',234891,0,3.2,1,true],['borda',237802,-2.5,3.05,7]
]
const failed=[]
const root=process.env.OUT??'dist/field'
mkdirSync(root,{recursive:true})
for(const [name,seed,x,z,prep,again] of visits){
 if(process.argv.length>2&&!process.argv.slice(2).includes(name))continue
 const {g,cast}=await visit({...fresh('Dízimo · corpo',false),chapter:1,seeds:{1:seed}})
 let saved
 try{
  const p=g.p,dt=1/60
  let a
  for(let j=0;j<600&&!a;j++){g.tick(dt,{});a=g.mobs.find(m=>m.kind==='guarda'&&!m.boss)}
  assert.ok(a)
  Object.assign(p,{x:a.x+x,z:a.z+z,y:0,support:0,vx:0,vz:0,vy:0,grounded:true})
  function aim(){
    p.yaw=Math.atan2(a.x-p.x,p.z-a.z)
    p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))
  }
  aim();g.equip('fire')
  for(let j=0;j<prep;j++)g.tick(dt,{})
  aim()
  let kcc=0
  const step=g.character.step.bind(g.character)
  g.character.step=(b,...args)=>{if(b.kind===a.kind&&b.id===a.id)kcc++;return step(b,...args)}
  const shots=[],rows=[],damage=[],deal=g.damage.bind(g)
  g.damage=(victim,amount,kind,...rest)=>{
   const before=victim.hp
   const result=deal(victim,amount,kind,...rest)
   if(victim===a&&victim.hp!==before)damage.push({j:rows.length,kind,amount,before,after:victim.hp})
   return result
  }
  for(let j=0;j<1020;j++){
   if(!j||again&&j===36){
    const mana=p.mana
    g.action('primary')
    shots.push(mana-p.mana)
   }
   kcc=0
   const movement=process.env.RETREAT==='side'?{x:1,run:true}:{z:-1,run:true}
   g.tick(dt,j>=(again?66:30)&&j<240?movement:{})
   const r=g.dizimoPilot.receipts.find(r=>r.id===a.id)
   if(!saved&&r?.phase==='rising'){
    g.save()
    saved=remember(key(g.data.name,g.data.free))
    assert.equal(saved?.chapter,1)
    assert.equal(saved.seeds[1],seed)
   }
   rows.push({j,kcc,hp:a.hp,patrol:campaignPatrolState(a)?.intent?.kind,moving:a.moving,position:[a.x,a.z],...r})
  }
  const up=rows.filter(r=>r.phase==='rising'),peak=up.slice().sort((a,b)=>b.penetration-a.penetration)[0]
  const back=rows.find(r=>r.returns===1)
  const summary={name,shots,damage,hit:rows.find(r=>r.joints)?.j,rise:up[0]?.j,peak:peak?.j,mm:peak?.penetration*1000,pair:peak?.deepest,
    last:up.at(-1)?.control.stage,back:back?.j,death:rows.find(r=>r.hp<=0)?.j,patrol:rows.filter(r=>r.j>back?.j&&r.patrol==='patrol'&&r.moving>.1&&r.kcc===1).length}
  if(motorPolicy){
    summary.motorTicks=rows.filter(r=>r.motor?.active).length
    summary.maxDelta=Math.max(...rows.map(r=>r.motor?.maxDelta??0))
    assert.ok(rows.some(r=>r.motor?.generation===motorPolicy.generation)&&!rows.some(r=>r.motor?.fallback))
  }
  summary.accepted=!!back&&summary.mm<=4&&summary.patrol>=120
  summary.fullMm=1000*Math.max(...rows.map(r=>r.penetration??0))
  summary.strict=summary.accepted&&summary.fullMm<=4
  summary.strides=rows.filter(r=>r.strideScale!=null&&r.strideScale!==1).length
  summary.maxUnilateral=Math.max(...rows.map(r=>r.control?.unsupported??0))
  console.log(JSON.stringify(summary))
  writeFileSync(root+'/'+name+'.json.gz',gzipSync(JSON.stringify({summary,rows})))
  assert.equal(damage.filter(r=>r.kind!=='guia').length,shots.length)
  assert.deepEqual(shots,again?[12,12]:[12])
  assert.ok(rows.every(r=>r.kcc<=1&&(!r.joints||!r.kcc&&r.owner==='rapier')))
  assert.equal(Math.max(...rows.map(r=>r.impacts??0)),shots.length)
  assert.ok(rows.every((r,i)=>!r.returns||rows[i-1]?.returns||r.hp>0&&r.owner==='kcc'&&!r.joints&&!r.kcc))
  assert.ok(rows.every((r,i)=>i===0||rows[i-1].hp>0||!r.kcc&&!r.returns))
  if(process.env.VERIFY==='1'){
   assert.ok(saved)
   if(!summary.accepted)failed.push(name)
   if(name==='degrau'||name==='lateral')assert.ok(summary.maxUnilateral>=.28)
  }
 }finally{cast.restore();g.disposeMotion()}
 // The public save contract reopens a chapter. It does not serialize a
 // Rapier world. No native handle, pending hit or return can be inherited.
 if(saved){
  const next=await visit(saved)
  try{
   for(let j=0;j<600&&!next.g.dizimoPilot.receipts.length;j++)next.g.tick(1/60,{})
   const actors=next.g.dizimoPilot.receipts
   assert.ok(actors.length&&actors.every(r=>!r.impacts&&!r.returns&&!r.joints&&r.owner==='kcc'))
   writeFileSync(root+'/'+name+'-reopened.json',JSON.stringify({chapter:saved.chapter,seed,actors}))
  }finally{next.cast.restore();next.g.disposeMotion()}
 }
}
assert.deepEqual(failed,[],'campaign needs a live handoff, at most 4 mm and 120 patrol ticks per visit: '+failed.join(', '))
