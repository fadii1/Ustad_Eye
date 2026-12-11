"""Builds the project report PDF. Run: python docs/report/build_report.py docs/Early-Bell-Project-Report.pdf (needs reportlab; Windows fonts)."""
import sys
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate, CondPageBreak, Frame, KeepTogether, NextPageTemplate, PageBreak, PageTemplate,
    Paragraph, Spacer, Table, TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents

OUT = sys.argv[1]
F = "C:/Windows/Fonts/"
pdfmetrics.registerFont(TTFont("Body", F + "segoeui.ttf"))
pdfmetrics.registerFont(TTFont("Body-B", F + "segoeuib.ttf"))
pdfmetrics.registerFont(TTFont("Head", F + "georgiab.ttf"))
pdfmetrics.registerFont(TTFont("Serif", F + "georgia.ttf"))
pdfmetrics.registerFont(TTFont("Mono", F + "consola.ttf"))
pdfmetrics.registerFontFamily("Body", normal="Body", bold="Body-B", italic="Body", boldItalic="Body-B")

NAVY = colors.HexColor("#0b1f3a")
NAVY2 = colors.HexColor("#1d3a63")
SAFFRON = colors.HexColor("#b4531a")
PAPER = colors.HexColor("#f4efe5")
RULE = colors.HexColor("#d9d2c3")
MUTED = colors.HexColor("#5b6472")
HIGH = colors.HexColor("#a02020")
MED = colors.HexColor("#9a6400")
LOW = colors.HexColor("#2f6b3a")

body = ParagraphStyle("body", fontName="Body", fontSize=10.2, leading=15, textColor=colors.HexColor("#1a1f29"), spaceAfter=6)
small = ParagraphStyle("small", parent=body, fontSize=8.8, leading=12, textColor=MUTED)
h1 = ParagraphStyle("h1", fontName="Head", fontSize=21, leading=26, textColor=NAVY, spaceBefore=4, spaceAfter=10)
h2 = ParagraphStyle("h2", fontName="Head", fontSize=14, leading=19, textColor=NAVY, spaceBefore=12, spaceAfter=5)
h3 = ParagraphStyle("h3", fontName="Body-B", fontSize=11, leading=15, textColor=NAVY2, spaceBefore=8, spaceAfter=3)
bullet = ParagraphStyle("bullet", parent=body, leftIndent=14, bulletIndent=3, spaceAfter=3)
cell = ParagraphStyle("cell", parent=body, fontSize=9, leading=12.5, spaceAfter=0)
cellb = ParagraphStyle("cellb", parent=cell, fontName="Body-B", textColor=NAVY)
code = ParagraphStyle("code", fontName="Mono", fontSize=8.6, leading=12, textColor=NAVY, backColor=PAPER,
                      borderPadding=(6, 8, 6, 8), spaceBefore=4, spaceAfter=10)
q_style = ParagraphStyle("q", parent=body, fontName="Body-B", textColor=NAVY, spaceAfter=2, spaceBefore=6)
a_style = ParagraphStyle("a", parent=body, leftIndent=12)
callout = ParagraphStyle("callout", parent=body, backColor=colors.HexColor("#eef2f8"), borderPadding=(7, 9, 7, 9),
                         borderColor=NAVY2, borderWidth=0, spaceBefore=6, spaceAfter=12)

story = []
P = lambda t, s=body: story.append(Paragraph(t, s))


def H1(t):
    story.append(CondPageBreak(70 * mm))
    p = Paragraph(t, h1)
    p._toc = (0, t)
    story.append(p)


def H2(t):
    story.append(CondPageBreak(35 * mm))
    p = Paragraph(t, h2)
    p._toc = (1, t)
    story.append(p)


def H3(t):
    P(t, h3)


def BL(items):
    for i in items:
        story.append(Paragraph(i, bullet, bulletText="\u2022"))
    story.append(Spacer(1, 4))


def TBL(rows, widths, header=True):
    data = [[Paragraph(str(c), cellb if (header and r == 0) else cell) for c in row] for r, row in enumerate(rows)]
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    style = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5),
    ]
    if header:
        style += [("LINEBELOW", (0, 0), (-1, 0), 1.4, NAVY), ("BACKGROUND", (0, 0), (-1, 0), PAPER)]
    t.setStyle(TableStyle(style))
    story.append(t)
    story.append(Spacer(1, 10))


def CODE(t):
    story.append(Paragraph(t.replace(" ", "&nbsp;").replace("\n", "<br/>"), code))


class Doc(BaseDocTemplate):
    def afterFlowable(self, f):
        if hasattr(f, "_toc"):
            level, text = f._toc
            key = f"h{id(f)}"
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(text, key, level=level, closed=level > 0)
            self.notify("TOCEntry", (level, text, self.page, key))


