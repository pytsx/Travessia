import * as T from 'three'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const V=()=>new T.Vector3(),Q=()=>new T.Quaternion()
const pairKey=(a,b)=>[a,b].sort().join(':')
const finite=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b
// Closest distance of two finite axial segments. No world-physics body or
// collision shape is allocated: these are anatomical presentation contacts.
export function segmentDistanceSquared(a,b,c,d){
  const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=d.x-c.x,vy=d.y-c.y,vz=d.z-c.z
  const wx=a.x-c.x,wy=a.y-c.y,wz=a.z-c.z
  const uu=ux*ux+uy*uy+uz*uz,vv=vx*vx+vy*vy+vz*vz
  const uv=ux*vx+uy*vy+uz*vz,uw=ux*wx+uy*wy+uz*wz,vw=vx*wx+vy*wy+vz*wz
  let s=0,t=0
  if(uu<1e-12){t=vv<1e-12?0:clamp(vw/vv,0,1)}
  else if(vv<1e-12)s=clamp(-uw/uu,0,1)
  else{
    const den=uu*vv-uv*uv
    s=den>1e-12?clamp((uv*vw-vv*uw)/den,0,1):0
    t=(uv*s+vw)/vv
    if(t<0){t=0;s=clamp(-uw/uu,0,1)}
    else if(t>1){t=1;s=clamp((uv-uw)/uu,0,1)}
  }
  return (wx+s*ux-t*vx)**2+(wy+s*uy-t*vy)**2+(wz+s*uz-t*vz)**2
}
// Generic data for the shipped humanoid skeleton: adjacent joints and
// shoulder/hip attachment volumes naturally interpenetrate and are masked.
// Limbs can be longer/shorter or scaled without changing these bone IDs.
const limbs=['l','r'].flatMap(side=>[
  {id:'arm-'+side,bones:['upperarm_'+side,'lowerarm_'+side,'hand_'+side],limit:1.10},
  {id:'leg-'+side,bones:['thigh_'+side,'calf_'+side,'foot_'+side],limit:.65},
])
const limbSegments=limbs.flatMap(c=>[
  {id:c.bones[0],from:c.bones[0],to:c.bones[1],weights:[c.bones[0]]},
  {id:c.bones[1],from:c.bones[1],to:c.bones[2],weights:[c.bones[1]]},
])
const torso={id:'torso',from:'spine_01',to:'spine_03',weights:['spine_01','spine_02','spine_03'],trim:.18}
const masks=limbs.map(c=>[c.bones[0],c.bones[1]])
// Attachment bones are allowed to meet the torso at the shoulder/hip. The
// distal limbs retain torso contact independent of hand/foot placement.
for(const c of limbs)masks.push([c.bones[0],'torso'])
// Freeze nested profile data so one rig cannot mutate another rig's contacts.
const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x}
export const humanoidContactProfile=freeze({segments:[...limbSegments,torso],chains:limbs,ignore:masks})
// Calibrate from immutable, strongly weighted bind-space mesh vertices.
// A percentile is a conservative inner-volume proxy, not a triangle
// intersection oracle; the skin can deform asymmetrically around the axes.
function bindRadius(mesh,def,bind){
  const {position,skinWeight,skinIndex}=mesh.geometry.attributes
  const a=bind.get(def.from),b=bind.get(def.to),axis=b.clone().sub(a),l=axis.lengthSq()
  const ids=new Set(def.weights.map(n=>mesh.skeleton.bones.findIndex(b=>b.name===n))),v=V(),offset=V(),samples=[]
  if(!position||!skinWeight||!skinIndex||l<1e-8||ids.has(-1))throw new TypeError('Invalid contact skin')
  for(let i=0;i<position.count;i++){
    let w=0
    for(let k=0;k<4;k++)if(ids.has(skinIndex.array[i*4+k]))w+=skinWeight.array[i*4+k]
    if(w<.65)continue
    v.fromBufferAttribute(position,i).applyMatrix4(mesh.bindMatrix)
    offset.copy(v).sub(a);const t=offset.dot(axis)/l
    if(t<.15||t>.85)continue
    samples.push(offset.addScaledVector(axis,-t).length())
  }
  if(samples.length<8)throw new RangeError('Insufficient native contact vertices '+def.id)
  samples.sort((a,b)=>a-b)
  return samples[Math.min(samples.length-1,Math.floor(samples.length*.8))]
}
export function createArticulatedContacts({rig,mesh,profile=humanoidContactProfile}={}){
  if(!rig?.bones||!rig.root||!mesh?.isSkinnedMesh||!Array.isArray(profile?.segments)||!Array.isArray(profile?.chains)||!Array.isArray(profile?.ignore))throw new TypeError('Invalid articulated contact rig')
  const bones=rig.bones,nodes=new Map(),bind=new Map()
  mesh.skeleton.bones.forEach((b,i)=>bind.set(b.name,V().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert())))
  const node=n=>{
    if(!bones[n]||!bind.has(n))throw new TypeError('Unknown contact bone '+n)
    if(!nodes.has(n))nodes.set(n,V())
    return nodes.get(n)
  }
  if(profile.segments.length>24||profile.chains.length>8)throw new RangeError('Articulated contact budget')
  const segments=profile.segments.map(def=>{
    const {id,from,to}=def
    if(typeof id!=='string'||from===to||!Array.isArray(def.weights)||!def.weights.length)throw new TypeError('Invalid contact segment')
    const radius=def.radius??bindRadius(mesh,def,bind),trim=def.trim??.06
    if(!finite(radius,.003,.5)||!finite(trim,0,.3))throw new RangeError('Invalid contact shape')
    return {id,from,to,a:node(from),b:node(to),radius,trim,lo:V(),hi:V()}
  })
  if(new Set(segments.map(s=>s.id)).size!==segments.length)throw new TypeError('Duplicate contact segment')
  const ids=new Set(segments.map(s=>s.id))
  if(profile.ignore.length>276||profile.ignore.some(p=>!Array.isArray(p)||p.length!==2||p[0]===p[1]||p.some(id=>!ids.has(id))))throw new TypeError('Invalid contact mask')
  const ignored=new Set(profile.ignore.map(p=>pairKey(...p)))
  const pairs=[]
  for(let i=0;i<segments.length;i++)for(let j=i+1;j<segments.length;j++){
    const a=segments[i],b=segments[j]
    if(a.from===b.from||a.from===b.to||a.to===b.from||a.to===b.to||ignored.has(pairKey(a.id,b.id)))continue
    pairs.push({a,b,depth:0})
  }
  const chainBones=new Set(),chainIds=new Set()
  const chains=profile.chains.map(def=>{
    const [a,m,b]=def.bones??[]
    if(typeof def.id!=='string'||chainIds.has(def.id)||!bones[a]||bones[m]?.parent!==bones[a]||bones[b]?.parent!==bones[m]||
      !finite(def.limit,0,1.4)||[a,m,b].some(n=>chainBones.has(n)))throw new TypeError('Invalid contact chain')
    chainIds.add(def.id);for(const n of [a,m,b])chainBones.add(n)
    return {def,a:node(a),m:node(m),b:node(b),upper:bones[a],mid:bones[m],tip:bones[b],axis:V(),base:V(),angle:0,previous:0,affected:segments.filter(s=>s.from===m||s.to===m),pairs:pairs.filter(p=>[p.a,p.b].some(s=>s.from===m||s.to===m))}
  })
  // Distinct chains may not rotate an ancestor of another solver chain.
  const descends=(bone,ancestor)=>{for(let b=bone;b;b=b.parent)if(b===ancestor)return true;return false}
  for(const c of chains)for(const d of chains)if(c!==d&&descends(d.upper,c.upper))throw new TypeError('Nested contact chains')
  const scaleV=V(),parent=Q(),tipParent=Q(),local=Q(),rot=Q(),orientation=Q(),currentQ=Q(),tip=V(),r1=V(),r2=V(),error=V(),lambda=V(),delta=V(),normal=new T.Matrix3()
  let scale=1
  const refresh=s=>{s.lo.copy(s.a).lerp(s.b,s.trim);s.hi.copy(s.b).lerp(s.a,s.trim)}
  function read(){
    rig.root.updateWorldMatrix(true,true)
    rig.root.getWorldScale(scaleV)
    if(!finite(scaleV.x,.01,100)||Math.max(Math.abs(scaleV.y-scaleV.x),Math.abs(scaleV.z-scaleV.x))>1e-4)throw new RangeError('Articulated contacts require uniform scale')
    scale=scaleV.x
    for(const [name,p] of nodes)p.setFromMatrixPosition(bones[name].matrixWorld)
    for(const s of segments)refresh(s)
  }
  function depth(p,margin=0){
    const {lo:a,hi:b}=p.a,{lo:c,hi:d}=p.b
    const sum=(p.a.radius+p.b.radius+margin)*scale
    // A separating interval proves zero overlap before the full segment
    // distance. Endpoints can reverse. Never cull within the contact skin.
    if(Math.min(a.y,b.y)>Math.max(c.y,d.y)+sum||Math.min(c.y,d.y)>Math.max(a.y,b.y)+sum||
       Math.min(a.x,b.x)>Math.max(c.x,d.x)+sum||Math.min(c.x,d.x)>Math.max(a.x,b.x)+sum||
       Math.min(a.z,b.z)>Math.max(c.z,d.z)+sum||Math.min(c.z,d.z)>Math.max(a.z,b.z)+sum)return 0
    return Math.max(0,sum-Math.sqrt(segmentDistanceSquared(a,b,c,d)))
  }
  function score(list,margin=0){let sum=0;for(const p of list){const d=depth(p,margin)/scale;sum+=d*d}return sum}
  function scan(){let max=0,sum=0,active=0;for(const p of pairs){p.depth=depth(p);if(p.depth>1e-5*scale){active++;max=Math.max(max,p.depth);sum+=p.depth*p.depth}}return {max,maxModel:max/scale,active,sum}}
  const vertical=new T.Vector3(0,1,0),swingRotation=Q()
  function place(c,angle){
    c.m.copy(c.base).sub(c.a).applyAxisAngle(c.axis,angle).add(c.a)
    if(c.free){
      swingRotation.setFromAxisAngle(c.releaseAxis,c.swing)
      c.m.sub(c.a).applyQuaternion(swingRotation).add(c.a)
      c.b.copy(c.unloaded).sub(c.a).applyQuaternion(swingRotation).add(c.a)
    }
    for(const s of c.affected)refresh(s)
  }
  function commit(c){
    if(Math.abs(c.angle)+Math.abs(c.swing)<1e-8)return
    // Exact axis rotation of the existing two-bone chain preserves the
    // distal endpoint and lengths; keep the original world tip orientation.
    c.tip.getWorldQuaternion(orientation).normalize()
    c.upper.parent.getWorldQuaternion(parent).normalize()
    c.tip.parent.getWorldQuaternion(tipParent).normalize()
    rot.setFromAxisAngle(c.axis,c.angle).premultiply(swingRotation.setFromAxisAngle(c.releaseAxis,c.swing))
    // Conjugate a pure world delta into the existing local quaternion;
    // do not decompose/rebuild the animated orientation or normalize away
    // tiny imported quaternion errors, which would move fixed endpoints.
    local.copy(parent).invert().multiply(rot).multiply(parent)
    c.upper.quaternion.premultiply(local)
    c.tip.updateWorldMatrix(true,false)
    local.copy(tipParent).invert().multiply(rot.invert()).multiply(tipParent)
    c.tip.quaternion.premultiply(local)
    c.tip.updateWorldMatrix(false,false)
    // Imported clip quaternions can carry tiny non-unit errors. Project the
    // native realised endpoint back to the original anchor with a bounded
    // differential two-joint correction; never translate or rescale a bone.
    for(let i=0;i<3;i++){
      tip.setFromMatrixPosition(c.tip.matrixWorld)
      error.subVectors(c.b,tip)
      if(error.lengthSq()<1e-18)break
      r1.copy(tip).sub(c.a);r2.setFromMatrixPosition(c.mid.matrixWorld).negate().add(tip)
      const x=r1.x*r1.x+r2.x*r2.x,y=r1.y*r1.y+r2.y*r2.y,z=r1.z*r1.z+r2.z*r2.z,
        xy=-(r1.x*r1.y+r2.x*r2.y),xz=-(r1.x*r1.z+r2.x*r2.z),yz=-(r1.y*r1.z+r2.y*r2.z)
      normal.set(y+z+1e-10,xy,xz,xy,x+z+1e-10,yz,xz,yz,x+y+1e-10).invert()
      lambda.copy(error).applyMatrix3(normal)
      for(const [bone,r] of [[c.upper,r1],[c.mid,r2]]){
        delta.crossVectors(r,lambda);const angle=delta.length()
        if(angle<1e-12||angle>1e-3)continue
        bone.parent.getWorldQuaternion(parent).normalize()
        local.copy(parent).invert().multiply(rot.setFromAxisAngle(delta.multiplyScalar(1/angle),angle)).multiply(parent)
        bone.quaternion.premultiply(local);c.tip.updateWorldMatrix(true,false)
      }
    }
    // Preserve wrist/ankle world orientation after the numerical endpoint
    // projection, including already-sampled tool/hand orientation.
    for(let i=0;i<3;i++){
      c.tip.getWorldQuaternion(currentQ).normalize()
      if(currentQ.angleTo(orientation)<1e-7)break
      rot.copy(orientation).multiply(currentQ.invert()).normalize()
      c.tip.parent.getWorldQuaternion(parent).normalize()
      local.copy(parent).invert().multiply(rot).multiply(parent)
      c.tip.quaternion.premultiply(local);c.tip.updateWorldMatrix(false,false)
    }
    c.upper.updateWorldMatrix(false,true)
  }
  let history=false
  function reset(){history=false;for(const c of chains)c.previous=c.lastSwing=0}
  function resolve({maxChange=null,freeTips,preview=false,poleLimits,releaseAxes}={}){
    if(maxChange!==null&&!finite(maxChange,0,Math.PI))throw new RangeError('Invalid contact correction rate')
    read();const before=scan(),bounded=maxChange!==null&&history,margin=maxChange===null?.002:0
    if(before.active===0&&(!bounded||chains.every(c=>Math.abs(c.previous)+Math.abs(c.lastSwing??0)<1e-8))){
      if(!preview&&maxChange!==null){history=true;for(const c of chains)c.previous=c.lastSwing=0}
      return {before,after:before,changed:0}
    }
    for(const c of chains){
      c.base.copy(c.m);c.axis.subVectors(c.b,c.a).normalize()
      c.free=freeTips?.has(c.tip.name)
      c.releaseAxis=releaseAxes?.get(c.tip.name)??vertical
      c.swing=0
      if(c.free){
        c.unloaded??=V()
        c.unloaded.copy(c.b)
        const limit=Math.min(.32,c.def.limit),rate=bounded?maxChange*.38:limit
        c.left=Math.max(-limit,(c.lastSwing??0)-rate)
        c.right=Math.min(limit,(c.lastSwing??0)+rate)
        c.swing=clamp(0,c.left,c.right)
      }
      // A prepared plant has already used a portion of its anatomical
      // cone. Spend only the remaining pole excursion about the fixed tip.
      const limit=Math.min(c.def.limit,poleLimits?.get(c.tip.name)??c.def.limit)
      c.lo=bounded?clamp(c.previous-maxChange,-limit,limit):-limit
      c.hi=bounded?clamp(c.previous+maxChange,-limit,limit):limit
      c.angle=clamp(0,c.lo,c.hi);place(c,c.angle)
    }
    // Bounded deterministic coordinate minimization of all unmasked
    // overlaps; keep every fixed endpoint and favor minimal bend-plane
    // corrections. Rejected candidates alter only scratch coordinates.
    // When the pole interval is already narrow, refine the residual
    // quadratically before accepting a compromised pair.
    const constrained=poleLimits?.size>0
    const regularizer=constrained?2e-7:.00001
    for(let pass=0;pass<3;pass++){
      let improved=false
      for(const c of chains){
        if(c.axis.lengthSq()<.5||c.def.limit===0||!c.pairs.length)continue
        const from=c.angle,base=score(c.pairs,margin)+regularizer*(from*from+3*c.swing*c.swing)
        // Every term is non-negative. The search accepts only strict
        // improvements larger than 1e-10, so this chain is already done.
        if(base<=1e-10)continue
        let winner=from,best=base,yaw=c.swing
        const tryAngle=a=>{
          place(c,a)
          const value=score(c.pairs,margin)+regularizer*(a*a+3*c.swing*c.swing)
          if(value<best-1e-10){best=value;winner=a;yaw=c.swing}
        }
        // Broad search only while deep contact exists; fine steps avoid
        // discontinuous coarse jumps when animation passes contact onset.
        const n=12
        for(let i=0;i<=n;i++)tryAngle(c.lo+(c.hi-c.lo)*i/n)
        // Only an explicitly unloaded tip may swing. Use gravity by
        // default or a declared anatomical release axis. This
        // preserves height, joint flexion and both lengths. Loaded tips
        // retain the original one-axis, fixed-endpoint solve.
        if(c.free && (best>1e-7 || Math.abs(c.swing)>1e-6)){
          for(let k=0;k<=6;k++){
            c.swing=c.left+(c.right-c.left)*k/6
            for(let i=0;i<=6;i++)tryAngle(c.lo+(c.hi-c.lo)*i/6)
          }
          c.swing=yaw
        }
        for(let n=0;n<(constrained?7:3);n++){const center=winner,step=c.def.limit/(12*3**n);tryAngle(clamp(center-step,c.lo,c.hi));tryAngle(clamp(center+step,c.lo,c.hi))}
        c.angle=winner;place(c,winner);if(best<base-1e-9)improved=true
      }
      if(!improved||score(pairs,margin)<1e-7)break
    }
    // A deep pair may require two bends to move together before either
    // coordinate improves. Reuse the same score, bounds and scratch pose.
    // Limit the refinement to the worst coupled pair, once per sample.
    if(freeTips && scan().maxModel>.001){
      const worst=pairs.reduce((a,b)=>b.depth>a.depth?b:a)
      const a=chains.find(c=>c.affected.includes(worst.a))
      const b=chains.find(c=>c.affected.includes(worst.b))
      if(a&&b&&a!==b){
        const cost=(x,y)=>score(pairs,margin)+regularizer*(x*x+y*y)
        let x=a.angle,y=b.angle,best=cost(x,y)
        for(let i=0;i<=8;i++){
          const u=a.lo+(a.hi-a.lo)*i/8
          place(a,u)
          for(let k=0;k<=8;k++){
            const v=b.lo+(b.hi-b.lo)*k/8
            place(b,v)
            const value=cost(u,v)
            if(value<best-1e-10){x=u;y=v;best=value}
          }
        }
        a.angle=x;b.angle=y
        place(a,x);place(b,y)
      }
    }
    if(preview)return {before,after:scan(),changed:0}
    let changed=0
    for(const c of chains){if(Math.abs(c.angle)+Math.abs(c.swing)>1e-8){commit(c);changed++}}
    read();const after=scan()
    if(maxChange!==null){history=true;for(const c of chains){c.previous=c.angle;c.lastSwing=c.swing}}
    const worst=after.active?pairs.reduce((a,b)=>b.depth>a.depth?b:a):null
    return {before,after,changed,...(worst?{pair:[worst.a.id,worst.b.id]}:null)}
  }
  return {resolve,reset,measure(){read();const summary=scan();return {...summary,contacts:pairs.filter(p=>p.depth>1e-5*scale).map(p=>({a:p.a.id,b:p.b.id,depth:p.depth}))}},
    get shapes(){return segments.map(s=>({id:s.id,radius:s.radius,from:s.from,to:s.to,trim:s.trim}))}}
}
