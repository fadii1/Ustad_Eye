/**
 * Small fetch wrapper for the FastAPI backend.
 *  - adds the signed-in user's access token
 *  - turns the backend's {"error": {code, message, details}} into an ApiError
 *  - reports unreachable servers in plain language
 */

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'unknown_error', details = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

const NETWORK_MESSAGE =
  'Cannot reach the server. Check your internet connection and try again.'

function buildQuery(params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null || value === '') continue
    search.append(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

async function readError(response) {
  let body = null
  try {
    body = await response.json()
  } catch {
    // not JSON (for example a proxy error page)
  }
  const error = body?.error
  return new ApiError(error?.message || `The server returned an error (${response.status}).`, {
    status: response.status,
    code: error?.code || 'http_error',
    details: error?.details ?? null,
  })
}

/**
 * @param {object} options
 * @param {string} options.baseUrl
 * @param {() => Promise<string|null>} options.getAccessToken
 * @param {() => void} [options.onUnauthorized] called once per 401 on an authenticated request
 * @param {typeof fetch} [options.fetchImpl]
 */
export function createApiClient({ baseUrl, getAccessToken, onUnauthorized, fetchImpl }) {
  async function request(method, path, { params, body, signal } = {}) {
    const doFetch = fetchImpl ?? globalThis.fetch.bind(globalThis)
    const token = await getAccessToken()
    const headers = { Accept: 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    let response
    try {
      response = await doFetch(`${baseUrl}/api/v1${path}${buildQuery(params)}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
      })
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      throw new ApiError(NETWORK_MESSAGE, { code: 'network_error' })
    }

    if (response.status === 204) return null
    if (!response.ok) {
      const error = await readError(response)
      if (response.status === 401 && token) onUnauthorized?.()
      throw error
    }
    return response.json()
  }

  return {
    get: (path, options) => request('GET', path, options),
    post: (path, body, options) => request('POST', path, { ...options, body: body ?? {} }),
    patch: (path, body, options) => request('PATCH', path, { ...options, body }),
    put: (path, body, options) => request('PUT', path, { ...options, body }),
    delete: (path, options) => request('DELETE', path, options),
  }
}
