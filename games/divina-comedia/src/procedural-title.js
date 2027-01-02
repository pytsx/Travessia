import {random} from '@travessia/engine'

// Compose a painted valley at dusk, with a different skyline for each sky.
function paint(w,h,draw){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  draw(c.getContext('2d'))
  return c.toDataURL('image/png')
}
function valley(c,seed,light){
  const r=random(seed),sun=740,sky=c.createRadialGradient(sun,275,3,sun,275,480)
  for(const [t,col] of [[0,'#ffefd0'],[.18,light],[.52,'#4e4148'],[1,'#10151f']])sky.addColorStop(t,col)
  c.fillStyle=sky;c.fillRect(0,0,1000,600)
  function circle(x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,7);c.fill()
  }
  circle(sun,240,63,'#fff3d9')
  for(let i=0;i<500;i++)circle(r()*1000,r()*200,r()*.8,'#ffebd9a0')
  for(let i=0;i<260;i++){
    c.fillStyle=r()<.5?'#f7b7800a':'#16152409'
    c.fillRect(310+r()*700,r()*350,120+r()*220,2+r()*10)
  }
  for(let i=0;i<7;i++){
    const color=['#8c6258','#755151','#593d41','#3e313b','#282634','#191922','#0c0e15'][i]
    const ridge=x=>300+i*44-Math.abs(x-sun)*(.56+.036*i)+Math.sin(x/43+i*5)*29+Math.cos(x/14+i*4)*9
    c.fillStyle=color;c.beginPath();c.moveTo(0,600)
    for(let x=0;x<=1000;x+=2)c.lineTo(x,ridge(x)+r()*6)
    c.lineTo(1000,600);c.fill()
    for(let k=0;k<460;k++){
      const x=r()*1000,y=ridge(x)+7,h=(5+2*i)*(r()+.6)*(i<3?1:2)
      if(i===1&&x>820&&x<940){
        c.fillRect(x,y-h*3,6,h*4);continue
      }
      c.beginPath();c.moveTo(x,y-h);c.lineTo(x-h*.22,y+1);c.lineTo(x+h*.22,y+1);c.fill()
    }
    if(i===4){
      c.fillStyle='#281d22';c.fillRect(520,351,480,14)
      for(let x=520;x<1000;x+=63){
        c.fillRect(x,360,10,150)
        c.beginPath();c.moveTo(x,360);c.lineTo(x,405);c.quadraticCurveTo(x+36,324,x+72,405);c.lineTo(x+72,360);c.fill()
      }
    }
  }
  // The pilgrim on the near ridge, cloak trailing into the wind.
  c.fillStyle='#100f15';c.beginPath();c.moveTo(1000,500);c.lineTo(800,453);c.lineTo(668,475);c.lineTo(580,600);c.lineTo(1000,600);c.fill()
  c.fillStyle='#771f22';c.beginPath();c.moveTo(787,373);c.quadraticCurveTo(760,401,766,469);c.bezierCurveTo(806,445,835,472,878,428);c.quadraticCurveTo(842,432,804,374);c.fill()
  circle(789,368,11,'#251820')
  c.strokeStyle='#e69251';c.lineWidth=1.7;c.beginPath();c.moveTo(790,376);c.quadraticCurveTo(764,400,765,461);c.stroke()
  for(let k=0;k<180;k++)circle(520+r()*480,380+r()*220,r()*1.3,'#ff9c548a')
}
export function titleArt(){
  const cover=paint(1800,1080,c=>{c.scale(1.8,1.8);valley(c,1265,'#e19357')})
  const sky=paint(750,1800,c=>{
    c.scale(.75,.75)
    for(const [i,color] of ['#b84f31','#c38d5f','#6795a4','#f3d28a'].entries()){
      valley(c,1265+i,color);c.translate(0,600)
    }
  })
  const cast=paint(480,320,c=>{
    for(let i=0;i<6;i++){
      c.save();c.translate(i%3*160+80,Math.floor(i/3)*160+80)
      const color=['#84653e','#5f8893','#992523','#705444','#907542','#505758'][i]
      c.fillStyle='#1c1920';c.fillRect(-80,-80,160,160)
      c.strokeStyle='#c8a774';c.lineWidth=1.3
      for(const k of [54,59]){c.beginPath();c.arc(0,-6,k,0,7);c.stroke()}
      c.fillStyle=color;c.beginPath();c.moveTo(-74,80);c.quadraticCurveTo(-60,39,-24,30)
      c.bezierCurveTo(-37,-60,51,-68,39,30);c.quadraticCurveTo(74,56,79,80);c.fill()
      c.fillStyle='#f6d199';c.beginPath();c.moveTo(-24,-20);c.lineTo(-34,1);c.lineTo(-27,3)
      c.lineTo(-24,20);c.lineTo(-11,24);c.lineTo(-12,40);c.lineTo(16,28);c.lineTo(4,-21);c.fill()
      c.fillStyle='#2b2023';c.fillRect(-23,-10,11,3)
      c.fillStyle=['#bfab85','#cd8943','#482127','#715134','#604638','#302739'][i]
      c.beginPath();c.ellipse(7,-25,32,18,.4,0,7);c.fill();c.restore()
    }
  })
  return {cover,sky,cast}
}
