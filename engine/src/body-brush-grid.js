import * as T from 'three'
import {brushWeight} from './body-sculpt.js'

// The sampler emits two triangles for each cell, with opposite diagonals
// on the torso and facial rings. Suppress only those internal diagonals.
const edgeCache=new WeakMap()
export function skinEdges(source,spacing=3){
  const {indices,bodyCount,headGrid,cells,reference}=source
  const count=source.pattern.length/3
  let cached=edgeCache.get(reference)
  if(!cached)edgeCache.set(reference,cached=new Map())
  if(cached.has(spacing))return cached.get(spacing)
  // Follow selected complete meridians and latitude rings. Each retained
  // line keeps every original vertex, including over the lips and nostrils.
  const {columns,latitude,meridians,earColumns}=headGrid
  const end=bodyCount+columns*latitude.length
  const col=new Set(),row=new Set()
  let last=-Infinity
  for(let i=0;i<=columns/2;i++){
    if(meridians[i]-last>=spacing*.029){
      col.add(i);col.add(columns-i)
      last=meridians[i]
    }
  }
  last=-Infinity
  for(let j=0;j<latitude.length;j++){
    if(latitude[j]-last>=spacing*1.9){row.add(j);last=latitude[j]}
  }
  const stride=spacing===3?2:1
  function retain(a,b){
    if(a<bodyCount&&b<bodyCount){
      if(stride===1)return true
      // Two surface-net neighbours share two grid coordinates. Keep
      // alternate rows along the tangent axis, never the depth axis.
      let axis=-1,least=Infinity
      for(let j=0;j<3;j++)if(cells[3*a+j]===cells[3*b+j]){
        const normal=Math.abs(reference.normals?.[3*a+j]??source.normals[3*a+j])
        if(normal<least){axis=j;least=normal}
      }
      return axis<0||cells[3*a+axis]%stride===0
    }
    if(a<bodyCount||b<bodyCount)return (Math.max(a,b)-bodyCount)%spacing===0
    if(a>=end||b>=end){
      if(a<end||b<end)return true
      const i=a-end,j=b-end
      return i%earColumns===j%earColumns?i%earColumns%stride===0:Math.floor(i/earColumns)%spacing===0
    }
    const i=a-bodyCount,j=b-bodyCount
    return i%columns===j%columns?col.has(i%columns):row.has(Math.floor(i/columns))
  }
  const seen=new Set(),lines=[]
  function edge(a,b){
    const key=Math.min(a,b)*count+Math.max(a,b)
    if(seen.has(key)||!retain(a,b))return
    seen.add(key)
    lines.push(a,b)
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2]
    const d=indices[i+3],e=indices[i+4],f=indices[i+5]
    if(a===d&&c===e){
      edge(a,b);edge(b,c);edge(c,f);edge(f,a);i+=3
    }else if(a===d&&b===f){
      edge(a,c);edge(c,b);edge(b,e);edge(e,a);i+=3
    }else if(c===d&&a===f){
      edge(a,b);edge(b,c);edge(c,e);edge(e,a);i+=3
    }else if(b===d&&c===f){
      edge(a,b);edge(b,e);edge(e,c);edge(c,a);i+=3
    }else{
      edge(a,b);edge(b,c);edge(c,a)
    }
  }
  const result=count<65536?Uint16Array.from(lines):Uint32Array.from(lines)
  cached.set(spacing,result)
  return result
}

