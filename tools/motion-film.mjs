// Encode only paired native WebGL frames. No temporal interpolation or retiming.
import {spawnSync} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync,statSync,copyFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir='dist/motion'
const ff=(...args)=>{
  const {status,error}=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y',...args],{stdio:'inherit'})
  if(error)throw error
  assert.equal(status,0)
}
mkdirSync(dir,{recursive:true})
copyFileSync(process.env.MOTION_FONT??'C:/Windows/Fonts/segoeuib.ttf',dir+'/type.ttf')
const title=(text,x,y,size,color,enabled='1')=>
  "drawtext=fontfile="+dir+"/type.ttf:text='"+text+"':x="+x+":y="+y+":fontsize="+size+":fontcolor="+color+":enable='"+enabled+"'"
const social=[[0,'Acenar · punho e antebraço'],[1.55,'Chamar · dedos em sequência'],[2.95,'Apontar · palma para baixo'],[4.25,'Cumprimentar · mão e reverência']]
const impact=[[0,'Impulso na pelve aos 0,60 s'],[.65,'Perda da base e reação dos braços'],[1.48,'Contato e dissipação']]
const sections={
  social:['Corpo inteiro',[[0,'Leitura sem legenda']]],close:['Ombro ao punho',social],
  left:['Mão esquerda · 70 por cento',social],first:['Primeira pessoa',social],
  recovery:['Queda e retomada',[...impact,[2.56,'Repouso e retorno ao controle']]],
  impulse:['Sem pedido de retomada',impact],
  load:['Transporte',[[0,'Sentar e levantar'],[2.2,'Alcançar e pegar'],[4,'Transportar e soltar'],[6.8,'Acenar em marcha']]],
  posture:['Posturas',[[0,'Repouso e agachamento'],[4.4,'Ajoelhar e levantar']]],
  force:['Apoio e força',[[0,'Apoiar a palma'],[1,'Empurrar'],[2.2,'Puxar']]],
  balance:['Equilíbrio',[[0,'Surpresa'],[1.34,'Desequilíbrio e tropeço'],[2.88,'Retomar a marcha']]],
  sport:['Exercício',[[0,'Agachamento parcial'],[3.05,'Agachamento completo']]],
}
function segment(key){
  const [header,labels]=sections[key],first=key==='first'
  const path=dir+'/'+(key==='left'?'woman':'man')+'/'+(first?'social':key)
  const input=[],parts=[],timing=[]
  for(const [i,variant] of ['a','b'].entries()){
    const source=path+'/'+variant
    const samples=JSON.parse(readFileSync(source+'/samples.json'))
    timing.push(samples.map(s=>s.time))
    input.push('-framerate','30','-threads','2','-i',source+'/%04d.jpg')
    parts.push('['+i+':v]crop=500:480:'+(first?0:500)+':0,setsar=1[v'+i+']')
  }
  assert.deepEqual(timing[0],timing[1])
  const overlay=[title('A    ORIGINAL',26,19,20,'0xf5f7fa'),title('B    ESTUDO',527,19,20,'0x8de4c9'),
    title(header,26,557,18,'0x9bb6ca'),
    ...labels.map(([at,text],i)=>title(text,'w-tw-26',557,18,'white',
      'gte(t,'+at+')*lt(t,'+(labels[i+1]?.[0]??20)+')'))]
  parts.push('[v0][v1]hstack,pad=1000:600:0:60:color=0x101b25,drawbox=x=499:y=60:w=2:h=480:color=0x101b25:t=fill,'+overlay.join(',')+'[out]')
  ff(...input,'-filter_complex',parts.join(';'),'-map','[out]','-frames:v',String(timing[0].length),
    '-vcodec','libx264','-pix_fmt','yuv420p','-threads','3','-crf','19','-preset','veryfast',dir+'/'+key+'.mp4')
}
const films={gestos:['social','close','left','first'],queda:['recovery','impulse'],catalogo:['posture','balance','sport','force','load']}
for(const key of Object.keys(sections))segment(key)
for(const [name,keys] of Object.entries({...films,'Travessia-Movimentos-AB':Object.values(films).flat()})){
  const list=dir+'/'+name+'.txt'
  writeFileSync(list,keys.map(k=>"file '"+k+".mp4'").join('\n'))
  const file=dir+'/'+name+'.mp4'
  ff('-f','concat','-safe','0','-i',list,'-c','copy','-movflags','+faststart',file)
  console.log(file,statSync(file).size)
}
