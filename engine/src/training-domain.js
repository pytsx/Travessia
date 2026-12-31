// Versioned policy and preview boundary shared by Studio and domain runtimes.
// Fingerprints are reproducibility identifiers, not authorization signatures.
export function trainingFingerprint(data){
  let hash=2166136261
  for(const x of JSON.stringify(data))hash=Math.imul(hash^x.charCodeAt(0),16777619)
  return (hash>>>0).toString(16).padStart(8,'0')
}
export function trainingDomain({id,version,backend,parsePolicy}){
  if(typeof id!=='string'||!/^[-a-z0-9]+$/.test(id)||!Number.isSafeInteger(version)||version<1||
    typeof backend!=='string'||!backend||typeof parsePolicy!=='function')throw Error('Domínio de treino inválido')
  function preview(policy){
    const value=parsePolicy(policy)
    return Object.freeze({schema:'travessia.training.preview.v1',domain:id,domainVersion:version,backend,
      policy:value,fingerprint:trainingFingerprint(value)})
  }
  function readPreview(value){
    if(!value||Object.keys(value).sort().join(' ')!=='backend domain domainVersion fingerprint policy schema'||
      value.schema!=='travessia.training.preview.v1'||value.domain!==id||value.domainVersion!==version||value.backend!==backend)
      throw Error('Sessão experimental incompatível')
    const result=preview(value.policy)
    if(result.fingerprint!==value.fingerprint)throw Error('Identidade da política divergente')
    return result
  }
  return Object.freeze({id,version,backend,parsePolicy,preview,readPreview})
}
export function trainingRegistry(domains){
  const map=new Map()
  for(const d of domains){if(map.has(d.id))throw Error('Domínio de treino duplicado');map.set(d.id,d)}
  return Object.freeze({list:()=>[...map.values()],get:id=>map.get(id)})
}
