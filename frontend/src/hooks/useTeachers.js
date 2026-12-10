import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { teachersApi } from '../api/teachers'

const KEY = ['teachers']

/** params: { search, is_active, page, page_size } */
export function useTeachers(params) {
  return useQuery({
    queryKey: [...KEY, params],
    queryFn: ({ signal }) => teachersApi.list(params, signal),
    placeholderData: keepPreviousData, // keep the old rows visible while the next page loads
  })
}

function useTeacherMutation(mutationFn) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export const useCreateTeacher = () => useTeacherMutation((payload) => teachersApi.create(payload))
export const useUpdateTeacher = () => useTeacherMutation(({ id, ...payload }) => teachersApi.update(id, payload))
export const useResetTeacherPassword = () =>
  useTeacherMutation(({ id, mode }) => teachersApi.resetPassword(id, mode))
