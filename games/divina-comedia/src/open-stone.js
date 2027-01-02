import {rockContacts} from '@travessia/engine/rock-contacts'

// Nested latitude rings share their vertices at both distances. Wind erosion
// flattens the crest and exposes longer shoulders along the bedding plane.
function outcrop(n){
  const data=[],faces=[]
  for(let j=0;j<=n;j++){
    const v=j/n,b=Math.PI*v,r=Math.sin(b)**.74
    for(let i=0;i<=n*2;i++){
      const a=Math.PI*i/n,k=1+.09*Math.cos(3*a+b)+.052*Math.sin(7*a-2*b)+.046*Math.sin(5*b+a)
      const x=Math.cos(a)*r*k,z=Math.sin(a)*r*k
      data.push(.115*x,.067-.068*Math.cos(b)+.009*x-.004*z+.003*r*Math.sin(5*a),.177*z,i/n,v)
      if(i&&j){
        const d=data.length/5-1,c=d-1,b=d-n*2-1,a=b-1
        if(j>1)faces.push(a,c,b)
        if(j<n)faces.push(b,c,d)
      }
    }
  }
  return [data,faces]
}
export const stoneLods=[outcrop(12),outcrop(6)]
const [data,indices]=stoneLods[0]
export const {contact:rockVegetationContact,overhang:rockVegetationContactOverhang}=
  rockContacts(data.filter((_,i)=>i%5<3),indices)
