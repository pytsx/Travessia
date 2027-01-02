import {random} from '@travessia/engine'
import {canvas} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import {generateProceduralTree,proceduralTreeVariants} from '@travessia/engine/procedural-trees'
import {stoneLods} from './open-stone.js'

// Layer periodic value noise at mineral, grain and fibre scales. All swatches
// share a repeat boundary, including across separately streamed terrain.
function surface(color,seed,pattern='rock'){
  const rng=random(seed),size=512
  const tex=canvas(size,(ctx,n)=>{
    const image=ctx.createImageData(n,n),out=image.data,f=new Float32Array(n*n)
    for(let m=4;m<=256;m*=2){
      const knots=Float32Array.from({length:m*m},()=>rng()-.5)
      const amp=.65/(m/4)**.32
      for(let j=0;j<n;j++){
        const y=j*m/n,a=Math.floor(y)*m,b=(a+m)%(m*m),v=y%1
        for(let i=0;i<n;i++){
          const x=i*m/n,l=Math.floor(x),r=(l+1)%m,u=x%1
          f[j*n+i]+=amp*((knots[a+l]*(1-u)+knots[a+r]*u)*(1-v)+(knots[b+l]*(1-u)+knots[b+r]*u)*v)
        }
      }
    }
    const rgb=[color>>16,(color>>8)&255,color&255]
    for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
      const noise=f[k],grit=rng()-.5
      let gain=1+noise*.45+grit*.27
      if(pattern==='cloth')gain=1+noise*.18+grit*.1+.14*Math.sin(i*1.57)*Math.cos(j*1.57)
      if(pattern==='metal')gain=1+noise*.18+grit*.08+.04*Math.cos(10*j+noise)
      if(pattern==='bark')gain+=.19*Math.sin(40*Math.PI*i/n+noise*6)+.075*Math.sin(170*Math.PI*i/n+noise*10)
      if(pattern==='rock')gain-=.2*Math.exp(-Math.abs(Math.sin(j*.049+noise*4))*12)
      for(let c=0;c<3;c++)out[4*k+c]=rgb[c]*gain
      out[4*k+3]=255
    }
    ctx.putImageData(image,0,0)
    if(pattern==='soil'||pattern==='rock')for(let i=0;i<3600;i++){
      ctx.fillStyle=rng()<.5?'#fff1cc30':'#130b0880'
      ctx.beginPath();ctx.ellipse(rng()*n,rng()*n,.25+4*rng()**6,.24+rng(),rng()*4,0,7);ctx.fill()
    }
  })
  tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping
  return tex
}
export function surfaces(){
  const tiles=[0x9c8d79,0x928a83,0x9f7354,0xb2aaa0,0x725339,0x69594b,0x69673e]
    .map((color,i)=>surface(color,119+i,i===4||i===6?'soil':'rock'))
  return {tiles,armor:[surface(0xa6a39d,13,'cloth'),surface(0x756059,14,'bark'),surface(0xd8d8da,15,'metal'),surface(0xe7cb96,16,'metal')]}
}

function leaves(){
  const rng=random(718)
  return canvas(512,c=>{
    function shoot(x,y,length,a,depth){
      const u=x+Math.sin(a)*length,v=y-Math.cos(a)*length
      c.strokeStyle='#695736';c.lineWidth=1+depth
      c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()
      for(let j=1;j<=4;j++){
        const t=j/4,d=(j%2?1:-1)
        if(depth>0)shoot(x+(u-x)*t,y+(v-y)*t,length*(.48+rng()*.2),a+d*(.27+rng()*.9),depth-1)
        else{
          c.save();c.translate(x+(u-x)*t,y+(v-y)*t);c.rotate(a+d*(.44+rng()))
          const l=25+rng()*37,w=l*(.28+rng()*.17)
          c.fillStyle='hsl('+(68+rng()*24)+' 36% '+(23+rng()*26)+'%)'
          c.beginPath();c.moveTo(0,0);c.bezierCurveTo(-w,-l*.4,-w*.7,-l*.7,0,-l)
          c.bezierCurveTo(w*.85,-l*.7,w,-l*.4,0,0);c.fill()
          c.strokeStyle='#d5dd8b70';c.lineWidth=1.3;c.beginPath();c.moveTo(0,0);c.lineTo(0,-l*.9);c.stroke();c.restore()
        }
      }
    }
    for(let j=-1;j<=1;j++)shoot(256,490,223,j*.64,2)
  })
}
function tuft(blades,bush){
  const rng=random(bush?51:37),data=[],indices=[]
  for(let i=0;i<blades;i++){
    const a=i*2.39996,dx=Math.sin(a),dz=Math.cos(a),r=rng()*(bush?.42:.043)
    const h=bush?.47+rng()*.78-r*.43:.026+rng()*.033
    const lean=(bush?.1:.006)*(1+2*rng()),w=bush?.044+rng()*.08:.002+rng()*.002
    const k=data.length/5
    for(const [t,width] of [[0,.26],[.58,1],[1,.02]])for(const s of [-1,1]){
      const along=r+t*t*lean,side=s*w*width
      data.push(dx*along+dz*side,h*t,dz*along-dx*side,(s+1)/2,1-t)
    }
    indices.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4,k+4,k+3,k+5)
  }
  return [data,indices]
}
export function plants(){
  const oak=generateProceduralTree(proceduralTreeVariants.forest_oak_mature)
  const assets={
    wood:{lods:oak.wood,tex:surface(0x827060,376,'bark')},
    leaf:{lods:oak.leaf,tex:leaves()},
    stone:{lods:stoneLods,tex:surface(0x918981,929)},
    bush:{lods:[104,50,18].map(n=>tuft(n,true)),tex:surface(0x6f873a,551,'cloth')},
    grass:{lods:[tuft(12,false)],tex:surface(0x7c953f,357,'cloth')},
  }
  for(const a of Object.values(assets))a.tex.flipY=false
  return assets
}
