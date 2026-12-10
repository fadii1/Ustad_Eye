import { BookOpen, CalendarCheck, CircleDollarSign, FileBarChart2, GraduationCap, LayoutDashboard, MessageSquareHeart, ShieldAlert, Users } from 'lucide-react'

/** Single source of truth for sidebar links. */
export const NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin'], end: true },
  { to: '/admin/teachers', label: 'Teachers', icon: Users, roles: ['admin'] },
  { to: '/admin/classes', label: 'Classes', icon: BookOpen, roles: ['admin'] },
  { to: '/admin/students', label: 'Students', icon: GraduationCap, roles: ['admin'] },
  { to: '/admin/attendance', label: 'Attendance', icon: CalendarCheck, roles: ['admin'] },
  { to: '/admin/academic', label: 'Scores', icon: BookOpen, roles: ['admin'] },
  { to: '/admin/fees', label: 'Fees', icon: CircleDollarSign, roles: ['admin'] },
  { to: '/admin/risk', label: 'Dropout risk', icon: ShieldAlert, roles: ['admin'] },
  { to: '/admin/interventions', label: 'Interventions', icon: MessageSquareHeart, roles: ['admin'] },
  { to: '/admin/reports', label: 'Reports', icon: FileBarChart2, roles: ['admin'] },
  { to: '/teacher', label: 'Dashboard', icon: LayoutDashboard, roles: ['teacher'], end: true },
  { to: '/teacher/classes', label: 'My classes', icon: BookOpen, roles: ['teacher'] },
  { to: '/teacher/students', label: 'Students', icon: GraduationCap, roles: ['teacher'] },
  { to: '/teacher/attendance', label: 'Attendance', icon: CalendarCheck, roles: ['teacher'] },
  { to: '/teacher/academic', label: 'Scores', icon: BookOpen, roles: ['teacher'] },
  { to: '/teacher/fees', label: 'Fees', icon: CircleDollarSign, roles: ['teacher'] },
  { to: '/teacher/risk', label: 'Dropout risk', icon: ShieldAlert, roles: ['teacher'] },
  { to: '/teacher/interventions', label: 'Interventions', icon: MessageSquareHeart, roles: ['teacher'] },
  { to: '/teacher/reports', label: 'Reports', icon: FileBarChart2, roles: ['teacher'] },
]

export function homePathFor(role) { return role === 'admin' ? '/admin' : '/teacher' }
export const ROLE_LABELS = { admin: 'Administrator', teacher: 'Teacher' }
