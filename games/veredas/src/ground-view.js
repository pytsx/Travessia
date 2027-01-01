import * as T from '@travessia/engine/three'
import {voxelGeometry} from '@travessia/engine/voxel-world'
import {water,cell} from './land.js'

// Smooth only the optical boundary. The engine still owns each triangle's
// group, physical profile and contacts. Sample the global lattice, including
// actual deposits on either side of the core, to avoid a page-local phase.
export function ground(page,materials,tone,world) {
  const geo=voxelGeometry(page.mesh)
  const {position:p,normal,uv}=geo.attributes
  const colors=new Float32Array(p.count*3),weights=new Float32Array(p.count*3)
  const samples=new Map()
  // An entirely excavated column has no editable top. It is not a new
  // material (nor a floor): borrow only the categorical material of the
  // actual incident triangles for its missing optical blend fraction.
  // Compute this lazily when a missing sample contributes positive weight.
  let nativeVotes=null
  function incidentVotes(){
    if(nativeVotes)return nativeVotes
    nativeVotes=new Float64Array(p.count*3)
    const pos=p.array,indices=geo.index.array
    for(const g of geo.groups)for(let q=g.start;q<g.start+g.count;q+=3){
      const a=indices[q],b=indices[q+1],c=indices[q+2],i=a*3,j=b*3,k=c*3
      const ux=pos[j]-pos[i],uy=pos[j+1]-pos[i+1],uz=pos[j+2]-pos[i+2]
      const vx=pos[k]-pos[i],vy=pos[k+1]-pos[i+1],vz=pos[k+2]-pos[i+2]
      const area=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)
      if(area>0)for(const id of [a,b,c])nativeVotes[id*3+g.materialIndex]+=area
    }
    return nativeVotes
  }
  function palette(x,z) {
    const k=x+','+z
    if(!samples.has(k)){
      const top=world.pages.revision?world.top(x*cell,z*cell):null
      const v=world.pages.revision?(top?world.land.materials.indexOf(top.material):null):world.land.materialAt(x*cell,z*cell)
      if(v!==null&&(v<0||v>=3))throw RangeError('Material de terreno inválido')
      samples.set(k,v)
    }
    return samples.get(k)
  }
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),y=p.getY(i)
    const a=tone(x*.36,z*.36),b=tone(x*1.9,z*1.9)
    const history=world.land.history?.sampleAt(x,z)
    const grass=(history ? Math.min(1,.21+history.pioneer+history.moss*.62):1)*Math.max(0,Math.min(1,(normal.getY(i)-.72)*4.2))*Math.min(1,Math.max(0,(y-water)*5))
    const sx=x/cell,sz=z/cell,ix=Math.floor(sx),iz=Math.floor(sz)
    const u=sx-ix,v=sz-iz
    let missing=0
    for(let j=0;j<2;j++)for(let k=0;k<2;k++){
      const material=palette(ix+j,iz+k),weight=(j?u:1-u)*(k?v:1-v)
      if(material===null)missing+=weight
      else weights[i*3+material]+=weight
    }
    if(missing>0){
      const votes=incidentVotes(),at=i*3,total=votes[at]+votes[at+1]+votes[at+2]
      if(total>0)for(let k=0;k<3;k++)weights[at+k]+=missing*votes[at+k]/total
      // A vertex with no nondegenerate incident triangle never contributes
      // a pixel. It must not create a fictitious visible substrate or floor.
      else{
        const present=weights[at]+weights[at+1]+weights[at+2]
        if(present>0)for(let k=0;k<3;k++)weights[at+k]/=present
      }
    }
    colors.set([1+.22*a-.25*grass,1+.23*a+grass*1.13,.84+grass*.12+b*.11],i*3)
    uv.setXY(i,x*.42,z*.42)
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3))
  geo.setAttribute('weights',new T.BufferAttribute(weights,3))
  const mesh=new T.Mesh(geo,materials)
  mesh.receiveShadow=true
  return mesh
}
