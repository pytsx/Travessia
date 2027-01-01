// Unsigned, geometric flexion in radians. Average the two limbs so the
// measurement is invariant to the choice of lead leg, heading and stature.
export function shape(direction){
  const bend=(upper,lower)=>upper.angleTo(lower)
  const up=direction('pelvis','neck_01')
  const pair=side=>{
    const segment=(a,b)=>direction(a+'_'+side,b+'_'+side)
    const thigh=segment('thigh','calf')
    return [bend(up.clone().negate(),thigh),bend(thigh,segment('calf','foot')),
      bend(segment('upperarm','lowerarm'),segment('lowerarm','hand'))]
  }
  const left=pair('l'),right=pair('r')
  return [...left.map((v,i)=>(v+right[i])/2),Math.acos(Math.max(-1,Math.min(1,up.normalize().y)))]
    .map(v=>Math.round(v*10000)/10000)
}
