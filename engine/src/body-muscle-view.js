import * as T from 'three'
import {shortening} from './body-muscles.js'

// Preview-only range of motion, in the fitted rig's own bind frames.
// Leave the right foot planted. The mixer restores all tracks on exit.
export function flexionClip(rig,units){
  const tracks=[]
  function rotate(index,axis,degrees,fixed=false){
    const [name,parent,,q]=rig.source.rig[index]
    const local=axis.transformDirection(rig.skeleton.boneInverses[parent])
    const base=new T.Quaternion().fromArray(q).normalize()
    const target=new T.Quaternion().setFromAxisAngle(local,T.MathUtils.degToRad(degrees)).multiply(base)
    tracks.push(new T.QuaternionKeyframeTrack(name+'.quaternion',[0,120],
      [...(fixed?target:base).toArray(),...target.toArray()]))
  }
  for(const u of units){
    const planted=!u.arm&&u.target.endsWith('_r')
    if(u.arm)rotate(u.parent,new T.Vector3(0,0,1),-Math.sign(u.axis.x)*64,true)
    rotate(u.joint,u.axis.clone().cross(u.front).normalize(),planted?0:120)
  }
  return new T.AnimationClip('flex',120,tracks)
}

// Attach a reference point inside the body using the nearest surface
// vertex's bone weights, not its position. Thus the two ends can follow
// different bones and stay below the skin as the limb turns.
function fastening(rig,mesh,point){
  const p=new T.Vector3(...rig.source.fitPoint(...point))
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes
  let best=Infinity,index=0
  const v=new T.Vector3()
  for(let i=0;i<rig.source.bodyCount;i++){
    const d=v.fromBufferAttribute(position,i).distanceToSquared(p)
    if(d<best){index=i;best=d}
  }
  const anchors=[]
  for(let k=index*4;k<index*4+4;k++){
    const w=skinWeight.array[k],id=skinIndex.array[k]
    if(w)anchors.push({w,bone:rig.list[id],at:p.clone().applyMatrix4(rig.skeleton.boneInverses[id])})
  }
  return out=>{
    out.set(0,0,0)
    for(const {w,bone,at} of anchors)out.addScaledVector(v.copy(at).applyMatrix4(bone.matrixWorld),w)
    return out
  }
}

// Schematic bundles follow the same envelopes that deform the surface.
// Transverse fibres span the chest and shoulder, longitudinal fibres
// follow the limbs. Dimensions here are for inspection, not collisions.
function regionalBundles(rig,skin,group,geometry,material){
  const bundles=[]
  const thickness=rig.source.physics.height/1.83*(.64+.42*rig.source.tissues.muscle)
  for(const {id,side,regions} of skin.regions){
    for(const [x,y,z,w,h,d] of regions)for(const sign of side?[side]:[1,-1]){
      const transverse=w>h
      const width=Math.min(w,h,d)*.00043*thickness
      const span=(transverse?w:h)*.00079
      // The field centres describe relief on the OUTER surface. Recess
      // the inspection bundles toward the local shaft before fitting.
      const torso=y>=1000&&x<190
      const inset=torso?(y>1500?.58:y<1330?.66:.8):1
      const lateral=y<900?114+.65*(x-114):x*inset
      const centerZ=torso?-40+.58*(z+40):y<100?-12:y<500?-69:y<1000?-34:-65
      const anchor=t=>fastening(rig,skin,[
        sign*(lateral*.001+(transverse?t*span*inset:0)),
        y*.001+(transverse?0:t*span),
        (torso?centerZ:centerZ+.55*(z-centerZ))*.001
      ])
      const belly=new T.Mesh(geometry,material)
      belly.name=id
      group.add(belly)
      bundles.push({belly,width,start:anchor(-1),end:anchor(1),id})
    }
  }
  return bundles
}

