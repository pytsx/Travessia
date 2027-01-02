// One level of curved edge refinement for a close-up of a native actor.
// Coordinates use the two tangent planes at an edge. Interpolate the four
// strongest influences in rest space so IK and sockets remain unchanged.
const refined=new WeakMap()
export function closeupSkin(source){
  if(source.bodyCount || !source.normals)return source
  if(refined.has(source))return refined.get(source)
  const points=Array.from(source.points),normals=Array.from(source.normals)
  const joints=Array.from(source.joints),weights=Array.from(source.weights),indices=[]
  const count=points.length/3,midpoints=new Map(),shared=new Map()
  const lipTint=source.lipTint?Array.from(source.lipTint):Array(count).fill(0)
  const occlusion=source.occlusion?Array.from(source.occlusion):Array(count).fill(0)
  const faces=source.indices
  // At split normals keep the two copies of the edge coincident.
  const sums=Array.from({length:count},(_,i)=>{
    const key=points.slice(3*i,3*i+3).join(',')
    if(!shared.has(key))shared.set(key,[0,0,0])
    const n=shared.get(key)
    for(let k=0;k<3;k++)n[k]+=normals[3*i+k]
    return n
  })
  for(const n of shared.values()){
    const length=Math.hypot(...n)||1
    for(let k=0;k<3;k++)n[k]/=length
  }
  function midpoint(a,b){
    const key=Math.min(a,b)*count+Math.max(a,b)
    if(midpoints.has(key))return midpoints.get(key)
    const id=points.length/3
    midpoints.set(key,id)
    const na=sums[a],nb=sums[b]
    let da=0,db=0
    for(let k=0;k<3;k++){
      const d=points[3*b+k]-points[3*a+k]
      da+=d*na[k]
      db+=d*nb[k]
    }
    const n=[]
    for(let k=0;k<3;k++){
      const offset=(db*nb[k]-da*na[k])*.125
      const average=(points[3*a+k]+points[3*b+k])*.5
      points.push(average+(k===1 && average<.005?0:Math.max(-.006,Math.min(.006,offset))))
      n.push(normals[3*a+k]+normals[3*b+k])
    }
    const length=Math.hypot(...n)||1
    for(const v of n)normals.push(v/length)
    const mix=new Map()
    for(const i of [a,b])for(let k=4*i;k<4*i+4;k++){
      if(weights[k])mix.set(joints[k],(mix.get(joints[k])||0)+weights[k])
    }
    const top=Array.from(mix).sort((a,b)=>b[1]-a[1]).slice(0,4)
    const sum=top.reduce((n,p)=>n+p[1],0)
    for(let k=0;k<4;k++){
      joints.push(top[k]?.[0]??0)
      weights.push((top[k]?.[1]??0)/sum)
    }
    lipTint.push((lipTint[a]+lipTint[b])*.5)
    occlusion.push((occlusion[a]+occlusion[b])*.5)
    return id
  }
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a)
    indices.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca)
  }
  const result={...source,points,normals,joints,weights,indices,lipTint,occlusion,nativeNails:nativeNails(source)}
  refined.set(source,result)
  return result
}

// Local nail coordinates for the two bundled bind poses. Dorsal coverage
// goes to zero on the finger pads so a fist never shows nails on the palm.
function nativeNails(source){
  const small=source.eyes[0][1]<1.68
  const fingertips=small?
    [[807,1414,-19],[818,1416,-46],[806,1416,-67],[785,1414,-90]]:
    [[900,1446,-26],[913,1448,-53],[903,1448,-77],[879,1447,-103]]
  const toes=small?
    [[84,116,7.2],[105,106,5.3],[121,102,5],[136,94,4.7],[152,77,4.2]]:
    [[93,114,7.6],[113,103,5.5],[132,103,5.3],[150,93,4.8],[166,80,4.5]]
  return {toes:Float32Array.from(toes.flat()),fingertips:Float32Array.from(fingertips.flat())}
}
