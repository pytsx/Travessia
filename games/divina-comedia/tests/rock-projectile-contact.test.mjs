import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import * as T from 'three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {gameSpec} from '../game.js'
import {sweepSolidContact} from '@travessia/engine/character-controller'
import {rockVegetationPose,rockVegetationContact,rockVegetationContactOverhang} from '@travessia/engine/vegetation-contact'
import {vegetationPartGeometry} from '@travessia/engine/vegetation-catalogue'
const pack=JSON.parse(gunzipSync(readFileSync(new URL('../../../engine/assets/vegetation.gz',import.meta.url)))).stone
const radius=gameSpec.projectiles.friendly.sweeps[0].radius
const dt=1/60
function visualTriangles(rock,lod=0){
  const geo=vegetationPartGeometry('stone',pack.lods[lod])
  const pos=rockVegetationPose(rock),q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),pos.yaw),s=new T.Vector3(pos.sx,pos.sy,pos.sz),t=new T.Vector3(pos.x,pos.y,pos.z)
  const a=geo.attributes.position,ii=geo.index.array
  const point=i=>new T.Vector3().fromBufferAttribute(a,i).multiply(s).applyQuaternion(q).add(t)
  const triangles=[]
  for(let i=0;i<ii.length;i+=3)triangles.push(new T.Triangle(point(ii[i]),point(ii[i+1]),point(ii[i+2])))
  geo.dispose();return triangles
}
function minDistance(triangles,p){
  const sample=new T.Vector3(p.x,p.y,p.z),nearest=new T.Vector3()
  let d=Infinity
  for(const tri of triangles)d=Math.min(d,tri.closestPointToPoint(sample,nearest).distanceTo(sample))
  return d
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<.00002,`${a} != ${b}`)
test('stone projectile mesh is exactly the catalogue LOD0 triangles with matching scale, burial and yaw',()=>{
  const rock={x:2,y:3,z:4,r:1.4,h:2.1,spin:.73}
  const s=rockVegetationContact(rock),tris=visualTriangles(rock)
  assert.equal(s,rockVegetationContact(rock),'static mesh data cached by obstacle pose')
  assert.equal(s.mesh.indices.length,tris.length*3)
  const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),s.yaw),offset=new T.Vector3(s.x,(s.bottom+s.top)/2,s.z)
  const vertex=i=>new T.Vector3().fromArray(s.mesh.vertices,i*3).applyQuaternion(q).add(offset)
  for(let i=0;i<tris.length;i++)for(const [j,v] of [tris[i].a,tris[i].b,tris[i].c].entries()){
    const w=vertex(s.mesh.indices[i*3+j]);near(w.x,v.x);near(w.y,v.y);near(w.z,v.z)
  }
  const far=visualTriangles(rock,1),maxY=t=>Math.max(...t.flatMap(t=>[t.a.y,t.b.y,t.c.y]))
  assert.ok(maxY(tris)-maxY(far)<radius,'actual coarser presentation top margin is within projectile radius')
  for(const f of far)for(const v of [f.a,f.b,f.c])assert.ok(minDistance(tris,v)<radius,'coarse catalogue vertices stay near the physical surface')
  assert.ok(s.r<=rock.r+rockVegetationContactOverhang(rock.r)+.00001)
  rock.spin+=.5;assert.notEqual(s,rockVegetationContact(rock),'changed pose refreshes static geometry')
})
test('actual Selva stone top and tapered side reject phantom cylinder contact while real Brasa body hits remain',()=>{
 const g=new Game({...fresh('Pedras reais',true),seeds:{0:234890}})
 try{
  const rocks=g.obstacles.filter(o=>o.kind==='rock'&&o.h>1.4).slice(0,10)
  assert.ok(rocks.length>=5)
  let falseSide=0,terrainGround=0,protrusion=0
  for(const rock of rocks){
   const old=g.motionSolid(rock),solid=g.projectileSolid(rock),triangles=visualTriangles(rock)
   const sweep=(from,to,oldShape=false)=>sweepSolidContact(from,to,[rock],radius,oldShape?o=>g.motionSolid(o):o=>g.projectileSolid(o))
   const segment=(y,z)=>([{x:rock.x-3*solid.r,y,z:rock.z+z},{x:rock.x+3*solid.r,y,z:rock.z+z}])
   const high=segment(solid.top+radius+.025,0),mid=segment(rock.y+(solid.top-rock.y)*.45,0)
   assert.ok(sweep(...high,true),'legacy cylinder creates invisible ceiling')
   assert.equal(sweep(...high),null)
   const hit=sweep(...mid);assert.equal(hit.body,rock)
   assert.ok(Math.abs(minDistance(triangles,hit)-radius)<.003,'independent visible triangle distance at native impact equals production sphere radius')
   // Scan taper/rotations not just the topmost plane.
   for(const offset of [-.85,-.65,.65,.85].map(v=>v*rock.r)){
    const path=segment(rock.y+(solid.top-rock.y)*.83,offset)
    if(sweep(...path,true)&&!sweep(...path)){
      let min=Infinity
      for(let i=0;i<=100;i++){const f=i/100;min=Math.min(min,minDistance(triangles,{x:path[0].x+(path[1].x-path[0].x)*f,y:path[0].y,z:path[0].z}))}
      assert.ok(min>radius);falseSide++
    }
   }
   // An irregular stone also extends past some old cylinder footprints.
   // This asserts preservation of real hits, not just more permissive casts.
   for(const zOffset of [-1.2,-1.1,1.1,1.2].map(v=>v*rock.r)){
      for(const height of [.18,.32,.5].map(v=>rock.y+(solid.top-rock.y)*v)){
        const path=segment(height,zOffset),contact=sweep(...path)
        if(!sweep(...path,true)&&contact){
          assert.ok(Math.abs(minDistance(triangles,contact)-radius)<.004)
          protrusion++
        }
      }
   }
   // Actual Divina projectile pipeline: stop at real wall or continue. On the
   // slope, a ground terminal farther behind is legitimate, not a wall.
   g.obstacles=[rock];g.mobs=[];g.friends=[];g.mode='play'
   const events=[];g.onProjectileEvent=e=>events.push(e)
   for(const [path,wantsWall] of [[mid,true],[high,false]]){
    const [from,to]=path,shot={...from,vx:(to.x-from.x)/dt,vy:0,vz:0,life:1,damage:10,kind:'fire',from:g.p}
    events.length=0;g.shots=[shot];g.projectiles(dt)
    if(wantsWall&&g.field.height(hit.x,hit.z)<=hit.y){
      assert.equal(events[0]?.reason,'wall');assert.equal(events[0]?.target,rock)
    } else if(!wantsWall){assert.notEqual(events[0]?.reason,'wall');if(events[0]?.reason==='ground')terrainGround++}
   }
  }
  assert.ok(falseSide>0,'rotated irregular stones reproduce side/taper false positives')
  assert.ok(protrusion>0,'visible protrusions outside former cylinder remain solid to Brasa')
  assert.ok(terrainGround>0,'real higher slope behind a cleared rock still terminates against ground')
 }finally{g.disposeMotion()}
})
