// Local persistence only. Host owns schema/semantics and the storage provider.
// A checksum detects accidental corruption, not malicious modification.
const json = value => JSON.parse(JSON.stringify(value))
function sorted(value){
  if(Array.isArray(value))return value.map(sorted)
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])]))
  return value
}
export const checkpointJSON=value=>JSON.stringify(sorted(json(value)))
export function checkpointChecksum(value){
  let h=2166136261
  if(typeof value==='string'){for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619)}
  else if(value instanceof Uint8Array){for(let i=0;i<value.length;i++)h=Math.imul(h^value[i],16777619)}
  else throw Error('Invalid checksum input')
  return (h>>>0).toString(16).padStart(8,'0')
}
const result=(status,extra={})=>Object.freeze({status,...extra})
const valid=(codec,value)=>{try{return codec(value)===true}catch{return false}}
const scopeKey=({app,schema,revision,type})=>'travessia.checkpoint.'+[app,schema,revision,type].map(v=>{
  if(typeof v!=='string'||!v||v.length>192)throw Error('Invalid checkpoint scope')
  return encodeURIComponent(v)
}).join('/')
function envelope(scope,version,serial,payload){
  const v={format:1,...scope,version,serial,payload:json(payload)}
  return {...v,checksum:checkpointChecksum(checkpointJSON(v))}
}
function unpack(raw,scope,version,validate,migrate){
  if(raw===null)return result('missing')
  try{
    const parsed=JSON.parse(raw)
    if(!parsed||typeof parsed!=='object'||parsed.format!==1)return result('unsupported')
    const {checksum,...v}=parsed
    if(typeof checksum!=='string'||checksum!==checkpointChecksum(checkpointJSON(v)))return result('corrupt')
    if(Object.keys(v).length!==8||['app','schema','revision','type'].some(k=>v[k]!==scope[k])||!Number.isSafeInteger(v.serial)||v.serial<1||!Number.isSafeInteger(v.version)||v.version<1)return result('corrupt')
    if(v.version>version)return result('unsupported')
    let value=v.payload
    for(let i=v.version;i<version;i++){
      if(typeof migrate[i]!=='function')return result('unsupported')
      value=migrate[i](json(value))
    }
    if(!valid(validate,value))return result('corrupt')
    return result('ok',{value:json(value),serial:v.serial,version:v.version,raw})
  }catch{return result('corrupt')}
}
export function checkpointStorage({storage,app,schema,revision,type,version=1,validate,migrate={},allowLegacyKey=null}){
  if(typeof storage!=='function'||typeof validate!=='function'||!Number.isSafeInteger(version)||version<1)throw Error('Invalid checkpoint configuration')
  const scope={app,schema,revision,type},key=scopeKey(scope),journalKey=key+'/journal'
  const parse=raw=>unpack(raw,scope,version,validate,migrate)
  const read=()=>{try{return parse(storage().getItem(key))}catch{return result('unavailable')}}
  function write(value,{expectedSerial,expectedRaw}={}){
    if(!valid(validate,value))return result('invalid')
    try{
      const s=storage(),previousRaw=s.getItem(key),previous=parse(previousRaw)
      if(!['missing','ok'].includes(previous.status))return previous
      const serial=previous.serial??0
      if(expectedSerial!==undefined&&expectedSerial!==serial)return result('conflict')
      // Opt-in ownership guard: a cleared/recreated slot can reuse a serial.
      // Match the exact observed predecessor in the same synchronous write.
      if(expectedRaw!==undefined&&expectedRaw!==previousRaw)return result('conflict')
      if(serial>=Number.MAX_SAFE_INTEGER)return result('conflict')
      let raw
      try{raw=checkpointJSON(envelope(scope,version,serial+1,value))}
      catch{return result('invalid')}
      // A host's JS value may change during JSON encoding (undefined,
      // toJSON, nonfinite values). Validate the actual durable bytes before
      // replacing a valid predecessor, not after the storage commit.
      const encoded=parse(raw)
      if(encoded.status!=='ok')return result('invalid')
      s.setItem(key,raw)
      return encoded
    }catch{return result('unavailable')}
  }
  // Legacy compatibility: one bounded journal for a host-authorized set of
  // existing raw JSON keys. Reads never modify storage. An incomplete write
  // is presented as the prior state; explicit recover/write may roll it back.
  // This is crash recovery, not a cross-tab locking or database transaction.
  const permitted=k=>typeof allowLegacyKey==='function'&&typeof k==='string'&&k!==journalKey&&allowLegacyKey(k)
  const journalScope={...scope,type:type+'-legacy-journal'}
  const journalValid=rows=>Array.isArray(rows)&&rows.length>0&&rows.length<=16&&
    new Set(rows.map(r=>r?.key)).size===rows.length&&rows.every(r=>r&&Object.keys(r).length===3&&permitted(r.key)&&(r.before===null||typeof r.before==='string')&&typeof r.after==='string')
  const journal=s=>unpack(s.getItem(journalKey),journalScope,1,journalValid,{})
  const legacyParse=(raw,codec)=>{
    if(raw===null)return result('missing')
    try{const value=JSON.parse(raw);return valid(codec,value)?result('ok',{value,raw}):result('corrupt')}catch{return result('corrupt')}
  }
  const readLegacy=(legacyKey,codec=validate)=>{
    if(!permitted(legacyKey))return result('invalid')
    try{
      const s=storage(),pending=journal(s)
      if(!['missing','ok'].includes(pending.status))return pending
      const row=pending.value?.find(r=>r.key===legacyKey)
      if(row)return legacyParse(row.before,codec)
      return legacyParse(s.getItem(legacyKey),codec)
    }catch{return result('unavailable')}
  }
  const restore=(s,rows)=>{
    // Refuse to clobber an independently modified key.
    for(const row of rows){const live=s.getItem(row.key);if(live!==row.before&&live!==row.after)return result('conflict')}
    for(const row of rows){if(row.before===null)s.removeItem(row.key);else s.setItem(row.key,row.before)}
    s.removeItem(journalKey)
    return result('ok')
  }
  function recoverLegacy(){
    try{
      const s=storage(),pending=journal(s)
      if(pending.status==='missing')return result('ok')
      return pending.status==='ok'?restore(s,pending.value):pending
    }catch{return result('unavailable')}
  }
  function writeLegacy(changes){
    if(!Array.isArray(changes)||!changes.length||changes.length>16||new Set(changes.map(r=>r?.key)).size!==changes.length||!changes.every(r=>r&&permitted(r.key)&&valid(r.validate??validate,r.value)))return result('invalid')
    // Preflight every encoded value before recovery or creation of a
    // journal; malformed input must not mutate any previous durable state.
    const prepared=[]
    try{
      for(const r of changes){
        const codec=r.validate??validate,after=JSON.stringify(r.value)
        if(legacyParse(after,codec).status!=='ok')return result('invalid')
        prepared.push({key:r.key,codec,after})
      }
    }catch{return result('invalid')}
    let s,rows
    try{
      s=storage()
      const recovered=recoverLegacy()
      if(recovered.status!=='ok')return recovered
      rows=[]
      for(const {key,codec,after} of prepared){
        const before=s.getItem(key),previous=legacyParse(before,codec)
        if(!['missing','ok'].includes(previous.status))return previous
        if(before!==after)rows.push({key,before,after})
      }
      if(!rows.length)return result('ok')
      if(rows.length===1){s.setItem(rows[0].key,rows[0].after);return result('ok')}
      const raw=checkpointJSON(envelope(journalScope,1,1,rows))
      s.setItem(journalKey,raw)
      for(const row of rows)s.setItem(row.key,row.after)
      s.removeItem(journalKey)
      return result('ok')
    }catch{
      // A quota/error before the journal is committed leaves the old keys
      // untouched. If rollback itself fails, the journal remains readable.
      try{const pending=s&&journal(s);if(pending?.status==='ok')restore(s,pending.value)}catch{}
      return result('unavailable')
    }
  }
  return Object.freeze({key,read,write,export:()=>{const r=read();return r.status==='ok'?r.raw:null},
    import(raw,options){const r=parse(raw);return r.status==='ok'?write(r.value,options):r},
    readLegacy,writeLegacy,recoverLegacy})
}
