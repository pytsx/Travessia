import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
export function bindAdventure(source){
 const raw=readFileSync(source,'utf8')
 const production=JSON.parse(source.endsWith('.html')?raw.match(/id="adventure-data" type="application\/json">([^<]+)</)[1]:raw)
 assert.equal(production.type,'travessia.adventure')
 // Same data binding as the browser compiler. Use the actual export as input.
 registerHooks({load(url,context,next){
  const module=source=>({format:'module',shortCircuit:true,source})
  if(url.endsWith('/games/divina-comedia/src/adventure-content.js'))
   return module('export const production='+JSON.stringify(production)+';export const {names,regions,stars,acts,marks,chapterIds,connectionSpecs,guardians,profile,decisions,colors,recordings,starters,unlockChapters}=production')
  if(url.endsWith('/games/divina-comedia/game.js'))return module("import {defineGame} from '@travessia/engine';import {production} from './src/adventure-content.js';export const gameSpec=defineGame(production.spec)")
  return next(url,context)
 }})
 return production
}
