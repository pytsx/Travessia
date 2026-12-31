// Content defaults for the original game and projects authored before
// landmark requirements could be edited individually.
const trigger=(kind,extra={})=>({kind,gift:'',cost:0,seconds:2,radius:3,escort:false,...extra})
const gift=(gift,extra)=>trigger('gift',{gift,...extra})
const repeat=(n,rule)=>Array.from({length:n},()=>({...rule}))
export const landmarkProfile=[
 [trigger('use',{gift:'origin'}),gift('origin'),gift('origin')],
 repeat(3,trigger('ride',{radius:2.3})),
 repeat(3,trigger('freeze-use',{seconds:6,gift:'pull'})),
 repeat(3,trigger('freeze-strike',{seconds:6})),
 [trigger('defend'),trigger('mana',{cost:25}),trigger('aim'),trigger('dash',{radius:2.8}),
   trigger('energy',{cost:40}),trigger('jump',{radius:2.8}),trigger('ward')],
 [trigger('use'),gift('heal',{radius:5,escort:true})],
 ['fire','ice','pull','ward'].map(k=>gift(k)),
 repeat(3,trigger('focus',{radius:14,seconds:1.65}))
]
