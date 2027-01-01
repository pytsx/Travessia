// Neutral opt-in adapter for the existing river-valley field. The native field
// owns all height, waves, drift, pace and submerged semantics. No game imports.
import * as T from 'three'
import {waterSurface} from './water.js'

const finite=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max
const rgb=n=>Number.isInteger(n)&&finite(n,0,0xffffff)
export const defaultRiverCrossing=Object.freeze({version:1,columns:396,rows:48,edgeInset:3,bankPadding:1.9,roughness:.31,deep:0x08373d,shallow:0x61948e,stone:0x534646,alternate:0x635345,trim:0x38251f,metal:0xba8951})
export function validateRiverCrossing(recipe){
 if(recipe===undefined)return undefined
 const d=defaultRiverCrossing
 if(!recipe||typeof recipe!=='object'||Array.isArray(recipe)||Object.keys(recipe).length!==Object.keys(d).length||Object.keys(recipe).some(k=>!Object.hasOwn(d,k))||recipe.version!==1||!Number.isInteger(recipe.columns)||!finite(recipe.columns,24,512)||!Number.isInteger(recipe.rows)||!finite(recipe.rows,12,96)||(recipe.columns+1)*(recipe.rows+1)>50000||!finite(recipe.edgeInset,0,12)||!finite(recipe.bankPadding,.25,4)||!finite(recipe.roughness,.09,1)||!['deep','shallow','stone','alternate','trim','metal'].every(k=>rgb(recipe[k])))throw new RangeError('Invalid river crossing recipe')
 return {...recipe}
}
function nativeField(field){
 if(!field?.spec?.valley||!field.spec.water||!['river','radius','surface','bed','height','bridge','deck','submerged','drift','pace'].every(k=>typeof field[k]==='function')||!finite(field.crossing,-field.bounds?.z+8,field.bounds?.z-8)||!finite(field.step,.1,4)||!Number.isInteger(field.resolution)||!field.swell?.coefficients||!Array.isArray(field.current))throw new TypeError('Expected native river valley field')
 // Native riverValley geometry is fixed v1 (2.05m half width, 8m half
 // span, 0.35m side stairs). Reject incompatible ports rather than silently
 // create a different visible bridge over the authoritative support.
 const z=field.crossing
 if(!field.bridge(2.05,z)||field.bridge(2.051,z)||!field.bridge(0,z+8)||field.bridge(0,z+8.001)||Math.abs(field.height(0,z)-field.deck(z))>1e-8)throw new RangeError('Unsupported river-valley crossing geometry')
 return field
}
// Optional domain clipping on the actual sampled bed. Clip triangles,
// not individual rows: a clamped grid would collapse faces or invent a
// wall at the side of the terrain. Existing inside vertices retain their
// native depth/UV/position; cut vertices are anchored to the same field.
// The existing waterSurface accepts a non-grid geometry without another
// material, reflection target, hydraulic solver or physical support.
function clipWaterWidth(source,f,limit){
 const {position:p,uv,depth}=source.attributes,idx=source.index,rows=new Array(p.count)
 const positions=[],uvs=[],depths=[],indices=[],table=new Map()
 const vertex=i=>rows[i]??(rows[i]={key:'v'+i,x:p.getX(i),y:p.getY(i),z:p.getZ(i),u:uv.getX(i),v:uv.getY(i),depth:depth.getX(i)})
 function cut(a,b,edge){
  if(a.z===edge)return a
  if(b.z===edge)return b
  // A shared native edge must produce the same float32 vertex in either
  // traversal direction, including on the two original triangle diagonals.
  if(a.key>b.key)[a,b]=[b,a]
  const t=(edge-a.z)/(b.z-a.z),x=a.x+(b.x-a.x)*t,z=edge,y=f.surface(x),bed=f.bed(x,z)
  if(![x,y,z,bed].every(Number.isFinite))throw RangeError('Nonfinite river boundary')
  return {key:'e'+edge+':'+a.key+':'+b.key,x,y,z,u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t,depth:Math.max(0,y-bed)}
 }
 function clip(poly,edge,positive){
  const out=[]
  for(let i=0;i<poly.length;i++){
   const a=poly[i],b=poly[(i+1)%poly.length],da=(a.z-edge)*(positive?1:-1),db=(b.z-edge)*(positive?1:-1)
   if(da>=0)out.push(a)
   if((da>=0)!==(db>=0))out.push(cut(a,b,edge))
  }
  return out
 }
 function add(v){
  let i=table.get(v.key)
  if(i===undefined){i=table.size;table.set(v.key,i);positions.push(v.x,v.y,v.z);uvs.push(v.u,v.v);depths.push(v.depth)}
  return i
 }
 for(let i=0;i<idx.count;i+=3){
  const poly=clip(clip([vertex(idx.getX(i)),vertex(idx.getX(i+1)),vertex(idx.getX(i+2))],-limit,true),limit,false)
  for(let j=1;j+1<poly.length;j++){
   const a=poly[0],b=poly[j],c=poly[j+1],x=Math.fround(a.x),z=Math.fround(a.z)
   const area=(Math.fround(b.x)-x)*(Math.fround(c.z)-z)-(Math.fround(c.x)-x)*(Math.fround(b.z)-z)
   if(area===0)continue
   indices.push(add(a),add(b),add(c))
  }
 }
 if(!indices.length)throw RangeError('No water surface inside native terrain')
 const geo=new T.BufferGeometry()
 try{
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  geo.setAttribute('depth',new T.Float32BufferAttribute(depths,1));geo.setIndex(indices);geo.computeVertexNormals()
  return geo
 }catch(error){geo.dispose();throw error}
}
export function riverSurfaceGeometry(field,recipe,{surfaceDomain='legacy'}={}){
 const f=nativeField(field),d=validateRiverCrossing(recipe),physicalExtent=f.step*f.resolution/2,extent=physicalExtent-d.edgeInset
 if(!['legacy','native-terrain-v1'].includes(surfaceDomain))throw new RangeError('Unsupported river surface domain')
 if(!(extent>0&&extent<=256))throw new RangeError('Invalid river visual bounds')
 const geometry=new T.PlaneGeometry(1,1,d.columns,d.rows),p=geometry.attributes.position,depth=new Float32Array(p.count)
 const clipping=surfaceDomain==='native-terrain-v1'
 let outside=false
 try{
  for(let i=0;i<p.count;i++){
   const x=p.getX(i)*2*extent,center=f.river(x),radius=f.radius(x),width=radius+d.bankPadding
   if(clipping&&!(radius>0&&width>0))throw new RangeError('Native river width is not positive')
   const z=center-p.getY(i)*2*width,h=f.surface(x),bed=f.bed(x,z)
   if(![x,z,h,bed].every(Number.isFinite))throw new RangeError('Nonfinite river geometry')
   p.setXYZ(i,x,h,z);depth[i]=Math.max(0,h-bed)
   if(clipping&&Math.abs(p.getZ(i))>physicalExtent)outside=true
  }
  geometry.setAttribute('depth',new T.BufferAttribute(depth,1))
  const slope=(f.surface(extent)-f.surface(-extent))/(2*extent),normal=new T.Vector3(-slope,1,0).normalize(),plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,new T.Vector3(0,f.surface(0),0))
  if(clipping&&outside){
   const clipped=clipWaterWidth(geometry,f,physicalExtent);geometry.dispose()
   return {geometry:clipped,plane,extent}
  }
  geometry.computeVertexNormals()
  return {geometry,plane,grid:{columns:d.columns,rows:d.rows,padding:.25},extent}
 }catch(error){geometry.dispose();throw error}
}
// Shared dimensions match the generic riverValleySteps support, not a game
// preset. A descriptor is data only; only actual mounted visible geometry
// and the host's synchronous native physics activation enable the deck.
export function crossingGeometryPlan(field){
 const f=nativeField(field),strips=[],stairs=[],trim=[],posts=[],beams=[]
 for(let j=0;j<32;j++){
  const z=f.crossing-7.75+j*.5,deck=f.deck(z),pitch=Math.atan((f.deck(z-.25)-f.deck(z+.25))*2)
  strips.push({x:0,y:deck-.19,z,width:4.15,height:.38,length:.493,pitch,material:j%3?'stone':'alternate',support:deck})
  for(let k=0;k<8;k++){
   const cap=deck-1.99*(k+.5)/8
   stairs.push({x:0,y:cap-.21,z,width:4.1+.7*(k+1),height:.42,length:.497,pitch,material:k%2?'stone':'alternate',support:cap,step:k})
  }
  for(const side of [-1,1]){
   const x=side*2
   trim.push({x,y:deck+.065,z,width:.18,height:.16,length:.51,pitch,material:'trim'})
   if(j%6===0){posts.push({x,y:deck-1.02,z,radius:.19,height:3.33,material:'stone'},{x,y:deck+.59,z,radius:.22,height:.079,material:'metal'})}
  }
 }
 for(const x of [-1.78,1.78])for(let k=-6;k<6;k+=3)for(const end of [k,k+3])beams.push({from:[x,-.34,f.crossing+end],to:[x,f.deck(f.crossing+k+1.5)-.27,f.crossing+k+1.5],radius:.112,material:'stone'})
 return {strips,stairs,trim,posts,beams,span:[f.crossing-8,f.crossing+8],halfWidth:2.05}
}
// Render and collision share exactly these transformed deck/tread boxes.
// Host can register this native trimesh together with the bed mesh on the
// existing streamedTerrain KCC port (no new physics world implementation).
export function crossingCollisionMesh(plan){
 const poses=[...plan.strips,...plan.stairs],unit=new T.BoxGeometry(1,1,1),pos=unit.attributes.position,idx=unit.index
 const vertices=new Float32Array(poses.length*pos.count*3),indices=new Uint32Array(poses.length*idx.count),axis=new T.Vector3(1,0,0),q=new T.Quaternion(),matrix=new T.Matrix4(),v=new T.Vector3()
 for(let i=0;i<poses.length;i++){
  const d=poses[i];matrix.compose(new T.Vector3(d.x,d.y,d.z),q.setFromAxisAngle(axis,d.pitch),new T.Vector3(d.width,d.height,d.length))
  for(let k=0;k<pos.count;k++){v.fromBufferAttribute(pos,k).applyMatrix4(matrix).toArray(vertices,(i*pos.count+k)*3)}
  for(let k=0;k<idx.count;k++)indices[i*idx.count+k]=i*pos.count+idx.getX(k)
 }
 unit.dispose();return {vertices,indices}
}
function bridgeGroup(plan,materials){
 const group=new T.Group();group.name='River crossing';const box=new T.BoxGeometry(1,1,1),rod=new T.CylinderGeometry(1,1,1,12),slots=new Map(),up=new T.Vector3(0,1,0),matrix=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(),axis=new T.Vector3(1,0,0)
 const add=(geometry,material,position,rotation,scale)=>{const key=geometry.uuid+material;let item=slots.get(key);if(!item){item={geometry,material,matrices:[]};slots.set(key,item)};item.matrices.push(matrix.compose(position,rotation,scale).clone())}
 for(const d of [...plan.strips,...plan.stairs,...plan.trim])add(box,d.material,p.set(d.x,d.y,d.z),q.setFromAxisAngle(axis,d.pitch),s.set(d.width,d.height,d.length))
 for(const d of plan.posts)add(rod,d.material,p.set(d.x,d.y,d.z),q.identity(),s.set(d.radius,d.height,d.radius))
 for(const d of plan.beams){const v=new T.Vector3(...d.from),delta=new T.Vector3(...d.to).sub(v),height=delta.length();add(rod,d.material,v.addScaledVector(delta,.5),q.setFromUnitVectors(up,delta.normalize()),s.set(d.radius,height,d.radius))}
 for(const item of slots.values()){const mesh=new T.InstancedMesh(item.geometry,materials[item.material],item.matrices.length);item.matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.crossingSupport=item.geometry===box&&['stone','alternate'].includes(item.material);mesh.computeBoundingBox();mesh.computeBoundingSphere();group.add(mesh)}
 return {group,dispose(){group.removeFromParent();box.dispose();rod.dispose();for(const child of group.children)child.dispose();group.clear()}}
}
// Atomic host lifetime: actual river renderer + visible matching crossing
// mounted first; native physics/nav ports activate only then, and release
// before any visible support is removed. Undefined recipe leaves old bed-only
// host unchanged. A host must not use field.height if activation failed.
// Caller owns sky/texture/overridden materials; adapter owns created objects.
export function mountRiverCrossing(scene,field,recipe,{sky,ripples,materials,activatePhysics,surfaceDomain='legacy'}={}){
 if(recipe===undefined)return undefined
 const f=nativeField(field),d=validateRiverCrossing(recipe)
 if(!scene?.isScene||typeof activatePhysics!=='function')throw new TypeError('Native river crossing requires scene and synchronous physical host')
 const names=['stone','alternate','trim','metal'],owned=[]
 if(materials&&names.some(k=>!materials[k]?.isMaterial))throw new TypeError('Invalid crossing materials')
 const palette=materials??Object.fromEntries(names.map(k=>{const m=new T.MeshStandardMaterial({color:d[k],roughness:k==='metal'?.38:.92,metalness:k==='metal'?.7:0});owned.push(m);return [k,m]}))
 let bridge,river,release,surface,active=false
 const cleanup=()=>{river?.dispose();bridge?.dispose();for(const m of owned)m.dispose()}
 try{
  const plan=crossingGeometryPlan(f),collision=crossingCollisionMesh(plan);bridge=bridgeGroup(plan,palette);scene.add(bridge.group)
  surface=riverSurfaceGeometry(f,d,{surfaceDomain})
  river=waterSurface(scene,{...surface,sky,ripples,deep:d.deep,shallow:d.shallow,roughness:f.frozen ? .18 : d.roughness,field:f.swell,frozen:f.frozen,current:f.current})
  // Host receives the same field functions plus triangle indices generated
  // from the actual visual support boxes. Its release must dispose KCC/nav.
  release=activatePhysics(f,{bridge:bridge.group,water:river.mesh,plan,collision})
  if(typeof release!=='function')throw new TypeError('Physical activation must return synchronous release')
  active=true
  return {get active(){return active},plan,water:river,field:f,cull(camera){if(active)river.cull(camera)},update(time,contacts=[]){if(active)river.update(time,null,contacts)},dispose(){if(!active)return;release();active=false;cleanup()}}
 }catch(error){if(typeof release==='function')release();if(surface&&!river)surface.geometry.dispose();cleanup();throw error}
}
