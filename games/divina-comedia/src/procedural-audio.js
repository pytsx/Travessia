import {random} from '@travessia/engine'

// Inharmonic bells, bowed drones and pulses share an AudioContext clock.
// Every layer has its own slow modulation and crossfade gain. No media URLs.
export function soundscape(scene){
  let ctx,master,level=0,active=false
  const tones=[
    [[73.42,.08,.061],[110.2,.062,.097],[146.91,.037,.13],[220.1,.02,.073],[329.6,.013,.042]],
    [[55,.14,1.53],[82.54,.095,.765],[116.5,.041,3.06],[165.1,.04,1.53],[220.4,.024,2.295]],
    [[98,.066,.026],[146.83,.07,.034],[196.12,.037,.053],[246.94,.032,.087],[440,.02,.061],[590.3,.014,.037]],
  ][scene]
  function gain(){
    if(master)master.gain.setTargetAtTime(active?level:0,ctx.currentTime,.04)
  }
  return {
    get output(){return master},
    init(c){
      if(ctx||!c.createOscillator)return
      ctx=c;master=c.createGain();master.gain.value=0;master.connect(c.destination)
      for(const [pitch,power,speed] of tones){
        const wave=c.createOscillator(),amp=c.createGain(),lfo=c.createOscillator(),depth=c.createGain()
        wave.frequency.value=pitch
        wave.type=scene===1?'triangle':'sine'
        lfo.frequency.value=speed
        amp.gain.value=power*.5;depth.gain.value=power*.49
        lfo.connect(depth).connect(amp.gain);wave.connect(amp).connect(master)
        wave.start();lfo.start()
      }
    },
    set volume(v){level=v;gain()},
    play(){active=true;gain()},
    pause(){active=false;gain()},
  }
}

const profiles={
  slash:[380,120,.96,6],dash:[150,65,.96,4],hit:[121,36,.45,9],hurt:[172,84,.37,5],
  clash:[1220,882,.29,5],cast:[196,595,.41,3],ice:[1012,1860,.28,3],
  roar:[85,39,.45,3],gate:[55,138,.47,2],step:[113,49,.62,12],burst:[103,39,.74,3],bell:[752,752,.008,3],
}
export function effects(ctx,sounds){
  const rate=22050,end=Math.max(...Object.values(sounds).map(([at,length])=>at+length))
  const buffer=ctx.createBuffer(1,Math.ceil(end*rate),rate)
  const data=buffer.getChannelData(0),rng=random(701)
  for(const [id,[start,duration]] of Object.entries(sounds)){
    const [low,high,mix,decay]=profiles[id]
    const ring=['bell','ice','clash'].includes(id),soft=['gate','roar','cast','dash'].includes(id)
    let phase=0,last=0
    for(let k=0;k<duration*rate;k++){
      const t=k/rate,u=t/duration
      phase+=2*Math.PI*(low+(high-low)*u)/rate
      last+=(rng()*2-1-last)*(ring?.83:soft?.23:.45)
      const env=Math.min(1,t*(soft?12:340))*Math.exp(-u*decay)*Math.min(1,(1-u)*12)
      const tone=Math.sin(phase)+.38*Math.sin(phase*(ring?2.71:2.01))+.22*Math.sin(phase*(ring?4.08:3.02))
      data[Math.floor(start*rate)+k]+=.57*env*((1-mix)*tone+mix*last)
    }
  }
  return buffer
}
