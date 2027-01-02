// Sampling of anatomical sections with cubic Hermite tangents.
// Build the table once. Field evaluation then takes a single lookup.
function sections(rows){
  const table=[]
  const slope=(i,k)=>{
    const a=rows[Math.max(0,i-1)],b=rows[Math.min(rows.length-1,i+1)]
    return (b[k]-a[k])/(b[0]-a[0])
  }
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i],h=b[0]-a[0]
    for(let x=a[0];x<=b[0];x++){
      const t=(x-a[0])/h,s=1-t
      table[x]=a.map((v,k)=>v*s*s*(1+2*t)+b[k]*t*t*(1+2*s)
        +h*s*t*(s*slope(i-1,k)-t*slope(i,k)))
    }
  }
  return table
}
const bell=(x,r)=>Math.exp(-((x/r)**2))
const blend=(a,b,k)=>Math.min(a,b)-Math.max(k-Math.abs(a-b),0)**2/(4*k)
const oval=(x,z,a,b)=>(Math.sqrt((x/a)**2+(z/b)**2)-1)*Math.min(a,b)

export function torsoField(woman,origin){
  const shoulder=origin('upperarm_l').x*1000
  const hip=origin('thigh_l').x*1000
  const build=woman?.76:.965
  // Height, half-breadth, sternum/abdomen depth and back depth.
  const trunk=sections([
    [811,3,-37,-45],[829,65,12,-106],[860,124,49,-134],
    [914,woman?181:156,79,-148],[975,woman?178:161,89,-147],
    [1040,woman?148:154,91,-124],[1110,woman?122:146,85,-115],
    [1164,woman?119:143,85,-121],[1246,woman?140:167,90,-142],
    [1326,woman?153:185,91,-159],[1398,woman?155:187,78,-158],
    [1447,woman?157:184,60,-146],[1482,164,37,-127],[1498,114,26,-115],
    [1513,76,19,-108],[1529,53,15,-102],[1546,46,14,-97],
    [1570,45,16,-95],[1591,46,26,-94],[1625,52,27,-100],
    [1679,3,-29,-36],
  ])
  // Lateral offset of the quads, patella, shin and asymmetric calf.
  const leg=sections([
    [128,0,37,42,-75],[169,0,38,43,-71],[222,0,42,50,-68],
    [294,2,53,63,-64],[357,5,64,75,-58],[400,5,66,77,-52],
    [456,2,58,69,-42],[501,-2,54,60,-31],[537,-4,59,62,-24],
    [569,-5,60,62,-25],[602,-4,66,71,-26],[681,0,76,87,-29],
    [751,2,woman?91:87,101,-34],[824,-1,woman?100:92,107,-38],
    [887,-9,woman?104:94,109,-43],[949,-17,woman?95:84,97,-49],
    [995,-24,66,68,-45],[1030,-39,5,6,-46],
  ])
  const arm=sections([
    [106,4,6,1440,-59],[150,53,67,1458,-56],
    [188,76,84,1450,-55],[232,78,84,1451,-59],[272,68,73,1451,-62],
    [315,59,65,1450,-65],[368,57,63,1447,-67],[420,46,51,1448,-69],
    [456,42,46,1451,-72],[485,45,48,1451,-68],[526,49,52,1450,-63],
    [568,44,47,1450,-61],[621,34,39,1451,-63],[660,28,34,1451,-65],
    [688,26,34,1451,-65],
  ])
  return function field(x,y,z){
    x=Math.abs(x)
    let d=300
    const t=trunk[Math.round(y)]
    if(t && x<267){
      const [,r,front,back]=t
      const mid=(front+back)/2
      const dz=z-mid
      const depth=(front-back)/2
      const face=dz>0
      // Clavicle and suprasternal notch lead into the pectoral plane.
      let relief=0
      if(face){
        relief=10*bell(y-1461-.13*x,15)*bell(x-83,69)-5*bell(x,16)*bell(y-1469,14)
          +3.8*bell(x-18-.45*(y-1483),8)*bell(y-1514,55)
        if(woman){
          const q=((x-76)/71)**2+((y-1326)/72)**2
          relief+=55*Math.exp(-.91*q**1.36)-3.5*bell(y-1257,11)*bell(x-76,62)
        }else{
          relief+=25*bell(x-85,81)*bell(y-1361,61)-6*bell(x,12)*bell(y-1360,60)
            -6*bell(y-1300+.13*x,14)*bell(x-72,58)
        }
        relief+=4*bell(x-103+.21*(y-1162),19)*bell(y-1150,74)
          -4.5*bell(y-974-.52*x,12)*bell(x-85,55)
      }else{
        relief=7*bell(x-94,52)*bell(y-1390,91)-8*bell(x,14)*bell(y-1255,210)
          +(woman?39:30)*bell(x-79,71)*bell(y-924,78)-11*bell(x,12)*bell(y-908,54)
      }
      d=oval(x,dz,r,depth+relief)
    }
    const l=leg[Math.round(y)]
    if(l && x<264){
      const [,offset,r,depth,mid]=l, u=x-hip-offset
      const width=r*(1-(1-build)*.48*bell(y-356,261))
      const front=z>mid
      const relief=front?9*bell(y-539,28)*bell(u,30)+4*bell(u+7,14)*bell(y-363,116)
        +6*bell(u+29,26)*bell(y-626,45)+5*bell(u-22,33)*bell(y-730,96)
        :6*bell(u+21,31)*bell(y-382,69)-5*bell(y-524,17)*bell(u,41)
      const limb=oval(u,z-mid,width,depth*(woman?.937:1)+relief)
      d=blend(d,limb,33)
    }
    if(y>1320 && y<1570){
      const a=arm[Math.round(x)]
      if(a){
        const [,r,depth,h,mid]=a
        const deltoid=bell(x-shoulder,66)
        const volume=build-.042*deltoid+.09*bell(x-645,70)
        const relief=z>mid ? 6*bell(x-346,53)*bell(y-h+7,39) : 7*bell(x-456,24)*bell(y-h,27)
        const limb=oval(y-h+(woman?12:7)*deltoid,z-mid,r*volume,depth*volume+relief)
        d=blend(d,limb,35)
      }
    }
    return d
  }
}
