// Optional presentation only: no fuel consumption, heat, damage or new
// clock. Protected and absent exposure retain the exact existing gain.
export function ambientFlameWeatherProfile(value){
 if(value===undefined)return undefined
 const keys=['version','exposed','minGain']
 if(!value||Object.getPrototypeOf(value)!==Object.prototype||
    Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k))||
    value.version!==1||typeof value.exposed!=='boolean'||
    !Number.isFinite(value.minGain)||value.minGain<.8||value.minGain>1)throw RangeError('Invalid ambient flame weather profile')
 return Object.freeze({...value})
}
const clamp=x=>Math.max(0,Math.min(1,x))
// One bounded gain shared by existing emitted light, flame alpha and smoke
// births. Source-local rain is authoritative; wind only modulates wet
// exposure, so the previously approved dry flame stays exactly unchanged.
export function resolveAmbientFlameWeather(profile,local,flicker){
 if(!profile?.exposed||!local||!Number.isFinite(local.rain)||local.rain<=0||
    !Number.isFinite(local.windX)||!Number.isFinite(local.windZ)||!Number.isFinite(flicker))return 1
 if(!Number.isFinite(profile.minGain)||profile.minGain<.8||profile.minGain>1)return 1
 const exposure=clamp(local.rain)*(.75+.20*clamp(Math.hypot(local.windX,local.windZ)/2.54)+.05*(1-clamp(flicker)))
 return Math.max(profile.minGain,1-(1-profile.minGain)*exposure)
}
