import { shoulderFit } from './body-shoulder.js'
// Art direction for the adult Travessia rig, not population percentiles.
// Except for head units and paired ratios the denominator is standing height.
import {MathUtils} from 'three'
const {smoothstep:smooth,clamp}=MathUtils
const cache=new WeakMap()
export const proportionLimits=Object.freeze(Object.fromEntries(Object.entries({
  heads:[7,8.25], span:[.92,1.08], shoulder:[.765,.82], hip:[.50,.565], knee:[.265,.32],
  shoulderWidth:[.196,.261], upperArm:[.117,.162], forearm:[.111,.158], armRatio:[.84,1.24],
  thigh:[.208,.263], shin:[.219,.275], legRatio:[.82,1.10],
  hand:[.095,.125], foot:[.131,.18], skull:[.60,.81], eyes:[.31,.48], neck:[.41,.73],
  waist:[.104,.247], chest:[.135,.273], pelvis:[.15,.285], abdomenDepth:[.069,.196],
  eyeLine:[.46,.61], noseLevel:[.23,.56], mouthLevel:[.49,.82], jaw:[.55,.94],
  armDepth:[.032,.112], forearmDepth:[.026,.089], thighDepth:[.058,.164], calfDepth:[.041,.12],
  waistToHip:[.53,1.27], chinClearance:[.045,.098],
}).map(([k,v])=>[k,Object.freeze(v)])))

// Select sections on the *reference* only. Thus changing the stature or
// moving skin never changes which vertices define the same landmark.
function stations(base){
  if(cache.has(base))return cache.get(base)
  const sections={chin:[],skull:[],neck:[],waist:[],chest:[],pelvis:[],feet:[],jaw:[],arm:[],forearm:[],thigh:[],calf:[]}
  const {points:p,eyes,bodyCount,headGrid}=base
  const earStart=bodyCount+headGrid.columns*headGrid.latitude.length
  const marks={}
  let crown=0,tip=0
  for(let i=0;i<p.length;i+=3){
    const x=Math.abs(p[i]),y=p[i+1],z=p[i+2]
    crown=Math.max(crown,y)
    tip=Math.max(tip,x)
    if(i>=bodyCount*3 && i<earStart*3){
      const row=Math.floor((i/3-bodyCount)/headGrid.columns)
      if(Math.abs(headGrid.latitude[row]+84)<1.25)sections.jaw.push(i)
      if(marks.top==null||y>p[marks.top+1])marks.top=i
      if(x<.003&&z>.045){
        if(marks.chin==null||y<p[marks.chin+1])marks.chin=i
        if(marks.nose==null||z>p[marks.nose+2])marks.nose=i
        const h=eyes[0][1]-base.mouthDrop
        if(marks.mouth==null||Math.abs(y-h)<Math.abs(p[marks.mouth+1]-h))marks.mouth=i
      }
      if(p[i]>.03&&p[i]<.034&&z>.05&&(marks.eyes==null||Math.abs(y-eyes[0][1])<Math.abs(p[marks.eyes+1]-eyes[0][1])))marks.eyes=i
      if(x<.014&&z>.049&&y<eyes[0][1]-.075)sections.chin.push(i)
      if(Math.abs(y-eyes[0][1]-.02)<.014)sections.skull.push(i)
    }
    if(Math.abs(y-1.552)<.006&&x<.08)sections.neck.push(i)
    if(Math.abs(y-1.121)<.011)sections.waist.push(i)
    if(Math.abs(y-1.321)<.01&&x<.213)sections.chest.push(i)
    if(Math.abs(y-.923)<.009)sections.pelvis.push(i)
    if(y>1.3&&Math.abs(x-.337)<.009)sections.arm.push(i)
    if(y>1.3&&Math.abs(x-.53)<.009)sections.forearm.push(i)
    if(Math.abs(y-.717)<.009)sections.thigh.push(i)
    if(Math.abs(y-.374)<.009)sections.calf.push(i)
    if(y<.125)sections.feet.push(i)
  }
  const unit=crown-Math.min(...sections.chin.map(i=>p[i+1]))
  const result={...sections,unit,crown,tip,marks:Object.freeze(marks)}
  cache.set(base,result)
  return result
}

