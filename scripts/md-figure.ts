import type { MarkdownExit } from 'markdown-exit'

// an image alone in its paragraph is a figure, numbered down the page: "FIG 01 · its alt" under it.
// An alt that is only a file name ("weekly_review_103") says nothing, so the number stands alone
export function figures(md: MarkdownExit, sizes: Record<string, [number, number]>) {
  const image = md.renderer.rules.image!
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const size = sizes[tokens[idx].attrGet('src') ?? '']
    if (size) {
      tokens[idx].attrSet('width', String(size[0]))
      tokens[idx].attrSet('height', String(size[1]))
    }
    // every picture after a post's first waits for the reader to come near it. The attribute goes before src: the
    // page is drawn again in the browser, and an image given its src before it is told to wait loads at once
    env.img = (env.img || 0) + 1
    if (env.img > 1)
      tokens[idx].attrs!.unshift(['loading', 'lazy'])
    const html = image(tokens, idx, options, env, self)
    if (tokens.some((t, i) => i !== idx && !(t.type === 'text' && !t.content.trim()) && t.type !== 'softbreak'))
      return html
    env.fig = (env.fig || 0) + 1
    const alt = tokens[idx].content.trim()
    const said = alt && !/^[\w.-]+$/.test(alt)
      ? ` · ${md.utils.escapeHtml(alt)}`
      : ''
    return `<span class="fig">${html}<span class="figcap">FIG ${String(env.fig).padStart(2, '0')}${said}</span></span>`
  }
}
