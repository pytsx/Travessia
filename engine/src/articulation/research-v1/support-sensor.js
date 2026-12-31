// Read-only, opt in. All coordinates refer to the published Rapier step.
// Tangential speed is observable. A friction coefficient is not a shear impulse.
import R from '@dimforge/rapier3d-compat'
import {Quaternion,Vector3,Triangle} from 'three'

const V=p=>p?new Vector3().copy(p):new Vector3()
const local=(b,x)=>V(x).sub(b.translation()).applyQuaternion(new Quaternion().copy(b.rotation()).invert())
const world=(b,x)=>V(x).applyQuaternion(new Quaternion().copy(b.rotation())).add(b.translation())

// Recast at the projected material point, on this specific collider. Require
// a coplanar hit: a lower tread under an overhang cannot vouch for a toe.
export function onFace(c,anchor,normal,material){
  const projected=V(material).addScaledVector(normal,V(anchor).sub(material).dot(normal))
  const dir=V(normal).negate()
  const hit=c.castRayAndGetNormal(new R.Ray(projected.addScaledVector(normal,.01),dir),.02,false)
  return !!hit&&Math.abs(hit.timeOfImpact-.01)<.0001&&Math.abs(normal.dot(hit.normal))>.999
}

export function region(mesh,rig,p,instances){
  const eligible=new Set([p.s.from])
  if(p.role!=='elbow')p.bone.traverse(b=>{if(b.isBone)eligible.add(b.name)})
  const faces=[],points=new Map(),sources=[]
  function add(o,rigid){
    const {position,skinWeight,skinIndex}=o.geometry.attributes,index=o.geometry.index
    const end=Math.min(index?.count??position.count,o.geometry.drawRange.start+o.geometry.drawRange.count)
    const ids=new Map()
    function vertex(i){
      if(ids.has(i))return ids.get(i)
      if(!rigid){
        let weight=0
        for(let j=0;j<4;j++)if(eligible.has(rig.skeleton.bones[skinIndex.getComponent(i,j)].name))
          weight+=skinWeight.getComponent(i,j)
        if(weight<.6){ids.set(i,-1);return -1}
      }
      const k=sources.length
      sources.push({o,i,rigid})
      ids.set(i,k)
      return k
    }
    for(let i=o.geometry.drawRange.start;i+2<end;i+=3){
      const a=vertex(index?index.getX(i):i),b=vertex(index?index.getX(i+1):i+1),c=vertex(index?index.getX(i+2):i+2)
      if(a<0||b<0||c<0)continue
      faces.push(a,b,c)
      for(const id of [a,b,c])if(!points.has(id))points.set(id,V())
    }
  }
  add(mesh,false)
  // Footwear can be an ordinary mesh mounted to the articulated foot.
  // Never include a held tool in the palm, a hidden proxy or an instance.
  if(p.role==='sole')p.bone.traverse(o=>{
    // An explicitly registered source drives an instanced draw even if
    // its own mesh is hidden. The parent's visibility still applies.
    if(!o.visible&&!instances?.has(o))return
    for(let a=o.parent;a&&a!==p.bone.parent;a=a.parent)if(!a.visible)return
    if(o.isMesh&&!o.isSkinnedMesh&&!o.isInstancedMesh&&!o.isBatchedMesh&&
      o.material?.visible&&o.material.opacity>0&&o.material.colorWrite)add(o,true)
  })
  if(!faces.length)return null
  const trial=V(),bary=V(),tri=new Triangle()
  let last=-1
  function probe(anchor,normal,tick,previous){
    if(last!==tick){
      for(const [id,v] of points){
        const {o,i}=sources[id]
        o.getVertexPosition(i,v).applyMatrix4(o.matrixWorld)
      }
      last=tick
    }
    let best=Infinity,k=-1,low=Infinity
    const near=V()
    for(let j=0;j<faces.length;j+=3){
      const a=points.get(faces[j]),b=points.get(faces[j+1]),c=points.get(faces[j+2])
      low=Math.min(low,normal.dot(a),normal.dot(b),normal.dot(c))
      tri.set(a,b,c).closestPointToPoint(anchor,trial)
      const d=trial.distanceToSquared(anchor)
      if(d<best){near.copy(trial);k=j;best=d}
    }
    if(k<0)return null
    const ids=faces.slice(k,k+3)
    tri.set(...ids.map(i=>points.get(i)))
    if(!tri.getBarycoord(near,bary))return null
    let tracked=null
    if(previous){
      tracked=V()
      for(let j=0;j<3;j++)tracked.addScaledVector(points.get(previous.ids[j]),previous.weights[j])
    }
    return {near,source:sources[ids[0]].rigid?'mounted':'skin',distance:Math.sqrt(best),gap:V(near).sub(anchor).dot(normal),
      plane:low-anchor.dot(normal),ids,weights:bary.toArray(),tracked}
  }
  probe.points=points
  return probe
}