// Solve the frame before fitting either the bind matrices or the surface.
// Length controls are wishes. Project the pair onto both a total length
// interval and a joint ratio interval, instead of clipping the tips.
export function bodyFrame(base,p,shape,strength,recipe){
  const {unit,crown,tip}=stations(base)
  const height=p.height,s=height/1.83,breadth=.32+.68*s
  const headScale=height/((7.72+(height<1.83?1.12:.84)*(height-1.83))*unit)
  const changes=new Map()
  function bound(id,v,lo,hi){
    const result=clamp(v,lo,hi)
    if(Math.abs(v-result)>1e-8)changes.set(id,Math.abs(1-result/v))
    return result
  }
  const shoulder=recipe?.referenceProfile?shoulderFit(recipe.model,p,shape,tip,strength):null
  const half=bound('shoulderSpan',.21+(shoulder?.spread??0)/s+.031*p.shoulderSpan+.013*shape.shoulders+.008*shape.mass,.182,.234)*s
  const spread=bound('hipSpan',.015*p.hipSpan*strength+.014*shape.hips+
    .022*Math.max(0,shape.mass+.52*shape.thighs),-.018,.033)*breadth
  const reach=(tip-.70471)*s
  // A neutral recipe retains neutral reach at every stature. Allow the
  // positive travel of a short limb to reach the standard arm length.
  const arm=(rest,travel,input)=>rest*s+input*travel+Math.max(0,input)*rest*Math.max(0,1-s)
  const a=arm(.25112,.036,p.upperArmLength)+(shoulder?.upper??0)
  const b=arm(.24359,.044,p.forearmLength)+(shoulder?.lower??0)
  const total=bound('span',Math.max(a+b,1.85*b,1.82*a),Math.max(.231*height,.466*height-half-reach),Math.min(.317*height,.534*height-half-reach))
  const upper=bound('armRatio',a,Math.max(.118*height,total*.85/1.85,total-.157*height),
    Math.min(.161*height,total*1.23/2.23,total-.112*height))
  const lower=total-upper
  if(Math.abs(a-upper)+Math.abs(b-lower)>1e-7)changes.set('armRatio',Math.max(Math.abs(1-upper/a),Math.abs(1-lower/b)))
  const leg=bound('hip',.97+.037*(p.shinLength+p.thighLength)-.043*p.torso,.921,1.026)
  const ankle=.5412-Math.sqrt(.45879**2-.05**2)
  const knee=bound('knee',.5412+.038*p.shinLength-.021*p.torso,
    Math.max(.499,leg-.476,ankle+(leg-ankle)/2.082),
    Math.min(.579,leg-.386,ankle+(leg-ankle)/1.835))
  // Preserve the floor, ankle, hinge heights and the neutral gameplay rig.
  // Extra leg length is borrowed from the trunk below the shoulder girdle.
  const rise=y=>(knee-.5412)*clamp((y-ankle)/(.5412-ankle),0,1)
    +(leg-.97-knee+.5412)*clamp((y-.5412)/.4288,0,1)
    -(leg-.97)*clamp((y-.97)/.4,0,1)
  const shoulderLift=(1.83-crown)*s
  function map(a,i,x,y,z){
    const u=Math.abs(x)
    const head=smooth(y,1.41,1.565)*(1-smooth(u,.081,.172))
    const arm=smooth(y,1.18,1.37)*smooth(u,.069,.21)
    const lateral=spread*(1-smooth(y,.96,1.20))*smooth(u,0,.105)
    const span=half-.21*breadth+(upper-.25112*breadth)*clamp((u-.21)/.25112,0,1)
      +(lower-.24359*breadth)*clamp((u-.46112)/.24359,0,1)
      +(s-breadth)*Math.max(0,u-.70471)
    const axial=breadth+(headScale-breadth)*head
    const limb=Math.max(1-smooth(y,.105,.26),smooth(u,.56,.71))
    const depth=axial+(s-breadth)*limb
    const lift=(a[i+1]+rise(y))*s+shoulderLift*smooth(y,.97,1.41)
    a[i]=a[i]*axial+Math.sign(x)*(span*arm+lateral)
    a[i+1]=lift+head*(height+(a[i+1]-crown)*headScale-lift)
    a[i+2]*=depth
    if(y<.89&&u<.088){
      const min=u*.22*s*(1-smooth(y,.72,.89))
      if(a[i]*Math.sign(x)<min)a[i]=Math.sign(x)*min
    }
  }
  return {map,headScale,changes,scale:s,shoulder,half}
}

