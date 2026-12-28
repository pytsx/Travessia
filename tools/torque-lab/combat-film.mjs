// Compose captured native frames only. No interpolation, camera changes or sim.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright-core'
const root=process.argv[2]
const src=['current','qp'].map(k=>root+'/dist/movie-'+k+'-drySame/')
const read=p=>JSON.parse(readFileSync(p))
const loads=src.map(p=>read(p+'loads.json'))
const samples=src.map(p=>read(p+'report.json').physical.proof.samples)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:120000,args:['--disable-audio-output']})
try{
 const page=await browser.newPage({offline:true})
 await page.evaluate(({loads,samples})=>{
   const c=document.createElement('canvas')
   c.width=1440;c.height=846
   const g=c.getContext('2d')
   const accent='#6ce0c0',dim='#b3c3c7',white='#f7f4ed',gold='#fac47c'
   const text=(s,x,y,size=20,color=white,w=500)=>{
     g.font=w+' '+size+'px "Segoe UI",sans-serif'
     g.fillStyle=color;g.fillText(s,x,y)
   }
   const box=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)}
   const images=[new Image(),new Image()]
   const stages={balance:'equilíbrio',protect:'proteção',settle:'acomodação',yield:'amortecimento',brace:'apoio',press:'pressão',gather:'recolhimento',transfer:'transferência',extend:'extensão',rest:'repouso'}
   const curves=loads.map(data=>Array.from({length:400},(_,t)=>{
     const a=data.find(x=>x.t===t)
     const v=k=>(a?.byId[k+'_l'][1]??0)*60+(a?.byId[k+'_r'][1]??0)*60
     return [v('foot'),v('hand'),a?.margin??null]
   }))
   globalThis.compose=async(t,frames,slow)=>{
     box(0,0,c.width,c.height,'#101e27')
     text('06    Aqueronte   /   combate real na Divina',22,43,30,white,700)
     text('Seed 234891    ·    Brasa   110,56 N·s    ·    terreno seco    ·    observador em 1ª pessoa',22,77,20,dim)
     text('Passo físico  '+t,1035,43,21,dim,600)
     text(slow?'⅓×':'1×',1340,43,23,white,600)
     text('A    /    Controle da main',22,114,22,white,700)
     text('B    /    TSID na prevenção  ·  auxílio externo zerado',744,114,22,accent,700)
     for(const i of [0,1]){
       const x=12+i*712
       images[i].src='data:image/jpeg;base64,'+frames[i]
       await images[i].decode()
       g.drawImage(images[i],x,126,704,444)
       const row=loads[i].find(r=>r.t===t)
       const sample=samples[i][t]
       const [feet,hands,m]=curves[i][t]
       const control=row?.state==='falling'?'queda':row?.state==='resting'?'repouso':row?.command?.tau?'torques nas juntas':stages[row?.stage]??(row?'controle físico':'locomoção')
       text([row?'RAPIER':'KCC',control,'HP '+sample.hp,m==null?'':('margem '+Math.round(1000*m)+' mm')].filter(Boolean).join('   /   '),x+9,604,21,white,600)
       if(row){
         text('Pés  '+Math.round(feet)+' N',x+9,640,18,accent,600)
         text('Mãos  '+Math.round(hands)+' N',x+168,640,18,gold,600)
         text('Auxílio  '+Math.round(row.aux.reduce((a,b)=>a+b,0)*60)+' Nm',x+360,640,18,dim,500)
       }else text('Sem leitura de carga articular',x+9,640,18,dim)
       const X=j=>x+10+680*j/399
       const Y=y=>753-Math.min(1200,Math.max(0,y))*.079
       for(const y of [0,600,1200])box(x+10,Y(y),680,1,'#31444b')
       for(const k of [0,1]){
         g.beginPath()
         for(let j=0;j<=t;j++)g.lineTo(X(j),Y(curves[i][j][k]))
         g.strokeStyle=k?gold:accent;g.lineWidth=2;g.stroke()
       }
       box(X(t),656,1.5,98,white)
       text('Normais verticais brutas    /    escala de 0 a 1.200 N',x+9,781,16,dim)
       const aux=loads[i].filter(x=>x.t<=t).reduce((s,v)=>s+v.aux[0]+v.aux[1],0)
       text('Impulso angular auxiliar acumulado    '+aux.toFixed(1).replace('.',',')+' N·m·s',x+9,817,19,white,600)
     }
     return c.toDataURL('image/jpeg',.95).split(',')[1]
   }
 },{loads,samples})
 mkdirSync('dist/scene',{recursive:true})
 for(let j=1;j<=100;j++){
   const k=String(j).padStart(3,'0')
   const frames=src.map(p=>readFileSync(p+'v'+k+'.jpg','base64'))
   for(const slow of j<=36?[false,true]:[false]){
     const result=await page.evaluate(args=>compose(...args),[4*j-1,frames,slow])
     writeFileSync('dist/scene/'+(slow?'slow':'game')+k+'.jpg',Buffer.from(result,'base64'))
   }
 }
}finally{await browser.close()}
