import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { studentsApi } from '../api/students'
import { studentKeys, useStudentOverview } from './useClasses'

export { useStudentOverview }

export function useStudents(params) {
  return useQuery({
    queryKey: studentKeys.list(params),
    queryFn: ({ signal }) => studentsApi.list(params, signal),
    placeholderData: keepPreviousData,
  })
}

function useStudentMutation(mutationFn) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: studentKeys.all })
      queryClient.invalidateQueries({ queryKey: ['classes'] })
    },
  })
}

export const useCreateStudent = () => useStudentMutation((payload) => studentsApi.create(payload))
export const useUpdateStudent = () => useStudentMutation(({ id, ...payload }) => studentsApi.update(id, payload))
export const useAssignStudentClass = () =>
  useStudentMutation(({ id, classId }) => studentsApi.assignClass(id, classId))
export const useChangeStudentStatus = () =>
  useStudentMutation(({ id, ...payload }) => studentsApi.changeStatus(id, payload))
export const useDeleteStudent = () => useStudentMutation((id) => studentsApi.remove(id))
