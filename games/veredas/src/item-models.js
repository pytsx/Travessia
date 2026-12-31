import * as T from '@travessia/engine/three'

const materials=new Map()
export const sphere=new T.IcosahedronGeometry(1,0),block=new T.BoxGeometry(),rod=new T.CylinderGeometry(.85,1,1,9)
export function part(root,geometry,color,x,y,z,w,h,d) {
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.85}))
  const mesh=new T.Mesh(geometry,materials.get(color))
  mesh.scale.set(w,h,d)
  mesh.position.set(x,y,z)
  mesh.castShadow=mesh.receiveShadow=true
  root.add(mesh)
  return mesh
}
// Same model is used by equipped tool and its catalogue thumbnail.
export function toolModel(id){
  if(!['axe','hoe','pick'].includes(id))throw TypeError('Unknown tool model')
  const tool=new T.Group()
  part(tool,rod,0x8e542f,0,.15,0,.025,.78,.025)
  if(id==='axe')part(tool,block,0x505964,.05,.48,0,.24,.17,.048)
  if(id==='hoe')part(tool,block,0x576776,0,.5,.06,.19,.055,.21)
  if(id==='pick')part(tool,block,0x354352,0,.51,0,.48,.066,.057)
  return tool
}
export function loose(q) {
  const g=new T.Group()
  for(let i=0;i<3;i++) {
    const x=(i-1)*.13
    if(q.kind==='twig') {
      const wood=part(g,rod,0x874923,x*.7,.063+i*.033,x,.042,.59-i*.055,.042)
      wood.rotation.set(1.51,.6-i*.2,.3)
    } else if(q.kind==='stone') {
      part(g,sphere,[0x7a7972,0x9d9a91,0xb8aea0][i],x,.104,.07*(i%2),.157,.14+i*.028,.156).rotation.y=i
    } else {
      part(g,rod,0xb28a28,x,.225,x,.019,.56,.019).rotation.z=-x
      part(g,sphere,0xffcb43,x*1.25,.51,x,.071,.214,.065).rotation.z=-x
    }
  }
  return g
}

