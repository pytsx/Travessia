// Visual-only continuation of a native river corridor beyond its render extent.
// No gameplay heightfield, collider, world stream, second water shader or
// reflection target. App chooses dimensions and the same authored materials.
import * as T from 'three'
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
const finite=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
export function riverContinuationProfile(value){
 if(!value||Object.keys(value).some(k=>!['version','length','columns','waterColumns','bend'].includes(k))||value.version!==1||!finite(value.length,12,96)||!Number.isInteger(value.columns)||!finite(value.columns,8,48)||!Number.isInteger(value.waterColumns)||!finite(value.waterColumns,value.columns+1,64)||!Array.isArray(value.bend)||value.bend.length!==2||!finite(value.bend[0],-32,32)||!finite(value.bend[1],-32,32))throw new RangeError('Invalid river visual continuation')
 return Object.freeze({...value,bend:Object.freeze([...value.bend])})
}
export function riverContinuation(field,input){
 const recipe=riverContinuationProfile(input)
 if(!field?.spec?.valley||!['river','radius','surface','bed','visualSample'].every(key=>typeof field[key]==='function')||!Number.isInteger(field.resolution)||!finite(field.step,.1,4))throw new TypeError('Expected native river-valley presentation field')
 const extent=field.step*field.resolution/2
 if(!finite(extent,8,256)||recipe.length+extent>352)throw new RangeError('Unsupported river visual extent')
 const offset=x=>Math.abs(x)<=extent?0:recipe.bend[x<0?0:1]*ease((Math.abs(x)-extent)/recipe.length)
 const river=x=>field.river(x)+offset(x)
 function bed(x,z){
  if(Math.abs(x)<=extent)return field.bed(x,z)
  const edge=Math.sign(x)*extent,travel=Math.abs(x)-extent,source=field.visualSample(x,z-offset(x))
  // Match the sampled native terrain boundary exactly; analytic detail
  // becomes authoritative only for the presentation in the next few metres.
  return field.bed(edge,z)*(1-ease(travel/3))+source*ease(travel/3)
 }
 return Object.freeze({recipe,extent,river,bed,offset,limit:extent+recipe.length})
}

// Attach exactly one coarse strip to each x side. Every native edge vertex is
// reused in position/normal/UV/color, with no T junction along the shared seam.
export function riverContinuationLand(native,profile,maskAt){
 const {recipe,extent,bed}=profile,src=native.attributes,rows=Math.round(Math.sqrt(src.position.count))-1
 if(src.position.count!==(rows+1)**2||rows<1||rows>512||!src.normal||!src.uv||!src.color||typeof maskAt!=='function')throw new TypeError('Expected native square terrain geometry and mask port')
 const outputs=[],sample=[0,1,1],cols=recipe.columns
 for(const sign of [-1,1]){
  const p=[],uv=[],color=[],indices=[],edgeRefs=[],deposit=src.terrainDepositWeight?new Uint8Array((rows+1)*(cols+1)):null
  for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){
   const edgeK=sign<0?cols:0,edgeId=j*(rows+1)+(sign<0?0:rows),z=src.position.getZ(edgeId)
   const x=sign<0?-extent-recipe.length*(1-k/cols):extent+recipe.length*k/cols
   if(k===edgeK){p.push(src.position.getX(edgeId),src.position.getY(edgeId),z);uv.push(src.uv.getX(edgeId),src.uv.getY(edgeId));color.push(src.color.getX(edgeId),src.color.getY(edgeId),src.color.getZ(edgeId));edgeRefs.push([j*(cols+1)+k,edgeId]);if(deposit)deposit[j*(cols+1)+k]=src.terrainDepositWeight.array[edgeId]}
   else{p.push(x,bed(x,z),z);const adj=edgeId+(sign<0?1:-1),delta=src.position.getX(adj)-src.position.getX(edgeId),scale=(src.uv.getX(adj)-src.uv.getX(edgeId))/delta;uv.push(src.uv.getX(edgeId)+(x-src.position.getX(edgeId))*scale,src.uv.getY(edgeId));color.push(0,1,1)}
  }
  for(let j=0;j<rows;j++)for(let k=0;k<cols;k++){const a=j*(cols+1)+k,b=a+1,c=a+cols+1,d=c+1;indices.push(a,c,b,c,d,b)}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals()
  const n=geo.attributes.normal
  for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){const id=j*(cols+1)+k,edgeK=sign<0?cols:0;if(k===edgeK)continue;maskAt(p[id*3],p[id*3+2],n.getY(id),sample,id);color[id*3]=sample[0];color[id*3+1]=sample[1];color[id*3+2]=sample[2]}
  for(const [i,j] of edgeRefs)n.setXYZ(i,src.normal.getX(j),src.normal.getY(j),src.normal.getZ(j))
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3));if(deposit)geo.setAttribute('terrainDepositWeight',new T.BufferAttribute(deposit,1,true));geo.computeBoundingBox();geo.computeBoundingSphere();outputs.push(geo)
 }
 return outputs
}

