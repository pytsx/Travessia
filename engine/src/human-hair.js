import * as T from 'three'

const {sin,cos,PI,abs}=Math
const smooth=T.MathUtils.smoothstep
const bell=(d,r)=>Math.exp(-((d/r)**2))

// Hair grows from the composed scalp. Sample its non-uniform rings in
// bind space, so the silhouette stays attached for every head and pose.
function scalp(source){
  const {headGrid:{columns,meridians,latitude},points,bodyCount}=source
  function interval(array,x){
    let a=0,b=array.length-1
    while(b-a>1){
      const mid=(a+b)>>1
      if(array[mid]>x)b=mid
      else a=mid
    }
    return a
  }
  const tau=2*PI
  return (angle,y)=>{
    const a=(angle%tau+tau)%tau
    const col=a>=meridians.at(-1)?columns-1:interval(meridians,a)
    const u=(a-meridians[col])/((meridians[col+1]??tau)-meridians[col])
    const row=interval(latitude,y)
    const v=(y-latitude[row])/(latitude[row+1]-latitude[row])
    const i=3*(bodyCount+row*columns+col)
    const j=col+1===columns?i-3*(columns-1):i+3
    const p=[]
    for(let k=0;k<3;k++){
      const l=i+k,r=j+k
      p.push(1000*((1-v)*(points[l]*(1-u)+points[r]*u)+v*(points[l+3*columns]*(1-u)+points[r+3*columns]*u)))
    }
    return p
  }
}