def page_deco(c, d):
    c.saveState()
    c.setStrokeColor(NAVY); c.setLineWidth(1.2)
    c.line(20 * mm, A4[1] - 15 * mm, A4[0] - 20 * mm, A4[1] - 15 * mm)
    c.setFont("Body", 8); c.setFillColor(MUTED)
    c.drawString(20 * mm, A4[1] - 12.5 * mm, "Early Bell: Dropout Risk Early Warning System")
    c.drawRightString(A4[0] - 20 * mm, A4[1] - 12.5 * mm, "Project report")
    c.drawRightString(A4[0] - 20 * mm, 12 * mm, f"Page {d.page}")
    c.restoreState()


def cover(c, d):
    c.saveState()
    c.setFillColor(NAVY); c.rect(0, 0, A4[0], A4[1], fill=1, stroke=0)
    # bell mark
    x, y = 25 * mm, A4[1] - 60 * mm
    c.setStrokeColor(colors.white); c.setLineWidth(3)
    p = c.beginPath(); p.moveTo(x, y); p.curveTo(x, y + 26, x + 8, y + 34, x + 16, y + 34)
    p.curveTo(x + 24, y + 34, x + 32, y + 26, x + 32, y); p.lineTo(x + 36, y - 6); p.lineTo(x - 4, y - 6); p.close()
    c.drawPath(p, stroke=1, fill=0)
    c.setFillColor(SAFFRON); c.circle(x + 16, y - 11, 4, fill=1, stroke=0)
    c.setFillColor(colors.white); c.setFont("Head", 40)
    c.drawString(25 * mm, A4[1] - 100 * mm, "Early")
    c.setFillColor(colors.HexColor("#e9954f")); c.drawString(25 * mm + c.stringWidth("Early ", "Head", 40), A4[1] - 100 * mm, "Bell")
    c.setFillColor(colors.white); c.setFont("Serif", 17)
    c.drawString(25 * mm, A4[1] - 115 * mm, "AI-Based Dropout Risk Early Warning System for Schools")
    c.setStrokeColor(SAFFRON); c.setLineWidth(2); c.line(25 * mm, A4[1] - 125 * mm, 95 * mm, A4[1] - 125 * mm)
    c.setFont("Body", 11.5); c.setFillColor(colors.HexColor("#c9d3e3"))
    lines = ["Project report and viva guide", "",
             "Problem statement, objectives, architecture, the seven modules,",
             "database and security design, the risk model, testing,",
             "deployment, limitations, and viva questions with answers."]
    for i, line in enumerate(lines):
        c.drawString(25 * mm, A4[1] - 140 * mm - i * 16, line)
    c.setFont("Body", 9.5); c.setFillColor(colors.HexColor("#9fb0c8"))
    c.drawString(25 * mm, 30 * mm, "Formerly Ustaad's Eye  |  React, FastAPI, Supabase (PostgreSQL)  |  December 2026")
    c.restoreState()


W = A4[0] - 40 * mm
doc = Doc(OUT, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=22 * mm, bottomMargin=20 * mm,
          title="Early Bell: Project Report", author="Early Bell project team",
          subject="Dropout risk early warning system")
frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="f")
doc.addPageTemplates([PageTemplate(id="cover", frames=[frame], onPage=cover),
                      PageTemplate(id="main", frames=[frame], onPage=page_deco)])

story.append(NextPageTemplate("main"))
story.append(PageBreak())

# ---------------------------------------------------------------- contents
P("Contents", h1)
toc = TableOfContents()
toc.levelStyles = [
    ParagraphStyle("t0", fontName="Body-B", fontSize=10.5, leading=17, textColor=NAVY, leftIndent=0),
    ParagraphStyle("t1", fontName="Body", fontSize=9.5, leading=14, textColor=colors.HexColor("#333"), leftIndent=14),
]
story.append(toc)
story.append(PageBreak())

# ---------------------------------------------------------------- 1
H1("1. Introduction and abstract")
P("<b>Early Bell</b> is a web application that helps a school notice students who may be at risk of dropping out, "
  "early enough for a teacher to have a supportive conversation. It brings together three records that schools "
  "already keep, <b>attendance</b>, <b>quiz and test scores</b>, and <b>fee payments</b>, and turns them into a "
  "Low, Medium or High risk level with a plain-language reason for every flag.")
P("The system has two kinds of users. An <b>administrator</b> sets up the school, its classes, teachers and students, "
  "and sees every report. A <b>teacher</b> works only with the classes they teach: marking attendance, entering scores "
  "and fees, reviewing at-risk students and recording follow-up actions.")
P("The risk score is produced by a <b>transparent rule-based baseline</b>. It is deliberately not presented as a "
  "trained machine-learning model with an accuracy figure, because no labelled dropout history exists yet. A full "
  "machine-learning training pipeline is built in and switches on only when enough real outcomes are available.")
