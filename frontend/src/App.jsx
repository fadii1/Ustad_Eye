import { Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import NotFoundPage from './pages/NotFoundPage'
import SetPasswordPage from './pages/SetPasswordPage'
import SignupPage from './pages/SignupPage'
import TeachersPage from './pages/admin/TeachersPage'
import ClassDetailPage from './pages/classes/ClassDetailPage'
import ClassesPage from './pages/classes/ClassesPage'
import AttendancePage from './pages/attendance/AttendancePage'
import AcademicPage from './pages/academic/AcademicPage'
import FeesPage from './pages/fees/FeesPage'
import RiskAnalysisPage from './pages/risk/RiskAnalysisPage'
import InterventionsPage from './pages/interventions/InterventionsPage'
import ReportsPage from './pages/reports/ReportsPage'
import StudentProfilePage from './pages/students/StudentProfilePage'
import StudentsPage from './pages/students/StudentsPage'
import { AdminDashboard, TeacherDashboard } from './pages/dashboards'
import { ProtectedRoute, PublicOnlyRoute, RoleRoute } from './routes/guards'

/** Every route in one place, grouped by who may see it. */
export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route index element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/signup" element={<SignupPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/set-password" element={<SetPasswordPage />} />
        <Route element={<AppLayout />}>
          <Route path="/students/:studentId" element={<StudentProfilePage />} />
          <Route path="/classes/:classId" element={<ClassDetailPage />} />
          <Route element={<RoleRoute allow={['admin']} />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/teachers" element={<TeachersPage />} />
            <Route path="/admin/classes" element={<ClassesPage canManage />} />
            <Route path="/admin/classes/:classId" element={<ClassDetailPage />} />
            <Route path="/admin/students" element={<StudentsPage canManage />} />
            <Route path="/admin/attendance" element={<AttendancePage />} />
            <Route path="/admin/academic" element={<AcademicPage />} />
            <Route path="/admin/fees" element={<FeesPage />} />
            <Route path="/admin/risk" element={<RiskAnalysisPage />} />
            <Route path="/admin/interventions" element={<InterventionsPage />} />
            <Route path="/admin/reports" element={<ReportsPage />} />
          </Route>
          <Route element={<RoleRoute allow={['teacher']} />}>
            <Route path="/teacher" element={<TeacherDashboard />} />
            <Route path="/teacher/classes" element={<ClassesPage canManage={false} />} />
            <Route path="/teacher/students" element={<StudentsPage canManage={false} />} />
            <Route path="/teacher/attendance" element={<AttendancePage />} />
            <Route path="/teacher/academic" element={<AcademicPage />} />
            <Route path="/teacher/fees" element={<FeesPage />} />
            <Route path="/teacher/risk" element={<RiskAnalysisPage />} />
            <Route path="/teacher/interventions" element={<InterventionsPage />} />
            <Route path="/teacher/reports" element={<ReportsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
