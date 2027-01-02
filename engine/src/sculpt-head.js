// Cross sections are in millimetres relative to the eye line. The front
// and back of the skull follow different curves below the ears.
const pi=Math.PI
const bell=(x,w)=>Math.exp(-((x/w)**2))
const ramp=(x,a,b)=>{
  const t=Math.min(1,Math.max(0,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
function cubic(t,a,b,c,d){
  return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
}

export function sculptHead({woman,head,points,indices,vertex,brows,pigment}){
  const scalp=[]
  const eyeY=head.y+(woman?.094:.098), eyeZ=61, eyeX=32
  const mouth=woman?67:71
  const rows=[
    // height, half breadth, front, occiput
    [-136,45,15,-95],[-126,45,19,-95],[-119,46,32,-96],[-112,50,65,-98],
    [-98,59,82,-102],[-84,64,84,-111],[-69,67,85,-120],[-52,71,85,-125],
    [-34,76,84,-128],[-18,80,84,-131],[0,80,83,-132],[18,80,85,-133],
    [36,81,85,-131],[58,81,83,-126],[79,77,76,-117],[97,68,63,-101],
    [112,54,44,-82],[123,36,20,-61],[129,18,-1,-40],[131,1,-19,-21],
  ]
  // The throat climbs under the jaw before its surface turns out towards
  // the chin. On the sides the angle of the mandible sits higher and farther
  // back. The posterior arc flows continuously into the occiput.
  const lower=[
    // front height, side height, posterior height
    [-137,-136,-136],[-122,-120,-121],[-114,-104,-108],[-113,-86,-95],
    [-103,-70,-83],[-85,-60,-72],[-69,-52,-61],[-52,-43,-48],
    [-34,-33,-33],[-18,-18,-18],
  ]
  function elevation(j,t,c,y){
    if(j>=lower.length-1)return y
    const sample=k=>cubic(t,lower[Math.max(0,j-1)][k],lower[j][k],lower[j+1][k],lower[Math.min(lower.length-1,j+2)][k])
    return sample(1)+(sample(0)-sample(1))*ramp(c,.03,1)+(sample(2)-sample(1))*ramp(-c,.04,1)
  }
  const breadth=(y,r)=>r*(woman?1-.086*bell(y+103,55):1+.039*bell(y+80,36))
  function sculpt(x,y,z){
    const u=Math.abs(x)
    // Soft tissue over the zygoma, temples, masseter, muzzle and chin.
    const cheek=bell(u-44,25)*bell(y+26-.21*(u-41),21)
    const socket=bell(u-eyeX,23)*bell(y,14)
    const brow=bell(u-30,29)*bell(y-16,10)
    const plane=7.8*bell(u-49,25)*bell(y,43)
    const fold=bell(u-(18-.4*(y+45)),4)*bell(y+56,16)
    z+=plane+6.35*cheek-5.1*socket+(woman?4:6)*brow-2.5*bell(u-65,14)*bell(y-8,19)
      +4.8*bell(u,30)*bell(y+mouth,24)-1.15*fold+3.7*bell(u,27)*bell(y+108,16)
      -1.6*bell(u,21)*bell(y+mouth+16,7)
    // The malar fat pad ends above the hollow of the cheek. A shallow
    // tear trough separates it from the lower orbital rim.
    const trough=bell(y+11+.24*(u-24),3.7)*bell(u-26,13)
    const hollow=bell(u-53,15)*bell(y+53-.35*(u-46),19)
    const muzzle=bell(u-18,21)*bell(y+62,18)
    const chin=bell(u,20)*bell(y+100,12)
    const mentalFold=bell(y+mouth+15,4.8)*bell(u,17)
    z+=1.8*muzzle+2.1*chin-2.35*hollow-.92*trough-.86*mentalFold
      +1.5*bell(u-29,17)*bell(y+9,4.5)+1.9*bell(u-11,12)*bell(y+4,20)
    // Dorsum, tip, alae, columella, recessed nostrils and philtrum.
    const tip=woman?37:40, nx=u/(woman?.92:1)
    const wing=bell(nx-13,5.8)*bell(y+tip+4,6.4)
    const nostril=bell(nx-9,4.1)*bell(y+tip+7.6-.36*(nx-9),1.85)
    const bridge=bell(nx,10.4+.108*Math.abs(y+26))*bell(y+19,27)
    const groove=bell(nx-18.4,2.2)*bell(y+tip+4,6)
    z+=(woman?12:14)*bridge+(woman?14:17)*bell(nx,10.6)*bell(y+tip,9.1)
      +10.3*wing-5.5*nostril+6*bell(nx,4.1)*bell(y+tip+8,4.5)-1.5*groove
      +(1.15*bell(nx-4,2.5)-.55*bell(nx,3.2))*bell(y+tip+16,6.1)
    // The upper lip has a double peak. The lower border follows a
    // separate arc and both converge at each corner of the mouth.
    const width=woman?24.2:27
    const t=u/width, edge=Math.max(0,1-t*t)
    const seam=-mouth-.69*bell(u,5)+.43*bell(u-8,5)-.68*bell(u-17,6)+1.6*t*t
    const v=y-seam
    const upper=(woman?7.5:5.85)*edge*(1+.22*bell(u-6,4.5)-.09*bell(u,4))
    const lower=(woman?10:7.6)*edge**.75
    const lipDistance=Math.abs(v)-(v>0?upper:lower)
    const lip=(1-ramp(lipDistance,-1,1.3))*ramp(edge,0,.23)
    const split=bell(v,1.06)*ramp(edge,0,.32)
    const corners=bell(u-width,3.1)*bell(v,2.5)
    z+=edge*(4.35*bell(v-upper*.47,upper*.63+1)+4.85*bell(v+lower*.47,lower*.62+1))
      -3.7*split-2.2*corners+0.65*bell(lipDistance,1.8)*edge
    // Two independent lid arcs follow the cornea. Keep the surface
    // behind the eyeball within the opening for blinking and gaze.
    const dx=u-eyeX, a=dx/16.5, dome=Math.max(0,1-a*a)
    const top=(woman?5.8:5.1)*dome**.77+dx*.093-.88
    const bottom=-4.05*dome**.83+dx*.091-.75
    const lidEdge=Math.max(y-top,bottom-y)
    const dist=Math.hypot(dx,y)
    const lens=eyeZ+Math.sqrt(Math.max(0,225-dist*dist))
    const lid=1-ramp(dist,12,20)
    const rim=bell(y-top,1.35)*ramp(dome,0,.22)
    const crease=bell(y-top-4.1,1.25)*ramp(dome,0,.62)
    const lash=bell(y-top-.52,1.81)*ramp(dome,0,.16)
    z+=lid*(lens+1.8+.64*rim-z)*(1-ramp(lidEdge,.4,6.8))
      -lid*5*(1-ramp(lidEdge,-1.45,1.1))-.62*crease
      +.42*bell(y-bottom+1,1.8)*ramp(dome,0,.28)
    // Avoid a second crescent of sclera where the orbital plane recedes.
    const floor=lens+1.35-ramp(dist,12,16)*1.2
    const gap=floor-z
    z+=(gap+Math.sqrt(gap*gap+1.2))*.5*ramp(lidEdge,-.8,1.2)*(1-ramp(dist,15,19))
    const under=bell(y+11-.08*dx,4)*bell(dx,15)
    const upperShadow=bell(y-top-1.1,3.5)*bell(dx,17)
    const socketShade=bell(y-4,9)*bell(dx,23)
    const alaShade=bell(u-15,6)*bell(y+tip+7,4)
    const hairShadow=ramp(y,23,53)*(.10+.05*bell(u-48,17))
    const shade=(1-.78*nostril)*(1-.17*groove)*(1-.73*split)*(1-.50*corners)
      *(1-.18*socket)*(1-.98*lash)*(1-.19*crease)*(1-.06*under)
      *(1-.18*bell(y+mouth+14,4)*bell(u,17))*(1-.16*bell(y+tip+9,4)*bell(u,14))
      *(1-.10*hollow-.11*trough-.17*mentalFold-.14*alaShade-.06*fold)
      *(1-.30*upperShadow-.15*socketShade-hairShadow)
      *(1+.075*cheek+.06*chin+.07*bell(u,5)*bell(y+23,19))
    const blush=.205*cheek+.09*wing+.09*bell(u,12)*bell(y+tip,11)
    return [z,shade*(1+blush*.36-.05*lip),shade*(1-blush*.93-(woman?.55:.43)*lip),shade*(1-.65*blush-(woman?.39:.29)*lip)]
  }

  // Concentrate meridians around the nose and lids without tessellating
  // the back of the skull at the same density.
  const angles=[]
  for(const [lo,hi,count] of [[0,.68,44],[.68,1.57,13],[1.57,pi,15]]){
    for(let i=0;i<count;i++)angles.push(lo+(hi-lo)*i/count)
  }
  angles.push(pi,...angles.slice(1).reverse().map(a=>2*pi-a))
  const n=angles.length, first=points.length/3
  // Leave one strip open at each temple. Its perimeter becomes the
  // attachment ring for the auricle, sharing all 32 boundary vertices.
  const latitude=[]
  let earRow
  for(let j=0;j<rows.length-1;j++){
    const step=j>=5&&j<=10?1.05:j<=12?2.5:5
    const steps=Math.ceil((rows[j+1][0]-rows[j][0])/step)
    for(let k=0;k<steps+(j===rows.length-2?1:0);k++){
      const [y,w,front,back]=rows[j].map((b,i)=>cubic(k/steps,rows[Math.max(0,j-1)][i],b,rows[j+1][i],rows[Math.min(rows.length-1,j+2)][i]))
      const start=points.length/3
      latitude.push(y)
      if(earRow===undefined && y>=-21)earRow=start
      for(let i=0;i<n;i++){
        const uniform=i*2*pi/n
        const a=uniform+(angles[i]-uniform)*ramp(y,-136,-74)
        const c=Math.cos(a), taper=1-.21*bell(y+106,18)*ramp(c,.02,.85)
        const mandible=(woman?-.6:.5)*bell(y+96,18)*ramp(c,-.68,-.12)
        const contour=.67*bell(y+26,19)-.54*bell(y+55,21)+.62*bell(y+82,19)
        const x=(breadth(y,w)+mandible+contour)*Math.sin(a)*taper
        const z=back+(front-back)*(.5+.5*c)+
          (woman?3.8:0)*bell(y+136,20)*(-c)+2.2*bell(Math.abs(x)-37,9)*bell(y+120,26)*ramp(c,.03,.64)
        const blend=ramp(c,.08,.58)*ramp(y,-129,-110)*(1-ramp(y,30,59))
        const [depth,r,g,b]=blend?sculpt(x,y,z):[z,1,1,1]
        const rise=elevation(j,k/steps,c,y)-y
        const skull=ramp(y+9*ramp(c,.2,.8),-138,-99)
        const id=points.length/3
        const line=(woman?57:55)-14*(Math.abs(x)/62)**2-4*bell(x+5,16)-6*bell(x-24,22)
          -28*(1-ramp(z,11,52))-84*(1-ramp(z,-96,10))
        const earGap=ramp(Math.abs(x),63,77)*bell(z+21,24)*ramp(27-y-rise,0,15)
        const coverage=ramp(y+rise-line,8,23)*(1-earGap)
        scalp[id]=coverage
        vertex([x*.001,eyeY+(y+rise)*.001,
          (z+(depth-z)*blend)*.001],'neck_01','Head',skull)
        pigment[3*id]=1+(r-1)*blend
        pigment[3*id+1]=1+(g-1)*blend
        pigment[3*id+2]=1+(b-1)*blend
        const temple=(i===56 || i===n-57) && start>earRow && start<=earRow+15*n
        if(start>first && !temple){
          const l=start+(i+1)%n
          indices.push(id-n,l-n,id,l-n,l,id)
        }
      }
    }
  }
  const last=points.length/3-n
  for(let i=1;i<n-1;i++) indices.push(last,last+i,last+i+1)

  for(const sign of [-1,1]){
    const base=brows.points.length/3
    for(let i=0;i<=28;i++){
      const t=i/28,x=12+48*t,y=(woman?16:12)+5.8*Math.sin(t*3.25)-t*2.6+2.3*bell(t-.66,.18)
      const thick=(woman?5.1:7.7)*(.12+.88*ramp(t,-.06,.16))*(1-.95*ramp(t,.42,1))
      for(const f of [-.5,0,.5]){
        const h=y+f*thick
        const z=sculpt(x,h,-24+109*Math.sqrt(1-(x/80)**2))[0]+1.05-1.65*f*f
        brows.points.push(sign*x*.001,eyeY+h*.001,z*.001)
      }
      if(i)for(let j=0;j<2;j++){
        const k=base+i*3+j, tri=[k-3,k,k-2,k-2,k,k+1]
        brows.indices.push(...(sign>0?tri:tri.reverse()))
      }
    }
    // An asymmetric pinna. Roll the helix over the scapha and tuck the
    // back of the ear into the same open strip at the temple.
    const start=points.length/3, arc=64
    for(let row=0;row<=28;row++)for(let i=0;i<arc;i++){
      const a=i*2*pi/arc,r=row<=21?.012+row*.049:row===22?1.047:row===23?1.036:1.036-.085*(row-23)
      const v=r*Math.sin(a),u=r*Math.cos(a)
      const y=30*v+2.8*bell(u-.5,.44)*ramp(v,.22,.9)
      const q=21*u*(1+.157*v)+2.7*v-2.2*bell(v+.66,.26)
      const lobe=bell(v+.83,.25)*bell(u+.12,.66)
      const bowl=bell(u+.08,.44)*bell(v+.08,.34)
      const canal=bell(u+.35,.18)*bell(v+.14,.22)
      const helix=bell(r-.88,.113)*ramp(v,-.97,-.43)
      const rim=bell(r-.68,.106)*ramp(v,-.65,-.2)
      const fork=bell(u-.46+.88*v,.14)*bell(v-.36,.32)
      const arch=bell(v-.22-.32*u,.12)*bell(u+.08,.51)
      const crus=bell(u-.45+.92*(v+.02)**2,.14)*bell(v+.02,.49)
      const tragus=bell(u+.59,.19)*bell(v+.16,.2)
      const notch=bell(u+.33,.17)*bell(v+.44,.135)
      const back=ramp(row,19,26)
      const relief=5.8*helix+3.5*crus+2.9*fork+3.4*arch+4.3*tragus+2.8*lobe
        -3.4*bowl-1.55*rim-2.5*canal-2.3*notch-14*back
      const x=84.65+.30*q+relief+.055*y+1.7*lobe+2.2*canal+.9*bowl+1.2*tragus+1.6*bell(u+.35,.28)
        -4*ramp(row,24,28)
      const z=-19.5-q+.30*relief-.063*y+1.6*tragus+2.5*lobe
      const id=points.length/3
      vertex([sign*x*.001,eyeY+(y-11-1.8*lobe)*.001,z*.001],'Head')
      const light=1-.38*bowl-.48*canal-.29*rim-.16*notch-.22*back+.16*crus+.16*arch+.13*fork
      pigment.push(light,light*(.82+.105*helix),light*(.77+.125*helix))
      const l=start+row*arc+(i+1)%arc
      if(row){
        const tri=[id-arc,id,l,l,l-arc,id-arc]
        indices.push(...(sign>0?tri:tri.reverse()))
      }
    }
    const rim=i=>{
      const k=(i+8)%32, col=k<16?57:56
      return earRow+(k<16?k:31-k)*n+(sign>0?col:n-col)
    }
    for(let i=0;i<32;i++){
      const a=start+28*arc+2*i,b=a+1,c=start+28*arc+(2*i+2)%arc
      const tri=[a,rim(i),b,b,rim(i),rim(i+1),rim(i+1),c,b]
      indices.push(...(sign>0?tri:tri.reverse()))
    }
    for(let i=1;i<arc-1;i++){
      const cap=[start,start+i,start+i+1]
      indices.push(...(sign>0?cap:cap.reverse()))
    }
  }
  // Stable IDs on the rest grid. Retain the row immediately below the
  // fissure to classify its triangles even after LOD simplification.
  const row=latitude.findIndex(y=>y>=-mouth-.3)
  const radius=woman?25:26
  const lip=Array.from({length:2*radius+1},(_,i)=>first+row*n+(i-radius+n)%n)
  const oral={lip,below:lip.map(i=>i-n),above:lip.map(i=>i+n)}
  return {oral,headGrid:{columns:n,latitude,meridians:angles,earColumns:64},collar:angles.map((_,i)=>first+i),scalp,mouthDrop:mouth*.001,eyes:[[eyeX*.001,eyeY,eyeZ*.001],[-eyeX*.001,eyeY,eyeZ*.001]]}
}
