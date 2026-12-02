import { useState } from 'react';
import type { FormEvent } from 'react';

export type QuranEntry = { id: string; childId: string; kind: 'memorize' | 'review' | 'listen'; surah: string; from: number; to: number; dayKey: string; note: string };
type Child = { id: string; name: string };
const labels = { memorize: 'حفظ', review: 'مرور', listen: 'شنیدن' } as const;

export default function QuranJournal({ childrenList, entries, onAdd, onDelete }: { childrenList: Child[]; entries: QuranEntry[]; onAdd: (entry: Omit<QuranEntry, 'id' | 'dayKey'>) => void; onDelete: (id: string) => void }) {
  const [childId, setChildId] = useState(childrenList[0]?.id ?? '');
  const [kind, setKind] = useState<QuranEntry['kind']>('memorize');
  const [surah, setSurah] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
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
    <p>ثبت اختیاری برای همراهی خانواده است؛ ستاره‌ای اضافه نمی‌کند و جایگزین تأیید کار نیست. محدوده را با متن سوره بررسی کنید.</p>
    <form onSubmit={submit} className="quran-form">
      <label>فرزند دفتر<select value={childId} onChange={e => setChildId(e.target.value)}><option value="">انتخاب فرزند</option>{childrenList.map(child => <option key={child.id} value={child.id}>{child.name}</option>)}</select></label>
      <label>نوع فعالیت<select value={kind} onChange={e => setKind(e.target.value as QuranEntry['kind'])}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>نام سوره<input value={surah} onChange={e => setSurah(e.target.value)} maxLength={80} required /></label>
      <label>از آیه<input type="number" min="1" max="286" step="1" value={from} onChange={e => setFrom(e.target.value)} required /></label>
      <label>تا آیه<input type="number" min="1" max="286" step="1" value={to} onChange={e => setTo(e.target.value)} required /></label>
      <label>یادداشت اختیاری<input value={note} onChange={e => setNote(e.target.value)} maxLength={240} /></label>
      <button className="primary-btn" type="submit" disabled={!valid}>ثبت در دفتر قرآن</button>
    </form>
    {entries.length === 0 ? <p>هنوز موردی در دفتر ثبت نشده است.</p> : <ul className="quran-entries">{entries.map(entry => <li key={entry.id}><div><b>{labels[entry.kind]} · {entry.surah}، آیات {entry.from} تا {entry.to}</b><p>{childrenList.find(child => child.id === entry.childId)?.name ?? 'فرزند حذف‌شده'} · {entry.dayKey}{entry.note && ` · ${entry.note}`}</p></div><button type="button" className="soft-btn" aria-label={`حذف ثبت ${entry.surah} ${entry.dayKey}`} onClick={() => { if (window.confirm('این ثبت از دفتر قرآن حذف شود؟')) onDelete(entry.id); }}>حذف</button></li>)}</ul>}
  </section>;
}
