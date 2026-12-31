import {paintPacked} from './pbr-texture.js'
self.onmessage=event=>{
 const {version,id,recipe,n,packed}=event.data??{}
 if(version!==1||!Number.isSafeInteger(id)||!([128,256,512].includes(n)||n===1024&&recipe?.morphology?.version===2)||typeof packed!=='boolean')return
 try{
   const stamp=performance.now(),maps=paintPacked(recipe,n,packed),paintMs=performance.now()-stamp
   self.postMessage({version:1,id,maps,paintMs},maps.map(map=>map.buffer))
 }catch{self.postMessage({version:1,id,error:'paint-failed'})}
}
