// Local relief in millimetres on the common bind-space lattice. Bones,
// muscle bellies and fat pads are displacement fields, never extra shells.
// Evaluate the same fields for arbitrary cloth coordinates and skin vertices.
const bell=(d,r)=>Math.exp(-((d/r)**2))
function smooth(x,a,b){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
const fields=new WeakMap()
function sample(v,i,x,y,z,eye){
  const u=Math.abs(x),side=Math.sign(x)
  let bx=0,bz=0,mx=0,my=0,mz=0,fx=0,fz=0
  if(y>1.48 && u<.14){
    const h=y-eye,front=smooth(z,-.02,.049)
    const arch=bell(h+.024-.22*(u-.044),.016)*bell(u-.054,.025)
    const jaw=bell(h+.075,.026)*bell(u-.048,.025)
    const cheek=bell(h+.043,.027)*bell(u-.041,.027)
    const temple=bell(h-.015,.036)*bell(u-.074,.016)
    // Cranial planes taper beneath the cheekbone. The angle of the jaw
    // supports the masseter, with fullness below the orbital margin.
    bx=front*(1.5*arch+1.9*jaw)-.85*temple*smooth(z,-.047,.03)
    bz=front*(1.7*arch+1.45*bell(u,.021)*bell(h+.091,.013))
    mx=2.25*jaw*smooth(z,-.046,.03)
    mz=front*(1.35*jaw-.78*cheek)
    fx=front*(2.2*cheek+1.3*jaw)
    fz=front*(4.6*cheek+1.5*jaw)
    // Paired neck tendons fan from the sternum toward the mastoid.
    const neck=bell(y-1.544,.05)*smooth(y,1.48,1.512)
    const tendon=bell(u-.019-.24*(y-1.492),.008)*neck*smooth(z,-.038,.014)
    mx+=1.55*tendon
    mz+=2.6*tendon
  }else if(y>1.26 && u>.19 && u<.704){
    const arm=smooth(u,.19,.26)*smooth(y,1.26,1.35)
    const biceps=bell(u-.341,.077),forearm=bell(u-.537,.064)
    const outward=smooth(y,1.429,1.467)
    const front=smooth(z,-.099,-.034)
    const elbow=bell(u-.464,.026)
    bz=-3.4*elbow*(1-front)*arm
    my=arm*((outward-.5)*(5*biceps+3*forearm)+5*bell(u-.255,.048)*outward)
    mz=arm*(front*(6.3*biceps+4.2*forearm)-(1-front)*(5.4*bell(u-.32,.085)+3*forearm))
    fz=4.5*arm*(2*front-1)*bell(u-.332,.112)
  }else if(y>.82){
    const front=smooth(z,-.074,.03)
    const trunk=(1-smooth(u,.145,.211))*smooth(y,.82,.93)*(1-smooth(y,1.43,1.48))
    const costal=bell(y-1.238+.48*u,.024)*bell(u-.092,.06)
    const crest=bell(y-.979-.26*u,.021)*bell(u-.126,.043)
    const scapula=bell(y-1.353+.4*(u-.098),.075)*bell(u-.11,.049)
    const oblique=bell(u-.116+.14*(y-1.11),.034)*bell(y-1.134,.128)
    const groove=bell(u,.013)*bell(y-1.213,.205)
    const breadth=smooth(u,.032,.132)*trunk
    bx=breadth*(3.5*crest+2.6*costal)
    bz=trunk*(front*(3*crest+3.6*costal)-(1-front)*3.2*scapula)
    mx=breadth*(3.5*oblique+3.2*bell(y-1.296,.091))
    mz=trunk*(front*(5*oblique-1.6*groove)-(1-front)*(5.4*scapula+
      5*bell(u-.046,.03)*bell(y-1.215,.18)-2.2*groove))
    fx=breadth*(9.8*bell(y-1.11,.15)+8*bell(y-.939,.084))
    fz=trunk*(front*(11*bell(y-1.045,.086)*bell(u,.124)+4.8*oblique)
      -(1-front)*(7*bell(y-.945,.115)+4*bell(y-1.105,.092)))
  }else if(y>.144 && u>.012){
    const leg=smooth(y,.144,.244)*(1-smooth(y,.74,.82))*smooth(u,.012,.051)
    const front=smooth(z,-.07,.017),local=u-.113
    const quad=bell(y-.714,.104)*bell(local-.012,.051)
    const medial=bell(y-.607,.054)*bell(local+.028,.031)
    const calf=bell(y-.382,.088)*bell(local+.017,.043)
    const shin=bell(local+.009,.013)*bell(y-.379,.139)
    bz=leg*front*(3.5*bell(y-.535,.031)*bell(local,.029)+2.7*shin)
    mx=leg*(3.2*quad-2.6*medial-2.9*calf)
    mz=leg*(front*(6*quad+4.2*medial+1.6*shin)-(1-front)*(5.7*calf+4.3*quad))
    fx=leg*4.3*bell(y-.735,.124)*smooth(local,0,.052)
    fz=leg*(2*front-1)*(5.5*quad+3*calf)
  }
  v[i]=bx*side; v[i+1]=bz
  v[i+2]=mx*side; v[i+3]=my; v[i+4]=mz
  v[i+5]=fx*side; v[i+6]=fz
}
export function tissueLayers(base,shape,fat,shoulder){
  const eye=base.eyes[0][1]
  let map=fields.get(base)
  if(!map){
    map=new Float32Array(base.points.length/3*7)
    for(let i=0,j=0;i<base.points.length;i+=3,j+=7)
      sample(map,j,base.points[i],base.points[i+1],base.points[i+2],eye)
    fields.set(base,map)
  }
  const soft=Math.max(0,Math.min(1,.36+.43*fat+.22*shape.mass))
  const skeleton=1-.48*soft
  const muscle=(.77+.64*shape.muscle)*(1-.69*soft)
  // Keep the large baseline field shared. Reuse one scratch row for the
  // regional correction, including when the layer inspector is opened.
  const mix=Object.freeze({skeleton,muscle,soft,...(shoulder?{relief:shoulder.relief}:{})})
  const scratch=new Float64Array(7)
  function displace(a,i,v,j){
    a[i]+=.001*(v[j]*skeleton+v[j+2]*muscle+v[j+5]*soft)
    a[i+1]+=.001*v[j+3]*muscle
    a[i+2]+=.001*(v[j+1]*skeleton+v[j+4]*muscle+v[j+6]*soft)
  }
  return {
    mix,
    skin(a,i){
      displace(a,i,map,i/3*7)
      if(shoulder&&base.points[i+1]>1.22&&base.points[i+1]<1.56){
        scratch.fill(0)
        shoulder.relief(scratch,0,base.points[i],base.points[i+1],base.points[i+2])
        displace(a,i,scratch,0)
      }
    },
    fit(a,x,y,z){
      const v=[]
      sample(v,0,x,y,z,eye)
      shoulder?.relief(v,0,x,y,z)
      displace(a,0,v,0)
    }
  }
}

// Strength in millimetres of the exact displacement field used by the compositor.
export function tissueInfluence(source,layer){
  const {reference:base,tissues}=source
  let field=fields.get(base)
  if(tissues.relief){
    field=field.slice()
    for(let i=0,j=0;i<base.points.length;i+=3,j+=7)
      tissues.relief(field,j,base.points[i],base.points[i+1],base.points[i+2])
  }
  const strength=new Float32Array(base.points.length/3)
  for(let i=0,j=0;i<strength.length;i++,j+=7){
    strength[i]=layer==='muscle'?tissues.muscle*Math.hypot(field[j+2],field[j+3],field[j+4]):
      layer==='soft'?tissues.soft*Math.hypot(field[j+5],field[j+6]):
      tissues.skeleton*Math.hypot(field[j],field[j+1])
  }
  return strength
}
