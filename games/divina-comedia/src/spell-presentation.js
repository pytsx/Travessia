import { defineHandInteraction, mirrorHandInteraction } from '@travessia/engine/spell-hands'

const pose=(at,l,r,ln=[-1,0,0],rn=[1,0,0],anchor)=>({
  at,anchor,hands:{l:{position:l,normal:ln},r:{position:r,normal:rn}},
})
const open=[.20,.02,.30],support=[-.20,.02,.30]
const both=(markers,phases,castFromPrepared=false)=>defineHandInteraction({activeHands:['l','r'],markers,phases,castFromPrepared})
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
// Official Divina presentation: one right-dominant action policy. The
// equipped sword remains in its existing right-hand grip; left-authored profiles are
// reflected by the generic engine contract, not by a second pose clock.
export const spellPresentations=Object.freeze(Object.fromEntries(Object.entries(leftAuthored).map(([kind,profile])=>[kind,mirrorHandInteraction(profile)])))
export const dominantSpellHands=Object.freeze({weapon:'r',magic:'r'})
// Spells without custom choreography use the shared generic action.
// This is not a selectable legacy mode; URLs do not affect hand policy.
export const spellPresentation = kind => Object.hasOwn(spellPresentations,kind) ? spellPresentations[kind] : undefined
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
export const spellInteraction=kind => spellPresentation(kind) ??
  (typeof kind==='string'&&kind&&kind!=='sword'?genericInteraction:undefined)
export const spellActionHands = () => dominantSpellHands
