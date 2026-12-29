// Canonical woody surface acceleration independent of camera LOD. Each mesh
// is transient and sent only to the existing native narrow-phase query.
import {Matrix4,Triangle,Vector3,Box3} from 'three'
import {evaluateVegetationPose} from './vegetation-pose.js'
import {defineVegetationWind,vegetationWindPadding} from './vegetation.js'
const axis=[0,1,2],mid=(a,b)=>(a+b)*.5,finite=Number.isFinite,vec=p=>[p?.x,p?.y,p?.z]
const matrix=m=>m?.length===16&&Array.from(m).every(x=>finite(x)&&finite(Math.fround(x)))&&m[3]===0&&m[7]===0&&m[11]===0&&m[15]===1
function buildBVH(positions,indices,bend){
 const vertex=i=>Array.from(positions.subarray(i*3,i*3+3))
 const rows=Array.from({length:indices.length/3},(_,id)=>{const ids=Array.from(indices.subarray(id*3,id*3+3)),p=ids.map(vertex),lo=axis.map(c=>Math.min(...p.map(v=>v[c]))),hi=axis.map(c=>Math.max(...p.map(v=>v[c])));return{id,lo,hi,peak:Math.max(...ids.map(i=>bend[i])),center:lo.map((x,c)=>mid(x,hi[c]))}})
 function build(rows){const lo=axis.map(c=>Math.min(...rows.map(r=>r.lo[c]))),hi=axis.map(c=>Math.max(...rows.map(r=>r.hi[c]))),peak=Math.max(...rows.map(r=>r.peak)),node={lo,hi,peak};if(rows.length<=8){node.ids=rows.map(r=>r.id);return node}const c=[0,1,2].sort((a,b)=>(hi[b]-lo[b])-(hi[a]-lo[a]))[0];rows.sort((a,b)=>a.center[c]-b.center[c]||a.id-b.id);const n=rows.length>>1;node.children=[build(rows.slice(0,n)),build(rows.slice(n))];return node}
 return build(rows)
}
function bounds(node,combined,model,profile,radius=0){const c=node.lo.map((x,i)=>mid(x,node.hi[i])),e=node.lo.map((x,i)=>(node.hi[i]-x)*.5),pad=vegetationWindPadding(node.peak,profile),center=axis.map(i=>combined[i]*c[0]+combined[i+4]*c[1]+combined[i+8]*c[2]+combined[i+12]),ext=axis.map(i=>Math.abs(combined[i])*e[0]+Math.abs(combined[i+4])*e[1]+Math.abs(combined[i+8])*e[2]+(profile.space==='batch'?Math.abs(model[i])+Math.abs(model[i+4])+Math.abs(model[i+8]):1)*pad+radius+.001);return{lo:center.map((x,i)=>x-ext[i]),hi:center.map((x,i)=>x+ext[i])}}
function segmentOverlaps(box,a,b){let lo=0,hi=1;for(const i of axis){const d=b[i]-a[i];if(!d){if(a[i]<box.lo[i]||a[i]>box.hi[i])return false;continue}const x=(box.lo[i]-a[i])/d,y=(box.hi[i]-a[i])/d;lo=Math.max(lo,Math.min(x,y));hi=Math.min(hi,Math.max(x,y));if(lo>hi)return false}return true}
function select(node,combined,model,profile,from,to,radius,out){if(!segmentOverlaps(bounds(node,combined,model,profile,radius),from,to))return;if(node.ids)out.push(...node.ids);else for(const child of node.children)select(child,combined,model,profile,from,to,radius,out)}
function compact(positions,indices,bend,ids,snapshot,profile,instanceMatrix,modelMatrix,center){const p=[],ix=[],map=new Map();for(const face of ids)for(let k=0;k<3;k++){const id=indices[face*3+k];let i=map.get(id);if(i===undefined){i=p.length/3;map.set(id,i);const q=evaluateVegetationPose(snapshot,{position:Array.from(positions.subarray(id*3,id*3+3)),bend:bend[id],...profile,instanceMatrix,modelMatrix});p.push(...q.map((x,c)=>x-center[c]))}ix.push(i)}return{vertices:Float32Array.from(p),indices:Uint32Array.from(ix)}}
function contactClassifier(mesh,ids,faceMaterial){const unknown=Object.freeze({status:'unknown'}),EPS=.0001
 return ({center,witness,featureId,radius,localTOI})=>{
  if(!finite(localTOI)||localTOI<=1e-6||!vec(center).every(finite)||(radius&&!vec(witness).every(finite)))return unknown
  const c=new Vector3(center.x,center.y,center.z),w=radius?new Vector3(witness.x,witness.y,witness.z):c.clone()
  if(radius===0&&(!Number.isInteger(featureId)||featureId<0||featureId>=ids.length))return unknown
  const va=new Vector3(),vb=new Vector3(),vc=new Vector3(),out=new Vector3(),tri=new Triangle(va,vb,vc),rows=[];let nearest=Infinity,witnessResidual=Infinity
  for(let i=0;i<ids.length;i++){va.fromArray(mesh.vertices,3*mesh.indices[i*3]);vb.fromArray(mesh.vertices,3*mesh.indices[i*3+1]);vc.fromArray(mesh.vertices,3*mesh.indices[i*3+2]);const point=tri.closestPointToPoint(c,out),d=point.distanceTo(c);nearest=Math.min(nearest,d);rows.push({d,p:point.clone(),face:ids[i],material:faceMaterial[ids[i]]});witnessResidual=Math.min(witnessResidual,tri.closestPointToPoint(w,out).distanceTo(w))}
  if(!finite(nearest)||Math.abs(nearest-radius)>EPS||witnessResidual>EPS)return unknown
  const near=rows.filter(r=>r.d<=nearest+EPS),materials=new Set(near.map(r=>r.material));if(!near.length||materials.size!==1)return unknown
  if(new Box3().setFromPoints(near.map(r=>r.p)).getSize(out).length()>EPS||near.every(r=>r.p.distanceTo(w)>EPS))return unknown
  const material=near[0].material;if(radius===0&&faceMaterial[ids[featureId]]!==material)return unknown
  return Object.freeze({status:'surface',materialId:material==='wood'?'wood':'bark',...(material.startsWith('bark:')?{plateId:material.slice(5)}:{}),triangle:near.length===1?near[0].face:null,point:Object.freeze({x:w.x,y:w.y,z:w.z})})
 }
}
export function createPosedVegetationSurface({positions,indices,bend,faceMaterial,profile}){
 if(!positions?.length||positions.length%3||!indices?.length||indices.length%3||indices.length>30000||positions.length>90000||bend?.length!==positions.length/3||faceMaterial?.length!==indices.length/3||!Array.from(positions).every(x=>finite(Math.fround(x)))||!Array.from(indices).every(x=>Number.isInteger(x)&&x>=0&&x<bend.length)||!Array.from(bend).every(x=>finite(Math.fround(x))&&x>=0)||!Array.from(faceMaterial).every(x=>typeof x==='string'&&(x==='wood'||x.startsWith('bark:')&&x.length>5&&x.length<128)))throw TypeError('Invalid canonical woody surface')
 positions=Float32Array.from(positions);indices=Uint32Array.from(indices);bend=Float32Array.from(bend);faceMaterial=Array.from(faceMaterial);profile=defineVegetationWind(profile)
 const root=buildBVH(positions,indices,bend),all=Array.from({length:indices.length/3},(_,i)=>i)
 function describe({snapshot,instanceMatrix,modelMatrix,from,to,radius,maxFraction=1,full=false}){let a=vec(from),b=vec(to);if(!snapshot||!matrix(instanceMatrix)||!matrix(modelMatrix)||![...a,...b,radius,maxFraction].every(finite)||radius<0||radius>4||maxFraction<0||maxFraction>1||typeof full!=='boolean')throw TypeError('Invalid posed woody sweep')
  b=b.map((v,i)=>a[i]+(v-a[i])*maxFraction);const combined=new Matrix4().fromArray(modelMatrix).multiply(new Matrix4().fromArray(instanceMatrix)).elements,rootBox=bounds(root,combined,modelMatrix,profile),center=rootBox.lo.map((v,i)=>mid(v,rootBox.hi[i])),ids=full?all:[]
  if(!full)select(root,combined,modelMatrix,profile,a,b,radius,ids);if(!ids.length)return null;if(!full)ids.sort((a,b)=>a-b)
  const mesh=compact(positions,indices,bend,ids,snapshot,profile,instanceMatrix,modelMatrix,center);mesh.classify=contactClassifier(mesh,ids,faceMaterial)
  return{x:center[0],z:center[2],r:Math.max((rootBox.hi[0]-rootBox.lo[0])*.5,(rootBox.hi[2]-rootBox.lo[2])*.5),bottom:rootBox.lo[1],top:rootBox.hi[1],yaw:0,transient:true,mesh,faceIds:ids.slice(),candidateCount:ids.length}
 }
 return Object.freeze({triangleCount:all.length,describe})
}