export function hairMesh(source,color,owned){
  const style=source.recipe?.look.style??'sweep'
  if(style==='shaved')return
  const crop=style==='crop',fringe=style==='fringe',curl=style==='curl'
  const sample=scalp(source),pos=[],idx=[],colors=[],uv=[]
  const tint=new T.Color(color),eye=source.eyes[0][1]*1000
  const rows=42,cols=288
  function vertex(x,y,z,tone,u,v){
    pos.push(x*.001,y*.001,z*.001)
    colors.push(tint.r*tone,tint.g*tone,tint.b*tone)
    uv.push(u,v)
  }
  // Flow lines converge at the crown. Taper both relief and pigment at
  // the temples, leaving a swept, broken edge above the ear and nape.
  for(let j=0;j<=rows;j++){
    const t=j/rows,cap=smooth(t,.76,1)
    for(let i=0;i<cols;i++){
      const a=2*PI*i/cols,front=cos(a),s=sin(a),side=abs(s)
      const f=smooth(front,.18,.95)
      const part=bell(s+.53,.119)*f
      const wave=a*19+1.6*sin(a*4)+.41*sin(a*7)+1.35*sin(t*5+a*3)
      const fine=a*37+.75*sin(wave)+t*6
      const flow=wave+(curl?2.45*sin(t*17+3*a):2.1*t)
      const clump=.5+.5*cos(flow)
      const jag=(crop?2.5:fringe?7:2.8)*(.61*cos(wave)+.3*cos(fine)+.37*sin(9*a))
      const temple=bell(front-.18,.115)
      const edge=49-10*side-20*smooth(side,.57,1)-119*smooth(-front,.01,.94)
        -18*temple-6*bell(front+.63,.18)+jag+part*6
        -(fringe?f*(15+6*sin(5*a))+10*temple:0)+(crop?6:0)
      const y=edge+(131-edge)*sin(t*PI/2)
      const angle=a+sin(t*PI)*((fringe?-.21:crop?.12:-.58)+.3*f+.19*sin(3*a))+(curl?.051*sin(t*21+4*a)*sin(t*PI):0)
      const [x,h,z]=sample(angle,y)
      const fore=smooth(cos(angle),-.15,.9)
      const top=smooth(y,15,103)
      const lift=crop?2:curl?9:fringe?7:6
      const ridge=(crop?1:curl?6:2.4)*clump+0.55*cos(fine)
      const relief=.35+smooth(t,0,.105)*(3+lift*(.22+.78*top)+ridge*(1-cap)
        +(!crop&&!curl?fore*top*(2-3*sin(angle)):0)-part*top*4)
      const volume=relief*(1-cap)+cap*(crop?5:curl?17:11)
      const radial=(1-cap)*volume*(.81+.19*fore)+(fringe?9*bell(y-9,33):4.3*bell(y-4,48))*smooth(-cos(angle),.45,.95)
      const yy=h+volume*smooth(y,47,129)
      const tone=(.36+.52*smooth(t,0,.23))*(1+(.23*cos(flow)+.115*cos(fine)+.078*sin(a*71+2*t))*(1-cap))
      vertex(x+radial*sin(angle),yy,z+radial*cos(angle),tone,a/(2*PI),t)
      if(j){
        const k=j*cols+i,l=j*cols+(i+1)%cols
        idx.push(k-cols,l-cols,k,l-cols,l,k)
      }
    }
  }
  for(let i=1;i<cols-1;i++)idx.push(rows*cols,rows*cols+i,rows*cols+i+1)

  // Short tapered locks break up the silhouette. Each strand follows a
  // curved centreline with a convex cross section and an inset root.
  const focus=new T.Vector3(0,eye+9,-19)
  function lock(path,width,depth,shade=1){
    const spine=path.map(([angle,h,offset])=>{
      const p=new T.Vector3(...sample(angle,h))
      const normal=p.clone().sub(focus).multiply(new T.Vector3(1.32,.94,1)).normalize()
      return p.addScaledVector(normal,offset)
    })
    const curve=new T.CatmullRomCurve3(spine)
    const start=pos.length/3,across=new T.Vector3(),up=new T.Vector3()
    const sections=28,steps=16
    for(let j=0;j<=sections;j++){
      const t=j/sections,c=curve.getPoint(t),dir=curve.getTangent(t)
      const normal=c.clone().sub(focus)
      across.crossVectors(normal,dir).normalize()
      up.crossVectors(dir,across)
      const taper=.025+.975*sin(PI*t)**.73
      for(let i=0;i<steps;i++){
        const a=2*PI*i/steps
        const p=c.clone().addScaledVector(across,width*cos(a)*taper)
          .addScaledVector(up,depth*(sin(a)-.13*cos(a*4+.8*sin(t*5)))*taper)
        const tone=shade*(.60+.4*sin(a)+.086*cos(a*4+t*2)+.061*sin(a*7-t*3))*(.57+.48*sin(t*PI))
        vertex(p.x,p.y,p.z,tone,.038*cos(a)+.002*sin(t*4)+.018*sin(start),t)
        if(j){
          const k=start+j*steps+i,l=start+j*steps+(i+1)%steps
          idx.push(k-steps,l-steps,k,l-steps,l,k)
        }
      }
    }
  }
  if(curl){
    for(let i=0;i<36;i++){
      const a=i*2.4,h=43+i*1.79
      lock([[a,h,4],[a-.25,h+15,12],[a+.04,h+15,17],[a+.16,h-1,13],[a-.04,h-7,1]],12+sin(i*3.2)*3,6)
    }
  }else if(fringe){
    // Tousled layers comb forward from the crown. Keep the tips clear
    // of the eyes and let the shorter wisps overlap the temples.
    for(let i=0;i<24;i++){
      const a=i*.261799,front=smooth(cos(a),.12,.82),jitter=sin(i*7.48)
      const h=19+7*jitter+3*sin(i*3.27)-5*front-25*smooth(-cos(a),.3,.92)
      lock([[a-.54,110,2],[a-.26,101+7*jitter,11],[a+.017,73,15],
        [a+.094,44+6*jitter,14],[a-.049,h,3]],13+jitter*3,5.4,.98+.19*jitter)
    }
    for(let i=0;i<22;i++){
      const a=i*2*PI/22,side=sin(a),h=7+9*sin(i*3.65)-37*smooth(-cos(a),.3,.98)
      if(cos(a)>.38)continue
      lock([[a+.19,82,3],[a+.11,66,12],[a-.04,42,15],
        [a-.097*side,h+23,11],[a+.045,h,1]],10+2*cos(i*6),4.4,1.09+.17*cos(i*2))
    }
  }else if(!crop){
    for(const side of [-1,1]){
      for(let i=0;i<9;i++){
        const a=.87+.17*i,h=48+7*sin(i*3.9)-2.6*i
        const curve=[[a-.5,h+26,3],[a-.14,h+10,10],[a+.27,h+1,7],
          [a+.53,h+5-2.4*i,6],[a+.78,Math.max(-72,h-6-i*6),2]]
        lock(curve.map(([r,y,d])=>[r*side,y,d]),11+i*.41,3.53,.85+.11*cos(i*3))
      }
      for(let i=0;i<8;i++){
        const a=1.16+.236*i+.041*cos(i*2.2)
        lock([[a-1,116,4],[a-.7,101+9*cos(i*1.35),9],[a-.3,74+11*sin(i*2.27),10],[a,50+12*cos(i*2),8],[a+.33,18-i*5,4]]
          .map(([r,y,d])=>[r*side,y,d]),14+4*cos(i*2),4.25,.95+.16*sin(i*5))
      }
    }
    // The part sits off-centre. Locks sweep across the forehead, turn
    // around the temporal ridge, and start and end inside the undercoat.
    for(let i=0;i<9;i++){
      const d=i*7,phase=sin(i*2.34+.35)
      lock([[-.99+d*.009,68+d*.80,3],[-.47+phase*.1,66+d,10+phase],
        [.04+phase*.28,48+d+9*phase,13],[.65,48+d+4*phase,12+phase],
        [1.1+.13*phase,51+d*.61,10],[1.62+.4*phase,39+d*.45,2]],
        13+phase*4,4.2+phase*1.25,.96+.19*sin(i*4))
    }
  }
  // Fine, low relief wisps along the part and the edge of the side sweep.
  if(!crop&&!curl&&!fringe){
    for(let i=0;i<18;i++){
      const side=i%2?1:-1,a=.68+i*.079
      const h=40+5*sin(12.43*i)-.84*i
      lock([[a-.17,h+25,4],[a+.08,h+7,9],[a+.31,h+3,10],[a+.53,h-5,6],[a+.72,h-11,2]]
        .map(([r,y,d])=>[r*side,y,d]),3.5+1.1*sin(i*4),2,.91+.24*sin(i*6.4))
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mat=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:22,specular:0x29211c})
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 strand;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstrand=uv;')
    s.fragmentShader='varying vec2 strand;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float a=strand.x*6.2831853;
      float phase=203.*a+1.7*sin(31.*a+strand.y*4.)+strand.y*6.;
      float detail=1.-smoothstep(1.,5.,fwidth(phase));
      float grain=sin(phase)+.59*sin(phase*.74)+.43*sin(phase*1.7);
      float band=.92+.068*sin(phase*.112)+.04*sin(phase*.29+1.3);
      float gloss=.26*exp(-pow(abs(strand.y-.42+.054*sin(a*8.))*6.,2.));
      diffuseColor.rgb*=(band+detail*.083*grain)*(1.+gloss);
      diffuseColor.rgb+=gloss*vec3(.048,.031,.023);
    `)
  }
  const mesh=new T.Mesh(geo,mat)
  mesh.name='Cabelo'
  mesh.castShadow=mesh.receiveShadow=true
  owned.push(geo,mat)
  return mesh
}
