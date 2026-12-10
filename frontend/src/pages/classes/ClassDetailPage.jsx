import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Edit3, UserPlus, Users } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { Pagination } from '../../components/ui/Pagination'
import { PageLoader } from '../../components/ui/Spinner'
import { AssignTeachersDialog } from '../../components/classes/AssignTeachersDialog'
import { ClassFormModal } from '../../components/classes/ClassFormModal'
import { StudentStatusBadge } from '../../components/students/StatusBadge'
import { StudentFormModal } from '../../components/students/StudentFormModal'
import { useClass, useClassStudents } from '../../hooks/useClasses'
import { useAuth } from '../../context/authContext'
import { ApiError } from '../../lib/apiClient'

const PAGE_SIZE = 50

export default function ClassDetailPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const canManage = profile.role === 'admin'
  const [page, setPage] = useState(1)
  const [editOpen, setEditOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  const [addStudentOpen, setAddStudentOpen] = useState(false)

  const classQuery = useClass(classId)
  const students = useClassStudents(classId, { page, page_size: PAGE_SIZE })
  const classItem = classQuery.data
  const backTo = canManage ? '/admin/classes' : '/teacher/classes'

  if (classQuery.isPending) return <PageLoader label="Loading class…" />
  if (classQuery.isError) {
    const notFound = classQuery.error instanceof ApiError && classQuery.error.status === 404
    return (
      <EmptyState
        icon={Users}
        title={notFound ? 'Class not found' : 'We could not load this class'}
        action={<Link to={backTo} className="font-semibold text-brand-700 underline underline-offset-4">Back to classes</Link>}
      >
        {notFound ? 'It may have been deleted, or it is not one of your classes.' : 'Please try again.'}
      </EmptyState>
    )
  }

  return (
    <>
      <Link to={backTo} className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-brand-700 underline underline-offset-4">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to classes
      </Link>
      <PageHeader
        title={classItem.label}
        description={`Academic year ${classItem.academic_year} · ${classItem.student_count} ${classItem.student_count === 1 ? 'student' : 'students'}`}
        actions={
          canManage && (
            <>
              <Button variant="secondary" icon={Edit3} onClick={() => setEditOpen(true)}>Edit class</Button>
              <Button variant="secondary" icon={Users} onClick={() => setAssignOpen(true)}>Teachers</Button>
              <Button icon={UserPlus} onClick={() => setAddStudentOpen(true)}>Add student</Button>
            </>
          )
        }
      />

      <Card className="mb-6">
        <h2 className="font-bold text-brand-900">Teachers</h2>
        <p className="mt-1">
          {classItem.teachers.length ? classItem.teachers.map((t) => t.full_name).join(', ') : 'No teachers assigned yet.'}
        </p>
      </Card>

      <h2 className="mb-3 text-xl font-bold text-brand-900">Students in this class</h2>
      {students.isPending ? (
        <PageLoader label="Loading students…" />
      ) : students.isError ? (
        <Alert tone="error">We could not load the students. {students.error?.message ?? ''}</Alert>
      ) : students.data.total === 0 ? (
        <EmptyState
          icon={Users}
          title="No students in this class yet"
          action={canManage && <Button onClick={() => setAddStudentOpen(true)}>Add a student</Button>}
        >
          {canManage ? 'Add a new student, or move an existing student into this class from their profile.' : 'Ask your administrator to assign students to this class.'}
        </EmptyState>
      ) : (
        <>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left">
              <caption className="sr-only">Students in {classItem.label}</caption>
              <thead className="border-b border-paper-edge bg-brand-50 text-sm">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Student</th>
                  <th scope="col" className="px-4 py-3 font-bold">Roll no.</th>
                  <th scope="col" className="px-4 py-3 font-bold">Status</th>
                  <th scope="col" className="px-4 py-3 font-bold">Guardian phone</th>
                </tr>
              </thead>
              <tbody>
                {students.data.items.map((student) => (
                  <tr key={student.id} className="border-b border-paper-edge last:border-0">
                    <th scope="row" className="px-4 py-3">
                      <button type="button" className="font-semibold underline underline-offset-4" onClick={() => navigate(`/students/${student.id}`)}>
                        {student.full_name}
                      </button>
                    </th>
                    <td className="px-4 py-3">{student.roll_number ?? '-'}</td>
                    <td className="px-4 py-3"><StudentStatusBadge status={student.status} /></td>
                    <td className="px-4 py-3">{student.guardian_phone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pagination page={students.data.page} pageSize={students.data.page_size} total={students.data.total} noun="students" onPageChange={setPage} disabled={students.isFetching} />
        </>
      )}

      {canManage && (
        <>
          <ClassFormModal open={editOpen} classItem={classItem} onClose={() => setEditOpen(false)} />
          <AssignTeachersDialog classItem={assignOpen ? classItem : null} onClose={() => setAssignOpen(false)} />
          <StudentFormModal open={addStudentOpen} initialClassId={classId} onClose={() => setAddStudentOpen(false)} />
        </>
      )}
    </>
  )
}