P("Abstract in one paragraph", h3)
P("Student dropout is usually preceded by visible signals: falling attendance, declining marks and unpaid fees. "
  "These signals sit in separate registers and are rarely read together. Early Bell centralises them in a secure, "
  "multi-school web application, computes a weighted and explainable risk level per student, and gives staff a "
  "follow-up queue, dashboards and reports. Security is enforced inside the database with Row Level Security, so a "
  "teacher can never read another class or another school's data even if the API had a bug.", callout)

# ---------------------------------------------------------------- 2
H1("2. Problem statement")
P("In many schools, and especially in low-resource settings, students leave without anyone noticing in time. The "
  "warning signs exist but are scattered:")
BL([
    "Attendance is kept in a paper or class register, so a drop from 90% to 60% over a few weeks is not visible to anyone except the class teacher, and often not even to them.",
    "Marks are recorded per subject and per teacher, so nobody sees that a student is failing several subjects at once.",
    "Fee records are kept by the accounts office, separate from academic records, even though repeated unpaid months often signal financial stress at home.",
    "When a student finally stops coming, the school learns about it after the fact, when it is too late to help.",
])
P("<b>Problem:</b> schools lack a single, simple and secure system that combines attendance, academic and fee data, "
  "flags students at risk early, explains why, and helps staff follow up, without making opaque or unfair automated "
  "decisions about children.", callout)

# ---------------------------------------------------------------- 3
H1("3. Objectives and scope")
H2("3.1 Objectives")
BL([
    "Digitise daily attendance, quiz and test scores, and monthly fees in one place.",
    "Compute a risk level (Low, Medium, High) for every active student from these records.",
    "Explain every risk level in plain language, so staff understand and can question it.",
    "Never treat missing data as good news: students with too little data are marked provisional.",
    "Give teachers and administrators a follow-up queue, dashboards and exportable reports.",
    "Keep student data secure: role-based access, per-school and per-class isolation inside the database.",
    "Be ready to switch to a trained machine-learning model when real dropout outcomes are available, and only then.",
])
H2("3.2 Scope")
TBL([
    ["In scope", "Out of scope (for now)"],
    ["Multi-school web app with administrator and teacher roles", "Parent or student logins"],
    ["Attendance, scores, fees, CSV and Excel import", "SMS or WhatsApp sending (the app drafts the message only)"],
    ["Explainable baseline risk engine and training pipeline", "A trained model claiming accuracy without real data"],
    ["Dashboard, intervention queue, reports with CSV export", "Timetable, exams scheduling, payroll"],
], [W / 2, W / 2])
H2("3.3 Users and what they can do")
TBL([
    ["Action", "Administrator", "Teacher"],
    ["Register a school, manage teachers", "Yes", "No"],
    ["Create classes, assign teachers", "Yes", "Chooses own classes only"],
    ["Add, edit, import students", "Yes", "Read only (own classes)"],
    ["Mark attendance, enter scores and fees", "Yes, all classes", "Yes, own classes"],
    ["Delete academic records", "Yes", "No"],
    ["Recalculate risk, record follow-up actions", "Yes", "Yes, own classes"],
    ["Reports and CSV export", "Whole school", "Own classes"],
], [W * 0.46, W * 0.27, W * 0.27])

