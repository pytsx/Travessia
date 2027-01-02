import {wrap,span,north,east,arena,origin,riverSpacing} from './open-field.js'

// The local chart follows the player through seams. The overview is fixed
// to the canonical square, with a single sample per pixel and no tile load.
export function openChart(g,wide) {
  const map=document.createElement('canvas')
  map.width=map.height=560
  map.setAttribute('aria-label',wide?'Carta da dimensão':'Arredores do peregrino')
  const c=map.getContext('2d'),image=c.createImageData(560,560)
  const world=g.open,scale=wide?560/span:2.25,p=wide?{x:0,z:origin}:g.p
  const xy=o=>[280+wrap(o.x-p.x)*scale,280+wrap(o.z-p.z)*scale]
  const last=new Float32Array(560)
  for(let j=0;j<560;j++)for(let i=0;i<560;i++){
    const x=p.x+(i-280)/scale,z=p.z+(j-280)/scale
    const height=g.field.bed(x,z)
    const light=Math.max(.5,Math.min(1.55,1+height*.033+(height-last[i])*scale*.8))
    last[i]=height
    const contour=!wide&&Math.abs(height/3-Math.round(height/3))<.026
    const color=!wide&&g.field.depth(x,z)>.04?[42,100,127]:contour?[94,105,84]:[39,63,55]
    const k=(j*560+i)*4
    for(let n=0;n<3;n++)image.data[k+n]=color[n]*light
    image.data[k+3]=255
  }
  c.putImageData(image,0,0)
  if(wide){
    // Rivers are narrower than one pixel at this scale. Trace the real
    // centreline instead of letting isolated samples break up the course.
    c.strokeStyle='#63abc18c';c.lineWidth=1.1
    for(let z=g.field.row(origin-span/2);z<origin+span/2;z+=riverSpacing){
      c.beginPath()
      for(let i=0;i<=560;i++){
        const v=280+(z+g.field.river((i-280)/scale,z)-origin)*scale
        if(i)c.lineTo(i,v)
        else c.moveTo(i,v)
      }
      c.stroke()
    }
  }
  c.strokeStyle='#efe1b821';c.lineWidth=1
  for(let i=0;i<=560;i+=70){
    c.beginPath();c.moveTo(i,0);c.lineTo(i,560);c.moveTo(0,i);c.lineTo(560,i);c.stroke()
  }
  function mark(o,glyph,color,text=''){
    let [x,y]=xy(o)
    if(wide){x=Math.max(16,Math.min(544,x));y=Math.max(16,Math.min(544,y))}
    c.textAlign='center';c.font='bold 22px Georgia'
    c.strokeStyle='#121e20';c.lineWidth=4;c.fillStyle=color
    c.strokeText(glyph,x,y+7);c.fillText(glyph,x,y+7)
    if(text){
      c.font='bold 14px sans-serif'
      const u=Math.max(61,Math.min(499,x)),v=y<28?y+29:y-16
      c.strokeText(text,u,v);c.fillText(text,u,v)
    }
  }
  if(!wide){
    for(const o of world.nodes)if(world.available(o)&&Math.hypot(o.x-p.x,o.z-p.z)<36){
      const [x,y]=xy(o)
      c.globalAlpha=Math.min(.85,(36-Math.hypot(o.x-p.x,o.z-p.z))/16)
      c.fillStyle={wood:'#db9c59',herb:'#5ed3a0',ore:'#ffdd80'}[o.material]
      c.beginPath();c.arc(x,y,1.6,0,2*Math.PI);c.fill()
    }
    c.globalAlpha=1
    for(const tree of world.level.plants)mark(tree,'♧','#bcff8c')
    for(const h of world.homes)mark(h,'✧','#95ffe7',h.school.name)
    for(const o of g.items)if(!o.taken)mark(o,'◆','#f2c590')
    for(const w of world.witches)mark(w,'●','#d9fff7')
  }else for(const h of Object.values(world.level.homes))mark(h,'✧','#95ffe7')
  for(const h of world.level.shelters)mark(h,'⌂','#fff1ba')
  for(const h of world.homestead.camps)mark(h,'⌂','#fff1ba')
  if(g.i<7)mark(north,'∩','#ffc461',wide?'Ponte e história':'Ponte norte')
  else mark(arena,'✦','#ffc461','Santuário')
  if(g.i)mark(east,'∩','#73cafa','Retorno')
  const [x,y]=xy(g.p)
  c.save();c.translate(x,y);c.rotate(g.p.yaw);c.fillStyle='#fff';c.strokeStyle='#0d1a25';c.lineWidth=3
  c.beginPath();c.moveTo(0,-14);c.lineTo(9,10);c.lineTo(0,6);c.lineTo(-9,10);c.closePath();c.stroke();c.fill();c.restore()
  c.fillStyle='#fff2d7';c.font='bold 17px Georgia';c.textAlign='center';c.fillText('N',28,31)
  c.fillText(wide?'11,2 km':'249 m',280,545)
  return map
}
