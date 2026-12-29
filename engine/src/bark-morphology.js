// Shared, purely procedural plate morphology. Neither geometry nor
// rendering owns the other: both consume the same periodic UV field.
import {fract,hash,noise,ramp} from './pbr-fields.js'
import catalogue from '../assets/materials/wood-bark-v1.json' with {type:'json'}

const authored=catalogue.items.find(x=>x.key==='forest-bark').recipe
const {macro,meso,micro}=authored.detail
const defaults=Object.freeze({seed:authored.seed,macro,meso,micro,density:1})
const mod=(x,n)=>(x%n+n)%n
function dimensions(density){return [Math.round(15*density),Math.round(5*density)]}

export function barkMorphologyProfile(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!Object.hasOwn(defaults,k)))throw TypeError('Invalid bark morphology profile')
  const p={...defaults,...input}
  if(!Number.isInteger(p.seed)||p.seed<0||p.seed>0xffffffff||
    ![p.macro,p.meso,p.micro].every(v=>Number.isFinite(v)&&v>=0&&v<=2)||
    !Number.isFinite(p.density)||p.density<.5||p.density>2)throw RangeError('Invalid bark morphology profile')
  return Object.freeze(p)
}

// Shared noise fields exact to the authored optical v1 recipe. Use the same
// expression order as the compiler; public samples and PBR map texels agree.
export function barkMacroFields(u,v,s,d,out){
  out[0]=(0.64*noise(u,v,3,3,s)+0.36*noise(u,v,7,6,s+1)-0.5)*d.macro
  out[1]=(0.58*noise(u,v,13,16,s+2)+0.42*noise(u,v,32,34,s+3)-0.5)*d.meso
  out[2]=(0.56*noise(u,v,62,59,s+4)+0.44*noise(u,v,115,113,s+5)-0.5)*d.micro
  return out
}

// Hot path used by the existing texture factory; out is a caller-owned
// scratch vector. Inputs u,v are texture coordinates in [0,1). The optional
// density controls only plate count; microscopic fiber remains independent.
export function sampleBarkPlateFields(u,v,s,d,large,mid,grain,out){
  const x=fract(u+0.082*large+0.030*mid+0.011*grain)
  const y=fract(v+0.130*(noise(u,v,5,4,s+211)-0.5)*d.macro+0.060*mid)
  const density=d.barkDensity??d.density??1,cols=Math.round(15*density),rows=Math.round(5*density)
  const X=x*cols,Y=y*rows,I=Math.floor(X),J=Math.floor(Y),seed=s+212
  let first=Infinity,second=Infinity,id=-1
  for(let j=J-1;j<=J+1;j++)for(let i=I-1;i<=I+1;i++){
    const a=(i+cols)%cols,b=(j+rows)%rows
    const dx=X-i-0.19-0.62*hash(a,b,seed)
    const dy=Y-j-0.19-0.62*hash(a,b,seed+91)
    const dist=dx*dx+dy*dy
    if(dist<first){second=first;first=dist;id=b*cols+a}
    else if(dist<second)second=dist
  }
  const seam=Math.sqrt(second)-Math.sqrt(first)
  const widths=0.64+0.68*noise(x,y,12,8,s+213)
  const rupture=0.24+0.76*ramp(0.28,0.82,noise(x,y,21,13,s+220)+0.28*large)
  const crack=(1-ramp(0.014,0.073*widths,seam))*rupture
  const rim=(1-ramp(0.045,0.19*widths,seam))*(.46+.54*rupture)
  out[0]=id;out[1]=seam;out[2]=crack;out[3]=rim;out[4]=rupture;out[5]=x;out[6]=y;out[7]=0.073*widths
  return out
}
function area(points){let a=0;for(let i=0;i<points.length;i++){const p=points[i],q=points[(i+1)%points.length];a+=p[0]*q[1]-q[0]*p[1]}return a*.5}
function contains(points,x,y){
  let inside=false
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i],b=points[j]
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside
  }
  return inside
}
const near=(v,center)=>v+Math.round(center-v)
const centroid=points=>{
  let x=0,y=0,twice=0
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],cross=a[0]*b[1]-b[0]*a[1]
    twice+=cross;x+=(a[0]+b[0])*cross;y+=(a[1]+b[1])*cross
  }
  return twice===0?points[0].slice():[x/(3*twice),y/(3*twice)]
}
function simplify(raw,maxPoints,center){
  const poly=raw.slice()
  // Stable Visvalingam reduction of the measured outline, not regenerated
  // polygons. Preserve its interior anchor and winding during simplification.
  while(poly.length>maxPoints){
    let best=-1,min=Infinity
    for(let i=0;i<poly.length;i++){
      const a=poly[(i+poly.length-1)%poly.length],b=poly[i],c=poly[(i+1)%poly.length]
      const value=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))
      if(value<min){min=value;best=i}
    }
    poly.splice(best,1)
  }
  // The result is an approximate, bounded contour. Never invent an interior
  // center: caller may reject a tiny disconnected component.
  if(area(poly)<0)poly.reverse()
  return contains(poly,...center)?poly:null
}