// New columns on both sides of the same native water grid. Copy the central
// positions, depths and UVs bit-for-bit. The existing waterSurface receives
// one geometry and owns its sole reflection/animation/lifecycle.
export function riverContinuationWater(native,field,profile,{columns,rows,bankPadding=1.9}){
 const src=native.attributes
 if(!Number.isInteger(columns)||!Number.isInteger(rows)||columns<1||rows<1||src.position.count!==(columns+1)*(rows+1)||!src.depth||native.index?.count!==columns*rows*6||!finite(bankPadding,.25,4))throw new TypeError('Expected native indexed water grid')
 return expandRiverWater(field,profile,{columns,rows,bankPadding,startX:src.position.getX(0),endX:src.position.getX(columns),
  center(pos,uv,depth,id,j,k){const old=j*(columns+1)+k;pos.setXYZ(id,src.position.getX(old),src.position.getY(old),src.position.getZ(old));depth[id]=src.depth.getX(old);uv.setXY(id,src.uv.getX(old),src.uv.getY(old))}})
}

// The immutable native valley field is pure for a given coordinate. Build
// the same extended grid directly, without allocating the intermediate
// native PlaneGeometry that the campaign immediately discarded. Preserve
// the native Float32 grid samples before scaling, as Three.PlaneGeometry(1,1)
// did, and its central UVs; depth uses the original double-precision inputs.
export function riverContinuationNativeWater(field,profile,{columns,rows,span,bankPadding=1.9}){
 if(!field?.spec?.valley||!['river','radius','surface','bed'].every(k=>typeof field[k]==='function')||!Number.isInteger(columns)||!Number.isInteger(rows)||columns<1||columns>512||rows<1||rows>96||(columns+1)*(rows+1)>50000||!finite(span,1,Math.min(512,2*profile?.extent))||!finite(bankPadding,.25,4))throw new TypeError('Expected native water grid')
 const xs=new Float64Array(columns+1),rivers=new Float64Array(columns+1),radii=new Float64Array(columns+1),surfaces=new Float64Array(columns+1)
 const dx=1/columns,dz=1/rows
 for(let k=0;k<=columns;k++){const x=xs[k]=Math.fround(k*dx-.5)*span;rivers[k]=field.river(x);radii[k]=field.radius(x)+bankPadding;surfaces[k]=field.surface(x)}
 return expandRiverWater(field,profile,{columns,rows,bankPadding,startX:Math.fround(xs[0]),endX:Math.fround(xs[columns]),cacheColumns:true,
  center(pos,uv,depth,id,j,k){
   const x=xs[k],z=rivers[k]-Math.fround(-(j*dz-.5))*radii[k]*2,h=surfaces[k]
   pos.setXYZ(id,x,h,z);depth[id]=Math.max(0,h-field.bed(x,z));uv.setXY(id,k/columns,1-j/rows)
  }})
}
function expandRiverWater(field,profile,{columns,rows,bankPadding,startX,endX,cacheColumns=false,center}){
 const {recipe,extent,river,bed}=profile,extra=recipe.waterColumns,width=columns+extra*2,gap=extra-recipe.columns
 if(!(startX<0&&endX>0&&startX>=-extent&&endX<=extent))throw new RangeError('Native water must end inside terrain extent')
 // The supported central span can end on (or round onto) the native
 // edge. A zero-width gap must not emit repeated X columns. Reallocate
 // those same extra columns beyond the edge, preserving the entire center.
 const collapsed=(begin,edge)=>{
  let previous=Math.fround(begin)
  for(let i=1;i<=gap;i++){const next=Math.fround(begin+(edge-begin)*i/gap);if(next===previous)return true;previous=next}
  return false
 }
 const collapsedWest=collapsed(startX,-extent),collapsedEast=collapsed(endX,extent)
 function sampleX(middle){
  const sign=middle<0?-1:1,q=middle<0?-middle:middle-columns,edge=sign*extent,begin=sign<0?startX:endX
  if(sign<0?collapsedWest:collapsedEast)return edge+sign*recipe.length*q/extra
  return q<=gap?begin+(edge-begin)*q/gap:edge+sign*recipe.length*(q-gap)/recipe.columns
 }
 // Only the explicitly pure native-field adapter caches column samples;
 // the general supplied-geometry API retains its original callback behavior.
 const columnsData=cacheColumns?new Array(width+1):null
 if(columnsData)for(let k=0;k<=width;k++){const m=k-extra;if(m>=0&&m<=columns)continue;const x=sampleX(m);columnsData[k]=[x,river(x),field.radius(x)+bankPadding,field.surface(x)]}
 const geo=new T.PlaneGeometry(1,1,width,rows),pos=geo.attributes.position,uv=geo.attributes.uv,depth=new Float32Array(pos.count)
 // The continuation land covers the same transverse native extent. No
 // water may be generated outside that footprint, even with zero depth:
 // the material can still draw an opaque surface wherever no land exists.
 const edgeTolerance=Math.max(1e-6,extent*2**-23)
 try{
  for(let j=0;j<=rows;j++)for(let k=0;k<=width;k++){
   const id=j*(width+1)+k,middle=k-extra,central=middle>=0&&middle<=columns
   if(central)center(pos,uv,depth,id,j,middle)
   else{
    const c=columnsData?.[k],x=c?c[0]:sampleX(middle),z=(c?c[1]:river(x))+(j/rows*2-1)*(c?c[2]:field.radius(x)+bankPadding),y=c?c[3]:field.surface(x)
    pos.setXYZ(id,x,y,z);depth[id]=Math.max(0,y-bed(x,z))
   }
   const a=id*3,b=id*2,x=pos.array[a],z=pos.array[a+2]
   if(!Number.isFinite(x)||!Number.isFinite(pos.array[a+1])||!Number.isFinite(z)||
    !Number.isFinite(depth[id])||depth[id]<0||!Number.isFinite(uv.array[b])||!Number.isFinite(uv.array[b+1]))
    throw new RangeError('Nonfinite river continuation geometry')
   if(Math.abs(z)>extent+edgeTolerance||(central&&Math.abs(x)>extent+edgeTolerance))
    throw new RangeError('River continuation leaves native terrain width')
  }
  geo.setAttribute('depth',new T.BufferAttribute(depth,1));geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere()
  return {geometry:geo,grid:{columns:width,rows,padding:.25}}
 }catch(error){geo.dispose();throw error}
}

