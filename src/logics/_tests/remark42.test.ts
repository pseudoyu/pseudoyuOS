import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test
import { describe, it } from 'node:test'
import { createClient, RequestError, threadUrl, Unauthorized } from '../remark42.js'

const HOST = 'https://comments.example'

interface Call { url: string, init: RequestInit }

/** A fetch that answers /xsrf with the next token (or response) and everything else with `api(url, call number)` */
function stub(api: (url: string, n: number) => Response, tokens: (string | Response)[] = ['t1', 't2', 't3']) {
  const calls: Call[] = []
  let issued = 0
  let n = 0
  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, init })
    if (url === `${HOST}/xsrf`) {
      const t = tokens[issued++] ?? ''
      return t instanceof Response
        ? t
        : new Response(t)
    }
    return api(url, n++)
  }
  const xsrfCalls = () => calls.filter(c => c.url === `${HOST}/xsrf`).length
  const apiCalls = () => calls.filter(c => c.url !== `${HOST}/xsrf`)
  return {
    fetch: fetch as typeof globalThis.fetch,
    calls,
    xsrfCalls,
    apiCalls,
  }
}
const header = (call: Call) => new Headers(call.init.headers).get('X-XSRF-TOKEN')
const json = (body: unknown, status = 200) => Response.json(body, { status })

describe('threadUrl', () => {
  it('files every thread under the live site with a trailing slash, as the old embed did', () => {
    assert.equal(threadUrl('/zh/2025/03/18/weekly_review_87'), 'https://www.pseudoyu.com/zh/2025/03/18/weekly_review_87/')
    assert.equal(threadUrl('/posts/hello/'), 'https://www.pseudoyu.com/posts/hello/')
  })
})

