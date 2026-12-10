import { api } from '../lib/api'

export const studentsApi = {
  list: (params, signal) => api.get('/students', { params, signal }),
  get: (id) => api.get(`/students/${id}`),
  overview: (id) => api.get(`/students/${id}/overview`),
  create: (payload) => api.post('/students', payload),
  update: (id, payload) => api.patch(`/students/${id}`, payload),
  assignClass: (id, classId) => api.patch(`/students/${id}/class`, { class_id: classId }),
  changeStatus: (id, payload) => api.patch(`/students/${id}/status`, payload),
  remove: (id) => api.delete(`/students/${id}`),
}
