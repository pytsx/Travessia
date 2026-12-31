// Habitat query over the resident navigation triangles. This is a read-only
// observation from above. It never supplies walking height or edits an SDF.
// The sparse bins contain only face offsets into the host's revision.
export function exposedSurface({positions:p,indices,revision},extent){
 if(!(p instanceof Float32Array)||!(indices instanceof Uint32Array)||indices.length%3||p.length%3||
    !Number.isFinite(extent)||extent<=0)throw TypeError('Invalid exposed surface')
 const n=Math.min(96,Math.ceil(2*extent)),bin=v=>Math.max(0,Math.min(n-1,Math.floor((v+extent)*n/(2*extent))))
 const bins=Array.from({length:n*n},()=>[])
 for(let i=0;i<indices.length;i+=3){
  const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
  const x0=bin(Math.min(p[a],p[b],p[c])),x1=bin(Math.max(p[a],p[b],p[c]))
  const z0=bin(Math.min(p[a+2],p[b+2],p[c+2])),z1=bin(Math.max(p[a+2],p[b+2],p[c+2]))
  for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++)bins[j*n+k].push(i)
 }
 function top(x,z){
  let best=-Infinity
  for(const i of bins[bin(z)*n+bin(x)]){
   const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
   const ux=p[b]-p[a],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vz=p[c+2]-p[a+2]
   const cross=ux*vz-uz*vx
   if(cross>=-1e-10)continue // only upward-facing triangles
   const u=((x-p[a])*vz-(z-p[a+2])*vx)/cross
   const v=((z-p[a+2])*ux-(x-p[a])*uz)/cross
   if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)
    best=Math.max(best,p[a+1]+(p[b+1]-p[a+1])*u+(p[c+1]-p[a+1])*v)
  }
  return best
 }
 const clamp=v=>Math.max(-extent,Math.min(extent,v))
 return {revision,hasSurface:(x,z)=>Number.isFinite(top(x,z)),
  height(x,z){const y=top(clamp(x),clamp(z));return Number.isFinite(y)?y:0}}
}
