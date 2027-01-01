// Combine actual browser frames without interpolation. Burn the two
// corresponding game receipts into the margins outside the viewport.
import {gunzipSync} from 'node:zlib'
import {spawnSync} from 'node:child_process'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const root=process.env.OUT??'dist/physical/browser/drySeed'
const first=process.env.REFERENCE??root+'/A',second=root+'/B'
const [a,b]=[first,second].map(k=>JSON.parse(readFileSync(k+'/trace.json')))
const files=k=>readdirSync(k).filter(f=>f.endsWith('.jpg')).sort()
const frames=files(first)
assert.ok(frames.length>0&&frames.length*a.every<=Math.min(a.rows.length,b.rows.length))
assert.deepEqual(frames,files(second))
assert.deepEqual(a.shot,b.shot)
assert.equal(a.seed,b.seed)
assert.equal(a.every,b.every)
assert.equal(a.prep,b.prep)
// Reactions come from a second run with the same clock, hero and hit.
// Refuse to label a film whose physical path differs at any tick.
for(const [d,file] of [[a,process.env.LOG_A],[b,process.env.LOG_B]]){
  const {rows,summary}=JSON.parse(gunzipSync(readFileSync(file)))
  assert.equal(d.rows.length,rows.length)
  assert.equal(d.seed,summary.seed)
  for(const t of d.rows){
    const r=rows[t.tick]
    assert.deepEqual([t.tick,t.hp,t.phase,t.moves,t.peak,t.returns,t.joints],
      [r.j,r.hp,r.phase,r.kcc,r.penetration,r.returns,r.joints])
    assert.ok(Math.hypot(t.x-r.position[0],t.z-r.position[1])<1e-7)
    if(t.position&&r.center)assert.ok(Math.hypot(...t.position.map((v,i)=>v-r.center[i]))<1e-7)
    if(t.joints)assert.ok(Array.isArray(r.reactions))
    t.reactions=r.reactions
  }
}
const stages={brace:'Apoio dos braços',gather:'Recolhimento das pernas',kneel:'Rotação sobre as pernas',
  transfer:'Transferência para os pés',extend:'Elevação da pelve','settle-up':'Estabilização',blocked:'Apoio insuficiente'}
const loads=(row,pattern)=>Math.round(60*(row.reactions??[]).reduce((s,{id,ns})=>s+(pattern.test(id)?ns:0),0))
const hz=60/a.every
const stamp=n=>{
  const t=Math.round(n/hz*100)
  return '0:00:'+String(Math.floor(t/100)).padStart(2,'0')+'.'+String(t%100).padStart(2,'0')
}
const ass=['[Script Info]','ScriptType: v4.00+','PlayResX: 1280','PlayResY: 720','WrapStyle: 2','',
 '[V4+ Styles]','Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
 'Style: Font,Open Sans,25,&H00F5F5F5,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1','',
 '[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text']
function put(x,y,size,text,color='F5F5F5',bold=0,i=0,to=frames.length){
  const ink=color.match(/../g).reverse().join('')
  ass.push('Dialogue: 0,'+stamp(i)+','+stamp(to)+',Font,,0,0,0,,{\\pos('+x+','+y+')\\fs'+size+'\\c&H'+ink+'&\\b'+bold+'}'+text)
}
const phases={balancing:'Equilíbrio',stepping:'Passo corretivo',falling:'Queda',resting:'Repouso',rising:'Tentativa de levantar',
 controlled:'Estável',handoff:'Transferência ao KCC',supported:'Locomoção',unsupported:'Passada',unbalanced:'Transferência de peso'}
put(25,10,22,'TRAVESSIA    /    DIVINA COMÉDIA     •     Aqueronte     /     Guarda Dízimo    •    Brasa    •    Seed '+a.seed,'BBCBD1')
put(24,42,32,'A    Padrão com assistência','FFBF94',1)
put(664,42,32,'B    Sem assistência   ·   estudo','91E2CE',1)
for(let j=0;j<frames.length;j++){
  const tick=(j+1)*a.every-1
  put(1040,12,21,'Passo '+tick+'     '+((tick+1)/60).toFixed(2).replace('.',',')+' s','F9FAFC',1,j,j+1)
  for(const [k,d] of [a,b].entries()){
    const t=d.rows[tick],x=24+640*k
    const phase=t.returns?(t.moves&&t.moving>.1?'Marcha retomada':'Controle do KCC'):
      t.phase==='rising'&&stages[t.stage]||phases[t.phase]||'Locomoção'
    put(x,643,26,phase,'F5F5F5',1,j,j+1)
    const mm=t.joints?(t.peak*1000).toFixed(2).replace('.',',')+' mm':'—'
    const readout=t.joints?'Mãos '+loads(t,/^hand/)+' N   •   Pés '+loads(t,/^foot/)+' N   •   Penetração '+mm:
      'Vida '+t.hp+'   •   Velocidade '+(t.moving??0).toFixed(2).replace('.',',')+' m/s'
    put(x,679,21,readout,'B9CBD1',0,j,j+1)
    put(x+466,647,19,t.joints?'RAPIER':'KCC',k?'91E2CE':'FFBF94',1,j,j+1)
  }
}
writeFileSync(root+'/labels.ass',ass.join('\n'))
const res=spawnSync('ffmpeg',['-nostdin','-v','error','-y','-framerate',String(hz),'-i',first+'/%04d.jpg',
 '-framerate',String(hz),'-i',second+'/%04d.jpg','-filter_complex',
 'hstack=inputs=2,pad=1280:720:0:92:color=0x101b20,drawbox=639:40:2:680:color=0x34434b:t=fill,ass='+root+'/labels.ass',
 '-an','-c:v','libx264','-threads','3','-g','15','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',
 process.argv[2]??root+'/Travessia-Aqueronte-AB.mp4'],{stdio:'inherit'})
assert.equal(res.status,0)
