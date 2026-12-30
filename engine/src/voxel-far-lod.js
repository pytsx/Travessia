// Bounded visual-only reduction of committed voxel triangles. Never collision/nav.
export const voxelFarBudget=Object.freeze({maxWorldChunks:72,maxTriangles:40000,maxBytes:4*1024*1024,tilesPerPresentation:1})
const key3=p=>p.join(','),edgeKey=(a,b)=>a<b?a+','+b:b+','+a
const norm=(a,b,c)=>{const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export function reduceVoxelFarMesh(data,{min,max,cellSize}){
 if(!Array.isArray(min)||!Array.isArray(max)||min.length!==3||max.length!==3||!Number.isFinite(cellSize)||cellSize<=0||min.some((n,i)=>!Number.isFinite(n)||!Number.isFinite(max[i])||n>=max[i]))throw RangeError('Invalid far tile bounds')
 if(!data?.vertices||!data.normals||!data.uv||!data.indices||data.indices.length!==data.triangles*3||data.triangles>6144)throw RangeError('Invalid far voxel mesh')
 const verts=[],byPosition=new Map(),faces=[],edges=new Map(),epsilon=cellSize*1e-5,maxDistance=cellSize*(data.stats?.extractor==='dual'?1.015:.45)
 const attrs=(i,material)=>({p:[...data.vertices.subarray(i*3,i*3+3)],n:[...data.normals.subarray(i*3,i*3+3)],uv:[...data.uv.subarray(i*2,i*2+2)],material})
 function vertex(a){const key=key3(a.p),signature=[...a.n,...a.uv,a.material].join(',');let id=byPosition.get(key)
  if(id===undefined){id=verts.length;byPosition.set(key,id);verts.push({...a,signature,faces:new Set(),locked:a.p.some((x,i)=>Math.abs(x-min[i])<=epsilon||Math.abs(x-max[i])<=epsilon),removed:false,touched:false})}
  else if(verts[id].signature!==signature)verts[id].locked=true;return id}
 for(const group of data.groups)for(let i=group.start;i<group.start+group.count;i+=3){const original=[0,1,2].map(j=>attrs(data.indices[i+j],group.materialIndex)),v=original.map(vertex),f={v,original,material:group.materialIndex,removed:false};if(new Set(v).size!==3)throw RangeError('Far voxel degenerate face');const fi=faces.length;faces.push(f);for(const id of v)verts[id].faces.add(fi);for(let j=0;j<3;j++){const a=v[j],b=v[(j+1)%3],k=edgeKey(a,b);let e=edges.get(k);if(!e){e={a:Math.min(a,b),b:Math.max(a,b),faces:[]};edges.set(k,e)}e.faces.push(fi)}}
 if(faces.length!==data.triangles)throw RangeError('Far voxel groups')
 for(const e of edges.values())if(e.faces.length!==2)verts[e.a].locked=verts[e.b].locked=true
 const candidates=[...edges.values()].map(e=>({...e,length:Math.hypot(...verts[e.a].p.map((x,i)=>x-verts[e.b].p[i]))})).filter(e=>e.length<=maxDistance).sort((a,b)=>a.length-b.length||a.a-b.a||a.b-b.b)
 function neighbors(id){const n=new Set();for(const fi of verts[id].faces){const f=faces[fi];if(f.removed)continue;for(const v of f.v)if(v!==id)n.add(v)}return n}
 let collapsed=0,maxDisplacement=0
 for(const e of candidates){const a=verts[e.a],b=verts[e.b];if(a.locked||b.locked||a.removed||b.removed||a.touched||b.touched||a.material!==b.material)continue
  const ab=[...a.faces].filter(fi=>!faces[fi].removed&&faces[fi].v.includes(e.b));if(ab.length!==2)continue
  const link=new Set(ab.flatMap(fi=>faces[fi].v.filter(v=>v!==e.a&&v!==e.b))),an=neighbors(e.a),bn=neighbors(e.b),common=[...an].filter(v=>bn.has(v));if(link.size!==2||common.length!==2||common.some(v=>!link.has(v)))continue
  const changes=[];let valid=true
  for(const fi of b.faces){const f=faces[fi];if(f.removed||ab.includes(fi))continue;if(f.material!==a.material){valid=false;break}const v=f.v.map(id=>id===e.b?e.a:id),before=norm(...f.v.map(id=>verts[id].p)),after=norm(...v.map(id=>verts[id].p)),oldArea=Math.sqrt(dot(before,before)),newArea=Math.sqrt(dot(after,after));if(new Set(v).size!==3||newArea<oldArea*.15||dot(before,after)<oldArea*newArea*.5){valid=false;break}changes.push({fi,v})}
  if(!valid)continue
  for(const fi of ab){const f=faces[fi];f.removed=true;for(const id of f.v)verts[id].faces.delete(fi)}
  for(const {fi,v} of changes){const f=faces[fi],index=f.v.indexOf(e.b);f.v=v;f.original[index]=a;b.faces.delete(fi);a.faces.add(fi)}
  a.touched=b.touched=true;b.removed=true;collapsed++;maxDisplacement=Math.max(maxDisplacement,e.length)
 }
 const positions=[],normals=[],uv=[],indices=[],groups=[],weld=new Map()
 for(const f of faces){if(f.removed)continue;let g=groups.at(-1);if(!g||g.materialIndex!==f.material){g={start:indices.length,count:0,materialIndex:f.material};groups.push(g)}for(const a of f.original){const key=[...a.p,...a.n,...a.uv,a.material].join(',');let i=weld.get(key);if(i===undefined){i=positions.length/3;weld.set(key,i);positions.push(...a.p);normals.push(...a.n);uv.push(...a.uv)}indices.push(i);g.count++}}
 return {vertices:Float32Array.from(positions),normals:Float32Array.from(normals),uv:Float32Array.from(uv),indices:Uint32Array.from(indices),groups,triangles:indices.length/3,stats:{sourceTriangles:data.triangles,collapsed,maxDisplacement,locked:verts.filter(v=>v.locked).length,sourceVertices:verts.length}}
}
