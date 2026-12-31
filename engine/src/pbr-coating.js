import {clamp,fract,mix,noise,ramp} from './pbr-fields.js'
import {createMossLeafTile,habitualSubstrateMoisture} from './moss-substrate.js'

const indices={humidity:.68,precipitation:.56,exposure:.38,shade:.5}
export function coatingProfile(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!['moss','silt'].includes(raw.kind)||
     Object.keys(raw).some(k=>!['kind','coverage','thicknessMm','habitat'].includes(k)))
    throw RangeError('Camada inválida')
  const habitat=Object.hasOwn(raw,'habitat')?raw.habitat:{}
  if(!habitat||typeof habitat!=='object'||Array.isArray(habitat)||Object.keys(habitat).some(k=>!Object.hasOwn(indices,k)))
    throw RangeError('Habitat inválido')
  const value=(o,k,fallback,min=0,max=1)=>{
    const v=Object.hasOwn(o,k)?o[k]:fallback
    if(!Number.isFinite(v)||v<min||v>max)throw RangeError('Camada inválida · '+k)
    return v
  }
  const profile={}
  for(const k of Object.keys(indices))profile[k]=value(habitat,k,indices[k])
  return Object.freeze({kind:raw.kind,coverage:value(raw,'coverage',.5),
    thicknessMm:value(raw,'thicknessMm',raw.kind==='moss'?9:4,.25,30),habitat:Object.freeze(profile)})
}
// Long-term opportunity only. Live rain/evaporation belongs to the host's
// regional material state and never relocates these colonies.
let leaves
export function coatingSampler(r){
  const c=r.morphology.coat
  if(!c?.coverage&&!r.detail.deposits)return null
  const moss=c?.kind==='moss',s=r.seed+1203
  const {humidity,precipitation,shade,exposure}=c?.habitat??indices
  const wet=habitualSubstrateMoisture(humidity,precipitation,0)
  const opportunity=moss?ramp(.12,.62,wet)*(.54+.46*shade)*(1-.53*exposure):1
  const strength=(c?.coverage??r.detail.deposits)*opportunity
  if(!strength)return null
  const tile=moss?(leaves??=createMossLeafTile()):null
  const length=r.detail.meters,repeats=Math.max(1,Math.round(length/.12))
  const patch=Math.max(2,Math.round(length*6))
  return (u,v,p)=>{
    const macro=noise(u,v,patch,patch,s)
    const tufts=noise(u,v,patch*4,patch*5,s+3)
    const tips=noise(u,v,patch*22,patch*27,s+5)
    const shelter=.17*p.fracture+.13*p.porosity-.11*p.exposure
    const field=.62*macro+.25*tufts+.13*tips+.66*shelter+.10*p.grain
    const margin=field-(.92-.59*strength)
    const edge=ramp(-.028,.04,margin),core=ramp(-.02,.19,margin)
    if(!edge)return
    if(moss){
      // Same periodic, lanceolate leaf atlas as live colonization. Warp
      // per tuft so placement and tint break independently of the seed tile.
      const x=fract((u+.027*tufts)*repeats),y=fract((v+.034*macro)*repeats)
      const k=4*(Math.floor(256*y)*256+Math.floor(256*x))
      const leaf=tile[k]/255,tip=tile[k+1]/255,occupied=tile[k+3]/255
      const cushion=.16+.47*core+.24*tufts+.18*tips
      p.cover=edge*(.62+.22*occupied+.16*core)
      p.height+=c.thicknessMm*edge*(cushion+.43*leaf+.13*p.fracture)
      p.pigment=clamp(.04+.34*tips+.49*tip+.22*core+.26*p.grain)
      p.rough=mix(p.rough,.86-r.roughness+.10*tips-.09*leaf,p.cover)
    }else{
      const amount=edge*(.24+.53*core+.23*tips)
      p.height+=(c?.thicknessMm??3)*amount*(.4+.6*p.fracture)
      p.cover=amount;p.pigment=.36+.42*tips
      p.rough=mix(p.rough,.79-r.roughness+.11*tips,amount)
    }
  }
}
