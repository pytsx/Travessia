// Shared CPU kernels for the offline worker and the campaign atlas.
import {clamp,ramp as smooth} from './pbr-fields.js'
// Long-term substrate opportunity, not instantaneous wetness or a physical water inventory.
export function habitualSubstrateMoisture(humidity,precipitation,riverProximity){
 if(![humidity,precipitation,riverProximity].every(Number.isFinite))throw TypeError('Invalid habitual substrate input')
 const retained=.64*smooth(.22,.76,.65*clamp(humidity)+.35*clamp(precipitation));return 1-(1-retained)*(1-clamp(riverProximity))
}
// One periodic miniature moss surface shared by every colony in a region.
// Rasterize actual lanceolate leaf silhouettes and ridges, not independent
// color/noise. R=height,G=tip pigment,B=substrate AO,A=leaf coverage.
// All levels have independent periodic gutters; habitat remains exact L0.
export function createMossLeafTile(){
 const n=256,raw=new Uint8Array(n*n*4),height=new Float32Array(n*n),pigment=new Float32Array(n*n),coverage=new Float32Array(n*n)
 let seed=0x8ea73c51
 const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296}
 const wrap=x=>((x%n)+n)%n
 // Draw 2–5 mm overlapping leaves around 4–10 mm irregular cushions.
 for(let c=0;c<700;c++){
  const cx=rand()*n,cy=rand()*n,angle=rand()*Math.PI*2,count=5+Math.floor(rand()*5),wet=.26+.74*rand()
  for(let l=0;l<count;l++){
   const a=angle+l/count*Math.PI*2+(rand()-.5)*.6,dx=Math.cos(a),dy=Math.sin(a),length=4.0+rand()*4.8,width=1.1+rand()*1.5,x=cx+(rand()-.5)*3,y=cy+(rand()-.5)*3,tip=.25+.75*wet*rand(),base=.16+.23*rand()
   const r=Math.ceil(length+width+1)
   for(let j=Math.floor(y)-r;j<=Math.floor(y)+r;j++)for(let i=Math.floor(x)-r;i<=Math.floor(x)+r;i++){
    const u=i+.5-x,v=j+.5-y,t=(u*dx+v*dy)/length;if(t<0||t>1)continue
    const taper=Math.max(.09,Math.sin(Math.PI*t)**.68),side=(-u*dy+v*dx)/(width*taper),shape=Math.abs(side)
    if(shape>1.15)continue
    const a=1-smooth(.74,1.15,shape),h=(base+.55*Math.sin(Math.PI*t*.87))*(.36+.64*(1-Math.min(1,shape)))*a,k=wrap(j)*n+wrap(i)
    if(h>height[k]){height[k]=h;pigment[k]=clamp(tip*(.56+.44*t)+.14*(1-Math.min(1,shape)));coverage[k]=Math.max(coverage[k],a)}
   }
  }
 }
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const k=j*n+i,h=height[k],near=Math.max(height[j*n+wrap(i-1)],height[j*n+wrap(i+1)],height[wrap(j-1)*n+i],height[wrap(j+1)*n+i]),a=coverage[k]
  raw[k*4]=Math.round(clamp(.07+h)*255);raw[k*4+1]=Math.round(clamp(.12+pigment[k]*.88)*255);raw[k*4+2]=Math.round(clamp(.52+.48*a-.27*Math.max(0,near-h))*255);raw[k*4+3]=Math.round(a*255)
 }
 return raw
}
