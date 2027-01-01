import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {chart} from '../src/carta.js'
import {relief} from '../src/relevo.js'
import {campaignBridgeLayout,bridgeTerrainMesh,FIRST_LINK} from '../src/campaign-bridge-layout.js'
import {sceneTransitionSession} from '../../../engine/src/scene-transition.js'
import {prepareCharacters,characterWorld} from '../../../engine/src/character-controller.js'

const digest=v=>createHash('sha256').update(v).digest('hex')
function canvasRecorder(){
  const events=[],labels=[],canvas={width:0,height:0,attrs:{},setAttribute(k,v){this.attrs[k]=v}}
  let hash
  const functions={
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},
    putImageData(v){hash=digest(v.data);events.push(['pixels',hash])},
    fillText(...args){labels.push(args);events.push(['fillText',...args])}
  }
  const c=new Proxy(functions,{get(target,key){return target[key]??((...args)=>events.push([key,...args]))},
    set(target,key,val){events.push(['style',key,val]);target[key]=val;return true}})
  canvas.getContext=()=>c
  return {canvas,events,labels,get hash(){return hash}}
}
function draw(g){
  const before=globalThis.document,rec=canvasRecorder()
  globalThis.document={createElement(name){assert.equal(name,'canvas');return rec.canvas}}
  try{assert.equal(chart(g),rec.canvas);return rec}finally{globalThis.document=before}
}
const regionChart=(field,p,connection)=>({field,p,connection,items:[],friends:[],obstacles:[]})
function marker(rec){
  const border=rec.events.findIndex(e=>e[0]==='strokeRect')
  assert.ok(border>=0,'known route inset')
  const [x,z]=rec.events.slice(border).find(e=>e[0]==='translate').slice(1)
  assert.ok(x>356&&x<540&&z>103&&z<483,JSON.stringify({x,z}))
  const heading=rec.events.slice(border).find(e=>e[0]==='rotate')[1]
  assert.ok(rec.labels.some(e=>e[0]==='Trajeto conhecido'))
  assert.ok(rec.labels.some(e=>e[0]==='Não indica residência'))
  assert.equal(rec.canvas.width,560);assert.equal(rec.canvas.height,560)
  return {x,z,heading}
}
const close=(a,b)=>assert.ok(Math.abs(a.x-b.x)<1e-9&&Math.abs(a.z-b.z)<1e-9,JSON.stringify([a,b]))

test('ordinary regional terrain and markers are identical with and without an inactive connection',()=>{
  const field=relief(0,234890),p={x:1,z:8,yaw:.4}
  const a=draw(regionChart(field,p)),b=draw(regionChart(field,p,{active:false}))
  assert.deepEqual(a.events,b.events)
  assert.deepEqual(a.canvas.attrs,b.canvas.attrs)
  assert.equal(a.hash,b.hash)
  assert.equal(a.events.some(e=>e[0]==='strokeRect'),false)
})
test('known ribbon marker remains visible across real native bridge travel, both scene rebases and return',async()=>{
  await prepareCharacters()
  const layout=campaignBridgeLayout(relief(0,234890),relief(1,234891),FIRST_LINK)
  const {route,shift}=layout,world=characterWorld({height:layout.height},{streamedTerrain:true,extent:320,bounds:{x:56,z:320},height:1.8,splitSupport:true})
  const session=sceneTransitionSession({id:FIRST_LINK.id});session.prepare(()=>{});session.activate(()=>{})
  for(const [id,f,offset] of [['source',layout.source,0],['arrival',layout.destination,shift]]){
    const mesh=bridgeTerrainMesh(f,offset);world.addTerrain(id,mesh.vertices,mesh.indices)
  }
  const span=route.section(0,route.count);world.addTerrain('span',span.vertices,span.indices)
  const global={x:0,z:-43,y:0,r:.38,vx:0,vz:0,vy:0,grounded:true,support:0}
  const p={x:global.x,z:global.z,yaw:0},fields=new Map([[0,layout.fieldAt(0)],[shift,layout.fieldAt(shift)]])
  let progress=0,ticks=0,draws=0
  const connection={route,get origin(){return session.origin.z},get active(){return session.active},get progress(){return progress}}
  const g=regionChart(fields.get(0),p,connection)
  const sync=()=>{p.x=global.x;p.z=global.z-connection.origin}
  const capture=()=>{
    sync();g.field=fields.get(connection.origin)
    const pose={...p},before=connection.origin,stage=progress
    const a=draw(g),off=draw({...g,connection:{active:false}})
    // The same regional pixels and all earlier drawing commands are kept:
    // the known route is an appended inset, not newly invented terrain.
    assert.equal(a.hash,off.hash)
    assert.deepEqual(a.events.slice(0,off.events.length),off.events)
    assert.deepEqual(p,pose);assert.equal(connection.origin,before);assert.equal(progress,stage)
    assert.equal(session.active,true)
    assert.ok(a.canvas.attrs['aria-label'].includes('não indica residência'))
    assert.equal(g.field.depth(p.x,p.z),0)
    draws++;return marker(a)
  }
  const rebase=next=>{
    const a=capture(),before={x:p.x,z:p.z+connection.origin}
    session.rebase({x:0,y:0,z:next},({offset})=>{p.x+=offset.x;p.z+=offset.z})
    assert.ok(Math.abs(before.x-p.x)<1e-9&&Math.abs(before.z-(p.z+connection.origin))<1e-9)
    close(a,capture())
  }
  const walk=goal=>{
    let n=0
    while(Math.hypot(goal.x-global.x,goal.z-global.z)>.12&&n++<800){
      const dx=goal.x-global.x,dz=goal.z-global.z,d=Math.hypot(dx,dz)
      p.yaw=Math.atan2(-dx,-dz)
      world.step(global,1/60,{dx:dx/d*4.2/60,dz:dz/d*4.2/60})
      ticks++;assert.ok(global.y>-.22&&global.y<.25)
    }
    assert.ok(n<800)
  }
  const indices=Array.from(new Set([...route.stations.keys()].filter(i=>i%3===0||i===route.count)))
  try{
    for(const i of indices){
      const station=route.stations[i];walk(station.point);progress=station.s
      if(i===Math.floor(route.count*.25/3)*3)capture()
      if(connection.origin===0&&progress>route.length*.64)rebase(shift)
    }
    assert.equal(connection.origin,shift);capture()
    walk({x:0,z:shift+FIRST_LINK.arrival})
    assert.ok(Math.abs(global.z-(shift+FIRST_LINK.arrival))<.13)
    // Return before committing the chapter: the very same mapping must
    // preserve the marker when the scene's local origin moves back.
    for(const i of indices.slice().reverse()){
      const station=route.stations[i];walk(station.point);progress=station.s
      if(connection.origin===shift&&progress<route.length*.51)rebase(0)
    }
    assert.equal(connection.origin,0);capture()
    walk({x:0,z:-43})
    assert.ok(Math.abs(global.z+43)<.13)
    assert.ok(draws>=7&&ticks>1000)
    console.log(JSON.stringify({nativeTicks:ticks,chartDraws:draws,rebaseOrigins:[0,shift,0]}))
  }finally{session.dispose();world.dispose()}
})