// Existing decorative silhouette (not a collision obstacle). Keep its authored
// x/height/count, clear the winding channel across the entire footprint, and
// seat in the actual presentation terrain. No changes to gameplay props.
export function riverFlankSilhouette(field,profile,{x,z,halfX,halfZ,clearance=1.25}){
 if(![x,z,halfX,halfZ,clearance].every(Number.isFinite)||!finite(halfX,.1,12)||!finite(halfZ,.1,12)||!finite(clearance,0,6)||Math.abs(x)+halfX>profile.limit)throw new RangeError('Invalid river silhouette')
 let low=Infinity,high=-Infinity
 for(let i=0;i<=12;i++){const u=x-halfX+2*halfX*i/12,river=profile.river(u),radius=field.radius(u)+clearance;low=Math.min(low,river-radius);high=Math.max(high,river+radius)}
 low-=halfZ;high+=halfZ
 const flank=z<profile.river(x)?-1:1
 const side=flank<0?Math.min(z,low):Math.max(z,high)
 // Bury the lower part of the rock even where the native canyon slopes.
 let seat=Infinity
 for(const dx of [-halfX,0,halfX])for(const dz of [-halfZ,0,halfZ])seat=Math.min(seat,profile.bed(x+dx,side+dz))
 return {x,z:side,y:seat-2.5,relocated:side!==z}
}
