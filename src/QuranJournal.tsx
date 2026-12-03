import { useState } from 'react';
import type { FormEvent } from 'react';
import { normalizeJalaliDate } from './jalaliDate';

export type QuranEntry = { id: string; childId: string; kind: 'memorize' | 'review' | 'listen'; surah: string; from: number; to: number; dayKey: string; note: string; reviewOn?: string };
type Child = { id: string; name: string };
const labels = { memorize: 'حفظ', review: 'مرور', listen: 'شنیدن' } as const;

export default function QuranJournal({ childrenList, entries, today, onAdd, onSchedule, onReviewed, onDelete }: { childrenList: Child[]; entries: QuranEntry[]; today: string; onAdd: (entry: Omit<QuranEntry, 'id' | 'dayKey'>) => void; onSchedule: (id: string, date: string | undefined) => void; onReviewed: (id: string) => void; onDelete: (id: string) => void }) {
  const [childId, setChildId] = useState(childrenList[0]?.id ?? '');
  const [childFilter, setChildFilter] = useState('all');
  const [reviewFilter, setReviewFilter] = useState<'all' | 'due' | 'future' | 'none'>('all');
  const [kind, setKind] = useState<QuranEntry['kind']>('memorize');
  const [surah, setSurah] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const orphanIds = Array.from(new Set(entries.map(entry => entry.childId))).filter(id => !childrenList.some(child => child.id === id));
  const filtered = (entry: QuranEntry) => (childFilter === 'all' || `child:${entry.childId}` === childFilter)
    && (reviewFilter === 'all' || (reviewFilter === 'none' ? !entry.reviewOn : reviewFilter === 'due' ? !!entry.reviewOn && entry.reviewOn <= today : !!entry.reviewOn && entry.reviewOn > today));
  const visibleCount = entries.filter(filtered).length;
  const dueCount = entries.filter(entry => (childFilter === 'all' || `child:${entry.childId}` === childFilter) && entry.reviewOn && entry.reviewOn <= today).length;
  const start = Number(from), end = Number(to);
  const valid = childrenList.some(child => child.id === childId) && surah.trim().length > 0 && Number.isInteger(start) && Number.isInteger(end) && start >= 1 && end >= start && end <= 286;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    onAdd({ childId, kind, surah: surah.trim(), from: start, to: end, note: note.trim() });
    setSurah(''); setFrom(''); setTo(''); setNote('');
  };
  return <section className="panel quran-journal" aria-labelledby="quran-journal-title">
    <h2 id="quran-journal-title">دفتر حفظ و مرور قرآن</h2>
    <p>ثبت اختیاری برای همراهی خانواده است؛ ستاره‌ای اضافه نمی‌کند و جایگزین تأیید کار نیست. محدوده را با متن سوره بررسی کنید. تاریخ مرور فقط در همین صفحه نشان داده می‌شود و اعلان خودکار ندارد.</p>
    <form onSubmit={submit} className="quran-form">
      <label>فرزند دفتر<select value={childId} onChange={e => setChildId(e.target.value)}><option value="">انتخاب فرزند</option>{childrenList.map(child => <option key={child.id} value={child.id}>{child.name}</option>)}</select></label>
      <label>نوع فعالیت<select value={kind} onChange={e => setKind(e.target.value as QuranEntry['kind'])}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>نام سوره<input value={surah} onChange={e => setSurah(e.target.value)} maxLength={80} required /></label>
      <label>از آیه<input type="number" min="1" max="286" step="1" value={from} onChange={e => setFrom(e.target.value)} required /></label>
      <label>تا آیه<input type="number" min="1" max="286" step="1" value={to} onChange={e => setTo(e.target.value)} required /></label>
      <label>یادداشت اختیاری<input value={note} onChange={e => setNote(e.target.value)} maxLength={240} /></label>
      <button className="primary-btn" type="submit" disabled={!valid}>ثبت در دفتر قرآن</button>
    </form>
    {entries.length === 0 ? <p>هنوز موردی در دفتر ثبت نشده است.</p> : <>
      <div className="quran-filters">
        <label>نمایش ثبت‌های فرزند<select value={childFilter} onChange={event => setChildFilter(event.target.value)}><option value="all">همه فرزندان</option>{childrenList.map(child => <option key={child.id} value={`child:${child.id}`}>{child.name}</option>)}{orphanIds.map((id, index) => <option key={id} value={`child:${id}`}>فرزند حذف‌شده {index + 1}</option>)}</select></label>
        <label>وضعیت مرور<select value={reviewFilter} onChange={event => setReviewFilter(event.target.value as typeof reviewFilter)}><option value="all">همه ثبت‌ها</option><option value="due">موعد رسیده</option><option value="future">مرور آینده</option><option value="none">بدون تاریخ مرور</option></select></label>
        <p role="status">{visibleCount.toLocaleString('fa-IR')} ثبت نمایش داده می‌شود؛ {dueCount.toLocaleString('fa-IR')} مرور موعدرسیده برای فرزند انتخابی.</p>
      </div>
      {visibleCount === 0 && <p>با این فیلتر موردی پیدا نشد.</p>}
      <ul className="quran-entries">{entries.map(entry => <JournalRow key={entry.id} hidden={!filtered(entry)} entry={entry} childName={childrenList.find(child => child.id === entry.childId)?.name ?? 'فرزند حذف‌شده'} today={today} onSchedule={onSchedule} onReviewed={onReviewed} onDelete={onDelete}/>)}</ul>
    </>}
  </section>;
}

