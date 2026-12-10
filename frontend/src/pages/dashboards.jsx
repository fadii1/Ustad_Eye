import { Link } from 'react-router-dom'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  CircleDollarSign,
  GraduationCap,
  ShieldAlert,
  Users,
} from 'lucide-react'
import { Card, PageHeader } from '../components/ui/Layout'
import { useAuth } from '../context/authContext'

const adminStats = [
  { label: 'Enrolled students', value: '1,284', delta: '+4.8%', trend: 'up', icon: GraduationCap, tone: 'teal' },
  { label: 'Attendance today', value: '93.6%', delta: '+2.1%', trend: 'up', icon: CalendarCheck, tone: 'blue' },
  { label: 'Students to follow up', value: '24', delta: '6 high priority', trend: 'down', icon: ShieldAlert, tone: 'amber' },
  { label: 'Fees collected', value: 'PKR 2.4M', delta: '78% of term target', trend: 'up', icon: CircleDollarSign, tone: 'green' },
]
const attendance = [62, 74, 69, 83, 78, 93, 88]
const attendanceDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const riskRows = [
  { name: 'Amina Yusuf', grade: 'Grade 8 · Section A', level: 'High', reason: 'Attendance fell to 62%' },
  { name: 'Bilal Ahmed', grade: 'Grade 7 · Section B', level: 'High', reason: 'Attendance and scores declining' },
  { name: 'Maryam Noor', grade: 'Grade 9 · Section A', level: 'Medium', reason: 'Two overdue fee records' },
]
const quickLinks = [
  { to: '/admin/students', label: 'Manage students', icon: GraduationCap, text: 'Review enrollment and student records' },
  { to: '/admin/attendance', label: 'Take attendance', icon: CalendarCheck, text: 'Record today’s class attendance' },
  { to: '/admin/interventions', label: 'Intervention center', icon: ShieldAlert, text: 'Coordinate student follow-ups' },
  { to: '/admin/reports', label: 'View reports', icon: BookOpen, text: 'Explore school performance summaries' },
]
const teacherLinks = [
  { to: '/teacher/attendance', label: 'Take attendance', icon: CalendarCheck, text: 'Record a daily roll call' },
  { to: '/teacher/students', label: 'My students', icon: GraduationCap, text: 'Open your assigned student profiles' },
  { to: '/teacher/interventions', label: 'Follow-up actions', icon: ShieldAlert, text: 'Review and update assigned cases' },
  { to: '/teacher/reports', label: 'Class reports', icon: BookOpen, text: 'Review your class summaries' },
]

