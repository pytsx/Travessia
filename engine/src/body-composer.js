import { sculptSkin,sculptOffset } from './body-sculpt.js'
import * as T from 'three'
import { bodyFrame,balanceTrunk,measureProportions } from './body-proportions.js'
import { tissueLayers } from './body-layers.js'
import { bodyRecipe } from './body-recipe.js'
import { bodyAttributes } from './body-attributes.js'
import { humanReference } from './procedural-human.js'
import { measureBody,bodyFault,validateTopology } from './body-physics.js'

const variants=new WeakMap()
const {smoothstep:smooth}=T.MathUtils
const bell=(d,r)=>Math.exp(-((d/r)**2))
function anatomy(base,p,strength,look,recipe){
  const eye=base.eyes[0][1]
  const age=(p.age-30)/55, fat=p.fat*strength
  const bulk=Math.max(0,p.muscle*strength,fat,p.mass*strength)
  const shape=Object.fromEntries(bodyAttributes.map(k=>[k,p[k]*strength]))
  shape.mass=.55*shape.mass+.44*fat
  shape.muscle=shape.muscle*(1-.26*Math.max(0,fat))
  shape.waist*=.76
  shape.hips*=.8
  shape.belly=.62*shape.belly+.29*fat
  for(const [part,len] of [['upperArms','upperArmLength'],['forearms','forearmLength'],
    ['thighs','thighLength'],['calves','shinLength']]){
    const short=Math.max(0,-p[len])
    shape[part]*=.86/(1+.36*bulk+.23*short)
    if(part==='thighs')shape[part]*=.74
  }
  // Keep a minimum envelope over the viscera even with all lean
  // controls combined. Reduce tissue definition, not bone length.
  shape.belly=Math.max(shape.belly,-.53-.64*shape.mass)
  shape.waist=Math.max(shape.waist,-.74-.77*shape.mass)
  const frame=bodyFrame(base,p,shape,strength,recipe)
  const layers=tissueLayers(base,shape,fat,frame.shoulder)
  function warp(a,i,x,y,z){
    const u=Math.abs(x)
    if(y>1.56 && u<.126){
      // Move the eyelids, brows and the actual eye centres together. Fade
      // out before the nasal bridge and keep the cranial vault unchanged.
      const h=y-eye,side=Math.sign(x)
      const face=smooth(z,-.04,.034)
      const orbit=face*smooth(u,.006,.018)*(1-smooth(u,.047,.068))*(1-smooth(Math.abs(h),.016,.046))
      const width=smooth(u,.046,.072)*bell(h+.047,.054)
      const chin=face*bell(h+.094,.024)*(1-smooth(u,.015,.056))
      a[i]+=side*(.005*look.eyeSpan*orbit+.008*look.faceWidth*width)
      a[i+1]+=.24*look.eyeTilt*(u-.032)*orbit-.006*look.chin*chin
      a[i+2]+=.006*look.chin*chin
      // Age the lower face while preserving contact at the eyes and scalp.
      const cheek=bell(y-1.643,.035)*smooth(z,.012,.068)*smooth(u,.012,.05)
      a[i]+=.004*Math.sign(x)*age*cheek
      a[i+1]-=.006*age*cheek
      a[i+2]-=.004*age*cheek
    }else{
      a[i+1]-=age*.012*bell(y-1.33,.09)*smooth(z,0,.088)*(1-smooth(u,.08,.21))
    }
    frame.map(a,i,x,y,z)
  }
  function point(x,y,z){
    const a=[x,y,z]
    warp(a,0,x,y,z)
    return a
  }
  return {shape,point,warp,fat,frame,layers}
}

