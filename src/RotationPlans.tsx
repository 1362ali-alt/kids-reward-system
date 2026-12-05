import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { sameSerializedJson } from './jsonEquality';

export type RotationPlan = { id: string; title: string; category: string; points: number; childIds: string[]; steps?: string[] };
type Child = { id: string; name: string };
type Task = { rotationId?: string; status: 'pending' | 'done' };
type Props = { plans: RotationPlan[]; childrenList: Child[]; tasks: Task[]; onCreate: (plan: Omit<RotationPlan, 'id'>) => boolean; onEdit: (original: RotationPlan, plan: Omit<RotationPlan, 'id'>) => boolean; onAssign: (id: string) => void; onSkip: (id: string) => void; onRemove: (id: string) => void; onDraftChange?: (key: string, dirty: boolean) => void };

export default function RotationPlans({ plans, childrenList, tasks, onCreate, onEdit, onAssign, onSkip, onRemove, onDraftChange }: Props) {
  const [title, setTitle] = useState(''); const [category, setCategory] = useState('خانه');
  const [points, setPoints] = useState(0); const [selected, setSelected] = useState<string[]>([]); const [stepsText, setStepsText] = useState('');
  const createDirty = title !== '' || category !== 'خانه' || points !== 0 || selected.length > 0 || stepsText !== '';
  useDraftGuard('create', createDirty, onDraftChange);
  const selectedExisting = selected.filter(id => childrenList.some(child => child.id === id));
  const steps = stepsText.split('\n').map(step => step.trim()).filter(Boolean);
  const valid = title.trim().length > 0 && title.trim().length <= 80 && selectedExisting.length >= 2 && selectedExisting.length <= 100 && Number.isSafeInteger(points) && points >= 0 && points <= 100000 && steps.length <= 12 && steps.every(step => step.length <= 80) && new Set(steps).size === steps.length;
  const submit = (event: FormEvent) => { event.preventDefault(); if (!valid) return; if (onCreate({ title: title.trim(), category, points, childIds: selectedExisting, ...(steps.length ? {steps} : {}) })) { setTitle(''); setCategory('خانه'); setPoints(0); setSelected([]); setStepsText(''); } };
  const childName = (id: string) => childrenList.find(child => child.id === id)?.name ?? 'فرزند در دسترس نیست';
  return <section className="panel rotation-plans" aria-labelledby="rotation-title">
    <h2 id="rotation-title">نوبت‌بندی کار مشترک</h2>
    <p>پیش‌نویس‌ها ذخیره نمی‌شوند و با قفل خودکار یا خروج ناگهانی از بین می‌روند؛ تغییرات را زود ذخیره کنید. نوبت‌ها خودکار کار نمی‌سازند؛ والد هر بار نوبت بعدی را به یک نفر واگذار می‌کند. تا وقتی کار قبلی باز است، نوبت بعدی ساخته نمی‌شود. ستاره فقط با تأیید والد ثبت می‌شود.</p>
    <details><summary>ساخت نوبت‌بندی جدید</summary><form className="rotation-form" onSubmit={submit}>
      <label>عنوان کار نوبتی<input required maxLength={80} value={title} onChange={event => setTitle(event.target.value)} placeholder="مثلاً آب دادن به گلدان"/></label>
      <label>دستهٔ کار نوبتی<select value={category} onChange={event => setCategory(event.target.value)}>{['خانه','درس و گفت‌وگو','قرآن','نماز','ورزش','مهارت زندگی','بازی و سرگرمی','دیگر'].map(item => <option key={item}>{item}</option>)}</select></label>
      <label>ستارهٔ کار نوبتی<input type="number" min="0" max="100000" step="1" value={Number.isNaN(points) ? '' : points} onChange={event => setPoints(event.target.value === '' ? NaN : Number(event.target.value))}/></label>
      <fieldset><legend>ترتیب نوبت‌ها (حداقل دو فرزند؛ به ترتیب انتخاب)</legend>{childrenList.length < 2 && <p>حداقل دو فرزند غیرنوزاد لازم است.</p>}{childrenList.map(child => <label key={child.id}><input type="checkbox" checked={selectedExisting.includes(child.id)} onChange={event => setSelected(current => event.target.checked ? [...current,child.id] : current.filter(id => id !== child.id))}/>{child.name}</label>)}<p>ترتیب فعلی: {selectedExisting.length ? selectedExisting.map(childName).join(' ← ') : 'هنوز انتخابی نشده است'}</p></fieldset>
      <label>مراحل کار نوبتی (اختیاری؛ هر خط یک مرحله)<textarea rows={3} maxLength={1000} value={stepsText} onChange={event => setStepsText(event.target.value)}/></label>
      {(steps.length > 12 || steps.some(step => step.length > 80) || new Set(steps).size !== steps.length) && <p role="alert">حداکثر ۱۲ مرحلهٔ متفاوت و هر مرحله حداکثر ۸۰ نویسه باشد.</p>}
      <button className="primary-btn" disabled={!valid} type="submit">ذخیره نوبت‌بندی</button>
    </form></details>
    {plans.length === 0 ? <p>هنوز نوبت‌بندی ثبت نشده است.</p> : <div className="rotation-list">{plans.map(plan => <RotationRow key={plan.id} plan={plan} childrenList={childrenList} tasks={tasks} onEdit={onEdit} onAssign={onAssign} onSkip={onSkip} onRemove={onRemove} onDraftChange={onDraftChange}/>)}</div>}
  </section>;
}

