import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, ShieldCheck, Trash2, User } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { EmptyState, PageHeader } from '../../components/ui/Layout'
import { ConfirmDialog } from '../../components/ui/Modal'
import { PageLoader } from '../../components/ui/Spinner'
import { InfoCard } from '../../components/ui/Info'
import { StudentRecords } from '../../components/students/StudentRecords'
import { StudentStatusBadge } from '../../components/students/StatusBadge'
import { StudentFormModal } from '../../components/students/StudentFormModal'
import { StudentStatusDialog } from '../../components/students/StudentStatusDialog'
import { useAuth } from '../../context/authContext'
import { useDeleteStudent, useStudentOverview } from '../../hooks/useStudents'
import { ApiError } from '../../lib/apiClient'
import { calculateAge, formatDate } from '../../lib/dates'
import { STATUS_LABELS } from '../../lib/studentOptions'

export default function StudentProfilePage() {
  const { studentId } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const canManage = profile.role === 'admin'
  const [editOpen, setEditOpen] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [actionError, setActionError] = useState(null)
  const query = useStudentOverview(studentId)
  const deleteStudent = useDeleteStudent()
  const backTo = canManage ? '/admin/students' : '/teacher/students'

  if (query.isPending) return <PageLoader label="Loading student…" />
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404
    return (
      <EmptyState
        icon={User}
        title={notFound ? 'Student not found' : 'We could not load this student'}
        action={<Link to={backTo} className="font-semibold text-brand-700 underline underline-offset-4">Back to students</Link>}
      >
        {notFound ? 'The record may have been removed, or this student is not in one of your classes.' : 'Please try again.'}
      </EmptyState>
    )
  }

  const student = query.data
  const age = calculateAge(student.date_of_birth)

  async function confirmDelete() {
    setActionError(null)
    try {
      await deleteStudent.mutateAsync(student.id)
      navigate(backTo, { replace: true })
    } catch (error) {
      setDeleteOpen(false)
      setActionError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
    }
  }

  return (
    <>
      <Link to={backTo} className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-brand-700 underline underline-offset-4">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to students
      </Link>
      <PageHeader
        title={student.full_name}
        description={`${student.class_label ?? 'No class assigned'}${student.roll_number ? ` · Roll number ${student.roll_number}` : ''}`}
        actions={
          canManage && (
            <>
              <Button variant="secondary" icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>
              <Button variant="secondary" icon={ShieldCheck} onClick={() => setStatusOpen(true)}>Status</Button>
              <Button variant="secondary" icon={Trash2} onClick={() => setDeleteOpen(true)}>Delete</Button>
            </>
          )
        }
      />

      {actionError && <div className="mb-4"><Alert tone="error">{actionError}</Alert></div>}

      <div className="mb-6">
        <StudentStatusBadge status={student.status} />
        {student.status !== 'active' && (
          <span className="ml-2 text-sm text-ink-muted">
            {STATUS_LABELS[student.status]} on {formatDate(student.status_changed_on)}
          </span>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <InfoCard
          title="Student details"
          rows={[
            { label: 'Gender', value: student.gender[0].toUpperCase() + student.gender.slice(1) },
            { label: 'Date of birth', value: student.date_of_birth ? `${formatDate(student.date_of_birth)}${age !== null ? ` (age ${age})` : ''}` : null },
            { label: 'Date joined', value: formatDate(student.enrollment_date) },
            { label: 'Class', value: student.class_label ?? 'Not assigned' },
            { label: 'Academic year', value: student.academic_year },
            { label: 'Teachers', value: student.teachers.length ? student.teachers.map((t) => t.full_name).join(', ') : 'No class teachers' },
          ]}
        />
        <InfoCard
          title="Parent or guardian"
          rows={[
            { label: 'Name', value: student.guardian_name },
            {
              label: 'Phone',
              value: <a className="font-semibold text-brand-700 underline underline-offset-4" href={`tel:${student.guardian_phone.replace(/\s/g, '')}`}>{student.guardian_phone}</a>,
            },
            {
              label: 'Email',
              value: student.guardian_email ? (
                <a className="break-all font-semibold text-brand-700 underline underline-offset-4" href={`mailto:${student.guardian_email}`}>{student.guardian_email}</a>
              ) : null,
            },
          ]}
        />
      </div>

      <h2 className="mb-3 mt-8 text-xl font-bold text-brand-900">Early warning records</h2>
      <StudentRecords studentId={student.id} />

      {canManage && (
        <>
          <StudentFormModal open={editOpen} student={student} onClose={() => setEditOpen(false)} />
          <StudentStatusDialog student={statusOpen ? student : null} onClose={() => setStatusOpen(false)} />
          <ConfirmDialog
            open={deleteOpen}
            tone="danger"
            title={`Delete ${student.full_name}?`}
            confirmLabel="Delete student"
            loading={deleteStudent.isPending}
            onConfirm={confirmDelete}
            onCancel={() => setDeleteOpen(false)}
          >
            This permanently removes the student record. If the student left school or transferred, change their
            status instead so their history is kept.
          </ConfirmDialog>
        </>
      )}
    </>
  )
}