// Marching squares over a periodic tile of the exact optical membership
// field. Edges are bisected in that same field; IDs do not depend on
// resolution. Simplification only reduces collision/render tessellation.
function tracedOutlines(member,{resolution:n,maxPoints}){
  const labels=new Int16Array(n*n),sites=new Map(),graphs=new Map()
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const id=member(x/n,y/n)
    labels[y*n+x]=id
    if(id<0)continue
    if(!sites.has(id))sites.set(id,[])
    sites.get(id).push([x/n,y/n])
  }
  const at=(x,y)=>labels[mod(y,n)*n+mod(x,n)]
  function graph(id){
    if(!graphs.has(id))graphs.set(id,{points:new Map(),links:new Map()})
    return graphs.get(id)
  }
  const edgeKey=(axis,x,y)=>axis*n*n+mod(y,n)*n+mod(x,n)
  function edgePoint(g,key,id){
    if(g.points.has(key))return
    const axis=key>=n*n?1:0,index=key%(n*n),x=index%n,y=Math.floor(index/n)
    const sign=at(x,y)===id
    let lo=0,hi=1
    for(let k=0;k<10;k++){
      const t=(lo+hi)*.5
      if((member((x+(axis?0:t))/n,(y+(axis?t:0))/n)===id)===sign)lo=t
      else hi=t
    }
    const t=(lo+hi)*.5
    g.points.set(key,[fract((x+(axis?0:t))/n),fract((y+(axis?t:0))/n)])
  }
  function link(g,a,b,id){
    edgePoint(g,a,id);edgePoint(g,b,id)
    if(!g.links.has(a))g.links.set(a,[])
    if(!g.links.has(b))g.links.set(b,[])
    g.links.get(a).push(b);g.links.get(b).push(a)
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const corners=[at(x,y),at(x+1,y),at(x+1,y+1),at(x,y+1)]
    if(corners.every(k=>k===corners[0]))continue
    const edges=[edgeKey(0,x,y),edgeKey(1,x+1,y),edgeKey(0,x,y+1),edgeKey(1,x,y)]
    for(const id of new Set(corners)){
      if(id<0)continue
      const inside=corners.map(k=>k===id),cross=[]
      for(let i=0;i<4;i++)if(inside[i]!==inside[(i+1)%4])cross.push(i)
      const g=graph(id)
      if(cross.length===2)link(g,edges[cross[0]],edges[cross[1]],id)
      else if(cross.length===4){
        const center=member((x+.5)/n,(y+.5)/n)===id
        for(let i=0;i<4;i++)if(inside[i]!==center)link(g,edges[(i+3)%4],edges[i],id)
      }
    }
  }
  const result=[]
  for(const [id,g] of [...graphs].sort((a,b)=>a[0]-b[0])){
    const visited=new Set(),pieces=[]
    for(const start of [...g.links.keys()].sort((a,b)=>a-b)){
      if(visited.has(start))continue
      const raw=[]
      let key=start,prev=-1
      while(!visited.has(key)){
        visited.add(key)
        const p=g.points.get(key),last=raw.at(-1)
        raw.push(last?[near(p[0],last[0]),near(p[1],last[1])]:p.slice())
        const next=g.links.get(key).find(k=>k!==prev)
        prev=key;key=next
      }
      if(key!==start||raw.length<3||Math.abs(area(raw))<.5/(n*n))continue
      // One finite plate per connected component of its periodic label.
      const c=centroid(raw),points=sites.get(id)
      let center=null,min=Infinity
      for(const site of points){
        const p=[near(site[0],c[0]),near(site[1],c[1])]
        const d=(p[0]-c[0])**2+(p[1]-c[1])**2
        if(d<min&&contains(raw,...p)){center=p;min=d}
      }
      if(!center)continue // an internal void or a sub-grid island
      const poly=simplify(raw,maxPoints,center)
      if(!poly)continue
      const shift=[Math.floor(center[0]),Math.floor(center[1])],canonical=[center[0]-shift[0],center[1]-shift[1]]
      const contour=poly.map(p=>[p[0]-shift[0],p[1]-shift[1]])
      pieces.push({id,center:canonical,contour,area:Math.abs(area(contour)),measuredArea:Math.abs(area(raw))})
    }
    // Stable component order by area then canonical center. The ID is the
    // optical cell itself; components separate small disjoint flakes.
    pieces.sort((a,b)=>b.measuredArea-a.measuredArea||a.center[0]-b.center[0]||a.center[1]-b.center[1])
    for(const [component,p] of pieces.entries())result.push({...p,component})
  }
  return result
}

export function barkMorphology(input={}){
  const profile=barkMorphologyProfile(input),[cols,rows]=dimensions(profile.density)
  const f=[],b=[]
  function fields(u,v){
    if(!Number.isFinite(u)||!Number.isFinite(v))throw TypeError('Invalid bark UV')
    u=fract(u);v=fract(v)
    barkMacroFields(u,v,profile.seed,profile,f)
    return sampleBarkPlateFields(u,v,profile.seed,profile,f[0],f[1],f[2],b)
  }
  function member(u,v,gap=1){const a=fields(u,v);return a[1]>=gap*a[7]?a[0]:-1}
  return Object.freeze({
    profile,cols,rows,
    idAt(u,v){return fields(u,v)[0]},
    plateAt(u,v,gap=1){
      if(!Number.isFinite(gap)||gap<0||gap>1)throw RangeError('Invalid plate gap')
      return member(u,v,gap)
    },
    sample(u,v){const [id,edge,crack,rim,rupture,x,y,crackWidth]=fields(u,v);return {id,edge,crack,rim,rupture,x,y,crackWidth,large:f[0],mid:f[1],grain:f[2]}},
    outlines({resolution=256,maxPoints=12,gap=1}={}){
      if(!Number.isInteger(resolution)||resolution<64||resolution>512||!Number.isInteger(maxPoints)||maxPoints<6||maxPoints>32||!Number.isFinite(gap)||gap<0||gap>1)
        throw RangeError('Invalid bark outline budget')
      return tracedOutlines((u,v)=>member(u,v,gap),{resolution,maxPoints})
    }
  })
}