# ---------------------------------------------------------------- 4
H1("4. System architecture")
P("Early Bell is a classic three-tier web application. Each tier has one job.")
arch = Table([
    [Paragraph("<b>Browser</b><br/>React 19 single-page app built with Vite, styled with Tailwind CSS 4. "
               "Signs in with Supabase Auth and calls the API with the user's token.", cell)],
    [Paragraph("\u2193  HTTPS, JSON, <font name='Mono'>Authorization: Bearer &lt;JWT&gt;</font>", small)],
    [Paragraph("<b>API server</b><br/>FastAPI (Python). Verifies the token, checks the role, validates input with "
               "Pydantic, runs business rules and the risk engine (<font name='Mono'>ustaad_ml</font> package).", cell)],
    [Paragraph("\u2193  PostgREST requests made <b>as the signed-in user</b>", small)],
    [Paragraph("<b>Database and auth</b><br/>Supabase: PostgreSQL with Row Level Security, Supabase Auth for "
               "accounts and passwords, PostgREST as the data API.", cell)],
], colWidths=[W * 0.8])
arch.setStyle(TableStyle([
    ("BOX", (0, 0), (0, 0), 1, NAVY), ("BOX", (0, 2), (0, 2), 1, NAVY), ("BOX", (0, 4), (0, 4), 1, NAVY),
    ("BACKGROUND", (0, 0), (0, 0), PAPER), ("BACKGROUND", (0, 2), (0, 2), PAPER), ("BACKGROUND", (0, 4), (0, 4), PAPER),
    ("ALIGN", (0, 1), (0, 1), "CENTER"), ("ALIGN", (0, 3), (0, 3), "CENTER"),
    ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7), ("LEFTPADDING", (0, 0), (-1, -1), 10),
]))
arch.hAlign = "CENTER"
story.append(arch)
story.append(Spacer(1, 12))
H2("4.1 Technology stack and why")
TBL([
    ["Layer", "Technology", "Why it was chosen"],
    ["Frontend", "React 19, Vite 8, Tailwind CSS 4, React Router 7", "Fast single-page app, component reuse, quick builds, consistent design tokens."],
    ["Data fetching", "TanStack React Query 5", "Caching, loading and error states, automatic refresh after a change."],
    ["Forms", "react-hook-form with zod", "Client-side validation with clear messages before anything is sent."],
    ["Spreadsheets", "SheetJS (xlsx 0.20.3)", "Reads CSV and Excel files in the browser for bulk import."],
    ["API", "FastAPI, Pydantic 2, Uvicorn", "Typed request and response models, automatic OpenAPI docs, high performance."],
    ["Database", "PostgreSQL on Supabase", "Relational data, constraints, triggers, views, and Row Level Security."],
    ["Auth", "Supabase Auth (JWT)", "Proven password handling, password reset, invites; no passwords stored by us."],
    ["Risk engine", "Python package ustaad_ml; scikit-learn for training", "Same feature code for training and live use; models are swappable."],
    ["Testing", "pytest, embedded PostgreSQL, Vitest, Testing Library", "Real migrations and real RLS tested without a cloud account."],
], [W * 0.16, W * 0.32, W * 0.52])
H2("4.2 Folder structure")
CODE("supabase/migrations/   database schema, RLS policies, functions (applied in order)\n"
     "backend/app/           FastAPI: api (routes), schemas, services, core (security, config)\n"
     "backend/tests/         unit, database (RLS) and integration tests\n"
     "backend/scripts/       first admin, sample data seeding and removal\n"
     "ml/ustaad_ml/          features, baseline engine, trained-model adapter, training\n"
     "frontend/src/          pages, components, hooks, api clients, lib helpers\n"
     "docs/                  plan, module notes, screenshots, this report")

# ---------------------------------------------------------------- 5 modules
H1("5. The seven modules")
P("The project was planned as seven modules. Each module below lists its purpose, what it does and how it works.")

modules = [
    ("Module 1: Foundation and authentication",
     "Let the right people in, keep everyone else out, and know who is who.",
     ["Sign in, sign out, forgot password, set a new password after an invite or temporary password.",
      "School registration: a new school and its first administrator are created together.",
      "Administrators create, deactivate and reactivate teacher accounts and reset passwords.",
      "Two roles, admin and teacher, enforced in the database, the API and the page routes."],
     "Supabase Auth issues a signed JWT. The API verifies the signature and expiry, then reads the user's role and "
     "school from the <font name='Mono'>profiles</font> table, never from editable token metadata. A deactivated "
     "teacher is banned in Supabase Auth and also blocked on their next request."),
    ("Module 2: Student and class management",
     "Keep an accurate list of classes, sections and students.",
     ["Create, edit and delete classes and sections per academic year.",
      "Assign teachers to classes; teachers can also choose the classes they teach.",
      "Add, edit, search and filter students; change status (active, dropped out, transferred, graduated).",
      "Bulk import students and classes from CSV or Excel with column checks and per-row errors."],
     "Students belong to one school and at most one class. A teacher can read a student only if they teach that "
     "student's class, which the database checks with the function <font name='Mono'>app.can_access_student()</font>."),
    ("Module 3: Academic data (attendance, scores, fees)",
     "Record the three signals that the risk engine reads.",
     ["Daily attendance per class with one tap per student: present, absent, late or excused.",
      "Quiz and test scores: single entry, whole-class entry and file import.",
      "Monthly fees: generate a month for a class, record partial or full payments.",
      "Every record shows who recorded it and when."],
     "Late counts as present; excused days are left out of the percentage. Fee status is not typed by hand: it is "
     "derived from amount paid, amount due and due date, and read through the view "
     "<font name='Mono'>fee_records_current</font>, so a fee becomes overdue automatically as days pass."),
    ("Module 4: AI risk prediction",
     "Turn the records into a risk level with reasons.",
     ["Low, Medium or High per student, with a score from 0 to 1.",
      "A plain-language explanation for every factor.",
      "Limited data is shown as provisional, never as a confident Low.",
      "Recalculate one student or all visible students; history is kept."],
     "Explained in detail in section 7."),
    ("Module 5: Dashboards",
     "Show the state of the school at a glance.",
     ["Live counts of active students and classes.",
      "Risk summary: High, Medium, Low and not yet analysed.",
      "A list of the highest-risk students with links to their profiles."],
     "The dashboard reads the same API as the other pages; it shows no invented or illustrative figures."),
    ("Module 6: Interventions",
     "Make sure a flag leads to a human conversation.",
     ["A follow-up queue of every High and Medium student, High first, then by score.",
      "For each case: the reasons, a suggested next step, and a guardian message draft.",
      "Staff mark a case Acknowledged, Resolved or Dismissed, or reopen it; every staff member sees the same status."],
     "One case per risk prediction is stored in the <font name='Mono'>interventions</font> table. A newer "
     "prediction starts a new, open case. The message is a draft only, to be sent through the school's approved channel."),
    ("Module 7: Reports",
     "Give summaries that can be shared and archived.",
     ["Class overview: students, attendance (15 days), average score (60 days) and risk counts per class.",
      "Student support list: every active student, highest risk first, with the figures behind the flag.",
      "Fee collection for a chosen month: due, collected, outstanding and collection rate per class.",
      "Filter any report and export the visible rows as CSV."],
     "Reports are built from live risk and fee data. Student-level reports carry a reminder to share them only with authorised staff."),
]
for title, purpose, does, how in modules:
    block = [Paragraph(title, h2), Paragraph(f"<b>Purpose:</b> {purpose}", body), Paragraph("<b>What it does</b>", h3)]
    for d in does:
        block.append(Paragraph(d, bullet, bulletText="\u2022"))
    block += [Paragraph("<b>How it works</b>", h3), Paragraph(how, body)]
    story.append(KeepTogether(block))

