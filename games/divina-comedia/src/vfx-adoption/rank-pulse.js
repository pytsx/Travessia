// Pure presentation of the existing rank entry/landing terrain pulse.
// Host supplies the same accepted cinematic sample; no actor or gameplay tick.
import {Group,Vector3} from '@travessia/engine/three'
import {createVfx,compileVfx} from '@travessia/engine/vfx'
import {ground} from '../mundo.js'

const maxHeight=1.4,maxRadius=100
const spikePattern=Array.from({length:33},(_,i)=>(.4+Math.sin(57*(i*3))**2)/maxHeight)
const unit={min:0,max:1,default:0}
const bind=(field,input)=>({field,input,curve:[0,1]})
const common={socket:'center',basisU:'u',basisV:'v',size:maxRadius,opacity:1,duration:60,surface:.13,allowZeroRadius:true,segments:96}
export const rankPulseRecipe=compileVfx({version:2,id:'ceremony-terrain-pulse',channels:{radius:{min:0,max:maxRadius,default:0},remaining:unit,r:unit,g:unit,b:unit},components:[
  {id:'front',type:'arc',...common,width:.17,color:'#ffffff',linearTint:['r','g','b'],bind:[bind('size','radius'),bind('opacity','remaining')]},
  {id:'spikes',type:'radialSpikes',...common,width:.103,color:'#fff5d4',spikeCount:96,spikeStride:3,spikeEnd:true,
    spikePattern,spikeHeight:maxHeight,spikeTipWidth:.008,bind:[bind('size','radius'),bind('opacity','remaining'),bind('spikeHeight','remaining')]},
]})
export function rankPulsePresenter(parent){
  const root=new Group();root.name='Vinheta · pulso de terreno declarativo';parent.add(root)
  let field,id=0,closed=false
  const fx=createVfx(root,{effects:1,particles:1,segments:129,spheres:1,instances:1,height:(x,z)=>ground(field,x,z)})
  const sockets={center:new Vector3(),u:new Vector3(1,0,0),v:new Vector3(0,0,1)}
  const values={radius:0,remaining:1,r:0,g:0,b:0}
  function reset(){if(id||field){fx.reset();id=0;field=null}}
  function sample(terrain,origin,radius,color,remaining){
    if(closed)return false
    if(!terrain||!origin||![origin.x,origin.z,radius,remaining,color?.r,color?.g,color?.b].every(Number.isFinite)||
       radius<0||radius>maxRadius||remaining<0||remaining>.52||[color.r,color.g,color.b].some(v=>v<0||v>1)){
      reset();return false
    }
    if(remaining===0){reset();return true}
    field=terrain
    const f=remaining/.52
    sockets.center.set(origin.x,0,origin.z)
    Object.assign(values,{radius:radius*(1-f*f),remaining:f,r:color.r,g:color.g,b:color.b})
    if(!id)id=fx.play(rankPulseRecipe,{sockets,values})
    // Exact legacy 129 primitives for a finite host frame. No elapsed game
    // clock or optional distance LOD: the bounded cinematic pulse stays native.
    if(id)fx.update(0)
    const adopted=!!id&&fx.stats.segments===129&&fx.stats.droppedSegments===0
    if(!adopted)reset()
    return adopted
  }
  return {sample,reset,get stats(){return {...fx.stats}},
    dispose(){if(closed)return;reset();closed=true;fx.dispose();root.removeFromParent()}}
}
