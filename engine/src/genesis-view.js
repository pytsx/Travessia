// Read-only cartography. Both projections consume actual intermediate
// samples. No clock, weather simulation or loading percentage lives here.
export const genesisStages={relief:'Rocha exposta',water:'Drenagem e erosão',soil:'Formação do solo',
  pioneers:'Plantas pioneiras',forest:'Sucessão ecológica',present:'Cobertura atual'}
const clamp=x=>Math.min(1,Math.max(0,x))
const rgb=(r,g,b)=>'rgb('+Math.round(r)+','+Math.round(g)+','+Math.round(b)+')'
const yearLabel=n=>n<1&&n>0?n.toFixed(2).replace('.',','):Math.round(n).toLocaleString('pt-BR')
export function historicalDate(frame){
  if(frame.year===frame.age)return 'Presente'
  const label=yearLabel(frame.age-frame.year)
  return label+(label==='1'?' ano atrás':' anos atrás')
}
export function coverMean(frame,field){
  const f=frame.grid[field]
  return Math.round(100*f.reduce((s,v)=>s+v,0)/f.length)
}
const colorScale={rainWear:.10,riverWear:.10,windWear:.03,dust:.02,flow:4,wear:.16,sediment:.12,litter:.5}
const ramp={
 rainWear:[151,189,207],riverWear:[102,193,249],windWear:[245,167,109],dust:[234,206,146],
 windLoad:[120,216,187],shelter:[152,176,239],weathering:[244,181,97],
 water:[73,189,208],moisture:[97,199,190],flow:[87,178,228],canopy:[77,196,135],pioneer:[185,207,108],
 soil:[232,191,124],moss:[164,192,94],temperature:[254,154,97],rain:[120,172,226],exposure:[255,213,114],
 rock:[211,198,179],sediment:[248,200,126],wear:[237,148,103],litter:[204,145,92],reserve:[245,196,115]
}
function pigments(frame,layer='land'){
  const g=frame.grid,n=frame.cells+1,total=n*n,data=new Uint8ClampedArray(total*4)
  const colors=ramp[layer]
  let min=Infinity,max=-Infinity
  for(const h of g.height){min=Math.min(min,h);max=Math.max(max,h)}
  for(let k=0;k<total;k++){
    const left=k%n===0?k:k-1,right=k%n===n-1?k:k+1
    const dx=(g.height[right]-g.height[left])/frame.step,dz=(g.height[Math.min(total-1,k+n)]-g.height[Math.max(k-n,0)])/frame.step
    const light=.95+.46*(dx+.56*dz)/Math.hypot(.65,dx,dz)
    const relief=(g.height[k]-min)/Math.max(.01,max-min)
    let r,b,v
    if(layer==='height'){
      r=(53+173*relief)*light;v=(110+106*relief)*light;b=(104+66*relief)*light
    }else if(colors){
      const t=clamp(g[layer][k]/(colorScale[layer]??1))
      r=20+colors[0]*t;v=38+colors[1]*t;b=41+colors[2]*t
    }else{
      const rock=g.rock[k],soil=g.soil[k],green=clamp(g.canopy[k]*1.1+g.pioneer[k]*.8+g.moss[k]*.24)
      const water=clamp(g.water[k]*1.4),silt=clamp(6*g.sediment[k])
      const hue=relief*21+silt*14
      r=(183-57*rock+hue+soil*17)*(1-green)+green*48
      v=(151-30*rock+hue+soil*42)*(1-green)+green*106
      b=(110+4*rock+hue+soil*6)*(1-green)+green*73
      r=r*light*(1-water)+water*51;v=v*light*(1-water)+water*138;b=b*light*(1-water)+water*158
    }
    const q=4*k
    data[q]=r;data[q+1]=v;data[q+2]=b;data[q+3]=255
  }
  return {data,min,max}
}
function grain(i){
  let h=Math.imul(i^0x479be95d,0x45d9f3b)
  h=Math.imul(h^(h>>>16),0x45d9f3b)
  return ((h^(h>>>16))>>>0)/4294967296
}
function crowns(ctx,x,y,r,t,light){
  ctx.fillStyle='rgba(12,41,34,.34)'
  ctx.beginPath();ctx.ellipse(x+r*.52,y,r*1.22,r*.45,.1,0,Math.PI*2);ctx.fill()
  ctx.fillStyle=rgb(22+26*t,61+39*t,50+18*t)
  ctx.beginPath();ctx.ellipse(x,y-r*.92,r*.81,r*1.29,0,0,Math.PI*2);ctx.fill()
  ctx.fillStyle=rgb(54+58*t*light,100+66*t*light,62+27*t)
  ctx.beginPath();ctx.ellipse(x-r*.21,y-1.38*r,.55*r,.81*r,-.25,0,Math.PI*2);ctx.fill()
}
export function drawGenesisMap(canvas,frame,layer='land'){
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=canvas.width,h=canvas.height
  const {data}=pigments(frame,layer),n=frame.cells+1,g=frame.grid
  const bitmap=document.createElement('canvas')
  bitmap.width=bitmap.height=n
  bitmap.getContext('2d').putImageData(new ImageData(data,n,n),0,0)
  ctx.imageSmoothingEnabled=true
  ctx.drawImage(bitmap,.5,.5,n-1,n-1,0,0,w,h)
  if(layer==='land'){
    for(let k=0;k<n*n;k++){
      const x=(k%n+.49*(grain(k+91)-.5))*w/(n-1),y=(Math.floor(k/n)+.49*(grain(k+92)-.5))*h/(n-1)
      if(g.reserve[k]&&!g.water[k]){
        ctx.fillStyle='rgba(246,217,153,.42)';ctx.fillRect(x-1,y-1,2,2)
      }
      if(grain(k+11)<g.canopy[k])crowns(ctx,x,y,(.2+grain(k)*.44)*w/n,grain(k+71),1)
    }
  }
  ctx.strokeStyle='rgba(240,240,219,.19)';ctx.lineWidth=1
  for(let i=1;i<8;i++){
    ctx.beginPath();ctx.moveTo(i*w/8,0);ctx.lineTo(i*w/8,h);ctx.moveTo(0,i*h/8);ctx.lineTo(w,i*h/8);ctx.stroke()
  }
}

