import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { classesApi } from '../api/classes'
import { studentsApi } from '../api/students'

const KEY = ['classes']

export function useClasses(params = {}) {
  return useQuery({
    queryKey: [...KEY, params],
    queryFn: ({ signal }) => classesApi.list(params, signal),
    placeholderData: keepPreviousData,
  })
}

/** All classes for dropdowns. Fine while a school has tens of classes. */
export function useAllClasses() {
  return useClasses({ page_size: 100, page: 1 })
}

export function useClass(classId) {
  return useQuery({ queryKey: [...KEY, 'one', classId], queryFn: () => classesApi.get(classId), enabled: Boolean(classId) })
}

export function useClassStudents(classId, params) {
  return useQuery({
    queryKey: [...KEY, classId, 'students', params],
    queryFn: ({ signal }) => classesApi.students(classId, params, signal),
    enabled: Boolean(classId),
    placeholderData: keepPreviousData,
  })
}

function useClassMutation(mutationFn, { alsoStudents = false } = {}) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: KEY })
      queryClient.invalidateQueries({ queryKey: ['teachers'] })
      if (alsoStudents) queryClient.invalidateQueries({ queryKey: ['students'] })
    },
  })
}

export const useCreateClass = () => useClassMutation((payload) => classesApi.create(payload))
export const useUpdateClass = () => useClassMutation(({ id, ...payload }) => classesApi.update(id, payload))
export const useDeleteClass = () => useClassMutation((id) => classesApi.remove(id), { alsoStudents: true })
export const useSetClassTeachers = () =>
  useClassMutation(({ classId, teacherIds }) => classesApi.setTeachers(classId, teacherIds))
export const useSetTeacherClasses = () =>
  useClassMutation(({ teacherId, classIds }) => classesApi.setForTeacher(teacherId, classIds))

// A tiny helper so the students list can be prefetched from a class page.
export const studentKeys = {
  all: ['students'],
  list: (params) => ['students', 'list', params],
  one: (id) => ['students', 'one', id],
}

export function useStudentOverview(studentId) {
  return useQuery({
    queryKey: ['students', 'overview', studentId],
    queryFn: () => studentsApi.overview(studentId),
    enabled: Boolean(studentId),
  })
}
