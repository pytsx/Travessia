// Real canvas captures only. Number the images densely for FFmpeg's image2
// demuxer. One image for each four successive fixed updates, no interpolation.
import {mkdirSync,readFileSync,writeFileSync,copyFileSync,mkdtempSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const authority=process.argv[2]==='authority'
const dir=authority?'docs/articulated/autoridade':'docs/articulated/apoio'
const get=p=>JSON.parse(readFileSync(p))
const num=i=>String(i).padStart(4,'0')
const fmt=n=>n.toFixed(1).replace('.',',')
function source(root,indices,prefix=''){
  const id=mkdtempSync('dist/frames-')
  indices.forEach((t,i)=>copyFileSync(root+'/'+prefix+num(t)+'.jpg',id+'/'+num(i)+'.jpg'))
  return ['-framerate','15','-i',id+'/%04d.jpg']
}
function captions(width,height){
  let text='[Script Info]\nScriptType: v4.00+\nPlayResX: '+width+'\nPlayResY: '+height+'\n'+
    '[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\n'+
    'Style: Default,Segoe UI,23,&H00FFFFFF,&H00FFFFFF,&H00130F0A,&H00130F0A,-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n'+
    '[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n'
  function time(i){
    const c=Math.floor(i*100/15)
    return '0:0'+Math.floor(c/6000)+':'+String(Math.floor(c/100)%60).padStart(2,'0')+'.'+String(c%100).padStart(2,'0')
  }
  return {put(i,x,y,str,sz=22,color='FCF7ED',align=7){
    text+='Dialogue: 0,'+time(i)+','+time(i+1)+',Default,,0,0,0,,{\\an'+align+'\\pos('+x+','+y+')\\fs'+sz+'\\1c&H'+color+'&}'+str+'\n'
  },save(name){writeFileSync('dist/'+name+'.ass',text);return 'ass=dist/'+name+'.ass'}}
}
const mint='C0F6A5',orange='80BEFF',red='90A1FF'
function encode(file,input,filter,n,rate){
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...input,'-filter_complex',filter+'[out]',
    '-map','[out]','-frames:v',String(n),'-an','-threads','3','-c:v','libx264','-preset','medium',
    '-b:v',rate+'k','-maxrate',2*rate+'k','-bufsize',4*rate+'k','-pix_fmt','yuv420p','-movflags','+faststart',dir+'/'+file+'.mp4'],{stdio:'inherit'})
  const frames=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',dir+'/'+file+'.mp4'])
  assert.equal(parseInt(frames.toString(),10),n)
}
const phases={press:'Impulso de subida',yield:'Amortecimento','settle-up':'Estabilização',protect:'Proteção',falling:'Queda',balancing:'Equilíbrio',resting:'Repouso',rest:'Repouso',
  rising:'Subida',transfer:'Transferência',extend:'Extensão',controlled:'Estável',settle:'Apoio',reach:'Alcance',
  gather:'Recolhimento',tuck:'Recolhimento',balance:'Equilíbrio',roll:'Rolamento',brace:'Proteção'}
function state(s,r){
  if(s.hp===0)return 'Morte'
  if(!r.joints)return s.patrol==='patrol'?'Patrulha':r.returns?'Retomada':'Alerta'
  const key=r.control?.stage??r.stage??r.phase
  return phases[key]??key
}
function route(){
  const root=authority?(process.env.VERIFY_ROOT??'dist/authority')+'/P-continuo':'dist/detalhe'
  const data=get(root+'/07-dizimo-body.json')
  const {film,samples}=data
  const c=captions(960,696),area={selva:'Selva',ponte:'Ponte',aqueronte:'Aqueronte',aproximacao:'Aqueronte',guarda:'Aqueronte'}
  const start=film.findIndex(f=>f.shot!=null)
  assert.ok(start>0)
  const input=[...source(root,film.map(f=>f.t)),...source(root,film.slice(start).map(f=>f.t),'close-')]
  for(const [i,f] of film.entries()){
    assert.equal(f.t,i*4)
    c.put(i,20,8,'DIVINA     /     '+area[f.section].toUpperCase(),23,mint)
    const label=authority?(f.shot==null?'':'t '+f.shot+'     /     ')+'Tick '+(f.t+1):'Passo '+f.t
    c.put(i,940,10,label+'     ·     '+fmt(f.gameTime)+' s',20,undefined,9)
    if(f.shot==null){
      const msg={selva:'Saída da Selva pelo checkpoint da campanha',ponte:'Travessia até Aqueronte',aqueronte:'Entrada em Aqueronte',aproximacao:'Aproximação do guarda'}[f.section]
      c.put(i,20,654,msg,23)
      c.put(i,940,655,'Simulação a 60 Hz     /     Captura a 15 Hz',19,orange,9)
    }else{
      const s=samples[f.shot],r=s.receipt
      c.put(i,20,653,'Dízimo 100     /     '+state(s,r)+'     /     '+s.hp+' PV',23)
      const peak=(1000*r.peakRecoveryPenetration).toFixed(authority?3:1).replace('.',',')
      c.put(i,940,654,r.owner.toUpperCase()+'     ·     '+r.joints+' juntas     ·     Pico na subida '+peak+' mm',20,r.peakRecoveryPenetration>.004?red:mint,9)
    }
  }
  encode('Selva-Aqueronte',input,'[0:v]scale=960:600,pad=960:696:0:42:color=0x0D1722[main];'+
    '[1:v]scale=432:270,eq=gamma=1.32,pad=436:274:2:2:color=0xE8E8DB,setpts=PTS+'+start+'[aux];'+
    '[main][aux]overlay=508:56:eof_action=pass:enable=gte(n\\,'+start+'),'+c.save('travessia'),film.length,authority?430:292)
}
const cases=[['frente','Frontal'],['lateral','Lateral'],['degrau','Degrau'],['segundo','Segundo impacto'],['duplo-lateral','Lateral repetido'],['borda','Próximo ao degrau']]
function encounters(){
  const c=captions(1152,904),n=255,input=[],chains=[]
  for(const [j,[name,title]] of cases.entries()){
    const root='dist/caso-'+name,g=get(root+'/game.json')
    input.push(...source(root,Array.from({length:n},(_,i)=>4*i)))
    chains.push('['+j+':v]scale=384:240,eq=gamma=1.32,pad=384:452:0:57:color=0x0D1722[c'+j+']')
    for(let i=0;i<n;i++){
      const r=g.result.rows.find(a=>a.j===4*i+3)
      assert.ok(r)
      const x=j%3*384+17,y=Math.floor(j/3)*452
      c.put(i,x,y+13,title,25,mint)
      c.put(i,x+348,y+17,'t '+r.j,19,undefined,9)
      c.put(i,x,y+309,state(r,r)+'    /    '+r.hp+' PV',23)
      c.put(i,x,y+341,r.owner.toUpperCase()+'    ·    '+r.joints+' juntas    ·    '+r.impacts+' impacto'+(r.impacts===1?'':'s'),19,orange)
      c.put(i,x,y+368,'Inclinação inicial de '+fmt(g.setup.slope)+'°',19)
      c.put(i,x,y+395,'Pico na subida de '+fmt((r.rise??0)*1000)+' mm',19,r.rise>.004?red:mint)
    }
  }
  encode('Impactos',input,chains.join(';')+';[c0][c1][c2][c3][c4][c5]xstack=inputs=6:layout=0_0|384_0|768_0|0_452|384_452|768_452,'+c.save('impactos'),n,840)
}
mkdirSync(dir,{recursive:true})
if(process.argv[2]!=='visits')route()
if(!authority&&process.argv[2]!=='route')encounters()
