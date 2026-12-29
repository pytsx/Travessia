import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'

const key=process.argv[2]
if(key)assert.ok(['front','flank','back'].includes(key))
const names={front:'Frente em marcha',flank:'Flanco',back:'Costas'}
const clips=['A','B'].map(code=>{
  const dir=key?'dist/c2/Film'+(code==='A'?'P':'B')+'/'+key:'dist/final-'+code
  const {setup,summary,result}=JSON.parse(readFileSync(dir+'/game.json'))
  const trace=JSON.parse(gunzipSync(readFileSync(dir+'/loads.json.gz'))).filter(r=>r.id===setup.id+1)
  let torque=0
  for(const f of trace){
    torque+=f.impulses.reduce((s,p)=>s+Math.hypot(...p.direct),0)
    f.total=torque
  }
  return {dir,setup,summary,rows:result.rows,trace}
})
const [a,b]=clips
assert.deepEqual(a.setup,b.setup)
assert.equal(a.summary.first,b.summary.first)
assert.deepEqual(a.rows.slice(0,a.summary.first+1).map(r=>r.position),b.rows.slice(0,b.summary.first+1).map(r=>r.position))
if(!key)assert.ok(!a.summary.active&&b.summary.active)
else{
  assert.ok(a.summary.active>0&&b.summary.walk<a.summary.walk)
  assert.equal(b.summary.active>0,key==='front')
}
const parts=[[0,139,1,'Velocidade real'],[4,36,3,'Impacto   /   0,33×'],[52,128,2,'Retomada   /   0,5×']]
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
    const crop=index===0?'crop=760:536:196:114':key&&key!=='front'?'crop=596:422:278:172,eq=gamma=1.35':'crop=382:270:390:249,eq=gamma=1.35'
    filter.push('[src'+i+index+']trim=start_frame='+frame+':end_frame='+(frame+end-start)+',setpts=(PTS-STARTPTS)*'+repeat+','+crop+',scale=756:534:flags=lanczos,setsar=1,fps=30[segment'+i+index+']')
    if(i===0){
      type(time,finish,32,14,36,'Aqueronte    /    '+(names[key]??'Guarda em recuo'),undefined,650)
      type(time,finish,765,23,22,'Brasa   •   110,56 N·s      /      semente 234891','&HCBC2B8')
      type(time,finish,1255,18,27,title,accent[1],600)
    }
    type(time,finish,x,68,29,key?(i?'B     Apoio reavaliado':'A     #396 original'):(i?'B     Alcance limitado pelo contato':'A     Controle da main'),accent[i],650)
    for(let j=start;j<end;j++){
      const at=time+(j-start)*repeat/15,until=time+(j+1-start)*repeat/15
      const tick=j*4+3,r=clip.rows.find(r=>r.j===tick),n=tick-clip.summary.first,f=clip.trace[n]
      const tone=f?.active?'  •  ombros ativos':''
      const label=f?'Rapier    /    '+(labels[f.stage]??f.stage)+tone:'KCC    /    '+(n<0?'Recuo':tick>=clip.summary.walk?'Marcha':'Retomada')
      type(at,until,x,660,29,label,f?.active?accent[1]:undefined,650)
      type(at,until,x+650,663,24,'t '+tick,'&HCBC2B8')
      // Aggregate four 60-Hz native impulses for the displayed frame.
      const recent=clip.trace.slice(Math.max(0,n-3),Math.max(0,n+1))
      const load=roles=>Math.round(recent.flatMap(f=>f.patches).reduce((s,p)=>s+(roles.includes(p.role)?p.ns*p.normal.y:0),0)*15)
      const aux=f?.total??(n<0?0:clip.trace.at(-1).total)
      type(at,until,x,714,27,f?'Mãos e antebraços    '+load(['palm','elbow'])+' N           Pés    '+load(['sole'])+' N':'Sem leitura dinâmica de carga',accent[i])
      type(at,until,x,759,25,'Assistência angular    '+Math.round(aux)+' N·m·s       '+(f?.margin==null?'':'Margem    '+Math.round(f.margin*1000)+' mm'))
    }
    if(!i)type(time,finish,32,847,22,'Componente vertical da reação normal média em 4 passos.    '+(index?'Ampliação com a mesma abertura de sombras nas duas imagens.':'Mesma câmera em primeira pessoa. Simulação a 60 Hz.'),'&HCBC2B8')
    time=finish
    frame+=end-start
  }
  filter.push(parts.map((_,j)=>'[segment'+i+j+']').join('')+'concat=n=3:v=1:a=0[side'+i+']')
}
writeFileSync('dist/labels.ass',subtitle.join('\n'))
filter.push('[side0]pad=780:534:0:0:color=0x101c25[left]','[left][side1]hstack,pad=1600:900:32:110:color=0x101c25,setsar=1,subtitles=dist/labels.ass[out]')
const result=spawnSync(ff,['-y','-loglevel','error','-filter_complex_threads','2',...inputs,'-filter_complex',filter.join(';'),'-map','[out]','-threads','3','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','16','-movflags','+faststart',key?'dist/c2/'+key+'.mp4':'dist/Aqueronte.mp4'],{stdio:'inherit'})
assert.equal(result.status,0)
