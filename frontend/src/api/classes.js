import { api } from '../lib/api'

export const classesApi = {
  list: (params, signal) => api.get('/classes', { params, signal }),
  get: (id) => api.get(`/classes/${id}`),
  create: (payload) => api.post('/classes', payload),
  update: (id, payload) => api.patch(`/classes/${id}`, payload),
  remove: (id) => api.delete(`/classes/${id}`),
  students: (id, params, signal) => api.get(`/classes/${id}/students`, { params, signal }),
  setTeachers: (id, teacherIds) => api.put(`/classes/${id}/teachers`, { teacher_ids: teacherIds }),
  forTeacher: (teacherId) => api.get(`/teachers/${teacherId}/classes`),
  options: () => api.get('/classes/options'),
  join: (id) => api.post(`/classes/${id}/join`),
  leave: (id) => api.delete(`/classes/${id}/join`),
  setForTeacher: (teacherId, classIds) => api.put(`/teachers/${teacherId}/classes`, { class_ids: classIds }),
}
