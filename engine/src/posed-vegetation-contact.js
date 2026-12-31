// Canonical woody surface acceleration independent of camera LOD. Each mesh
// is transient and sent only to the existing native narrow-phase query.
import {Matrix4,Triangle,Vector3,Box3} from 'three'
import {prepareVegetationPoseFrame} from './vegetation-pose.js'
import {defineVegetationWind,vegetationWindPadding} from './vegetation.js'
import {rootGroundOffset,rootGroundingCount} from './root-grounding.js'
const axis=[0,1,2],mid=(a,b)=>(a+b)*.5,finite=Number.isFinite,vec=p=>[p?.x,p?.y,p?.z]
const matrix=m=>m?.length===16&&Array.from(m).every(x=>finite(x)&&finite(Math.fround(x)))&&m[3]===0&&m[7]===0&&m[11]===0&&m[15]===1
function buildBVH(positions,indices,bend,limbFlex,profile,rootGround,rootExtra){
 const groundMask=i=>{if(!rootGround)return 0;let mask=(1<<rootGround[i*3])|(1<<rootGround[i*3+1]);if(rootExtra?.[i*4+3]>0)mask|=(1<<rootExtra[i*4])|(1<<rootExtra[i*4+1]);return mask}
 const vertex=i=>Array.from(positions.subarray(i*3,i*3+3))
 const rows=Array.from({length:indices.length/3},(_,id)=>{const ids=Array.from(indices.subarray(id*3,id*3+3)),p=ids.map(vertex),lo=axis.map(c=>Math.min(...p.map(v=>v[c]))),hi=axis.map(c=>Math.max(...p.map(v=>v[c])));return{id,lo,hi,groundMask:ids.reduce((n,i)=>n|groundMask(i),0),peak:Math.max(...ids.map(i=>bend[i])),limbPeak:limbFlex?Math.max(...ids.map(i=>limbFlex[4*i+3])):0,center:lo.map((x,c)=>mid(x,hi[c]))}})
 function build(rows){const lo=axis.map(c=>Math.min(...rows.map(r=>r.lo[c]))),hi=axis.map(c=>Math.max(...rows.map(r=>r.hi[c]))),peak=Math.max(...rows.map(r=>r.peak)),node={lo,hi,peak,groundMask:rows.reduce((n,r)=>n|r.groundMask,0),limbPeak:Math.max(...rows.map(r=>r.limbPeak))};node.center=lo.map((x,i)=>mid(x,hi[i]));node.extent=lo.map((x,i)=>(hi[i]-x)*.5);node.basePad=vegetationWindPadding(node.peak,profile,node.limbPeak);if(rows.length<=8){node.ids=rows.map(r=>r.id);return node}const c=[0,1,2].sort((a,b)=>(hi[b]-lo[b])-(hi[a]-lo[a]))[0];rows.sort((a,b)=>a.center[c]-b.center[c]||a.id-b.id);const n=rows.length>>1;node.children=[build(rows.slice(0,n)),build(rows.slice(n))];return node}
 return build(rows)
}

function worldBounds(node,frame,radius=0){
 const {combined,absolute,modelGain,removedResponse,groundFor,groundScale}=frame,c=node.center,e=node.extent,pad=node.basePad-removedResponse*node.limbPeak+frame.growthPad,groundPad=groundFor(node.groundMask),lo=[0,0,0],hi=[0,0,0]
 for(let i=0;i<3;i++){const center=combined[i]*c[0]+combined[i+4]*c[1]+combined[i+8]*c[2]+combined[i+12],extent=absolute[i]*e[0]+absolute[i+4]*e[1]+absolute[i+8]*e[2]+modelGain[i]*pad+groundPad*groundScale[i]+radius+.001;lo[i]=center-extent;hi[i]=center+extent}
 return{lo,hi}
}
function overlapsNode(node,frame,a,b,radius){
 const {combined,absolute,modelGain,removedResponse,groundFor,groundScale}=frame,c=node.center,e=node.extent,pad=node.basePad-removedResponse*node.limbPeak+frame.growthPad,groundPad=groundFor(node.groundMask);let lo=0,hi=1
 for(let i=0;i<3;i++){const center=combined[i]*c[0]+combined[i+4]*c[1]+combined[i+8]*c[2]+combined[i+12],extent=absolute[i]*e[0]+absolute[i+4]*e[1]+absolute[i+8]*e[2]+modelGain[i]*pad+groundPad*groundScale[i]+radius+.001,d=b[i]-a[i],mn=center-extent,mx=center+extent
 if(!d){if(a[i]<mn||a[i]>mx)return false;continue}const x=(mn-a[i])/d,y=(mx-a[i])/d;lo=Math.max(lo,Math.min(x,y));hi=Math.min(hi,Math.max(x,y));if(lo>hi)return false}
 return true
}
function select(node,frame,from,to,radius,out){if(!overlapsNode(node,frame,from,to,radius))return;if(node.ids)out.push(...node.ids);else for(const child of node.children)select(child,frame,from,to,radius,out)}