export function brushGrid(scene,mesh,source){
  const {pattern,indices,weights,joints,pivots,reference,offsets}=source
  const count=pattern.length/3
  const world=new T.BufferAttribute(new Float32Array(pattern.length),3).setUsage(T.DynamicDrawUsage)
  const mask=new T.BufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage)
  const wire=new T.BufferGeometry()
  wire.setAttribute('position',world)
  wire.setAttribute('influence',mask)
  let spacing=3
  wire.setIndex(new T.BufferAttribute(skinEdges(source,spacing),1))
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`attribute float influence;
      varying float weight;
      void main(){
        weight=influence;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        gl_Position.z-=.000012*gl_Position.w;
      }`,
    fragmentShader:`varying float weight;
      void main(){
        if(weight<.002)discard;
        gl_FragColor=vec4(.87,1.,.98,.73*pow(weight,.34));
      }`
  })
  const lines=new T.LineSegments(wire,material)
  lines.frustumCulled=false
  lines.renderOrder=6
  lines.visible=false
  scene.add(lines)

  // Pre-skin each vertex once for both depth picking and the grid. The preview
  // has an identity bind matrix. The matrices below already include world yaw.
  const surface=new T.BufferGeometry()
  surface.setAttribute('position',world)
  surface.setIndex(indices)
  surface.boundingSphere=mesh.boundingSphere.clone()
  const proxy=new T.Mesh(surface,new T.MeshBasicMaterial())
  const posed=new Float32Array(count*3)
  function pose(){
    mesh.updateWorldMatrix(true,false)
    mesh.skeleton.update()
    const matrices=mesh.skeleton.boneMatrices
    const p=world.array
    const rest=posed
    rest.set(mesh.geometry.attributes.position.array.subarray(0,rest.length))
    for(const [index,morph] of (mesh.geometry.morphAttributes.position??[]).entries()){
      const f=mesh.morphTargetInfluences[index]
      if(f)for(let i=0;i<rest.length;i++)rest[i]+=f*morph.array[i]
    }
    for(let i=0,j=0;i<p.length;i+=3,j+=4){
      const x=rest[i],y=rest[i+1],z=rest[i+2],flex=pivots[j+3]
      const a=pivots[j],b=pivots[j+1],c=pivots[j+2]
      let X=0,Y=0,Z=0,A=0,B=0,C=0
      for(let k=j;k<j+4;k++){
        const w=weights[k]
        if(!w)continue
        const m=16*joints[k]
        X+=w*(matrices[m]*x+matrices[m+4]*y+matrices[m+8]*z+matrices[m+12])
        Y+=w*(matrices[m+1]*x+matrices[m+5]*y+matrices[m+9]*z+matrices[m+13])
        Z+=w*(matrices[m+2]*x+matrices[m+6]*y+matrices[m+10]*z+matrices[m+14])
        if(!flex)continue
        A+=w*(matrices[m]*a+matrices[m+4]*b+matrices[m+8]*c+matrices[m+12])
        B+=w*(matrices[m+1]*a+matrices[m+5]*b+matrices[m+9]*c+matrices[m+13])
        C+=w*(matrices[m+2]*a+matrices[m+6]*b+matrices[m+10]*c+matrices[m+14])
      }
      if(flex){
        const loss=Math.hypot(x-a,y-b,z-c)/Math.max(.0001,Math.hypot(X-A,Y-B,Z-C))-1
        const s=flex*T.MathUtils.clamp(loss,0,.36)
        X+=(X-A)*s;Y+=(Y-B)*s;Z+=(Z-C)*s
      }
      p[i]=X;p[i+1]=Y;p[i+2]=Z
    }
    surface.computeBoundingSphere()
    world.needsUpdate=true
  }
  function highlight(brush){
    lines.visible=!!brush
    if(!brush)return
    if(brush.spacing!==spacing){
      spacing=brush.spacing
      wire.dispose()
      wire.setIndex(new T.BufferAttribute(skinEdges(source,spacing),1))
    }
    const eye=reference.eyes[0][1],erase=brush.tool==='Atenuar'
    for(let j=0,i=0;i<pattern.length;j++,i+=3){
      const clear=erase&&!(offsets?.[i]||offsets?.[i+1]||offsets?.[i+2])
      mask.array[j]=clear?0:brushWeight(pattern[i],pattern[i+1],pattern[i+2],brush,eye)
    }
    mask.needsUpdate=true
  }
  return {pose,highlight,hit:ray=>ray.intersectObject(proxy,false)[0],
    dispose(){scene.remove(lines);surface.dispose();proxy.material.dispose();wire.dispose();material.dispose()}}
}
