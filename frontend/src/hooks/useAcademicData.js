import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { academicApi, attendanceApi, feesApi } from '../api/records'

export function useAttendanceRoll(classId, attendanceDate) {
  return useQuery({
    queryKey: ['attendance', 'roll', classId, attendanceDate],
    queryFn: () => attendanceApi.roll(classId, attendanceDate),
    enabled: Boolean(classId && attendanceDate),
  })
}

export function useStudentAttendance(studentId, params) {
  return useQuery({
    queryKey: ['attendance', 'student', studentId, params],
    queryFn: () => attendanceApi.forStudent(studentId, params),
    enabled: Boolean(studentId),
  })
}

export function useAcademicRecords(params) {
  return useQuery({
    queryKey: ['academic-records', params],
    queryFn: ({ signal }) => academicApi.list(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useStudentAcademic(studentId, params) {
  return useQuery({
    queryKey: ['academic-records', 'student', studentId, params],
    queryFn: () => academicApi.forStudent(studentId, params),
    enabled: Boolean(studentId),
  })
}

export function useFees(params) {
  return useQuery({
    queryKey: ['fees', params],
    queryFn: ({ signal }) => feesApi.list(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useStudentFees(studentId) {
  return useQuery({
    queryKey: ['fees', 'student', studentId],
    queryFn: () => feesApi.forStudent(studentId),
    enabled: Boolean(studentId),
  })
}

function useRecordMutation(mutationFn, keys) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      for (const key of keys) queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

export function useSaveAttendance() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload) => attendanceApi.save(payload),
    onSuccess: (roll) => {
      queryClient.setQueryData(
        ['attendance', 'roll', roll.class_id, roll.attendance_date],
        roll,
      )
      queryClient.invalidateQueries({ queryKey: ['attendance', 'student'] })
    },
  })
}
export const useUpdateAttendance = () =>
  useRecordMutation(({ id, ...payload }) => attendanceApi.update(id, payload), [['attendance']])
export const useDeleteAttendance = () => useRecordMutation((id) => attendanceApi.remove(id), [['attendance']])

export const useCreateAcademic = () =>
  useRecordMutation((payload) => academicApi.create(payload), [['academic-records'], ['students']])
export const useCreateAcademicBulk = () =>
  useRecordMutation((records) => academicApi.createBulk(records), [['academic-records'], ['students']])
export const useUpdateAcademic = () =>
  useRecordMutation(({ id, ...payload }) => academicApi.update(id, payload), [['academic-records'], ['students']])
export const useDeleteAcademic = () =>
  useRecordMutation((id) => academicApi.remove(id), [['academic-records'], ['students']])

export const useCreateFee = () =>
  useRecordMutation((payload) => feesApi.create(payload), [['fees'], ['students']])
export const useCreateFeeBulk = () =>
  useRecordMutation((payload) => feesApi.createBulk(payload), [['fees'], ['students']])
export const useUpdateFee = () =>
  useRecordMutation(({ id, ...payload }) => feesApi.update(id, payload), [['fees'], ['students']])
export const useDeleteFee = () =>
  useRecordMutation((id) => feesApi.remove(id), [['fees'], ['students']])
