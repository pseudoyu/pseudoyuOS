import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test
import { describe, it } from 'node:test'
import { createMarkdownExit } from 'markdown-exit'
import { figures } from '../../../scripts/md-figure.js'

function render(src: string) {
  const md = createMarkdownExit()
  figures(md, {
    'a.png': [800, 600],
  })
  return md.render(src)
}

// a post's first picture loads with the page; every later one waits for the reader, told so before it is given a src
describe('post figures', () => {
  it('leaves the first picture eager and makes each later one lazy, before its src', () => {
    const imgs = render('![one](a.png)\n\n![two](b.png)\n\n![three](c.png)').match(/<img[^>]*>/g)!
    assert.equal(imgs.length, 3)
    assert.doesNotMatch(imgs[0], /loading/)
    for (const img of imgs.slice(1))
      assert.match(img, /^<img loading="lazy" src=/)
  })

  it('counts pictures per page, not per build', () => {
    const md = createMarkdownExit()
    figures(md, {})
    md.render('![one](a.png)\n\n![two](b.png)', {})
    assert.doesNotMatch(md.render('![first](x.png)', {}), /loading/)
  })

  it('numbers a figure alone in its paragraph and keeps its size', () => {
    const html = render('![a cat](a.png)\n\n![b_2](b.png)\n\ntext ![inline](c.png)')
    assert.match(html, /<img src="a.png" alt="a cat" width="800" height="600"><span class="figcap">FIG 01 · a cat<\/span>/)
    assert.match(html, /<span class="figcap">FIG 02<\/span>/)
    assert.doesNotMatch(html, /FIG 03/)
  })
})
