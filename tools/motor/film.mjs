// Encode the whole unedited screencast (wall clock) or both simultaneous
// campaign views (equal fixed-step timestamps). No interpolated poses.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
const [dir,dest]=process.argv.slice(2)
const run=(args,filter)=>execFileSync('ffmpeg',['-loglevel','error','-y',...args,'-filter_complex',filter,
  '-c:v','libx264','-threads','2','-preset','fast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart','-an',dest])
const caption=(txt,x=20,color='white')=>'drawtext=font=DejaVu\\ Sans:fontsize=18:x='+x+':y=h-29:fontcolor='+color+':text=\''+txt+'\''
if(process.argv.includes('--studio')){
  const frames=JSON.parse(readFileSync(dir+'/frames.json'))
  const list=frames.map(({f,t},i)=>'file '+f+'\nduration '+((frames[i+1]?.t??t+1)-t)).join('\n')
  const path=resolve(dir,'frames.ffconcat')
  writeFileSync(path,list+'\nfile '+frames.at(-1).f+'\n')
  run(['-f','concat','-safe','0','-i',path],'fps=15,pad=iw:ih+40:0:0:0x13171b,'+
    caption('TRAVESSIA   /   STUDIO',20,'0x70ded1')+','+caption('Teste automatizado em tempo real    •    Voto de teste isolado dos modelos de pesquisa',287))
}else{
  const {result}=JSON.parse(readFileSync(dir+'/game.json'))
  const names=readdirSync(dir).filter(n=>n.startsWith('normal-')&&n.endsWith('.jpg')).sort()
  const stride=result.rows.length/names.length
  const model=result.rows.find(r=>r.motor?.generation!=null)?.motor.generation
  if(!model||!names.every((n,i)=>Number(n.slice(7,-4))===i*stride))throw Error('Missing frame or policy')
  const input=name=>['-framerate',String(60/stride),'-pattern_type','glob','-i',dir+'/'+name+'-*.jpg']
  run([...input('normal'),...input('close')],'[0:v][1:v]hstack,pad=iw:ih+42:0:0:0x13171b,'+
    caption('AQUERONTE   /   Câmera do jogador',20,'0xffc079')+','+caption('Inspeção do mesmo passo   •   Neural v'+model+'   •   '+60/stride+' imagens/s   •   Física a 60 Hz',818))
}
