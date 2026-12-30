// Evidence only. Assemble compositor frames and the matching input log.
// The playback clock deliberately compresses waits. Never use it to report FPS.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'

const [out,...sources]=process.argv.slice(2)
assert.ok(out&&sources.length,'node studio/workspace/campaign-video.mjs out.mp4 dist/campaign-proof')
const folder=mkdtempSync(join(tmpdir(),'travessia-video-'))
const read=path=>JSON.parse(readFileSync(join(path,'events.json'),'utf8'))
const entries=[],actions=[]
for(const [i,src] of sources.entries()){
  const data=read(src)
  const following=i<sources.length-1?read(sources[i+1]).stages:undefined
  const cut=following?.some(s=>s.stage==='Guia da margem de chegada')?'Exportar HTML':following?.some(s=>s.stage==='Projeto reaberto')?'Jogar sem rede':following?.some(s=>s.stage==='Materiais e luz das saídas')?'Menu, HUD e verificação':'Jogo publicado'
  const limit=following?data.stages.find(s=>s.stage.startsWith(cut))?.at:undefined
  for(const f of data.frames)if(!limit||f.at<limit)entries.push({...f,file:resolve(src,f.file),src})
  for(const e of data.events)if(!limit||e.at<limit)actions.push({...e,src})
}
assert.ok(entries.length)
let ass=`[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 772
ScaledBorderAndShadow: yes
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Header,Inter,22,&H00F4F5FA,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,4,0,0,0,1
Style: Label,Inter,17,&H0084C4FF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,1,0,1,0,0,4,0,0,0,1
Style: Note,Inter,15,&H00BBBCB9,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,6,0,0,0,1
Style: Click,DejaVu Sans,38,&H0090D2FF,&H00FFFFFF,&H00121010,&H00000000,-1,0,0,0,100,100,0,0,1,1.25,0,5,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`
const stamp=t=>{
  const cs=Math.round(t*100)
  const pad=x=>String(x).padStart(2,'0')
  return '0:'+pad(Math.floor(cs/6000))+':'+pad(Math.floor(cs/100)%60)+'.'+pad(cs%100)
}
function label(start,end,style,x,y,s){
  ass+='Dialogue: 1,'+stamp(start)+','+stamp(end)+','+style+',,0,0,0,,{\\pos('+Math.round(x)+','+Math.round(y)+')}'+s+'\n'
}
let list='ffconcat version 1.0\n',time=0,group=0,index=1
const marks=[]
for(const [i,f] of entries.entries()){
  const next=entries[i+1]
  const boundary=!next||next.stage!==f.stage
  const gameplay=f.stage.startsWith('Jogar ·')
  const brief=f.stage.startsWith('Capítulo ')&&!/[12] ·/.test(f.stage)
  const interval=!next?0:(next.at-f.at)/1000
  const dur=!next?2.8:boundary?(brief?.52:gameplay?.42:1.12):gameplay?Math.min(.122,Math.max(.052,interval*.58)):Math.min(brief?.115:.225,Math.max(.05,interval*.47))
  const seconds=Math.round(dur*25)/25
  f.start=time;time+=seconds
  assert.ok(!f.file.includes("'"))
  list+="file '"+f.file+"'\nduration "+seconds+'\n'
  if(boundary){
    const stage=f.stage
    label(group,time,'Label',20,746,'TRAVESSIA    /    '+String(index++).padStart(2,'0'))
    label(group,time,'Header',213,746,stage)
    marks.push({stage,start:group.toFixed(2),end:time.toFixed(2)})
    group=time
  }
}
list+="file '"+entries.at(-1).file+"'\n"
label(0,time,'Note',1256,746,'Captura acelerada   •   Chromium offline')
for(const action of actions){
  const frame=entries.find(f=>f.src===action.src&&f.at>=action.at)
  if(!frame)continue
  const t=frame.start
  if(action.type==='click'&&action.cursor)label(Math.max(t-.11,0),t+.32,'Click',action.cursor.x,action.cursor.y,'{\\fad(20,125)}○')
  if(action.type==='key')label(t,t+(action.target==='Shift + W'?.86:.42),'Label',794,746,action.target)
}
writeFileSync(join(folder,'list.txt'),list)
writeFileSync(join(folder,'log.ass'),ass)
writeFileSync(out+'.json',JSON.stringify({frames:entries.length,seconds:time,marks},null,2))
try{
  execFileSync('ffmpeg',['-loglevel','error','-y','-f','concat','-safe','0','-i',join(folder,'list.txt'),
    '-vf','fps=25,pad=1280:772:0:0:color=0x14191e,ass='+join(folder,'log.ass')+',format=yuv420p',
    '-c:v','libx264','-threads','4','-preset','veryfast','-crf','17','-movflags','+faststart',out],{stdio:'inherit'})
}finally{rmSync(folder,{recursive:true,force:true})}
