// Reference-only scene collection. This contract does not load documents,
// move actors, create geometry, authorize progression or execute transitions.
// A host resolves document/anchor references using its existing scene runtime.
const identity=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v)
const fields=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const fail=reason=>{throw new TypeError('Invalid scene collection: '+reason)}
export function sceneCollection(input){
 if(!fields(input,['version','topology','entry','scenes','transitions'])||input.version!==1||!['sequence','graph'].includes(input.topology)||
  !identity(input.entry)||!Array.isArray(input.scenes)||input.scenes.length<1||input.scenes.length>128||!Array.isArray(input.transitions)||input.transitions.length>512)fail('profile')
 const byScene=new Map(),byLink=new Map(),out=new Map(),incoming=new Map(),endpoints=new Set()
 const scenes=input.scenes.map(item=>{
  if(!fields(item,['id','document','anchors'])||!identity(item.id)||!identity(item.document)||byScene.has(item.id)||
   !Array.isArray(item.anchors)||item.anchors.length>64||item.anchors.some(a=>!identity(a))||new Set(item.anchors).size!==item.anchors.length)fail('scene/anchor identity')
  const scene=Object.freeze({id:item.id,document:item.document,anchors:Object.freeze([...item.anchors])})
  byScene.set(scene.id,scene);out.set(scene.id,[]);incoming.set(scene.id,[]);return scene
 })
 if(!byScene.has(input.entry))fail('entry reference')
 const endpoint=e=>{
  if(!fields(e,['scene','anchor'])||!identity(e.scene)||!identity(e.anchor)||!byScene.get(e.scene)?.anchors.includes(e.anchor))fail('dangling endpoint')
  return Object.freeze({scene:e.scene,anchor:e.anchor})
 }
 const transitions=input.transitions.map(item=>{
  if(!fields(item,['id','from','to','mode'])||!identity(item.id)||byLink.has(item.id)||!['continuous','discrete'].includes(item.mode))fail('transition identity/mode')
  const from=endpoint(item.from),to=endpoint(item.to)
  if(from.scene===to.scene)fail('same-scene transition uses local topology')
  const key=from.scene+':'+from.anchor+':'+to.scene+':'+to.anchor
  if(endpoints.has(key))fail('duplicate directed transition')
  endpoints.add(key)
  const link=Object.freeze({id:item.id,from,to,mode:item.mode})
  byLink.set(link.id,link);out.get(from.scene).push(link);incoming.get(to.scene).push(link);return link
 })
 // Ordered campaigns must form a single complete directed path. Graphs may
 // intentionally return to an earlier scene or branch; the host must choose
 // an actual link ID, never guess through an ambiguous successor.
 let order=null
 if(input.topology==='sequence'){
  if(transitions.length!==scenes.length-1||incoming.get(input.entry).length||
   scenes.some(s=>incoming.get(s.id).length>1||out.get(s.id).length>1))fail('sequence is not a single path')
  const traversed=new Set();order=[];let id=input.entry
  while(id){if(traversed.has(id))fail('cyclic sequence');traversed.add(id);order.push(id);id=out.get(id)[0]?.to.scene}
  if(traversed.size!==scenes.length)fail('disconnected sequence')
  order=Object.freeze(order)
 }else{
  const reached=new Set(),queue=[input.entry]
  for(let i=0;i<queue.length;i++){const id=queue[i];if(reached.has(id))continue;reached.add(id);for(const link of out.get(id))queue.push(link.to.scene)}
  if(reached.size!==scenes.length)fail('unreachable scene')
 }
 for(const links of out.values())Object.freeze(links)
 const definition=Object.freeze({version:1,topology:input.topology,entry:input.entry,scenes:Object.freeze(scenes),transitions:Object.freeze(transitions)})
 const none=Object.freeze([])
 return Object.freeze({definition,order,scene:id=>byScene.get(id)??null,transition:id=>byLink.get(id)??null,
  outgoing:id=>out.get(id)??none,successor(id){const links=out.get(id);return links?.length===1?links[0]:null}})
}
