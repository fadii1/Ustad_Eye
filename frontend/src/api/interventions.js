import { api } from '../lib/api'

export const interventionsApi = {
  /** Every recorded case action, paged past the API's 100-row limit. */
  listAll: async (params) => {
    const items = []
    for (let page = 1; ; page += 1) {
      const res = await api.get('/interventions', { params: { ...params, page, page_size: 100 } })
      items.push(...(res.items ?? []))
      if (items.length >= res.total || (res.items ?? []).length === 0) return items
    }
  },
  set: (payload) => api.put('/interventions', payload),
}
