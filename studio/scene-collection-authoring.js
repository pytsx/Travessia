import {sceneCollection} from '@travessia/engine/scene-transition'
import {validate as validateWorld,worldExtent,studioSpec} from './world.js'
import {validatePlayerSpawn} from './player-spawn.js'

const ident=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(v)
const label=v=>typeof v==='string'&&v.trim().length>0&&v.length<=80
const fields=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const deny=why=>{throw Error('Coleção de cenas inválida: '+why)}
const plain=(v,depth=0)=>{
 if(depth>32)deny('profundidade de JSON')
 if(v===null||typeof v==='boolean'||typeof v==='string'||Number.isFinite(v))return
 if(Array.isArray(v)){for(const item of v)plain(item,depth+1);return}
 if(!v||typeof v!=='object'||Object.getPrototypeOf(v)!==Object.prototype)deny('dados não JSON')
 for(const [k,p] of Object.entries(v)){if(['__proto__','constructor','prototype'].includes(k))deny('chave reservada');plain(p,depth+1)}
}
function snapshot(raw){
 plain(raw);if(JSON.stringify(raw).length>2*1024*1024)deny('instantâneo maior que 2 MiB');const world=structuredClone(raw)
 // The authoring collector stores actual neutral world snapshots. GLB assets
 // depend on the host's separate byte registry; until packaging is proven,
 // refuse rather than save an unresolved model reference or strip the asset.
 if(world?.entities?.some(e=>e.kind==='glb')||(world?.models!==undefined&&(!world.models||typeof world.models!=='object'||Array.isArray(world.models)||Object.keys(world.models).length)))deny('ativos GLB ainda requerem empacotamento de coleção')
 if(world?.models!==undefined)delete world.models
 validateWorld(world)
 return world
}
function validateAnchor(anchor,world){
 if(!fields(anchor,['id','label','spawn'])||!ident(anchor.id)||!label(anchor.label)||anchor.spawn===undefined)deny('âncora')
 const spawn=validatePlayerSpawn(anchor.spawn),limit=worldExtent(world),radius=studioSpec.character.radius
 if(Math.abs(spawn.x)+radius>limit||Math.abs(spawn.z)+radius>limit)deny('âncora fora do terreno jogável')
 return anchor
}
export const emptyStudioSceneCollection=()=>({type:'travessia-scene-collection',version:1,serial:0,topology:'sequence',entry:null,scenes:[],documents:[],transitions:[]})

// Atomic codec for a separate project document. The actual snapshots own
// author data; scene/anchor IDs are resolved into the shared engine index.
// No renderer, asset loader, KCC, cross-world transition or HTML exporter.
export function validateStudioSceneCollection(raw){
 plain(raw)
 if(!fields(raw,['type','version','serial','topology','entry','scenes','documents','transitions'])||raw.type!=='travessia-scene-collection'||raw.version!==1||!Number.isSafeInteger(raw.serial)||raw.serial<0||raw.serial>1e9||
   !Array.isArray(raw.scenes)||!Array.isArray(raw.documents)||!Array.isArray(raw.transitions)||raw.scenes.length<1||raw.scenes.length>8||raw.documents.length!==raw.scenes.length||raw.transitions.length>32||JSON.stringify(raw).length>2*1024*1024)deny('formato ou limite')
 const documents=new Map()
 for(const item of raw.documents){
  if(!fields(item,['id','title','world','anchors'])||!ident(item.id)||documents.has(item.id)||!label(item.title)||!Array.isArray(item.anchors)||item.anchors.length<1||item.anchors.length>16)deny('documento ou âncoras')
  // Canonical saved snapshot does not contain the external model registry.
  if(item.world?.models!==undefined)deny('use instantâneo de mundo sem registro de ativos')
  const world=snapshot(item.world),anchors=new Set()
  for(const anchor of item.anchors){validateAnchor(anchor,world);if(anchors.has(anchor.id))deny('âncora duplicada');anchors.add(anchor.id)}
  documents.set(item.id,{item,anchors:[...anchors]})
 }
 const used=new Set(),scenes=raw.scenes.map(scene=>{
  if(!fields(scene,['id','document'])||!ident(scene.id)||!ident(scene.document)||used.has(scene.document)||!documents.has(scene.document))deny('referência de documento')
  used.add(scene.document);return {...scene,anchors:documents.get(scene.document).anchors}
 })
 if(used.size!==documents.size)deny('documento órfão')
 // One authoritative engine validates every endpoint, graph reachability,
 // sequence ordering and explicit branch/return semantics before commit.
 const collection=sceneCollection({version:1,topology:raw.topology,entry:raw.entry,scenes,transitions:raw.transitions})
 return Object.freeze({document:structuredClone(raw),collection})
}
export const studioSceneCollectionCodec=Object.freeze({load:raw=>validateStudioSceneCollection(typeof raw==='string'?JSON.parse(raw):raw).document,validate:raw=>validateStudioSceneCollection(raw).document})