function compact(positions,indices,bend,limbFlex,limbGroups,limbResponses,rootGround,rootExtra,rootOffsets,ids,evaluate,center,mapping,marks,epoch){
 const vertices=new Float32Array(Math.min(positions.length,ids.length*9)),ix=new Uint32Array(ids.length*3),q=new Float64Array(3);let count=0,at=0
 for(const face of ids)for(let k=0;k<3;k++){
  const id=indices[face*3+k];let i=mapping[id]
  if(marks[id]!==epoch){i=count++;marks[id]=epoch;mapping[id]=i;const group=limbGroups?.[id]??0;evaluate(positions,id*3,bend[id],limbFlex,id*4,group?limbResponses:null,group*4,q,0,rootGroundOffset(rootGround,id*3,rootOffsets,rootExtra));vertices[i*3]=q[0]-center[0];vertices[i*3+1]=q[1]-center[1];vertices[i*3+2]=q[2]-center[2]}
  ix[at++]=i
 }
 return{vertices:vertices.subarray(0,count*3),indices:ix}
}
function contactClassifier(mesh,ids,faceMaterial,indices,limbGroups,limbFlex,consensusArticulation){const unknown=Object.freeze({status:'unknown'}),EPS=.0001
 return ({center,witness,featureId,radius,localTOI})=>{
  if(!finite(localTOI)||localTOI<=1e-6||!vec(center).every(finite)||(radius&&!vec(witness).every(finite)))return unknown
  const c=new Vector3(center.x,center.y,center.z),w=radius?new Vector3(witness.x,witness.y,witness.z):c.clone()
  if(radius===0&&(!Number.isInteger(featureId)||featureId<0||featureId>=ids.length))return unknown
  const va=new Vector3(),vb=new Vector3(),vc=new Vector3(),out=new Vector3(),tri=new Triangle(va,vb,vc),rows=[];let nearest=Infinity,witnessResidual=Infinity
  for(let i=0;i<ids.length;i++){va.fromArray(mesh.vertices,3*mesh.indices[i*3]);vb.fromArray(mesh.vertices,3*mesh.indices[i*3+1]);vc.fromArray(mesh.vertices,3*mesh.indices[i*3+2]);const point=tri.closestPointToPoint(c,out),d=point.distanceTo(c);if(!finite(d))return unknown;if(d<nearest){nearest=d;let n=0;for(const row of rows)if(row.d<=nearest+EPS)rows[n++]=row;rows.length=n}if(d<=nearest+EPS)rows.push({d,p:point.clone(),face:ids[i],local:i,material:faceMaterial[ids[i]]});witnessResidual=Math.min(witnessResidual,tri.closestPointToPoint(w,out).distanceTo(w))}
  if(!finite(nearest)||Math.abs(nearest-radius)>EPS||witnessResidual>EPS)return unknown
  const near=rows.filter(r=>r.d<=nearest+EPS),materials=new Set(near.map(r=>r.material));if(!near.length)return unknown
  const material=near[0].material,hasWitness=near.some(r=>r.p.distanceTo(w)<=EPS),exact=materials.size===1&&new Box3().setFromPoints(near.map(r=>r.p)).getSize(out).length()<=EPS&&hasWitness&&(radius!==0||faceMaterial[ids[featureId]]===material);if(!exact&&(!consensusArticulation||!hasWitness))return unknown;
  let articulation=null;if(limbGroups&&limbFlex){let group=0,lever=1,safe=true;for(const row of near){const ai=indices[row.face*3],bi=indices[row.face*3+1],ci=indices[row.face*3+2],g=limbGroups[ai];if(!g||limbGroups[bi]!==g||limbGroups[ci]!==g||group&&group!==g){safe=false;break}group=g;va.fromArray(mesh.vertices,3*mesh.indices[row.local*3]);vb.fromArray(mesh.vertices,3*mesh.indices[row.local*3+1]);vc.fromArray(mesh.vertices,3*mesh.indices[row.local*3+2]);const w=tri.getBarycoord(row.p,out);if(!w){safe=false;break}lever=Math.min(lever,Math.max(0,Math.min(1,w.x*limbFlex[ai*4+3]+w.y*limbFlex[bi*4+3]+w.z*limbFlex[ci*4+3])))}if(safe&&radius===0&&consensusArticulation){const face=ids[featureId];if(limbGroups[indices[face*3]]!==group||limbGroups[indices[face*3+1]]!==group||limbGroups[indices[face*3+2]]!==group)safe=false}if(safe&&group&&lever>1e-4)articulation=Object.freeze({group,lever})}
  // A broad native contact can identify one limb without a unique material or surface location. No witness is invented; use the minimum lever across plausible faces.
  if(!exact)return articulation?Object.freeze({status:'unknown',articulation}):unknown
  return Object.freeze({status:'surface',...(articulation?{articulation}:{}),materialId:material==='wood'?'wood':'bark',...(material.startsWith('bark:')?{plateId:material.slice(5)}:{}),triangle:near.length===1?near[0].face:null,point:Object.freeze({x:w.x,y:w.y,z:w.z})})
 }
}
export function createPosedVegetationSurface({positions,indices,bend,faceMaterial,profile,limbFlex=null,limbGroups=null,rootGround=null,rootGroundExtra=null,consensusArticulation=false}){
 if(typeof consensusArticulation!=='boolean'||!positions?.length||positions.length%3||!indices?.length||indices.length%3||indices.length>30000||positions.length>90000||bend?.length!==positions.length/3||faceMaterial?.length!==indices.length/3||!Array.from(positions).every(x=>finite(Math.fround(x)))||!Array.from(indices).every(x=>Number.isInteger(x)&&x>=0&&x<bend.length)||!Array.from(bend).every(x=>finite(Math.fround(x))&&x>=0)||!Array.from(faceMaterial).every(x=>typeof x==='string'&&(x==='wood'||x.startsWith('bark:')&&x.length>5&&x.length<128)))throw TypeError('Invalid canonical woody surface')
 positions=Float32Array.from(positions);indices=Uint32Array.from(indices);bend=Float32Array.from(bend);faceMaterial=Array.from(faceMaterial);profile=defineVegetationWind(profile)
 if(rootGroundExtra){if(!rootGround||rootGroundExtra.length!==bend.length*4)throw TypeError('Invalid native sparse root anchors');rootGroundExtra=Float32Array.from(rootGroundExtra);for(let i=0;i<rootGroundExtra.length;i+=4)if(!Number.isInteger(rootGroundExtra[i])||!Number.isInteger(rootGroundExtra[i+1])||rootGroundExtra[i]<0||rootGroundExtra[i]>21||rootGroundExtra[i+1]<0||rootGroundExtra[i+1]>21||!finite(rootGroundExtra[i+2])||rootGroundExtra[i+2]<0||rootGroundExtra[i+2]>1||!finite(rootGroundExtra[i+3])||rootGroundExtra[i+3]<0||rootGroundExtra[i+3]>1)throw TypeError('Invalid sparse root sites')}
 if(rootGround){if(profile.space!=='batch'||rootGround.length!==bend.length*3)throw TypeError('Invalid native root sites');rootGround=Float32Array.from(rootGround);for(let i=0;i<rootGround.length;i+=3)if(!Number.isInteger(rootGround[i])||!Number.isInteger(rootGround[i+1])||rootGround[i]<0||rootGround[i]>21||rootGround[i+1]<0||rootGround[i+1]>21||!finite(rootGround[i+2])||rootGround[i+2]<0||rootGround[i+2]>1)throw TypeError('Invalid native root site')}
 if(profile.limbAmplitude||profile.limbResponseMax){if(!limbFlex||limbFlex.length!==4*bend.length)throw TypeError('Missing limb pose');limbFlex=Float32Array.from(limbFlex);if(!limbFlex.every(Number.isFinite))throw TypeError('Invalid limb pose');for(let i=0;i<limbFlex.length;i+=4)if(limbFlex[i+3]<0||limbFlex[i+3]>1||Math.hypot(limbFlex[i],limbFlex[i+1],limbFlex[i+2])>20.00001)throw TypeError('Invalid limb pose')}else limbFlex=null;if(profile.limbResponseMax){if(!limbGroups||limbGroups.length!==bend.length||!Array.from(limbGroups).every(i=>Number.isInteger(i)&&i>=0&&i<32))throw TypeError('Invalid limb groups');limbGroups=Uint16Array.from(limbGroups)}else limbGroups=null;const maxGroup=limbGroups?Math.max(...limbGroups):0,root=buildBVH(positions,indices,bend,limbFlex,profile,rootGround,rootGroundExtra),all=Array.from({length:indices.length/3},(_,i)=>i)

 const mapping=new Int32Array(bend.length),marks=new Uint32Array(bend.length);let epoch=0,compacting=false
 function prepare({snapshot,instanceMatrix,modelMatrix,limbResponses=null,rootOffsets=null,crown=null}){
  const growthPad=crown?.padding??0
  if(!finite(growthPad)||growthPad<0)throw TypeError('Invalid crown extent')
  if(rootOffsets){if(!rootGround||!(rootOffsets instanceof Float32Array)||rootOffsets.length!==rootGroundingCount||!rootOffsets.every(x=>finite(x)&&Math.abs(x)<=8)||rootOffsets.slice(21).some(Boolean))throw TypeError('Invalid native root offsets');rootOffsets=rootOffsets.slice()}
  if(!snapshot||!matrix(instanceMatrix)||!matrix(modelMatrix))throw TypeError('Invalid posed woody sweep')
  instanceMatrix=Array.from(instanceMatrix);modelMatrix=Array.from(modelMatrix)
  if(limbResponses&&(!profile.limbResponseMax||!(limbResponses instanceof Float32Array)||limbResponses.length%4||limbResponses.length<4*(maxGroup+1)||!limbResponses.every(Number.isFinite)))throw TypeError('Invalid limb response values')
  let responsePeak=0;if(limbResponses){limbResponses=limbResponses.slice();for(let k=0;k<limbResponses.length;k+=4){const peak=Math.hypot(limbResponses[k],limbResponses[k+1],limbResponses[k+2]);if(peak>profile.limbResponseMax+1e-6)throw TypeError('Invalid limb response bound');responsePeak=Math.max(responsePeak,peak)}}
  if(!responsePeak)limbResponses=null
  // Each node sees only the authored sites that its triangles actually
  // use. Convex barycentric four-site pose cannot exceed their max
  // magnitudes; excluding unused anchors is exact conservative culling.
  const groundCache=new Map(),groundFor=mask=>{if(!rootOffsets||!mask||mask===(1<<21))return 0;let v=groundCache.get(mask);if(v!==undefined)return v;v=0;for(let k=0;k<rootGroundingCount;k++)if(mask&(1<<k))v=Math.max(v,Math.abs(rootOffsets[k]));groundCache.set(mask,v);return v}
  const combined=new Matrix4().fromArray(modelMatrix).multiply(new Matrix4().fromArray(instanceMatrix)).elements,absolute=combined.map(Math.abs),modelGain=axis.map(i=>profile.space==='batch'?Math.abs(modelMatrix[i])+Math.abs(modelMatrix[i+4])+Math.abs(modelMatrix[i+8]):1),frame={combined,absolute,modelGain,growthPad,removedResponse:(profile.limbResponseMax??0)-responsePeak,groundFor,groundScale:[Math.abs(modelMatrix[4]),Math.abs(modelMatrix[5]),Math.abs(modelMatrix[6])]},rootBox=worldBounds(root,frame),center=rootBox.lo.map((v,i)=>mid(v,rootBox.hi[i])),evaluate=prepareVegetationPoseFrame(snapshot,{...profile,instanceMatrix,modelMatrix,crown})
  function describe({from,to,radius,maxFraction=1,full=false}){let a=vec(from),b=vec(to);if(![...a,...b,radius,maxFraction].every(finite)||radius<0||radius>4||maxFraction<0||maxFraction>1||typeof full!=='boolean')throw TypeError('Invalid posed woody sweep')
   b=b.map((v,i)=>a[i]+(v-a[i])*maxFraction);const ids=full?all:[];if(!full)select(root,frame,a,b,radius,ids);if(!ids.length)return null;if(!full)ids.sort((a,b)=>a-b)
   if(compacting)throw Error('Reentrant canonical pose');compacting=true;let mesh;try{epoch=(epoch+1)>>>0;if(!epoch){marks.fill(0);epoch=1}mesh=compact(positions,indices,bend,limbFlex,limbGroups,limbResponses,rootGround,rootGroundExtra,rootOffsets,ids,evaluate,center,mapping,marks,epoch)}finally{compacting=false}
   mesh.classify=contactClassifier(mesh,ids,faceMaterial,indices,limbGroups,limbFlex,consensusArticulation)
   return{x:center[0],z:center[2],r:Math.max((rootBox.hi[0]-rootBox.lo[0])*.5,(rootBox.hi[2]-rootBox.lo[2])*.5),bottom:rootBox.lo[1],top:rootBox.hi[1],yaw:0,transient:true,mesh,faceIds:ids.slice(),candidateCount:ids.length}
  }
  // Presentation-only nearest query over the SAME posed canonical BVH,
  // no new native body or substitute collision mesh. AABB distances are
  // conservative under all existing wind, branch and terrain bounds.
  function nearest(point,maxDistance=4,{full=false,faceEnd=all.length}={}){
   const xyz=vec(point);if(!xyz.every(finite)||!finite(maxDistance)||maxDistance<=0||maxDistance>16||typeof full!=='boolean'||!Number.isInteger(faceEnd)||faceEnd<=0||faceEnd>all.length)throw TypeError('Invalid surface nearest query')
   const p=new Vector3(...xyz),a=new Vector3(),b=new Vector3(),c=new Vector3(),out=new Vector3(),tri=new Triangle(a,b,c),q=new Float64Array(3),best=new Vector3();let best2=maxDistance*maxDistance,face=-1,visited=0
   const vertex=(i,v)=>{const group=limbGroups?.[i]??0;evaluate(positions,i*3,bend[i],limbFlex,i*4,group?limbResponses:null,group*4,q,0,rootGroundOffset(rootGround,i*3,rootOffsets,rootGroundExtra));v.fromArray(q)}
   function check(k){if(k>=faceEnd)return;visited++;vertex(indices[k*3],a);vertex(indices[k*3+1],b);vertex(indices[k*3+2],c);tri.closestPointToPoint(p,out);const d=out.distanceToSquared(p);if(d<best2||d===best2&&(face<0||k<face)){best2=d;face=k;best.copy(out)}}
   function lower(node){const box=worldBounds(node,frame);return xyz.reduce((sum,x,i)=>{const d=x<box.lo[i]?box.lo[i]-x:x>box.hi[i]?x-box.hi[i]:0;return sum+d*d},0)}
   function traverse(node,bound){if(bound>best2)return;if(node.ids){for(const k of node.ids)check(k);return}const [x,y]=node.children,dx=lower(x),dy=lower(y);if(dx<=dy){traverse(x,dx);traverse(y,dy)}else{traverse(y,dy);traverse(x,dx)}}
   if(full)for(const k of all)check(k);else traverse(root,lower(root))
   return face<0?null:Object.freeze({distance:Math.sqrt(best2),face,point:Object.freeze({x:best.x,y:best.y,z:best.z}),visited})
  }
  return Object.freeze({describe,nearest})
 }
 function describe(q){return prepare(q).describe(q)}
 return Object.freeze({triangleCount:all.length,prepare,describe})
}
