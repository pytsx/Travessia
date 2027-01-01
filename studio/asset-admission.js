// Authoring and published loading share the existing GLB decoder. This
// admission batch owns only NEW decoded resources until document validation
// succeeds. Previously admitted assets stay available to undo/redo.
function sameBytes(a,b){
 if(!(a instanceof Uint8Array)||a.length!==b.length)return false
 if(a===b)return true
 for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false
 return true
}
function equalAsset(registry,bytes,preferred){
 if(preferred!==undefined){
  const entry=registry.get(preferred)
  if(entry&&sameBytes(entry.bytes,bytes))return {id:preferred,...entry}
 }
 for(const [id,entry] of registry){
  if(id!==preferred&&sameBytes(entry.bytes,bytes))return {id,...entry}
 }
}
export function studioAssetAdmission({assets,assetId,assetBytes,limit,loadModel,disposeModel}){
 const staged=new Map(),stagedModels=new WeakSet()
 let nextId=assetId,total=assetBytes,closed=false,pending=false
 const closedError=()=>Error('Admissão de modelos encerrada.')
 const pendingError=()=>Error('Admissão de modelos em andamento.')
 return Object.freeze({
  async admit(bytes,preferred){
   if(closed)throw closedError()
   // The host admits models sequentially. Before the decoder yields, one
   // pending owner reserves this batch's quota and staging authority.
   if(pending)throw pendingError()
   if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>limit)
    throw Error('Limite de 12 MiB por GLB.')
   const existing=equalAsset(assets,bytes,preferred)??equalAsset(staged,bytes,preferred)
   if(existing)return existing
   if(total+bytes.byteLength>limit*3)throw Error('Limite de 36 MiB de modelos nesta sessão.')
   // No retained alias can be inferred from a name or checksum. The exact
   // byte comparison above includes the whole validated model payload.
   const own=new Uint8Array(bytes)
   pending=true
   try{
    const model=await loadModel(own.buffer)
    // A decoder must supply a newly owned root for different bytes. A root
    // already admitted (or retired by this batch while awaiting decode)
    // is not ours to release again. Weak identity does not retain models.
    const shared=stagedModels.has(model)||[...assets.values()].some(e=>e.model===model)
    if(closed){
     const error=closedError()
     if(!shared)try{disposeModel(model)}
     catch(cleanup){throw new AggregateError([error,cleanup],'Descarte de modelo tardio incompleto.')}
     throw error
    }
    if(shared)throw Error('Modelo já possui proprietário.')
    if(model&&(typeof model==='object'||typeof model==='function'))stagedModels.add(model)
    const id='glb-'+(++nextId)
    const entry={model,bytes:own}
    staged.set(id,entry);total+=own.byteLength
    return {id,...entry}
   }finally{pending=false}
  },
  commit(){
   if(closed)throw closedError()
   if(pending)throw pendingError()
   for(const [id,entry] of staged)assets.set(id,entry)
   staged.clear();closed=true
   return {assetId:nextId,assetBytes:total}
  },
  discard(){
   if(closed)return
   closed=true
   // Each new model owns separate resources. Do not strand its peers if
   // retirement throws, nor retry a disposer that may have partly completed.
   const errors=[]
   try{for(const entry of staged.values())try{disposeModel(entry.model)}catch(error){errors.push(error)}}finally{staged.clear()}
   if(errors.length===1)throw errors[0]
   if(errors.length)throw new AggregateError(errors,'Descarte de modelos incompleto.')
  }
 })
}
