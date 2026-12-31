// A condition reads the live action facts. Only the host can spend a
// resource, perform a cast, advance a quest or commit an interaction.
export function landmarkCondition(rule, event, actor, facts) {
  const { kind, cost } = rule
  if (event === 'use') {
    if (kind === 'use' || kind === 'freeze-use' && facts.frozen) return { accepted: true }
    if (['mana', 'energy'].includes(kind) && actor[kind] >= cost)
      return { accepted: true, debit: kind, amount: cost }
  }
  if (event === 'spell') {
    if (facts.gift === 'ice' && ['freeze-use','freeze-strike'].includes(kind))
      return { effect: kind === 'freeze-use' ? 'frozen' : 'brittle', duration: rule.seconds }
    if ((kind === 'gift' || ['freeze-use','use'].includes(kind) && !!rule.gift) && facts.gift === (rule.gift === 'origin' ? facts.origin : rule.gift) &&
        (!rule.escort || facts.escortDistance < rule.radius)) return { accepted: true }
  }
  if (event === 'strike' && kind === 'freeze-strike' && facts.brittle && facts.aligned)
    return { accepted: true }
  if (event === 'tick') {
    const near = facts.distance < rule.radius
    if (kind === 'ride' && near && facts.mounted || kind === 'jump' && near && actor.y > .35 ||
        kind === 'dash' && near && actor.dash > 0) return { accepted: true }
    const hold = kind === 'defend' && near && actor.shield && actor.moving < .45 ||
      kind === 'aim' && near && actor.aim && actor.swing <= 0 && actor.cast <= 0 && !actor.shield ||
      kind === 'ward' && near && (actor.shield || actor.wardUntil > facts.time) ||
      kind === 'focus' && actor.aim && facts.aligned
    return { hold: !!hold, duration: rule.seconds }
  }
  return { accepted: false }
}