// A box distributes reaction over several extreme solver points. An
// equivalent *normal* resultant can be carried by visible material only
// inside the convex hull of its verified finite support. Keep the raw
// points, and the moment residual when the resultant is outside.
export function capacity(points,center,n){
  if(!points.length)return {residual:null,hull:[],nearest:null}
  const u=V({x:1,y:0,z:0}).projectOnPlane(n).normalize(),v=V().crossVectors(n,u)
  const projected=points.map(p=>{
    const d=V(p).sub(center)
    return {x:d.dot(u),y:d.dot(v),point:d.projectOnPlane(n).add(center)}
  }).sort((a,b)=>a.x-b.x||a.y-b.y)
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
  function chain(data){
    const a=[]
    for(const p of data){
      while(a.length>1&&cross(a.at(-2),a.at(-1),p)<=0)a.pop()
      a.push(p)
    }
    a.pop()
    return a
  }
  const h=projected.length===1?projected:[...chain(projected),...chain(projected.reverse())]
  const hull=h.map(p=>p.point)
  let nearest=null,residual=Infinity,within=h.length>=3
  for(let i=0;i<h.length;i++){
    const j=(i+1)%h.length
    if(cross(h[i],h[j],{x:0,y:0})<0)within=false
    const edge=V(hull[j]).sub(hull[i])
    const t=Math.max(0,Math.min(1,V(center).sub(hull[i]).dot(edge)/(edge.lengthSq()||1)))
    const point=V(hull[i]).addScaledVector(edge,t)
    if(point.distanceTo(center)<residual){nearest=point;residual=point.distanceTo(center)}
  }
  return within?{nearest:center,hull,residual:0}:{nearest,hull,residual}
}

function resultant({c,rows},zone){
  const {point,normal,id,surface,role}=rows[0]
  const sum=V(),eligible=[]
  let ns=0,speed=0
  for(const row of rows){
    sum.addScaledVector(row.point,row.ns)
    speed+=row.ns*row.tangent
    ns+=row.ns
    if(row.skin?.same&&Math.abs(row.skin.gap)<.004)eligible.push(row.skin.point)
  }
  const center=sum.divideScalar(ns)
  for(const x of zone?.points.values()??[]){
    if(Math.abs(V(x).sub(point).dot(normal))<.004&&onFace(c,point,normal,x))eligible.push(x)
  }
  const patch=capacity(eligible,center,normal)
  const finite=onFace(c,point,normal,center)
  const verified=finite&&patch.residual!==null&&patch.residual<.004
  return {id,surface,role,normal,center,ns,finite,verified,speed:speed/ns,...patch,
    momentError:patch.residual===null?null:patch.residual*ns}
}

