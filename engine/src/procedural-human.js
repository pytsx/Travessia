import { surfacePatch, joinLoops, fairSkin } from './skin-surface.js'
import { sculptHand, sculptFoot } from './sculpt-extremities.js'
import { torsoField } from './sculpt-torso.js'
import { sculptHead } from './sculpt-head.js'
import * as T from 'three'

const tau=2*Math.PI
const v=(...p)=>new T.Vector3(...p)
const rotation=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z))
const sides=[['l',1],['r',-1]]

// Anatomical landmarks in metres in the engine's humanoid frame. Generate
// local bind transforms from them so clothing, IK and grips share one rig.
export function humanAnatomy(){
  const joints=new Map()
  function add(name,parent,x,y,z,q=rotation()){
    const origin=v(x,y,z),b=joints.get(parent),inverse=b?b.q.clone().invert():rotation()
    const local=b?origin.clone().sub(b.origin).applyQuaternion(inverse):origin
    joints.set(name,{id:joints.size,origin,q,parent:b,bind:inverse.multiply(q),local})
  }
  add('root',null,0,0,0,rotation(-tau/4))
  add('pelvis','root',0,.95,-.04)
  add('spine_01','pelvis',0,1.07,-.012)
  add('spine_02','spine_01',0,1.18,0)
  add('spine_03','spine_02',0,1.31,.006)
  add('neck_01','spine_03',0,1.52,-.026)
  add('Head','neck_01',0,1.60,-.007)
  for(const [side,s] of sides){
    const arm=rotation(0,0,-s*tau/4)
    add('clavicle_'+side,'spine_03',s*.034,1.49,.02,arm)
    add('upperarm_'+side,'clavicle_'+side,s*.21,1.441,-.065,arm)
    add('lowerarm_'+side,'upperarm_'+side,s*.46112,1.441,-.065,arm)
    add('hand_'+side,'lowerarm_'+side,s*.70471,1.441,-.065,arm)
    for(const [i,digit] of ['index','middle','pinky','ring','thumb'].entries()){
      const thumb=i===4,span=[.091,.096,.071,.086,.078][i]
      let parent='hand_'+side
      for(let j=0;j<4;j++){
        const dist=span*[0,.43,.77,1][j]
        const name=digit+'_0'+(j+1)+(j===3?'_leaf':'')+'_'+side
        add(name,parent,s*([.816,.82,.803,.813,.742][i]+dist*(thumb?.76:1)),1.451-(thumb?.025:.003*j),
          [-.026,-.052,-.101,-.077,-.032][i]+(thumb?dist*.66:0),rotation(thumb?-Math.PI:tau/4,thumb?s*.52:0,-s*tau/4))
        parent=name
      }
    }
  }
  for(const [side,s] of sides){
    add('thigh_'+side,'pelvis',s*.113,.97,-.035,rotation(Math.PI))
    const knee=.97-.4288
    add('calf_'+side,'thigh_'+side,s*.113,knee,-.035,rotation(Math.PI))
    add('foot_'+side,'calf_'+side,s*.113,knee-Math.sqrt(.45879**2-.05**2),-.085,rotation(2.04))
    add('ball_'+side,'foot_'+side,s*.113,.016,.055,rotation(-tau/4,0,Math.PI))
    add('ball_leaf_'+side,'ball_'+side,s*.113,.016,.135,rotation(-tau/4,0,Math.PI))
  }
  return joints
}

const templates=new Map()
export function humanReference(model){
  if(model!=='man'&&model!=='woman')throw RangeError('Invalid human reference')
  if(!templates.has(model)){
    const surface=humanSurface(humanAnatomy(),model==='woman')
    if(templates.size){
      const other=templates.values().next().value
      if(surface.indices.length!==other.indices.length || surface.indices.some((v,i)=>v!==other.indices[i]))
        throw Error('Human reference topology mismatch')
      surface.indices=other.indices
    }
    templates.set(model,surface)
  }
  return templates.get(model)
}

