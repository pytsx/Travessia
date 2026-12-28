// Deterministic split screen from the Studio captures. Each image corresponds
// to an actual fixed tick. Slow playback exposes every tick without interpolation.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const [left='dist/before',right='dist/studioB',out='dist/films']=process.argv.slice(2)
const json=async path=>JSON.parse(await readFile(path,'utf8'))
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
try{
  const page=await browser.newPage({offline:true})
  await page.setContent('<canvas width="1600" height="900"></canvas>')
  const control=process.argv.includes('--control')
  const arms=process.argv.includes('--arms')
  const oblique=process.argv.includes('--oblique')
  const gait=process.argv.includes('--gait'),rise=arms||process.argv.includes('--rise')||oblique
  await page.evaluate(({control,arms})=>{
    const canvas=document.querySelector('canvas'),g=canvas.getContext('2d',{alpha:false})
    const milk='#f3f7fc',dim='#b3c3d0',mint='#7ef5d3',gold='#ffd17e',ink='#111d27'
    const label=(t,x,y,size,color=milk,weight=500,align='left')=>{
      g.fillStyle=color
      g.textAlign=align
      g.font=weight+' '+size+'px "Segoe UI", Arial, sans-serif'
      g.fillText(t,x,y)
    }
    const box=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)}
    function dot(x,y,r,color){
      g.beginPath()
      g.arc(x,y,r,0,2*Math.PI)
      g.strokeStyle=ink
      g.lineWidth=3
      g.stroke()
      g.fillStyle=color
      g.fill()
    }
    const phases={supported:'Em apoio',unbalanced:'Transferência de peso',unsupported:'Passo',handoff:'Retomada',
      controlled:'Estável',stepping:'Passo de reação',balancing:'Reequilíbrio',falling:'Queda',rising:'Levantando',
      resting:'Repouso',balance:'Reequilíbrio',protect:'Proteção',yield:'Absorção',settle:'Acomodação',
      rest:'Repouso',brace:'Preparação',press:'Apoio no chão',gather:'Flexão',transfer:'Transferência de peso',
      extend:'Extensão','settle-up':'Estabilização'}
    const names={foot:'pé',hand:'mão',lowerarm:'antebraço',upperarm:'braço',thigh:'coxa',calf:'perna',
      neck:'cabeça',pelvis:'pelve',spine:'tórax'}
    window.draw=async({rows,photos,slow,tick,last,subtitle,chapter,gait,rise})=>{
      const images=await Promise.all(photos.map(async data=>{
        const img=new Image()
        img.src='data:image/jpeg;base64,'+data
        await img.decode()
        return img
      }))
      box(0,0,1600,900,ink)
      const top=102,H=687
      for(const [i,row] of rows.entries()){
        const x=800*i
        const color=i?mint:gold
        g.drawImage(images[i],x,top,800,H)
        label(arms?(i?'B    Apoio ativo':'A    Referência #291'):gait||rise?(i?'B    Revisão':'A    Referência #287'):control?(i?'B    Consolidação':'A    Referência #284'):(i?'B    Controle por contato':'A    Piloto #275'),x+32,84,23,color,600)
        label(phases[row.phase]??'Em apoio',x+768,84,22,milk,500,'right')
        if(gait||rise){
          label(row.owner==='rapier'?'Rapier':'KCC',x+32,top+35,20,mint,600)
          if(slow){
            for(const [,a,b] of row.contacts)dot(x+800*a,top+H*b,4.3,mint)
            if(row.center){
              const [a,b]=row.center
              dot(x+800*a,top+H*b,8,gold)
              dot(x+800*a,top+H*b,2,ink)
            }
          }
          const touches=[...new Set(row.contacts.map(([id])=>names[id?.split('_')[0]]).filter(Boolean))]
          const foot=row.contacts.map(([id])=>id==='foot_l'?'E':id==='foot_r'?'D':null).filter(Boolean)
          const val=(n,d=0)=>n==null?'—':n.toFixed(d).replace('.',',')
          const metrics=rise?[
            ['Margem (mm)',val(row.margin!=null?row.margin*1000:null)],
            arms?['Carga nos braços (N)',val(row.armNs*60)]:['K joelho E (N·m/rad)',val(row.k[2]?.[0],1)],
            ['Assistência (N·m)',val(row.assist,1)]
          ]:[['Apoio',[...new Set(foot)].join(' + ')||'—'],['Margem (mm)',val(row.margin!=null?row.margin*1000:null)],['Invasão das pernas (mm)',val(row.legs*1000,2)]]
          for(const [j,[title,value]] of metrics.entries()){
            label(title,x+32+j*245,848,17,dim)
            label(value,x+32+j*245,879,26,milk,600)
          }
          if(rise)label(touches.length?touches.join(' · '):'Sem contato',x+768,top+35,19,mint,500,'right')
        }else if(slow){
          for(const [,a,b] of row.contacts)dot(x+800*a,top+H*b,4.3,mint)
          if(row.center){
            const [a,b]=row.center
            dot(x+800*a,top+H*b,8,gold)
            dot(x+800*a,top+H*b,2,ink)
          }
          const touches=[...new Set(row.contacts.map(([id])=>names[id?.split('_')[0]]).filter(Boolean))]
          label(touches.length?touches.join('   ·   '):'Sem contato',x+32,top+34,20,mint,500)
          for(const [j,name] of ['Ombro','Cotovelo','Joelho'].entries()){
            const a=x+32+j*252,k=row.k[j]?.[0]
            label(name+' E',a,848,21,dim)
            label(k==null?'—':k.toFixed(1).replace('.',','),a+216,849,25,milk,600,'right')
            box(a,865,216,5,'#324756')
            if(k>0)box(a,865,216*Math.log1p(k)/Math.log1p(2500),5,color)
          }
        }else{
          label(row.owner==='rapier'?'Corpo articulado':'Controle do personagem',x+32,854,24,dim)
          const n=new Set(row.contacts.map(c=>c[0])).size
          label(n+' '+(n===1?'segmento em contato':'segmentos em contato'),x+768,854,24,milk,500,'right')
        }
      }
      box(799,57,2,827,'#46535d')
      label('TRAVESSIA   /   CORPO INTEIRO',32,35,18,dim,600)
      label(chapter,800,36,24,milk,600,'center')
      label(subtitle+'    ·    '+(slow?'0,5×':'1×')+'    ·    '+((tick+1)/60).toFixed(2).replace('.',',')+' s',1568,35,20,dim,600,'right')
      box(32,53,1536,2,'#394a56')
      box(32,53,1536*(tick+1)/(last+1),2,mint)
      if(gait||rise){
        box(0,789,1600,34,'#1d2d38')
        if(slow){
          dot(42,805,6,gold);label('Centro de massa',60,812,18)
          dot(256,805,5,mint);label('Contato com o piso',273,812,18)
        }
        label('Passo '+tick,800,812,18,milk,600,'center')
        label(arms?'Carga vertical nas mãos e nos antebraços':rise?'Margem de captura no Rapier   ·   K é o ganho de flexão':'Apoio da sola   ·   E esquerda   /   D direita',1568,812,18,dim,500,'right')
      }else if(slow){
        box(0,789,1600,34,'#1d2d38')
        dot(42,805,6,gold);label('Centro de massa',60,812,18)
        dot(256,805,5,mint);label('Contato com o piso',273,812,18)
        label('Rigidez efetiva do motor   ·   eixo de flexão esquerdo   ·   N·m/rad   ·   escala logarítmica',1568,812,18,dim,500,'right')
      }
      return canvas.toDataURL('image/jpeg',.96).split(',')[1]
    }
  },{control,arms})
  async function film(name,speed,parts){
    const ff=spawn('ffmpeg',['-y','-v','error','-framerate','30','-f','image2pipe','-c:v','mjpeg','-i','pipe:0',
      '-an','-c:v','libx264','-threads','4','-preset','fast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',out+'/'+name+'.mp4'],
      {stdio:['pipe','inherit','inherit']})
    const closed=once(ff,'close')
    try{
      for(const [scene,last,chapter,subtitle,first=0,slow=speed] of parts){
        // Select the overlay per take even when rendering all films together.
        const walk=gait&&['flat-side','flat-front','flat-turn','steps-side'].includes(scene)
        const recovery=arms||rise&&['flat-sit','flat-heavy','flat-oblique'].includes(scene)
        const dirs=[left,right].map(base=>base+'/'+scene)
        const [a,b]=await Promise.all(dirs.map(d=>json(d+'/doc.json')))
        assert.deepEqual(a,b,'different authored actor or inputs')
        const frames=await Promise.all(dirs.map(d=>json(d+'/frames.json')))
        for(let tick=first;tick<=last;tick+=slow?1:2){
          const rows=frames.map(r=>r[tick])
          assert.deepEqual(rows[0].view,rows[1].view,'different camera at '+tick)
          const photos=await Promise.all(dirs.map(d=>readFile(d+'/'+tick+'.jpg','base64')))
          const data=await page.evaluate(args=>window.draw(args),{rows,photos,slow,tick,last,subtitle,chapter,gait:walk,rise:recovery})
          if(!ff.stdin.write(Buffer.from(data,'base64')))await once(ff.stdin,'drain')
        }
        console.log(name,scene,last)
      }
    }finally{ff.stdin.end()}
    assert.equal((await closed)[0],0)
  }
  if(arms){
    await film('Travessia-Apoios-AB',false,[
      ['flat-strike',680,'Impacto durante a passada','1,55 m/s    ·    110,56 N·s'],
      ['flat-press',570,'Queda oblíqua e apoio das mãos','Plano'],
      ['flat-press',399,'Da palma aos pés','Plano',210,true],
      ['steps-brace',464,'Queda de frente no degrau','100 N·s'],
      ['steps-brace',362,'Apoio em alturas diferentes','Degraus',170,true],
      ['steps-back',790,'De costas, com os pés acima da pelve','100 N·s',72]])
  }
  if(oblique){
    await film('Travessia-Obliqua-AB',false,[
      ['flat-oblique',590,'Dois impactos oblíquos','Plano'],
      ['flat-oblique',570,'Novo apoio   /   Vista lateral','Plano',273,true]])
  }
  if(process.argv.includes('--rise')){
    await film('Travessia-Retomada-AB',false,[
      ['flat-sit',550,'Queda de costas   /   Perfil','100 + 35 N·s'],
      ['flat-heavy',520,'Recuperação   /   Frente','172,75 + 107,97 N·s',150]])
    await film('Travessia-Retomada-Lenta',true,[
      ['flat-sit',545,'Transferência para os pés','100 + 35 N·s',234]])
  }
  if(gait){
    const walk=['flat-side',194,'Passada e parada   /   Perfil','Plano']
    const front=['flat-front',194,'Passada e parada   /   Frente','Plano']
    const turn=['flat-turn',238,'Mudança de apoio   /   Curva','Plano',68]
    await film('Travessia-Passada-AB',false,[walk,front,turn,['steps-side',376,'Subida e descida   /   Perfil','Degraus']])
    await film('Travessia-Passada-Lenta',true,[[...walk.slice(0,4),28],[...front.slice(0,4),28],turn])
  }
  if(control){
    await film('Travessia-Livre-AB',false,[
      ['flat-forward-100',406,'Proteção frontal','Plano    ·    100 N·s'],
      ['flat-left-100',460,'Apoio lateral da bota','Esquerda    ·    100 N·s'],
      ['slope',704,'Marcha, aceno e queda na rampa','Inclinação de 10°    ·    100 N·s'],
      ['flat-back-100',454,'Retomada de costas','Plano    ·    100 N·s']])
    await film('Travessia-Livre-Lenta',true,[
      ['flat-back-100',455,'Apoio e rotação de costas','Plano    ·    100 N·s']])
  }
  if(!control&&!gait&&!rise&&!process.argv.includes('--normal-only'))await film('Travessia-Queda-Contatos',true,[
    ['flat-forward-100',406,'Proteção frontal e retomada','Plano    ·    100 N·s']])
  if(!control&&!gait&&!rise&&!process.argv.includes('--slow-only'))await film('Travessia-Corpo-AB',false,[
    ['steps',778,'Degraus de 10 cm','Frente    ·    100 N·s'],
    ['slope',278,'Inclinação lateral de 10°','Marcha e aceno'],
    ['flat',278,'Plano','Marcha e aceno'],
    ['flat-right-6',120,'Reação lateral','Direita    ·    6 N·s'],
    ['flat-forward-100',406,'Proteção frontal e retomada','Plano    ·    100 N·s'],
    ['flat-back-100',462,'Queda para trás','Plano    ·    100 N·s']])
}finally{await browser.close()}