# ---------------------------------------------------------------- 6 database & security
H1("6. Database design and security")
H2("6.1 Main tables and views")
TBL([
    ["Table or view", "Holds"],
    ["schools", "Each registered school; name, unique code, demo flag."],
    ["profiles", "One row per user: school, role (admin or teacher), active flag."],
    ["classes, class_teachers", "Classes and sections per academic year; which teacher teaches which class."],
    ["students", "Personal and guardian details, class, enrolment status."],
    ["attendance_records", "One row per student per day: present, absent, late or excused."],
    ["academic_records", "Quiz and test scores with maximum marks and date."],
    ["fee_records, fee_records_current", "Monthly fees; the view derives paid, pending or overdue for today."],
    ["ml_models", "The registry of risk models: version, type, thresholds, metrics, active flag."],
    ["risk_predictions", "Every risk result with score, level, features and explanation (history kept)."],
    ["latest_risk_predictions, student_risk_overview", "Views that give the newest result per student for lists and dashboards."],
    ["interventions", "Follow-up status per prediction, who recorded it and when."],
], [W * 0.38, W * 0.62])
H2("6.2 Security model")
BL([
    "<b>Row Level Security (RLS)</b> is enabled on every table. The API talks to the database <i>as the signed-in user</i>, so PostgreSQL itself decides which rows that user may see or change.",
    "<b>School isolation:</b> every policy checks <font name='Mono'>school_id = app.user_school_id()</font>. One school can never read another.",
    "<b>Class isolation:</b> teachers pass <font name='Mono'>app.can_access_student()</font> only for students in classes they teach.",
    "<b>Recorder stamping:</b> insert and update policies require <font name='Mono'>recorded_by = auth.uid()</font>, so nobody can record data in someone else's name.",
    "<b>Triggers</b> check cross-school integrity even for the service role, for example a fee cannot be stamped by a user of another school.",
    "<b>Least privilege:</b> the browser holds only the public anon key; the service-role key lives only on the server.",
    "<b>Input validation</b> at the trust boundary with Pydantic (unknown fields rejected) and in the database with check constraints.",
    "<b>No secrets in logs</b>; responses use <font name='Mono'>Cache-Control: no-store</font>; API docs are off in production.",
    "Temporary passwords are shown once and never stored.",
])

# ---------------------------------------------------------------- 7 risk model
H1("7. How the risk model works")
P("The engine runs in two steps: first it turns raw records into <b>features</b>, then it turns features into a "
  "<b>score, level and reasons</b>. The same feature code is used for live scoring and for training, which avoids "
  "training/serving mismatch.")
H2("7.1 Step 1: features")
TBL([
    ["Signal", "Feature", "Window"],
    ["Attendance", "Attendance % (late = present, excused ignored)", "Last 15 days"],
    ["Attendance", "Change versus the previous 15 days", "Days 16 to 30 back"],
    ["Attendance", "Current absence streak (school days in a row)", "Up to today"],
    ["Scores", "Average percentage of quizzes and tests", "Last 60 days"],
    ["Scores", "Trend (percentage points per 30 days, least-squares slope)", "Last 60 days"],
    ["Scores", "Number of scores below 40%", "Last 60 days"],
    ["Fees", "Months overdue; consecutive unpaid months; outstanding ratio", "Last 6 months"],
], [W * 0.17, W * 0.58, W * 0.25])
P("Only records on or before the calculation date are used, so a future record can never leak into a past result.")
H2("7.2 Step 2: scoring")
P("Each signal gets its own risk between 0 and 1, then a weighted average is taken:")
CODE("score = (0.4 x attendance_risk + 0.4 x academic_risk + 0.2 x fee_risk) / weights_present\n\n"
     "High    score >= 0.80\n"
     "Medium  0.35 <= score < 0.80\n"
     "Low     score < 0.35")