function extent(p,list,k){
  let lo=Infinity,hi=-Infinity
  for(const i of list){lo=Math.min(lo,p[i+k]);hi=Math.max(hi,p[i+k])}
  return hi-lo
}

// Fit adjacent sections to one another before the final validation. A wide
// pelvis can require a little more waist even when both fit in isolation.
// The plateau spans the measured ring. Its zero-slope ends blend into the
// next section without moving the arms, knee or the skull.
export function balanceTrunk(base,p,height,changes){
  const t=stations(base)
  const fit=(id,v,lo,hi)=>{
    const next=clamp(v,lo,hi)
    if(next!==v)changes.set(id,Math.abs(1-next/v))
    return next/v-1
  }
  const hips=extent(p,t.pelvis,0)
  const pelvis=fit('pelvis',hips,.156*height,.28*height)
  const adjusted=hips*(1+pelvis)
  const waist=fit('waist',extent(p,t.waist,0),Math.max(.108*height,.546*adjusted),Math.min(.241*height,1.24*adjusted))
  const depth=fit('abdomenDepth',extent(p,t.waist,2),.075*height,.19*height)
  const chest=fit('chest',extent(p,t.chest,0),.14*height,.268*height)
  if(!(pelvis||waist||depth||chest))return
  function fitPoint(a,i,x,y){
    if(y<.73||y>1.459)return
    const lower=smooth(y,.73,.911)-smooth(y,.935,1.106)
    const middle=smooth(y,.935,1.106)-smooth(y,1.136,1.307)
    const upper=(smooth(y,1.136,1.307)-smooth(y,1.335,1.459))*(1-smooth(Math.abs(x),.213,.281))
    a[i]*=1+pelvis*lower+waist*middle+chest*upper
    a[i+2]+=(a[i+2]+.02)*depth*middle
  }
  for(let i=0;i<base.bodyCount*3;i+=3)fitPoint(p,i,base.points[i],base.points[i+1])
  return fitPoint
}

export const facialLandmarks=base=>stations(base).marks

export function measureProportions(base,{points:p,eyes,physics}){
  const {landmarks:j,segments,height:h}=physics,t=stations(base)
  const range=(list,k)=>extent(p,list,k)
  let left=0,right=0,chin=Infinity
  for(let i=0;i<p.length;i+=3){
    left=Math.max(left,p[i])
    right=Math.min(right,p[i])
  }
  for(const i of t.chin)chin=Math.min(chin,p[i+1])
  const head=h-chin, skull=range(t.skull,0),waist=range(t.waist,0),pelvis=range(t.pelvis,0)
  const length=id=>segments[id+'_l'].length
  return Object.freeze({
    heads:h/head,span:(left-right)/h,shoulder:j.upperarm_l[1]/h,hip:j.thigh_l[1]/h,knee:j.calf_l[1]/h,
    shoulderWidth:(j.upperarm_l[0]-j.upperarm_r[0])/h,
    upperArm:length('upperarm')/h,forearm:length('lowerarm')/h,armRatio:length('upperarm')/length('lowerarm'),
    thigh:length('thigh')/h,shin:length('calf')/h,legRatio:length('thigh')/length('calf'),
    hand:(left-j.hand_l[0])/h,foot:range(t.feet,2)/h,skull:skull/head,eyes:(eyes[0][0]-eyes[1][0])/skull,
    neck:range(t.neck,0)/skull,waist:waist/h,chest:range(t.chest,0)/h,pelvis:pelvis/h,
    eyeLine:(h-eyes[0][1])/head,jaw:range(t.jaw,0)/skull,
    noseLevel:(eyes[0][1]-p[t.marks.nose+1])/(eyes[0][1]-chin),
    mouthLevel:(eyes[0][1]-p[t.marks.mouth+1])/(eyes[0][1]-chin),
    armDepth:range(t.arm,2)/h,forearmDepth:range(t.forearm,2)/h,
    thighDepth:range(t.thigh,2)/h,calfDepth:range(t.calf,2)/h,
    abdomenDepth:range(t.waist,2)/h,waistToHip:waist/pelvis,chinClearance:(chin-j.upperarm_l[1])/h,
  })
}

export function proportionFault(values){
  for(const [key,[lo,hi]] of Object.entries(proportionLimits)){
    if(!(values[key]>=lo&&values[key]<=hi))return key
  }
  return null
}
