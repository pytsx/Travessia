// Existing flora and torch batches consume exactly the same resident native
// prop lease. Ground cover without verified support is deliberately omitted.
import * as T from '@travessia/engine/three'
import {authoredTorchPresentation,createAuthoredTorchLight,authoredTorchIntensity} from './torch-presentation.js'
export function residentPropVisuals(proof){const byPosition=new Map(proof.objects.map(o=>[o.x+','+o.z,o]));let rows=new Map(),revision=0,cache=new WeakMap()
 const position=(kind,x,y,z)=>{const p=proof.transform.toVoxel([x,y,z]),o=byPosition.get(p[0]+','+p[2]);return o&&((kind==='wood'&&o.kind==='tree')||(kind==='stone'&&o.kind==='rock'))?p:null}
 return {position,padding:2,get revision(){return revision},sync(anchored){const next=new Map(anchored.map(o=>[o.id,o]));if(next.size!==anchored.length||anchored.some(o=>!proof.objects.some(p=>p.id===o.id&&p.x===o.x&&p.z===o.z&&o.delta===o.y-p.y)||!Number.isFinite(o.delta)||Math.abs(o.delta)>2))throw Error('Invalid original prop lease');if([...next].some(([id,o])=>rows.get(id)?.y!==o.y)||next.size!==rows.size){rows=next;cache=new WeakMap();revision++}},resolve(descriptor){const o=byPosition.get(descriptor.x+','+descriptor.z),live=rows.get(o?.id);if(!live)return null;let result=cache.get(descriptor);if(!result){const m=descriptor.m.clone(),bounds=descriptor.bounds.clone();m.elements[13]+=live.delta;bounds.center.y+=live.delta;result={...descriptor,m,bounds};cache.set(descriptor,result)}return result}}
}
export function mountTorchLeases({scene,art,proof,mountAuthoredTorch,braziers,registerOpticalObject,dark,brass}){const flame='#ff6f1c',rows=[],fires=[],matrix=new T.Matrix4(),presentation=authoredTorchPresentation()
 for(const o of proof.objects.filter(o=>o.kind==='torch')){const root=new T.Group();root.position.set(o.x,o.y,o.z);root.rotation.y=o.spin;scene.add(root);mountAuthoredTorch({scene,a:art,p:root,o,dark,torchBrass:brass,flame,fires,presentation});registerOpticalObject(scene,root,{id:o.id,object:o,batched:true});art.instance(root);const f=fires.at(-1),light=createAuthoredTorchLight(flame,presentation);scene.add(light);rows.push({o,root,f,light})}
 const update=braziers(scene,fires,flame),mesh=update.mesh
 function sync(anchored){const by=new Map(anchored.map(o=>[o.id,o]));let count=0;for(const r of rows){const a=by.get(r.o.id);r.root.visible=r.f.halo.visible=r.light.visible=!!a;if(!a){r.light.intensity=0;continue}r.root.position.y=a.y;r.root.updateMatrixWorld(true);r.f.halo.position.set(a.x,a.y+2.34,a.z);r.light.position.set(a.x,a.y+2.2,a.z);r.light.intensity=authoredTorchIntensity(13,presentation);mesh.setMatrixAt(count++,matrix.makeTranslation(a.x,a.y+2.2-.26,a.z))}mesh.count=count;mesh.visible=count>0;mesh.instanceMatrix.needsUpdate=true}
 sync([]);return {sync,rows,mesh,update}
}
