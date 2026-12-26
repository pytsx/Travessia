function validateHand(side) {
  if (side !== 'l' && side !== 'r') throw new RangeError('Expected a left or right hand')
}

// Each actor owns independent slots. The item supplies the rule for its action.
class Hands {
  #slots
  equip(side, item) {
    validateHand(side)
    if (!item || typeof item !== 'object') throw new TypeError('Expected an item')
    const slots = (this.#slots ??= new Map())
    const previous = slots.get(side)
    slots.set(side, item)
    return previous
  }
  get(side) {
    return this.#slots?.get(side)
  }
  release(side) {
    const item = this.get(side)
    this.#slots?.delete(side)
    return item
  }
  use(side, context) {
    return this.get(side)?.use?.(context)
  }
}

export function heldItems() {
  return new Hands()
}