function JournalRow({ entry, childName, today, hidden, onSchedule, onReviewed, onDelete }: { hidden: boolean; entry: QuranEntry; childName: string; today: string; onSchedule: (id: string, date: string | undefined) => void; onReviewed: (id: string) => void; onDelete: (id: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(entry.reviewOn ?? '');
  const normalized = date.trim() ? normalizeJalaliDate(date) : undefined;
  const save = (event: FormEvent) => { event.preventDefault(); if (date.trim() && !normalized) return; onSchedule(entry.id, normalized ?? undefined); setEditing(false); };
  return <li hidden={hidden}><div className="quran-entry-body"><b>{labels[entry.kind]} · {entry.surah}، آیات {entry.from} تا {entry.to}</b><p>{childName} · {entry.dayKey}{entry.note && ` · ${entry.note}`}</p>
    {entry.reviewOn && <p>مرور پیشنهادی: {entry.reviewOn} · {entry.reviewOn <= today ? 'موعد رسیده' : 'در آینده'}</p>}
    {editing ? <form className="review-schedule" onSubmit={save}><label>تاریخ شمسی مرور<input value={date} onChange={event => setDate(event.target.value)} placeholder="۱۴۰۵/۰۹/۰۱" maxLength={10} aria-invalid={Boolean(date.trim() && !normalized)}/></label>{date.trim() && !normalized && <span role="alert">تاریخ شمسی معتبر وارد کنید.</span>}<button type="submit" className="soft-btn" disabled={Boolean(date.trim() && !normalized)}>ذخیره تاریخ مرور</button><button type="button" className="soft-btn" onClick={() => { setDate(entry.reviewOn ?? ''); setEditing(false); }}>انصراف</button><small>برای حذف تاریخ، کادر را خالی ذخیره کنید.</small></form> : <div className="review-actions"><button type="button" className="soft-btn" onClick={() => { setDate(entry.reviewOn ?? ''); setEditing(true); }}>{entry.reviewOn ? 'تغییر تاریخ مرور' : 'تعیین تاریخ مرور'}</button>{entry.reviewOn && <button type="button" className="soft-btn" onClick={() => { if (window.confirm('مرور انجام شده است؟ ثبت تازه‌ای در دفتر افزوده و تاریخ پیشنهادی پاک می‌شود.')) onReviewed(entry.id); }}>ثبت انجام مرور</button>}</div>}
  </div><button type="button" className="soft-btn" aria-label={`حذف ثبت ${entry.surah} ${entry.dayKey}`} onClick={() => { if (window.confirm('این ثبت از دفتر قرآن حذف شود؟')) onDelete(entry.id); }}>حذف</button></li>;
}
