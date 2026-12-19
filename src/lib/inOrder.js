// Work on several things at once but finish them in order (pages of a book must stay
// in order, whichever is read first).
//
//   prepare(item)         one at a time (drawing big photos needs a lot of memory)
//   read(item, prepared)  up to `limit` at once (waiting for the internet)
//   save(item, result)    one at a time, in the order of the list
//
// onError(item, err) is called in that order too; return true to stop there
// (later items are then not saved).
export async function inOrder(list, { prepare, read, save, onError, limit = 3 }) {
  let stopped = false
  let active = 0
  const waiting = []
  const enter = () => (active < limit ? (active++, Promise.resolve()) : new Promise((go) => waiting.push(go)))
  const leave = () => (waiting.length ? waiting.shift()() : active--)

  let line = Promise.resolve() // prepare() calls queue up here
  const results = list.map((item) =>
    (async () => {
      await enter()
      try {
        if (stopped) return { skipped: true }
        const turn = line.then(() => (stopped ? null : prepare(item)))
        line = turn.catch(() => {})
        const prepared = await turn
        if (stopped) return { skipped: true }
        return { value: await read(item, prepared) }
      } catch (error) {
        return { error }
      } finally {
        leave()
      }
    })(),
  )
  for (let i = 0; i < list.length; i++) {
    let { value, error } = await results[i]
    if (!error) {
      try {
        await save(list[i], value)
      } catch (err) {
        error = err
      }
    }
    if (error && onError?.(list[i], error)) {
      stopped = true
      return
    }
  }
}
