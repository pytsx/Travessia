// Small source-filter voice for the offline game. Vowels and voiced
// consonants excite three resonators. Breath, fricatives, stops and timing
// come from the spelling of the requested line, never a recorded syllable.
const vowels={
  a:[780,1250,2550],e:[470,1920,2580],é:[610,1780,2460],i:[295,2220,2940],
  o:[480,880,2410],ó:[590,1000,2350],u:[315,760,2250],ã:[600,1310,2400],õ:[450,960,2250],
}
const consonants={
  m:[240,1170,2100],n:[280,1550,2400],l:[380,1300,2510],r:[430,1350,1780],
  v:[310,1030,2280],z:[290,1750,2500],j:[340,1550,2440],b:[300,990,2050],d:[300,1620,2550],g:[320,1380,2270],
}
export const voiceSampleRate=22050
function phones(text){
  const sounds=text.toLowerCase().replace(/[áàâ]/g,'a').replace(/ê/g,'e').replace(/í/g,'i')
    .replace(/ô/g,'o').replace(/ú/g,'u').replace(/ç/g,'s').replace(/ch/g,'x').replace(/lh/g,'li')
    .replace(/nh/g,'ni').replace(/qu(?=[ei])/g,'k').replace(/gu(?=[ei])/g,'g')
    .replace(/c(?=[eié])/g,'s').replace(/c/g,'k').replace(/g(?=[eié])/g,'j')
    .replace(/rr/g,'h').replace(/ss/g,'s').replace(/([aeiou])s(?=[aeiou])/g,'$1z')
    .replace(/ão/g,'ãu').replace(/o\b/g,'u').replace(/e\b/g,'i')
  return Array.from(sounds,(s,i)=>{
    const pause=/\s/.test(s),vowel=vowels[s],voice=vowel||consonants[s]
    const stop='ptkbdg'.includes(s),noise='fsxhzvj'.includes(s)||stop
    const time=vowel?.098:stop?.055:voice||noise?.068:pause?.048:.18
    const formants=voice||vowels[sounds[i+1]]||vowels.a
    return {s,time,formants,voice:vowel?1:voice?.48:0,breath:noise?'skxt'.includes(s)?.19:.105:0,stop}
  })
}
export function voiceMarkers(text,duration){
  const parts=phones(text), total=parts.reduce((sum,part)=>sum+part.time,0)
  const cues=[]
  let elapsed=0
  for(const {s,time} of parts){
    const shape='aã'.includes(s)?'AA':'eé'.includes(s)?'E':s==='i'?'I':
      'oóõ'.includes(s)?'O':s==='u'?'U':'mbp'.includes(s)?'MBP':'fv'.includes(s)?'FV':'rest'
    if(cues.at(-1)?.[1]!==shape)cues.push([elapsed*duration/total,shape])
    elapsed+=time
  }
  return cues
}
export function speak(text,speaker,duration){
  const parts=phones(text),seconds=parts.reduce((a,o)=>a+o.time,0)
  const rate=voiceSampleRate,count=Math.ceil(rate*(duration??seconds)),pcm=new Float32Array(count)
  const bright=speaker===1||speaker===3,f0=bright?183:speaker===4?98:121
  const last=[0,0,0],prev=[0,0,0],formants=[480,1250,2550]
  let start=0,phase=0,seed=381,noise=0,clock=0
  for(const p of parts){
    clock+=p.time
    const end=Math.round(clock*count/seconds)
    for(let i=start;i<end;i++){
      const t=i/rate,u=(i-start)/(end-start)
      phase+=f0*(1.03+.061*Math.sin(13*t)+.079*Math.sin(4*t)-.12*i/count)/rate
      phase-=Math.floor(phase)
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      const h=seed/2147483648-1,air=(h-noise)*p.breath
      noise=h
      const source=(Math.exp(-phase*20)-.05)*p.voice
      let value=air
      for(let j=0;j<3;j++){
        formants[j]+=(p.formants[j]*(bright?1.13:1)-formants[j])*.006
        const radius=.987-j*.009,a=2*Math.PI*formants[j]/rate
        const s=source+2*radius*Math.cos(a)*last[j]-radius*radius*prev[j]
        prev[j]=last[j];last[j]=s
        value+=s*(1-radius)*Math.sin(a)*(2.8-j*.62)
      }
      const env=Math.min(1,(1-u)*9,Math.max(0,(u-(p.stop?.52:0))*16))
      pcm[i]=env*Math.tanh(value*2.9)*.82
    }
    start=end
  }
  return pcm
}
