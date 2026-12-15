import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// eslint-disable-next-line test/no-import-node-test
import { describe, it } from 'node:test'
import { compileTemplate, parse } from 'vue/compiler-sfc'

// A post's <main> is drawn again by Vue when it hydrates, and Vue sets an image's props in the order the template
// writes them: a `src` before `loading` starts the download before the image is told to wait.
describe('the gallery strip in a post', () => {
  it('tells each photo to wait before giving it its source', () => {
    const sfc = readFileSync(new URL('../../components/photos/PhotoSlide.vue', import.meta.url), 'utf8')
    const { code } = compileTemplate({ source: parse(sfc).descriptor.template!.content, filename: 'PhotoSlide.vue', id: 'slide' })
    const imgs = [
      ...code.matchAll(/createElementVNode\("img", \{([^}]*)\}/g),
    ].map(m => m[1])
    assert.ok(imgs.length > 0)
    for (const props of imgs) {
      assert.match(props, /loading: "lazy"/)
      assert.ok(props.indexOf('loading:') < props.indexOf('src:'), props)
    }
  })
})
