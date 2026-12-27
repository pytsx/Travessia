import assert from 'node:assert/strict'
import test from 'node:test'
import {build} from 'esbuild'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import{pathToFileURL}from'node:url'
import * as T from 'three'
import {blank,validate}from'../studio/world.js'
import{actorOutfit,studioActorArchetype}from'../studio/wardrobe-catalog.js'

test('neutral wardrobe is opt-in, validated and stable under JSON save/reopen',()=>{
  const actor={id:1,kind:'actor',model:'woman',action:'idle',x:1,z:0,y:0,yaw:0,scale:1,solid:true}
  const old={...blank(),entities:[actor]}
  assert.equal(validate(old),old);assert.equal(actorOutfit(actor),'standard');assert.equal(Object.hasOwn(actor,'outfit'),false)
  const dressed={...old,entities:[{...actor,outfit:'utility'}]}
  assert.deepEqual(validate(JSON.parse(JSON.stringify(dressed))),dressed)
  assert.notEqual(studioActorArchetype(actor),studioActorArchetype(dressed.entities[0]))
  assert.throws(()=>validate({...old,entities:[{...actor,outfit:'unknown'}]}),/Objeto inválido/)
  assert.throws(()=>validate({...old,entities:[{...actor,kind:'block',model:undefined,action:undefined,outfit:'utility'}]}),/Objeto inválido/)
})

test('actual native male/female rigs use neutral panel/attachment, exact reopened geometry, bounded skinning and owned disposal',async()=>{
  const dir=mkdtempSync('.studio-wardrobe-');let rt
  try{
    const out=join(dir,'runtime.mjs')
    await build({stdin:{resolveDir:process.cwd(),contents:"export {actors,humanRig,groundActionMotion,fittedOutfit} from './engine/src/humans.js';export {applyStudioOutfit} from './studio/wardrobe.js';export {releasePresentationResources} from './engine/src/actor-pool.js'"},loader:{'.gz':'binary','.webp':'empty'},bundle:true,external:['three','three/*'],format:'esm',outfile:out})
    rt=await import(pathToFileURL(out))
  }finally{rmSync(dir,{recursive:true,force:true})}
  const data=await rt.actors()
  const make=model=>{
    const root=new T.Group(),rig=rt.humanRig(root,data[model]),owned=[]
    rt.fittedOutfit(rig,data[model],{coat:new T.Color(0x487962),trousers:new T.Color(0x313746),skin:new T.Color(0xbf9277),shoes:new T.Color(0x211f23)})
    const count=rig.root.children.length
    assert.equal(rt.applyStudioOutfit(rig,owned,'standard',model),null)
    assert.equal(rig.root.children.length,count);assert.equal(owned.length,0)
    const outfit=rt.applyStudioOutfit(rig,owned,'utility',model)
    const pose=rt.groundActionMotion(rig,data.clips,{floor:()=>0,contextual:['talk','pickup','dance']})
    root.updateMatrixWorld(true)
    return {root,rig,owned,outfit,pose}
  }
  for(const model of ['man','woman']){
    const a=make(model),b=make(model),{panel,socket}=a.outfit,g=panel.geometry
    assert.equal(panel.skeleton,a.rig.skeleton)
    assert.equal(socket.parent,a.rig.bones.spine_03)
    assert.notEqual(a.outfit.panel.geometry,b.outfit.panel.geometry)
    for(const [name,attr] of Object.entries(g.attributes))assert.deepEqual(attr.array,b.outfit.panel.geometry.attributes[name].array)
    assert.deepEqual(g.index.array,b.outfit.panel.geometry.index.array)
    assert.equal(g.attributes.position.count,204)
    // Real bind torso vertices (not arms/head) fit inside the actual panel
    // cross-section with measurable clearance, avoiding an oversized tube.
    const rings=Array.from({length:6},(_,r)=>{
      const vertices=Array.from({length:34},(_,i)=>{
        const n=(i<17?0:102)+r*17+i%17
        const p=g.attributes.position
        return [p.getX(n),p.getY(n),p.getZ(n)]
      })
      return [vertices[0][1],Math.max(...vertices.map(v=>Math.abs(v[0]))),Math.max(...vertices.map(v=>Math.abs(v[2]+.026)))]
    })
    const source=data[model],torso=new Set(['pelvis','spine_01','spine_02','spine_03'].map(k=>source.rig.findIndex(b=>b[0]===k)))
    let covered=0,radial=0
    for(let i=0;i<source.points.length/3;i++){
      const [x,y,z]=source.points.slice(i*3,i*3+3)
      const influence=source.weights.slice(i*4,i*4+4).reduce((s,w,k)=>s+(torso.has(source.joints[i*4+k])?w:0),0)
      if(influence<=.85||y<rings[0][0]||y>rings.at(-1)[0])continue
      const j=Math.max(1,rings.findIndex(r=>r[0]>=y)),a=rings[j-1],b=rings[j],t=(y-a[0])/(b[0]-a[0])
      const w=T.MathUtils.lerp(a[1],b[1],t),d=T.MathUtils.lerp(a[2],b[2],t)
      radial=Math.max(radial,Math.hypot(x/w,(z+.026)/d));covered++
    }
    assert.ok(covered>400&&radial<1,model+' bind torso exceeds neutral panel '+radial)

    for(let i=0;i<g.attributes.skinWeight.count;i++){
      const w=g.attributes.skinWeight
      assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<1e-6)
    }
    const body={x:0,z:0,y:0,grounded:true,moving:0,yaw:0}
    const verts=()=>Array.from({length:g.attributes.position.count},(_,i)=>panel.getVertexPosition(i,new T.Vector3()))
    const initial=verts(),socketStart=socket.matrixWorld.clone(),pieces=socket.children.map(p=>p.matrix.clone())
    const edges=[]
    for(let i=0;i<g.index.array.length;i+=3)for(let k=0;k<3;k++){
      const x=g.index.array[i+k],y=g.index.array[i+(k+1)%3],len=initial[x].distanceTo(initial[y])
      if(len>1e-5)edges.push([x,y,len])
    }
    let max=0,worst
    for(const key of ['idle','talk','pickup','dance'])for(let i=0;i<30;i++){
      a.pose(1/60,body,{action:key,loop:true,grounded:true})
      a.root.updateMatrixWorld(true)
      const posed=verts()
      assert.ok(posed.every(v=>v.toArray().every(Number.isFinite)))
      for(const [x,y,len] of edges){const ratio=posed[x].distanceTo(posed[y])/len;if(ratio>max){max=ratio;worst={key,i,x,y,len,from:initial[x].toArray(),to:initial[y].toArray()}}}
    }
    assert.ok(max<1.7,model+' excessive skin stretch '+max+' '+JSON.stringify(worst))
    console.log('Studio neutral wardrobe',model,{covered,radial,stretch:max})
    assert.notDeepEqual(socket.matrixWorld.elements,socketStart.elements)
    for(const [i,part]of socket.children.entries())assert.deepEqual(part.matrix.elements,pieces[i].elements)
    assert.equal(a.owned.length,5)
    let disposed=0
    for(const resource of a.owned)resource.addEventListener('dispose',()=>disposed++)
    const released=rt.releasePresentationResources(a.owned)
    rt.releasePresentationResources(a.owned,new Set(),released)
    assert.equal(disposed,5)
  }
})
