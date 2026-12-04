import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, KeyRound, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react';
import { clearPinAttempts, readPinAttempts, recordPinFailure, saveParentPin, verifyParentPin } from './parentAccess';

const normalizePin = (value: string) => value.replace(/[۰-۹٠-٩]/g, digit => String('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(digit) % 10)).replace(/\D/g, '').slice(0, 6);

type ChildOption = { id: string; name: string; avatar: string; color: string; photo?: string };
type Props = {
  mode: 'setup' | 'locked';
  childrenList: ChildOption[];
  onUnlocked: () => void;
  onKidMode: (childId: string) => void;
};

export default function AccessGate({ mode, childrenList, onUnlocked, onKidMode }: Props) {
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(readPinAttempts);
  const blockedUntil = attempts.blockedUntil;
  const isSetup = mode === 'setup';
  useEffect(() => {
    if (!blockedUntil) return;
    const timer = window.setTimeout(() => { clearPinAttempts(); setAttempts({ failures: 0, blockedUntil: 0 }); setError(''); }, Math.max(0, blockedUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [blockedUntil]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const storedAttempts = readPinAttempts();
    if (busy || Date.now() < Math.max(blockedUntil, storedAttempts.blockedUntil)) {
      if (storedAttempts.blockedUntil > blockedUntil) setAttempts(storedAttempts);
      return;
    }
    setBusy(true); setError('');
    try {
      if (isSetup) {
        if (!/^\d{4,6}$/.test(pin)) { setError('رمز والد باید ۴ تا ۶ رقم باشد.'); return; }
        if (pin !== confirmation) { setError('دو رمز واردشده یکسان نیستند.'); return; }
        await saveParentPin(pin);
        clearPinAttempts(); onUnlocked();
      } else if (await verifyParentPin(pin)) {
        clearPinAttempts(); setAttempts({ failures: 0, blockedUntil: 0 }); onUnlocked();
      } else {
        const current = storedAttempts.failures > attempts.failures ? storedAttempts : attempts;
        const next = recordPinFailure(current);
        setAttempts(next);
        if (next.blockedUntil) setError('برای امنیت، ۳۰ ثانیه صبر کنید و دوباره تلاش کنید.');
        else setError('رمز والد درست نیست.');
        setPin('');
      }
    } catch {
      setError('ذخیره‌ی امن رمز ممکن نشد؛ دستگاه یا مرورگر را بررسی کنید.');
    } finally { setBusy(false); }
  };

  return <main className="access-screen" dir="rtl">
    <section className="access-card">
      <div className="access-brand"><span><Sparkles size={25}/></span><div><b>ستاره</b><small>همراه خانواده</small></div></div>
      <div className="access-mark"><LockKeyhole size={25}/></div>
      <h1>{isSetup ? 'قفل والد را تنظیم کنید' : 'ورود والدین'}</h1>
      <p>{isSetup ? 'یک رمز ۴ تا ۶ رقمی انتخاب کنید. این رمز فقط روی همین دستگاه نگهداری می‌شود.' : 'برای مدیریت کارها، جایزه‌ها و اطلاعات خانواده، رمز والد را وارد کنید.'}</p>
      <form className="access-form" onSubmit={event => void submit(event)}>
        <label>رمز والد<input autoFocus inputMode="numeric" autoComplete="new-password" type="password" value={pin} onChange={event => setPin(normalizePin(event.target.value))} placeholder="••••" minLength={4} maxLength={6} required/></label>
        {isSetup && <label>تکرار رمز والد<input inputMode="numeric" autoComplete="new-password" type="password" value={confirmation} onChange={event => setConfirmation(normalizePin(event.target.value))} placeholder="••••" minLength={4} maxLength={6} required/></label>}
        {(error || (!isSetup && Date.now() < blockedUntil)) && <div className="access-error" role="alert">{error || 'برای امنیت، تا پایان زمان انتظار صبر کنید.'}</div>}
        <button className="primary-btn access-submit" disabled={busy || (!isSetup && Date.now() < blockedUntil)}><KeyRound size={18}/>{busy ? 'در حال بررسی…' : isSetup ? 'ذخیره و ورود' : 'ورود به حالت والد'}</button>
      </form>
      {isSetup ? <div className="access-safety"><ShieldCheck size={17}/> هر گوشی رمز جداگانه دارد. این قفل اطلاعات را رمزگذاری نمی‌کند؛ از رمز ساده و تکراری پرهیز کنید.</div> : <>
        {childrenList.length > 0 && <div className="kid-entry"><div className="kid-entry-heading">ورود کودک</div><div className="kid-entry-list">{childrenList.map(child => <button key={child.id} onClick={() => onKidMode(child.id)}><span className={`kid-entry-avatar ${child.color}`}>{child.photo ? <img src={child.photo} alt=""/> : child.avatar}</span><span>{child.name}</span><ArrowRight size={16}/></button>)}</div></div>}
        <div className="access-safety"><ShieldCheck size={17}/> اطلاعات روی دستگاه ذخیره می‌شود و در صورت استفاده از اتصال ابری، به Firebase نیز ارسال می‌شود؛ رمز والد همگام نمی‌شود.</div>
      </>}
    </section>
  </main>;
}
