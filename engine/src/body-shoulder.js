import profile from './shoulder-v1.json' with {type:'json'}
import {MathUtils} from 'three'

export const shoulderProfile=profile.id
const {clamp,smoothstep:smooth}=MathUtils
const bell=(x,r)=>Math.exp(-((x/r)**2))
const cohort=model=>profile.anthropometry[model==='woman'?'female':'male']

// Ordering is fixed by the v1 contract. Condition on stature first, then
// correlate the three residual controls, without assuming a Gaussian cohort.
const [height,span,width,outer,upper,lower]=[0,1,2,3,4,5]
function conditional(r,i,j){
  return r[i][j]-r[i][height]*r[j][height]
}

function residualBasis({r}){
  const axes=[width,upper,lower]
  const l=[]
  for(const [i,a] of axes.entries()){
    const row=[]
    for(let j=0;j<=i;j++){
      const b=axes[j]
      let v=conditional(r,a,b)/Math.sqrt(conditional(r,a,a)*conditional(r,b,b))
      for(let k=0;k<j;k++)v-=row[k]*(i===j?row[k]:l[j][k])
      row.push(i===j?Math.sqrt(v):v/l[j][j])
    }
    l.push(row)
  }
  return l
}
const bases=new Map(Object.values(profile.anthropometry).map(c=>[c,residualBasis(c)]))
export function shoulderDraws(model,draw){
  const controls=['shoulderSpan','upperArmLength','forearmLength']
  const noise=controls.map(k=>1.68*(draw(k)-.5))
  return Object.fromEntries(bases.get(cohort(model)).map((row,i)=>{
    const v=row.reduce((sum,k,j)=>sum+k*noise[j],0)
    return [controls[i],Math.round(100*clamp(v,-1,1))/100]
  }))
}

// Evaluate once per fit. Beyond the central 98% keep the last supported
// proportions and scale them, instead of extrapolating the regression.
export function shoulderFit(model,p,shape,tip,strength){
  const {r,mean,sd,heightP01P99}=cohort(model)
  const h=clamp(p.height,...heightP01P99)
  const at=i=>(mean[i]+r[i][height]*sd[i]*(h-mean[height])/sd[height])*p.height/h
  const scale=p.height/1.83
  // Transfer only the change in breadth. The acromion is not the GH centre.
  const spread=.5*strength*(at(width)-.42*scale)
  const extra=strength*(at(span)/2-tip*scale)-spread
  const share=i=>sd[i]*conditional(r,i,span)
  const fraction=share(upper)/(share(upper)+share(lower))
  // External lengths include different endpoints than the two rig links.
  // Blend the external ratio with the original split, conserving total reach.
  const arm=.25112*scale+extra*fraction
  const target=(.49471*scale+extra)*at(upper)/(at(upper)+at(lower))
  const shift=.5*strength*(target-arm)
  const cap=(at(outer)-at(width))/(2*scale)
  const f=profile.fibers
  const sides=[profile.surface.rt,profile.surface.lt].map(({acromion:a,clavicale:c,axilla_ant:front,axilla_post:back})=>{
    // Ratios in the source thorax frame, with +X right. The Travessia bind
    // frame has +X left. Never copy absolute capture coordinates into bones.
    const span=Math.abs(a[0]-c[0])
    return {root:Math.abs(c[0]/a[0]),slope:(a[1]-c[1])/span,
      depth:(c[2]-a[2])/span,frontDrop:(a[1]-front[1])/span,backDrop:(a[1]-back[1])/span}
  })
  const side=x=>sides[+(x>0)]
  const fullness=strength*(1+.18*shape.mass+.14*shape.muscle)
  function clavicle(origin,half){
    const s=side(origin[0])
    origin[0]+=Math.sign(origin[0])*strength*(s.root*half-.034*scale)
    origin[1]-=strength*.17*half*s.slope
    origin[2]+=strength*.12*(s.depth*half-.085*scale)
  }
  // Millimetres in reference space. smooth cutoffs keep the neck, face,
  // elbow and hands unaffected. Same field for skin, markers and clothing.
  function relief(v,i,x,y,z){
    const u=Math.abs(x)
    if(y<1.22||y>1.56||u<.018||u>.44)return
    const s=side(x),front=smooth(z,-.11,-.01)
    const mask=smooth(u,.018,.051)*(1-smooth(u,.35,.44))*smooth(y,1.22,1.32)*(1-smooth(y,1.49,1.56))
    const ridge=1.484+(u-.034)*s.slope
    const blade=bell(u-.126+.32*(y-1.39),.048)*bell(y-1.39,.082)
    const collar=bell(y-ridge,.013)*bell(u-.106,.078)
    const drop=.176*(s.backDrop+(s.frontDrop-s.backDrop)*front)
    const fold=bell(y-ridge+drop-.45*(u-.17),.024)*bell(u-.174,.05)
    const chest=bell(y-1.373-.24*(u-.10),.056)*bell(u-.114,.62*f.pectoralis_major_clavicle)
    const fiber=f.deltoideus_posterior+(f.deltoideus_anterior-f.deltoideus_posterior)*front
    const dome=bell(u-.21-.8*cap,.83*f.deltoideus_middle)*smooth(y,1.42,1.51)
    const deltoid=bell(u-.21-cap,.68*fiber)*bell(y-1.452,.071)
    const groove=bell(u-.167+.32*(y-1.414),.015)*bell(y-1.416,.069)
    const gain=mask*fullness
    v[i+1]+=gain*(front*4*collar-(1-front)*5*blade)
    v[i+3]+=gain*(9*dome-3*fold)
    v[i+4]+=gain*((2*front-1)*(9*deltoid+4*fold)+front*(5*chest-4*groove))
  }
  return {spread,upper:extra*fraction+shift,lower:extra*(1-fraction)-shift,clavicle,relief}
}
