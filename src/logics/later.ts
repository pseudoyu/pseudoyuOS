import type { Component } from 'vue'
import { once } from './stale'

// A part of the page the first paint can do without. Neither the server nor the first render in the browser has it, so
// it stays out of the home's first script (vite-ssg preloads every module the server renders). Until it comes, its
// place is held by an empty box (`box`, a class the parent sizes), or by nothing for what floats. It comes as soon as
// the page is up (`now`), or once the page has loaded and the browser is idle (`idle`); `load()` brings it sooner.
// `plain` is `idle` for what only shows without the 3D desk: while the page is marked desk3d it waits, and comes at once
// if the desk gives up (DeskScene's plain() takes the mark off), as its place is an empty box by then.
export function later(load: () => Promise<{ default: Component }>, o: { box?: string, when?: 'now' | 'idle' | 'plain' } = {}) {
  // asked again if it failed (a deploy since the page loaded, stale.ts)
  const get = once(() => load().then(m => markRaw(m.default)))
  const part = defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      const c = shallowRef<Component | null>(null)
      let stop = () => {}
      onBeforeUnmount(() => stop())
      onMounted(() => {
        stop = schedule(o.when, () => get().then(x => (c.value = x)))
      })
      return () => c.value
        ? h(c.value, attrs, slots)
        : o.box
          ? h('div', { 'class': o.box, 'aria-hidden': 'true' })
          : null
    },
  })
  return Object.assign(part, { load: get })
}

// calls `go` when a part should come (later()'s `when`), and gives back what stops it waiting
export function schedule(when: 'now' | 'idle' | 'plain' | undefined, go: () => void): () => void {
  const none = () => {}
  if (when === 'now') {
    go()
    return none
  }
  const html = document.documentElement
  if (when !== 'plain' || !html.classList.contains('desk3d')) {
    const idle = () => ('requestIdleCallback' in window
      ? requestIdleCallback(go, { timeout: 2000 })
      : setTimeout(go, 200))
    if (document.readyState === 'complete')
      idle()
    else
      addEventListener('load', idle, { once: true })
    return none
  }
  const desk = new MutationObserver(() => {
    if (html.classList.contains('desk3d'))
      return
    desk.disconnect()
    go()
  })
  desk.observe(html, {
    attributes: true,
    attributeFilter: ['class'],
  })
  return () => desk.disconnect()
}