describe('createClient', () => {
  it('asks /xsrf once and sends its token with every request, cookies included', async () => {
    const s = stub(() => json({ url: 'u', count: 3 }))
    const client = createClient({ host: HOST, site: 'pseudoyu.com', fetch: s.fetch })
    await client.count('https://www.pseudoyu.com/a/')
    await client.count('https://www.pseudoyu.com/b/')

    assert.equal(s.xsrfCalls(), 1)
    assert.ok(s.calls.every(c => c.init.credentials === 'include'))
    assert.deepEqual(s.apiCalls().map(header), ['t1', 't1'])
    assert.equal(s.apiCalls()[0].url, `${HOST}/api/v1/count?site=pseudoyu.com&url=https%3A%2F%2Fwww.pseudoyu.com%2Fa%2F`)
  })

  it('sends no token header when /xsrf has none (signed out, or another origin)', async () => {
    const s = stub(() => json({
      comments: [],
      info: { url: 'u', count: 0 },
    }), [''])
    await createClient({ host: HOST, fetch: s.fetch }).find('https://www.pseudoyu.com/a/')
    assert.equal(header(s.apiCalls()[0]), null)
  })

  it('on a 401 fetches a fresh token once and retries', async () => {
    const s = stub((_, n) => n === 0
      ? new Response('', { status: 401 })
      : json({
          id: 'github_1',
          name: 'n',
          picture: '',
          admin: false,
        }))
    const user = await createClient({ host: HOST, fetch: s.fetch }).user()

    assert.equal(user?.id, 'github_1')
    assert.equal(s.xsrfCalls(), 2)
    assert.deepEqual(s.apiCalls().map(header), ['t1', 't2'])
  })

  it('treats a second 401 as signed out, once, without looping', async () => {
    const s = stub(() => new Response('', { status: 401 }))
    let signedOut = 0
    const client = createClient({
      host: HOST,
      fetch: s.fetch,
      onSignedOut: () => signedOut++,
    })

    assert.equal(await client.user(), null)
    await assert.rejects(client.vote('c1', 'https://www.pseudoyu.com/a/', 1), Unauthorized)
    assert.equal(s.apiCalls().length, 4)
    assert.equal(signedOut, 2)
  })

  it('takes a token just handed out empty as signed out, without asking twice', async () => {
    const s = stub(() => new Response('', { status: 401 }), [''])
    let signedOut = 0
    const client = createClient({
      host: HOST,
      fetch: s.fetch,
      onSignedOut: () => signedOut++,
    })

    assert.equal(await client.user(), null)
    assert.equal(s.xsrfCalls(), 1)
    assert.equal(s.apiCalls().length, 1)
    assert.equal(signedOut, 1)
  })

  it('keeps an empty token a 401 has just confirmed: the thread asked after it doesn\'t ask again', async () => {
    const s = stub(url => url.includes('/user')
      ? new Response('', { status: 401 })
      : json({ url: 'u', count: 0 }), ['', ''])
    const client = createClient({ host: HOST, fetch: s.fetch })
    assert.equal(await client.user(), null)
    await client.count('https://www.pseudoyu.com/a/')

    assert.equal(s.xsrfCalls(), 1)
    assert.deepEqual(s.apiCalls().map(header), [null, null])
  })

  it('when a session ends, keeps the empty token that showed it for what comes after', async () => {
    const s = stub(url => url.includes('/user')
      ? new Response('', { status: 401 })
      : json({ url: 'u', count: 0 }), ['t1', '', ''])
    const client = createClient({ host: HOST, fetch: s.fetch })
    assert.equal(await client.user(), null)
    await client.count('https://www.pseudoyu.com/a/')

    assert.equal(s.xsrfCalls(), 2)
    assert.deepEqual(s.apiCalls().map(header), ['t1', null, null])
  })

  it('asks once for requests that start together while signed out', async () => {
    const s = stub(url => url.includes('/user')
      ? new Response('', { status: 401 })
      : json({ url: 'u', count: 0 }), [''])
    const client = createClient({ host: HOST, fetch: s.fetch })
    const [, user] = await Promise.all([
      client.count('https://www.pseudoyu.com/a/'),
      client.user(),
    ])

    assert.equal(user, null)
    assert.equal(s.xsrfCalls(), 1)
    assert.equal(s.apiCalls().length, 2)
  })

  it('still retries a 401 with a fresh token when the empty one is from before (a sign-in in another tab)', async () => {
    const s = stub((url, n) => n === 1
      ? new Response('', { status: 401 })
      : url.includes('/user')
        ? json({
            id: 'github_1',
            name: 'n',
            picture: '',
            admin: false,
          })
        : json({ url: 'u', count: 0 }), ['', 't2'])
    const client = createClient({ host: HOST, fetch: s.fetch })
    await client.count('https://www.pseudoyu.com/a/')
    const user = await client.user()

    assert.equal(user?.id, 'github_1')
    assert.equal(s.xsrfCalls(), 2)
    assert.deepEqual(s.apiCalls().map(header), [null, null, 't2'])
  })

  it('retries a 401 when /xsrf could not be reached', async () => {
    const s = stub((_, n) => n === 0
      ? new Response('', { status: 401 })
      : json({
          id: 'github_1',
          name: 'n',
          picture: '',
          admin: false,
        }))
    let down = true
    const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (down && String(input) === `${HOST}/xsrf`) {
        down = false
        throw new TypeError('Failed to fetch')
      }
      return s.fetch(input, init)
    }) as typeof globalThis.fetch
    const user = await createClient({ host: HOST, fetch }).user()

    assert.equal(user?.id, 'github_1')
    assert.deepEqual(s.apiCalls().map(header), [null, 't1'])
  })

  it('takes an /xsrf that answers with an error as unknown, not signed out: the 401 is retried with a fresh token', async () => {
    const s = stub((_, n) => n === 0
      ? new Response('', { status: 401 })
      : json({
          id: 'github_1',
          name: 'n',
          picture: '',
          admin: false,
        }), [
      new Response('bad gateway', { status: 502 }),
      't2',
    ])
    let signedOut = 0
    const user = await createClient({
      host: HOST,
      fetch: s.fetch,
      onSignedOut: () => signedOut++,
    }).user()

    assert.equal(user?.id, 'github_1')
    assert.equal(signedOut, 0)
    assert.deepEqual(s.apiCalls().map(header), [null, 't2'])
  })

  for (const [how, end] of [
    [
      'signing out',
      (c: ReturnType<typeof createClient>) => c.logout(),
    ],
    [
      'a sign-in elsewhere',
      (c: ReturnType<typeof createClient>) => c.refresh(),
    ],
  ] as const) {
    it(`after ${how}, the next token is new again: an empty one with a 401 is believed at once`, async () => {
      const s = stub(url => url.includes('/user')
        ? new Response('', { status: 401 })
        : json({ url: 'u', count: 0 }), ['t1', '', ''])
      const client = createClient({ host: HOST, fetch: s.fetch })
      await client.count('https://www.pseudoyu.com/a/')
      await end(client)

      assert.equal(await client.user(), null)
      assert.equal(s.xsrfCalls(), 2)
      assert.equal(s.apiCalls().filter(c => c.url.includes('/user')).length, 1)
    })
  }

  it('a token dropped while on its way doesn\'t make the next one look old when it arrives', async () => {
    const gates: ((r: Response) => void)[] = []
    let xsrf = 0
    const fetch = (async (input: string | URL | Request) => {
      const url = String(input)
      if (url === `${HOST}/xsrf`) {
        xsrf++
        return gates.length < 2
          ? new Promise<Response>(r => gates.push(r))
          : new Response('')
      }
      return url.includes('/user')
        ? new Response('', { status: 401 })
        : json({ url: 'u', count: 0 })
    }) as typeof globalThis.fetch
    const tick = () => new Promise(r => setTimeout(r, 0))
    const client = createClient({ host: HOST, fetch })
    const count = client.count('https://www.pseudoyu.com/a/')
    await tick()
    client.refresh()
    const first = client.user()
    await tick()
    gates[0](new Response('t1'))
    await count
    const second = client.user()
    await tick()
    gates[1](new Response(''))

    assert.deepEqual(await Promise.all([first, second]), [null, null])
    assert.equal(xsrf, 2)
  })

  it('does not retry other errors', async () => {
    const s = stub(() => new Response('too many', { status: 429 }))
    const error = await createClient({ host: HOST, fetch: s.fetch }).find('https://www.pseudoyu.com/a/').catch(e => e)
    assert.ok(error instanceof RequestError)
    assert.equal(error.status, 429)
    assert.equal(s.apiCalls().length, 1)
  })

  it('reads a thread as a tree in the asked order', async () => {
    const s = stub(() => json({
      comments: [],
      info: { url: 'u', count: 0 },
    }))
    await createClient({ host: HOST, fetch: s.fetch }).find('https://www.pseudoyu.com/a/', '-time')
    assert.equal(s.apiCalls()[0].url, `${HOST}/api/v1/find?site=pseudoyu.com&url=https%3A%2F%2Fwww.pseudoyu.com%2Fa%2F&format=tree&sort=-time`)
  })

  it('posts a reply with its thread and parent', async () => {
    const s = stub(() => json({ id: 'c2' }))
    await createClient({ host: HOST, fetch: s.fetch }).post({ text: 'hi', url: 'https://www.pseudoyu.com/a/', pid: 'c1' })
    const [call] = s.apiCalls()
    assert.equal(call.url, `${HOST}/api/v1/comment?site=pseudoyu.com`)
    assert.equal(call.init.method, 'POST')
    assert.deepEqual(JSON.parse(String(call.init.body)), {
      text: 'hi',
      pid: 'c1',
      locator: { site: 'pseudoyu.com', url: 'https://www.pseudoyu.com/a/' },
    })
  })

  it('asks for a new token after signing in or out, since the session changed', async () => {
    const s = stub(() => json({
      id: 'anonymous_x',
      name: 'reader',
      picture: '',
      admin: false,
    }))
    const client = createClient({ host: HOST, fetch: s.fetch })
    await client.anonymousLogin('reader')
    await client.user()
    await client.logout()
    await client.user()

    const login = new URL(s.apiCalls()[0].url)
    assert.equal(`${login.origin}${login.pathname}`, `${HOST}/auth/anonymous/login`)
    assert.deepEqual(Object.fromEntries(login.searchParams), { user: 'reader', aud: 'pseudoyu.com', site: 'pseudoyu.com' })
    assert.equal(s.apiCalls()[2].url, `${HOST}/auth/logout?site=pseudoyu.com`)
    assert.deepEqual(s.apiCalls().map(header), ['t1', 't2', 't2', 't3'])
  })

  it('builds the popup address for an OAuth provider, coming back to a page that closes itself', () => {
    const client = createClient({ host: HOST })
    assert.equal(client.loginUrl('github'), `${HOST}/auth/github/login?from=${encodeURIComponent(`${HOST}/web/iframe.html?selfClose`)}&site=pseudoyu.com`)
  })
})
