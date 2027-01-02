export const bodyAttributes = Object.freeze([
  'mass','muscle','shoulders','chest','waist','belly','hips','glutes',
  'upperArms','forearms','thighs','calves','jaw','cheeks','noseWidth',
  'noseProjection','lipWidth','upperLip','lowerLip',
])

export function validateBody(shape) {
  if (!shape || Object.getPrototypeOf(shape) !== Object.prototype) throw new TypeError('Invalid character.body')
  for (const [key,value] of Object.entries(shape)) {
    if (!bodyAttributes.includes(key) || !Number.isFinite(value) || Math.abs(value)>1)
      throw new RangeError('Invalid character.body.'+key)
  }
}
