export function history(initial, codec) {
  // The editor owns snapshots, not the caller's imported document or a
  // codec's returned reference. Validation may normalize the supplied data.
  let current = structuredClone(codec.load(structuredClone(initial)))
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
      const draft = structuredClone(current)
      command(draft)
      // Commands may import nested data by reference, or retain their draft.
      // Validate an owned snapshot so neither can rewrite committed history.
      const next = structuredClone(draft)
      codec.validate(next)
      past.push(current)
      if (past.length > 64) past.shift()
      future.length = 0
      current = next
    },
  }
}
