// Presentation only. The caller owns its current session, persistence,
// controls, focus and actual transitions. A menu merely describes labels
// and resolves action IDs against an explicit, trusted capability registry.
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const identifier=/^[A-Za-z][A-Za-z0-9_-]{0,47}$/
const text=(v,max=160)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f]/.test(v)
const name=v=>typeof v==='string'&&identifier.test(v)
function exact(obj,keys){return plain(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))}
export function defineSessionMenu(value){
  if(!exact(value,['version','id','title','subtitle','actions'])||value.version!==1||!name(value.id)||
    !text(value.title)||!value.title.trim()||!text(value.subtitle,320)||!Array.isArray(value.actions)||!value.actions.length||value.actions.length>12)
    throw TypeError('Invalid session menu')
  const ids=new Set();let primary=0
  const actions=Array.from(value.actions,a=>{
    if(!exact(a,['id','label','capability','primary'])||!name(a.id)||ids.has(a.id)||!text(a.label)||!a.label.trim()||
      !name(a.capability)||typeof a.primary!=='boolean')throw TypeError('Invalid session menu action')
    ids.add(a.id);if(a.primary)primary++
    return Object.freeze({...a})
  })
  if(primary>1)throw TypeError('Session menu has multiple primary actions')
  return Object.freeze({version:1,id:value.id,title:value.title,subtitle:value.subtitle,actions:Object.freeze(actions)})
}
export function createSessionMenu(capabilities){
  if(!plain(capabilities)||!Object.keys(capabilities).length||Object.entries(capabilities).some(([id,fn])=>!name(id)||typeof fn!=='function'))
    throw TypeError('Invalid session menu capabilities')
  const registry=new Map(Object.entries(capabilities))
  let current=null,busy=false
  return Object.freeze({
    // Resolve every action before changing the current view. A rejected
    // candidate must not replace its predecessor or call any host action.
    present(spec){
      const menu=defineSessionMenu(spec)
      for(const a of menu.actions)if(!registry.has(a.capability))throw Error('Unavailable session capability: '+a.capability)
      const view=Object.freeze({...menu,actions:Object.freeze(menu.actions.map(a=>Object.freeze({...a,activate(event){
        if(current!==view||busy)return false
        const handler=registry.get(a.capability)
        busy=true
        try{handler(event);return true}finally{busy=false}
      }})))})
      current=view
      return view
    },
    clear(){current=null}
  })
}
