// All distances in this module are millimetres in bind space.
const clamp=x=>Math.max(0,Math.min(1,x))
const g=(x,r)=>Math.exp(-((x/r)**2))
function mix(a,b,k){
  const w=Math.max(k-Math.abs(a-b),0)
  return Math.min(a,b)-w*w/(4*k)
}
function oval(x,y,z,a,b,c){
  return (Math.sqrt((x/a)**2+(y/b)**2+(z/c)**2)-1)*Math.min(a,b,c)
}
function nailColor(nail,crease,blush){
  const shade=1-.26*crease
  return [shade*(1+.40*nail+.07*blush),shade*(1+.39*nail-.17*blush),shade*(1+.68*nail-.09*blush)]
}

export function sculptHand(origin,woman){
  const build=woman?.90:1
  const digits=['index','middle','ring','pinky','thumb'].map((name,i)=>{
    const bones=[1,2,3,4].map(j=>name+'_0'+j+(j===4?'_leaf':''))
    const joints=bones.map(n=>origin(n+'_l').clone().multiplyScalar(1000))
    const [root,,,end]=joints
    const axis=end.clone().sub(root)
    axis.y=0
    axis.normalize()
    const along=joints.map(p=>p.clone().sub(root).dot(axis))
    const radius=[10.5,10.8,10.1,9,12.7][i]*build
    return {bones,root,axis,along,radius,thumb:i===4}
  })
  // The pad curves towards the palm at the distal joint. The dorsal
  // surface flattens where the nail bed starts.
  function finger(d,x,y,z,sample){
    const {root,axis,along,radius,thumb}=d
    const h=(x-root.x)*axis.x+(z-root.z)*axis.z
    const lateral=(z-root.z)*axis.x-(x-root.x)*axis.z
    const tip=along[3]-(thumb?7:10)
    const t=clamp(h/tip)
    const joint=g(h-along[1],5.7)+g(h-along[2],4.6)
    const r=radius*(1.05-.32*t+.068*joint+.095*g(t-.98,.15))
    const height=y-root.y+(thumb?2.5:6)*t*t+1.9*t-1.2*joint
    const cap=Math.max(0,-h-18,h-tip)
    const f=Math.hypot(lateral,height*.94,cap)-r
    if(sample && f<sample.dist)Object.assign(sample,{d,h,height,lateral,joint,r,tip,dist:f})
    return f
  }
  function field(x,y,z){
    const h=y-1451
    // Carpus, metacarpal fan and the two fleshy pads of the palm.
    let f=oval(x-665,h,z+65,91,26*build,34*build)
    if(x<851){
      f=mix(f,oval(x-763,h-1,z+65,61,17*build,46*build),13)
      f=mix(f,oval(x-759,h+12,z+40,41,16*build,25*build),9)
      f=mix(f,oval(x-767,h+8,z+92,50,13*build,19*build),8)
      f=mix(f,oval(x-800,h-1,z+62,23,14*build,48*build),8)
    }
    if(x>693)for(const d of digits){
      if(!d.thumb && (x<754 || Math.abs(z-d.root.z)>30))continue
      f=mix(f,finger(d,x,y,z),d.thumb?10:1.4+9*clamp((d.root.x+15-x)/25))
    }
    if(x>696 && x<825 && h>0){
      // Extensor tendons fan from the wrist to the metacarpal heads.
      const t=clamp((x-700)/115)
      for(let i=0;i<4;i++){
        const center=digits[i].root.z
        const line=-65+(center+65)*(.34+.66*t)
        f-=1.19*g(z-line,5.8)*g(x-783,42)*clamp(h/12)
      }
    }
    return f
  }
  function detail(x,y,z){
    const sample={dist:Infinity}
    for(const d of digits)finger(d,x,y,z,sample)
    const {d,h,height,lateral,joint,r,tip}=sample
    const dorsal=clamp(height/r)
    const nail=clamp((1-(lateral/(r*.72))**4-((h-tip+3)/(r*.92))**4)*2)*dorsal
    const crease=joint*(.78-.52*dorsal)*clamp((h-4)/15)
    const palm=g(y-1435,11)*g(x-776,41)
    const knuckle=g(h,9)*clamp((18-sample.dist)/18)
    const pigment=nailColor(nail*.23,crease,.51*joint+.74*knuckle+.56*palm)
    const bed=[lateral/(r*.703),(h-tip+3)/(r*.928),dorsal]
    if(h<-16 || sample.dist>12)return {pigment}
    const j=h>d.along[2]-10?2:h>d.along[1]-13?1:0
    const band=j?10:16
    const w=clamp((h-d.along[j]+band)/(2*band))
    return {pigment,bed,bone:d.bones[j],parent:j?d.bones[j-1]:'hand',weight:w*w*(3-2*w)}
  }
  return {field,detail}
}

// Positions across the forefoot run from the hallux to the little toe.
// Offset and length follow the descending arc of the metatarsal heads.
const toes=[[-36,139,12.1],[-10.5,137,9.1],[10,129,8.05],[28.6,117,7.2],[45,104,6.5]]
export function sculptFoot(ankle,woman){
  const build=woman?.92:1
  const center=ankle.x*1000
  function field(x,y,z){
    const u=(x-center)/build
    const shin=oval(u,y-187,z+72,39.2,148,43)
    let f=mix(shin,oval(u,y-57,z+87,36,60,45),17)
    // Heel pad, Achilles tendon and raised, asymmetrical ankle bones.
    f=mix(f,oval(u,y-30,z+96,36,32,38),11)
    f=mix(f,oval(u,y-100,z+106,13,61,13),8)
    f=mix(f,oval(u-33,y-72,z+80,10,17,15),7)
    f=mix(f,oval(u+31,y-84,z+69,10,17,15),7)
    const h=y-42+.34*(z+9)
    f=mix(f,oval(u+2,h,z+10,39,34,85),15)
    f=mix(f,oval(u-16,y-23,z+2,28,23,85),10)
    f=mix(f,oval(u-1,y-23+.075*u,z-62+.19*u,52,25,45),11)
    if(z>45){
      for(const [a,tip,r] of toes){
        if(Math.abs(u-a)>21)continue
        const t=clamp((z-tip+43)/43)
        const pad=y-r-1.3-g(t-.55,.22)*3
        const d=Math.hypot(u-a,pad,Math.max(0,z-tip,tip-54-z))-
          r*(.99-.088*g(t-.61,.19)+.023*g(t-.98,.2))
        f=mix(f,d,1.1+9*clamp((tip-16-z)/22))
      }
    }
    const arch=15*g(z+18,39)*clamp((27-u)/50)
    return -mix(-f,y-arch,5)
  }
  function detail(x,y,z){
    const u=(x-center)/build
    let crease=0
    for(const [a,tip,r] of toes){
      const above=clamp((y-r)/r)
      crease+=g(z-tip+19,3)*g(u-a,r)*above
    }
    return nailColor(0,crease,.72*g(z-128,27)+.36*g(y-18,19))
  }
  // Use continuous bind coordinates here. Interpolating separate UVs at
  // the web between toes can paint a second free edge across the skin.
  const toeBeds=Float32Array.from(toes.flatMap(([a,tip,r])=>[center+build*a,tip-2,r*.63]))
  return {field,detail,toeBeds}
}
