// Private candidate: mechanical coefficients are separately authored, not optical PBR.
import {materialCatalogue} from './material-catalogue.js'
import {physicalStimulus} from './physical-stimuli.js'
const own=(o,k)=>Object.hasOwn(o,k),plain=o=>!!o&&Object.getPrototypeOf(o)===Object.prototype
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.getOwnPropertyDescriptor(o,k)?.enumerable&&own(Object.getOwnPropertyDescriptor(o,k),'value'))
const inRange=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b
const schema=['version','densityKgM3','friction','restitution','excavationJPerM3','placementJPerM3']
export function physicalMaterialProfile(input){
 if(!exact(input,schema)||input.version!==1||!inRange(input.densityKgM3,1,30000)||!inRange(input.friction,0,4)||
  !inRange(input.restitution,0,1)||!inRange(input.excavationJPerM3,1,1e9)||!inRange(input.placementJPerM3,1,1e9))
  throw RangeError('Invalid mechanical material profile')
 return Object.freeze({...input})
}
export function createPhysicalMaterialCatalogue(input){
 if(!plain(input)||Reflect.ownKeys(input).length>128||Reflect.ownKeys(input).some(k=>typeof k!=='string'||!own(materialCatalogue,k)||
  !Object.getOwnPropertyDescriptor(input,k)?.enumerable||!own(Object.getOwnPropertyDescriptor(input,k),'value')))
  throw RangeError('Invalid mechanical material catalogue')
 return Object.freeze(Object.fromEntries(Object.entries(input).map(([id,row])=>[id,physicalMaterialProfile(row)])))
}
// Uniform solid primitives only; volume is actual declared closed geometry.
export function physicalPrimitiveMaterial(profile,geometry){
 const p=physicalMaterialProfile(profile), {shape,r,height,halfX,halfZ}=geometry??{}
 const positive=x=>inRange(x,.001,1000)
 let volumeM3
 if(shape==='ball'&&positive(r)&&height===2*r)volumeM3=4*Math.PI*r**3/3
 else if(shape==='cylinder'&&positive(r)&&positive(height))volumeM3=Math.PI*r*r*height
 else if(shape==='box'&&positive(halfX)&&positive(halfZ)&&positive(height))volumeM3=4*halfX*halfZ*height
 else throw RangeError('Invalid mechanical primitive')
 const mass=p.densityKgM3*volumeM3
 if(!inRange(mass,1e-5,1e8))throw RangeError('Mechanical primitive mass outside native pilot bounds')
 return Object.freeze({volumeM3,mass,friction:p.friction,restitution:p.restitution})
}
export function materialEditWork(profile,mode,volumeM3){
 const p=physicalMaterialProfile(profile)
 if(!['dig','fill'].includes(mode)||!inRange(volumeM3,0,1e9))throw RangeError('Invalid mechanical work proposal')
 return volumeM3*(mode==='dig'?p.excavationJPerM3:p.placementJPerM3)
}
// Author-calibrated prototype parameters, not geotechnical field measurements;
// exact rock types/moisture/grain packing require their own calibration data.
export const prototypePhysicalMaterials=createPhysicalMaterialCatalogue({
 'river-sand':{version:1,densityKgM3:1600,friction:.48,restitution:.10,excavationJPerM3:1800,placementJPerM3:600},
 'dry-loam':{version:1,densityKgM3:1550,friction:.68,restitution:.05,excavationJPerM3:4200,placementJPerM3:1300},
 'fractured-scree':{version:1,densityKgM3:2200,friction:.82,restitution:.28,excavationJPerM3:36000,placementJPerM3:4200}
})

// Extension by palette ID. Keep v1 mechanical recipes (including save keys)
// byte-stable. Restitution is the existing normal elasticity coefficient.
export function materialResistance(row){
 const keys=['version','yieldJ','ruptureJ','damping','cohesion','moisture']
 if(!exact(row,keys)||row.version!==1||!inRange(row.yieldJ,0,1e8)||!inRange(row.ruptureJ,row.yieldJ,1e8)||
   ![row.damping,row.cohesion,row.moisture].every(x=>inRange(x,0,1)))throw RangeError('Invalid material resistance')
 return Object.freeze({...row})
}
export const prototypeResistance=Object.freeze({
 'river-sand':materialResistance({version:1,yieldJ:2,ruptureJ:8,damping:.10,cohesion:.04,moisture:.10}),
 'dry-loam':materialResistance({version:1,yieldJ:20,ruptureJ:60,damping:.18,cohesion:.32,moisture:.15}),
 'fractured-scree':materialResistance({version:1,yieldJ:800,ruptureJ:1800,damping:.08,cohesion:.85,moisture:.02})
})

// Pure, isotropic upper bound. The terrain measures the actual clipped volume
// and debits only the work it accepts. A proposal never spends that budget.
export function materialResponse(input,profile,resistance,local){
 const s=physicalStimulus(input),p=physicalMaterialProfile(profile),r=materialResistance(resistance)
 if(!exact(local,['availableM3',...(own(local,'moisture')?['moisture']:[])])||
    !inRange(local.availableM3,0,1e9)||own(local,'moisture')&&!inRange(local.moisture,0,1))
   throw RangeError('Invalid local material state')
 const moisture=local.moisture??r.moisture
 // Moisture increases effective cohesion in this limited, unsaturated model.
 const coupling=(1-p.restitution**2)*(1-r.damping)
 const delivered=s.mode==='impact'?s.energyJ*coupling:0
 const factor=1+r.cohesion*(1+moisture)
 const yieldJ=r.yieldJ*factor,ruptureJ=r.ruptureJ*factor
 const fracture=delivered>ruptureJ
 // Rupture changes the allowed motion, not a second energy debit. The
 // conservative excavation cost keeps the mobilised volume monotonic.
 const thresholdJ=yieldJ,unitJ=materialEditWork(p,'dig',1)
 const cap=Math.min(local.availableM3,4*Math.PI*s.radiusM**3/3)
 const volumeM3=Math.min(cap,Math.max(0,delivered-thresholdJ)/unitJ)
 const workJ=Math.min(volumeM3*unitJ,Math.max(0,delivered-thresholdJ))
 const onsetJ=volumeM3>0?thresholdJ:0
 return Object.freeze({version:1,kind:volumeM3===0?'none':fracture?'remove':'deform',
   volumeM3,massKg:p.densityKgM3*volumeM3,inputJ:s.energyJ,deliveredJ:delivered,onsetJ,workJ,
   remainingJ:Math.max(0,s.energyJ-onsetJ-workJ),yieldJ,ruptureJ})
}
