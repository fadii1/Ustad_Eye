import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/api', () => ({ api: { get: vi.fn() } }))

const { api } = await import('../lib/api')
const { studentsApi } = await import('./students')

describe('studentsApi.listAll', () => {
  it('pages at the API limit of 100 until every student is fetched', async () => {
    const all = Array.from({ length: 130 }, (_, i) => ({ id: String(i) }))
    api.get.mockImplementation((_url, { params }) =>
      Promise.resolve({ items: all.slice((params.page - 1) * 100, params.page * 100), total: all.length }),
    )

    const items = await studentsApi.listAll({ class_id: 'c1', status: 'active' })

    expect(items).toHaveLength(130)
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(api.get.mock.calls.every(([, { params }]) => params.page_size === 100 && params.class_id === 'c1')).toBe(true)
  })
})
