// Large immutable arrays are not part of the profile's localStorage budget.
// IndexedDB writes never own or delay a simulation tick. Losing the cache
// only costs deterministic reconstruction from the recipe in the slot.
import {genesisCheckpoint} from '@travessia/engine/world-genesis'
const written=new WeakSet()
async function access(id,value){
  if(!globalThis.indexedDB)return null
  let db
  try{
    db=await new Promise((resolve,reject)=>{
      const open=indexedDB.open('travessia-divina-formation',1)
      open.onupgradeneeded=()=>open.result.createObjectStore('fields')
      open.onsuccess=()=>resolve(open.result)
      open.onerror=open.onblocked=()=>reject(open.error)
    })
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('fields',value?'readwrite':'readonly'),store=tx.objectStore('fields')
      const op=value?store.put(value,id):store.get(id)
      tx.oncomplete=()=>resolve(op.result??null)
      tx.onabort=tx.onerror=()=>reject(tx.error)
    })
  }catch{return null}finally{db?.close()}
}
export const loadFormation=id=>access(id)
export function cacheFormation(id,frame){
  if(written.has(frame)||frame.restored)return
  written.add(frame)
  void access(id,genesisCheckpoint(frame,id))
}
