import { api } from '../lib/api'

export const riskApi = {
  model: () => api.get('/risk/model'),
  summary: (params) => api.get('/risk/summary', { params }),
  students: (params, signal) => api.get('/risk/students', { params, signal }),
  student: (id) => api.get(`/risk/students/${id}`),
  recalculateStudent: (id) => api.post(`/risk/students/${id}/recalculate`),
  recalculateVisible: () => api.post('/risk/recalculate'),
}
