import {Matrix4, Quaternion, Vector3, MathUtils} from 'three'
import {limbSolver} from './locomotion.js'
import {createHandGestureSampler} from './hand-poses.js'

// Relative to shoulder midpoint, in units of arm span (shoulder to wrist).
// Sign is reflected in the anatomical plane, never by negating a quaternion.
// shift, sink, advance, spine pitch, opening yaw, side bend, head pitch.
const phrases={
  wave:   [.079,.019,.025,.046,.19,.071,-.052],
  beckon: [-.066,.043,.09,.135,.23,-.068,-.08],
  point:  [-.10,.028,.098,.081,.34,-.05,-.026],
  greet:  [.062,.054,.034,.18,.085,.025,.155],
}
const smooth=MathUtils.smootherstep, mix=MathUtils.lerp
const V=()=>new Vector3(),Q=()=>new Quaternion()
const contactLoad={brace:.032,push:.074,pull:-.058,reach:.045,pickup:.035,carry:-.014,release:.022}
const reactionLoad={surprise:-.04,imbalance:.045,stumble:.07,recover:-.022}
const interval=(a,b)=>a && b && a.side===b.side && !a.target && !b.target &&
  phrases[a.action] && phrases[b.action] && a.intensity>0 && b.intensity>0 &&
  Math.abs(a.end-b.at)<1e-8 ? Math.min(.235,a.duration*.22,b.duration*.22) : 0

