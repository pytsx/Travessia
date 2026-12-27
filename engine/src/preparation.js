// Cooperative tasks are indivisible. Yield between jobs, never during a pose.
export async function prepare(
  tasks,
  {
    budget = 6,
    now = () => performance.now(),
    yieldFrame = () => new Promise((resolve) => requestAnimationFrame(resolve)),
    signal,
  } = {},
) {
  let start = now()
  for (let i = 0; i < tasks.length; i++) {
    if (signal?.aborted) return false
    tasks[i]()
    if (i + 1 < tasks.length && now() - start >= budget) {
      await yieldFrame()
      start = now()
    }
  }
  return !signal?.aborted
}

// The exact same generator is used by initial blocking loads and by the
// cooperative scene queue. Synchronous callers retain their original API.
export function finishSteps(iterator){let result;do result=iterator.next();while(!result.done);return result.value}
