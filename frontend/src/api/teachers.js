import { api } from '../lib/api'

export const teachersApi = {
  list: (params, signal) => api.get('/teachers', { params, signal }),
  create: (payload) => api.post('/teachers', payload),
  update: (id, payload) => api.patch(`/teachers/${id}`, payload),
  resetPassword: (id, mode) => api.post(`/teachers/${id}/password-reset`, { mode }),
}
