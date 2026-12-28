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