// A local draft may be disconnected while an author adds its next scene or
// link. Only the above codec can commit it to project history. Stable serial
// IDs are never silently reused when objects are renamed or removed.
export function editStudioSceneCollectionDraft(raw,operation){
 const next=structuredClone(raw??emptyStudioSceneCollection()),op=operation??{}
 const newId=prefix=>{let id;do{if(next.serial>=1e9)deny('limite de IDs');id=prefix+'-'+(++next.serial)}while([...next.scenes,...next.documents,...next.transitions,...next.documents.flatMap(d=>d.anchors)].some(x=>x.id===id));return id}
 const docFor=id=>{const scene=next.scenes.find(s=>s.id===id),doc=next.documents.find(d=>d.id===scene?.document);if(!doc)deny('cena ausente');return doc}
 const uses=(scene,anchor)=>next.transitions.some(t=>['from','to'].some(k=>t[k].scene===scene&&(anchor===undefined||t[k].anchor===anchor)))
 let selection=null
 switch(op.type){
 case 'add-scene':{
  if(next.scenes.length>=8||!label(op.title))deny('limite ou título de cena')
  const world=snapshot(op.world),scene={id:newId('scene'),document:newId('document')},anchor={id:newId('anchor'),label:'Entrada',spawn:structuredClone(world.playerSpawn??{version:1,x:0,z:7,yaw:0})}
  validateAnchor(anchor,world);next.scenes.push(scene);next.documents.push({id:scene.document,title:op.title,world,anchors:[anchor]});next.entry??=scene.id;selection=scene.id;break
 }
 case 'rename-scene':if(!label(op.title))deny('título');docFor(op.scene).title=op.title;selection=op.scene;break
 case 'replace-snapshot':{const doc=docFor(op.scene),world=snapshot(op.world);for(const a of doc.anchors)validateAnchor(a,world);doc.world=world;selection=op.scene;break}
 case 'remove-scene':{const doc=docFor(op.scene);if(uses(op.scene))deny('remova as ligações desta cena antes');if(next.entry===op.scene&&next.scenes.length>1)deny('escolha outra entrada antes');next.scenes=next.scenes.filter(s=>s.id!==op.scene);next.documents=next.documents.filter(d=>d.id!==doc.id);if(next.entry===op.scene)next.entry=null;break}
 case 'add-anchor':{const doc=docFor(op.scene);if(doc.anchors.length>=16)deny('limite de âncoras');const a={id:newId('anchor'),label:op.label,spawn:structuredClone(op.spawn)};validateAnchor(a,doc.world);doc.anchors.push(a);selection=a.id;break}
 case 'update-anchor':{const doc=docFor(op.scene),index=doc.anchors.findIndex(a=>a.id===op.anchor);if(index<0)deny('âncora ausente');const a={id:op.anchor,label:op.label,spawn:structuredClone(op.spawn)};validateAnchor(a,doc.world);doc.anchors[index]=a;selection=a.id;break}
 case 'remove-anchor':{const doc=docFor(op.scene);if(doc.anchors.length<=1||!doc.anchors.some(a=>a.id===op.anchor)||uses(op.scene,op.anchor))deny('âncora necessária ou ligada');doc.anchors=doc.anchors.filter(a=>a.id!==op.anchor);break}
 case 'add-link':{if(next.transitions.length>=32||!['continuous','discrete'].includes(op.mode))deny('ligação');const refs=[op.from,op.to];for(const ref of refs){if(!fields(ref,['scene','anchor'])||!docFor(ref.scene).anchors.some(a=>a.id===ref.anchor))deny('referência de âncora')}
  if(op.from.scene===op.to.scene||next.transitions.some(t=>t.from.scene===op.from.scene&&t.from.anchor===op.from.anchor&&t.to.scene===op.to.scene&&t.to.anchor===op.to.anchor))deny('ligação duplicada ou na mesma cena')
  const link={id:newId('link'),from:{...op.from},to:{...op.to},mode:op.mode};next.transitions.push(link);selection=link.id;break}
 case 'remove-link':if(!next.transitions.some(t=>t.id===op.link))deny('ligação ausente');next.transitions=next.transitions.filter(t=>t.id!==op.link);break
 case 'topology':if(!['sequence','graph'].includes(op.value))deny('topologia');next.topology=op.value;break
 case 'entry':docFor(op.scene);next.entry=op.scene;selection=op.scene;break
 default:deny('operação de autoria')
 }
 return {draft:next,selection}
}

// Resolve actual stored source and destination snapshots/anchors, not guessed
// filenames or a code callback. A host may preflight them; this function
// neither loads a scene nor chooses a different outgoing link implicitly.
export function resolveStudioSceneCollectionLink(raw,id){
 const {document,collection}=validateStudioSceneCollection(raw),link=collection.transition(id)
 if(!link)deny('ligação ausente')
 const endpoint=ref=>{
  const scene=collection.scene(ref.scene),doc=document.documents.find(d=>d.id===scene.document),anchor=doc.anchors.find(a=>a.id===ref.anchor)
  return Object.freeze({scene:scene.id,document:doc.id,title:doc.title,world:doc.world,anchor})
 }
 return Object.freeze({link,source:endpoint(link.from),destination:endpoint(link.to)})
}