P("If a signal has no data, its weight is left out of the average and a 'missing' reason is added, so the result is "
  "based only on what is known and is marked <b>provisional</b>.")
H3("Severe signals force High")
P("Any one of these makes the level High even if the weighted score is lower, because each on its own is a strong warning:")
BL(["Attendance below 60% in the last 15 days.", "Five or more school days absent in a row.",
    "Average score below 40%.", "Three or more fee months overdue in the last six months."])
H2("7.3 Worked example")
P("A real run of the engine for one student (computed with the project's own code):")
TBL([
    ["Signal", "Facts", "Signal risk", "Weight", "Weighted"],
    ["Attendance", "73% in the last 15 days, down 18 points from 91%", "0.95", "0.4", "0.38"],
    ["Scores", "Average 52% over 60 days", "0.55", "0.4", "0.22"],
    ["Fees", "1 month overdue; 50% of billed fees unpaid", "0.55", "0.2", "0.11"],
    ["Total", "", "", "1.0", "<b>0.71: Medium</b>"],
], [W * 0.15, W * 0.40, W * 0.15, W * 0.12, W * 0.18])
P("No severe signal applies (attendance is above 60%, average above 40%, only one month overdue), so the level comes "
  "from the score: 0.71 is between 0.35 and 0.80, which is Medium. The reasons shown to staff are: 'Attendance is 73% "
  "over the last 15 days', 'Attendance fell by 18 percentage points from the previous 15 days', 'The average quiz/test "
  "score is 52% over the last 60 days', '1 fee month(s) are overdue in the last 6 months' and '50% of the fees billed "
  "in the last 6 months is still unpaid'.")
H2("7.4 Why a baseline and not a trained model")
BL([
    "Training a real model needs historical students whose outcome is known (left school or not). That data does not exist yet.",
    "A model trained on invented data would produce confident but meaningless predictions about real children.",
    "So the app uses expert-set weights and thresholds, shows every reason, and makes no accuracy claim.",
    "The database forbids registering a baseline with accuracy metrics, and forbids activating a model trained on synthetic data.",
])
H2("7.5 The machine-learning pipeline (ready for real data)")
BL([
    "Input: one row per student snapshot with the 12 features and a label <font name='Mono'>dropped_out</font> (0 or 1).",
    "Guardrails: at least 300 snapshots, at least 30 dropouts and 30 non-dropouts, valid dates.",
    "Candidates: logistic regression and gradient boosting with calibrated probabilities.",
    "Evaluation: a <b>time-based holdout</b> (the newest 25% of snapshots) to avoid leakage; ROC-AUC, average precision, Brier score, precision and recall are stored on a model card.",
    "The trained model is never activated automatically; an administrator decides after reviewing the held-out metrics.",
])
P("A pipeline test on 1,500 generated rows gave ROC-AUC 0.66 and caught no dropouts at the 0.5 cut-off. This is "
  "expected for random synthetic data and is exactly why such a model is labelled 'pipeline test only' and cannot be used.", small)

# ---------------------------------------------------------------- 8 flow
H1("8. End-to-end workflow")
steps = [
    ("1. Set up", "The administrator registers the school, adds classes, imports students and creates teacher accounts."),
    ("2. Record", "Teachers choose their classes, mark attendance daily, and enter scores and fees."),
    ("3. Calculate", "Staff press Recalculate (or a scheduled job runs); the engine reads each student's records and stores a prediction with reasons."),
    ("4. See", "The dashboard and Dropout risk page show counts and the highest-risk students."),
    ("5. Act", "The Interventions queue lists High and Medium students; a teacher reviews the reasons, talks to the student and family, and marks the case."),
    ("6. Review", "Reports summarise classes, students and fees and can be exported as CSV."),
]
TBL([["Step", "What happens"]] + [[a, b] for a, b in steps], [W * 0.18, W * 0.82])
H2("8.1 What happens when a teacher saves attendance")
BL([
    "The browser sends <font name='Mono'>PUT /api/v1/attendance</font> with the class, date and each student's status, plus the user's JWT.",
    "FastAPI verifies the token and role, and Pydantic validates the body (valid statuses, date not in the future).",
    "The service upserts one row per student per day, stamped with the teacher's id.",
    "PostgreSQL RLS checks that the teacher teaches every student in the request; otherwise the write is refused.",
    "React Query refreshes the roll, and the next risk calculation uses the new days.",
])

