// Local opt-in attribution of actual Three draw submissions, not GPU time,
// visibility estimation or a second renderer. Never export scene names, IDs,
// asset names, URLs, materials, positions or per-object data.
const phases=Object.freeze(['lighting','reflection','world','hands'])
const primitiveKinds=['skin','instances','batches','mesh','points','line','sprite','other']
const materialKinds=['physical','standard','phong','lambert','basic','shader','depth','other']
const alphaKinds=['opaque','cutout','transparent','transmission']
const semanticKinds=['water','sky','mapped-plane','mapped','plane','other']
const records=Object.freeze(['submissions','calls','triangles','points','lines','instanceCopies','unknownInstanceCopies'])
const phaseRecords=Object.freeze([...records,'scopeCalls','uniqueObjects','repeatTuples','categoryOverflow','unattributed'])
const maxCategories=64
const maxSubmissions=4096
const active=new WeakMap()
const blank=keys=>Object.fromEntries(keys.map(k=>[k,0]))
const number=n=>Number.isFinite(n)&&n>=0?n:0
const categoryKey=(o,g,m)=>{
  const primitive=o?.isSkinnedMesh?'skin':o?.isBatchedMesh?'batches':
    o?.isInstancedMesh||g?.isInstancedBufferGeometry?'instances':
    o?.isMesh?'mesh':o?.isPoints?'points':o?.isLine?'line':o?.isSprite?'sprite':'other'
  const material=m?.isMeshPhysicalMaterial?'physical':m?.isMeshStandardMaterial?'standard':
    m?.isMeshPhongMaterial?'phong':m?.isMeshLambertMaterial?'lambert':m?.isMeshBasicMaterial?'basic':
    m?.isShaderMaterial?'shader':m?.isMeshDepthMaterial||m?.isMeshDistanceMaterial?'depth':'other'
  const alpha=m?.transmission>0?'transmission':m?.transparent?'transparent':m?.alphaTest>0?'cutout':'opaque'
  // Already-existing native engine material flags, not names or host rules.
  const mapped=!!(m?.normalMap&&m?.roughnessMap),plane=g?.type==='PlaneGeometry'
  const semantic=m?.userData?.water===true?'water':m?.userData?.sky===true?'sky':
    mapped&&plane?'mapped-plane':mapped?'mapped':plane?'plane':'other'
  return [primitive,material,alpha,semantic].join('/')
}
function validCategory(key){
  if(key==='overflow')return true
  const [p,m,a,s,rest]=key.split('/')
  return rest===undefined&&primitiveKinds.includes(p)&&materialKinds.includes(m)&&alphaKinds.includes(a)&&semanticKinds.includes(s)
}
function instanceCopies(o,g){
  if(o?.isBatchedMesh)return null // multi-draw receipts do not expose instances
  const n=o?.isInstancedMesh?o.count:g?.isInstancedBufferGeometry?
    Math.min(g.instanceCount,g._maxInstanceCount??Infinity):0
  return Number.isInteger(n)&&n>=0?n:null
}
function add(target,source,keys){
  for(const k of keys)target[k]+=number(source[k])
}
function categorySlot(phase,key){
  if(Object.hasOwn(phase.categories,key))return phase.categories[key]
  // Keep one overflow bucket, even when all admissible keys differ.
  if(Object.keys(phase.categories).length>=maxCategories-1){key='overflow';phase.categoryOverflow++}
  return phase.categories[key]??=blank(records)
}
const phaseSample=()=>({...blank(phaseRecords),categories:Object.create(null)})
const newSample=status=>({status,methodCalls:0,nestedSkipped:0,phases:Object.create(null)})
const emptyScope=(_name,draw)=>draw()

