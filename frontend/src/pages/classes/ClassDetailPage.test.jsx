import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { classesApi } from '../../api/classes'
import { ApiError } from '../../lib/apiClient'
import { renderWithProviders, teacherProfile } from '../../tests/renderWithProviders'
import ClassDetailPage from './ClassDetailPage'

vi.mock('../../api/classes', () => ({
  classesApi: { list: vi.fn(), get: vi.fn(), students: vi.fn(), setTeachers: vi.fn() },
}))

const classItem = {
  id: 'c1', name: 'Grade 8', section: 'A', academic_year: '2026-2027', label: 'Grade 8 / A',
  student_count: 1, teachers: [{ id: 't1', full_name: 'Sana Malik' }],
}
const student = {
  id: 's1', full_name: 'Ali Hassan', gender: 'male', roll_number: '01', class_id: 'c1', class_label: 'Grade 8 / A',
  academic_year: '2026-2027', guardian_name: 'Hassan Raza', guardian_phone: '+92 300 1234567',
  guardian_email: null, date_of_birth: '2013-05-14', enrollment_date: '2024-04-01', status: 'active', status_changed_on: null,
}

beforeEach(() => {
  classesApi.get.mockReset().mockResolvedValue(classItem)
  classesApi.students.mockReset().mockResolvedValue({ items: [student], total: 1, page: 1, page_size: 50 })
  classesApi.list.mockReset().mockResolvedValue({ items: [classItem], total: 1, page: 1, page_size: 100 })
})

function show(auth) {
  return renderWithProviders(
    <Routes>
      <Route path="/admin/classes/:classId" element={<ClassDetailPage />} />
      <Route path="/classes/:classId" element={<ClassDetailPage />} />
      <Route path="/students/:studentId" element={<h1>Student profile</h1>} />
    </Routes>,
    { route: '/admin/classes/c1', auth },
  )
}

describe('ClassDetailPage', () => {
  it('shows the class, teachers and roster', async () => {
    show()
    expect(await screen.findByRole('heading', { name: 'Grade 8 / A' })).toBeInTheDocument()
    expect(screen.getAllByText(/1 student/).length).toBeGreaterThan(0)
    expect(screen.getByText('Sana Malik')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ali Hassan' })).toBeInTheDocument()
    expect(screen.getByText('+92 300 1234567')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ali Hassan' }))
    expect(await screen.findByRole('heading', { name: 'Student profile' })).toBeInTheDocument()
  })

  it('offers class and student management to administrators', async () => {
    show()
    await screen.findByRole('heading', { name: 'Grade 8 / A' })
    expect(screen.getByRole('button', { name: /edit class/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^teachers$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add student/i })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /edit class/i }))
    expect(screen.getByRole('dialog', { name: /edit grade 8/i })).toBeInTheDocument()
  })

  it('adds a student straight into this class', async () => {
    show()
    await screen.findByRole('heading', { name: 'Grade 8 / A' })
    await userEvent.click(screen.getByRole('button', { name: /add student/i }))
    const dialog = screen.getByRole('dialog', { name: /add a student/i })
    expect(dialog).toBeInTheDocument()
  })

  it('is read-only for teachers', async () => {
    show({ profile: teacherProfile })
    await screen.findByRole('heading', { name: 'Grade 8 / A' })
    expect(screen.queryByRole('button', { name: /edit class/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add student/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ali Hassan' })).toBeInTheDocument()
  })

  it('shows an empty roster message', async () => {
    classesApi.students.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 })
    show()
    expect(await screen.findByText(/no students in this class yet/i)).toBeInTheDocument()
  })

  it('explains when the class is not available', async () => {
    classesApi.get.mockRejectedValue(new ApiError('Class not found.', { status: 404 }))
    show({ profile: teacherProfile })
    expect(await screen.findByText(/class not found/i)).toBeInTheDocument()
    expect(screen.getByText(/not one of your classes/i)).toBeInTheDocument()
  })
})
