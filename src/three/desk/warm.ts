/**
 * Builds the shaders once, and only while the page is looked at: call what it returns at the start and each time the
 * page is shown. `done` follows however the build ends, three's throwing before it has a promise to give included, so
 * the desk never waits on its still for good.
 */
export function warmer(build: () => Promise<unknown>, away: () => boolean, done: () => void) {
  let begun = false
  return () => {
    if (begun || away())
      return
    begun = true
    new Promise(r => r(build())).catch(() => {}).finally(done)
  }
}
