// Optional authored configuration only. No DOM, storage, game-specific
// powers, second camera solver or second physical controller in this module.
import {createControlSession} from '@travessia/engine'
import {followCamera,createCameraSlope,opticalProfile} from '@travessia/engine/graphics'

const record=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype
const exact=(value,keys)=>record(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))
const bounded=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max
const freeze=value=>Object.freeze(value)
const error=detail=>{throw new RangeError('Perfil de jogador inválido: '+detail)}
export const defaultPlayProfile=freeze({
  version:1,
  camera:freeze({distance:4.65,response:8,fov:60,shoulder:.64,startPOV:'first'}),
  feedback:freeze({motion:true,contact:true}),
  input:freeze({lookSensitivity:.0024,doubleTapMs:250}),
})
// This explicit editor schema is narrower than defineGame's general camera
// profile. Unknown fields and unsupported versions are never runtime intent.
// Legacy documents have no profile and retain the exact old defaults.
export function validatePlayProfile(value){
  if(value===undefined)return defaultPlayProfile
  if(!exact(value,['version','camera','feedback','input'])||value.version!==1)error('versão/campos')
  const {camera,feedback,input}=value
  if(!exact(camera,['distance','response','fov','shoulder','startPOV'])||
    !bounded(camera.distance,.6,12)||!bounded(camera.response,1,30)||!bounded(camera.fov,35,105)||
    !bounded(camera.shoulder,-1.2,1.2)||!['first','third'].includes(camera.startPOV))error('câmera')
  if(!record(feedback)||!exact(feedback,['motion','contact',...(Object.hasOwn(feedback,'focusDistance')?['focusDistance']:[])])||
    typeof feedback.motion!=='boolean'||typeof feedback.contact!=='boolean')error('feedback')
  if(Object.hasOwn(feedback,'focusDistance')&&feedback.focusDistance!==0){
    // The real engine's manual focus range is the authority.
    try{if(feedback.focusDistance==null)error('distância de foco');opticalProfile({focus:feedback.focusDistance})}catch{error('distância de foco')}
  }
  if(!exact(input,['lookSensitivity','doubleTapMs'])||!bounded(input.lookSensitivity,.0005,.01)||
    !Number.isInteger(input.doubleTapMs)||!bounded(input.doubleTapMs,120,500))error('entrada')
  return freeze({version:1,camera:freeze({...camera}),feedback:freeze({...feedback}),input:freeze({...input})})
}
// Device state (OS motion preference and existing diagnostic opt-out) is
// never serialized as a world choice. It can only reduce cosmetic feedback.
function feedbackFor(authored,hardware={}){
  const motion=authored.motion&&hardware.reducedMotion!==true
  return freeze({motion,contact:motion&&authored.contact&&hardware.contactCameraRequested!==false})
}
export function resolvePlayFeedback(profile,hardware){
  return feedbackFor(validatePlayProfile(profile).feedback,hardware)
}
// Optional manual DOF; old v1 records retain their original shape. Zero
// is the neutral editor control value, not an optical focus distance.
export function resolvePlayOptics(profile,hardware={}){
  const definition=validatePlayProfile(profile),focus=definition.feedback.focusDistance??0
  const reason=!focus?'off':hardware.hdrActive!==true?'hdr':!feedbackFor(definition.feedback,hardware).motion?'motion':'active'
  return freeze({focus,enabled:reason==='active',reason})
}
// The existing Display owns the one real HDR optical compositor. No effect
// in edit mode or on unsupported/non-HDR views, no enabling HDR here.
export function createStudioOpticsProfile(display,definition){
  const profile=validatePlayProfile(definition),focus=profile.feedback.focusDistance??0
  if(!focus||!display.postprocessing)return null
  let previous=null,disposed=false
  function deactivate(){
    if(previous===null)return
    display.optics.setProfile({enabled:false,blend:0})
    display.setOpticalPreferences(previous)
    display.post?.reset()
    previous=null
  }
  return {
    update(hardware){
      if(disposed)return
      const enabled=resolvePlayOptics(profile,{...hardware,hdrActive:display.postprocessing}).enabled
      if(!enabled){deactivate();return}
      if(previous!==null)return
      previous={...display.opticalPrefs} // Studio's neutral baseline.
      display.optics.setProfile(opticalProfile({enabled:true,focus,aperture:.7,maxBlur:4,shutter:0,blend:0}))
      display.setOpticalPreferences({depthOfField:true,motionBlur:false,reducedMotion:false})
      display.post?.reset()
    },
    dispose(){if(disposed)return;disposed=true;deactivate()}
  }
}
export const studioCameraElevation=-.32
// The host supplies actual body/eye/support/terrain and its current POV.
// Exactly one existing followCamera solver owns boom and collision sweep.
export function createStudioCameraProfile(camera,definition,{walkSpeed=4.75}={}){
  const profile=validatePlayProfile(definition)
  const follow=followCamera(camera,profile.camera),terrainTilt=createCameraSlope({walkSpeed})
  let slope={pitch:0,roll:0}
  return {
    get initialThird(){return profile.camera.startPOV==='third'},
    reset(){follow.reset();terrainTilt.reset();slope={pitch:0,roll:0}},
    get slope(){return slope},
    get aimDirection(){return follow.presentationDirection},
    get presentationAim(){return follow.presentationAim},
    update(dt,{body,eye,third=profile.camera.startPOV==='third',obstacles,height,impact,support},hardware){
      const feedback=feedbackFor(profile.feedback,hardware)
      slope=terrainTilt.update(dt,body,{support,enabled:feedback.motion&&!third})
      const tilted=feedback.motion&&!third&&(slope.pitch!==0||slope.roll!==0)
      // The existing generic camera exposes its pre-tilt ray and projects
      // the real aiming point. No duplicated rotation math in Studio.
      return follow.update(dt,{body,eye,third,elevation:studioCameraElevation,
        impact:feedback.contact?impact:undefined,obstacles,height,motion:feedback.motion,
        slope,...(tilted?{aimDistance:10}:{})})
    }
  }
}
export const studioControlBindings=freeze({
  KeyW:'forward',KeyS:'back',KeyA:'left',KeyD:'right',
  ShiftLeft:'run',ShiftRight:'run',Space:'jump',KeyE:'use',KeyV:'camera',
})
const dashBindings=freeze({
  KeyW:freeze({action:'dash',direction:freeze([0,1])}),
  KeyA:freeze({action:'dash',direction:freeze([-1,0])}),
  KeyS:freeze({action:'dash',direction:freeze([0,-1])}),
  KeyD:freeze({action:'dash',direction:freeze([1,0])}),
})
const neutral=()=>({x:0,z:0,fast:false,jump:false,use:false,dash:null})
// Host adapter only: engine owns key states, release latches, gesture clock,
// browser shortcuts and pointer capture observation. Adapter packages the
// existing Studio fixed-tick inputs and one-shot edges. The host still owns
// physics, interaction, leave/play/editor, real pointer lock, and clear().
export function createStudioControlProfile(definition,{dashEnabled=true,ecologyEnabled=false}={}){
  const profile=validatePlayProfile(definition)
  if(typeof dashEnabled!=='boolean'||typeof ecologyEnabled!=='boolean')error('gesto de locomoção')
  const session=createControlSession({bindings:ecologyEnabled?{...studioControlBindings,KeyH:'ecology-take',KeyJ:'ecology-place'}:studioControlBindings,
    doubleTap:{windowMs:profile.input.doubleTapMs,bindings:dashBindings}})
  let pendingJump=false,pendingUse=false,pendingDash=null,pendingEcology=null
  const clearEdges=()=>{pendingJump=pendingUse=false;pendingDash=pendingEcology=null}
  function suspend({focusLost=false}={}){
    if(focusLost)session.focusLost();else session.suspend()
    clearEdges()
    return {neutralize:true}
  }
  function context({playing,running,focused,visible}){
    const active=playing===true&&running===true&&focused===true&&visible===true
    const was=session.active
    if(active){session.setActive(true);return {active:true,neutralize:false}}
    if(focused!==true||visible!==true){suspend({focusLost:true});return {active:false,neutralize:was}}
    if(was){suspend();return {active:false,neutralize:true}}
    clearEdges()
    return {active:false,neutralize:false}
  }
  function keyDown(event){
    const result=session.keyDown(event,{gestures:dashEnabled})
    if(result.reserved){suspend();return {...result,neutralize:true,camera:false}}
    if(result.first){
      if(result.action==='jump')pendingJump=true
      if(result.action==='use')pendingUse=true
      if(!pendingEcology&&result.action==='ecology-take')pendingEcology='take'
      if(!pendingEcology&&result.action==='ecology-place')pendingEcology='place'
    }
    if(result.gesture?.action==='dash')pendingDash=[...result.gesture.direction]
    return {...result,neutralize:false,camera:result.first===true&&result.action==='camera'}
  }
  function consumeTick(){
    if(!session.active){clearEdges();return ecologyEnabled?{...neutral(),ecology:null}:neutral()}
    const input={x:Number(session.down('right'))-Number(session.down('left')),
      z:Number(session.down('forward'))-Number(session.down('back')),
      fast:session.down('run'),jump:pendingJump,use:pendingUse,dash:pendingDash,
      ...(ecologyEnabled?{ecology:pendingUse?null:pendingEcology}:{})}
    clearEdges()
    return input
  }
  function pointerLock(locked){
    const result=session.pointerLock(locked,session.active)
    if(result==='lost')return {...suspend(),result}
    return {result,neutralize:false}
  }
  function pointerDown(button,{locked=false}={}){
    if(button!==0)return {capture:false,fire:false}
    if(!session.active){session.blockPointer(button);return {capture:false,fire:false}}
    if(!session.pointerDown(button))return {capture:false,fire:false}
    return {capture:!locked,fire:locked===true}
  }
  function lookDelta(dx,dy,{dragging=false,locked=false}={}){
    if(!session.active||!(dragging||locked)||![dx,dy].every(Number.isFinite))return null
    return {yaw:dx*profile.input.lookSensitivity,pitch:-dy*profile.input.lookSensitivity}
  }
  return {context,suspend,keyDown,keyUp:session.keyUp,consumeTick,pointerLock,pointerDown,
    pointerUp:session.pointerUp,lookDelta,get active(){return session.active}}
}
