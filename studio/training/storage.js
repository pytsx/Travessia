// Versioned local checkpoints. Browsers which deny IndexedDB still have
// explicit portable study export; do not claim automatic persistence there.
export function trainingStudyStorage(domain,database=globalThis.indexedDB){
  const databaseName='travessia-studio-training-v1',storeName='studies'
  const key=domain.id+'@'+domain.version
  let opening,queue=Promise.resolve()
  function open(){
    if(!database)return Promise.reject(Error('Armazenamento local indisponível'))
    return opening??=new Promise((resolve,reject)=>{
      try{
        const request=database.open(databaseName,1)
        request.onupgradeneeded=()=>request.result.createObjectStore(storeName)
        request.onsuccess=()=>resolve(request.result)
        request.onerror=()=>reject(request.error??Error('Não foi possível abrir estudo local'))
        request.onblocked=()=>reject(Error('Estudo local ocupado'))
      }catch(error){reject(error)}
    })
  }
  async function transact(mode,action){
    const db=await open()
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(storeName,mode)
      let result
      const request=action(tx.objectStore(storeName))
      request.onsuccess=()=>{result=request.result}
      tx.oncomplete=()=>resolve(result)
      tx.onabort=tx.onerror=()=>reject(tx.error??Error('Falha no estudo local'))
    })
  }
  return Object.freeze({
    async load(){await queue.catch(()=>{});return transact('readonly',store=>store.get(key))},
    save(study){
      const value=structuredClone(study)
      const pending=queue.catch(()=>{}).then(()=>transact('readwrite',store=>store.put(value,key)))
      queue=pending
      return pending
    },
  })
}
