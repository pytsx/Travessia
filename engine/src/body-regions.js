import * as T from 'three'

// Local muscle synergies on the anatomical reference. Each ellipsoid has
// a compact support, a direction of pull and a signed displacement in mm.
// Antagonists share a driver with opposite signs. The envelope is zero
// with a zero derivative on its boundary.
const fields=[
  ['upperarm',[
    // deltoid, pectoralis major, latissimus, rotator cuff
    [215,1460,-60,83,76,85,3,4,1],
    [104,1360,66,103,91,97,-2,3,5],
    [130,1270,-130,91,178,92,3,2,-4],
    [115,1410,-125,100,78,68,-2,2,-3],
    [77,1360,-142,76,109,68,-2,1,-2],
    [137,1293,15,59,102,75,2,1,2]]],
  ['hand',[
    // wrist flexors and extensors
    [551,1450,-43,131,57,55,0,1,4],
    [558,1460,-99,124,49,51,0,-1,2]]],
  ['index_01',[[746,1452,-49,52,39,56,-1,1,1.6]]],
  ['thigh',[
    // gluteals, tensor fasciae latae, adductors
    [99,905,-130,102,131,99,2,3,-5],
    [165,880,0,66,117,85,3,1,1],
    [51,796,-5,53,159,80,-2,1,2],
    [149,806,36,65,160,68,2,1,2]]],
  ['foot',[
    // gastrocnemius, soleus, tibialis anterior
    [156,339,-63,46,141,55,1,2,-1],
    [116,378,-102,74,154,74,1,2,-5],
    [117,253,-108,56,116,54,0,1,-2],
    [135,322,-5,55,185,68,0,0,-2]]],
  ['ball',[[113,46,16,60,40,112,0,2,-1]]],
  ['spine_02',[
    // rectus abdominis, obliques, spinal extensors
    [43,1147,68,60,152,94,0,1,3],
    [132,1134,3,62,145,103,-3,3,1],
    [49,1178,-143,56,223,79,0,1,3]]],
  ['neck_01',[
    // trapezius and sternocleidomastoid
    [77,1483,-101,107,83,86,0,3,-2],
    [38,1536,4,34,77,52,-1,1,2]]]
]
const faceFields={
  smile:[[24,-64,70,21,18,42,3,4,1],[43,-42,63,26,25,39,1,2,2]],
  brow:[[33,24,72,39,24,48,0,3,1],[11,18,77,16,21,38,-.6,1,.5]],
  blink:[[33,-8,72,23,12,38,0,1.5,.8],[34,9,72,23,13,39,0,-1.5,.3]],
  // Depressors of the oral commissure and corrugators.
  frown:[[24,-66,74,21,19,39,-1,-3,.8],[14,17,76,15,16,40,-1.8,-2,1]],
  cheek:[[47,-37,55,28,24,46,1.8,2,2.4],[15,-32,80,10,15,27,1,1,.6]],
  press:[[13,-59,85,22,8,33,0,-1.1,-1],[12,-72,81,22,9,37,0,1.2,-1]],
  stretch:[[24,-64,69,24,17,45,2.7,0,-.5]],
  purse:[[10,-64,83,25,16,39,-2,.2,3]],
  jaw:[[49,-67,29,30,39,47,-1.8,-1,0],[13,-91,70,28,20,40,0,-1,1]]
}

function stamp(points,delta,regions,limit,side,scale,eye=0){
  for(let j=0;j<limit;j+=3){
    const sign=Math.sign(points[j])
    if(side&&side!==sign)continue
    const x=Math.abs(points[j])*1000,y=(points[j+1]-eye)*1000,z=points[j+2]*1000
    for(const [cx,cy,cz,width,height,depth,dx,dy,dz] of regions){
      const r=1-((x-cx)/width)**2-((y-cy)/height)**2-((z-cz)/depth)**2
      if(r<=0)continue
      const w=r*r*scale*.001
      delta[j]+=sign*w*dx
      delta[j+1]+=w*dy
      delta[j+2]+=w*dz
    }
  }
}

export function regionTargets(source){
  const {pattern,tissues,bodyCount,rig}=source
  const scale=(.4+.8*tissues.muscle)*(1-.35*tissues.soft)*source.physics.height/1.83
  const targets=[]
  for(const [bone,regions] of fields){
    const axial=bone==='spine_02'||bone==='neck_01'
    for(const side of axial?[0]:[1,-1]){
      const name=bone+(side===1?'_l':side===-1?'_r':'')
      const joint=rig.findIndex(([id])=>id===name)
      if(joint<0)continue
      const delta=new Float32Array(pattern.length)
      stamp(pattern,delta,regions,3*bodyCount,side,scale)
      const rest=new T.Quaternion().fromArray(rig[joint][3]).normalize()
      targets.push({regions,side,id:'pull_'+name,joint,rest,delta,range:axial?.45:bone==='upperarm'||bone==='thigh'?1.6:1})
    }
  }
  return targets
}

export function facialTargets(source){
  const points=source.pattern??source.points
  const eye=(source.pattern?source.reference:source).eyes[0][1]
  return Object.entries(faceFields).map(([name,regions])=>{
    const delta=new Float32Array(points.length)
    // Register oral fields to the actual mouth, keeping the eyes fixed.
    const mouth=1000*((source.pattern?source.reference:source).mouthDrop??.064)
    const aligned=regions.map(([x,y,...rest])=>[x,y< -48?y+64-mouth:y,...rest])
    stamp(points,delta,aligned,points.length,0,source.headScale??1,eye)
    return {id:'expression_'+name,delta}
  })
}
