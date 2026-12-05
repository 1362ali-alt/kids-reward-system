import { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2 } from 'lucide-react';
import { MAX_EVIDENCE_TEXT_LENGTH, prepareEvidencePhoto } from './taskEvidence';

export type ChildTaskData = { id: string; title: string; category: string; points: number; status: 'pending' | 'done'; submitted?: boolean; steps?: { title: string; done: boolean }[]; evidenceText?: string; evidencePhoto?: string };
type Props = { task: ChildTaskData; childId: string; onSubmit: (id: string, childId: string) => void; onToggleStep: (id: string, childId: string, index: number) => void; onEvidence: (id: string, childId: string, change: { text?: string; photo?: string | null }) => boolean; formatPoints: (value: number) => string };
export default function ChildTask({ task, childId, onSubmit, onToggleStep, onEvidence, formatPoints }: Props) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const editable = task.status === 'pending' && !task.submitted;
  const hint = task.category === 'قرآن' ? 'مثلاً نام سوره، آیه‌ها و اینکه حفظ یا مرور کردی.' : task.category === 'نماز' ? 'مثلاً کدام نماز را خواندی و اگر دوست داری توضیحی بنویس.' : task.category.includes('درس') ? 'مثلاً نام درس، صفحه و شمارهٔ تمرین‌ها.' : 'مثلاً کدام بخش را انجام دادی و چه چیزی یاد گرفتی.';
  const choosePhoto = async (file?: File) => {
    if (!file || !editable || busy) return;
    setBusy(true); setError('');
    try {
      const photo = await prepareEvidencePhoto(file);
      if (active.current && !onEvidence(task.id, childId, { photo })) setError('عکس ذخیره نشد؛ فضای عکس‌های تکلیف پر است یا وضعیت کار تغییر کرده است. از والد کمک بگیر.');
    } catch { if (active.current) setError('آماده‌سازی عکس ممکن نشد؛ یک عکس دیگر (حداکثر ۸ مگابایت) انتخاب کن.'); }
    finally { if (active.current) setBusy(false); }
  };
  return <article className="kid-task kid-task-evidence"><span className={`kid-task-check ${task.status === 'done' ? 'done' : task.submitted ? 'waiting' : ''}`}>{task.status === 'done' ? <Check size={17}/> : task.submitted ? <CheckCircle2 size={17}/> : '☆'}</span><div className="kid-task-body"><b>{task.title}</b><small>{task.points ? `${formatPoints(task.points)} ستاره` : 'فعالیت بدون ستاره'}</small>
    {task.steps && task.steps.length > 0 && <div className="kid-steps">{task.steps.map((step, index) => <label key={step.title}><input type="checkbox" checked={step.done} disabled={!editable} onChange={() => onToggleStep(task.id, childId, index)}/>{step.title}</label>)}</div>}
    <details className="evidence-editor"><summary>توضیح یا عکس این کار <span>اختیاری</span></summary><p>برای همین کار توضیح بده. {hint} عکس را با اجازهٔ خانواده انتخاب کن.</p>
      <label>توضیح کار «{task.title}»<textarea value={task.evidenceText ?? ''} maxLength={MAX_EVIDENCE_TEXT_LENGTH} rows={3} disabled={!editable} onChange={event => { if (!onEvidence(task.id, childId, { text: event.target.value })) setError('کار دیگر قابل ویرایش نیست.'); }}/></label>
      {task.evidencePhoto && <div className="evidence-preview"><img src={task.evidencePhoto} alt={`عکس کار ${task.title}`}/>{editable && <button type="button" disabled={busy} onClick={() => { onEvidence(task.id, childId, {photo:null}); setError(''); }}>حذف عکس</button>}</div>}
      {editable && <label className="evidence-upload">{busy ? 'در حال آماده‌سازی عکس…' : task.evidencePhoto ? 'تغییر عکس این کار' : 'انتخاب عکس این کار'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => { void choosePhoto(event.target.files?.[0]); event.target.value = ''; }}/></label>}
      <small>یک عکس کم‌حجم برای هر کار؛ عکس در پشتیبان و در صورت اتصال ابری در داده‌های خانواده ذخیره می‌شود.</small>{error && <p role="alert">{error}</p>}
    </details></div>{task.status === 'done' ? <span className="kid-task-status done">تأیید شد</span> : task.submitted ? <span className="kid-task-status waiting">منتظر والد</span> : <button className="kid-send-task" disabled={busy} onClick={() => onSubmit(task.id, childId)}>انجام دادم</button>}</article>;
}
