import { api } from '../lib/api'

export const attendanceApi = {
  roll: (classId, date) => api.get('/attendance', { params: { class_id: classId, attendance_date: date } }),
  save: (payload) => api.put('/attendance', payload),
  update: (id, payload) => api.patch(`/attendance/${id}`, payload),
  remove: (id) => api.delete(`/attendance/${id}`),
  forStudent: (studentId, params) => api.get(`/students/${studentId}/attendance`, { params }),
}

export const academicApi = {
  list: (params, signal) => api.get('/academic-records', { params, signal }),
  create: (payload) => api.post('/academic-records', payload),
  createBulk: (records) => api.post('/academic-records/bulk', { records }),
  update: (id, payload) => api.patch(`/academic-records/${id}`, payload),
  remove: (id) => api.delete(`/academic-records/${id}`),
  forStudent: (studentId, params) => api.get(`/students/${studentId}/academic-records`, { params }),
}

export const feesApi = {
  list: (params, signal) => api.get('/fees', { params, signal }),
  get: (id) => api.get(`/fees/${id}`),
  create: (payload) => api.post('/fees', payload),
  createBulk: (payload) => api.post('/fees/bulk', payload),
  update: (id, payload) => api.patch(`/fees/${id}`, payload),
  remove: (id) => api.delete(`/fees/${id}`),
  forStudent: (studentId) => api.get(`/students/${studentId}/fees`),
}
