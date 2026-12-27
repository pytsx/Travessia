// A bounded presentation envelope driven by *external* normalized progress.
// It is not an impulse, action timer, aim change or damage source. Harmonics
// are deterministic and continuous; the blend decays on canceled progress.
export function createCameraTension({
  maxTranslation=.03,maxRoll=.012,minHz=4,maxHz=9,attackRate=20,recoveryRate=32,
  pattern='mixed',cycles=null,
}={}){
  if(!['mixed','lateral','vertical','depth'].includes(pattern)||
    (cycles!==null&&(!Number.isFinite(cycles)||cycles<1||cycles>16))||
    ![maxTranslation,maxRoll,minHz,maxHz,attackRate,recoveryRate].every(Number.isFinite)||
    maxTranslation<0||maxTranslation>.08||maxRoll<0||maxRoll>.04||
    minHz<1||maxHz<minHz||maxHz>12||attackRate<=0||attackRate>60||recoveryRate<=0||recoveryRate>80)
    throw new RangeError('camera tension profile')
  let phase=0,strength=0,frequency=minHz,previousProgress=0
  function reset(){phase=0;strength=0;frequency=minHz;previousProgress=0}
  function sample(){
    if(strength===0)return {x:0,y:0,z:0,roll:0,strength:0,maxTranslation}
    const a=phase,b=phase*1.61803398875
    const sx=pattern==='mixed'?.82:pattern==='lateral'?.97:.14
    const sy=pattern==='mixed'?.55:pattern==='vertical'?.97:.14
    const sz=pattern==='depth'?.97:0
    return {x:Math.sin(a)*strength*maxTranslation*sx,
      y:Math.sin((pattern==='vertical'?a:b)+.73)*strength*maxTranslation*sy,
      z:Math.sin((pattern==='depth'?a:b)+.27)*strength*maxTranslation*sz,
      roll:Math.sin(a+.95)*maxRoll*strength,strength,maxTranslation}
  }
  function update(dt,progress,{enabled=true,released=false}={}){
    if(!enabled||released){reset();return sample()}
    if(!Number.isFinite(dt)||dt<=0)return sample()
    const p=Number.isFinite(progress)?Math.max(0,Math.min(1,progress)):0
    const target=Math.pow(p,1.2),rate=target>strength?attackRate:recoveryRate
    const priorFrequency=frequency
    frequency=minHz+(maxHz-minHz)*p
    // Optional authored cycle count maps the actual normalized progress
    // onto a finite pattern. A fully held action and canceled tail may
    // continue at the declared temporal rhythm until release/recovery.
    if(cycles!==null&&p>previousProgress)phase+=2*Math.PI*cycles*(p-previousProgress)
    else if(cycles===null||p===0||p>=1||p<previousProgress)
      phase+=Math.PI*(priorFrequency+frequency)*Math.min(dt,.1)
    previousProgress=p
    strength=target+(strength-target)*Math.exp(-rate*dt)
    if(p===0&&strength<.001){reset()}
    return sample()
  }
  return {update,sample,reset}
}

// Generic action routing: the game owns IDs, whether charge is authorized,
// normalized progress, and the accepted release marker. Unknown/switching
// actions clear the previous state immediately instead of inheriting shake.
export function createCameraChargeTension(profiles){
  if(!profiles||typeof profiles!=='object'||Array.isArray(profiles)||Object.keys(profiles).length>64)
    throw new TypeError('camera charge profiles')
  const states=new Map(Object.entries(profiles).map(([id,profile])=>{
    if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id))throw new TypeError('camera charge action')
    return [id,createCameraTension(profile)]
  }))
  const idle=createCameraTension({maxTranslation:0,maxRoll:0})
  let active=null
  function reset(){active?.reset();active=null}
  function sample(){return active?.sample()??idle.sample()}
  function update(dt,{action,progress=0,enabled=true,released=false}={}){
    const next=enabled?states.get(action):null
    if(next!==active){reset();active=next??null}
    if(!active)return sample()
    return active.update(dt,progress,{enabled,released})
  }
  return {update,sample,reset}
}