// Lathed sections have a narrow tendon at each end and longitudinal fibres.
// The points follow the same two markers as the skin correction.
function bundle(){
  const profile=[]
  for(let i=0;i<=32;i++){
    const t=i/32
    const r=Math.sin(Math.PI*t)
    profile.push(new T.Vector2(.088+.912*r**1.48,t-.5))
  }
  const geo=new T.LatheGeometry(profile,40)
  const colors=[],red=new T.Color(0xb32422),ivory=new T.Color(0xffe4ba)
  for(let j=0;j<=40;j++)for(let i=0;i<=32;i++){
    const tendon=1-T.MathUtils.smoothstep(Math.min(i,32-i),0,7)
    const stripe=.82+.17*Math.cos(j*Math.PI)+.06*Math.cos(j*Math.PI*.6)
    colors.push(...red.clone().lerp(ivory,tendon).multiplyScalar(stripe).toArray())
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return geo
}

export function muscleOverlay(rig,skin){
  const group=new T.Group()
  group.name='Flexores anatômicos'
  rig.root.add(group)
  const surface=skin.material
  surface.transparent=true
  surface.opacity=.52
  // Keep a readable silhouette over dark maps while revealing the insertions.
  const prior=surface.onBeforeCompile,key=surface.customProgramCacheKey()
  surface.customProgramCacheKey=()=>key+'-flexors'
  surface.onBeforeCompile=shader=>{
    prior.call(surface,shader)
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',[
      'float rim=pow(1.0-abs(dot(normal,normalize(vViewPosition))),2.);',
      'outgoingLight=vec3(.09,.235,.31)*(.65+.35*normal.y)+vec3(.36,.67,.72)*rim;',
      'diffuseColor.a+=.38*rim;',
      '#include <opaque_fragment>'
    ].join('\n'))
  }
  surface.depthWrite=false
  skin.castShadow=false
  skin.renderOrder=4
  const geometry=bundle()
  const material=new T.MeshPhongMaterial({vertexColors:true,shininess:18,specular:0x352321})
  const tendons=new T.MeshPhongMaterial({color:0xffe4ba})
  const tube=new T.CylinderGeometry(1,1,1,10)
  const parts=skin.units.map(u=>{
    const belly=new T.Mesh(geometry,material)
    const a=new T.Mesh(tube,tendons),b=new T.Mesh(tube,tendons)
    group.add(belly,a,b)
    belly.name=(u.arm?'Bíceps · ':'Posteriores da coxa · ')+u.target.at(-1)
    return {u,belly,a,b,
      start:u.origin.clone().applyMatrix4(rig.skeleton.boneInverses[u.parent]),
      end:u.insertion.clone().applyMatrix4(rig.skeleton.boneInverses[u.joint])}
  })
  const regions=regionalBundles(rig,skin,group,geometry,material)
  const inverse=new T.Matrix4(),from=new T.Vector3(),to=new T.Vector3()
  const up=new T.Vector3(0,1,0),line=new T.Vector3()
  return {
    update(){
      rig.root.updateWorldMatrix(true,true)
      inverse.copy(rig.root.matrixWorld).invert()
      for(const {belly,width,start,end,id} of regions){
        start(from).applyMatrix4(inverse)
        end(to).applyMatrix4(inverse)
        const stretch=1-.12*skin.morphTargetInfluences[skin.morphTargetDictionary[id]]
        const r=width/Math.sqrt(stretch)
        belly.position.lerpVectors(from,to,.5)
        belly.quaternion.setFromUnitVectors(up,line.subVectors(to,from).normalize())
        belly.scale.set(r,from.distanceTo(to)*stretch,r)
      }
      for(const {u,belly,start,end,a,b} of parts){
        const joint=rig.list[u.joint]
        from.copy(start).applyMatrix4(rig.list[u.parent].matrixWorld).applyMatrix4(inverse)
        to.copy(end).applyMatrix4(joint.matrixWorld).applyMatrix4(inverse)
        const ratio=1-shortening(u,joint.quaternion)
        const r=u.restRadius/Math.sqrt(ratio)
        const distance=from.distanceTo(to)
        const length=Math.min(u.belly*ratio,distance)
        const tendon=(distance-length)/2
        line.subVectors(to,from).normalize()
        belly.position.lerpVectors(from,to,.5)
        belly.quaternion.setFromUnitVectors(up,line)
        belly.scale.set(r,length,r)
        for(const part of [a,b]){
          part.quaternion.copy(belly.quaternion)
          part.scale.set(r*.088,tendon,r*.088)
        }
        a.position.copy(from).addScaledVector(line,tendon/2)
        b.position.copy(to).addScaledVector(line,-tendon/2)
      }
    },
    dispose(){
      group.removeFromParent()
      material.dispose();tendons.dispose()
      geometry.dispose();tube.dispose()
    }
  }
}