// Compiled on demand, and only for a request from the body compositor.
export function expressiveMotion(root,bones,clips,hands,lean){
  const solver=limbSolver(), model=Q(), frame=Q(), parent=Q()
  const center=V(),goal=V(),x=V(),y=V(),z=V(),front=V(),tmp=V(),basis=new Matrix4()
  const limbs={}
  for(const side of ['l','r']){
    const bone=id=>bones[id+'_'+side]
    const fingers=['index','middle','ring','pinky'].map(digit=>{
      const name='grasp-'+side
      const mask=[1,2,3].map(n=>digit+'-'+n)
      return createHandGestureSampler(bones,clips,hands,{...hands.gestures[name],mask:{[side]:mask}})
    })
    const arm=['upperarm','lowerarm','hand',...['thumb','index','middle','ring','pinky'].flatMap(d=>[1,2,3].map(n=>d+'_0'+n))].map(id=>({bone:bone(id),rest:Q(),from:Q()}))
    limbs[side]={arm,fingers,foot:bone('foot'),hip:bone('thigh'),knee:bone('calf'),pos:V(),orientation:Q(),
      joint:{plane:.26,minBend:.08,maxBend:2.5},sign:side==='l'?1:-1,
      length:bone('lowerarm').position.length()+bone('hand').position.length(),
      palm:createHandGestureSampler(bones,clips,hands,'palm-'+side)}
  }
  const legs=[limbs.l,limbs.r]
  const input={gain:1}, options={wrist:true,pole:0}
  function weight(dx,dy,dz,twist,dt){
    if(!dx&&!dy&&!dz&&!twist)return
    for(const l of legs){
      l.foot.getWorldPosition(l.pos)
      l.foot.getWorldQuaternion(l.orientation)
    }
    const hip=bones.pelvis
    parent.copy(hip.parent.getWorldQuaternion(frame)).invert().multiply(model)
    hip.position.add(tmp.set(dx,dy,dz).applyQuaternion(parent))
    lean(hip,0,twist,-dx*.45)
    hip.updateWorldMatrix(true,true)
    front.set(0,0,1).applyQuaternion(model)
    for(const l of legs){
      l.joint.flexion=undefined
      solver(l.hip,l.knee,l.foot,l.pos,l.orientation,front,l.joint,dt)
    }
  }
  function arm(upper,step,t,strength,target){
    const {side,action}=step,l=limbs[side],s=l.sign
    const a=.64+.36*strength, extent=l.length
    const beat=Math.PI*2
    const wave=Math.sin((t-.24)*beat*2.65)*a
    const curl=.5-.5*Math.cos(beat*(t-.18)*2.65)
    const invite=smooth(curl,.035,.98)
    let amount=0
    if(action==='wave'){
      const wrist=Math.sin((t-.205)*beat*2.65)*a
      goal.set(s*(.704+.144*wave),.36+.055*wave*wave,.54-.032*wave)
      y.set(s*(.31*wrist+.09),1,.08)
      x.set(s*.08,0,1)
      options.pole=.58
    }else if(action==='beckon'){
      goal.set(s*(.525-.095*invite),-.18+.15*invite,.78-.238*invite)
      y.set(-s*.17,-.16+.71*invite,1)
      x.set(-s*.24,1,-.34*invite)
      options.pole=-.235
    }else if(action==='point'){
      const reach=1-.12*(1-smooth(t,.11,.43))-.025*smooth(t,.53,.95)
      goal.set(s*.342,.039+.035*reach,.947*reach)
      y.set(0,.105,1)
      x.set(0,-1,0)
      options.pole=.58
    }else{
      // Salutation to the chest, with a short nod, not another wave.
      goal.set(s*.29,-.28,.355)
      y.set(-s*.88,.35,-.3)
      x.set(0,0,-1)
      options.pole=1.32
      amount=.17
    }
    goal.multiplyScalar(extent)
    center.copy(bones.upperarm_l.getWorldPosition(tmp)).add(bones.upperarm_r.getWorldPosition(tmp)).multiplyScalar(.5)
    root.worldToLocal(center)
    if(target){
      y.copy(target.position)
      root.worldToLocal(y).sub(center).normalize()
      goal.copy(y).multiplyScalar(extent*.93)
      goal.x+=s*.32*extent
    }
    y.normalize()
    x.projectOnPlane(y)
    if(x.lengthSq()<1e-5)x.set(-s,0,0).projectOnPlane(y)
    x.normalize().multiplyScalar(s)
    z.crossVectors(x,y)
    frame.setFromRotationMatrix(basis.makeBasis(x,y,z)).premultiply(model)
    root.localToWorld(goal.add(center))
    upper.articulate(side,goal,frame,strength,options)
    input.gain=strength
    l.palm(t,input)
    if(action==='wave')amount=.065
    for(let i=0;i<4;i++){
      if(action==='point')input.gain=i===0?0:strength*(.61+i*.072)
      else if(action==='beckon'){
        const u=.5-.5*Math.cos(beat*((t-.18)*2.65+(i-1)*.032))
        input.gain=strength*(.04+(.72+i*.045)*smooth(u,.035,.98))
      }else input.gain=strength*amount
      if(input.gain)l.fingers[i](t,input)
    }
  }
  // A social score owns a relaxed ready pose even between strokes.
  // The host can release the whole layer with the normal cancellation fade.
  function ready(fade){
    for(const leg of legs)lean(leg.arm[0].bone,-.065*fade,0,leg.sign*.213*fade)
  }
  function apply(upper,row,recipe,dt,fade,standing,continuous){
    if(!row){ready(fade);return}
    const {step,phase,target}=row,action=step.action
    root.getWorldQuaternion(model)
    const l=limbs[step.side],s=l.sign,len=l.length
    if(!phrases[action]){
      const travel=contactLoad[action]??reactionLoad[action]
      if(standing && travel){
        const effort=row.gain*(.42+.58*Math.sin(Math.PI*phase))
        weight(s*.022*effort,-Math.abs(travel)*.46*effort,travel*effort,-s*.072*effort,dt)
      }
      return false
    }
    // The original ready stance drops both forearms into the thighs on
    // wide hips. Clear the sleeves before beginning or releasing a stroke.
    const prev=recipe.steps[step.index-1],next=recipe.steps[step.index+1]
    const start=interval(prev,step),end=interval(step,next)
    const time=phase*step.duration,left=step.duration-time
    const from=start && time<start?prev:step, to=end && left<end?next:step
    const u=from!==step?smooth(time,-start,start):to!==step?smooth(-left,-end,end):0
    const t1=from!==step?1:phase,t2=to!==step?0:phase
    const prepare=start?1:smooth(phase,0,.225)
    const finish=end?1:1-smooth(phase,.77,1)
    const intent=mix(from.intensity,to.intensity,u)*fade
    const ease=continuous?1:(start?1:smooth(phase,0,.13))*(end?1:1-smooth(phase,.84,1))*smooth(intent,0,.32)
    ready(fade*ease)
    const load=intent*prepare*finish,opening=load*(.86+.14*Math.sin(phase*Math.PI))
    const stroke=(start?1:smooth(phase,.038,.325))*(end?1:1-smooth(phase,.72,.995))
    const gain=stroke*fade*(.76+.24*mix(from.intensity,to.intensity,u))*smooth(intent,0,.32)
    const p=phrases[from.action],q=phrases[to.action]
    const f=i=>mix(p[i],q[i],u)
    const wave=mix(Number(from.action==='wave'),Number(to.action==='wave'),u)
    const bow=action==='greet'?Math.sin(phase*Math.PI)**2:0
    if(standing)weight(s*f(0)*len*opening,-f(1)*len*opening,f(2)*len*opening,-s*f(4)*opening*.23,dt)
    for(const name of step.def.mask.trunk)lean(bones[name],(f(3)*.73+bow*.11)*load/3,
      -s*f(4)*opening*.26,s*f(5)*load/3)
    const look=load*(.12+f(4)*.6)
    lean(bones.neck_01,(f(6)*.6+bow*.105)*load,s*look,-s*.052*load)
    lean(bones.Head,(f(6)*.4+bow*.043)*load,s*look*.45,0)
    lean(bones['clavicle_'+step.side],0,-s*.12*opening,s*(.07+wave*.12)*load)
    lean(bones['upperarm_'+(step.side==='l'?'r':'l')],.11*opening,s*.06*load,0)
    if(from===to)arm(upper,step,phase,gain,target)
    else{
      // Blend independently solved rotations through the junction. Avoid
      // interpolating opposing palm normals through a zero vector.
      for(const r of l.arm)r.rest.copy(r.bone.quaternion)
      arm(upper,from,t1,gain)
      for(const r of l.arm){r.from.copy(r.bone.quaternion);r.bone.quaternion.copy(r.rest)}
      arm(upper,to,t2,gain)
      for(const r of l.arm)r.bone.quaternion.slerp(r.from,1-u)
    }
    return true
  }
  return apply
}
