// Proposed isolated Studio authoring contract; no shared host wiring yet.
// Yaw is radians, like the engine humanoidBody. Elevation comes from native field.
import {blocked} from '@travessia/engine'
const legacy=Object.freeze({x:0,z:7,yaw:0})
export function validatePlayerSpawn(value){
 if(value===undefined)return undefined
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==4||Object.keys(value).some(k=>!['version','x','z','yaw'].includes(k))||value.version!==1||![value.x,value.z,value.yaw].every(Number.isFinite)||Math.abs(value.yaw)>Math.PI)throw new RangeError('Ponto inicial inválido: use versão 1, coordenadas x/z e yaw em radianos.')
 return value
}
export function resolvePlayerSpawn(value,{field,obstacles=[],radius=.36,maxStep=.28}={}){
 if(validatePlayerSpawn(value)===undefined)return {position:{...legacy},legacy:true}
 const {x,z,yaw}=value,position={x,z,yaw},body={...position,y:0,r:radius}
 if(!field?.bounds||typeof field.height!=='function'||![field.bounds.x,field.bounds.z,radius,maxStep].every(Number.isFinite)||radius<=0||maxStep<0||Math.abs(x)+radius>field.bounds.x||Math.abs(z)+radius>field.bounds.z)throw new RangeError('Ponto inicial fora do terreno jogável.')
 const base=field.height(x,z),samples=[base]
 for(let i=0;i<8;i++){const a=i*Math.PI/4;samples.push(field.height(x+radius*Math.cos(a),z+radius*Math.sin(a)))}
 if(!samples.every(Number.isFinite)||samples.some(h=>Math.abs(h-base)>maxStep))throw new RangeError('Ponto inicial sem apoio seguro no terreno.')
 if(blocked(obstacles,body,body,radius))throw new RangeError('Ponto inicial bloqueado por objeto físico.')
 if((field.submerged?.(body,0,1)??0)>.01||(field.shallowWater?.submerged?.(body,0,1)??0)>.01)throw new RangeError('Ponto inicial submerso.')
 return {position,ground:base,legacy:false}
}
