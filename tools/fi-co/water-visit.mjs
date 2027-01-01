import {createDizimoPilot} from '../../games/divina-comedia/src/dizimo-pilot.js'
import {current} from '../../games/divina-comedia/src/paisagem.js'
import {Game} from '../../games/divina-comedia/src/jogo.js'
import {fresh} from '../../games/divina-comedia/src/memoria.js'
import {Cast} from '../../games/divina-comedia/src/elenco.js'
import {Art} from '../../games/divina-comedia/src/arte.js'
import {actors} from '@travessia/engine/humans'
import {atmosphereDome} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import {calibrateFluidMesh} from '../../tests/calibrate-fluid-mesh.mjs'
import {writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const library=await actors(),calibrated=new WeakMap(),dt=1/60
function profileFor({source,rig,recipe}){
  if(!calibrated.has(source)){
    const cal=calibrateFluidMesh({source,rig,recipe,cell:.0025})
    calibrated.set(source,{version:1,scale:1,segments:Object.fromEntries(recipe.segments
      .map(s=>[s.id,{displacedVolume:cal.volume[s.id],dragCoefficient:.8}]))})
  }
  return calibrated.get(source)
}
function renderer(g,actor,physical){
  const view=Object.create(g)
  // Isolate the guard's pulses from the player's on both surfaces.
  Object.assign(view,{mobs:[actor],p:{hp:0},friends:[],dizimoPilot:physical?g.dizimoPilot:null})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const clouds=new T.Data3DTexture(),sky=atmosphereDome(scene,{clouds,starDir:[0,1,0]}),water=new T.Texture()
  const update=current(scene,{tex:{water}},view,sky.uniforms)
  let u
  scene.traverse(o=>{if(o.material?.uniforms?.impulses)u=o.material.uniforms})
  assert.ok(u)
  return {sample(t){
    update(t,camera)
    return u.impulses.value.slice(0,u.count.value).filter(v=>v.z===0).map(v=>v.toArray())
  },dispose(){sky.dispose();water.dispose();clouds.dispose();scene.clear()}}
}
async function visit(enabled,wet){
  const g=new Game({...fresh('Sonda',true),chapter:1,seeds:{1:234891}},()=>{},{dizimoBodyEnabled:true})
  g.researchRuntime={createDizimoPilot:cast=>createDizimoPilot(cast,enabled?{profileFor}:{})}
  await g.prepareMotion()
  const texture=new T.Texture()
  const cast=new Cast(new T.Scene(),new Art({actors:library,armor:Array(4).fill(texture),tiles:Array(7).fill(texture),light:texture}),g)
  let legacy,native
  try{
    for(const job of cast.preparation())job()
    g.mode='play'
    const a=g.mobs.find(m=>m.kind==='guarda'&&m.id===0),p=g.p
    Object.assign(p,{x:a.x+3.5,z:a.z+(wet?4:-4),y:0,support:0,vx:0,vz:0,vy:0,grounded:true})
    const aim=()=>{p.yaw=Math.atan2(a.x-p.x,p.z-a.z);p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))}
    aim();g.equip('fire')
    for(let j=0;j<16;j++)g.tick(dt,{})
    g.mobs=[a];g.friends=[];g.shots=[];g.warnings=[]
    for(let j=0;j<4;j++)g.tick(dt,{})
    aim()
    const mana=p.mana
    g.action('primary')
    assert.equal(mana-p.mana,12)
    assert.equal(g.shots.length,1)
    legacy=renderer(g,a,false);native=renderer(g,a,true)
    let moves=0,probes=0
    for(const key of ['step','probeAdoption']){
      const fn=g.character[key].bind(g.character)
      g.character[key]=(b,...args)=>{
        if(b.kind===a.kind&&b.id===a.id){if(key==='step')moves++;else probes++}
        return fn(b,...args)
      }
    }
    const rows=[]
    for(let j=0;j<1000;j++){
      moves=probes=0
      const start=performance.now()
      g.tick(dt,{})
      const ms=performance.now()-start
      const r=g.dizimoPilot.receipt
      assert.ok(!r?.joints||!moves&&r.owner==='rapier')
      const wake=g.dizimoPilot.waterContact(a,g.field)
      const A=legacy.sample(g.time),B=native.sample(g.time)
      assert.ok(B.length<=1)
      if(wake!==undefined){
        assert.ok(r.aquatic)
        assert.equal(r.joints,14)
        if(wake===null)assert.deepEqual(B,[])
        if(B.length)assert.deepEqual(B,[[wake.x,wake.z,0,wake.strength]])
      }else assert.deepEqual(A,B)
      rows.push({j,hp:a.hp,moves,probes,phase:r?.phase,center:r?.center,joints:r?.joints,
        mode:r?.aquatic?.mode,wet:r?.aquatic?.wetVolume,depth:g.field.depth(a.x,a.z),wake,A,B,ms,returns:r?.returns})
    }
    assert.equal(rows.find(r=>r.joints).hp,54)
    const summary={enabled,wet,active:rows.filter(r=>r.joints).length,peakDepth:Math.max(...rows.map(r=>r.depth)),
      firstWet:rows.find(r=>r.wet>0)?.j,firstWake:rows.find(r=>r.wake)?.j,peakVolume:Math.max(...rows.map(r=>r.wet??0)),
      A:rows.filter(r=>r.A.length).length,B:rows.filter(r=>r.B.length).length,changed:rows.filter(r=>JSON.stringify(r.A)!==JSON.stringify(r.B)).length,
      modes:[...new Set(rows.map(r=>r.mode))],probes:rows.reduce((s,r)=>s+r.probes,0),returns:rows.at(-1).returns,
      p95:rows.map(r=>r.ms).sort((a,b)=>a-b)[950]}
    console.log(JSON.stringify(summary))
    writeFileSync((process.env.OUT??'dist/fi-co/water')+'/'+(wet?'wet':'dry')+(enabled?'B':'A')+'.json.gz',gzipSync(JSON.stringify({summary,rows})))
    return rows
  }finally{legacy?.dispose();native?.dispose();cast.restore();texture.dispose();g.disposeMotion()}
}
for(const wet of [true,false]){
  const a=await visit(false,wet),b=await visit(true,wet)
  const state=r=>[r.hp,r.moves,r.probes,r.phase,r.center,r.joints,r.returns]
  if(wet){
    const first=b.findIndex(r=>r.wet>0)
    assert.ok(first>0&&b.some(r=>r.wake&&r.B.length))
    assert.deepEqual(a.slice(0,first).map(state),b.slice(0,first).map(state))
    assert.ok(b.every(r=>r.mode!=='floating'||!r.moves&&!r.probes))
  }else{
    assert.deepEqual(a.map(state),b.map(state))
    assert.ok(!b.some(r=>r.wet>0||r.wake))
  }
}