function RotationRow({ plan, childrenList, tasks, onEdit, onAssign, onSkip, onRemove, onDraftChange }: { plan: RotationPlan; childrenList: Child[]; tasks: Task[]; onEdit: Props['onEdit']; onAssign: Props['onAssign']; onSkip: Props['onSkip']; onRemove: Props['onRemove']; onDraftChange: Props['onDraftChange'] }) {
  const [editing, setEditing] = useState(false);
  const available = plan.childIds.filter(id => childrenList.some(child => child.id === id));
  const open = tasks.some(task => task.rotationId === plan.id && task.status === 'pending');
  const name = (id: string) => childrenList.find(child => child.id === id)?.name ?? 'فرزند در دسترس نیست';
  return <article className="rotation-row"><div><b>{plan.title}</b><p>{plan.points.toLocaleString('fa-IR')} ستاره · {plan.category}</p><p>{available.length ? `ترتیب از نوبت بعدی: ${available.map(name).join(' ← ')}` : 'فرزند واجد شرایطی در این نوبت‌بندی نیست.'}</p>{open && <p>کار قبلی هنوز باز است؛ تا تأیید یا حذف آن نوبت بعدی قابل واگذاری نیست.</p>}</div>
    {editing ? <RotationEditor plan={plan} childrenList={childrenList} onSave={onEdit} onClose={() => setEditing(false)} onDraftChange={onDraftChange}/> : <div className="rotation-actions"><button type="button" className="soft-btn" disabled={open || !available.length} onClick={() => onAssign(plan.id)}>واگذاری به {available[0] ? name(available[0]) : 'نفر بعد'}</button><button type="button" className="soft-btn" disabled={open || available.length < 2} onClick={() => onSkip(plan.id)}>رد کردن این نوبت</button><button type="button" className="soft-btn" aria-label={`ویرایش نوبت‌بندی ${plan.title}`} onClick={() => setEditing(true)}>ویرایش</button><button type="button" className="soft-btn" aria-label={`حذف نوبت‌بندی ${plan.title}`} onClick={() => onRemove(plan.id)}>حذف نوبت‌بندی</button></div>}
  </article>;
}
function RotationEditor({ plan, childrenList, onSave, onClose, onDraftChange }: { plan: RotationPlan; childrenList: Child[]; onSave: Props['onEdit']; onClose: () => void; onDraftChange: Props['onDraftChange'] }) {
  const [original] = useState(() => JSON.parse(JSON.stringify(plan)) as RotationPlan);
  const [title, setTitle] = useState(plan.title); const [category, setCategory] = useState(plan.category); const [points, setPoints] = useState(plan.points);
  const [selected, setSelected] = useState(plan.childIds.filter(id => childrenList.some(child => child.id === id))); const [stepsText, setStepsText] = useState((plan.steps ?? []).join('\n'));
  const [error, setError] = useState('');
  const [initialSelected] = useState(selected);
  const dirty = title !== original.title || category !== original.category || points !== original.points || stepsText !== (original.steps ?? []).join('\n') || JSON.stringify(selected) !== JSON.stringify(initialSelected);
  useDraftGuard(`edit:${original.id}`, dirty, onDraftChange);
  const stale = !sameSerializedJson(JSON.stringify(plan), JSON.stringify(original));
  const existing = selected.filter(id => childrenList.some(child => child.id === id));
  const steps = stepsText.split('\n').map(item => item.trim()).filter(Boolean);
  const valid = title.trim().length > 0 && title.trim().length <= 80 && existing.length >= 1 && existing.length <= 100 && Number.isSafeInteger(points) && points >= 0 && points <= 100000 && steps.length <= 12 && steps.every(step => step.length <= 80) && new Set(steps).size === steps.length;
  const move = (id: string, direction: number) => setSelected(current => { const copy = current.filter(childId => childrenList.some(child => child.id === childId)); const index = copy.indexOf(id), next = index + direction; if (index < 0 || next < 0 || next >= copy.length) return current; [copy[index], copy[next]] = [copy[next], copy[index]]; return copy; });
  const submit = (event: FormEvent) => {
    event.preventDefault(); if (!valid || stale) return;
    if (!window.confirm('تغییرات فقط برای واگذاری‌های آینده اعمال شوند؟ کارهای قبلی، گزارش‌ها و ستاره‌ها تغییر نمی‌کنند.')) return;
    if (onSave(original, { title: title.trim(), category, points, childIds: existing, steps: steps.length ? steps : undefined })) onClose();
    else setError('نوبت‌بندی یا فرزندان تغییر کرده‌اند. فرم را ببندید و دوباره باز کنید.');
  };
  return <form className="rotation-form rotation-edit" onSubmit={submit} aria-label={`ویرایش نوبت‌بندی ${original.title}`}><p>تغییر فقط برای واگذاری‌های بعدی است. ترتیب از نفر بعد شروع می‌شود. با خروج از صفحه پیش‌نویس ذخیره‌نشده از بین می‌رود.</p>
    {(stale || error) && <p role="alert">{error || 'این نوبت‌بندی تغییر کرده است؛ فرم را ببندید و دوباره باز کنید.'}</p>}
    <label>عنوان نوبت‌بندی<input required maxLength={80} value={title} onChange={event => setTitle(event.target.value)}/></label>
    <label>دستهٔ نوبت‌بندی<select value={category} onChange={event => setCategory(event.target.value)}>{Array.from(new Set([category,'خانه','درس و گفت‌وگو','قرآن','نماز','ورزش','مهارت زندگی','بازی و سرگرمی','دیگر'])).map(item => <option key={item}>{item}</option>)}</select></label>
    <label>ستارهٔ نوبت‌بندی<input type="number" min="0" max="100000" step="1" value={Number.isNaN(points) ? '' : points} onChange={event => setPoints(event.target.value === '' ? NaN : Number(event.target.value))}/></label>
    <fieldset><legend>اعضای نوبت‌بندی</legend>{childrenList.map(child => <label key={child.id}><input type="checkbox" checked={existing.includes(child.id)} onChange={event => setSelected(current => event.target.checked ? [...current,child.id] : current.filter(id => id !== child.id))}/>{child.name}</label>)}
    {original.childIds.some(id => !childrenList.some(child => child.id === id)) && <p>فرزندان ناموجود یا غیرمجاز با ذخیره از این نوبت‌بندی حذف می‌شوند.</p>}
    <ol className="rotation-order">{existing.map((id,index) => <li key={id}><span>{childrenList.find(child => child.id === id)?.name}</span><button type="button" disabled={index === 0} aria-label={`بردن ${childrenList.find(child => child.id === id)?.name} به نوبت زودتر`} onClick={() => move(id,-1)}>زودتر</button><button type="button" disabled={index === existing.length-1} aria-label={`بردن ${childrenList.find(child => child.id === id)?.name} به نوبت دیرتر`} onClick={() => move(id,1)}>دیرتر</button></li>)}</ol></fieldset>
    <label>مراحل نوبت‌بندی<textarea rows={3} maxLength={1000} value={stepsText} onChange={event => setStepsText(event.target.value)}/></label>
    {!valid && <p>عنوان، دست‌کم یک فرزند، ستارهٔ معتبر و حداکثر ۱۲ مرحلهٔ کوتاه و متفاوت لازم است.</p>}
    <div className="rotation-actions"><button className="primary-btn" type="submit" disabled={!valid || stale}>ذخیره تغییرات نوبت‌بندی</button><button className="soft-btn" type="button" onClick={() => { if (!dirty || window.confirm('از تغییرات ذخیره‌نشدهٔ نوبت‌بندی صرف‌نظر شود؟')) onClose(); }}>انصراف از ویرایش نوبت‌بندی</button></div>
  </form>;
}

function useDraftGuard(key: string, dirty: boolean, onDraftChange: Props['onDraftChange']) {
  useEffect(() => { onDraftChange?.(key, dirty); return () => onDraftChange?.(key, false); }, [key, dirty, onDraftChange]);
}
