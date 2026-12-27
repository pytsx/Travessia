// Saved intent is distinct from runtime hardware capability. Storage names,
// defaults, ranges and UI belong to each host; no game save schema here.
export function validatedPreferences(defaults,saved,ranges={}){
 const values={}
 for(const [key,fallback] of Object.entries(defaults)){
  const value=saved?.[key],range=ranges[key]
  const valid=typeof value===typeof fallback&&
   (typeof fallback!=='number'||(Number.isFinite(value)&&(!range||(value>=range.min&&value<=range.max&&(!range.integer||Number.isInteger(value))))))
  values[key]=valid?value:fallback
 }
 return values
}
export function booleanPreference(saved,key,fallback=false){return typeof saved?.[key]==='boolean'?saved[key]:fallback===true}
export function applyBooleanPreference(settings,key,enabled,apply){
 settings[key]=enabled===true
 return apply?.(settings[key])??null
}
export function storedPreferences(storage,key,defaults,ranges={}){
 try{return validatedPreferences(defaults,JSON.parse(storage?.getItem(key)),ranges)}catch{return validatedPreferences(defaults,null,ranges)}
}