// Orthographic camera over the height mesh. Back-to-front rows retain
// relief occlusion. The canopy glyphs encode population, not game objects.
export function drawGenesisPanorama(canvas,frame,angle=.35){
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=canvas.width,h=canvas.height
  const {data,min,max}=pigments(frame),n=frame.cells+1,g=frame.grid
  // Reserve headroom for crowns and the cut face, even when the
  // lowest column is at the nearest corner of the domain.
  const ca=Math.cos(angle),sa=Math.sin(angle),scale=Math.min(w*.86,h*1.43)/(ca+sa)
  const step=scale/frame.cells,vertical=Math.min(h*.21/Math.max(1,max-min),step/frame.step*2.2)
  const x=new Float32Array(n*n),y=new Float32Array(n*n)
  ctx.clearRect(0,0,w,h)
  const glow=ctx.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,h*.5)
  glow.addColorStop(0,'#396156');glow.addColorStop(1,'#13272500')
  ctx.fillStyle=glow;ctx.fillRect(0,0,w,h)
  for(let k=0;k<n*n;k++){
    const u=k%n*step-scale/2,v=Math.floor(k/n)*step-scale/2
    x[k]=w*.5+ca*u-sa*v
    y[k]=h*.502+.45*(sa*u+ca*v)-(g.height[k]-(min+max)*.5)*vertical
  }
  function edge(a,b){
    ctx.fillStyle=rgb(56+12*grain(a),59+10*grain(a),47+9*grain(a))
    ctx.beginPath();ctx.moveTo(x[a],y[a]);ctx.lineTo(x[b],y[b])
    ctx.lineTo(x[b],y[b]+h*.034+(g.height[b]-min)*vertical)
    ctx.lineTo(x[a],y[a]+h*.034+(g.height[a]-min)*vertical);ctx.fill()
  }
  ctx.lineWidth=1.05;ctx.lineJoin='round'
  for(let j=0;j<n-1;j++)for(let i=0,k=j*n;i<n-1;i++,k++){
    const a=k+1,b=k+n,c=b+1,t=grain(k+513)
    if(i===n-2)edge(a,c)
    if(j===n-2)edge(b,c)
    const f=4*k,l=.944+.098*t
    ctx.strokeStyle=ctx.fillStyle=rgb(l*data[f],l*data[f+1],l*data[f+2])
    ctx.beginPath();ctx.moveTo(x[k],y[k]);ctx.lineTo(x[a],y[a]);ctx.lineTo(x[c],y[c]);ctx.lineTo(x[b],y[b]);ctx.closePath()
    ctx.stroke();ctx.fill()
    if(g.water[k]>.55&&t<.33){
      ctx.fillStyle='rgba(216,238,224,.64)';ctx.fillRect(x[k],y[k],step*.55,1)
    }
    if(g.canopy[k]>grain(k+11)){
      const r=step*(.38+.53*grain(k))*Math.min(1,.52+g.canopy[k])
      const u=.18+.64*grain(k+91),v=.18+.64*grain(k+92)
      crowns(ctx,x[k]+step*(ca*u-sa*v),y[k]+u*(y[a]-y[k])+v*(y[b]-y[k]),r,t,1)
    }
  }
}

