import {registerHooks} from 'node:module'
// Run only with the disposable TEST build. The normal app has no selector.
registerHooks({load(url,context,next){
  const result=next(url,context)
  if(!/\/tools\/build(-studio)?\.mjs$/.test(url))return result
  const source=Buffer.from(result.source).toString()
  if(!source.includes('plugins: ['))throw Error('Unknown build layout')
  return {...result,source:"import {experiment} from './actuation/browser-plugin.mjs'\n"+
    source.replace('plugins: [','plugins: [experiment,')}
}})
