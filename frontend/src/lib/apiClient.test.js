import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient } from './apiClient'

function jsonResponse(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function setup({ token = 'tok-123', response = jsonResponse(200, { ok: true }), onUnauthorized } = {}) {
  const fetchImpl = vi.fn().mockResolvedValue(response)
  const client = createApiClient({
    baseUrl: 'http://api.test',
    getAccessToken: async () => token,
    onUnauthorized,
    fetchImpl,
  })
  return { client, fetchImpl }
}

describe('createApiClient', () => {
  it('sends the access token and builds the versioned URL', async () => {
    const { client, fetchImpl } = setup()
    await client.get('/teachers')
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('http://api.test/api/v1/teachers')
    expect(init.method).toBe('GET')
    expect(init.headers.Authorization).toBe('Bearer tok-123')
  })

  it('omits the Authorization header when signed out', async () => {
    const { client, fetchImpl } = setup({ token: null })
    await client.get('/anything')
    expect(fetchImpl.mock.calls[0][1].headers).not.toHaveProperty('Authorization')
  })

  it('skips empty query parameters and keeps false and 0', async () => {
    const { client, fetchImpl } = setup()
    await client.get('/teachers', {
      params: { search: '', is_active: false, page: 0, x: undefined, y: null, q: 'a b&c' },
    })
    expect(fetchImpl.mock.calls[0][0]).toBe('http://api.test/api/v1/teachers?is_active=false&page=0&q=a+b%26c')
  })

  it('sends JSON bodies with a content type', async () => {
    const { client, fetchImpl } = setup()
    await client.post('/teachers', { full_name: 'Sana' })
    const [, init] = fetchImpl.mock.calls[0]
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"full_name":"Sana"}')
  })

  it('returns null for 204 responses', async () => {
    const { client } = setup({ response: new Response(null, { status: 204 }) })
    expect(await client.post('/auth/me/password-changed')).toBeNull()
  })

  it('turns the backend error shape into an ApiError', async () => {
    const body = { error: { code: 'conflict', message: 'Email already exists.', details: [{ field: 'email' }] } }
    const { client } = setup({ response: jsonResponse(409, body) })
    const error = await client.post('/teachers', {}).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 409, code: 'conflict', message: 'Email already exists.', details: [{ field: 'email' }] })
  })

  it('copes with error responses that are not JSON', async () => {
    const { client } = setup({ response: new Response('<html>Bad gateway</html>', { status: 502 }) })
    const error = await client.get('/teachers').catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(502)
    expect(error.message).toMatch(/server returned an error/i)
  })

  it('reports an unreachable server in plain language', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const client = createApiClient({ baseUrl: 'http://api.test', getAccessToken: async () => 't', fetchImpl })
    const error = await client.get('/teachers').catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.code).toBe('network_error')
    expect(error.message).toMatch(/cannot reach the server/i)
  })

  it('lets aborted requests through untouched so queries can cancel', async () => {
    const abort = new DOMException('aborted', 'AbortError')
    const fetchImpl = vi.fn().mockRejectedValue(abort)
    const client = createApiClient({ baseUrl: 'http://api.test', getAccessToken: async () => 't', fetchImpl })
    await expect(client.get('/teachers')).rejects.toBe(abort)
  })

  it('calls onUnauthorized for a 401 on a signed-in request', async () => {
    const onUnauthorized = vi.fn()
    const { client } = setup({ response: jsonResponse(401, { error: { code: 'unauthorized', message: 'Expired' } }), onUnauthorized })
    await expect(client.get('/auth/me')).rejects.toMatchObject({ status: 401 })
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('does not call onUnauthorized for 403 or when there was no token', async () => {
    const onUnauthorized = vi.fn()
    const forbidden = setup({ response: jsonResponse(403, { error: { code: 'forbidden', message: 'No' } }), onUnauthorized })
    await expect(forbidden.client.get('/x')).rejects.toBeInstanceOf(ApiError)
    const anonymous = setup({ token: null, response: jsonResponse(401, { error: { code: 'unauthorized', message: 'No' } }), onUnauthorized })
    await expect(anonymous.client.get('/x')).rejects.toBeInstanceOf(ApiError)
    expect(onUnauthorized).not.toHaveBeenCalled()
  })
})
