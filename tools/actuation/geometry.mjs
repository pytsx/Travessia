// Shape ablation only. Works on the test module as it loads. No switch in
// the application, no change to pad targets, mass, joint frame or inertia.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
registerHooks({load(url,context,next){
  const r=next(url,context)
  if(!url.endsWith('/articulation/dynamics.js'))return r
  let code=Buffer.from(r.source).toString()
  function replace(a,b){
    assert.equal(code.split(a).length,2)
    code=code.replace(a,b)
  }
  replace('const shape=pad?R.ColliderDesc.cuboid(pad.radius*scale,radius,(pad.halfLength??pad.radius*1.65)*scale)',`
      const dims=pad&&r.recovery?.contactTransfer?soleBand(s,rig,basis,center,soleRotation,radius):null
      const shape=pad?R.ColliderDesc.cuboid(dims?.x??pad.radius*scale,radius,dims?.z??(pad.halfLength??pad.radius*1.65)*scale)`)
  replace('else shape.setMass(s.mass)',`else if(dims){
        const x=pad.radius*scale,y=radius,z=(pad.halfLength??pad.radius*1.65)*scale
        shape.setMassProperties(s.mass,V(),V().set(y*y+z*z,x*x+z*z,x*x+y*y).multiplyScalar(s.mass/3),Q())
      }else shape.setMass(s.mass)`)
  replace('const half=p.collider.halfExtents()', 'const half={z:(p.pad.halfLength??p.pad.radius*1.65)*scale}')
  return {...r,source:code+'\n'+soleBand.toString()}
}})

function soleBand(s,rig,basis,center,rotation,radius){
  let mesh
  rig.root.traverse(o=>{
    if(o.isSkinnedMesh&&o.skeleton===rig.skeleton&&(!mesh||
      o.geometry.attributes.position.count>mesh.geometry.attributes.position.count))mesh=o
  })
  const q=basis.clone().multiply(rotation).invert()
  const points=[],{position,skinIndex,skinWeight}=mesh.geometry.attributes
  const indices=new Set(mesh.geometry.index?.array??Array.from({length:position.count},(_,i)=>i))
  for(const i of indices)for(let j=0;j<4;j++){
    const name=rig.skeleton.bones[skinIndex.getComponent(i,j)].name
    if(skinWeight.getComponent(i,j)<.6||!(name===s.from||name===s.to))continue
    points.push(mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld).sub(center).applyQuaternion(q))
    break
  }
  const low=Math.min(...points.map(p=>p.y))
  const band=points.filter(p=>p.y-low<.004)
  const size=name=>Math.min(Math.max(...band.map(p=>p[name])),-Math.min(...band.map(p=>p[name])))
  const x=size('x'),z=size('z')
  return x>0&&z>0?{x,z}:null
}
