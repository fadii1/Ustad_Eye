import { Link } from 'react-router-dom'
import { Logo } from '../components/Brand'
import './landing.css'

// Fictional sample rows: they show the register's shape, not real students.
const SAMPLE = [
  { name: 'Ayesha R.', cls: '8 B', att: '61%', avg: '48', level: 'high', label: 'High', reason: 'Absent 9 of the last 20 days; fees two months overdue.' },
  { name: 'Bilal K.', cls: '8 B', att: '78%', avg: '52', level: 'medium', label: 'Medium', reason: 'Test average fell below 55 this term.' },
  { name: 'Hina S.', cls: '7 A', att: '93%', avg: '71', level: 'low', label: 'Low', reason: 'Attendance and scores steady; fees paid.' },
  { name: 'Usman T.', cls: '7 A', att: '3 days', avg: 'n/a', level: 'limited', label: 'Not enough data', reason: 'Joined this week. Shown as provisional, not low.' },
]

const SIGNALS = [
  { title: 'Attendance', text: 'Marked daily by the class teacher. Late counts as present; excused days leave the percentage alone.' },
  { title: 'Scores', text: 'Quizzes and tests, entered one by one or for the whole class, averaged per student.' },
  { title: 'Fees', text: 'Paid, pending and overdue, worked out from amounts and due dates as time passes.' },
]

const MODULES = [
  ['Accounts, roles and sign in', 'Ready'],
  ['Students and classes', 'Ready'],
  ['Attendance, scores and fees', 'Ready'],
  ['Risk analysis with reasons', 'Ready'],
  ['Dashboards', 'Ready'],
  ['Interventions and follow up', 'Partial'],
  ['Reports', 'Partial'],
]

export default function LandingPage() {
  return (
    <div className="le">
      <div className="le-wrap">
        <header className="le-nav">
          <Link to="/" aria-label="Early Bell home" className="le-link" style={{ textDecoration: 'none' }}>
            <Logo tone="light" />
          </Link>
          <Link to="/login" className="le-btn">Sign in</Link>
        </header>

        <main>
          <section className="le-hero" aria-labelledby="le-title">
            <div>
              <h1 id="le-title">See who is slipping before they leave.</h1>
              <p className="le-lede">Attendance, scores and fees read together, with a reason for every flag.</p>
              <div className="le-actions">
                <Link to="/login" className="le-btn le-btn--primary">Sign in to your school</Link>
                <Link to="/signup" className="le-btn">Register your school</Link>
              </div>
            </div>

            <figure className="le-sheet">
              <div className="le-sheet-head">
                <h2>Risk register, class 7 and 8</h2>
                <span className="le-caption">Sample rows</span>
              </div>
              <table className="le-table">
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col" className="le-num le-hide-sm">Class</th>
                    <th scope="col" className="le-num">Attend.</th>
                    <th scope="col" className="le-num le-hide-sm">Avg</th>
                    <th scope="col">Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE.map((r) => (
                    <tr key={r.name} className={r.level === 'high' ? 'le-row--point' : undefined}>
                      <td>
                        <span className="le-name">{r.name}</span>
                        <br />
                        <span className="le-reason">{r.reason}</span>
                      </td>
                      <td className="le-num le-hide-sm">{r.cls}</td>
                      <td className="le-num">{r.att}</td>
                      <td className="le-num le-hide-sm">{r.avg}</td>
                      <td className={`le-level le-level--${r.level}`}>{r.label}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <figcaption className="le-caption" style={{ marginTop: '0.75rem' }}>
                Fictional students. Every flag in the app carries its reason like these.
              </figcaption>
            </figure>
          </section>
        </main>
      </div>

      <section id="how" className="le-section">
        <div className="le-wrap">
          <h2>Three records teachers already keep.</h2>
          <div className="le-signals">
            {SIGNALS.map((s) => (
              <div key={s.title} className="le-signal">
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="le-band">
        <div className="le-wrap le-band-grid">
          <h2>What the score does not claim.</h2>
          <ol>
            <li>It is a transparent baseline, not a trained model, and states no accuracy.</li>
            <li>A student with too little data is marked provisional, never quietly low.</li>
            <li>It points a teacher to a conversation. It decides nothing about a child.</li>
          </ol>
        </div>
      </section>

      <section className="le-section">
        <div className="le-wrap">
          <h2>What is ready today.</h2>
          <table className="le-table le-modules">
            <thead>
              <tr>
                <th scope="col">Part</th>
                <th scope="col" className="le-num">State</th>
              </tr>
            </thead>
            <tbody>
              {MODULES.map(([part, state]) => (
                <tr key={part}>
                  <td className="le-name">{part}</td>
                  <td className={`le-num ${state === 'Ready' ? 'le-state--done' : 'le-state--next'}`}>{state}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="le-wrap le-foot">
        <Logo tone="light" />
        <nav aria-label="Footer" className="le-foot-links">
          <Link to="/login" className="le-link">Staff sign in</Link>
          <Link to="/signup" className="le-link">Register a school</Link>
          <Link to="/forgot-password" className="le-link">Reset your password</Link>
        </nav>
      </footer>
    </div>
  )
}
