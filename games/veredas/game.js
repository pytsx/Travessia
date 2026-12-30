import { defineGame } from '@travessia/engine'

export const gameSpec = defineGame({
  apiVersion: 1, id: 'veredas',
  world: {generator:'scene', size:[100000,100000], seed:4172, biome:'veredas',
    weather:'auto',hour:8,daySeconds:540},
  character: {rig:'humanoid',model:'woman',motion:'ground',outfit:'campo',
    radius:.27,height:1.66,maxStep:.32,acceleration:9.81,jumpSpeed:4.85},
  assets: {campo:{kind:'outfit'}}, actions:['walk','run','jump'],
  systems:['forage','cultivation','construction'],
  camera:{fov:39,distance:12,response:8},
  visuals:{quality:1,far:80,exposure:1},
  budgets:{voices:4,particles:600},
  rules:{walk:3.3,sprint:5.2,start:{x:3,z:3},reach:3.2,generator:1},
  quests:[]
})