# ---------------------------------------------------------------- 9 API
H1("9. API summary")
P("All endpoints are under <font name='Mono'>/api/v1</font>, require a valid token (except registration and health) and return JSON.")
TBL([
    ["Area", "Endpoints"],
    ["Auth", "GET /auth/me, POST /auth/register-school, POST /auth/me/password-changed"],
    ["Teachers", "GET, POST /teachers; GET, PATCH /teachers/{id}; POST /teachers/{id}/password-reset; GET, PUT /teachers/{id}/classes"],
    ["Classes", "GET, POST /classes; GET, PATCH, DELETE /classes/{id}; GET /classes/{id}/students; PUT /classes/{id}/teachers; GET /classes/options; POST, DELETE /classes/{id}/join"],
    ["Students", "GET, POST /students; GET, PATCH, DELETE /students/{id}; PATCH /students/{id}/class and /status; GET /students/{id}/overview, /attendance, /academic-records, /fees"],
    ["Attendance", "GET, PUT /attendance; PATCH, DELETE /attendance/{id}"],
    ["Scores", "GET, POST /academic-records; POST /academic-records/bulk; PATCH, DELETE /academic-records/{id}"],
    ["Fees", "GET, POST /fees; POST /fees/bulk; GET, PATCH, DELETE /fees/{id}"],
    ["Risk", "GET /risk/model, /risk/summary, /risk/students, /risk/students/{id}; POST /risk/students/{id}/recalculate, /risk/recalculate"],
    ["Interventions", "GET /interventions; PUT /interventions"],
], [W * 0.17, W * 0.83])

# ---------------------------------------------------------------- 10 testing
H1("10. Testing and quality")
TBL([
    ["Suite", "What it checks", "Result"],
    ["Frontend (Vitest)", "Pages, forms, imports, reports, helpers", "213 passed"],
    ["Backend unit and database", "Schemas, security, every RLS rule as each role on a real PostgreSQL", "247 passed"],
    ["Backend integration", "Full API against PostgREST", "Runs when the PostgREST binary is installed"],
    ["ML package", "Feature windows, baseline rules, training guardrails", "21 passed"],
], [W * 0.27, W * 0.53, W * 0.20])
P("Database tests start an embedded PostgreSQL, apply the real migrations on top of a small Supabase stand-in, and "
  "act as each user to prove, for example, that a teacher cannot read another class or another school.")
P("A security pass also checked: requests without a token, with a forged token or with <font name='Mono'>alg: none</font> "
  "are rejected; a foreign website origin is refused by CORS; dependency audits (pip-audit, npm audit) are clean.")

# ---------------------------------------------------------------- 11 deployment
H1("11. Deployment")
TBL([
    ["Part", "Where", "Key settings"],
    ["Frontend", "Vercel (root directory: frontend)", "VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_BASE_URL; vercel.json rewrites routes to index.html"],
    ["Backend", "Render or Railway (root directory: backend)", "Start: uvicorn app.main:create_app --factory; ENVIRONMENT=production, CORS_ORIGINS and FRONTEND_URL set to the Vercel URL, Supabase keys"],
    ["Database", "Supabase", "Run migrations in order; add the Vercel URL to Auth redirect URLs"],
], [W * 0.15, W * 0.30, W * 0.55])

# ---------------------------------------------------------------- 12 limits
H1("12. Limitations and future work")
H2("12.1 Limitations")
BL([
    "The risk engine is a rule-based baseline; its weights are expert judgement, not learned from outcomes.",
    "Risk is a prompt for human review only. It must not be the sole reason for any decision about a child.",
    "A 15-day attendance window reacts quickly but can also be moved by a few days of illness or holidays.",
    "Guardian messages are drafted, not sent.",
    "School sign-up has no rate limit; it is switched off by default and should stay off unless needed.",
])
H2("12.2 Future work")
BL([
    "Collect labelled history and train, evaluate and (if good enough) activate a real model.",
    "Fairness checks: compare flag rates across gender and class before any model is used.",
    "Send messages to guardians through SMS or WhatsApp with consent and logging.",
    "Scheduled nightly recalculation and weekly email summaries for administrators.",
    "Parent portal and Urdu language interface.",
])

