// Private candidate: mechanical coefficients are separately authored, not optical PBR.
import {materialCatalogue} from './material-catalogue.js'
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
