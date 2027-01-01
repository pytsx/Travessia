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
 const staged=new Map()
 let nextId=assetId,total=assetBytes,closed=false
 return Object.freeze({
  async admit(bytes,preferred){
   if(closed)throw Error('Admissão de modelos encerrada.')
   if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>limit)
    throw Error('Limite de 12 MiB por GLB.')
   const existing=equalAsset(assets,bytes,preferred)??equalAsset(staged,bytes,preferred)
   if(existing)return existing
   if(total+bytes.byteLength>limit*3)throw Error('Limite de 36 MiB de modelos nesta sessão.')
   // No retained alias can be inferred from a name or checksum. The exact
   // byte comparison above includes the whole validated model payload.
   const own=new Uint8Array(bytes)
   const model=await loadModel(own.buffer)
   const id='glb-'+(++nextId)
   const entry={model,bytes:own}
   staged.set(id,entry);total+=own.byteLength
   return {id,...entry}
  },
  commit(){
   if(closed)throw Error('Admissão de modelos encerrada.')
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
