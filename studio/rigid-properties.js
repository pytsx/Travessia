// Optional authored native rigid-body properties. Geometry, support, collision
// eligibility, KCC proxies and the Rapier integration remain host-owned.
export const rigidPropertyFields=Object.freeze([
 Object.freeze({key:'mass',label:'Massa (kg)',min:.01,max:100}),
 Object.freeze({key:'friction',label:'Atrito',min:0,max:1}),
 Object.freeze({key:'restitution',label:'Restituição',min:0,max:1}),
])
const keys=new Set([...rigidPropertyFields.map(f=>f.key),'fluid'])
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value))
export const supportsRigidProperties=e=>!!e&&['block','ball'].includes(e.kind)&&e.solid===true
export const supportsRigidMass=e=>supportsRigidProperties(e)&&(e.kind==='ball'||e.dynamic===true)
export function validateRigidProperties(entity){
 const value=entity?.rigidProperties
 if(value===undefined)return undefined
 if(!supportsRigidProperties(entity))throw Error('Propriedades físicas exigem uma esfera ou bloco sólido.')
 if(!plain(value)||value.version!==1||Object.keys(value).some(k=>k!=='version'&&!keys.has(k))||!rigidPropertyFields.some(f=>Object.hasOwn(value,f.key))&&!Object.hasOwn(value,'fluid'))throw Error('Propriedades físicas inválidas.')
 const validated={version:1}
 for(const {key,min,max,label} of rigidPropertyFields){
  if(!Object.hasOwn(value,key))continue
  const n=value[key]
  if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)throw Error(`${label}: valor fora de ${min}–${max}.`)
  if(key==='mass'&&!supportsRigidMass(entity))throw Error('Massa só pode ser autorada em um corpo dinâmico.')
  validated[key]=n
 }
 if(Object.hasOwn(value,'fluid')){
  const f=value.fluid
  if(!supportsRigidMass(entity)||!plain(f)||Object.keys(f).length!==2||
     !Object.hasOwn(f,'version')||!Object.hasOwn(f,'dragCoefficient')||f.version!==1||
     typeof f.dragCoefficient!=='number'||!Number.isFinite(f.dragCoefficient)||f.dragCoefficient<0||f.dragCoefficient>3)
    throw Error('Flutuação experimental exige corpo dinâmico sólido e arrasto entre 0 e 3.')
  validated.fluid=Object.freeze({version:1,dragCoefficient:f.dragCoefficient})
 }
 return Object.freeze(validated)
}
// Only explicit fields are forwarded. No authored profile means exactly the
// engine/host legacy defaults, including block scale³ and sphere mass 1.
export function compileRigidProperties(entity){
 const validated=validateRigidProperties(entity)
 if(!validated)return {}
 const {version,...overrides}=validated
 return overrides
}
// Immutable edit proposal; null removes only this override and restores the
// current engine/host default. Invalid changes never mutate the source.
export function withRigidProperty(entity,key,value){
 if(!keys.has(key))throw Error('Propriedade física desconhecida.')
 if(!supportsRigidProperties(entity))throw Error('Selecione uma esfera ou bloco sólido.')
 const profile={...(validateRigidProperties(entity)??{version:1})}
 if(value===null)delete profile[key];else profile[key]=value
 const result={...entity}
 if(Object.keys(profile).length===1)delete result.rigidProperties
 else result.rigidProperties=profile
 validateRigidProperties(result)
 return result
}
