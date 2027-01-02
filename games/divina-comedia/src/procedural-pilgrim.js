import * as T from '@travessia/engine/three'

import { humanAnatomy, humanReference, createHumanBody } from '@travessia/engine/body-factory'
const tau=2*Math.PI
const rotation=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z))
const sides=[['l',1],['r',-1]]

const times={idle:2.5,talk:2.9,attack:1.5,guard:1.65,cast:.5,prepare:.54,death:2.4,hit:.34,
  'crouch-idle':2.8,'crouch-walk':2,drive:1.6,'kneel-work':5,torch:1.24,interact:2,pickup:.85,push:2.6,
  'sit-enter':1.3,'sit-idle':1.6,'sit-exit':1,'sit-talk':2.8,'walk-formal':1.32,dance:1,roll:1.45,'hit-head':.44,
  walk:1.1,run:.78,back:1.22,right:1.15,left:1.15,jump:.52,land:.42}
function motion(bones,id,duration){
  const channels=new Map(),t=[]
  const running=id==='run',walk=running||id.includes('walk')||id==='back'||id==='dance',strafe=id==='left'||id==='right'
  for(let k=0;k<=24;k++){
    const u=k/24,a=tau*u,breathe=Math.sin(a),beat=Math.sin(Math.PI*u)
    t.push(duration*u)
    const pose=new Map()
    const turn=(name,x,y,z)=>pose.set(name,rotation(x,y,z))
    const sit=id==='sit-enter'?u:id==='sit-exit'?1-u:id.startsWith('sit')||id==='drive'?1:0
    const duck=id.startsWith('crouch')||id==='kneel-work'?1:id==='land'||id==='pickup'?beat:0
    const fall=id==='death'?Math.min(1,Math.max(0,(u-.08)*2.1))**2:0
    const stride=walk?(running?.83:.45)*(id==='back'?-1:1):0
    const recoil=id.startsWith('hit')?beat:0
    const strike=id==='attack'?Math.sin(Math.PI*Math.min(1,u*1.24))**2:0
    turn('pelvis',-fall*1.55+duck*.22,0,walk?.04*breathe:0)
    turn('spine_01',.025*breathe+(running?.21:0)-.32*recoil+.17*duck,-.18*stride*breathe,0)
    turn('spine_03',.02*Math.sin(a+.4),strike*.8+.2*stride*breathe,0)
    turn('Head',id.includes('talk')?.09*Math.sin(a*3):.03*breathe,-.18*strike,0)
    for(const [side,s] of sides){
      const cycle=s*Math.cos(a),lift=Math.max(0,-s*breathe)
      const swing=stride*cycle,hop=id==='jump'?beat*(s>0?1:.45):0
      const bend=.093+lift*Math.abs(stride)*1.37+duck*1.12+hop+sit*1.4
      const out=strafe?.4*cycle*(id==='left'?1:-1):0
      turn('thigh_'+side,-swing-.5*bend-.85*sit-.3*hop,0,out)
      turn('calf_'+side,bend,0,0)
      turn('foot_'+side,-.5*bend+.85*sit,0,-out)
      let raise=(running?.16:.06)+swing*1.18,bendArm=running?.85+.32*swing:.25-.3*swing,spread=.15
      if(id==='guard'||id==='push'||id==='drive'){raise=.79;bendArm=.86;spread=.31}
      if(id.includes('talk')){raise=.42+.3*Math.sin(a*2+s);bendArm=.74+.3*breathe;spread=.47}
      if(id==='prepare'||id==='cast'||id==='torch'){raise=id==='cast'?1.31-.41*u:1.02;bendArm=id==='cast'?.56:1;spread=.46}
      if(id==='attack'&&s<0){raise=.22+2.5*strike;bendArm=.26+.55*strike;spread=.28+.73*strike}
      if(id==='pickup'||id==='interact'||id==='kneel-work'){raise=beat*1.2;bendArm=.17}
      if(id==='dance'||id==='roll'){raise=1.4+breathe;spread=1.1}
      turn('upperarm_'+side,-raise,0,-s*(Math.PI/2-spread))
      pose.set('lowerarm_'+side,armBend(s,bendArm))
      turn('hand_'+side,0,0,-s*.04)
      // Let the fingers cascade from index to little finger. The grip
      // solver can still override these local rotations for held props.
      const curl=running?.65:walk?.37:.28
      for(const [d,name] of ['index','middle','ring','pinky','thumb'].entries()){
        for(let j=1;j<=3;j++){
          const joint=name+'_0'+j+'_'+side
          const q=bones.get(joint).q
          const angle=(d===4?.13:curl*(.66+.17*d))*[.62,1,.62][j-1]
          pose.set(joint,q.clone().multiply(rotation(angle)).multiply(q.clone().invert()))
        }
      }
    }
    const y=.95-.44*sit-.24*duck-.81*fall+(walk||strafe?.03*Math.cos(a*2):.005*breathe)-(running?.08:.012)
    if(!channels.has('pelvis.position'))channels.set('pelvis.position',[])
    channels.get('pelvis.position').push(.027*stride*breathe,.04,y)
    for(const [name,b] of bones){
      if(!b.parent)continue
      const offset=pose.get(name)??rotation(),key=name+'.quaternion'
      // Express the change of orientation in the parent bind frame.
      const local=b.parent.q.clone().invert().multiply(offset).multiply(b.q)
      if(!channels.has(key))channels.set(key,[])
      channels.get(key).push(...local.toArray())
    }
  }
  return new T.AnimationClip(id,duration,Array.from(channels,([key,values])=>key.endsWith('.position')?
    new T.VectorKeyframeTrack(key,t,values):new T.QuaternionKeyframeTrack(key,t,values)))
}
function armBend(side,bend){
  const bind=rotation(0,0,-side*tau/4)
  return bind.clone().multiply(rotation(bend)).multiply(bind.invert())
}
let clips
export function pilgrimClips(){
  const bones=humanAnatomy()
  return clips??=Object.fromEntries(Object.entries(times).map(([id,duration])=>[id,motion(bones,id,duration)]))
}
export async function actors(){
  return {man:createHumanBody(humanReference('man')),woman:createHumanBody(humanReference('woman')),clips:pilgrimClips()}
}
