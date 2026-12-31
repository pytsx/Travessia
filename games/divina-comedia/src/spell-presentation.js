import { defineHandInteraction, mirrorHandInteraction, resolveRankInteraction,defineSphericalGrasp } from '@travessia/engine/spell-hands'

const pose=(at,l,r,ln=[-1,0,0],rn=[1,0,0],anchor)=>({
  at,anchor,hands:{l:{position:l,normal:ln},r:{position:r,normal:rn}},
})
const open=[.20,.02,.30],support=[-.20,.02,.30]
const both=(markers,phases,castFromPrepared=false,fingerWeights)=>defineHandInteraction({activeHands:['l','r'],markers,phases,castFromPrepared,fingerWeights})
// Game-owned choreography, not ability logic. Hand targets relative to the
// real shoulder line use the engine's existing authored pose + palm IK.
// Each spell has a different anticipation/release silhouette and focal point.
const leftAuthored=Object.freeze({
  // A warm mote is held between cupped palms, then the left hand throws
  // while the right hand remains underneath/behind as support.
  fire:both({prepared:.32,released:.40,recover:.73},[
    pose(0,open,support),
    pose(.17,[.17,.08,.37],[-.17,.035,.34]),
    pose(.32,[.095,.075,.39],[-.095,.045,.38]),
    pose(.40,[.13,.095,.53],[-.23,.045,.31],[0,0,1],[.8,.2,.1],{l:1}),
    pose(.58,[.16,.075,.50],[-.23,.045,.30],[0,0,1],[.8,.25,.1],{l:1}),
    pose(.78,[.19,.06,.35],[-.20,.015,.30],[0,0,1],[1,0,0],{l:1}),
    pose(1,open,support),
  ],true),
  // Prepare a wide, low pair of palms facing forward, then send both out
  // together. No central cup and no high elbow near the camera.
  ice:both({prepared:.22,released:.52,recover:.74},[
    pose(0,open,support,[0,0,1],[0,0,1]),
    pose(.22,[.235,.07,.30],[-.235,.07,.30],[.15,0,1],[-.15,0,1]),
    pose(.38,[.28,.075,.40],[-.28,.075,.40],[.30,0,1],[-.30,0,1]),
    pose(.52,[.32,.10,.47],[-.32,.10,.47],[.35,.02,1],[-.35,.02,1]),
    pose(.72,[.28,.05,.43],[-.28,.05,.43],[.35,0,1],[-.35,0,1]),
    pose(1,open,support),
  ]),
  // Aimed reach on the left, opposing hand catches and pulls toward the
  // chest. The right hand travels backward while the left stays on task.
  pull:both({prepared:.27,released:.43,recover:.82},[
    pose(0,open,support,[0,0,1],[1,0,0],{l:1}),
    pose(.27,[.19,.12,.44],[-.20,.08,.36],[0,0,1],[.7,.2,.3],{l:1}),
    pose(.43,[.23,.15,.48],[-.24,.12,.40],[0,.05,1],[.65,.1,.4],{l:1}),
    pose(.63,[.20,.12,.43],[-.19,.12,.22],[0,0,1],[.8,.4,.15],{l:1}),
    pose(.78,[.19,.10,.37],[-.17,.10,.22],[0,0,1],[.8,.4,.15],{l:1}),
    pose(1,open,support),
  ]),
})
// Higher ranks articulate a different spatial intention, not a longer damage
// clock. Authored left-dominant here and mirrored once like the approved rank I.
const rankAuthored=Object.freeze({
  fire:Object.freeze({
    // II: focus high and ahead of the dominant wrist; the support hand drops
    // below and opens away as the focused projection is released.
    2:both({prepared:.32,released:.40,recover:.73},[
      pose(0,open,support),
      pose(.17,[.22,.13,.35],[-.20,-.03,.30],[-.7,.2,.5],[.8,.5,.1]),
      pose(.32,[.18,.15,.41],[-.13,-.055,.37],[-.3,.35,.9],[.7,.65,.2],{l:1}),
      pose(.40,[.19,.16,.52],[-.27,-.055,.32],[0,0,1],[.7,.7,0],{l:1}),
      pose(.58,[.21,.12,.49],[-.26,-.045,.31],[0,0,1],[.75,.65,0],{l:1}),
      pose(.78,[.20,.065,.35],[-.20,.015,.30],[0,0,1],[1,0,0],{l:1}),
      pose(1,open,support),
    ],true,{l:{index:.08,middle:.16,ring:.90,pinky:.90,thumb:.60},r:{index:.30,middle:.30,ring:.35,pinky:.40,thumb:.45}}),
    // III: larger, low arc opens the circle, both hands gather upward,
    // then the dominant palm projects while the open support stays lateral.
    3:both({prepared:.32,released:.40,recover:.73},[
      pose(0,open,support),
      pose(.12,[.31,-.035,.30],[-.31,-.035,.30],[-.45,1,.15],[.45,1,.15]),
      pose(.24,[.29,.11,.36],[-.29,.11,.36],[-.8,.5,.15],[.8,.5,.15]),
      pose(.32,[.19,.16,.40],[-.23,.14,.38],[-.65,.6,.3],[.65,.6,.3]),
      pose(.40,[.22,.18,.50],[-.31,.13,.37],[0,.12,1],[.30,.75,.5],{l:1}),
      pose(.58,[.25,.13,.46],[-.30,.08,.35],[0,0,1],[.65,.55,.3],{l:1}),
      pose(.78,[.23,.05,.34],[-.23,.02,.30],[0,0,1],[1,0,0],{l:1}),
      pose(1,open,support),
    ],true,{l:{index:.24,middle:.22,ring:.32,pinky:.38,thumb:.78},r:{index:.24,middle:.22,ring:.32,pinky:.38,thumb:.78}}),
  }),
  ice:Object.freeze({
    // II: sculpt frost inward from a staggered pair and fan it out.
    2:both({prepared:.22,released:.52,recover:.74},[
      pose(0,open,support,[0,0,1],[0,0,1]),
      pose(.22,[.15,.14,.39],[-.17,-.035,.35],[-.7,.2,.6],[.6,.6,.2]),
      pose(.38,[.23,.15,.45],[-.23,.035,.40],[-.15,.1,1],[.15,.2,1]),
      pose(.52,[.31,.15,.46],[-.31,.03,.46],[.5,0,1],[-.5,.12,1]),
      pose(.72,[.28,.09,.40],[-.28,.04,.40],[.3,0,1],[-.3,0,1]),
      pose(1,open,support),
    ],false,{l:{index:.14,middle:.24,ring:.66,pinky:.82,thumb:.50},r:{index:.38,middle:.44,ring:.18,pinky:.25,thumb:.60}}),
  }),
})
const rankedPresentations=Object.freeze(Object.fromEntries(Object.entries(rankAuthored).map(([kind,ranks])=>[
  kind,Object.freeze(Object.fromEntries(Object.entries(ranks).map(([rank,profile])=>[rank,mirrorHandInteraction(profile)]))),
])))
// Official Divina presentation: one right-dominant action policy. The
// equipped sword remains in its existing right-hand grip; left-authored profiles are
// reflected by the generic engine contract, not by a second pose clock.
export const spellPresentations=Object.freeze(Object.fromEntries(Object.entries(leftAuthored).map(([kind,profile])=>[kind,mirrorHandInteraction(profile)])))
export const dominantSpellHands=Object.freeze({weapon:'r',magic:'r'})
// Spells without custom choreography use the shared generic action.
// This is not a selectable legacy mode; URLs do not affect hand policy.
const profileCatalog=Object.freeze(Object.fromEntries(Object.entries(spellPresentations).map(([kind,base])=>[
  kind,Object.freeze({1:base,...rankedPresentations[kind],...(kind==='ice'?{3:rankedPresentations.ice[2]}:{})}),
])))
export const spellPresentation = (kind,rank=1,variant='tap') =>
  Object.hasOwn(profileCatalog,kind)?resolveRankInteraction(profileCatalog[kind],rank,variant):undefined