// The callback owns the original rendering; install on the actual native
// renderer only for one selected frame. If setup is impossible, render once
// normally and report unavailable. Never swallow a rendering exception.
export function captureNativeDrawSubmissions(renderer,mainCamera,render,{limit=maxSubmissions}={}){
  if(!Number.isInteger(limit)||limit<1||limit>maxSubmissions)throw RangeError('Draw diagnostic limit')
  const nested=active.get(renderer)
  if(nested){nested.sample.nestedSkipped++;nested.suspended++;try{return {result:render(emptyScope),sample:null}}finally{nested.suspended--}}
  const original=renderer?.renderBufferDirect,info=renderer?.info?.render
  if(typeof original!=='function'||!info)return {result:render(emptyScope),sample:newSample('unsupported')}
  const sample=newSample('complete'),state={sample,suspended:0},tracker=new Map()
  const descriptor=Object.getOwnPropertyDescriptor(renderer,'renderBufferDirect')
  let scope=null
  function bucketFor(name){
    const phase=sample.phases[name]??=phaseSample()
    let t=tracker.get(name)
    if(!t){t={objects:new WeakSet(),tuples:new WeakMap()};tracker.set(name,t)}
    return {phase,t}
  }
  function scoped(name,draw){
    const previous=scope;scope=phases.includes(name)?name:null
    if(scope)bucketFor(scope).phase.scopeCalls++
    try{return draw()}finally{scope=previous}
  }
  function wrapped(camera,scene,geometry,material,object,group){
    if(state.suspended||!scope)return original.apply(this,arguments)
    if(sample.methodCalls>=limit){sample.status='truncated';return original.apply(this,arguments)}
    sample.methodCalls++
    // A call that exits before issuing geometry (zero drawRange, etc.) is
    // not a draw. The Three renderer's own counters are the authority.
    const before=this.info?.render,bc=before?.calls,bt=before?.triangles,bp=before?.points,bl=before?.lines
    const result=original.apply(this,arguments)
    try{
      const after=this.info?.render
      const delta={calls:after?.calls-bc,triangles:after?.triangles-bt,points:after?.points-bp,lines:after?.lines-bl}
      const name=scope==='world'&&camera!==mainCamera?'hands':scope
      const {phase,t}=bucketFor(name)
      if(Object.values(delta).some(n=>!Number.isFinite(n)||n<0)){phase.unattributed++;if(sample.status==='complete')sample.status='partial';return result}
      if(!delta.calls)return result
      const copies=instanceCopies(object,geometry)
      const counts={submissions:1,...delta,instanceCopies:(copies??0)*delta.calls,unknownInstanceCopies:copies===null?delta.calls:0}
      add(phase,counts,records);add(categorySlot(phase,categoryKey(object,geometry,material)),counts,records)
      if(object&&typeof object==='object'){
        if(!t.objects.has(object)){t.objects.add(object);phase.uniqueObjects++}
        let tuples=t.tuples.get(object);if(!tuples){tuples=new Set();t.tuples.set(object,tuples)}
        // Group/material/geometry identity stays in this temporary Map.
        // Repeats may be intentional (e.g. transparent double-side draw).
        const tuple=[geometry?.id??-1,material?.id??-1,group?.start??-1,group?.count??-1].join(':')
        if(tuples.has(tuple))phase.repeatTuples++
        else tuples.add(tuple)
      }
    }catch{
      // Diagnostics must not break real rendering if a driver changes its
      // counters or a new object type exposes unusual metadata.
      sample.status='partial'
    }
    return result
  }
  function restore(){
    try{
      if(descriptor)Object.defineProperty(renderer,'renderBufferDirect',descriptor)
      else delete renderer.renderBufferDirect
    }catch{
      // If a host freezes the property during a draw, permanently make our
      // wrapper transparent rather than keep collecting or mask a render error.
      state.suspended=Infinity;sample.status='partial'
    }
  }
  try{
    renderer.renderBufferDirect=wrapped
    if(renderer.renderBufferDirect!==wrapped)throw Error('Renderer draw hook unavailable')
  }catch{
    restore()
    return {result:render(emptyScope),sample:newSample('unsupported')}
  }
  active.set(renderer,state)
  try{return {result:render(scoped),sample}}
  finally{
    active.delete(renderer);restore()
  }
}

// Bounded data-only aggregate, reused by the existing F9 session and
// configuration groups. No untrusted labels or individual object identities.
export function mergeDrawSubmissionSummary(summary,sample){
  const out=summary??{sampledFrames:0,completeFrames:0,unsupportedFrames:0,partialFrames:0,truncatedFrames:0,nestedSkipped:0,methodCalls:0,phases:Object.create(null)}
  out.sampledFrames++
  if(sample.status==='unsupported')out.unsupportedFrames++
  else if(sample.status==='truncated')out.truncatedFrames++
  else if(sample.status==='partial'||sample.nestedSkipped)out.partialFrames++
  else out.completeFrames++
  out.nestedSkipped+=number(sample.nestedSkipped);out.methodCalls+=number(sample.methodCalls)
  for(const name of phases){
    const p=sample.phases?.[name]
    if(!p)continue
    const agg=out.phases[name]??={...phaseSample(),samples:0,framesWithDraws:0}
    agg.samples++;if(p.calls>0)agg.framesWithDraws++
    add(agg,p,phaseRecords)
    let seen=0
    for(const key in p.categories??{}){
      if(!Object.hasOwn(p.categories,key))continue
      if(seen++>=maxCategories)break
      if(validCategory(key))add(categorySlot(agg,key),p.categories[key],records)
    }
  }
  return out
}
