import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'

// Both sides come from the continuous Selva crossing. Show every 4th
// physical tick. The second pass magnifies exactly the same source frames.
const clips=['A','F'].map(code=>{
  const dir=process.argv[code==='A'?2:3]??'dist/Film'+code
  const {samples,paid,cameras,withdraw,selected}=JSON.parse(readFileSync(dir+'/07-dizimo-body.json'))
  const trace=JSON.parse(gunzipSync(readFileSync(dir+'/loads.json.gz'))).filter(r=>r.id===selected+1)
  assert.equal(trace.length,samples.filter(r=>r.receipt?.joints).length)
  let torque=0
  for(const f of trace){
    torque+=f.impulses.reduce((s,p)=>s+Math.hypot(...p.direct),0)
    f.total=torque
  }
  const first=samples.find(r=>r.receipt?.joints)?.tick
  const walk=samples.find(r=>r.receipt?.returns&&r.kcc===1&&r.moving>.1)?.tick
  return {dir,paid,withdraw,cameras,first,walk,samples,trace}
})
const [a,b]=clips
assert.deepEqual(a.paid,b.paid)
assert.equal(a.first,b.first)
assert.ok(b.walk>0&&!a.walk)
assert.deepEqual(a.cameras.slice(0,192),b.cameras.slice(0,192))
assert.equal(b.cameras.length,213)
assert.equal(a.withdraw,b.withdraw)
const wide=!!b.withdraw
if(wide)assert.deepEqual(a.cameras,b.cameras)
const parts=wide?[[0,54,1,'Recuo  /  1×'],[54,213,1,'Tempo real'],[137,213,2,'Patrulha  /  0,5×']]:[[0,192,1,'Tempo real'],[192,213,1,'Após a reação'],[90,174,2,'Apoio  /  0,5×']]
const clock=t=>{
  const cs=Math.round(t*100)
  return '0:00:'+String(Math.floor(cs/100)).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')
}
const accent=['&H7AC9F6','&HBCD977']
const subtitle=['[Script Info]','ScriptType: v4.00+','PlayResX: 1600','PlayResY: 900','[V4+ Styles]',
 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
 'Style: Default,Segoe UI,30,&H00FBFBF9,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1',
 '[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text']
