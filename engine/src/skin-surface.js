// A vertex per intersected cell, averaged over the edge crossings.
// Crop at the wrists and ankles so the small bones can use a finer grid.
const corners=Array.from({length:8},(_,i)=>[i&1,(i>>1)&1,i>>2])
const edges=[]
for(let i=0;i<8;i++)for(let a=0;a<3;a++)if(!corners[i][a])edges.push([i,a])
export function surfacePatch(field,low,high,spacing){
  const counts=high.map((hi,i)=>1+Math.ceil((hi-low[i])/spacing))
  const [nx,ny,nz]=counts, stride=[1,nx,nx*ny]
  const offsets=corners.map(([a,b,c])=>a+nx*(b+ny*c))
  const step=high.map((hi,i)=>(hi-low[i])/(counts[i]-1))
  const samples=new Float32Array(nx*ny*nz),ids=new Int32Array(samples.length)
  const vertices=[],faces=[],boundary=[],cells=[]
  let k=0
  for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    samples[k++]=field(low[0]+step[0]*x,low[1]+step[1]*y,low[2]+step[2]*z)
  }
  for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
    const i=x+y*nx+z*nx*ny, inside=samples[i]<0
    let c=1
    while(c<8 && (samples[i+offsets[c]]<0)===inside)c++
    if(c===8)continue
    const grid=[x,y,z],p=[0,0,0]
    let hits=0,open=false
    for(const [corner,axis] of edges){
      const j=i+offsets[corner],a=samples[j],b=samples[j+stride[axis]]
      if((a<0)===(b<0))continue
      hits++
      for(let m=0;m<3;m++){
        const t=corners[corner][m]
        p[m]+=t
        if(m!==axis && (grid[m]+t===0 || grid[m]+t===counts[m]-1))open=true
      }
      p[axis]+=a/(a-b)
    }
    const id=vertices.length
    ids[i]=id
    cells.push(x,y,z)
    if(open)boundary.push(id)
    vertices.push(p.map((v,m)=>low[m]+(grid[m]+v/hits)*step[m]))
    for(let axis=0;axis<3;axis++){
      const u=(axis+1)%3,v=(axis+2)%3
      if(!grid[u] || !grid[v] || (samples[i+stride[axis]]<0)===inside)continue
      const b=ids[i-stride[u]],c=ids[i-stride[u]-stride[v]],d=ids[i-stride[v]]
      if(inside)faces.push(id,b,c,id,c,d)
      else faces.push(id,d,c,id,c,b)
    }
  }
  return {vertices,faces,boundary,cells}
}

// The cross sections at a seam are star-shaped. Walk the two loops in
// angular order to join different resolutions without duplicated skin.
export function joinLoops(points,indices,axis,low,high){
  const u=(axis+1)%3,v=(axis+2)%3
  const mean=(list,a)=>list.reduce((sum,i)=>sum+points[i*3+a],0)/list.length
  function loop(list){
    const x=mean(list,u),y=mean(list,v)
    const sorted=list.map(id=>({id,a:Math.atan2(points[id*3+v]-y,points[id*3+u]-x)}))
      .sort((a,b)=>a.a-b.a)
    return [{id:sorted.at(-1).id,a:sorted.at(-1).a-2*Math.PI},...sorted]
  }
  const a=loop(low),b=loop(high)
  let i=0,j=0
  while(i<low.length || j<high.length){
    const x=a[i].id,y=b[j].id
    if(j===high.length || (i<low.length && a[i+1].a<b[j+1].a))indices.push(x,a[++i].id,y)
    else indices.push(x,b[++j].id,y)
  }
}

// Average the surface in the direction normal to the skin. Tangential
// coordinates stay put so a fine finger does not drag a coarse wrist.
export function fairSkin(points,indices,amount,passes){
  const count=points.length/3
  const normal=new Float32Array(points.length),delta=new Float32Array(points.length)
  const degree=new Uint16Array(count)
  for(const id of indices)degree[id]++
  for(let pass=0;pass<passes;pass++){
    normal.fill(0)
    delta.fill(0)
    for(let i=0;i<indices.length;i+=3){
      const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2]
      const u=points[b]-points[a],v=points[b+1]-points[a+1],w=points[b+2]-points[a+2]
      const x=points[c]-points[a],y=points[c+1]-points[a+1],z=points[c+2]-points[a+2]
      const nx=v*z-w*y,ny=w*x-u*z,nz=u*y-v*x
      for(let j=0;j<3;j++){
        const p=indices[i+j]*3,q=indices[i+(j+1)%3]*3
        normal[p]+=nx
        normal[p+1]+=ny
        normal[p+2]+=nz
        for(let axis=0;axis<3;axis++)delta[p+axis]+=points[q+axis]-points[p+axis]
      }
    }
    for(let i=0;i<count;i++){
      const k=i*3,a=normal[k],b=normal[k+1],c=normal[k+2]
      const area=a*a+b*b+c*c
      if(area<1e-17)continue
      const move=(a*delta[k]+b*delta[k+1]+c*delta[k+2])/(area*degree[i])*amount[i]
      const limit=.002/Math.sqrt(area)
      const step=Math.min(limit,Math.max(-limit,move))
      points[k]+=a*step
      points[k+1]+=b*step
      points[k+2]+=c*step
    }
  }
}
// Native skins keep their original vertex and index buffers. Weld only for
// this smoothing pass, so UV duplicates move together. Preserve the eye
// sockets and the authored cuts at the hair, clothing, mouth and soles.
export function softenNativeSkin(source){
  const {points,indices,eyes,headCut}=source
  const ids=new Map(),remap=[],positions=[],amount=[]
  const eye=eyes[0][1]
  const pads=source.rig.map(([name])=>/^(thumb|index|middle|ring|pinky)_03_/.test(name))
  for(let i=0;i<points.length;i+=3){
    const x=points[i],y=points[i+1],z=points[i+2],u=Math.abs(x)
    const key=x+','+y+','+z
    if(!ids.has(key)){
      ids.set(key,positions.length/3)
      positions.push(x,y,z)
      const face=y>headCut
      const socket=face && z>.03 && Math.abs(y-eye)<.017 && u<.055
      const lips=face && z>.068 && u<.035 && Math.abs(eye-y-.071)<.016
      const cut=Math.abs(y-headCut)<.009
      amount.push(socket || lips || cut || y<.006 ? 0 : face?.18:y<.112 || u>.65?.19:.25)
    }
    const id=ids.get(key)
    // Do not shrink the authored contact surfaces for pinch and grasp.
    for(let j=i/3*4;j<i/3*4+4;j++){
      if(pads[source.joints[j]] && source.weights[j]>.05)amount[id]=0
    }
    remap.push(id)
  }
  fairSkin(positions,indices.map(i=>remap[i]),amount,2)
  for(let i=0;i<remap.length;i++){
    // Garment masks and contact anchors use the original height.
    points[3*i]=positions[3*remap[i]]
    points[3*i+2]=positions[3*remap[i]+2]
  }
}