// One generic authored single-slot interaction keeps the shared dominant
// arm in-frame for any remaining ability; only the three specialized dons
// own a custom effect renderer. Both use the same phase/IK/clips.
const genericInteraction=mirrorHandInteraction(defineHandInteraction({
  activeHands:['l'],markers:{prepared:.25,released:.45,recover:.76},
  phases:[
    {at:0,hands:{l:{position:[.21,.035,.31],normal:[-1,0,0]}}},
    {at:.25,hands:{l:{position:[.18,.075,.39],normal:[-.7,.25,.2]}}},
    {at:.45,hands:{l:{position:[.15,.10,.48],normal:[0,0,1]}}},
    {at:.65,hands:{l:{position:[.18,.07,.43],normal:[0,0,1]}}},
    {at:1,hands:{l:{position:[.21,.035,.31],normal:[-1,0,0]}}},
  ],
}))
export const spellInteraction=(kind,rank=1,variant='tap') => spellPresentation(kind,rank,variant) ??
  (typeof kind==='string'&&kind&&kind!=='sword'?genericInteraction:undefined)
export const spellActionHands = () => dominantSpellHands

// Unilateral conjuration and throw. Same native arm/contact and finger curves,
// right-hand target declared in shoulder coordinates; not a second animation clock.
const firePalmPosition=[-.13,.07,.43],firePalmNormal=[0,1,0]
export const brasaSphereGrasp=defineSphericalGrasp({center:[-.076,.099,.004],radius:.044,chargeCenter:[-.087,.099,.004],chargeRadius:.056})
const fireDigits={r:{index:.78,middle:.84,ring:.90,pinky:.91,thumb:.35}}
const firePose=(at,position=firePalmPosition,normal=firePalmNormal)=>({at,hands:{r:{position,normal}}})
export const brasaReadyInteraction=defineHandInteraction({activeHands:['r'],fingerWeights:fireDigits,prepareDigitPhase:.25,sphereGrasps:{r:brasaSphereGrasp},
  phases:[firePose(0),firePose(1)]})
