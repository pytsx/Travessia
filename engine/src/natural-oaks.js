/*!
 * Tallo v1.0.0, Jucker et al. (2022), doi:10.1111/gcb.16302
 * https://doi.org/10.5281/zenodo.6637599 • CC BY 4.0
 * https://creativecommons.org/licenses/by/4.0/ • Travessia: subset, quantiles,
 * joint log regressions. Niinemets & Valladares (Figshare 3565671.v1, CC0),
 * USDA NRCS PLANTS and USDA FPL-GTR-190 Table 5-3a. See science/oaks.
 */
import pack from './oak-profiles.json' with {type:'json'}
import {clamp,random} from './physics.js'

if(pack.version!==1||pack.domain!=='oak')throw RangeError('Unsupported oak profiles')
const species=Object.keys(pack.profiles)
for(const row of Object.values(pack.profiles)){
  for(const value of Object.values(row))if(Array.isArray(value))Object.freeze(value)
  Object.freeze(row)
}
export const oakProfiles=Object.freeze(pack.profiles)
export const oakVersion=pack.version
const unit=x=>clamp(x,0,1)

// Relative ranks within this palette. A normalized rain or temperature field
// is neither mm/year nor a measured minimum in Celsius. The coefficients
// below express art direction, not probabilities of survival.
function ranks(read){
  const values=species.map(id=>read(oakProfiles[id]))
  const lo=Math.min(...values),span=Math.max(...values)-lo
  return values.map(v=>span?(v-lo)/span:.5)
}
const dry=ranks(p=>p.tolerance[1]),wet=ranks(p=>p.tolerance[2]),shade=ranks(p=>p.tolerance[0])
const rain=ranks(p=>p.rainMm[0]),cold=ranks(p=>p.coldC)
function choose(site,rand){
  const moisture=site.moisture,light=site.exposure*(1-.72*site.canopy)
  let winner=-Infinity,selected
  for(let i=0;i<species.length;i++){
    const fit=2.5*(dry[i]*(1-moisture)**2+wet[i]*moisture**2)
      +.42*(1-light)*shade[i]-.85*Math.abs(site.rain-rain[i])
      -1.8*(1-site.temperature)**2*cold[i]
    // Gumbel-max sampling keeps marginal habitats diverse without a second pass.
    const score=fit-Math.log(-Math.log(Math.max(Number.EPSILON,rand())))
    if(score>winner){winner=score;selected=species[i]}
  }
  return selected
}

// Piecewise empirical quantile, clipped to the central 90% of complete cases.
function diameter(q,p){
  const i=p<.25?0:p<.5?1:p<.75?2:3
  const a=[.05,.25,.5,.75,.95]
  return q[i]+(q[i+1]-q[i])*(clamp(p,.05,.95)-a[i])/(a[i+1]-a[i])
}

// A reference tree, sampled once during recruitment. No state shared across
// owners, pages, queries or games. Terrain age never stands in for tree age.
export function sampleOak(seed,x,z,site){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||![x,z].every(Number.isFinite))
    throw RangeError('Invalid oak address')
  if(site.reserve>=.5)return null
  if(![site.moisture,site.rain,site.exposure,site.soil,site.temperature,site.canopy,site.windLoad]
      .every(v=>Number.isFinite(v)&&v>=0&&v<=1.00001))throw RangeError('Invalid oak habitat')
  let h=seed^Math.imul(Math.round(x*1024),0x9e3779b1)^Math.imul(Math.round(z*1024),0x85ebca6b)
  h=Math.imul(h^(h>>>16),0x7feb352d)
  const rand=random((h^(h>>>15))>>>0)
  const species=choose(site,rand),p=oakProfiles[species]
  const vigor=unit(.55*site.soil+.25*site.exposure+.2*(1-site.windLoad))
  const diameterM=diameter(p.diameterM,.8*rand()+.2*vigor)
  const [a,b,c,d]=p.logFit,[l00,l10,l11]=p.residual,logD=Math.log(diameterM)
  // Truncated bivariate log-normal residuals. Limit the ratio as well as
  // both marginal ranges, even at the diameter tails.
  const length=Math.min(2.5,Math.sqrt(-2*Math.log(1-rand()))),angle=2*Math.PI*rand()
  const u=length*Math.cos(angle),v=length*Math.sin(angle)
  const heightM=clamp(Math.exp(a+b*logD+l00*u),Math.max(p.heightM[0],2*p.radiusM[0]/p.aspect[2]),
    Math.min(p.heightM[1],2*p.radiusM[1]/p.aspect[0]))
  const radiusM=clamp(Math.exp(c+d*logD+l10*u+l11*v),Math.max(p.radiusM[0],heightM*p.aspect[0]/2),
    Math.min(p.radiusM[1],heightM*p.aspect[2]/2))
  const aspect=2*radiusM/heightM
  // Bounded transfer to already scaled catalogue trees. Retain root scale
  // and stem width. Exposure to chronic wind limits vertical extension.
  const stretch=clamp(1+.38*(.65-aspect)+.09*(vigor-.5)-.1*site.windLoad,.94,1.18)
  return Object.freeze({species,diameterM,heightM,radiusM,aspect,stretch})
}