function DemoTag() {
  return <span className="inline-flex items-center gap-2 rounded-full bg-saffron-50 px-3 py-1 text-xs font-bold text-saffron-700"><span className="size-2 rounded-full bg-saffron-500" />DEMO DATA</span>
}
function StatCard({ item }) {
  const Icon = item.icon
  const Trend = item.trend === 'up' ? ArrowUpRight : ArrowDownRight
  return <Card className="p-4 sm:p-5"><div className="flex items-start justify-between gap-3"><span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-800"><Icon aria-hidden="true" className="size-5" /></span><span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-xs font-bold text-brand-800"><Trend aria-hidden="true" className="size-3.5" />{item.delta}</span></div><p className="mt-5 text-sm text-ink-muted">{item.label}</p><p className="mt-1 text-2xl font-bold tracking-tight text-brand-900">{item.value}</p></Card>
}
function AttendanceChart() {
  const points = attendance.map((v, i) => `${36 + i * 55},${145 - (v - 50) * 2.1}`).join(' ')
  return <Card><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-lg font-bold text-brand-900">Attendance trend</h2><p className="text-sm text-ink-muted">This week across the school</p></div><span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-bold text-brand-800">93.6% today</span></div><div className="mt-5" role="img" aria-label="Attendance trend over seven days: 62, 74, 69, 83, 78, 93, and 88 percent"><svg viewBox="0 0 420 180" className="h-48 w-full" preserveAspectRatio="none" aria-hidden="true"><line x1="30" y1="40" x2="410" y2="40" stroke="#e8e0d0" strokeDasharray="4 5"/><line x1="30" y1="90" x2="410" y2="90" stroke="#e8e0d0" strokeDasharray="4 5"/><line x1="30" y1="145" x2="410" y2="145" stroke="#e8e0d0" strokeDasharray="4 5"/><polyline points={points} fill="none" stroke="#237070" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>{attendance.map((v,i)=><circle key={attendanceDays[i]} cx={36+i*55} cy={145-(v-50)*2.1} r="4.5" fill="#fff" stroke="#237070" strokeWidth="3"/>)}</svg><div className="flex justify-between px-1 text-xs text-ink-muted">{attendanceDays.map(day=><span key={day}>{day}</span>)}</div></div></Card>
}
function RiskBreakdown() {
  return <Card><div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-brand-900">Risk overview</h2><p className="text-sm text-ink-muted">Students flagged for supportive follow-up</p></div><ShieldAlert aria-hidden="true" className="size-5 text-saffron-600"/></div><div className="mt-5 grid grid-cols-3 gap-2 text-center"><div className="rounded-xl bg-risk-high-bg p-3"><strong className="block text-xl text-risk-high">6</strong><span className="text-xs font-semibold">High</span></div><div className="rounded-xl bg-risk-medium-bg p-3"><strong className="block text-xl text-risk-medium">18</strong><span className="text-xs font-semibold">Medium</span></div><div className="rounded-xl bg-risk-low-bg p-3"><strong className="block text-xl text-risk-low">1,260</strong><span className="text-xs font-semibold">Low</span></div></div><div className="mt-5 space-y-3">{riskRows.map(row=><div key={row.name} className="flex items-center justify-between gap-3 border-t border-paper-edge pt-3"><div className="min-w-0"><p className="truncate font-semibold">{row.name}</p><p className="text-xs text-ink-muted">{row.reason}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${row.level==='High'?'bg-risk-high-bg text-risk-high':'bg-risk-medium-bg text-risk-medium'}`}>{row.level}</span></div>)}</div><Link to="/admin/risk" className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold text-brand-800 hover:text-brand-900">Review risk analysis <ArrowRight aria-hidden="true" className="size-4"/></Link></Card>
}
function Shortcuts({ links }) {
  return <div className="grid gap-3 sm:grid-cols-2">{links.map(({to,label,icon:Icon,text})=><Link key={to} to={to} className="group flex min-h-24 items-center gap-4 rounded-xl border border-paper-edge bg-white p-4 transition hover:border-brand-300 hover:shadow-sm"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-800"><Icon aria-hidden="true" className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-bold text-brand-900">{label}</span><span className="block text-sm text-ink-muted">{text}</span></span><ArrowRight aria-hidden="true" className="size-4 shrink-0 text-brand-700 transition group-hover:translate-x-1"/></Link>)}</div>
}
function Dashboard({ teacher = false }) {
  const { profile } = useAuth()
  const name = profile?.full_name?.split(' ')[0] || (teacher ? 'Teacher' : 'Admin')
  return <><PageHeader title={`Good morning, ${name}`} description={`${profile?.school?.name || 'Green Valley School'} · ${teacher ? 'Teacher workspace' : 'School overview'}`} actions={<DemoTag/>}/><div className="mb-5 rounded-xl border border-saffron-200 bg-saffron-50 px-4 py-3 text-sm text-saffron-700"><strong>Demo preview:</strong> The figures and student examples on this dashboard are illustrative and are not live school data.</div><section aria-label="Key school metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{(teacher ? adminStats.map((s,i)=>({...s,value:['3','94.2%','4','12'][i],label:['Assigned classes','Attendance today','Students to check in','Assessments this week'][i]})) : adminStats).map(item=><StatCard key={item.label} item={item}/>)}</section><section className="mt-5 grid gap-5 xl:grid-cols-[1.2fr_0.8fr]"><AttendanceChart/><RiskBreakdown/></section><section className="mt-5"><div className="mb-3 flex items-end justify-between gap-3"><div><h2 className="text-xl font-bold text-brand-900">{teacher?'Your next steps':'Quick actions'}</h2><p className="text-sm text-ink-muted">Jump into a task and keep student support moving.</p></div><span className="hidden items-center gap-2 text-sm text-ink-muted sm:inline-flex"><Users aria-hidden="true" className="size-4"/>School team</span></div><Shortcuts links={teacher?teacherLinks:quickLinks}/></section><p className="mt-5 rounded-xl border border-dashed border-paper-edge bg-white/60 p-4 text-sm text-ink-muted"><strong>About these indicators:</strong> Risk figures are example values for this demo. The product’s risk analysis is a transparent rule-based baseline—not a validated prediction of a student’s future.</p></>
}
export function AdminDashboard(){return <Dashboard/>}
export function TeacherDashboard(){return <Dashboard teacher/>}
