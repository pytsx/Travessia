import * as T from 'three'

const {smoothstep:smooth,clamp}=T.MathUtils
const point=(a,i)=>new T.Vector3().fromBufferAttribute(a,i)
const target=(name,count)=>{
  const a=new T.BufferAttribute(new Float32Array(3*count),3)
  a.name=name
  return a
}

// Keep the factory's watertight volume, IDs and brush coordinates immutable.
// Split the incident fans only in the render mesh. The endpoints remain
// single vertices. Duplicate every skin and morph attribute, not just XYZ.
function split(geometry,{lip,below}){
  const n=geometry.attributes.position.count, copies=lip.slice(1,-1)
  const lower=lip.map((i,k)=>k&&k<lip.length-1?n+k-1:i)
  const ids=new Map(lip.map((i,k)=>[i,lower[k]])), bottom=new Set(below)
  const index=geometry.index.array
  for(let k=0;k<index.length;k+=3){
    if(!bottom.has(index[k])&&!bottom.has(index[k+1])&&!bottom.has(index[k+2]))continue
    for(let j=k;j<k+3;j++)index[j]=ids.get(index[j])??index[j]
  }
  function extend(a){
    const size=a.itemSize, array=new a.array.constructor((n+copies.length)*size)
    array.set(a.array)
    for(let k=0;k<copies.length;k++)
      for(let d=0;d<size;d++)array[(n+k)*size+d]=a.array[copies[k]*size+d]
    const b=new T.BufferAttribute(array,size,a.normalized)
    b.name=a.name
    return b
  }
  for(const [key,a] of Object.entries(geometry.attributes))geometry.setAttribute(key,extend(a))
  for(const key in geometry.morphAttributes)geometry.morphAttributes[key]=geometry.morphAttributes[key].map(extend)
  return {upper:lip,lower,original:i=>i<n?i:copies[i-n],syncLip(){
    const p=geometry.attributes.position
    for(let k=0;k<copies.length;k++)p.copyAt(n+k,p,copies[k])
  }}
}

// Bind-space measurements in metres. A measured landmark set can replace
// these estimates at this boundary without changing the rig or the player.
export function oralLandmarks(p,lip,eyeY,scale){
  const center=point(p,lip[(lip.length-1)/2])
  const left=point(p,lip[0]),right=point(p,lip.at(-1))
  const width=(right.x-left.x)/2, height=eyeY-center.y
  const unit=clamp(height/.067,.78*scale,1.22*scale)*.001
  const hingeY=eyeY-.23*height, hingeZ=center.z-1.43*height
  // Measure clearance behind the folded lower lip and mental crease.
  // A narrow chin or a thin lower lip can recess this surface substantially.
  let recession=0
  for(let i=0;i<p.count;i++){
    const x=Math.abs(p.getX(i)-center.x)/width,h=(center.y-p.getY(i))/unit
    const depth=(center.z-p.getZ(i))/unit
    if(x<.72&&h>2&&h<14&&depth<28)
      recession=Math.max(recession,depth-11*x*x-.68*h-2)
  }
  return {center,width,unit,hingeY,hingeZ,recession,sine:clamp(.24*height/(center.z-hingeZ),.12,.21)}
}

// The existing two jaw channels carry sin(theta) and 1-cos(theta).
// Their sum is a rotation around the transverse condylar axis, including
// for intermediate poses, with a soft tissue falloff on the outer skin.
function rotation(m,y,z,w){
  const dy=y-m.hingeY,dz=z-m.hingeZ
  return [0,-w*dz*m.sine,w*dy*m.sine,0,-w*dy,-w*dz]
}

