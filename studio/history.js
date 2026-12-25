export function history(initial, codec) {
  let current = codec.load(initial)
  const past = [],
    future = []
  function transfer(from, to) {
    if (!from.length) return
    to.push(current)
    current = from.pop()
  }
  return {
    get document() {
      return structuredClone(current)
    },
    get canUndo() {
      return past.length > 0
    },
    get canRedo() {
      return future.length > 0
    },
    undo() {
      transfer(past, future)
    },
    redo() {
      transfer(future, past)
    },
    edit(command) {
      const next = structuredClone(current)
      command(next)
      codec.validate(next)
      past.push(current)
      if (past.length > 64) past.shift()
      future.length = 0
      current = next
    },
  }
}
