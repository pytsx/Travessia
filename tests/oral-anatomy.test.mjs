import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {data,humans} from './body-rig.mjs'

// Compare actual skinned triangles in the bind pose. Exclude only coincident
// edge contact. Grid bins keep this independent of the body's total area.
function triangles(mesh,center,parts){
  const {index,attributes:{position:p}}=mesh.geometry
  const points=Array.from({length:p.count},(_,i)=>{
    if(!parts&&(Math.abs(p.getX(i)-center.x)>.052||Math.abs(p.getY(i)-center.y)>.046||p.getZ(i)<center.z-.065))return
    return mesh.getVertexPosition(i,new T.Vector3()).sub(center).multiplyScalar(1000)
  })
  const result=[]
  for(let k=0;k<index.count;k+=3){
    const a=index.getX(k),b=index.getX(k+1),c=index.getX(k+2)
    const v=[points[a],points[b],points[c]]
    if(!v.every(Boolean))continue
    const part=parts?Object.keys(parts).find(key=>a>=parts[key][0]&&a<parts[key][1]):'skin'
    result.push({v,part,box:new T.Box3().setFromPoints(v),a})
  }
  return result
}

function collisions(first,second){
  const cells=new Map(),ray=new T.Ray(),hit=new T.Vector3()
  function each({box:{min,max}},fn){
    for(let x=Math.floor(min.x/4);x<=Math.floor(max.x/4);x++)
      for(let y=Math.floor(min.y/4);y<=Math.floor(max.y/4);y++)fn(x*1000+y)
  }
  for(const a of first)each(a,k=>{
    if(!cells.has(k))cells.set(k,[])
    cells.get(k).push(a)
  })
  function crosses(a,b){
    for(let i=0;i<3;i++){
      const start=a.v[i],end=a.v[(i+1)%3]
      ray.origin.copy(start)
      ray.direction.subVectors(end,start).normalize()
      if(ray.intersectTriangle(...b.v,false,hit)&&hit.distanceTo(start)>.001&&
        hit.distanceTo(start)<start.distanceTo(end)-.001)return true
    }
  }
  const errors={}
  for(const b of second)each(b,k=>{
    for(const a of cells.get(k)??[]){
      if(!a.box.intersectsBox(b.box))continue
      if(crosses(a,b)||crosses(b,a))errors[a.part+'-'+b.part]??=[a.a,b.a,hit.toArray().map(n=>n.toFixed(2))]
    }
  })
  return errors
}

for(const recipe of [{model:'man'},{model:'woman',body:{jaw:.65,lipWidth:-.45}},
  {model:'woman',seed:37,body:{jaw:-.45,lipWidth:.55}},
  {model:'man',referenceProfile:'shoulder-v1',body:{shoulderSpan:.45,upperArmLength:.3,jaw:.22}},
  {model:'woman',referenceProfile:'shoulder-v1',seed:37,body:{shoulderSpan:-.35,forearmLength:.4,jaw:-.45,lipWidth:.55}},null]){
  test('oral aperture, seal, dental clearance and hinge · '+JSON.stringify(recipe),()=>{
    const rig=humans.humanCharacter(new T.Group(),data,{character:{model:recipe?.model??'man'},actions:[]},{recipe:recipe??undefined})
    const mesh=recipe?.seed?humans.bodyMesh(rig.root,rig.skeleton,rig.source,{fullHead:true,color:()=>new T.Color(0xd7a17d)}):undefined
    const face=rig.face({skin:0xd7a17d,mesh})
    const {upper,lower,interior,parts,landmarks:m}=face.oral
    const point=(mesh,i)=>mesh.getVertexPosition(i,new T.Vector3())
    const mid=(upper.length-1)/2
    rig.root.updateMatrixWorld(true)
    assert.equal(upper[0],lower[0])
    assert.equal(upper.at(-1),lower.at(-1))
    assert.notEqual(upper[mid],lower[mid])
    const errors=[]
    const skull=[]
    const skinPosition=face.jaw.geometry.attributes.position
    for(let i=0;i<skinPosition.count;i++)if(skinPosition.getY(i)>m.hingeY+.05){
      skull.push([i,point(face.jaw,i)])
    }
    assert.ok(skull.length)
    for(const [jaw,expression] of [[0,{press:1,smile:.78,cheek:.55}],[.96,{}],[.14,{bite:1}],
      [.14,{bite:1,smile:.78,cheek:.55}],[.28,{purse:.92}],[.24,{stretch:.8,smile:.78}],[.48,{stretch:.6}],[.34,{tongue:1}],[.65,{purse:.65,smile:.7}],
      [.12,{tongue:.54,stretch:.28}],[.19,{tongue:.9}],[.55,{bite:.5}],[.07,{bite:.5,press:.5}],
      [.21,{purse:.46,bite:.5}],[.19,{stretch:.4,bite:.5}]]){
      face.animate(0,jaw,0,expression)
      if(jaw===.96)for(const [id,rest] of skull)assert.ok(point(face.jaw,id).distanceTo(rest)<1e-7)
      for(let j=0;j<upper.length;j++){
        const a=point(face.jaw,upper[j]),b=point(face.jaw,lower[j])
        if(!jaw)assert.ok(a.distanceTo(b)<1e-7)
        assert.ok(a.y>=b.y-1e-6)
        if(jaw===.96&&j===mid)assert.ok(a.y-b.y>.011)
        assert.ok(a.distanceTo(point(interior,j))<1e-6)
        assert.ok(b.distanceTo(point(interior,(4*mid-j)%(4*mid)))<1e-6)
      }
      const distance=i=>{
        const v=point(interior,i)
        return Math.hypot(v.y-m.hingeY,v.z-m.hingeZ)
      }
      const i=parts.lowerTeeth[0],p=interior.geometry.attributes.position
      assert.ok(Math.abs(distance(i)-Math.hypot(p.getY(i)-m.hingeY,p.getZ(i)-m.hingeZ))<1e-6)
      if(jaw===.96){
        const ray=new T.Raycaster(m.center.clone().add(new T.Vector3(0,-.004,.06)),new T.Vector3(0,0,-1))
        assert.equal(ray.intersectObject(face.jaw,false).length,0,'no skin spanning the aperture')
        assert.ok(ray.intersectObject(interior,false).length>0,'real geometry behind lips')
      }
      if(!jaw)continue
      const oral=triangles(interior,m.center,parts)
      const skin=triangles(face.jaw,m.center)
      const teeth=oral.filter(t=>t.part.endsWith('Teeth'))
      if(expression.bite===1){
        const distance=Math.min(...lower.map(i=>{
          const lip=point(face.jaw,i).sub(m.center).multiplyScalar(1000)
          return Math.min(...teeth.filter(t=>t.part==='upperTeeth').map(t=>
            lip.distanceTo(new T.Triangle(...t.v).closestPointToPoint(lip,new T.Vector3()))))
        }))
        assert.ok(distance<.45,'FV contact distance in mm '+distance)
      }
      const hits={...collisions(skin,oral),...collisions(teeth,oral.filter(t=>t.part==='tongue')),
        ...collisions(teeth.filter(t=>t.part==='upperTeeth'),teeth.filter(t=>t.part==='lowerTeeth'))}
      if(Object.keys(hits).length)errors.push({jaw,hits})
    }
    assert.equal(JSON.stringify(errors),'[]')
  })
}