function compose(base,recipe,strength,sculpt,sculptGain){
  const {body:p,sculpt:strokes}=recipe
  let {look}=recipe
  if(strength<1){
    look={...look}
    for(const key in look)if(typeof look[key]==='number')look[key]*=strength
  }
  const {shape,point,warp,fat,frame,layers}=anatomy(base,p,strength,look,recipe)
  const frames=[],landmarks={}
  const rig=base.rig.map(([name,parent,local,rotation])=>{
    const prev=frames[parent],q=new T.Quaternion(...rotation)
    const rest=new T.Vector3(...local)
    if(prev){rest.applyQuaternion(prev.q).add(prev.rest);q.premultiply(prev.q)}
    const pos=point(rest.x,rest.y,rest.z)
    if(frame.shoulder&&name.startsWith('clavicle_'))frame.shoulder.clavicle(pos,frame.half)
    landmarks[name]=pos
    const origin=new T.Vector3(...pos)
    frames.push({origin,rest,q})
    const offset=prev?origin.clone().sub(prev.origin).applyQuaternion(prev.q.clone().invert()):origin
    return [name,parent,offset.toArray(),rotation]
  })
  // The displacement fields share reference coordinates. Sum them once
  // before projecting into the fitted skeleton to avoid order dependence.
  const skin=sculpt(base,shape), points=skin.points.slice()
  const occlusion=skin.occlusion.slice()
  const aging=Math.max(0,(p.age-32)/53)
  const weights=base.weights.slice()
  const hinges=rig.map(([id])=>/^(lowerarm|calf|thigh)_/.test(id)?id:null)
  const pivots=new Float32Array(base.weights.length)
  for(let i=0,j=0;i<points.length;i+=3,j+=4){
    layers.skin(points,i)
    if(aging && i>=3*base.bodyCount && base.points[i+2]>.042){
      const x=Math.abs(base.points[i]),y=base.eyes[0][1]-base.points[i+1]
      const fold=bell(x-.018-.44*(y-.044),.0035)*bell(y-.06,.021)
      const lid=bell(y-.012+.11*(x-.033),.0025)*bell(x-.035,.018)
      const brow=bell(y+.033,.0018)*bell(x,.046)
      occlusion[i/3]+=aging*(.18*fold+.13*lid+.052*brow)
      points[i+2]-=aging*(.0018*fold+.001*lid)
    }
    warp(points,i,base.points[i],base.points[i+1],base.points[i+2])
    if(weights[j+1]<=0||weights[j]<=0)continue
    const a=base.joints[j],b=base.joints[j+1]
    if(a===b)continue
    if(frame.shoulder&&rig[a][0]==='spine_03'&&rig[b][0].startsWith('upperarm_')){
      const delta=Math.abs(points[i])-frame.half
      const width=.069*frame.scale*(1+.12*shape.mass+.10*shape.muscle)
      const blend=smooth(delta,-width,width)*smooth(base.points[i+1],1.26,1.39)
      weights[j+1]=T.MathUtils.lerp(weights[j+1],blend,.35*strength*4*weights[j]*weights[j+1])
      weights[j]=1-weights[j+1]
    }
    const id=hinges[a]?.startsWith('calf')?hinges[a]:hinges[b]??hinges[a]
    if(!id)continue
    const arm=id.startsWith('lowerarm'),hip=id.startsWith('thigh')
    const pair=arm?'upperarm':hip?'pelvis':'thigh'
    if(![rig[a][0],rig[b][0]].some(n=>n.startsWith(pair)))continue
    const axis=arm?0:1,pivot=landmarks[id]
    const d=(points[i+axis]-pivot[axis])*(arm?Math.sign(pivot[0]):1)
    const half=(arm?.063:hip?.101:.075)*(1+.14*shape.mass)*frame.scale
    const influence=smooth(d+(hip?.055:0),-half,half)
    const f=T.MathUtils.lerp(weights[j+1],influence,.64)
    weights[j]=1-f
    weights[j+1]=f
    pivots.set(pivot,j)
    pivots[j+3]=(hip?.56:.88)*4*f*(1-f)
  }
  const brows={...base.brows,points:base.brows.points.slice()}
  for(let i=0;i<brows.points.length;i+=3)warp(brows.points,i,base.brows.points[i],base.brows.points[i+1],base.brows.points[i+2])
  for(let i=0;i<brows.points.length;i+=3){
    const x=Math.abs(base.brows.points[i])
    const dy=.005*frame.headScale*look.brow*bell(x-.042,.016)
    brows.points[i+1]+=dy
    brows.points[i+2]+=Math.max(0,-dy*.36)
  }
  const earStart=base.bodyCount+base.headGrid.columns*base.headGrid.latitude.length
  for(let i=3*earStart;i<points.length;i+=3){
    const h=base.points[i+1]-base.eyes[0][1]+.012
    const u=Math.abs(base.points[i])
    points[i]+=Math.sign(points[i])*.0055*frame.headScale*look.earFlare*smooth(u,.077,.094)
    points[i+1]+=h*.18*frame.headScale*look.earSize
    points[i+2]+=(base.points[i+2]+.022)*.15*frame.headScale*look.earSize
  }
  const eyes=base.eyes.map(v=>point(...v))
  const toeBeds=base.toeBeds.slice()
  for(let i=0;i<toeBeds.length;i+=3){
    toeBeds[i]=point(toeBeds[i]/1000,0,0)[0]*1000
    toeBeds[i+1]*=frame.scale
    toeBeds[i+2]*=frame.scale
  }
  const balance=balanceTrunk(base,points,p.height,frame.changes)
  const {offsets,gains}=strokes?.length?sculptSkin(base,points,strokes,sculptGain):{offsets:null}
  if(gains?.some(f=>f<1))frame.changes.set('sculpt',1-Math.min(...gains))
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(points,3))
  geometry.setIndex(base.indices)
  geometry.computeVertexNormals()
  const normals=geometry.attributes.normal.array
  geometry.dispose()
  function fitPoint(x,y,z){
    const a=skin.surfaceOffset(x,y,z)
    layers.fit(a,x,y,z)
    warp(a,0,x,y,z)
    balance?.(a,0,x,y)
    if(offsets){
      const delta=sculptOffset(strokes,x,y,z,base.eyes[0][1],gains)
      for(let k=0;k<3;k++)a[k]+=delta[k]*sculptGain
    }
    return a
  }
  const result={...skin,sculptGain,strokeGain:gains?.at(-1)??1,headScale:frame.headScale,tissues:layers.mix,adjustments:frame.changes,offsets,occlusion,pattern:base.points,points,weights,rig,brows,eyes,toeBeds,normals,pivots,fitPoint,headCut:point(0,base.headCut,0)[1]}
  result.physics=measureBody(result,landmarks,fat)
  result.physics.proportions=measureProportions(base,result)
  result.pelvisDelta=rig[1][2].map((v,k)=>v-base.rig[1][2][k])
  return result
}

