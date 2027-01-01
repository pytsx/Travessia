// Generic rig pose clocks for presentation/fixed authority transitions.
// A fixed pose writer advances the *last sampled* time, not a private reset.
// The presentation writer adopts that time on reentry without advancing it a
// second time. A pooled rig's reset clears both writer histories.
export function createPoseClock(initialTime=0){
  if(!Number.isFinite(initialTime)||initialTime<0)throw RangeError('Invalid initial pose clock')
  let time=initialTime,lastPresentation=null,presentedTime=0,shifted=false,writer=null
  return {
    presentation(nominal){
      if(!Number.isFinite(nominal)||nominal<0||lastPresentation!==null&&nominal<lastPresentation)
        throw RangeError('Invalid presentation pose clock')
      // With no cross-writer alignment preserve nominal time bit-for-bit.
      // After alignment advance from the previous mapped sample by a
      // nonnegative nominal delta, avoiding offset-roundoff on repeated t.
      let resolved=shifted?presentedTime+(nominal-lastPresentation):nominal
      if(writer==='fixed'&&resolved<time){shifted=true;resolved=time}
      if(resolved<time)throw RangeError('Pose clock cannot move backwards')
      lastPresentation=nominal;presentedTime=resolved;writer='presentation';time=resolved;return time
    },
    fixed(dt){
      if(!Number.isFinite(dt)||dt<=0||dt>.25)throw RangeError('Invalid fixed pose step')
      time+=dt;writer='fixed';return time
    },
    get time(){return time},
    reset(){time=0;lastPresentation=null;presentedTime=0;shifted=false;writer=null},
  }
}

// A cyclic layer can lose its input instantly (release, target change).
// Ease out from the last displayed contribution, on the existing pose
// clock. Never filter the task's progress or the physical support itself.
export function createPoseRelease(seconds){
  if(!Number.isFinite(seconds)||seconds<=0)throw RangeError('Invalid release duration')
  let last,held=false,output=0,start=0,initial=0
  function reset(){last=undefined;held=false;output=initial=0}
  function sample(time,weight,active){
    if(!Number.isFinite(time)||!Number.isFinite(weight)||weight<0||weight>1)
      throw RangeError('Invalid pose release sample')
    if(time<last)reset()
    if(held&&!active){initial=output;start=last}
    held=active
    last=time
    const u=Math.min(1,Math.max(0,(time-start)/seconds))
    const tail=initial*(1-u*u*(3-2*u))
    output=Math.max(weight,tail)
    if(weight>=tail)initial=0
    return output
  }
  return {sample,reset}
}