export function articulateMouth(face,rows,eyeY,scale){
  const g=face.geometry, seam=split(g,rows), {upper,lower}=seam
  const p=g.attributes.position, m=oralLandmarks(p,upper,eyeY,scale)
  const {center:c,width:w,unit:u}=m
  const morph=g.morphAttributes, jaw=morph.position[0]
  const arc=morph.position.find(a=>a.name==='expression_jaw')
  const purse=morph.position.find(a=>a.name==='expression_purse')
  const shape=target('oral_round',p.count)
  const spread=target('oral_spread',p.count)
  morph.position.push(shape,spread)
  if(morph.normal)morph.normal.push(target(shape.name,p.count),target(spread.name,p.count))
  const bite=target('expression_bite',p.count)
  morph.position.push(bite)
  if(morph.normal)morph.normal.push(target(bite.name,p.count))
  // Estimate the level of the fissure along its edited contour, not from
  // world height. Adjacent rings always belong to their respective lip.
  const top=new Set([...upper,...rows.above]),bottom=new Set([...lower,...rows.below])
  const corners=new Set([upper[0],upper.at(-1)])
  const mid=(upper.length-1)/2
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i)
    arc.setXYZ(i,0,0,0)
    if(y>c.y+27*u||y<eyeY-.14||z<m.hingeZ||Math.abs(x-c.x)>w+49*u)continue
    const t=Math.abs(x-c.x)/w
    const a=upper[clamp(Math.round(mid*(1+(x-c.x)/w)),0,2*mid)]
    const down=(p.getY(a)-y)/u
    const corner=smooth(t,.4,1)
    const side=bottom.has(i)||(!top.has(i)&&down>0)
    const wrap=smooth(down,-22,25)
    const opening=(1-corner)*(side?(.83+.17*smooth(down,0,14)):0)+corner*wrap
    const mask=smooth(z,m.hingeZ,c.z-27*u)*(1-smooth(t,1.22,2.8))*
      smooth(y,eyeY-.139,eyeY-.116)
    const [dx,dy,dz,ax,ay,az]=rotation(m,y,z,opening*mask)
    const lip=(1-smooth(Math.abs(down),0,14))*(1-smooth(t,.36,1))*mask
    const round=(1-smooth(Math.abs(down),0,17))*(1-smooth(t,.56,1.55))*mask
    purse.setXYZ(i,-.32*(x-c.x)*round,0,4.6*u*round)
    // Round vowels seal the lateral slit and project the central funnel.
    // Spread vowels expose the incisal edges of the lower arch.
    const narrow=(1-smooth(Math.abs(down),0,19))*smooth(t,.06,.54)*(1-corner)*mask
    shape.setXYZ(i,0,(side?.58:-.21)*(z-m.hingeZ)*m.sine*narrow,0)
    spread.setXYZ(i,0,(side?-6.4:2.5)*u*lip,0)
    const lift=side?0:2.6*u*lip
    jaw.setXYZ(i,dx,dy+lift,dz)
    arc.setXYZ(i,ax,ay,az)
    // Lower lip rolls under the maxillary incisors. The central contact
    // is derived from their incisal edge at the FV aperture.
    const contact=(1-smooth(t,.09,.64))*lip
    if(side){
      bite.setXYZ(i,0,contact*(-.81*u-.14*dy),
        contact*(c.z-(6.51+12*t*t)*u-p.getZ(a)-.14*dz))
    }else bite.setXYZ(i,0,3.3*u*lip,0)
    if(corners.has(i)){
      const r=rotation(m,y,z,wrap*mask)
      jaw.setXYZ(i,...r.slice(0,3))
      arc.setXYZ(i,...r.slice(3))
    }
  }
  const {interior,parts}=lining(face,m,upper,lower)
  const weights=interior.morphTargetInfluences
  const names=Object.keys(interior.morphTargetDictionary)
  return {...seam,landmarks:m,interior,parts,apply(expression){
    const values=face.morphTargetInfluences, ids=face.morphTargetDictionary
    const sin=values[0]*m.sine
    values[ids.expression_jaw]=1-Math.sqrt(1-sin*sin)
    values[ids.oral_round]=values[0]*values[ids.expression_purse]
    values[ids.oral_spread]=Math.min(1,values[0]*3.7)*values[ids.expression_stretch]
    values[ids.expression_bite]=clamp(expression.bite??0,0,1)
    for(let i=0;i<names.length;i++){
      const key=names[i]
      weights[i]=key==='tongue'?clamp(expression.tongue??0,0,1):values[ids[key]]
    }
    interior.visible=values[0]>0||values[ids.expression_bite]>0
  }}
}

