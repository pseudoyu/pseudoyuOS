import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test
import { beforeEach, describe, it } from 'node:test'
import { schedule } from '../later.js'

// a page as small as schedule() reads it: the root's classes, the load state, an idle queue and class watchers
let classes: Set<string>
let idle: (() => void)[]
let watchers: { fire: () => void, on: boolean }[]
const g = globalThis as any
beforeEach(() => {
  classes = new Set()
  idle = []
  watchers = []
  g.window = g
  g.document = {
    readyState: 'complete',
    documentElement: {
      classList: {
        contains: (c: string) => classes.has(c),
      },
    },
  }
  g.requestIdleCallback = (f: () => void) => idle.push(f)
  g.MutationObserver = class {
    w: { fire: () => void, on: boolean }
    constructor(f: () => void) {
      this.w = {
        fire: () => this.w.on && f(),
        on: false,
      }
      watchers.push(this.w)
    }

    observe() {
      this.w.on = true
    }

    disconnect() {
      this.w.on = false
    }
  }
})
// the desk gives up: DeskScene's plain() takes the mark off the page
function deskGivesUp() {
  classes.delete('desk3d')
  for (const w of watchers) w.fire()
}

describe('a part the first paint does without', () => {
  it('comes once the loaded page is idle, not before', () => {
    let n = 0
    schedule('idle', () => n++)
    assert.equal(n, 0)
    idle.forEach(f => f())
    assert.equal(n, 1)
  })

  it('without the 3D desk, a desk object comes like any other part', () => {
    let n = 0
    schedule('plain', () => n++)
    assert.equal(watchers.length, 0)
    idle.forEach(f => f())
    assert.equal(n, 1)
  })

  it('where the 3D desk runs, a desk object never comes', () => {
    classes.add('desk3d')
    let n = 0
    schedule('plain', () => n++)
    idle.forEach(f => f())
    classes.add('dark')
    for (const w of watchers) w.fire()
    assert.equal(n, 0)
  })

  it('comes at once when the desk gives up, its box being empty by then', () => {
    classes.add('desk3d')
    let n = 0
    schedule('plain', () => n++)
    deskGivesUp()
    assert.equal(n, 1)
    assert.equal(idle.length, 0)
    deskGivesUp()
    assert.equal(n, 1)
  })

  it('stops waiting for the desk when it leaves the page', () => {
    classes.add('desk3d')
    let n = 0
    const stop = schedule('plain', () => n++)
    stop()
    deskGivesUp()
    assert.equal(n, 0)
  })
})
