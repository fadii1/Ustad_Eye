import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { riskApi } from '../api/risk'

const KEY = ['risk']

export function useRiskModel() {
  return useQuery({ queryKey: [...KEY, 'model'], queryFn: riskApi.model, staleTime: 5 * 60_000 })
}

export function useRiskSummary(params = {}) {
  return useQuery({ queryKey: [...KEY, 'summary', params], queryFn: () => riskApi.summary(params) })
}

export function useRiskStudents(params) {
  return useQuery({
    queryKey: [...KEY, 'students', params],
    queryFn: ({ signal }) => riskApi.students(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useRiskDetail(studentId) {
  return useQuery({
    queryKey: [...KEY, 'student', studentId],
    queryFn: () => riskApi.student(studentId),
    enabled: Boolean(studentId),
  })
}

function useRiskMutation(mutationFn) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export const useRecalculateStudent = () =>
  useRiskMutation((studentId) => riskApi.recalculateStudent(studentId))
export const useRecalculateVisible = () => useRiskMutation(() => riskApi.recalculateVisible())