export function composeRecipe(library,input,sculpt){
  const recipe=bodyRecipe(input),model=recipe.model
  // Always compose on the full-resolution reference, independent of rendering LOD.
  const supplied=library?.[model]
  const base=supplied?.bodyCount?(supplied.reference??supplied):humanReference(model)
  let cache=variants.get(base)
  if(!cache){
    validateTopology(base)
    variants.set(base,cache=new Map())
  }
  const key=JSON.stringify(recipe)
  if(cache.has(key))return cache.get(key)
  let fault
  const repairs=[]
  const attempts=[[1,1]]
  if(recipe.sculpt?.length)attempts.push([1,.65],[1,.32],[1,0])
  for(const strength of [.72,.4,0])attempts.push([strength,strength])
  for(const [strength,sculptGain] of attempts){
    const result=compose(base,recipe,strength,sculpt,sculptGain)
    fault=bodyFault(result.physics)
    if(fault){repairs.push(fault);continue}
    result.correction=Math.max(1-strength,1-sculptGain,...result.adjustments.values())
    result.adjustments=Object.freeze([...new Set([...result.adjustments.keys(),...repairs])])
    result.recipe=recipe
    if(cache.size>=4)cache.delete(cache.keys().next().value)
    cache.set(key,result)
    return result
  }
  throw RangeError('Unusable body recipe: '+fault)
}