export function humanSurface(bones, woman = false){
  const rig=Array.from(bones,([name,b])=>[name,b.parent?.id??-1,b.local.toArray(),b.bind.toArray()])
  const points=[],indices=[],joints=[],weights=[],brows={points:[],indices:[]}
  function vertex(p,bone,other=bone,blend=0){
    points.push(...p)
    joints.push(bones.get(bone).id,bones.get(other).id,0,0)
    weights.push(1-blend,blend,0,0)
  }
  const origin=name=>bones.get(name).origin
  const elbow=origin('lowerarm_l'), wrist=origin('hand_l')
  const knee=origin('calf_l'), ankle=origin('foot_l')
  const neck=origin('neck_01'), head=origin('Head')
  const smooth=T.MathUtils.smoothstep
  function weighted(x,y,z) {
    const u = Math.abs(x), side = x>0?'_l':'_r'
    function chain(nodes,t) {
      for(let i=1;i<nodes.length;i++) {
        const [b,hi] = nodes[i], [a,lo] = nodes[i-1]
        if(t<=hi || i===nodes.length-1) return vertex([x,y,z],a,b,smooth(t,lo,hi))
      }
    }
    if (y>1.26 && u>.132) {
      const arm = smooth(u,.132,.259)*smooth(y,1.26,1.39-.1*smooth(u,.205,.27))
      if(arm<1) return vertex([x,y,z],'spine_03','upperarm'+side,arm)
      return chain([['upperarm'+side,elbow.x-.063],['lowerarm'+side,elbow.x+.063],
        ['lowerarm'+side,wrist.x-.045],['hand'+side,wrist.x+.039]],u)
    }
    if (y<1.02) {
      if(y<.075 && z>0) return vertex([x,y,z],'foot'+side,'ball'+side,smooth(z,.013,.093))
      return chain([['foot'+side,ankle.y-.025],['calf'+side,ankle.y+.056],
        ['calf'+side,knee.y-.075],['thigh'+side,knee.y+.074],
        ['thigh'+side,.814],['pelvis',1.016]],y)
    }
    chain([['pelvis',1.02],['spine_01',1.095],['spine_02',1.21],['spine_03',1.35],
      ['spine_03',1.47],['neck_01',neck.y+.025],['Head',head.y+.015]],y)
  }

  const trunk=surfacePatch(torsoField(false,origin),[-660,161,-225],[660,1551,190],12)
  const palm=sculptHand(origin,false),foot=sculptFoot(ankle,false)
  const hands=surfacePatch(palm.field,[660,1385,-142],[940,1510,55],3.85)
  const feet=surfacePatch(foot.field,[28,-13,-158],[196,161,180],4.8)
  const pigment=[]
  const beds=new Float32Array(3*(trunk.vertices.length+2*(hands.vertices.length+feet.vertices.length)))
  const cells=new Uint8Array(beds.length)
  cells.set(trunk.cells)
  const contour=[]
  for(const [x,y,z] of trunk.vertices){
    weighted(x*.001,y*.001,z*.001)
    const frontPlane=smooth(z,-54,45),ax=Math.abs(x)
    const spot=(d,w)=>Math.exp(-((d/w)**2))
    const tint=frontPlane*(.072*spot(y-548,45)*spot(ax-113,51)+.053*spot(ax-451,46)*spot(y-1441,35))
    const clavicle=frontPlane*spot(y-1450-.19*ax,12)*spot(ax-78,65)
    const knee=frontPlane*spot(y-511,15)*spot(ax-113,39)
    const ao=1-.115*clavicle-.094*knee-.16*spot(y-1384,51)*spot(ax-188,36)
    pigment.push(ao,ao*(1-tint),ao*(1-.73*tint))
    if(!woman) continue
    // The phenotype is an offset field on one neutral lattice.
    const u=Math.abs(x), bell=(d,r)=>Math.exp(-((d/r)**2))
    const arm=smooth(u,144,265)*smooth(y,1250,1350)*(1-smooth(u,560,650))
    const core=(1-arm)*(1-smooth(u,215,261))
    const front=smooth(z,-45,52)
    const chest=bell(y-1345,114)
    const sx=core*(.108*bell(y-930,117)-.16*bell(y-1140,113)-.155*chest-.091*bell(y-1540,49))
    const dz=core*((.5-front)*8*bell(y-1544,35)+front*63*bell(u-76,56)*bell(y-1324,60)+
      (front-.5)*(23*bell(y-920,122)-21*bell(y-1160,150)))
    contour.push(x*(1+sx)*.001,(y-.16*arm*(y-1440))*.001,(z+dz-.158*arm*(z+65))*.001)
  }
  for(const id of trunk.faces)indices.push(id)
  for(const [side,sign] of sides){
    for(const patch of [hands,feet]){
      const hand=patch===hands, start=points.length/3
      cells.set(patch.cells,start*3)
      for(const [x,y,z] of patch.vertices){
        const p=[sign*x*.001,y*.001,z*.001]
        if(hand){
          const info=palm.detail(x,y,z)
          if(info.bone)vertex(p,info.parent+'_'+side,info.bone+'_'+side,info.weight)
          else weighted(...p)
          if(info.bed)beds.set(info.bed,pigment.length)
          pigment.push(...info.pigment)
        }else{
          weighted(...p)
          pigment.push(...foot.detail(x,y,z))
        }
      }
      const f=patch.faces
      for(let i=0;i<f.length;i+=3){
        indices.push(start+f[i],start+f[i+(sign>0?1:2)],start+f[i+(sign>0?2:1)])
      }
      const bodyLoop=trunk.boundary.filter(id=>{
        const [x,y]=trunk.vertices[id]
        return sign*x>0 && (hand?Math.abs(x)>600:y<200)
      })
      const limbLoop=patch.boundary.map(id=>start+id)
      if(hand && sign>0)joinLoops(points,indices,0,bodyLoop,limbLoop)
      else joinLoops(points,indices,hand?0:1,limbLoop,bodyLoop)
    }
  }
  const bodyCount=points.length/3
  const features=sculptHead({woman,head,points,indices,vertex,brows,pigment})
  const collar=trunk.boundary.filter(i=>trunk.vertices[i][1]>1530)
  // Order the join on a circular reference, independent of each jaw's
  // width. The actual ellipses stay unchanged on both sides of the seam.
  const joinFrame=points.slice()
  for(const [i,id] of features.collar.entries()){
    const a=i*tau/features.collar.length
    joinFrame[3*id]=Math.sin(a)
    joinFrame[3*id+2]=Math.cos(a)
  }
  joinLoops(joinFrame,indices,1,collar,features.collar)
  delete features.collar
  for(let i=0;i<contour.length;i++)points[i]=contour[i]
  const amount=new Float32Array(points.length/3)
  for(let i=0;i<amount.length;i++){
    const x=Math.abs(points[3*i]),y=points[3*i+1]
    if(i>=bodyCount){
      const h=y-features.eyes[0][1]
      amount[i]=.12+.33*smooth(Math.abs(h+.034),.055,.083)
    }else if(y>1.525){
      amount[i]=.68
    }else if(y<.025 || x>.796){
      amount[i]=.105*smooth(y,.002,.015)
    }else if(Math.abs(y-.161)<.03 || Math.abs(x-.660)<.03){
      amount[i]=.69
    }else amount[i]=.33
  }
  fairSkin(points,indices,amount,4)
  // Shape the sagittal contour across the collar, including both boundary
  // loops. Keep the corneal plane fixed while bringing the nape forward.
  const eye=features.eyes[0][1], amountForward=woman?.036:.028
  for(let i=0;i<points.length;i+=3){
    const x=Math.abs(points[i]),y=points[i+1],z=points[i+2]
    if(y<1.424||x>.205)continue
    const below=eye-y,neck=smooth(y,1.424,1.562)*(1-smooth(x,.073,.205))
    const back=Math.max(0,(.022-z)/.12)
    const arc=.87+.15*smooth(below,-.078,.068)
    const nape=smooth(-z,.05,.116)*Math.exp(-(((below-.071)/.043)**2))
    points[i+2]+=amountForward*neck*arc*back+(woman?.014:.01)*nape
    // Blend back into the trapezius without pinching the lower neck.
    const backFill=smooth(below,.012,.149)*(1-smooth(below,.16,.236))
    points[i+2]-=(woman?.0115:.008)*backFill*smooth(-z,.034,.092)*(1-smooth(x,.038,.109))
    points[i+2]-=.001*neck*smooth(z,-.014,.015)*(1-smooth(z,.019,.043))
    // Roll down from the jaw angle to a shallow, rounded chin. Leave
    // the eyes, nose, lip contours and back of the skull undisturbed.
    const chin=smooth(below,.07,.116)*(1-smooth(below,.12,.176))
    const lip=smooth(below,.045,.066)*(1-smooth(below,.07,.116))
    const front=smooth(z,-.066,.033)
    points[i+1]+=front*(1-smooth(x,.054,.089))*((woman?.013:.008)*chin+.003*lip)
    points[i+1]-=(woman?.009:.006)*smooth(-below,.066,.142)
  }
  features.mouthDrop-=.003
  return {rig,points:Float32Array.from(points),joints:Uint16Array.from(joints),weights:Float32Array.from(weights),
    indices,cells,brows,...features,pigment:Float32Array.from(pigment),beds,toeBeds:foot.toeBeds,bodyCount,headCut:head.y-.071}
}
