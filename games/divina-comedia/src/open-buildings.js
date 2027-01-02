import {planArchitecture} from '@travessia/engine/architecture'

function cabin(hut) {
  const timber={wall:'wood'}
  const wall=(id,at,size,turn=0)=>({kind:'wall',id,at,size,turn,bind:timber})
  const elements=[
    wall('back',[0,-.55,-2],[4.2,3.45,.2]),
    wall('left',[-2,-.55,0],[3.8,3.45,.2],1),
    wall('right',[2,-.55,0],[3.8,3.45,.2],1),
    wall('front-left',[-1.4,-.55,2],[1.4,3.45,.2]),
    wall('front-right',[1.4,-.55,2],[1.4,3.45,.2]),
    {id:'entry',kind:'door',open:true,at:[0,-.15,2],size:[1.4,3.05,.2]},
    {id:'roof',kind:'roof',at:[0,2.9,0],size:[5,hut?2.2:1.3,5]},
  ]
  for(const x of [-1.85,1.85])elements.push({id:x<0?'oak':'ash',kind:'column',trim:true,at:[x,-.4,2.3],size:[.32,3.3,.32]})
  return {version:1,seed:37,elements,palette:{wood:hut?'#624135':'#986339',tile:hut?'#315f63':'#7e3925',frame:'#cca567',wall:'#705344'}}
}

function crossing(turn) {
  return {version:1,seed:9,palette:{wood:'#844329',metal:'#cc913e',stone:'#7c7062'},elements:[
    {id:'span',kind:'walkway',at:[0,0,0],turn,size:[14,1.2,4.2],count:20},
    {id:'threshold',kind:'arch',at:turn?[0,0,-7.6]:[7.6,0,0],turn:1-turn,size:[5.3,5.5,.9]},
  ]}
}
// A pair of broken colonnades leaves the approach, the duel and an
// unobstructed line to the bridge on the central axis.
function shrine(){
  const elements=[]
  for(const x of [-10,10]){
    const side=x<0?'left':'right'
    for(const [j,h] of [6.8,2.6,5.1,6.8].entries())
      elements.push({id:side+j,kind:'column',trim:true,at:[x,0,j*7-11],size:[1.4,h,1.4]})
    elements.push({id:side+'-portal',kind:'arch',at:[x,0,6.5],turn:1,size:[5.6,5.2,1]})
  }
  return {version:1,seed:1265,palette:{stone:'#ac997e',wall:'#685c59'},elements}
}
export const designs={hut:cabin(true),shelter:cabin(false),forward:crossing(1),return:crossing(0),shrine:shrine()}
const plans=new Map()

// The native KCC and projectile casts take the actual cuboids. The existing
// planar steering tests see a row of short footprints along each wall.
export function structureSolids(site) {
  const {design,x,y,z}=site
  if(!plans.has(design))plans.set(design,planArchitecture(designs[design]))
  return boxObstacles(plans.get(design).colliders,x,y,z)
}

export function boxObstacles(colliders,x=0,y=0,z=0,walkable=false,deck=0) {
  const solids=[]
  for(const c of colliders){
    const native={...c,x:x+c.x,z:z+c.z,bottom:y+c.bottom,top:y+c.top}
    const high=walkable||c.bottom-deck>2||c.top-deck<.38
    const long=Math.max(c.halfX,c.halfZ),alongX=c.halfX>c.halfZ
    const n=high?1:Math.ceil(long/.15)
    for(let i=0;i<n;i++){
      const offset=((i+.5)*2/n-1)*long
      solids.push({kind:'building',x:native.x+(alongX?offset:0),z:native.z+(alongX?0:offset),
        r:high?0:Math.max(.1,Math.min(c.halfX,c.halfZ),long/n),native:i===0?native:null,high})
    }
  }
  return solids
}
