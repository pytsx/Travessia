import * as T from 'three'
import { bodyAttributes, validateBody } from './body-attributes.js'
import { composeRecipe } from './body-composer.js'

export { bodyAttributes }
export { humanAnatomy, humanSurface, humanReference } from './procedural-human.js'

export { recipeAttributes, controlRange, bodyRecipe } from './body-recipe.js'
export { proportionLimits, proportionFault } from './body-proportions.js'
export { validateTopology, bodyFault } from './body-physics.js'
export function compileHumanBody(library,recipe){
  return composeRecipe(library,recipe,createHumanBody)
}

export function fitCharacter(actor,input,library){
  const {physics,recipe}=compileHumanBody(library,input)
  return Object.assign(actor,{bodyRecipe:recipe,bodyPhysics:physics,r:physics.radius})
}
const variants = new WeakMap()
const g = (x,r) => Math.exp(-((x/r)**2))
const smooth = T.MathUtils.smoothstep

// Bind-space offsets in metres. The skeleton, joint weights and triangle
// identities remain stable across variants, including the animated jaw cut.
export function createHumanBody(source, shape={}) {
  validateBody(shape)
  const base = source.detail ? source : source.reference ?? source
  const values = bodyAttributes.map(key=>shape[key]??0)
  const key = values.join(',')
  let cache = variants.get(base)
  if (!cache) variants.set(base,cache=new Map())
  if (cache.has(key)) return cache.get(key)
  const p = Object.freeze(Object.fromEntries(bodyAttributes.map((k,i)=>[k,values[i]])))
  const points = base.points.slice(), eye = base.eyes[0][1]
  const mouthDrop = base.mouthDrop ?? (eye < 1.68 ? .069 : .074)
  const lipTint = new Float32Array(points.length/3)
  const occlusion = new Float32Array(lipTint.length)
  const mass=p.mass, tone=.24+.65*p.muscle-.17*mass
  const bind = []
  for(const [,parent,pos,rot] of base.rig){
    const m=new T.Matrix4().compose(new T.Vector3(...pos),new T.Quaternion(...rot).normalize(),new T.Vector3(1,1,1))
    bind.push(parent<0?m:m.premultiply(bind[parent]))
  }
  const joint = name => bind[base.rig.findIndex(([n])=>n===name)].elements
  const shoulder=joint('upperarm_l'), elbow=joint('lowerarm_l'), wrist=joint('hand_l')
  const hip=joint('thigh_l'), knee=joint('calf_l'), ankle=joint('foot_l')
  function sculpt(points,i,paint){
    const x=points[i],y=points[i+1],z=points[i+2],u=Math.abs(x),s=Math.sign(x)
    if(y>base.headCut){
      const h=eye-y, front=smooth(z,.024,.068)
      const nose=g(h-mouthDrop+.029,.018)*g(x,.022)*front
      const lip=h-mouthDrop-.0015*g(x,.008)
      const mouth=g(lip,.014)*g(x,.029)*front
      const fullness=T.MathUtils.lerp(p.upperLip,p.lowerLip,smooth(lip,-.002,.002))
      const jaw=g(h-.089,.026)*smooth(y,base.headCut+.018,base.headCut+.066)*
        (base.bodyCount?smooth(z,-.064,.006):1)
      points[i]+=x*(.18*p.jaw*jaw+.29*p.noseWidth*nose+.26*p.lipWidth*mouth)
      points[i+1]-=lip*.48*fullness*mouth
      points[i+2]+=nose*.012*p.noseProjection+mouth*.005*fullness+
        front*(.009*p.cheeks+.004*mass)*g(u-.043,.024)*g(h-.032,.021)
      if(base.pigment || !paint) return
      const edge=1-(u/.026)**2
      lipTint[i/3]=front*smooth(edge,0,.28)*(1-smooth(Math.abs(lip),.004*edge,.009*edge+.002))
      occlusion[i/3]=front*(.53*g(u-.01,.004)*g(h-mouthDrop+.022,.0026)+
        .48*g(lip,.0018)*smooth(edge,0,.6)+.23*g(h+.007,.004)*g(u-.034,.016))
      return
    }
    const arm=smooth(u,shoulder[12]-.06,shoulder[12]+.046)*smooth(y,1.18,1.36)
    if(arm>0 && u<wrist[12]){
      const upper=g(u-(shoulder[12]+elbow[12])/2,.101)
      const lower=g(u-elbow[12]-.081,.081)
      const size=arm*smooth(wrist[12]-u,0,.086)*
        (.23*mass+upper*(.34*p.upperArms+.32*tone)+lower*(.27*p.forearms+.25*tone))
      points[i+1]+=(y-elbow[13])*size*smooth(base.headCut-y,0,.067)
      points[i+2]+=(z-elbow[14])*size+.011*upper*arm*tone
    }
    if(y<1.02){
      const thigh=g(y-hip[13]+.167,.172), calf=g(y-knee[13]+.166,.119)
      const size=smooth(y,ankle[13]+.023,.24)*(1-smooth(y,.85,1.02))*
        (.18*mass+thigh*(.28*p.thighs+.23*tone+.14*mass)+calf*(.28*p.calves+.24*tone))
      points[i]+=(x-s*hip[12])*size*smooth(u,0,.058)
      points[i+2]+=(z+.047)*size-.013*tone*calf*smooth(y,ankle[13]+.023,.24)
    }
    if(y<.74 || arm===1) return
    const torso=(1-arm)*smooth(y,.74,.87)*(1-smooth(y,1.45,base.headCut))
    const waist=g(y-1.12,.129), hips=g(y-.947,.118), chest=g(y-1.34,.123)
    const front=smooth(z,-.05,.058)
    points[i]+=x*torso*(waist*(.27*p.waist+.35*mass)+hips*(.24*p.hips+.18*mass)
      +chest*(.1*p.chest+.15*mass+.09*tone)+g(y-1.439,.078)*.146*p.shoulders)
    const pec=g(u-.083,.067)*g(y-1.345,.064)
    const line=g(u,.012)
    const abs=g(u-.039,.032)*(g(y-1.244,.031)+g(y-1.184,.031)+g(y-1.124,.031))
    // Occlusion sits in bind space, including the navel and the fold
    // beneath the chest. Vary the definition with muscle and soft tissue.
    const definition=Math.max(.08,.34+tone*.67)
    const fold=g(y-1.301+.11*u,.014)*g(u-.077,.065)
    const navel=g(x,.0085)*g(y-1.063,.012)
    const clavicle=g(y-1.45-.13*u,.012)*g(u-.088,.078)
    if(paint)occlusion[i/3]=torso*(front*(.41*navel+.17*clavicle+
      definition*(.13*fold+.08*line*g(y-1.286,.162)+.075*g(u-.078,.016)*waist))+
      (1-front)*.12*line*g(y-1.246,.22))
    points[i+2]+=torso*(front*(pec*(.054*p.chest+.025*tone)+.015*abs*tone+.005*abs*definition+
      (.102*p.belly+.092*mass)*g(y-1.07,.145)*g(x,.145)+.029*mass*chest
      -.007*navel-.004*line*g(y-1.3,.14))-
      (1-front)*(.046*p.glutes+.029*mass)*hips*g(u-.078,.091))
  }
  for(let i=0;i<points.length;i+=3)sculpt(points,i,true)
  function surfaceOffset(x,y,z){
    const point=[x,y,z]
    sculpt(point,0,false)
    return point
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setIndex(base.indices)
  geo.computeVertexNormals()
  const normals=geo.attributes.normal.array
  // Imported meshes split vertices at UV seams. Rotate their authored
  // normals by the deformation instead of introducing a hard edge.
  if(base.normals){
    const rest=new T.BufferGeometry()
    rest.setIndex(geo.index)
    rest.setAttribute('position',new T.Float32BufferAttribute(base.points,3))
    rest.computeVertexNormals()
    const a=new T.Vector3(),b=new T.Vector3(),q=new T.Quaternion()
    for(let i=0;i<points.length;i+=3){
      a.fromArray(rest.attributes.normal.array,i)
      b.fromArray(normals,i)
      q.setFromUnitVectors(a,b)
      a.fromArray(base.normals,i).applyQuaternion(q).normalize().toArray(normals,i)
    }
    rest.dispose()
  }
  const body={...base,reference:base,points,normals,lipTint,occlusion,body:p,surfaceOffset}
  geo.dispose()
  if(cache.size>=16)cache.delete(cache.keys().next().value)
  cache.set(key,body)
  return body
}