function type(start,end,x,y,size,msg,color='&HF5F4EF',weight=500){
  subtitle.push('Dialogue: 0,'+clock(start)+','+clock(end)+',Default,,0,0,0,,{\\pos('+x+','+y+')\\c'+color+'&\\fs'+size+'\\b'+weight+'}'+msg)
}
const labels={protect:'Proteção',yield:'Absorção',balance:'Equilíbrio',rest:'Repouso',settle:'Acomodação',brace:'Preparação',press:'Pressão',gather:'Recolhimento',transfer:'Transferência',extend:'Extensão','settle-up':'Estabilização'}
const ff=process.env.FFMPEG??'ffmpeg'
const filter=[],inputs=[]
for(let i=0;i<2;i++){
  const clip=clips[i],folder=clip.dir+'/input'
  mkdirSync(folder,{recursive:true})
  let k=0
  for(const [start,end,repeat] of parts)for(let j=start;j<end;j++){
    const jpg=readFileSync(clip.dir+'/'+String(j*4).padStart(4,'0')+'.jpg')
    // One link in the source sequence per sampled game frame.
    writeFileSync(folder+'/'+(k++)+'.jpg',jpg)
  }
  inputs.push('-framerate','15','-i',folder+'/%d.jpg')
  filter.push('['+i+':v]split=3'+parts.map((_,j)=>'[src'+i+j+']').join(''))
  let frame=0,time=0
  for(const [index,[start,end,repeat,title]] of parts.entries()){
    const finish=time+(end-start)*repeat/15,x=32+i*780
    const crop=wide?['crop=898:634:60:2','crop=200:142:412:202','crop=132:94:448:224'][index]:index!==2?'crop=460:324:290:150,eq=gamma=1.30':'crop=254:180:392:228,eq=gamma=1.55'
    filter.push('[src'+i+index+']trim=start_frame='+frame+':end_frame='+(frame+end-start)+',setpts=(PTS-STARTPTS)*'+repeat+','+crop+',scale=756:534:flags=lanczos,setsar=1,fps=30[segment'+i+index+']')
    if(i===0){
      type(time,finish,32,14,36,wide?'Aqueronte    /    Com os aliados':'Aqueronte    /    Duelo isolado',undefined,650)
      type(time,finish,765,23,22,'Brasa   •   110,56 N·s      /      semente 234891','&HCBC2B8')
      type(time,finish,1255,18,27,title,accent[1],600)
    }
    type(time,finish,x,68,29,i?'F     Escolha dinâmica do apoio':'A     Controle da #396',accent[i],650)
    for(let j=start;j<end;j++){
      const at=time+(j-start)*repeat/15,until=time+(j+1-start)*repeat/15
      const tick=j*4,r=clip.samples[tick],n=tick-clip.first,f=clip.trace[n]
      const label=r.receipt?.joints?'Rapier    /    '+(labels[f?.stage]??r.receipt.phase):(r.kcc||r.adoption.accepted?'KCC':'Jogo')+'    /    '+(n<0?'Aproximação':tick>=clip.walk?(r.patrol==='patrol'?'Patrulha':'Marcha'):'Retomada')
      type(at,until,x,660,29,label,undefined,650)
      type(at,until,x+650,663,24,'t '+tick,'&HCBC2B8')
      // Aggregate four 60-Hz native impulses for the displayed frame.
      const recent=clip.trace.slice(Math.max(0,n-3),Math.max(0,n+1))
      const load=roles=>Math.round(recent.flatMap(f=>f.patches).reduce((s,p)=>s+((roles===p.id||roles.includes(p.role))?p.ns*p.normal.y:0),0)*15)
      const aux=f?.total??(n<0?0:clip.trace.at(-1).total)
      type(at,until,x,714,26,f?'Braços    '+load(['palm','elbow'])+' N      Pé E    '+load('foot_l')+' N      Pé D    '+load('foot_r')+' N':tick>=clip.walk?'Marcha sob controle do jogo':'Sem leitura dinâmica de carga',accent[i])
      type(at,until,x,759,25,'Assistência angular    '+Math.round(aux)+' N·m·s       '+(f?.margin==null?'':'Margem    '+Math.round(f.margin*1000)+' mm'))
    }
    if(!i)type(time,finish,32,847,22,wide?(index===0?'Elenco intacto   •   O jogador recua depois do disparo. O guia também atinge o guarda.':'Câmera 1P   •   Recorte ampliado nos dois lados   •   Guarda à esquerda da tocha central   •   60 Hz, amostragem a 15 Hz'):index===1?'O guarda voltou ao combate. A câmera do jogador em F reage ao ataque a partir do passo 768.':'Câmera 1P   •   mesmo recorte e exposição em A e B   •   reação normal vertical média em quatro passos   •   60 Hz, amostragem a 15 Hz','&HCBC2B8')
    time=finish
    frame+=end-start
  }
  filter.push(parts.map((_,j)=>'[segment'+i+j+']').join('')+'concat=n=3:v=1:a=0[side'+i+']')
}
writeFileSync('dist/labels.ass',subtitle.join('\n'))
filter.push('[side0]pad=780:534:0:0:color=0x101c25[left]','[left][side1]hstack,pad=1600:900:32:110:color=0x101c25,setsar=1,subtitles=dist/labels.ass[out]')
const result=spawnSync(ff,['-y','-loglevel','error','-filter_complex_threads','2',...inputs,'-filter_complex',filter.join(';'),'-map','[out]','-threads','3','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','23','-movflags','+faststart',wide?'dist/Travessia-Patrulha.mp4':'dist/Travessia-Retomada.mp4'],{stdio:'inherit'})
assert.equal(result.status,0)
