// Second, separately reported sample. F remains frozen. G is the
// distal-shoe counterfactual for a shin contact, run only by the hook.
export const replication=[0,1,2,3,4,5].flatMap(phase=>
  [-22.5,-7.5,7.5,22.5].flatMap((angle,k)=>[false,true].map(mirror=>({
    phase,angle,mirror,pair:phase*4+k,percent:[-2.5,2.5,-2.5,2.5][k]
  }))))