function lining(face,m,upper,lower){
  const skin=face.geometry,{center:c,width:w,unit:u}=m
  const positions=[],colors=[],indices=[],joints=[],weights=[],parts={}
  const fields=skin.morphAttributes.position.filter(a=>a.name==='jaw'||a.name.startsWith('expression_')||a.name.startsWith('oral_'))
  const deltas=fields.map(()=>[]),tongue=[]
  const middle=upper[(upper.length-1)/2]
  function vertex(x,y,z,rgb,follow=0,rim=null,blend=0,tip=0){
    const id=positions.length/3
    positions.push(x,y,z)
    colors.push(...rgb)
    const src=rim??middle
    for(let k=0;k<4;k++){
      joints.push(skin.attributes.skinIndex.array[4*src+k])
      weights.push(skin.attributes.skinWeight.array[4*src+k])
    }
    const turn=rotation(m,y,z,follow)
    for(let i=0;i<fields.length;i++){
      const a=fields[i],j=a.name==='jaw'?0:a.name==='expression_jaw'?3:-1
      for(let d=0;d<3;d++)deltas[i].push(blend*a.array[3*src+d]+(j<0?0:(1-blend)*turn[j+d]))
    }
    tongue.push(0,tip*7.3*u,tip*1.8*u)
    return id
  }
  function join(a,b){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      indices.push(a[i],b[i],a[j],a[j],b[i],b[j])
    }
  }
  // One continuous moist inner lip, vestibule, palate and floor. Its
  // entrance shares every posed rim coordinate, including the corners.
  const border=upper.concat(lower.slice(1,-1).reverse())
  let ring=border.map(i=>{
    const v=point(skin.attributes.position,i)
    return vertex(v.x,v.y,v.z,[.145,.029,.026],0,i,1)
  })
  for(const [depth,radius,height,blend,color] of [
    [3.25,.98,.65,.88,[.19,.032,.035]],
    [7.5,.98,4.5,.23,[.105,.014,.019]],
    [16,1,12.5,0,[.091,.011,.016]],
    [31,.89,13,0,[.038,.004,.008]],
    [43,.66,10,0,[.012,.001,.003]],
    [49,.3,6,0,[.006,.0007,.001]],
  ]){
    const next=border.map((i,j)=>{
      const angle=j*Math.PI/(upper.length-1), side=Math.sin(angle)
      const a=point(skin.attributes.position,i),x=-Math.cos(angle)
      const follow=smooth(-side,-.24,.24)
      return vertex(blend*a.x+(1-blend)*(c.x+w*radius*x),
        blend*a.y+(1-blend)*c.y+height*u*side,
        blend*a.z+(1-blend)*(c.z-15*u*x*x)-(depth+follow*m.recession*smooth(depth,3,12))*u,color,follow,i,blend)
    })
    join(ring,next)
    ring=next
  }
  const back=vertex(c.x,c.y,c.z-51*u,[.004,.0004,.001],.5)
  for(let i=0;i<ring.length;i++)indices.push(ring[i],back,ring[(i+1)%ring.length])
  parts.mucosa=[0,positions.length/3]
  // Rounded crowns on two nested parabolic arches. Rings vary in width
  // and value from enamel edge to cervical margin, with darker embrasures.
  for(const bottom of [false,true]){
    const start=positions.length/3
    for(const side of [-1,1]){
      let offset=0
      for(const span of [.303,.24,.207,.175]){
        const mid=offset+span/2
        let prev
        for(const [h,size,light] of [[0,.73,.56],[.4,.95,1],[1.4,1,.95],[5,.99,.7],[8.6,.86,.31],[10,.64,.2]]){
          const row=[]
          for(let j=0;j<16;j++){
            const a=j*Math.PI/8
            const curve=x=>Math.sign(x)*Math.sqrt(Math.abs(x))
            const t=(mid+.49*span*size*curve(Math.cos(a)))*(bottom?.91:1)
            const value=light*(bottom?.49:.68)*(1-.73*t*t)*(.72+.28*Math.sin(a))
            const y=(bottom?-1.85-.76*h:-1.15+h)+.75*t*t
            row.push(vertex(c.x+side*w*t,c.y+y*u,
              c.z-u*(8.8+13*t*t+(bottom?1.7+(1.3+m.recession)*smooth(h,0,8.6):0)-2.5*size*curve(Math.sin(a))),
              [value,value*.87,value*.71],Number(bottom)))
          }
          if(prev)join(prev,row)
          else for(let k=1;k<row.length-1;k++)indices.push(row[0],row[k],row[k+1])
          prev=row
        }
        for(let k=1;k<prev.length-1;k++)indices.push(prev[0],prev[k+1],prev[k])
        offset+=span
      }
    }
    parts[bottom?'lowerTeeth':'upperTeeth']=[start,positions.length/3]
  }
  const start=positions.length/3
  let prev
  for(let k=0;k<=18;k++){
    const a=.035+(Math.PI-.07)*k/18, row=[]
    for(let j=0;j<24;j++){
      const b=j*Math.PI/12,t=Math.cos(a),x=Math.sin(a)*Math.cos(b),y=Math.sin(a)*Math.sin(b)
      const tip=smooth(t,.1,1)
      const light=.52+.37*y+.22*t
      row.push(vertex(c.x+w*.64*x,c.y+u*(-4.2+5*y+.9*tip-.85*Math.exp(-80*x*x)),
        c.z-u*(29.6-13.5*t+m.recession*.8),[.37*light,.064*light,.077*light],.86,null,0,tip))
    }
    if(prev)join(prev,row)
    else for(let j=1;j<row.length-1;j++)indices.push(row[0],row[j],row[j+1])
    prev=row
  }
  for(let j=1;j<prev.length-1;j++)indices.push(prev[0],prev[j+1],prev[j])
  parts.tongue=[start,positions.length/3]
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
  g.setIndex(indices)
  g.computeVertexNormals()
  g.morphTargetsRelative=true
  g.morphAttributes.position=[...deltas,tongue].map((array,i)=>{
    const attr=new T.Float32BufferAttribute(array,3)
    attr.name=fields[i]?.name??'tongue'
    return attr
  })
  const interior=new T.SkinnedMesh(g,new T.MeshPhongMaterial({
    vertexColors:true,side:T.DoubleSide,shininess:21,specular:0x100608,
  }))
  interior.name='Cavidade oral'
  interior.bind(face.skeleton,new T.Matrix4())
  interior.visible=false
  interior.boundingSphere=new T.Sphere(c.clone(),.09)
  face.add(interior)
  return {interior,parts}
}
