import { teachersOf } from '../lib/access'
import { downloadBlob } from '../lib/media'
import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { Header } from '../components/ui'
import { fmtDate } from '../lib/dates'
import { APP_NAME } from '../lib/brand'
import { kindLabel } from '../lib/access'
import { ProgressChart } from '../components/ParentInsights'

const monthOf = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const monthLabel = (key: string) => new Date(key + '-01T12:00:00').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })

export function ReportScreen() {
  const { me, students, sessions, userById, loadStudentHistory } = useStore()
  const mine = students.filter(s => !s.archived && (me?.role === 'admin' || me?.role === 'counselor' || (me?.role === 'teacher' && teachersOf(s).includes(me.id)) || (me?.role === 'parent' && s.parentId === me.id)))
  const [studentId, setStudentId] = useState(mine[0]?.id ?? '')
  useEffect(() => { if (studentId) void loadStudentHistory(studentId) }, [studentId, loadStudentHistory])
  const student = mine.find(s => s.id === studentId)
  const all = sessions.filter(s => s.studentId === studentId && !s.archived)
  const months = [...new Set([monthOf(new Date().toISOString()), ...all.map(s => monthOf(s.createdAt))])].sort().reverse()
  const [month, setMonth] = useState(months[0])
  const list = all.filter(s => monthOf(s.createdAt) === month).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const avg = list.length ? Math.round(list.reduce((t, s) => t + s.progress, 0) / list.length) : 0
  const withHw = list.filter(s => s.homework)
  const done = withHw.filter(s => s.homeworkStatus === 'done').length

  return (
    <>
      <div className="no-print"><Header title="Aylık Rapor" role={me?.role ?? 'teacher'} /></div>
      <div className="content report">
        <div className="no-print">
          <button className="btn btn-primary" style={{ marginBottom: 12 }} disabled={!student} onClick={() => window.print()}>Yazdır / PDF kaydet</button>
          <label className="label" htmlFor="rs">Öğrenci</label>
          <select id="rs" className="input" value={studentId} onChange={e => setStudentId(e.target.value)}>
            {mine.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label className="label" htmlFor="rm">Ay</label>
          <select id="rm" className="input" value={month} onChange={e => setMonth(e.target.value)}>
            {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          {me?.role !== 'parent' && (
            <button className="btn btn-outline" style={{ marginTop: 8 }} onClick={() => {
              const rows = sessions.filter(x => !x.archived && monthOf(x.createdAt) === month).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
              const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
              const head = ['Tarih', 'Öğrenci', 'Veli', 'Öğretmen', 'Branş', 'Modüller', 'İlerleme %', 'Ev çalışması', 'Ev çalışması durumu']
              const body = rows.map(x => [new Date(x.createdAt).toLocaleDateString('tr-TR'), students.find(s => s.id === x.studentId)?.name ?? '', userById(students.find(s => s.id === x.studentId)?.parentId ?? '')?.name ?? '', userById(x.teacherId)?.name ?? '', userById(x.teacherId)?.title ?? '', x.modules.map(m => m.name).join(' + '), x.progress, x.homework, x.homeworkStatus === 'done' ? 'Yapıldı' : x.homeworkStatus === 'not_done' ? 'Yapılamadı' : ''].map(esc).join(';'))
              downloadBlob(new Blob(['\uFEFF' + [head.map(esc).join(';'), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }), `seanslar-${month}.csv`)
            }}>📊 {monthLabel(month)} tüm seanslar (Excel/CSV)</button>
          )}
        </div>

        {student && (
          <div className="card report-sheet">
            <div className="report-head"><img src="/logo.png" alt="" /><div><strong>Üçel Özel Eğitim ve Rehabilitasyon Merkezi</strong><div>{APP_NAME} · Gelişim Raporu</div></div></div>
            <h2>{APP_NAME} · Gelişim Raporu</h2>
            <p><strong>{student.name}</strong> · {student.age} yaş · {monthLabel(month)}</p>
            <p>Öğretmen: {[student.teacherId, ...(student.teacherIds ?? [])].filter((id, i, a) => id && a.indexOf(id) === i).map(id => userById(id)?.name).filter(Boolean).join(', ') || '—'}</p>
            <p>Tür: {kindLabel(student)}</p>
            <p>Ders sayısı: <strong>{list.length}</strong> · Ortalama ilerleme: <strong>%{avg}</strong>{withHw.length > 0 && <> · Ev çalışması: <strong>{done}/{withHw.length}</strong> yapıldı</>}</p>
            {list.length === 0 && <p>Bu ay için kayıt yok.</p>}
            {list.length > 1 && <div className="report-chart"><ProgressChart sessions={list} compact /></div>}
            {list.map(s => (
              <div key={s.id} className="report-row">
                <strong>{fmtDate(s.createdAt)}</strong> · {s.modules.map(m => m.name).join(' + ')} · %{s.progress}
                {s.developmentNote && <div>Gelişim: {s.developmentNote}</div>}
                {s.lessonNote && <div>Not: {s.lessonNote}</div>}
                {s.homework && <div>Ev çalışması: {s.homework}{s.homeworkStatus ? (s.homeworkStatus === 'done' ? ' (yapıldı)' : ' (yapılamadı)') : ''}</div>}
              </div>
            ))}
            <div className="report-sign"><span>Öğretmen / Rehber: ______________</span><span>Kurum Müdürü: ______________</span></div>
          </div>
        )}
      </div>
    </>
  )
}
