import { shoulderProfile, shoulderDraws } from './body-shoulder.js'
import { sculptStrokes } from './body-sculpt.js'
import { bodyAttributes } from './body-attributes.js'

export const recipeAttributes=Object.freeze([
  'height','age','torso','shoulderSpan','hipSpan','upperArmLength','forearmLength',
  'thighLength','shinLength','fat',...bodyAttributes,
])
export const controlRange=key=>key==='height'?[1.48,2.12,1.83]:key==='age'?[18,85,30]:[-1,1,0]

// A fresh stream per channel makes saved seeds independent of field order.
function draw(seed,key){
  let x=seed^2166136261
  for(let i=0;i<key.length;i++)x=Math.imul(x^key.charCodeAt(i),16777619)
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return ((x^(x>>>16))>>>0)/4294967296
}
export const hairStyles={sweep:'Ondas laterais',crop:'Curto',fringe:'Franja',curl:'Cachos',shaved:'Raspado'}
export const features={faceWidth:'Largura do rosto',chin:'Queixo',eyeSpan:'Distância dos olhos',eyeTilt:'Inclinação dos olhos',brow:'Arco da sobrancelha',earSize:'Tamanho das orelhas',earFlare:'Abertura das orelhas'}
export const swatches={
  skin:['#f3ceb1','#d7a17d','#c58b66','#aa7050','#8a523c','#683d30','#492d27'],
  hair:['#211819','#44271e','#78412a','#ac5830','#bd9055','#d9b87f','#aea49d'],
  iris:['#39221b','#734321','#ab753f','#566535','#31706c','#467297','#74818b'],
  fabric:['#a12227','#73314c','#513866','#274e74','#226456','#2c2c36','#d3be94'],
  lining:['#452c25','#68202e','#322541','#1a3056','#133b33','#191923','#d1bc92'],
  trim:['#e3aa53','#c68560','#dbbba1','#d4d8dd','#8aa995','#71667e','#45424b']
}
const validObject=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).every(k=>keys.includes(k))
function colors(input,keys,defaults){
  const values={}
  for(const k of keys){
    const value=Object.hasOwn(input,k)?input[k]:defaults[k]
    if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))throw RangeError('Invalid color '+k)
    values[k]=value.toLowerCase()
  }
  return values
}
function appearance(input={},seed,model){
  const keys=['skin','hair','iris']
  if(!validObject(input,['style',...keys,...Object.keys(features)]))throw RangeError('Invalid appearance')
  const pick=(key,list)=>list[Math.floor(draw(seed,key)*list.length)]
  const defaults=seed===null?{skin:model==='woman'?'#d7a17d':'#c58b66',hair:'#44271e',iris:'#734321'}:
    Object.fromEntries(keys.map(k=>[k,pick(k,swatches[k])]))
  const {style=seed===null?'sweep':pick('style',Object.keys(hairStyles))}=input
  if(typeof style!=='string'||!Object.hasOwn(hairStyles,style))throw RangeError('Invalid hair style')
  const look={style,...colors(input,keys,defaults)}
  for(const k of Object.keys(features)){
    const value=Object.hasOwn(input,k)?input[k]:seed===null?0:Math.round(180*draw(seed,k)-90)/100
    if(!Number.isFinite(value)||Math.abs(value)>1)throw RangeError('Invalid feature '+k)
    look[k]=value
  }
  return Object.freeze(look)
}
function clothing(input){
  const keys=['fabric','trim','lining']
  if(!validObject(input,['cut','hood','cape',...keys]))throw RangeError('Invalid outfit')
  const {cut='pilgrim',hood=false,cape=true}=input
  if(!['pilgrim','travel','ceremony'].includes(cut)||typeof hood!=='boolean'||typeof cape!=='boolean')
    throw RangeError('Invalid garment')
  return Object.freeze({cut,hood,cape,...colors(input,keys,{fabric:'#a12227',trim:'#e3aa53',lining:'#452c25'})})
}
export function bodyRecipe(input={}){
  if(!input || Object.getPrototypeOf(input)!==Object.prototype ||
    Object.keys(input).some(k=>!['version','seed','model','referenceProfile','body','sculpt','look','outfit'].includes(k)))throw TypeError('Invalid body recipe')
  const {version=1,seed=null,model='man',referenceProfile,body={}}=input
  if(version!==1 || (referenceProfile!==undefined && referenceProfile!==shoulderProfile) || !['man','woman'].includes(model) ||
    seed!==null && (!Number.isInteger(seed)||seed<0||seed>4294967295) ||
    !body || Object.getPrototypeOf(body)!==Object.prototype ||
    Object.keys(body).some(k=>!recipeAttributes.includes(k)))throw RangeError('Invalid body recipe')
  const residuals=referenceProfile&&seed!==null?shoulderDraws(model,key=>draw(seed,key)):{}
  const params={}
  for(const key of recipeAttributes){
    const [min,max,neutral]=controlRange(key)
    let v=neutral
    if(Object.hasOwn(body,key))v=body[key]
    else if(Object.hasOwn(residuals,key))v=residuals[key]
    else if(seed!==null){
      v=min+(max-min)*(.08+.84*draw(seed,key))
      v=key==='age'?Math.round(v):Math.round(v*100)/100
    }
    if(!Number.isFinite(v)||v<min||v>max)throw RangeError('Invalid body recipe.'+key)
    params[key]=v
  }
  const sculpt=input.sculpt===undefined?[]:sculptStrokes(input.sculpt)
  return Object.freeze({version,model,seed,...(referenceProfile?{referenceProfile}:{}),body:Object.freeze(params),look:appearance(input.look,seed,model),
    ...(input.outfit===undefined?{}:{outfit:clothing(input.outfit)}),...(sculpt.length?{sculpt}:{})})
}