const fireOneHand=defineHandInteraction({activeHands:['r'],fingerWeights:fireDigits,castFromPrepared:true,prepareDigitPhase:.25,sphereGrasps:{r:brasaSphereGrasp},
  markers:{prepared:.32,released:.40,recover:.73},phases:[
    firePose(0),firePose(.32),firePose(.40,[-.17,.05,.53],[0,0,1]),
    firePose(.58,[-.18,.03,.48],[0,0,1]),firePose(.78),firePose(1)
  ]})
const chargePose=(at,r,l,rn=firePalmNormal,ln=[-1,0,0],anchor={r:1})=>({at,anchor,hands:{r:{position:r,normal:rn},l:{position:l,normal:ln}}})
const fireCharge=defineHandInteraction({activeHands:['r','l'],prepareDigitPhase:.25,sphereGrasps:{r:brasaSphereGrasp},fingerWeights:{...fireDigits,l:{index:.45,middle:.50,ring:.55,pinky:.60,thumb:.45}},castFromPrepared:true,
 markers:{prepared:.32,released:.40,recover:.73},phases:[
  chargePose(0,firePalmPosition,[.24,-.08,.25]),
  chargePose(.17,[-.15,.09,.43],[.15,.055,.38],[.25,1,0],[-1,.35,0]),
  chargePose(.32,[-.13,.12,.43],[.10,.14,.43],[.45,1,0],[-1,.25,0]),
  chargePose(.40,[-.16,.07,.53],[.24,-.02,.30],[0,0,1],[-1,0,0]),
  chargePose(.58,[-.18,.03,.48],[.24,-.04,.28],[0,0,1]),
  chargePose(.78,firePalmPosition,[.24,-.08,.25]),chargePose(1,firePalmPosition,[.24,-.08,.25])
 ]})
export const brasaGameplayInteraction=(kind,rank,variant)=>kind==='fire'?(variant==='hold'?fireCharge:fireOneHand):spellInteraction(kind,rank,variant)
