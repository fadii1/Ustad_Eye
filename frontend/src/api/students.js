import { api } from '../lib/api'

export const studentsApi = {
  list: (params, signal) => api.get('/students', { params, signal }),
  /** Every matching student, page by page: the API caps page_size at 100. */
  listAll: async (params) => {
    const items = []
    for (let page = 1; ; page += 1) {
      const res = await api.get('/students', { params: { ...params, page, page_size: 100 } })
      items.push(...(res.items ?? []))
      if (items.length >= res.total || (res.items ?? []).length === 0) return items
    }
  },
  get: (id) => api.get(`/students/${id}`),
  overview: (id) => api.get(`/students/${id}/overview`),
  create: (payload) => api.post('/students', payload),
  update: (id, payload) => api.patch(`/students/${id}`, payload),
  assignClass: (id, classId) => api.patch(`/students/${id}/class`, { class_id: classId }),
  changeStatus: (id, payload) => api.patch(`/students/${id}/status`, payload),
  remove: (id) => api.delete(`/students/${id}`),
}