# ---------------------------------------------------------------- 13 viva
H1("13. Viva questions and answers")
qa = [
    ("What problem does your project solve?",
     "Schools notice dropouts too late because attendance, marks and fees are kept separately. Early Bell combines them, flags at-risk students early with reasons, and helps staff follow up."),
    ("Who are the users?", "Administrators, who manage the school, and teachers, who work with the classes they teach."),
    ("Why did you call it AI-based if it uses rules?",
     "The system is built as an AI early-warning pipeline: feature engineering, a scoring engine, a model registry and a full machine-learning training pipeline. The active engine is a transparent baseline because no labelled dropout data exists yet; claiming a trained model's accuracy without such data would be dishonest. The trained model switches on when real outcomes are available."),
    ("How is the risk score calculated?",
     "Attendance, scores and fees each get a risk between 0 and 1. They are combined with weights 0.4, 0.4 and 0.2. A score of 0.80 or more is High, 0.35 to 0.80 is Medium, below 0.35 is Low. Severe signals such as attendance under 60% force High."),
    ("Why those weights?",
     "Attendance and academic performance are the strongest dropout indicators in the literature, so they carry most weight. Fees are an important but more indirect signal. The weights are stored in configuration and can be changed or learned later."),
    ("Why did you use a 15-day attendance window?",
     "It catches a sudden change quickly, within about two school weeks. Comparing it with the previous 15 days shows whether attendance is falling. The window is one constant in the code."),
    ("What happens if a student has no data?",
     "The missing signal is left out of the average and the result is marked provisional or 'not enough data'. Missing data is never treated as low risk."),
    ("What is Row Level Security?",
     "A PostgreSQL feature where every query is filtered by policies. Early Bell's policies make sure a user sees only their own school, and a teacher only their own classes, even if the API code had a bug."),
    ("How does authentication work?",
     "Supabase Auth checks the password and issues a signed JWT. The API verifies the signature and expiry on every request, then reads the role and school from the profiles table, not from the token's editable fields."),
    ("Why FastAPI and not doing everything in the browser?",
     "Business rules, the risk engine and admin actions such as creating accounts must run on a trusted server. The service-role key must never reach the browser."),
    ("Why Supabase / PostgreSQL?",
     "A relational database fits structured school records, supports constraints, triggers and views, and its Row Level Security gives database-level isolation. Supabase adds hosted auth and an API."),
    ("How do you prevent a teacher from seeing another class?",
     "At three levels: the page routes, the API's role checks, and finally RLS in the database using app.can_access_student()."),
    ("How is fee status kept correct over time?",
     "Status is derived, not typed: paid if paid is at least due, overdue if the due date has passed, otherwise pending. A view evaluates it for today, so it changes automatically as days pass."),
    ("What machine-learning algorithms are in the pipeline?",
     "Logistic regression and histogram gradient boosting, with calibrated probabilities. The better one on the held-out data is chosen."),
    ("How would you evaluate a trained model?",
     "On a time-based holdout, the newest 25% of snapshots, using ROC-AUC, average precision, Brier score, precision and recall. Recall matters most, because missing an at-risk student is costlier than an extra check-in."),
    ("What is data leakage and how do you avoid it?",
     "Using information from the future to predict the past. Features only use records up to the snapshot date, and the holdout is split by time, not randomly."),
    ("What minimum data do you need to train?",
     "At least 300 labelled snapshots with at least 30 dropouts and 30 non-dropouts. Otherwise training refuses and the baseline stays."),
    ("Why not train on synthetic data?",
     "Synthetic data only reflects the rules used to generate it. A pipeline test on 1,500 generated rows reached only 0.66 ROC-AUC and was blocked from activation, as designed."),
    ("What are the ethical concerns?",
     "Labelling a child unfairly, privacy of student data, and over-reliance on a score. Mitigations: reasons for every flag, provisional labels, human review, role-based access and no automatic actions."),
    ("How is bulk import validated?",
     "Required columns are checked before upload, common header spellings are accepted, dates may be day-first, and every failed row is reported with its reason. Rows are sent eight at a time with progress shown."),
    ("How do interventions work?",
     "Every High or Medium prediction is an open case. Staff acknowledge, resolve, dismiss or reopen it; the status is stored per prediction, so a new prediction starts a new case."),
    ("How did you test the system?",
     "Automated tests for the frontend, backend and ML package, including database tests that act as each role to prove the security rules, plus a manual security pass."),
    ("What would you improve with more time?",
     "Collect real outcomes and train a model, add fairness checks, send guardian messages through SMS, add scheduled recalculation and an Urdu interface."),
    ("What is the difference between precision and recall here?",
     "Precision: of the students flagged, how many really were at risk. Recall: of the students really at risk, how many were flagged. For early warning, high recall is preferred."),
    ("Is the system scalable to many schools?",
     "Yes. All data carries a school id, isolation is enforced by the database, the API is stateless, and lists are paginated (100 rows per page)."),
]
for i, (q, a) in enumerate(qa, 1):
    story.append(KeepTogether([Paragraph(f"Q{i}. {q}", q_style), Paragraph(a, a_style)]))

# ---------------------------------------------------------------- 14 glossary
H1("14. Glossary")
TBL([
    ["Term", "Meaning"],
    ["Baseline", "A simple, transparent method used before a trained model exists."],
    ["Feature", "A number computed from raw records, such as attendance % in the last 15 days."],
    ["JWT", "JSON Web Token: a signed token proving who the user is."],
    ["RLS", "Row Level Security: database policies that filter rows per user."],
    ["Holdout", "Data kept aside to test a model fairly after training."],
    ["ROC-AUC", "How well a model ranks at-risk students above others; 0.5 is chance, 1.0 is perfect."],
    ["Provisional", "A result based on incomplete data, shown with a warning."],
    ["Intervention", "A human follow-up action for a flagged student."],
], [W * 0.2, W * 0.8])

doc.multiBuild(story)
print("written", OUT)
