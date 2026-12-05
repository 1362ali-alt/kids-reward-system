import { useState } from 'react';
import type { FormEvent } from 'react';

export type RotationPlan = { id: string; title: string; category: string; points: number; childIds: string[]; steps?: string[] };
type Child = { id: string; name: string };
type Task = { rotationId?: string; status: 'pending' | 'done' };
type Props = { plans: RotationPlan[]; childrenList: Child[]; tasks: Task[]; onCreate: (plan: Omit<RotationPlan, 'id'>) => boolean; onAssign: (id: string) => void; onSkip: (id: string) => void; onRemove: (id: string) => void };

export default function RotationPlans({ plans, childrenList, tasks, onCreate, onAssign, onSkip, onRemove }: Props) {
  const [title, setTitle] = useState(''); const [category, setCategory] = useState('خانه');
  const [points, setPoints] = useState(0); const [selected, setSelected] = useState<string[]>([]); const [stepsText, setStepsText] = useState('');
  const selectedExisting = selected.filter(id => childrenList.some(child => child.id === id));
  const steps = stepsText.split('\n').map(step => step.trim()).filter(Boolean);
  const valid = title.trim().length > 0 && title.trim().length <= 80 && selectedExisting.length >= 2 && selectedExisting.length <= 100 && Number.isSafeInteger(points) && points >= 0 && points <= 100000 && steps.length <= 12 && steps.every(step => step.length <= 80) && new Set(steps).size === steps.length;
  const submit = (event: FormEvent) => { event.preventDefault(); if (!valid) return; if (onCreate({ title: title.trim(), category, points, childIds: selectedExisting, ...(steps.length ? {steps} : {}) })) { setTitle(''); setPoints(0); setSelected([]); setStepsText(''); } };
  const childName = (id: string) => childrenList.find(child => child.id === id)?.name ?? 'فرزند در دسترس نیست';
  return <section className="panel rotation-plans" aria-labelledby="rotation-title">
    <h2 id="rotation-title">نوبت‌بندی کار مشترک</h2>
    <p>نوبت‌ها خودکار کار نمی‌سازند؛ والد هر بار نوبت بعدی را به یک نفر واگذار می‌کند. تا وقتی کار قبلی باز است، نوبت بعدی ساخته نمی‌شود. ستاره فقط با تأیید والد ثبت می‌شود.</p>
    <details><summary>ساخت نوبت‌بندی جدید</summary><form className="rotation-form" onSubmit={submit}>
      <label>عنوان کار نوبتی<input required maxLength={80} value={title} onChange={event => setTitle(event.target.value)} placeholder="مثلاً آب دادن به گلدان"/></label>
      <label>دستهٔ کار نوبتی<select value={category} onChange={event => setCategory(event.target.value)}>{['خانه','درس و گفت‌وگو','قرآن','نماز','ورزش','مهارت زندگی','بازی و سرگرمی','دیگر'].map(item => <option key={item}>{item}</option>)}</select></label>
      <label>ستارهٔ کار نوبتی<input type="number" min="0" max="100000" step="1" value={points} onChange={event => setPoints(event.target.value === '' ? NaN : Number(event.target.value))}/></label>
      <fieldset><legend>ترتیب نوبت‌ها (حداقل دو فرزند؛ به ترتیب انتخاب)</legend>{childrenList.length < 2 && <p>حداقل دو فرزند غیرنوزاد لازم است.</p>}{childrenList.map(child => <label key={child.id}><input type="checkbox" checked={selectedExisting.includes(child.id)} onChange={event => setSelected(current => event.target.checked ? [...current,child.id] : current.filter(id => id !== child.id))}/>{child.name}</label>)}<p>ترتیب فعلی: {selectedExisting.length ? selectedExisting.map(childName).join(' ← ') : 'هنوز انتخابی نشده است'}</p></fieldset>
      <label>مراحل کار نوبتی (اختیاری؛ هر خط یک مرحله)<textarea rows={3} maxLength={1000} value={stepsText} onChange={event => setStepsText(event.target.value)}/></label>
      {(steps.length > 12 || steps.some(step => step.length > 80) || new Set(steps).size !== steps.length) && <p role="alert">حداکثر ۱۲ مرحلهٔ متفاوت و هر مرحله حداکثر ۸۰ نویسه باشد.</p>}
      <button className="primary-btn" disabled={!valid} type="submit">ذخیره نوبت‌بندی</button>
    </form></details>
    {plans.length === 0 ? <p>هنوز نوبت‌بندی ثبت نشده است.</p> : <div className="rotation-list">{plans.map(plan => {
      const available = plan.childIds.filter(id => childrenList.some(child => child.id === id));
      const open = tasks.some(task => task.rotationId === plan.id && task.status === 'pending');
      return <article key={plan.id} className="rotation-row"><div><b>{plan.title}</b><p>{plan.points.toLocaleString('fa-IR')} ستاره · {plan.category}</p><p>{available.length ? `ترتیب از نوبت بعدی: ${available.map(childName).join(' ← ')}` : 'فرزند واجد شرایطی در این نوبت‌بندی نیست.'}</p>{open && <p>کار قبلی هنوز باز است؛ تا تأیید یا حذف آن نوبت بعدی قابل واگذاری نیست.</p>}</div><div className="rotation-actions"><button type="button" className="soft-btn" disabled={open || !available.length} onClick={() => onAssign(plan.id)}>واگذاری به {available[0] ? childName(available[0]) : 'نفر بعد'}</button><button type="button" className="soft-btn" disabled={open || available.length < 2} onClick={() => onSkip(plan.id)}>رد کردن این نوبت</button><button type="button" className="soft-btn" aria-label={`حذف نوبت‌بندی ${plan.title}`} onClick={() => onRemove(plan.id)}>حذف نوبت‌بندی</button></div></article>;
    })}</div>}
  </section>;
}
