// Game-owned presentation parameters only. All eight gifts have a real
// accepted 0..1 hold action; the sword's secondary action is guard, not charge.
// Cycles are normalized-progress oscillations. min/maxHz allow sustained full
// charge/cancel tails; no independent action clock or gameplay authority.
const profile=(pattern,cycles,maxTranslation,maxRoll,minHz,maxHz)=>Object.freeze({
  pattern,cycles,maxTranslation,maxRoll,minHz,maxHz,attackRate:22,recoveryRate:36,
})
export const chargeCameraProfiles=Object.freeze({
  fire:profile('mixed',5,.037,.013,4.5,8.5),   // heat/pressure
  ice:profile('vertical',4,.032,.010,3.5,7), // gathering cold
  pull:profile('lateral',5,.029,.011,4,8),    // tension before drawing in
  heal:profile('mixed',3,.016,.006,3,5),      // calmer life energy
  ward:profile('vertical',4,.024,.008,3.5,7),// protective compression
  bolt:profile('mixed',6,.033,.012,5,10),     // faster electrical rhythm
  gust:profile('lateral',5,.037,.013,4,9),    // building air pressure
  drain:profile('depth',4,.026,.008,3.5,7),   // drawing inward
})
// Only read the actual action state. The existing Game.tick / loadout owns
// availability, cooldown, cost, mount gating, release and cancellation.
export function chargeCameraState(game,events,enabled){
  const p=game.p,id=p.equipped
  const active=game.loadout?.active===id&&Object.hasOwn(chargeCameraProfiles,id)&&!!game.book?.current(id)
  const released=events.some(e=>e.type==='cast')||(p.cast>0&&p.castAbility===id)
  return {action:active?id:null,progress:active?p.charge:0,enabled:!!enabled&&active,released}
}