// Explicit diagnostic path. No collider edit, extra solver step or bone write.
export function supportSensor(rig,parts,dt,instances){
  let mesh
  rig.root.traverse(o=>{
    if(o.isSkinnedMesh&&o.skeleton===rig.skeleton&&o.visible&&
      (!mesh||o.geometry.attributes.position.count>mesh.geometry.attributes.position.count))mesh=o
  })
  const zones=new Map(),history=new Map()
  for(const p of parts)if(mesh&&['sole','palm','elbow'].includes(p.role))zones.set(p,region(mesh,rig,p,instances))
  let tick=0
  const pairs=[]
  return {
    collect(p,c,m,flipped,n){
      if(!zones.has(p))return
      let mu=Infinity
      for(let i=0;i<m.numSolverContacts();i++)mu=Math.min(mu,m.solverContactFriction(i))
      const other=c.parent()
      for(let i=0;i<m.numContacts();i++){
        const a=flipped?m.localContactPoint2(i):m.localContactPoint1(i)
        const b=flipped?m.localContactPoint1(i):m.localContactPoint2(i)
        if(!a||!b)continue
        const bodyPoint=world(p.collider,a),point=world(c,b)
        const signed=m.contactDist(i),ns=m.contactImpulse(i)
        const velocity=V(p.body.velocityAtPoint(bodyPoint))
        if(other)velocity.sub(other.velocityAtPoint(point))
        const normal=V(n)
        const along=velocity.dot(normal)
        const tangent=velocity.addScaledVector(normal,-along).length()
        const zone=p.pad?(a.z<0?'heel':'toe'):p.role==='palm'?'palm':'forearm'
        const finite=onFace(c,point,normal,point)
        const loaded=ns>0&&signed<=.002
        const vertical=loaded?ns*normal.y/dt:0
        const bears=loaded&&normal.y>=.55&&finite
        pairs.push({p,c,row:{id:p.s.id,zone,role:p.role,surface:c.handle,point,bodyPoint,normal,
          ns,signed,mu:Number.isFinite(mu)?mu:null,along,tangent,loaded,vertical,finite,bears}})
      }
    },
    finish(){
      const points=[],leaders=new Map(),groups=[]
      for(const {p,c,row} of pairs){
        const {id,surface,normal,point,vertical,bears}=row
        const last=history.get(id)
        // A heightfield may give a tread and a riser the very same handle.
        // Persist the dominant patch in the surface's moving local frame.
        const prev=last?.tick===tick-1&&last.surface===surface&&
          last.normal.dot(normal)>.99999&&Math.abs(world(c,last.anchor).sub(point).dot(normal))<.001?last:null
        row.duration=bears?(prev?.duration??0)+dt:0
        const skin=zones.get(p)?.(point,normal,tick,prev?.skin)
        if(skin){
          const same=onFace(c,point,normal,skin.near)
          let drift=null
          if(prev?.skin&&skin.tracked){
            const earlier=world(c,prev.local)
            drift=skin.tracked.sub(earlier).projectOnPlane(normal).length()
          }
          row.skin={source:skin.source,point:skin.near,same,gap:skin.gap,distance:skin.distance,plane:skin.plane,
            drift,aligned:same&&skin.distance<.004}
        }
        if(bears&&vertical>(leaders.get(id)?.vertical??0))
          leaders.set(id,{surface,tick,normal,anchor:local(c,point),duration:row.duration,vertical,skin,local:skin&&local(c,skin.near)})
        if(bears){
          let g=groups.find(g=>g.p===p&&g.c.handle===c.handle&&g.rows[0].normal.dot(normal)>.99999&&
            Math.abs(V(point).sub(g.rows[0].point).dot(normal))<.0001)
          if(!g){g={p,c,rows:[]};groups.push(g)}
          g.rows.push(row)
        }
        row.sliding=bears&&row.tangent*dt>.002
        row.supporting=bears&&row.duration>dt
        points.push(row)
      }
      history.clear()
      for(const [id,r] of leaders)history.set(id,r)
      tick++
      pairs.length=0
      const patches=groups.map(g=>{
        const r=resultant(g,zones.get(g.p))
        r.duration=Math.max(...g.rows.map(row=>row.duration))
        r.sliding=r.speed*dt>.002
        r.supporting=r.duration>dt&&r.verified&&r.normal.y>=.55
        return r
      })
      return {points,patches}
    }
  }
}