// Yield only while CPU work remains, and never schedule a timer to hold
// the finished map on screen. A cached layout emits no synthetic replay.
export async function presentGenesis(iterator,host,title,seed){
  let panel,canvas,label,date,info,started=performance.now(),stage
  for(;;){
    const next=iterator.next()
    if(next.done)return next.value
    const f=next.value
    if(f?.grid){
      if(!panel){
        panel=document.createElement('div')
        panel.dataset.genesis=''
        panel.style.cssText='position:absolute;inset:0;display:grid;grid-template-rows:auto auto minmax(0,1fr) auto auto;justify-items:center;align-items:center;padding:5vh 3vw;box-sizing:border-box;background:radial-gradient(ellipse at 50% 46%,#23463e,#101e20 73%);font:14px system-ui;color:#eee9d6;text-align:center;z-index:1'
        panel.innerHTML='<div style="letter-spacing:.29em;color:#cbb98b;font-size:11px">TRAVESSIA &nbsp; / &nbsp; GÊNESE</div><div style="font:normal clamp(26px,5vh,54px) Georgia;margin-top:1.2vh"></div><canvas width="1120" height="602" style="width:100%;height:100%;object-fit:contain;position:static"></canvas><div style="color:#dbc698;letter-spacing:.06em;font:normal clamp(19px,3.6vh,35px) Georgia"></div><div style="font-variant-numeric:tabular-nums;color:#c2cebf;margin-top:1.5vh;line-height:1.6"></div>'
        host.append(panel)
        ;[,label,canvas,date,info]=panel.children
        label.textContent=title
      }
      panel.dataset.stage=f.stage
      panel.dataset.year=f.year
      drawGenesisPanorama(canvas,f,.26+.24*f.year/Math.max(1,f.age))
      date.textContent=genesisStages[f.stage]+'  ·  '+historicalDate(f)
      info.textContent='Seed '+seed+'　/　Umidade '+coverMean(f,'moisture')+'%　/　Copa '+coverMean(f,'canopy')+'%'
    }
    if(f?.stage==='present')continue
    if(f?.stage&&f.stage!==stage||performance.now()-started>9){
      stage=f?.stage
      await new Promise(resolve=>requestAnimationFrame(resolve))
      started=performance.now()
    }
  }
}
