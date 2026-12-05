import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { CloudStatus, FamilyDocument, FamilyFirebaseConfig } from './cloud';
import { createFamilyAccount, friendlyFirebaseError, loginFamilyAccount, logoutFamilyAccount, readFirebaseConfig, storeFirebaseConfig, watchAuth, watchFamilyData, writeFamilyData } from './cloud';
import CloudSettings from './CloudSettings';
import CashoutForm from './CashoutForm';
import AccessGate from './AccessGate';
import ParentGuide from './ParentGuide';
import GettingStarted from './GettingStarted';
import ChildTask from './ChildTask';
import RotationPlans from './RotationPlans';
import type { RotationPlan } from './RotationPlans';
import { isEvidencePhoto, MAX_EVIDENCE_PHOTOS_TOTAL, MAX_EVIDENCE_TEXT_LENGTH } from './taskEvidence';
import QuranJournal from './QuranJournal';
import type { QuranEntry } from './QuranJournal';
import { normalizeJalaliDate } from './jalaliDate';
import { hasParentPin } from './parentAccess';
import { configureDailyReminder } from './reminders';
import { sameSerializedJson } from './jsonEquality';
import { saturdayFirstWeekday } from './weekdays';
import { saveBackup } from './backup';
import type { FormEvent, ReactNode } from 'react';
import {
  Activity, Bell, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Cloud, CloudOff,
  Coins, Download, Dumbbell, FileText, Gift, Heart, House, Languages, LockKeyhole, Menu,
  Pencil, Plus, Search, Settings, ShieldCheck, Sparkles, Star, Target, Trash2,
  Trophy, Users, Wallet, X, BookOpen, BookMarked,
} from 'lucide-react';

type Child = { id: string; name: string; birthDate: string; avatar: string; color: string; balance: number; photo?: string; interests?: string; note?: string };
type TaskStatus = 'pending' | 'done';
type TaskStep = { title: string; done: boolean };
type Task = { id: string; title: string; childId: string; points: number; status: TaskStatus; category: string; date: string; dayKey: string; routineId?: string; submitted?: boolean; steps?: TaskStep[]; evidenceText?: string; evidencePhoto?: string; rotationId?: string };
type RewardRequest = { id: string; childId: string; rewardId: string; title: string; points: number; status: 'pending' | 'approved' | 'declined' | 'reversed'; time: string };
type Routine = { id: string; title: string; childId: string; points: number; category: string; active: boolean; days?: number[]; steps?: string[] };
type Reward = { id: string; title: string; points: number; emoji: string; color: string };
type ActivityItem = { id: string; text: string; detail: string; time: string; kind: 'earn' | 'spend' | 'task'; points?: number; money?: number; childId?: string; taskId?: string; requestId?: string; action?: 'task-earn' | 'reward-spend' | 'cashout' | 'adjustment' | 'task-submit' | 'undo'; delta?: number; reversedBy?: string; reversalOf?: string; paymentStatus?: 'pending' | 'paid'; deliveryStatus?: 'pending' | 'delivered'; dayKey?: string };
type AppData = { version: number; children: Child[]; tasks: Task[]; routines: Routine[]; rewards: Reward[]; requests?: RewardRequest[]; activity: ActivityItem[]; pointsToToman: number; dayKey: string; routinesPaused?: boolean; quranEntries?: QuranEntry[]; rotations?: RotationPlan[] };
type Tab = 'خانه' | 'فرزندان' | 'کارها' | 'جایزه‌ها' | 'گزارش' | 'تنظیمات';
type ModalType = 'child' | 'task' | 'routine' | 'reward' | 'adjustment' | null;

const STORAGE_KEY = 'setareh-family-data-v2';
const REMINDER_KEY = 'setareh-daily-reminder-v1';
const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const jalaliWeekday = () => saturdayFirstWeekday(new Date());
const routineScheduleLabel = (days?: number[]) => !days || days.length === 7 ? 'هر روز' : days.map(day => WEEKDAYS[day]).filter(Boolean).join('، ');
const SEED_CHILDREN: Child[] = [
  { id: 'child-mh', name: 'محمد حسین', birthDate: '1394-01-26', avatar: '👦🏻', color: 'blue', balance: 0 },
  { id: 'child-mm', name: 'محمد مهدی', birthDate: '1396-12-02', avatar: '🧒🏻', color: 'green', balance: 0 },
  { id: 'child-z', name: 'زهرا', birthDate: '1405-08-12', avatar: '👶🏻', color: 'pink', balance: 0 },
];
const DEFAULT_REWARDS: Reward[] = [
  { id: 'reward-game', title: 'یک ساعت بازی', points: 50, emoji: '🎮', color: 'lavender' },
  { id: 'reward-treat', title: 'انتخاب خوراکی', points: 35, emoji: '🍰', color: 'peach' },
  { id: 'reward-outing', title: 'تفریح خانوادگی', points: 80, emoji: '🛝', color: 'mint' },
];
const uid = () => Math.random().toString(36).slice(2, 10);
const toFa = (n: number) => new Intl.NumberFormat('fa-IR').format(n);
const readReminderPreferences = () => {
  try { const value = JSON.parse(localStorage.getItem(REMINDER_KEY) ?? 'null'); return { enabled: value?.enabled === true, time: typeof value?.time === 'string' ? value.time : '19:00' }; }
  catch { return { enabled: false, time: '19:00' }; }
};
const digitsToLatin = (value: string) => value.replace(/[۰-۹٠-٩]/g, d => String('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(d) % 10));
const jalaliToday = () => {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date());
  const value = (key: string) => Number(parts.find(part => part.type === key)?.value ?? 0);
  return { year: value('year'), month: value('month'), day: value('day') };
};
const todayKey = () => { const { year, month, day } = jalaliToday(); return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`; };
const jalaliKeyForDate = (date: Date) => {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date);
  const part = (type: string) => Number(parts.find(item => item.type === type)?.value ?? 0);
  return `${part('year')}-${String(part('month')).padStart(2, '0')}-${String(part('day')).padStart(2, '0')}`;
};
const isValidJalaliDate = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return false;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  if (year < 1200 || year > 1500 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const offset = month <= 6 ? (month - 1) * 31 + day - 1 : month <= 11 ? 186 + (month - 7) * 30 + day - 1 : 336 + day - 1;
  const approximate = Date.UTC(year + 621, 2, 20) + offset * 86_400_000;
  const calendar = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  const matchesJalaliDay = [-2, -1, 0, 1, 2].some(delta => {
    const parts = calendar.formatToParts(new Date(approximate + delta * 86_400_000));
    const part = (type: string) => Number(parts.find(item => item.type === type)?.value ?? 0);
    return part('year') === year && part('month') === month && part('day') === day;
  });
  const now = jalaliToday();
  return matchesJalaliDay && (year < now.year || (year === now.year && (month < now.month || (month === now.month && day <= now.day))));
};
const todayLabel = () => { const { year, month, day } = jalaliToday(); return `${toFa(day)} ${MONTHS[month - 1]} ${toFa(year)}`; };
const formatBirthDate = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return value;
  const month = Number(match[2]);
  return `${toFa(Number(match[3]))} ${MONTHS[month - 1] ?? ''} ${toFa(Number(match[1]))}`;
};
const prepareChildPhoto = (file: File) => new Promise<string>((resolve, reject) => {
  if (!file.type.startsWith('image/')) { reject(new Error('invalid-image')); return; }
  if (file.size > 8 * 1024 * 1024) { reject(new Error('image-too-large')); return; }
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    URL.revokeObjectURL(objectUrl);
    const canvas = document.createElement('canvas');
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    canvas.width = 320; canvas.height = 320;
    const context = canvas.getContext('2d');
    if (!context) { reject(new Error('image-processing-failed')); return; }
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 320, 320);
    canvas.toBlob(blob => {
      if (!blob) { reject(new Error('image-processing-failed')); return; }
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('image-processing-failed'));
      reader.onerror = () => reject(new Error('image-processing-failed'));
      reader.readAsDataURL(blob);
    }, 'image/jpeg', 0.78);
  };
  image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('image-processing-failed')); };
  image.src = objectUrl;
});
const ageLabel = (birthDate: string) => {
  const parts = birthDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 'تاریخ تولد ثبت نشده';
  const now = jalaliToday();
  let years = now.year - parts[0];
  if (now.month < parts[1] || (now.month === parts[1] && now.day < parts[2])) years -= 1;
  return years < 1 ? 'نوزاد' : `${toFa(years)} ساله`;
};
const toman = (points: number, rate: number) => `${toFa(points * rate)} تومان`;
const createRoutineDefaults = (children: Child[]): Routine[] => {
  const daily = [
    { title: 'درس و گفت‌وگوی درسی', category: 'درس و گفت‌وگو' },
    { title: 'تمرین و حفظ زبان انگلیسی', category: 'زبان انگلیسی' },
    { title: 'حفظ قرآن', category: 'قرآن' },
    { title: 'ورزش روزانه', category: 'ورزش' },
  ];
  return children.flatMap(child => {
    const age = ageLabel(child.birthDate);
    if (age === 'نوزاد') return [];
    return daily.map(item => ({ id: uid(), title: item.title, category: item.category, childId: child.id, points: 1, active: true }));
  });
};
const routineTask = (routine: Routine, day: string): Task => ({
  id: uid(), routineId: routine.id, title: routine.title, childId: routine.childId,
  points: routine.points, steps: routine.steps?.map(title => ({ title, done: false })), status: 'pending', category: routine.category, date: todayLabel(), dayKey: day,
});
const rolloverTasks = (tasks: Task[], routines: Routine[], day: string, paused = false) => {
  if (paused) return tasks;
  const alreadyCreated = new Set(tasks.filter(task => task.dayKey === day && task.routineId).map(task => task.routineId));
  const todaysRoutines = routines.filter(routine => routine.active && (!routine.days || routine.days.includes(jalaliWeekday())) && !alreadyCreated.has(routine.id));
  return [...todaysRoutines.map(routine => routineTask(routine, day)), ...tasks];
};
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const validAppData = (value: unknown): value is AppData => {
  if (!isRecord(value) || value.version !== 2 || !Array.isArray(value.children) || !Array.isArray(value.tasks) || !Array.isArray(value.routines) || !Array.isArray(value.rewards) || !Array.isArray(value.activity) || (value.requests !== undefined && !Array.isArray(value.requests))) return false;
  if (value.quranEntries !== undefined && (!Array.isArray(value.quranEntries) || !value.quranEntries.every(item => isRecord(item) && typeof item.id === 'string' && typeof item.childId === 'string' && ['memorize', 'review', 'listen'].includes(String(item.kind)) && typeof item.surah === 'string' && item.surah.trim().length > 0 && item.surah.length <= 80 && typeof item.from === 'number' && Number.isInteger(item.from) && item.from >= 1 && typeof item.to === 'number' && Number.isInteger(item.to) && item.to >= item.from && item.to <= 286 && typeof item.dayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dayKey) && typeof item.note === 'string' && item.note.length <= 240 && (item.reviewOn === undefined || (typeof item.reviewOn === 'string' && normalizeJalaliDate(item.reviewOn) === item.reviewOn))))) return false;
  if (value.rotations !== undefined && (!Array.isArray(value.rotations) || !value.rotations.every(item => isRecord(item) && typeof item.id === 'string' && item.id.length > 0 && typeof item.title === 'string' && item.title.trim().length > 0 && item.title.length <= 80 && typeof item.category === 'string' && item.category.length > 0 && item.category.length <= 80 && typeof item.points === 'number' && Number.isSafeInteger(item.points) && item.points >= 0 && item.points <= 100000 && Array.isArray(item.childIds) && item.childIds.length <= 100 && item.childIds.every((id: unknown) => typeof id === 'string' && id.length > 0) && new Set(item.childIds).size === item.childIds.length && (item.steps === undefined || (Array.isArray(item.steps) && item.steps.length <= 12 && item.steps.every((step: unknown) => typeof step === 'string' && step.trim().length > 0 && step.length <= 80) && new Set(item.steps).size === item.steps.length))))) return false;
  if (value.routinesPaused !== undefined && typeof value.routinesPaused !== 'boolean') return false;
  if (typeof value.pointsToToman !== 'number' || !Number.isSafeInteger(value.pointsToToman) || value.pointsToToman < 1) return false;
  const validIdName = (item: unknown) => isRecord(item) && typeof item.id === 'string' && typeof item.title === 'string';
  const validTitles = (items: unknown) => Array.isArray(items) && items.length <= 12 && items.every(item => typeof item === 'string' && item.trim().length > 0 && item.length <= 80) && new Set(items).size === items.length;
  const validSteps = (items: unknown) => Array.isArray(items) && items.length <= 12 && items.every(item => isRecord(item) && typeof item.title === 'string' && item.title.trim().length > 0 && item.title.length <= 80 && typeof item.done === 'boolean') && new Set(items.map(item => item.title)).size === items.length;
  const safeInteger = (input: unknown) => typeof input === 'number' && Number.isSafeInteger(input);
  return value.children.every(item => isRecord(item) && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.birthDate === 'string' && typeof item.avatar === 'string' && typeof item.color === 'string' && safeInteger(item.balance) && Number(item.balance) >= 0 && (item.photo === undefined || (typeof item.photo === 'string' && item.photo.startsWith('data:image/jpeg;base64,') && item.photo.length <= 260_000)) && (item.interests === undefined || (typeof item.interests === 'string' && item.interests.length <= 80)) && (item.note === undefined || (typeof item.note === 'string' && item.note.length <= 240)))
    && value.tasks.every(item => validIdName(item) && typeof item.childId === 'string' && safeInteger(item.points) && Number(item.points) >= 0 && (item.status === 'pending' || item.status === 'done') && typeof item.category === 'string' && typeof item.date === 'string' && typeof item.dayKey === 'string' && (item.submitted === undefined || typeof item.submitted === 'boolean') && (item.steps === undefined || validSteps(item.steps)) && (item.evidenceText === undefined || (typeof item.evidenceText === 'string' && item.evidenceText.length <= MAX_EVIDENCE_TEXT_LENGTH)) && (item.evidencePhoto === undefined || isEvidencePhoto(item.evidencePhoto)) && (item.rotationId === undefined || (typeof item.rotationId === 'string' && item.rotationId.length > 0)))
    && value.routines.every(item => validIdName(item) && typeof item.childId === 'string' && safeInteger(item.points) && Number(item.points) >= 0 && typeof item.category === 'string' && typeof item.active === 'boolean' && (item.steps === undefined || validTitles(item.steps)) && (item.days === undefined || (Array.isArray(item.days) && item.days.length > 0 && item.days.every((day: unknown) => safeInteger(day) && Number(day) >= 0 && Number(day) <= 6))))
    && value.rewards.every(item => validIdName(item) && safeInteger(item.points) && Number(item.points) > 0 && typeof item.emoji === 'string' && typeof item.color === 'string')
    && (value.requests === undefined || value.requests.every(item => isRecord(item) && typeof item.id === 'string' && typeof item.childId === 'string' && typeof item.rewardId === 'string' && typeof item.title === 'string' && safeInteger(item.points) && Number(item.points) > 0 && ['pending', 'approved', 'declined', 'reversed'].includes(String(item.status)) && typeof item.time === 'string'))
    && value.activity.every(item => isRecord(item) && typeof item.id === 'string' && typeof item.text === 'string' && typeof item.detail === 'string' && typeof item.time === 'string' && ['earn', 'spend', 'task'].includes(String(item.kind)) && (item.points === undefined || (safeInteger(item.points) && Number(item.points) >= 0)) && (item.money === undefined || (safeInteger(item.money) && Number(item.money) >= 0)) && (item.delta === undefined || safeInteger(item.delta)) && (item.childId === undefined || typeof item.childId === 'string') && (item.taskId === undefined || typeof item.taskId === 'string') && (item.requestId === undefined || typeof item.requestId === 'string') && (item.reversedBy === undefined || typeof item.reversedBy === 'string') && (item.reversalOf === undefined || typeof item.reversalOf === 'string') && (item.paymentStatus === undefined || item.paymentStatus === 'pending' || item.paymentStatus === 'paid') && (item.deliveryStatus === undefined || item.deliveryStatus === 'pending' || item.deliveryStatus === 'delivered') && (item.action === undefined || ['task-earn', 'reward-spend', 'cashout', 'adjustment', 'task-submit', 'undo'].includes(String(item.action))) && (item.dayKey === undefined || typeof item.dayKey === 'string'));
};
const freshData = (): AppData => {
  const children = SEED_CHILDREN.map(child => ({ ...child }));
  const routines = createRoutineDefaults(children);
  const day = todayKey();
  return {
    version: 2,
    children,
    routines,
    tasks: routines.map(routine => routineTask(routine, day)),
    rewards: DEFAULT_REWARDS.map(reward => ({ ...reward })),
    requests: [],
    activity: [],
    pointsToToman: 1000,
    dayKey: day,
  };
};
function loadData(): AppData {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return freshData();
  const saved: unknown = JSON.parse(raw);
  if (!validAppData(saved)) throw new Error('invalid-local-data');
  const day = todayKey();
  return {
    ...saved,
    requests: saved.requests ?? [],
    tasks: saved.dayKey === day ? saved.tasks : rolloverTasks(saved.tasks, saved.routines, day, saved.routinesPaused),
    dayKey: day,
  };
}

function App() {
  const [initial, setInitial] = useState(() => { try { return { data: loadData(), error: false }; } catch { return { data: freshData(), error: true }; } });
  const [data, setData] = useState<AppData>(initial.data);
  const [localSaveFailed, setLocalSaveFailed] = useState(false);
  const localSaveFailedRef = useRef(false);
  const [firebaseConfig, setFirebaseConfig] = useState<FamilyFirebaseConfig | null>(readFirebaseConfig);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const cloudUserRef = useRef<User | null>(null);
  cloudUserRef.current = cloudUser;
  const authStatusRef = useRef<CloudStatus>(readFirebaseConfig() ? 'connecting' : 'unconfigured');
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>(readFirebaseConfig() ? 'signed-out' : 'unconfigured');
  const [cloudMessage, setCloudMessage] = useState('');
  const [cloudReady, setCloudReady] = useState(false);
  const lastCloudState = useRef('');
  const cloudConflict = useRef(false);
  const cloudEpoch = useRef(0);
  const pendingCloudData = useRef<AppData | null>(null);
  const [canUseCloudData, setCanUseCloudData] = useState(false);
  const [cloudWritePending, setCloudWritePending] = useState(false);
  const cloudWritePendingRef = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [accessMode, setAccessMode] = useState<'setup' | 'locked' | 'parent' | 'kid'>(() => hasParentPin() ? 'locked' : 'setup');
  const [recoveryAuthorized, setRecoveryAuthorized] = useState(() => !hasParentPin());
  const [recoveryUnlock, setRecoveryUnlock] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [activeKidId, setActiveKidId] = useState('');
  const [reminderPreferences, setReminderPreferences] = useState(readReminderPreferences);
  const [reminderMessage, setReminderMessage] = useState('');
  const [reminderBusy, setReminderBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('خانه');
  const pageHistory = useRef<Tab[]>([]);
  const rotationDrafts = useRef(new Set<string>());
  const setRotationDraft = useCallback((key: string, dirty: boolean) => { if (dirty) rotationDrafts.current.add(key); else rotationDrafts.current.delete(key); }, []);
  const canLeaveRotation = () => rotationDrafts.current.size === 0 || window.confirm('تغییرات ذخیره‌نشدهٔ نوبت‌بندی از بین می‌روند. ادامه می‌دهید؟');
  useEffect(() => { const warn = (event: BeforeUnloadEvent) => { if (rotationDrafts.current.size) { event.preventDefault(); event.returnValue = ''; } }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, []);
  const [modal, setModal] = useState<ModalType>(null);
  const [cashoutOpen, setCashoutOpen] = useState(false);
  const [editing, setEditing] = useState<Child | Task | Routine | Reward | undefined>();
  const [toast, setToast] = useState('');
  const [selectedChild, setSelectedChild] = useState('all');
  const [showTaskHistory, setShowTaskHistory] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [query, setQuery] = useState('');
  const [reportRange, setReportRange] = useState<'week' | 'month'>('week');
  useEffect(() => {
    if (accessMode !== 'parent') return;
    let timer = window.setTimeout(() => setAccessMode('locked'), 5 * 60_000);
    const resetTimer = () => { window.clearTimeout(timer); timer = window.setTimeout(() => setAccessMode('locked'), 5 * 60_000); };
    const onVisibility = () => { if (document.hidden) setAccessMode('locked'); };
    window.addEventListener('pointerdown', resetTimer);
    window.addEventListener('keydown', resetTimer);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.clearTimeout(timer); window.removeEventListener('pointerdown', resetTimer); window.removeEventListener('keydown', resetTimer); document.removeEventListener('visibilitychange', onVisibility); };
  }, [accessMode]);
  useEffect(() => {
    if (initial.error) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); localSaveFailedRef.current = false; setLocalSaveFailed(false); }
    catch { localSaveFailedRef.current = true; setLocalSaveFailed(true); }
  }, [data, initial.error]);
  useEffect(() => {
    if (!localSaveFailed) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [localSaveFailed]);
  const retryLocalSave = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(dataRef.current)); localSaveFailedRef.current = false; setLocalSaveFailed(false); }
    catch { localSaveFailedRef.current = true; setLocalSaveFailed(true); }
  };
  useEffect(() => {
    if (initial.error) return;
    if (!firebaseConfig) { authStatusRef.current = 'unconfigured'; cloudUserRef.current = null; setCloudUser(null); setCloudStatus('unconfigured'); setCloudReady(false); return; }
    authStatusRef.current = 'connecting';
    setCloudStatus('connecting');
    return watchAuth(firebaseConfig, user => {
      cloudUserRef.current = user;
      authStatusRef.current = user ? 'online' : 'signed-out';
      setCloudUser(user);
      setCloudReady(false);
      setCloudStatus(user ? 'connecting' : 'signed-out');
      lastCloudState.current = '';
      cloudEpoch.current += 1;
      cloudConflict.current = false;
      pendingCloudData.current = null;
      setCanUseCloudData(false);
    }, error => { authStatusRef.current = 'error'; setCloudStatus('error'); setCloudMessage(friendlyFirebaseError(error)); });
  }, [firebaseConfig, initial.error]);
  useEffect(() => {
    if (initial.error || !firebaseConfig || !cloudUser) return;
    setCloudReady(false);
    setCloudStatus('connecting');
    lastCloudState.current = JSON.stringify(data);
    let firstSnapshot = true;
    const unsubscribe = watchFamilyData(firebaseConfig, cloudUser.uid, data as unknown as FamilyDocument, remote => {
      let incoming = remote as AppData;
      if (!validAppData(incoming)) {
        setCloudStatus('error'); setCloudMessage('ساختار اطلاعات حساب ابری با این نسخه سازگار نیست.'); return false;
      }
      const remoteSerialized = JSON.stringify(incoming);
      pendingCloudData.current = incoming;
      const currentSerialized = JSON.stringify(dataRef.current);
      const isFirstSnapshot = firstSnapshot;
      firstSnapshot = false;
      if (cloudConflict.current) { setCanUseCloudData(true); return false; }
      if (sameSerializedJson(remoteSerialized, lastCloudState.current) && !isFirstSnapshot) return true;
      if ((isFirstSnapshot && !sameSerializedJson(currentSerialized, remoteSerialized))
        || (!isFirstSnapshot && !sameSerializedJson(currentSerialized, lastCloudState.current) && !sameSerializedJson(currentSerialized, remoteSerialized))) {
        cloudEpoch.current += 1;
        cloudConflict.current = true;
        setCanUseCloudData(true);
        setCloudReady(false);
        setCloudStatus('error');
        setCloudMessage('نسخهٔ این دستگاه با نسخهٔ ابری متفاوت است. همگام‌سازی متوقف شد؛ ابتدا از اطلاعات این دستگاه پشتیبان بگیرید.');
        return false;
      }
      incoming = { ...incoming, requests: incoming.requests ?? [] };
      const day = todayKey();
      if (incoming.dayKey !== day) incoming = { ...incoming, dayKey: day, tasks: rolloverTasks(incoming.tasks, incoming.routines, day, incoming.routinesPaused) };
      const serialized = JSON.stringify(incoming);
      lastCloudState.current = remoteSerialized;
      pendingCloudData.current = null;
      setCanUseCloudData(false);
      setData(current => JSON.stringify(current) === serialized ? current : incoming);
      setCloudMessage('');
      return true;
    }, () => { if (!cloudConflict.current) { setCloudReady(true); setCloudStatus('online'); } }, error => {
      setCloudStatus('error'); setCloudMessage(friendlyFirebaseError(error));
    });
    return () => unsubscribe();
  }, [firebaseConfig, cloudUser, initial.error]);
  useEffect(() => {
    if (!firebaseConfig || !cloudUser || !cloudReady || cloudStatus !== 'online' || cloudWritePending) return;
    const serialized = JSON.stringify(data);
    if (sameSerializedJson(serialized, lastCloudState.current)) return;
    const timer = window.setTimeout(() => {
      const baseSerialized = lastCloudState.current;
      if (!baseSerialized || cloudConflict.current) return;
      const base = JSON.parse(baseSerialized) as FamilyDocument;
      const epoch = cloudEpoch.current;
      cloudWritePendingRef.current = true;
      setCloudWritePending(true);
      void writeFamilyData(firebaseConfig, cloudUser.uid, data as unknown as FamilyDocument, base).then(() => {
        if (cloudConflict.current || epoch !== cloudEpoch.current) return;
        if (sameSerializedJson(lastCloudState.current, baseSerialized)) lastCloudState.current = serialized;
        setCloudStatus('online'); setCloudMessage('');
      }).catch(error => {
        if (epoch !== cloudEpoch.current) return;
        cloudEpoch.current += 1;
        cloudConflict.current = true; setCloudReady(false);
        setCloudStatus('error'); setCloudMessage(friendlyFirebaseError(error));
      }).finally(() => { cloudWritePendingRef.current = false; setCloudWritePending(false); });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [data, firebaseConfig, cloudUser, cloudReady, cloudStatus, cloudWritePending]);
  useEffect(() => { if (!toast) return; const id = window.setTimeout(() => setToast(''), 3200); return () => clearTimeout(id); }, [toast]);
  useEffect(() => {
    const refreshDay = () => setData(current => {
      const day = todayKey();
      if (current.dayKey === day) return current;
      return { ...current, dayKey: day, tasks: rolloverTasks(current.tasks, current.routines, day, current.routinesPaused) };
    });
    const timer = window.setInterval(refreshDay, 60_000);
    window.addEventListener('focus', refreshDay);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refreshDay); };
  }, []);

  const todayTasks = useMemo(() => data.tasks.filter(task => task.dayKey === todayKey()), [data.tasks]);
  const pending = todayTasks.filter(task => task.status === 'pending');
  const finished = todayTasks.filter(task => task.status === 'done');
  const totalPoints = data.children.reduce((sum, child) => sum + child.balance, 0);
  const filteredTasks = data.tasks.filter(task => (showTaskHistory || task.dayKey === todayKey()) && (selectedChild === 'all' || task.childId === selectedChild) && task.title.includes(query));
  const reportPoints = useMemo(() => {
    const count = reportRange === 'week' ? 7 : 30;
    const today = new Date(); today.setHours(12, 0, 0, 0);
    return Array.from({ length: count }, (_, index) => {
      const date = new Date(today); date.setDate(today.getDate() - (count - index - 1));
      const dayKey = jalaliKeyForDate(date);
      const transactions = data.activity.filter(item => item.dayKey === dayKey && item.delta !== undefined);
      const ledgerEarned = transactions.reduce((sum, item) => sum + Math.max(0, item.delta ?? 0), 0);
      const spent = transactions.reduce((sum, item) => sum + Math.max(0, -(item.delta ?? 0)), 0);
      const legacyEarned = data.tasks.filter(task => task.dayKey === dayKey && task.status === 'done' && !data.activity.some(item => item.action === 'task-earn' && item.taskId === task.id)).reduce((sum, task) => sum + task.points, 0);
      const formatter = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'short' });
      return { key: dayKey, label: formatter.format(date), earned: ledgerEarned + legacyEarned, spent, tasks: data.tasks.filter(task => task.dayKey === dayKey && task.status === 'done').length };
    });
  }, [data.activity, data.tasks, reportRange]);
  const navItems: { label: Tab; icon: typeof House }[] = [
    { label: 'خانه', icon: House }, { label: 'فرزندان', icon: Users }, { label: 'کارها', icon: CheckCircle2 },
    { label: 'جایزه‌ها', icon: Gift }, { label: 'گزارش', icon: Activity }, { label: 'تنظیمات', icon: Settings },
  ];
  const openModal = (type: ModalType, item?: Child | Task | Routine | Reward) => { setEditing(item); setModal(type); };
  const closeModal = () => { setModal(null); setEditing(undefined); };
  const setPage = (next: Tab) => {
    if (next !== tab && tab === 'کارها' && !canLeaveRotation()) return;
    if (next !== tab) { pageHistory.current = next === 'خانه' ? [] : [...pageHistory.current, tab].slice(-20); setTab(next); }
    setMobileMenu(false);
  };
  const backHandler = useRef<(allowExit: boolean) => void>(() => {});
  backHandler.current = (allowExit) => {
    if (initial.error) {
      if (recoveryUnlock) { setRecoveryUnlock(false); return; }
    } else if (accessMode === 'kid') { setAccessMode('locked'); return; }
    else if (accessMode === 'setup' && hasParentPin()) { if (window.confirm('از تغییر رمز صرف‌نظر شود؟')) setAccessMode('parent'); return; }
    else if (accessMode === 'parent') {
      if (cashoutOpen || modal) {
        if (!window.confirm('از این صفحه خارج شوید؟ تغییرات ذخیره‌نشده از بین می‌روند.')) return;
        if (cashoutOpen) setCashoutOpen(false); else closeModal();
        return;
      }
      if (mobileMenu) { setMobileMenu(false); return; }
      if (tab !== 'خانه' || pageHistory.current.length) {
        if (tab === 'کارها' && !canLeaveRotation()) return;
        const previous = pageHistory.current.pop() ?? 'خانه';
        if (previous === 'خانه') pageHistory.current = [];
        setTab(previous);
        return;
      }
    }
    if (allowExit && window.confirm(localSaveFailedRef.current ? 'ذخیره روی دستگاه انجام نشده و با خروج ممکن است تغییرات از بین بروند. با این وجود خارج شوید؟' : 'از برنامه خارج شوید؟')) void NativeApp.exitApp();
  };
  useEffect(() => {
    let disposed = false;
    let removeListener: (() => Promise<void>) | undefined;
    if (Capacitor.isNativePlatform()) {
      void NativeApp.addListener('backButton', () => backHandler.current(true)).then(handle => {
        if (disposed) void handle.remove(); else removeListener = () => handle.remove();
      }).catch(() => setToast('فعال‌سازی دکمه بازگشت ممکن نشد.'));
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); backHandler.current(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => { disposed = true; if (removeListener) void removeListener(); window.removeEventListener('keydown', onKey); };
  }, []);

  const approveTask = (task: Task) => {
    const child = data.children.find(item => item.id === task.childId);
    if (!child || task.status === 'done') return;
    if (!Number.isSafeInteger(child.balance + task.points)) { setToast('موجودی ستاره از محدودهٔ مجاز بیشتر می‌شود.'); return; }
    setData(current => {
      const currentTask = current.tasks.find(item => item.id === task.id);
      const currentChild = current.children.find(item => item.id === currentTask?.childId);
      if (!currentTask || currentTask.status === 'done' || !currentChild || !Number.isSafeInteger(currentChild.balance + currentTask.points)) return current;
      return {
        ...current,
        children: current.children.map(item => item.id === currentChild.id ? { ...item, balance: item.balance + currentTask.points } : item),
        tasks: current.tasks.map(item => item.id === currentTask.id ? { ...item, status: 'done' } : item),
        activity: [{ id: uid(), text: currentTask.title, detail: currentTask.points ? `${currentChild.name} · ${toFa(currentTask.points)} ستاره گرفت` : `${currentChild.name} · فعالیت بدون ستاره ثبت شد`, points: currentTask.points, delta: currentTask.points, childId: currentChild.id, taskId: currentTask.id, action: 'task-earn', time: `امروز، ${new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' }).format(new Date())}`, dayKey: todayKey(), kind: currentTask.points ? 'earn' : 'task' }, ...current.activity],
      };
    });
    setToast(task.points ? `آفرین به ${child.name}! ${toFa(task.points)} ستاره (${toman(task.points, data.pointsToToman)}) به حسابش اضافه شد.` : `فعالیت ${child.name} بدون ستاره ثبت شد؛ دربارهٔ تجربه‌اش گفت‌وگو کنید.`);
  };
  const redeemReward = (reward: Reward, child: Child) => {
    if (child.balance < reward.points) { setToast(`ستاره‌های ${child.name} برای این جایزه کافی نیست.`); return; }
    setData(current => {
      const currentChild = current.children.find(item => item.id === child.id);
      const currentReward = current.rewards.find(item => item.id === reward.id);
      if (!currentChild || !currentReward || currentChild.balance < currentReward.points) return current;
      return {
        ...current,
        children: current.children.map(item => item.id === currentChild.id ? { ...item, balance: item.balance - currentReward.points } : item),
        activity: [{ id: uid(), text: currentReward.title, detail: `${currentChild.name} · ${toFa(currentReward.points)} ستاره خرج کرد`, points: currentReward.points, delta: -currentReward.points, childId: currentChild.id, action: 'reward-spend', deliveryStatus: 'pending', time: `امروز، ${new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' }).format(new Date())}`, dayKey: todayKey(), kind: 'spend' }, ...current.activity],
      };
    });
    setToast(`جایزه‌ی «${reward.title}» برای ${child.name} ثبت شد.`);
  };
  const cashOutStars = (childId: string, stars: number) => {
    const child = data.children.find(item => item.id === childId);
    if (!child || !Number.isSafeInteger(stars) || stars < 1 || stars > child.balance || !Number.isSafeInteger(stars * data.pointsToToman)) { setToast('تعداد ستاره یا مبلغ تبدیل خارج از محدودهٔ مجاز است.'); return; }
    setData(current => {
      const currentChild = current.children.find(item => item.id === childId);
      if (!currentChild || !Number.isSafeInteger(stars) || stars < 1 || stars > currentChild.balance || !Number.isSafeInteger(stars * current.pointsToToman)) return current;
      const currentMoney = stars * current.pointsToToman;
      return {
        ...current,
        children: current.children.map(item => item.id === childId ? { ...item, balance: item.balance - stars } : item),
        activity: [{ id: uid(), text: 'دریافت پاداش نقدی', detail: `${currentChild.name} · ${toFa(stars)} ستاره تبدیل به ${toman(stars, current.pointsToToman)} شد`, points: stars, money: currentMoney, delta: -stars, childId: childId, action: 'cashout', paymentStatus: 'pending', time: `امروز، ${new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' }).format(new Date())}`, dayKey: todayKey(), kind: 'spend' }, ...current.activity],
      };
    });
    setCashoutOpen(false);
    setToast(`${toFa(stars)} ستاره‌ی ${child.name} با موفقیت به ${toman(stars, data.pointsToToman)} تبدیل شد.`);
  };
  const saveChild = (input: Omit<Child, 'id' | 'balance'>, id?: string) => {
    if (id) {
      setData(current => ({ ...current, children: current.children.map(child => child.id === id ? { ...child, ...input } : child) }));
      setToast('اطلاعات فرزند ویرایش شد.');
    } else {
      const child: Child = { id: uid(), ...input, balance: 0 };
      setData(current => ({ ...current, children: [...current.children, child] }));
      setToast(`${child.name} به خانواده اضافه شد.`);
    }
    closeModal();
  };
  const removeChild = (child: Child) => {
    if (!window.confirm(`«${child.name}» حذف شود؟ موجودی، برنامه‌ها و کارهای انجام‌نشده حذف می‌شوند؛ سابقهٔ کارهای تکمیل‌شده و تراکنش‌ها حفظ می‌شود.`)) return;
    setData(current => ({
      ...current,
      children: current.children.filter(item => item.id !== child.id),
      routines: current.routines.filter(item => item.childId !== child.id),
      rotations: current.rotations?.map(plan => ({ ...plan, childIds: plan.childIds.filter(id => id !== child.id) })),
      tasks: current.tasks.filter(item => item.childId !== child.id || item.status === 'done'),
      requests: (current.requests ?? []).map(item => item.childId === child.id && item.status === 'pending' ? { ...item, status: 'declined' as const } : item),
    }));
    setToast(`${child.name} حذف شد؛ سابقهٔ کارهای تکمیل‌شده و تراکنش‌ها حفظ شد.`);
  };
  const saveTask = (input: Omit<Task, 'id' | 'status' | 'date' | 'dayKey' | 'routineId'>, id?: string) => {
    const existing = id ? data.tasks.find(task => task.id === id && task.status === 'pending') : undefined;
    if (existing && existing.rotationId && existing.childId !== input.childId) { setToast('فرزند کار نوبتی قابل تغییر نیست؛ برای تغییر نوبت از بخش نوبت‌بندی استفاده کنید.'); return; }
    if (existing && existing.childId !== input.childId && (existing.evidenceText || existing.evidencePhoto)) { setToast('برای حفظ حریم خصوصی، کار دارای توضیح یا عکس را به فرزند دیگری منتقل نکنید؛ کار تازه بسازید.'); return; }
    if (id) setData(current => ({ ...current, tasks: current.tasks.map(task => task.id === id && task.status === 'pending' ? { ...task, ...input } : task) }));
    else setData(current => ({ ...current, tasks: [{ id: uid(), ...input, status: 'pending', date: todayLabel(), dayKey: todayKey() }, ...current.tasks] }));
    setToast(id ? 'کار ویرایش شد.' : 'کار تازه برای امروز ثبت شد.'); closeModal();
  };
  const addActivityParts = (type: 'task' | 'routine', titles: string[], childId: string, category: string, points: number, days: number[]) => {
    if (!titles.length || !childId || !Number.isSafeInteger(points) || points < 0 || points > 100000 || (type === 'routine' && !days.length)) return;
    const existing = type === 'routine' ? data.routines.filter(item => item.childId === childId && item.active) : data.tasks.filter(item => item.childId === childId && item.dayKey === todayKey());
    if (existing.some(item => titles.includes(item.title)) && !window.confirm('یک یا چند عنوان برای این فرزند از قبل وجود دارد. موارد جدید جداگانه اضافه شوند؟')) return;
    const day = todayKey();
    if (type === 'routine') {
      const routines: Routine[] = titles.map(title => ({ id: uid(), title, childId, category, points, days: [...days], active: true }));
      const dueToday = days.includes(jalaliWeekday());
      setData(current => ({ ...current, routines: [...current.routines, ...routines], tasks: [...(dueToday && !current.routinesPaused ? routines.map(routine => routineTask(routine, day)) : []), ...current.tasks] }));
    } else {
      const tasks: Task[] = titles.map(title => ({ id: uid(), title, childId, category, points, status: 'pending', date: todayLabel(), dayKey: day }));
      setData(current => ({ ...current, tasks: [...tasks, ...current.tasks] }));
    }
    setToast(`${toFa(titles.length)} فعالیت جداگانه اضافه شد.`);
    closeModal();
  };
  const removeTask = (task: Task) => {
    if (task.status === 'done') return;
    if (!window.confirm(`کار «${task.title}» حذف شود؟${task.evidenceText || task.evidencePhoto ? ' توضیح و عکس ثبت‌شده برای این کار نیز حذف می‌شود.' : ''}`)) return;
    setData(current => ({ ...current, tasks: current.tasks.filter(item => item.id !== task.id || item.status === 'done') }));
    setToast('کار حذف شد.');
  };
  const saveRoutine = (input: Omit<Routine, 'id' | 'active'>, id?: string) => {
    if (id) {
      const todayEvidence = data.tasks.filter(task => task.routineId === id && task.status === 'pending' && task.dayKey === todayKey() && (task.evidenceText || task.evidencePhoto));
      if (todayEvidence.some(task => task.childId !== input.childId)) { setToast('برنامهٔ دارای توضیح یا عکس امروز را به فرزند دیگری منتقل نکنید؛ برنامهٔ تازه بسازید.'); return; }
      if (todayEvidence.length && (!data.routines.find(routine => routine.id === id)?.active || (input.days && !input.days.includes(jalaliWeekday())))) { setToast('تغییر روز، کار امروز و توضیح یا عکس آن را حذف می‌کند؛ ابتدا از اطلاعات پشتیبان بگیرید و کار امروز را جداگانه بررسی کنید.'); return; }
      setData(current => {
        const existing = current.routines.find(routine => routine.id === id);
        if (!existing) return current;
        const updated = { ...existing, ...input };
        const dueToday = updated.active && (!updated.days || updated.days.includes(jalaliWeekday()));
        let tasks = current.tasks.map(task => task.routineId === id && task.status === 'pending' && task.dayKey === todayKey() && dueToday ? { ...task, ...input, steps: input.steps?.map(title => ({ title, done: task.steps?.find(step => step.title === title)?.done ?? false })), submitted: existing.childId === input.childId && existing.title === input.title && existing.category === input.category && existing.points === input.points && JSON.stringify(existing.days ?? []) === JSON.stringify(input.days ?? []) && JSON.stringify(existing.steps ?? []) === JSON.stringify(input.steps ?? []) ? task.submitted : false } : task);
        if (!dueToday) tasks = tasks.filter(task => !(task.routineId === id && task.status === 'pending' && task.dayKey === todayKey()));
        else if (!current.routinesPaused && !tasks.some(task => task.routineId === id && task.dayKey === todayKey())) tasks = [routineTask(updated, todayKey()), ...tasks];
        return { ...current, routines: current.routines.map(routine => routine.id === id ? updated : routine), tasks };
      });
      setToast('برنامه‌ی تکرار و روزهای آن ویرایش شد.');
    } else {
      const routine: Routine = { id: uid(), ...input, active: true };
      const dueToday = !routine.days || routine.days.includes(jalaliWeekday());
      setData(current => ({ ...current, routines: [...current.routines, routine], tasks: dueToday && !current.routinesPaused ? [routineTask(routine, todayKey()), ...current.tasks] : current.tasks }));
      setToast(data.routinesPaused ? 'برنامه ذخیره شد؛ تا پایان توقف موقت کار خودکار ساخته نمی‌شود.' : dueToday ? 'برنامه‌ی روزانه اضافه شد.' : 'برنامه ذخیره شد و در روزهای انتخاب‌شده اجرا می‌شود.');
    }
    closeModal();
  };
  const createRotation = (input: Omit<RotationPlan, 'id'>): boolean => {
    if (!input.title.trim() || input.title.length > 80 || !input.category || input.category.length > 80 || !Number.isSafeInteger(input.points) || input.points < 0 || input.points > 100000 || input.childIds.length < 2 || input.childIds.length > 100 || new Set(input.childIds).size !== input.childIds.length || input.childIds.some(id => !id || !data.children.some(child => child.id === id && ageLabel(child.birthDate) !== 'نوزاد')) || (input.steps && (input.steps.length > 12 || new Set(input.steps).size !== input.steps.length || input.steps.some(step => !step.trim() || step.length > 80)))) return false;
    if ((data.rotations ?? []).some(plan => plan.title === input.title) && !window.confirm('نوبت‌بندی دیگری با همین عنوان وجود دارد. نوبت‌بندی جدید جداگانه ساخته شود؟')) return false;
    setData(current => ({ ...current, rotations: [...(current.rotations ?? []), { ...input, id: uid() }] }));
    setToast('نوبت‌بندی ذخیره شد؛ هنوز کاری واگذار نشده است.'); return true;
  };
  const editRotation = (original: RotationPlan, input: Omit<RotationPlan, 'id'>): boolean => {
    const isValid = (current: AppData) => {
      const existing = (current.rotations ?? []).find(plan => plan.id === original.id);
      return Boolean(existing && sameSerializedJson(JSON.stringify(existing), JSON.stringify(original)) && input.title.trim() && input.title.length <= 80 && input.category && input.category.length <= 80 && Number.isSafeInteger(input.points) && input.points >= 0 && input.points <= 100000 && input.childIds.length >= 1 && input.childIds.length <= 100 && new Set(input.childIds).size === input.childIds.length && input.childIds.every(id => id && current.children.some(child => child.id === id && ageLabel(child.birthDate) !== 'نوزاد')) && (!input.steps || (input.steps.length <= 12 && new Set(input.steps).size === input.steps.length && input.steps.every(step => step.trim() && step.length <= 80))));
    };
    if (!isValid(dataRef.current)) return false;
    setData(current => !isValid(current) ? current : { ...current, rotations: (current.rotations ?? []).map(plan => plan.id === original.id ? { ...plan, ...input } : plan) });
    setToast('نوبت‌بندی برای واگذاری‌های بعدی ویرایش شد؛ کارهای قبلی تغییر نکردند.'); return true;
  };
  const assignRotation = (id: string) => {
    const plan = (data.rotations ?? []).find(item => item.id === id);
    const validIds = plan?.childIds.filter(childId => data.children.some(child => child.id === childId && ageLabel(child.birthDate) !== 'نوزاد')) ?? [];
    const first = validIds[0];
    if (!plan || !first || data.tasks.some(task => task.rotationId === id && task.status === 'pending')) return;
    const child = data.children.find(item => item.id === first);
    if (!window.confirm(`کار «${plan.title}» به ${child?.name ?? 'فرزند انتخابی'} واگذار شود؟`)) return;
    const taskId = uid();
    setData(current => {
      const currentPlan = (current.rotations ?? []).find(item => item.id === id);
      if (!currentPlan || current.tasks.some(task => task.rotationId === id && task.status === 'pending')) return current;
      const currentIds = currentPlan.childIds.filter(childId => current.children.some(item => item.id === childId && ageLabel(item.birthDate) !== 'نوزاد'));
      if (!currentIds.length || currentIds[0] !== first) return current;
      const task: Task = { id: taskId, rotationId: id, title: currentPlan.title, category: currentPlan.category, points: currentPlan.points, childId: first, status: 'pending', date: todayLabel(), dayKey: todayKey(), steps: currentPlan.steps?.map(title => ({title, done:false})) };
      return { ...current, tasks: [task, ...current.tasks], rotations: (current.rotations ?? []).map(item => item.id === id ? { ...item, childIds: [...currentIds.slice(1), currentIds[0]] } : item) };
    });
  };
  const skipRotation = (id: string) => {
    const plan = (data.rotations ?? []).find(item => item.id === id);
    if (!plan || data.tasks.some(task => task.rotationId === id && task.status === 'pending')) return;
    const available = plan.childIds.filter(childId => data.children.some(child => child.id === childId && ageLabel(child.birthDate) !== 'نوزاد'));
    if (available.length < 2 || !window.confirm(`نوبت ${data.children.find(child => child.id === available[0])?.name ?? 'این فرزند'} رد شود؟ کاری ساخته نمی‌شود و ستاره‌ها تغییر نمی‌کنند.`)) return;
    setData(current => {
      const currentPlan = (current.rotations ?? []).find(item => item.id === id);
      if (!currentPlan || current.tasks.some(task => task.rotationId === id && task.status === 'pending')) return current;
      const ids = currentPlan.childIds.filter(childId => current.children.some(child => child.id === childId && ageLabel(child.birthDate) !== 'نوزاد'));
      if (ids.length < 2 || ids[0] !== available[0]) return current;
      return { ...current, rotations: (current.rotations ?? []).map(item => item.id === id ? { ...item, childIds: [...ids.slice(1), ids[0]] } : item) };
    });
  };
  const removeRotation = (id: string) => {
    if (!window.confirm('این نوبت‌بندی حذف شود؟ کارهای واگذارشده، گزارش‌ها، سابقه و ستاره‌ها حفظ می‌شوند.')) return;
    setData(current => ({ ...current, rotations: (current.rotations ?? []).filter(item => item.id !== id) }));
  };
  const togglePauseRoutines = () => {
    const paused = !data.routinesPaused;
    const message = paused
      ? 'برنامه‌های تکراری موقتاً متوقف شوند؟ کارهای امروز، درخواست‌ها، سابقه و ستاره‌ها حذف نمی‌شوند.'
      : 'برنامه‌های تکراری از سر گرفته شوند؟ برنامه‌های فعال امروز که هنوز ساخته نشده‌اند اضافه می‌شوند.';
    if (!window.confirm(message)) return;
    setData(current => {
      const nextPaused = !current.routinesPaused;
      return { ...current, routinesPaused: nextPaused, tasks: nextPaused ? current.tasks : rolloverTasks(current.tasks, current.routines, todayKey()) };
    });
    setToast(paused ? 'برنامه‌های تکراری موقتاً متوقف شدند؛ کارهای امروز باقی ماندند.' : 'برنامه‌های تکراری از سر گرفته شدند.');
  };
  const toggleRoutine = (routine: Routine) => {
    const dueToday = !routine.days || routine.days.includes(jalaliWeekday());
    setData(current => {
      const enabled = !routine.active;
      const hasTodayTask = current.tasks.some(task => task.routineId === routine.id && task.dayKey === todayKey());
      const tasks = enabled && dueToday && !current.routinesPaused && !hasTodayTask ? [routineTask({ ...routine, active: true }, todayKey()), ...current.tasks] : current.tasks;
      return { ...current, routines: current.routines.map(item => item.id === routine.id ? { ...item, active: enabled } : item), tasks };
    });
    setToast(routine.active ? 'این برنامه از فردا متوقف می‌شود.' : data.routinesPaused ? 'برنامه فعال است و پس از پایان توقف موقت اجرا می‌شود.' : dueToday ? 'برنامه فعال شد و کار امروز هم اضافه شد.' : 'برنامه فعال شد و در روزهای انتخاب‌شده اجرا می‌شود.');
  };
  const removeRoutine = (routine: Routine) => {
    if (!window.confirm(`برنامه‌ی تکرارشونده‌ی «${routine.title}» حذف شود؟ سابقه‌ی کارهای ثبت‌شده حفظ می‌شود.`)) return;
    setData(current => ({ ...current, routines: current.routines.filter(item => item.id !== routine.id), tasks: current.tasks.map(task => task.routineId === routine.id ? { ...task, routineId: undefined } : task) }));
    setToast('برنامه‌ی روزانه حذف شد؛ سابقه‌ی کارها حفظ شد.');
  };
  const saveReward = (title: string, points: number, emoji: string, id?: string) => {
    if (id) setData(current => ({ ...current, rewards: current.rewards.map(reward => reward.id === id ? { ...reward, title, points, emoji } : reward) }));
    else setData(current => ({ ...current, rewards: [...current.rewards, { id: uid(), title, points, emoji, color: 'lavender' }] }));
    setToast(id ? 'جایزه ویرایش شد.' : 'جایزه‌ی تازه ساخته شد.'); closeModal();
  };
  const removeReward = (reward: Reward) => {
    if (!window.confirm(`جایزه‌ی «${reward.title}» حذف شود؟`)) return;
    setData(current => ({ ...current, rewards: current.rewards.filter(item => item.id !== reward.id) }));
    setToast('جایزه حذف شد.');
  };
  const removeTaskPhoto = (task: Task) => {
    if (!task.evidencePhoto || !window.confirm(`عکس کار «${task.title}» حذف شود؟ متن، وضعیت کار و ستاره‌ها حفظ می‌شوند؛ عکس قابل بازگردانی نیست مگر در پشتیبان قبلی.`)) return;
    setData(current => ({ ...current, tasks: current.tasks.map(item => item.id === task.id && item.evidencePhoto === task.evidencePhoto ? { ...item, evidencePhoto: undefined } : item) }));
  };
  const toggleTaskStep = (taskId: string, childId: string, index: number) => {
    setData(current => ({ ...current, tasks: current.tasks.map(task => task.id === taskId && task.childId === childId && task.status === 'pending' && !task.submitted && (task.dayKey === todayKey() || Boolean(task.rotationId)) && task.steps?.[index] ? { ...task, steps: task.steps.map((step, i) => i === index ? { ...step, done: !step.done } : step) } : task) }));
  };
  const updateTaskEvidence = (taskId: string, childId: string, change: { text?: string; photo?: string | null }): boolean => {
    const allowed = (current: AppData) => {
      const task = current.tasks.find(item => item.id === taskId && item.childId === childId && (item.dayKey === todayKey() || Boolean(item.rotationId)) && item.status === 'pending' && !item.submitted);
      if (!task || (change.text !== undefined && change.text.length > MAX_EVIDENCE_TEXT_LENGTH)) return false;
      if (change.photo) {
        if (!isEvidencePhoto(change.photo)) return false;
        const others = current.tasks.reduce((sum, item) => sum + (item.id === taskId ? 0 : item.evidencePhoto?.length ?? 0), 0);
        if (others + change.photo.length > MAX_EVIDENCE_PHOTOS_TOTAL) return false;
      }
      return true;
    };
    if (!allowed(dataRef.current)) return false;
    setData(current => !allowed(current) ? current : { ...current, tasks: current.tasks.map(task => task.id !== taskId ? task : { ...task, ...(change.text !== undefined ? { evidenceText: change.text || undefined } : {}), ...(change.photo !== undefined ? { evidencePhoto: change.photo ?? undefined } : {}) }) });
    return true;
  };
  const submitTaskForApproval = (taskId: string, childId: string) => {
    setData(current => {
      const task = current.tasks.find(item => item.id === taskId && item.childId === childId && item.status === 'pending' && !item.submitted);
      if (!task) return current;
      const childName = current.children.find(child => child.id === childId)?.name ?? '';
      return { ...current, tasks: current.tasks.map(item => item.id === taskId ? { ...item, submitted: true } : item), activity: [{ id: uid(), text: `درخواست تأیید: ${task.title}`, detail: `${childName} کار را برای بررسی والد فرستاد`, childId, taskId: task.id, action: 'task-submit', time: todayLabel(), dayKey: todayKey(), kind: 'task' }, ...current.activity] };
    });
    setToast('درخواست برای والد فرستاده شد؛ پس از تأیید، ستاره‌ها اضافه می‌شوند.');
  };
  const requestReward = (reward: Reward, childId: string) => {
    const request: RewardRequest = { id: uid(), childId, rewardId: reward.id, title: reward.title, points: reward.points, status: 'pending', time: todayLabel() };
    setData(current => {
      const child = current.children.find(item => item.id === childId);
      const currentReward = current.rewards.find(item => item.id === reward.id);
      if (!child || !currentReward || child.balance < currentReward.points || current.requests?.some(item => item.childId === childId && item.rewardId === reward.id && item.status === 'pending')) return current;
      return { ...current, requests: [{ ...request, title: currentReward.title, points: currentReward.points }, ...(current.requests ?? [])] };
    });
    setToast('درخواست جایزه برای والد فرستاده شد.');
  };
  const approveRewardRequest = (requestId: string) => {
    const request = data.requests?.find(item => item.id === requestId && item.status === 'pending');
    const child = data.children.find(item => item.id === request?.childId);
    if (!request || !child || child.balance < request.points) { setToast('موجودی ستاره برای تأیید این درخواست کافی نیست.'); return; }
    setData(current => {
      const currentRequest = current.requests?.find(item => item.id === requestId && item.status === 'pending');
      const currentChild = current.children.find(item => item.id === currentRequest?.childId);
      if (!currentRequest || !currentChild || currentChild.balance < currentRequest.points) return current;
      return { ...current, children: current.children.map(item => item.id === currentChild.id ? { ...item, balance: item.balance - currentRequest.points } : item), requests: (current.requests ?? []).map(item => item.id === requestId ? { ...item, status: 'approved' } : item), activity: [{ id: uid(), text: currentRequest.title, detail: `${currentChild.name} · ${toFa(currentRequest.points)} ستاره خرج کرد`, points: currentRequest.points, delta: -currentRequest.points, childId: currentChild.id, requestId: currentRequest.id, action: 'reward-spend', deliveryStatus: 'pending', time: todayLabel(), dayKey: todayKey(), kind: 'spend' }, ...current.activity] };
    });
    setToast('درخواست تأیید شد و ستاره‌ها از موجودی کم شدند.');
  };
  const declineRewardRequest = (requestId: string) => {
    setData(current => ({ ...current, requests: (current.requests ?? []).map(item => item.id === requestId && item.status === 'pending' ? { ...item, status: 'declined' } : item) }));
    setToast('درخواست رد شد؛ ستاره‌ای از موجودی کم نشد.');
  };
  const adjustStars = (childId: string, delta: number, reason: string) => {
    const child = data.children.find(item => item.id === childId);
    if (!child || !Number.isSafeInteger(delta) || delta === 0 || (child.balance + delta < 0 || !Number.isSafeInteger(child.balance + delta)) || !reason.trim()) { setToast('تعداد ستاره یا دلیل اصلاح را بررسی کنید.'); return; }
    setData(current => {
      const currentChild = current.children.find(item => item.id === childId);
      if (!currentChild || currentChild.balance + delta < 0 || !Number.isSafeInteger(currentChild.balance + delta)) return current;
      return { ...current, children: current.children.map(item => item.id === childId ? { ...item, balance: item.balance + delta } : item), activity: [{ id: uid(), text: 'اصلاح دستی ستاره', detail: `${currentChild.name} · ${reason.trim()}`, points: Math.abs(delta), delta, childId, action: 'adjustment', time: todayLabel(), dayKey: todayKey(), kind: delta > 0 ? 'earn' : 'spend' }, ...current.activity] };
    });
    closeModal(); setToast(`موجودی ${child.name} اصلاح شد.`);
  };
  const undoActivity = (activityId: string) => {
    const item = data.activity.find(entry => entry.id === activityId);
    const child = data.children.find(entry => entry.id === item?.childId);
    if (!item || !child || item.delta === undefined || (item.delta === 0 && item.action !== 'task-earn') || item.action === 'undo' || item.reversedBy || (item.paymentStatus === 'paid' || item.deliveryStatus === 'delivered')) { setToast('این تراکنش قابل بازگردانی نیست.'); return; }
    if (child.balance - item.delta < 0 || !Number.isSafeInteger(child.balance - item.delta)) { setToast('برای بازگردانی کافی استاره در موجودی نیست؛ یک تراکنش اصلاحی دستی ثبت کنید.'); return; }
    const reversalId = uid();
    setData(current => {
      const original = current.activity.find(entry => entry.id === activityId);
      const currentChild = current.children.find(entry => entry.id === original?.childId);
      if (!original || !currentChild || original.delta === undefined || original.action === 'undo' || original.reversedBy || (original.paymentStatus === 'paid' || original.deliveryStatus === 'delivered') || currentChild.balance - original.delta < 0 || !Number.isSafeInteger(currentChild.balance - original.delta)) return current;
      const inverse = -original.delta;
      return {
        ...current,
        children: current.children.map(entry => entry.id === currentChild.id ? { ...entry, balance: entry.balance + inverse } : entry),
        tasks: original.taskId ? current.tasks.map(task => task.id === original.taskId && task.status === 'done' ? { ...task, status: 'pending', submitted: false } : task) : current.tasks,
        requests: original.requestId ? (current.requests ?? []).map(request => request.id === original.requestId ? { ...request, status: 'reversed' as const } : request) : current.requests,
        activity: [{ id: reversalId, text: 'بازگردانی تراکنش', detail: `${currentChild.name} · اصلاح «${original.text}»`, points: Math.abs(original.delta), delta: inverse, childId: currentChild.id, action: 'undo', reversalOf: original.id, time: todayLabel(), dayKey: todayKey(), kind: inverse === 0 ? 'task' : inverse > 0 ? 'earn' : 'spend' }, ...current.activity.map(entry => entry.id === original.id ? { ...entry, reversedBy: reversalId } : entry)],
      };
    });
    setToast('تراکنش با یک رویداد اصلاحی بازگردانده شد.');
  };
  const markRewardDelivered = (activityId: string) => {
    if (!window.confirm('جایزه واقعاً تحویل داده شده است؟ پس از ثبت تحویل، بازگردانی این تراکنش ممکن نیست؛ در صورت نیاز اصلاح دستی با دلیل ثبت کنید.')) return;
    setData(current => ({ ...current, activity: current.activity.map(item => item.id === activityId && item.action === 'reward-spend' && item.deliveryStatus === 'pending' && !item.reversedBy ? { ...item, deliveryStatus: 'delivered' as const } : item) }));
  };
  const markCashoutPaid = (activityId: string) => {
    setData(current => ({ ...current, activity: current.activity.map(item => item.id === activityId && item.action === 'cashout' && item.paymentStatus === 'pending' && !item.reversedBy ? { ...item, paymentStatus: 'paid', detail: `${item.detail} · پرداخت شد` } : item) }));
    setToast('پرداخت نقدی انجام‌شده ثبت شد.');
  };
  const useCloudData = () => {
    if (localSaveFailedRef.current) { setToast('ابتدا خطای ذخیرهٔ دستگاه را رفع کنید و از اطلاعات فعلی پشتیبان بگیرید.'); return; }
    const remote = pendingCloudData.current;
    if (!remote || !cloudUser || !cloudConflict.current || cloudWritePending) return;
    if (!window.confirm('نسخهٔ ابری جایگزین اطلاعات این دستگاه شود؟ تغییرات محلی ادغام نمی‌شوند. ابتدا از اطلاعات فعلی پشتیبان بگیرید.')) return;
    const day = todayKey();
    const incoming = { ...remote, requests: remote.requests ?? [], tasks: remote.dayKey === day ? remote.tasks : rolloverTasks(remote.tasks, remote.routines, day, remote.routinesPaused), dayKey: day };
    lastCloudState.current = JSON.stringify(remote);
    pendingCloudData.current = null;
    cloudEpoch.current += 1;
    cloudConflict.current = false;
    setCanUseCloudData(false);
    dataRef.current = incoming;
    setData(incoming);
    setCloudReady(true);
    setCloudStatus('online');
    setCloudMessage('');
    setToast('نسخهٔ ابری روی این دستگاه بارگذاری شد.');
  };
  const saveCloudConfiguration = (configuration: FamilyFirebaseConfig) => {
    storeFirebaseConfig(configuration);
    lastCloudState.current = '';
    setFirebaseConfig(configuration);
    setCloudMessage('');
    setToast('تنظیمات Firebase ذخیره شد. حالا حساب خانواده را بسازید یا وارد شوید.');
  };
  const registerCloudAccount = async (email: string, password: string) => {
    if (!firebaseConfig) return;
    try { await createFamilyAccount(firebaseConfig, email, password); setToast('حساب خانواده ساخته شد و همگام‌سازی آغاز شد. از همین ایمیل و رمز در گوشی‌های دیگر استفاده کنید.'); }
    catch (error) { setCloudMessage(friendlyFirebaseError(error)); }
  };
  const loginCloudAccount = async (email: string, password: string) => {
    if (!firebaseConfig) return;
    try { await loginFamilyAccount(firebaseConfig, email, password); setToast('وارد حساب خانواده شدید؛ اطلاعات در حال همگام‌سازی است.'); }
    catch (error) { setCloudMessage(friendlyFirebaseError(error)); }
  };
  const logoutCloudAccount = async () => {
    if (!firebaseConfig) return;
    try { await logoutFamilyAccount(firebaseConfig); setToast('از حساب ابری خارج شدید؛ اطلاعات همین گوشی باقی می‌ماند.'); }
    catch (error) { setCloudMessage(friendlyFirebaseError(error)); }
  };
  const saveReminderSettings = async () => {
    if (reminderBusy) return;
    setReminderBusy(true);
    try {
      const result = await configureDailyReminder(reminderPreferences.enabled, reminderPreferences.time);
      setReminderMessage(result.message);
      if (result.ok || result.previousCancelled) {
        const preferences = result.previousCancelled ? { ...reminderPreferences, enabled: false } : reminderPreferences;
        if (result.previousCancelled) setReminderPreferences(preferences);
        try { localStorage.setItem(REMINDER_KEY, JSON.stringify(preferences)); }
        catch { setReminderMessage(`${result.message} ذخیرهٔ تنظیم در دستگاه ممکن نشد.`); }
      }
    } finally { setReminderBusy(false); }
  };
  const exportData = async (rawRecovery = false) => {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const text = rawRecovery ? localStorage.getItem(STORAGE_KEY) : JSON.stringify({ format: 'setareh-family-backup-v1', data, firebaseConfig }, null, 2);
      if (text === null) throw new Error('missing data');
      const result = await saveBackup(rawRecovery ? 'setareh-recovery.json' : 'setareh-backup.json', text);
      const message = result === 'saved' ? 'فایل ذخیره شد؛ محل ذخیره را بررسی و یک نسخه امن نگهداری کنید.' : result === 'cancelled' ? 'ذخیره فایل لغو شد؛ هیچ پشتیبانی ذخیره نشد.' : 'دانلود آغاز شد؛ ذخیره شدن فایل را در مرورگر بررسی کنید.';
      if (rawRecovery) setRecoveryError(message); else setToast(message);
    } catch {
      const message = 'ذخیره پشتیبان انجام نشد؛ فضای دستگاه و محل ذخیره را بررسی و دوباره تلاش کنید.';
      if (rawRecovery) setRecoveryError(message); else setToast(message);
    } finally { setBackupBusy(false); }
  };
  const importData = async (file?: File) => {
    if (!file) return;
    if (localSaveFailedRef.current) { setToast('ابتدا خطای ذخیرهٔ دستگاه را رفع کنید و از اطلاعات فعلی پشتیبان بگیرید.'); return; }
    if (cloudWritePendingRef.current || cloudUserRef.current || !['signed-out', 'unconfigured'].includes(authStatusRef.current)) { setToast('پیش از بازیابی، اتصال ابری را بررسی کنید و از حساب ابری خارج شوید.'); return; }
    let imported: AppData;
    try {
      const backup: unknown = JSON.parse(await file.text());
      const candidate = isRecord(backup) && 'data' in backup ? backup.data : backup;
      if (!validAppData(candidate)) throw new Error('invalid file');
      imported = candidate;
    } catch { setToast('فایل پشتیبان معتبر نیست؛ اطلاعات فعلی تغییر نکرد.'); return; }
    if (localSaveFailedRef.current) { setToast('ابتدا خطای ذخیرهٔ دستگاه را رفع کنید و از اطلاعات فعلی پشتیبان بگیرید.'); return; }
    if (cloudWritePendingRef.current || cloudUserRef.current || !['signed-out', 'unconfigured'].includes(authStatusRef.current)) { setToast('پیش از بازیابی، اتصال ابری را بررسی کنید و از حساب ابری خارج شوید.'); return; }
    if (!window.confirm('اطلاعات فعلی با نسخه پشتیبان جایگزین شود؟ ابتدا از اطلاعات کنونی پشتیبان بگیرید. تنظیمات ابری تغییر نمی‌کند.')) return;
    const day = todayKey();
    const restored = { ...imported, requests: imported.requests ?? [], tasks: imported.dayKey === day ? imported.tasks : rolloverTasks(imported.tasks, imported.routines, day, imported.routinesPaused), dayKey: day };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(restored)); }
    catch { setToast('ذخیره پشتیبان روی دستگاه ممکن نشد؛ اطلاعات فعلی تغییر نکرد.'); return; }
    setData(restored);
    setToast('اطلاعات بازیابی شد؛ تنظیمات حساب ابری تغییر نکرد.');
  };

  const recoverLocalBackup = async (file?: File) => {
    if (!file || !recoveryAuthorized) return;
    setRecoveryError('');
    let imported: unknown;
    try {
      const backup: unknown = JSON.parse(await file.text());
      imported = isRecord(backup) && 'data' in backup ? backup.data : backup;
      if (!validAppData(imported)) throw new Error('invalid backup');
    } catch { setRecoveryError('فایل پشتیبان معتبر یا سازگار نیست؛ اطلاعات اصلی تغییر نکرده است.'); return; }
    if (!window.confirm('اطلاعات کنونی دستگاه با این پشتیبان جایگزین شود؟ ابتدا اطلاعات اصلی را دانلود کنید.')) return;
    const recovered = imported as AppData;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(recovered)); }
    catch { setRecoveryError('ذخیرهٔ پشتیبان ممکن نشد؛ اطلاعات اصلی تغییر نکرده است.'); return; }
    const day = todayKey();
    const restored = { ...recovered, requests: recovered.requests ?? [], tasks: recovered.dayKey === day ? recovered.tasks : rolloverTasks(recovered.tasks, recovered.routines, day, recovered.routinesPaused), dayKey: day };
    setData(restored);
    setInitial({ data: restored, error: false });
    setAccessMode(hasParentPin() ? 'parent' : 'setup');
    setToast('اطلاعات دستگاه از پشتیبان بازیابی شد؛ تنظیمات Firebase تغییر نکرده است.');
  };

  if (initial.error && recoveryUnlock) return <AccessGate mode="locked" childrenList={[]} onUnlocked={() => { setRecoveryAuthorized(true); setRecoveryUnlock(false); }} onKidMode={() => {}}/>;
  if (initial.error) return <main className="access-screen" dir="rtl"><section className="access-card"><h1>اطلاعات دستگاه خوانده نشد</h1><p>برای جلوگیری از حذف اطلاعات، ذخیره‌سازی و همگام‌سازی متوقف شد. ابتدا اطلاعات اصلی را دانلود کنید؛ سپس می‌توانید یک پشتیبان معتبر را جایگزین کنید.</p><button className="primary-btn" disabled={backupBusy} onClick={() => void exportData(true)}>{backupBusy ? 'در حال ذخیره…' : 'ذخیره اطلاعات اصلی'}</button>{recoveryAuthorized ? <label className="recovery-import">بازیابی از فایل پشتیبان<input type="file" accept="application/json,.json" onChange={event => { void recoverLocalBackup(event.target.files?.[0]); event.target.value = ''; }}/></label> : <button className="soft-btn recovery-unlock" onClick={() => setRecoveryUnlock(true)}>ورود والد برای بازیابی</button>}<p>در این مرحله تنظیمات حساب ابری تغییر نمی‌کند.</p>{recoveryError && <p role="alert">{recoveryError}</p>}</section></main>;
  if (accessMode === 'setup' || accessMode === 'locked') return <>{localSaveFailed && <LocalSaveWarning onRetry={retryLocalSave}/>}<AccessGate mode={accessMode} childrenList={data.children} onUnlocked={() => setAccessMode('parent')} onKidMode={childId => { setActiveKidId(childId); setAccessMode('kid'); }}/></>
  if (accessMode === 'kid') return <>{localSaveFailed && <LocalSaveWarning onRetry={retryLocalSave}/>}<KidMode child={data.children.find(child => child.id === activeKidId)} tasks={data.tasks} rewards={data.rewards} requests={data.requests ?? []} activity={data.activity} syncMessage={!firebaseConfig || !cloudUser ? 'اطلاعات این کارها فعلاً روی همین دستگاه است؛ برای مشاهده از راه دور اتصال ابری لازم است.' : cloudStatus !== 'online' || !cloudReady ? 'همگام‌سازی آماده نیست؛ تا رفع مشکل، مشاهده از راه دور تضمین نمی‌شود.' : cloudWritePending || !sameSerializedJson(JSON.stringify(data), lastCloudState.current) ? 'تغییرات در انتظار همگام‌سازی هستند؛ برنامه را باز نگه دارید و وضعیت را با والد بررسی کنید.' : 'داده‌ها در این دستگاه همگام نشان داده می‌شوند؛ دریافت روی دستگاه والد را نیز بررسی کنید.'} rate={data.pointsToToman} onSubmitTask={submitTaskForApproval} onToggleStep={toggleTaskStep} onEvidence={updateTaskEvidence} onRequestReward={requestReward} onExit={() => setAccessMode('locked')}/></>;

  const dashboard = <>
    <section className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> فضای گرم خانواده‌ی شما</div><h1>سلام، روزتون پر از <em>لبخند!</em> <span>☀️</span></h1><p>برای خانواده‌تان یک روز پربار و شاد بسازیم.</p></div><button className="primary-btn" onClick={() => openModal('task')}><Plus size={18}/> تعریف کار</button></section>
    <GettingStarted onChildren={() => setPage('فرزندان')} onTasks={() => setPage('کارها')} onSettings={() => setPage('تنظیمات')}/><ParentGuide/>
    <section className="hero-card"><div className="hero-copy"><span className="hero-pill"><Sparkles size={14}/> رشد با مهربانی</span><h2>هر تلاش کوچیک،<br/>یک درخشش بزرگه! <span>✨</span></h2><p>یک ستاره برابر است با {toFa(data.pointsToToman)} تومان جایزه.</p><div className="hero-stats"><div><strong>{toFa(finished.length)}</strong><span>کار انجام‌شده امروز</span></div><i/><div><strong>{toFa(totalPoints)}</strong><span>ستاره بچه‌ها</span></div></div></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="sun-blob">🌟</div><span className="float-star star-one">✦</span><span className="float-star star-two">✧</span><span className="float-star star-three">✦</span><span className="art-sparkle">✧</span></div><div className="hero-decoration">✿</div></section>
    <section className="stats-grid"><StatCard icon={<CheckCircle2/>} label="کارهای امروز در انتظار تأیید" value={toFa(pending.length)} note={pending.length ? 'با تأیید، ستاره اضافه می‌شود' : 'همه‌چیز مرتبه'} tone="amber"/><StatCard icon={<Coins/>} label="موجودی کل ستاره‌ها" value={toFa(totalPoints)} note={toman(totalPoints, data.pointsToToman)} tone="green"/><StatCard icon={<Trophy/>} label="جایزه‌های آماده" value={toFa(data.rewards.length)} note="برای انگیزه‌ی بیشتر" tone="violet"/><StatCard icon={<Target/>} label="اعضای خانواده" value={toFa(data.children.length)} note="هر روز یک قدم بهتر" tone="blue"/></section>
    <div className="dashboard-grid"><section className="panel pending-panel"><div className="section-head"><div><h3>کارهای امروز <span className="small-count">{toFa(pending.length)}</span></h3><p>پس از انجام کار، والد ستاره را تأیید می‌کند.</p></div><button className="text-link" onClick={() => setPage('کارها')}>مدیریت کارها <ChevronLeft size={16}/></button></div>{pending.length ? <div className="task-list">{pending.slice(0, 5).map(task => <TaskRow key={task.id} task={task} child={data.children.find(child => child.id === task.childId)} onApprove={() => approveTask(task)} onEdit={() => openModal(task.routineId ? 'routine' : 'task', task.routineId ? data.routines.find(r => r.id === task.routineId) : task)} onDelete={() => removeTask(task)} onRemovePhoto={() => removeTaskPhoto(task)} rate={data.pointsToToman}/>)}</div> : <EmptyState icon="🎉" title="کار منتظر تأیید نداریم" text="برنامه‌ی فردا آماده است؛ یک کار دیگر هم می‌توانید اضافه کنید." button="تعریف کار" onClick={() => openModal('task')}/>}</section>
      <section className="panel children-panel"><div className="section-head"><div><h3>بچه‌های خانواده</h3><p>ستاره و جایزه‌ی هر نفر.</p></div><button className="round-add" onClick={() => openModal('child')} aria-label="افزودن فرزند"><Plus size={20}/></button></div><div className="child-list">{data.children.map(child => <ChildRow key={child.id} child={child} pointsToToman={data.pointsToToman}/>)}</div><button className="soft-btn full-btn" onClick={() => setPage('فرزندان')}>مدیریت فرزندان <ChevronLeft size={15}/></button></section>
      <section className="panel activity-panel"><div className="section-head"><div><h3>تازه‌های خانواده</h3><p>تلاش‌ها و جایزه‌های اخیر.</p></div><button className="text-link" onClick={() => setPage('گزارش')}>گزارش کامل <ChevronLeft size={16}/></button></div><ActivityList items={data.activity.slice(0, 5)} onUndo={undoActivity} onMarkPaid={markCashoutPaid} onDeliver={markRewardDelivered}/>{!data.activity.length && <p className="empty-inline">با تأیید اولین کار، گزارش اینجا نمایش داده می‌شود.</p>}</section>
      <section className="quote-card"><div className="quote-top"><span className="quote-icon">💛</span><span className="quote-label">یادآوری امروز</span></div><blockquote>«تشویق، تلاش بچه‌ها را به عادت‌های قشنگ تبدیل می‌کند.»</blockquote><div className="quote-bottom"><span/> یک جمله‌ی مهربان، روزی به‌یادماندنی می‌سازد <span>✦</span></div><div className="quote-decoration">“</div></section></div>
  </>;

  return <>{localSaveFailed && <LocalSaveWarning onRetry={retryLocalSave} onBackup={() => void exportData()} backupBusy={backupBusy}/>}<div className="app-shell" dir="rtl">
    <aside className={`sidebar ${mobileMenu ? 'show' : ''}`}>
      <div className="brand"><span className="brand-mark"><Sparkles size={22}/></span><div><strong>ستاره</strong><small>با هم رشد می‌کنیم</small></div><button className="icon-btn close-menu" onClick={() => setMobileMenu(false)} aria-label="بستن منو"><X size={20}/></button></div>
      <div className="family-card"><div className="family-avatar">🏡</div><div><strong>خانواده‌ی ما</strong><span>{toFa(data.children.length)} عضو</span></div><ChevronLeft size={18} className="muted"/></div>
      <div className="menu-caption">منوی اصلی</div><nav className="side-nav">{navItems.map(({ label, icon: Icon }) => <button key={label} className={`nav-item ${tab === label ? 'active' : ''}`} onClick={() => setPage(label)}><Icon size={20}/><span>{label}</span>{label === 'کارها' && pending.length > 0 && <b className="nav-count">{toFa(pending.length)}</b>}</button>)}</nav>
      <div className="sidebar-spacer"/><div className="tip-card"><div className="tip-icon"><Heart size={18}/></div><b>یک قدم کوچک، یک عادت بزرگ</b><p>تشویق‌های کوچک امروز، اعتمادبه‌نفس بزرگ فرداست.</p><div className="tip-dots"><i/><i/><i/></div></div>
      <button className="nav-item settings-link" onClick={() => setPage('تنظیمات')}><Settings size={20}/><span>تنظیمات و پشتیبان</span></button>
      <div className="user-mini"><div className="parent-avatar">👨🏻‍👩🏻‍👧🏻‍👦🏻</div><div><b>والد خانواده</b><small>ذخیره محلی؛ اتصال ابری اختیاری</small></div><button className="icon-btn" onClick={() => setToast('از منوی تنظیمات می‌توانید نرخ ستاره را تغییر دهید و پشتیبان بگیرید.')} aria-label="راهنما"><CircleHelp size={19}/></button></div>
    </aside>
    {mobileMenu && <button aria-label="بستن منو" className="scrim" onClick={() => setMobileMenu(false)}/>}
    <main className="main-area">
      <header className="topbar"><div className="topbar-main"><button className="icon-btn mobile-menu-btn" onClick={() => setMobileMenu(true)} aria-label="باز کردن منو"><Menu size={23}/></button>{tab !== 'خانه' && <button className="icon-btn page-back" onClick={() => backHandler.current(false)} aria-label="بازگشت به صفحه قبل" title="بازگشت به صفحه قبل"><ChevronRight size={20}/></button>}<div className="breadcrumbs"><span>خانواده‌ی ما</span><ChevronLeft size={15}/><b>{tab}</b></div><div className="top-actions"><span className="date-chip"><CalendarDays size={15}/>{todayLabel()}</span><button className="icon-btn lock-now" onClick={() => { if (canLeaveRotation()) setAccessMode('locked'); }} aria-label="قفل صفحه والد" title="قفل صفحه والد"><LockKeyhole size={18}/></button><button className={`sync-chip ${cloudStatus}`} onClick={() => setPage('تنظیمات')} title="وضعیت همگام‌سازی">{cloudStatus === 'online' ? <Cloud size={16}/> : cloudStatus === 'connecting' ? <Cloud size={16}/> : <CloudOff size={16}/>}<span>{cloudStatus === 'online' ? 'همگام' : cloudStatus === 'connecting' ? 'در حال اتصال' : cloudStatus === 'error' ? 'خطای اتصال' : 'محلی'}</span></button><button className="icon-btn notification" aria-label="کارهای در انتظار" onClick={() => { setPage('کارها'); setToast(pending.length ? `${toFa(pending.length)} کار منتظر تأیید شماست.` : 'کار تأییدنشده‌ای برای امروز ندارید.'); }}><Bell size={20}/>{pending.length > 0 && <i/>}</button><div className="top-avatar">👨🏻</div></div></div><nav className="top-tabs" aria-label="منوی اصلی">{navItems.map(({ label, icon: Icon }) => <button key={label} className={tab === label ? 'active' : ''} onClick={() => setPage(label)}><Icon size={18}/><span>{label}</span></button>)}</nav></header>
      <div className="page-content">
        {tab === 'خانه' && dashboard}
        {tab === 'فرزندان' && <><PageHeading title="فرزندان خانواده" subtitle="نام، تاریخ تولد و ستاره هر فرزند را هر زمان تغییر دهید." action="افزودن فرزند" onAction={() => openModal('child')}/><section className="children-cards">{data.children.map(child => <ChildProfile key={child.id} child={child} pointsToToman={data.pointsToToman} tasks={data.tasks} onEdit={() => openModal('child', child)} onDelete={() => removeChild(child)} onAdjust={() => openModal('adjustment', child)} onTasks={() => { setSelectedChild(child.id); setPage('کارها'); }}/>) }<button className="add-child-card" onClick={() => openModal('child')}><span><Plus size={24}/></span><b>افزودن فرزند</b><small>پروفایل تازه بسازید</small></button></section><section className="panel family-note"><ShieldCheck size={23}/><div><b>حریم خصوصی خانواده</b><p>اطلاعات روی این دستگاه ذخیره می‌شوند؛ در صورت استفاده از اتصال ابری، به Firebase انتخابی نیز ارسال می‌شوند. از بخش تنظیمات نسخهٔ پشتیبان بگیرید.</p></div></section></>}
        {tab === 'کارها' && <><PageHeading title="کارها و برنامه‌ی روزانه" subtitle="برنامه‌های هرروزه، کارهای امروز و ستاره قابل ویرایش‌اند." action="تعریف کار یک‌باره" onAction={() => openModal('task')}/><WeeklyActivity childrenList={data.children} tasks={data.tasks}/>{!showTaskHistory && data.tasks.some(task => task.status === 'pending' && task.submitted && task.dayKey !== todayKey()) && <section className="panel previous-submissions"><h3>کارهای روزهای قبل در انتظار تأیید</h3><p>گزارش‌های ارسال‌شده باقی می‌مانند تا والد آن‌ها را بررسی کند.</p><div className="task-list">{data.tasks.filter(task => task.status === 'pending' && task.submitted && task.dayKey !== todayKey()).map(task => <TaskRow key={task.id} task={task} child={data.children.find(child => child.id === task.childId)} onApprove={() => approveTask(task)} onEdit={() => openModal('task', task)} onDelete={() => removeTask(task)} onRemovePhoto={() => removeTaskPhoto(task)} rate={data.pointsToToman}/>)}</div></section>}<QuranJournal childrenList={data.children} entries={data.quranEntries ?? []} today={todayKey()} onAdd={entry => setData(current => ({ ...current, quranEntries: [{ ...entry, id: uid(), dayKey: todayKey() }, ...(current.quranEntries ?? [])] }))} onSchedule={(id, reviewOn) => setData(current => ({ ...current, quranEntries: (current.quranEntries ?? []).map(entry => entry.id === id ? { ...entry, reviewOn } : entry) }))} onReviewed={id => setData(current => { const entry = (current.quranEntries ?? []).find(item => item.id === id && item.reviewOn); if (!entry) return current; const reviewed: QuranEntry = { id: uid(), childId: entry.childId, kind: 'review', surah: entry.surah, from: entry.from, to: entry.to, dayKey: todayKey(), note: '' }; return { ...current, quranEntries: [reviewed, ...(current.quranEntries ?? []).map(item => item.id === id ? { ...item, reviewOn: undefined } : item)] }; })} onDelete={id => setData(current => ({ ...current, quranEntries: (current.quranEntries ?? []).filter(entry => entry.id !== id) }))}/><RotationPlans plans={data.rotations ?? []} childrenList={data.children.filter(child => ageLabel(child.birthDate) !== 'نوزاد')} tasks={data.tasks} onDraftChange={setRotationDraft} onCreate={createRotation} onEdit={editRotation} onAssign={assignRotation} onSkip={skipRotation} onRemove={removeRotation}/><section className="panel pause-card"><div><b>استراحت، بیماری یا تعطیلات</b><p>{data.routinesPaused ? 'برنامه‌های تکراری متوقف‌اند و کار جدید خودکار ساخته نمی‌شود.' : 'با توقف موقت، کار جدید از برنامه‌های تکراری ساخته نمی‌شود.'} کارهای موجود و ستاره‌ها حفظ می‌شوند؛ کار یک‌باره همچنان ممکن است.</p></div><button className="soft-btn" onClick={togglePauseRoutines}>{data.routinesPaused ? 'از سر گرفتن برنامه‌ها' : 'توقف موقت برنامه‌ها'}</button></section><section className="panel routines-panel"><div className="section-head"><div><h3><CalendarDays size={19}/> برنامه‌های تکرارشونده</h3><p>کارهای فعال هر روز خودکار برای فرزندها ساخته می‌شوند.</p></div><button className="primary-btn compact-btn" onClick={() => openModal('routine')}><Plus size={17}/> افزودن برنامه</button></div><div className="routine-list">{data.routines.map(routine => <RoutineRow key={routine.id} routine={routine} child={data.children.find(child => child.id === routine.childId)} rate={data.pointsToToman} onEdit={() => openModal('routine', routine)} onDelete={() => removeRoutine(routine)} onToggle={() => toggleRoutine(routine)}/>)}</div>{!data.routines.length && <EmptyState icon="📅" title="برنامه‌ی روزانه‌ای ندارید" text="یک برنامه‌ی تکرارشونده اضافه کنید؛ مثل تمرین زبان یا ورزش روزانه." button="افزودن برنامه" onClick={() => openModal('routine')}/>}</section><section className="panel list-page"><div className="section-head list-title"><div><h3>فهرست کارها</h3><p>تأیید والد ستاره را به کیف پول اضافه می‌کند.</p></div><span className="history-badge">{toFa(filteredTasks.length)} کار</span></div><div className="filter-bar"><div className="search-box"><Search size={19}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="جست‌وجوی عنوان کار..."/></div><select value={selectedChild} onChange={event => setSelectedChild(event.target.value)} aria-label="فیلتر فرزند"><option value="all">همه‌ی فرزندان</option>{data.children.map(child => <option value={child.id} key={child.id}>{child.name}</option>)}</select><button className="soft-btn today-filter" onClick={() => setShowTaskHistory(value => !value)}>{showTaskHistory ? 'فقط امروز' : 'نمایش تاریخچه'}</button></div><div className="task-list full-task-list">{filteredTasks.map(task => <TaskRow key={task.id} task={task} child={data.children.find(child => child.id === task.childId)} onApprove={() => approveTask(task)} onEdit={() => openModal(task.routineId ? 'routine' : 'task', task.routineId ? data.routines.find(routine => routine.id === task.routineId) : task)} onDelete={() => removeTask(task)} onRemovePhoto={() => removeTaskPhoto(task)} rate={data.pointsToToman}/>)}</div>{!filteredTasks.length && <EmptyState icon="📝" title="کاری پیدا نشد" text="جست‌وجوی دیگری انجام دهید یا کار تازه‌ای ثبت کنید." button="تعریف کار" onClick={() => openModal('task')}/>}</section></>}
        {tab === 'جایزه‌ها' && <><PageHeading title="فروشگاه جایزه‌ها" subtitle="هزینه‌ی هر جایزه را متناسب با ارزش ستاره‌ها تنظیم کنید." action="افزودن جایزه" onAction={() => openModal('reward')}/><div className="redeem-hint"><Sparkles size={19}/><span>هر ستاره فعلاً معادل {toFa(data.pointsToToman)} تومان است.</span><button className="text-link" onClick={() => setPage('تنظیمات')}>تغییر نرخ <ChevronLeft size={16}/></button><span className="hint-stars">{toFa(totalPoints)} <Star size={16} fill="currentColor"/></span><button className="cashout-trigger" onClick={() => setCashoutOpen(true)}><Wallet size={18}/> تبدیل ستاره به پول نقد</button></div><PendingRewardRequests requests={data.requests ?? []} childrenList={data.children} onApprove={approveRewardRequest} onDecline={declineRewardRequest}/><PendingRewardDeliveries items={data.activity} onDeliver={markRewardDelivered} onUndo={undoActivity}/><section className="reward-grid">{data.rewards.map(reward => <RewardCard key={reward.id} reward={reward} childrenList={data.children} onRedeem={redeemReward} onEdit={() => openModal('reward', reward)} onDelete={() => removeReward(reward)} rate={data.pointsToToman}/>) }<button className="add-reward-card" onClick={() => openModal('reward')}><span><Plus size={24}/></span><b>جایزه‌ی تازه</b><small>یک انگیزه‌ی دوست‌داشتنی بسازید</small></button></section></>}
        {tab === 'گزارش' && <><PageHeading title="گزارش خانواده" subtitle="موجودی، تلاش‌ها و ارزش تومانی ستاره‌های خانواده."/><div className="report-summary"><StatCard icon={<CheckCircle2/>} label="کارهای تأییدشده‌ی امروز" value={toFa(finished.length)} note="از برنامه‌ی امروز" tone="green"/><StatCard icon={<Wallet/>} label="موجودی ستاره‌ها" value={toFa(totalPoints)} note={toman(totalPoints, data.pointsToToman)} tone="amber"/><StatCard icon={<Gift/>} label="ثبت‌های جایزه" value={toFa(data.activity.filter(item => item.action === 'reward-spend').length)} note="شامل ثبت‌های بازگردانده‌شده؛ نه تعداد تحویل‌ها" tone="violet"/></div><TrendChart points={reportPoints} range={reportRange} onRangeChange={setReportRange}/><LedgerReport items={data.activity} childrenList={data.children} onUndo={undoActivity} onMarkPaid={markCashoutPaid} onDeliver={markRewardDelivered}/></>}
        {tab === 'تنظیمات' && <><PageHeading title="تنظیمات و پشتیبان" subtitle="نرخ جایزه، همگام‌سازی گوشی‌ها و پشتیبان را مدیریت کنید."/><CloudSettings config={firebaseConfig} status={cloudStatus} user={cloudUser} message={cloudMessage} canUseCloudData={canUseCloudData} cloudWritePending={cloudWritePending} onUseCloudData={useCloudData} onSaveConfig={saveCloudConfiguration} onRegister={registerCloudAccount} onLogin={loginCloudAccount} onLogout={logoutCloudAccount}/><section className="panel parent-security-card"><span><ShieldCheck size={20}/></span><div><b>قفل والدین</b><small>رمز این دستگاه را تغییر دهید؛ برای گوشی دیگر باید جداگانه رمز تعیین شود.</small></div><button className="soft-btn" onClick={() => setAccessMode('setup')}><LockKeyhole size={16}/>تغییر رمز والد</button></section><section className="panel reminder-card"><div className="reminder-symbol"><Bell size={20}/></div><div className="reminder-copy"><b>یادآوری روی گوشی</b><small>اعلان محلی روزانه برای بررسی کارها؛ پس از اجازه‌ی اعلان در Android.</small></div><label className="reminder-enable"><input type="checkbox" disabled={reminderBusy} checked={reminderPreferences.enabled} onChange={event => setReminderPreferences(current => ({ ...current, enabled: event.target.checked }))}/>فعال</label><label className="reminder-time">زمان<input type="time" disabled={reminderBusy} value={reminderPreferences.time} onChange={event => setReminderPreferences(current => ({ ...current, time: event.target.value }))}/></label><button className="soft-btn" disabled={reminderBusy} onClick={() => void saveReminderSettings()}>{reminderBusy ? 'در حال ذخیره…' : 'ذخیره‌ی یادآور'}</button>{reminderMessage && <p className="reminder-message" role="status">{reminderMessage}</p>}</section><div className="settings-grid"><section className="panel setting-card"><div className="setting-icon green"><Coins size={23}/></div><h3>ارزش هر ستاره</h3><p>به‌ازای هر ستاره، چند تومان جایزه در نظر گرفته شود؟</p><label className="settings-rate-label">تومان برای هر ستاره<div className="number-input"><input type="number" min="1" max="10000000" step="1" value={data.pointsToToman} onChange={event => { const rate = Number(event.target.value); if (Number.isSafeInteger(rate) && rate > 0 && rate <= 10000000) setData(current => ({ ...current, pointsToToman: rate })); }}/><span>تومان</span></div></label><div className="setting-example"><span>مثال: ۱۰ ستاره برابر است با</span><b>{toman(10, data.pointsToToman)}</b></div></section><section className="panel setting-card"><div className="setting-icon violet"><Download size={22}/></div><h3>پشتیبان‌گیری</h3><p>نسخه‌ی پشتیبان را نگه دارید تا اطلاعات بچه‌ها، کارها و ستاره‌ها محفوظ بماند.</p><button className="primary-btn" disabled={backupBusy} onClick={() => void exportData()}><Download size={18}/>{backupBusy ? 'در حال ذخیره…' : 'دریافت فایل پشتیبان'}</button><p>در اندروید محل ذخیره را انتخاب کنید و فایل را در جای امن نگه دارید. برای بازیابی ابتدا از حساب ابری خارج شوید.</p><label className="import-label"><FileText size={17}/> بازیابی از فایل پشتیبان<input type="file" accept="application/json,.json" onChange={event => { void importData(event.target.files?.[0]); event.target.value = ''; }}/></label></section></div><section className="panel family-note"><ShieldCheck size={23}/><div><b>همگام‌سازی در دستگاه‌های خانواده</b><p>همگام‌سازی تغییرات هم‌زمان یا آفلاین هنوز ایمن و آزموده نشده است؛ پیش از اتصال از داده‌ها پشتیبان بگیرید.</p></div></section></>}
        <footer className="footer"><span>ساخته‌شده با <Heart size={14} fill="currentColor"/> برای روزهای بهتر خانواده</span><span>ستاره · نسخه‌ی ۲.۰</span></footer>
      </div>
    </main>
    <nav className="mobile-bottom-nav">{navItems.slice(0, 5).map(({ label, icon: Icon }) => <button className={tab === label ? 'active' : ''} key={label} onClick={() => setPage(label)}><Icon size={22}/><span>{label}</span></button>)}</nav>
    {modal && <Modal title={modal === 'child' ? (editing ? 'ویرایش اطلاعات فرزند' : 'افزودن فرزند') : modal === 'task' ? (editing ? 'ویرایش کار امروز' : 'تعریف کار یک‌باره') : modal === 'routine' ? (editing ? 'ویرایش برنامه‌ی روزانه' : 'افزودن برنامه‌ی روزانه') : modal === 'adjustment' ? 'اصلاح موجودی ستاره' : (editing ? 'ویرایش جایزه' : 'ساخت جایزه‌ی تازه')} onClose={closeModal}>{modal === 'adjustment' ? <AdjustmentForm child={editing as Child | undefined} onAdjust={adjustStars} onClose={closeModal}/> : <FormContent type={modal} item={editing} childrenList={data.children} onChild={saveChild} onTask={saveTask} onRoutine={saveRoutine} onParts={addActivityParts} onReward={saveReward} onClose={closeModal}/>}</Modal>}
    {cashoutOpen && <Modal title="تبدیل ستاره به پول نقد" onClose={() => setCashoutOpen(false)}><CashoutForm childrenList={data.children} rate={data.pointsToToman} onCashOut={cashOutStars} onClose={() => setCashoutOpen(false)}/></Modal>}
    {toast && <div className="toast" role="status"><span><Check size={18}/></span>{toast}<button onClick={() => setToast('')} aria-label="بستن"><X size={18}/></button></div>}
  </div></>;
}

function LocalSaveWarning({ onRetry, onBackup, backupBusy }: { onRetry: () => void; onBackup?: () => void; backupBusy?: boolean }) {
  return <section className="local-save-warning" role="alert" dir="rtl"><div><b>ذخیره روی دستگاه انجام نشد</b><p>تغییرات فعلی ممکن است با بستن یا بارگذاری دوبارهٔ برنامه از بین بروند. فضای دستگاه را بررسی کنید و دوباره ذخیره کنید. برای پشتیبان از اطلاعات فعلی به حالت والد بروید؛ ذخیرهٔ پشتیبان را نیز بررسی کنید.</p></div><div className="local-save-actions"><button type="button" onClick={onRetry}>تلاش دوباره برای ذخیره</button>{onBackup && <button type="button" disabled={backupBusy} onClick={onBackup}>{backupBusy ? 'در حال ذخیره…' : 'پشتیبان از اطلاعات فعلی'}</button>}</div></section>;
}

type TrendPoint = { key: string; label: string; earned: number; spent: number; tasks: number };
function TrendChart({ points, range, onRangeChange }: { points: TrendPoint[]; range: 'week' | 'month'; onRangeChange: (range: 'week' | 'month') => void }) {
  const maxEarned = Math.max(1, ...points.map(point => point.earned));
  const totalEarned = points.reduce((sum, point) => sum + point.earned, 0);
  const totalSpent = points.reduce((sum, point) => sum + point.spent, 0);
  const totalTasks = points.reduce((sum, point) => sum + point.tasks, 0);
  return <section className="panel trend-panel"><div className="trend-header"><div><h3>روند خانواده</h3><p>{toFa(totalTasks)} کار تکمیل‌شده · {toFa(totalEarned)} ستاره گرفته‌شده · {toFa(totalSpent)} ستاره خرج‌شده</p></div><div className="trend-range"><button className={range === 'week' ? 'active' : ''} onClick={() => onRangeChange('week')}>۷ روز</button><button className={range === 'month' ? 'active' : ''} onClick={() => onRangeChange('month')}>۳۰ روز</button></div></div><div className={`trend-chart ${range === 'month' ? 'monthly' : ''}`}>{points.map((point, index) => <div className="trend-column" key={point.key} title={`${point.label}: ${toFa(point.earned)} ستاره گرفته، ${toFa(point.spent)} ستاره خرج شده`}><b>{point.earned ? toFa(point.earned) : ''}</b><div className="trend-bar-track"><i style={{ height: `${point.earned ? Math.max(5, point.earned / maxEarned * 100) : 0}%` }}/></div><small>{range === 'month' && index % 4 !== 0 ? '' : point.label}</small></div>)}</div><div className="trend-legend"><span><i/> ستاره‌های گرفته‌شده</span><span>تغییر خالص در این بازه: {toFa(points.reduce((sum, point) => sum + point.earned - point.spent, 0))} ستاره</span></div></section>;
}
function WeeklyActivity({ childrenList, tasks }: { childrenList: Child[]; tasks: Task[] }) {
  const [childId, setChildId] = useState(childrenList[0]?.id ?? '');
  const selected = childrenList.some(child => child.id === childId) ? childId : childrenList[0]?.id ?? '';
  const now = new Date(); now.setHours(12, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now); date.setDate(now.getDate() - (6 - index));
    const key = jalaliKeyForDate(date);
    const list = tasks.filter(task => task.childId === selected && task.dayKey === key);
    return { key, label: new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long' }).format(date), list };
  });
  return <details className="panel weekly-activity"><summary>کارهای هفت روز اخیر هر فرزند</summary><p>فقط کارهای ثبت‌شده نمایش داده می‌شوند؛ روز بدون کار نشانهٔ شکست نیست.</p>{childrenList.length ? <><label>انتخاب فرزند <select value={selected} onChange={event => setChildId(event.target.value)}>{childrenList.map(child => <option value={child.id} key={child.id}>{child.name}</option>)}</select></label><div className="weekly-days">{days.map(day => <section key={day.key}><h4>{day.label}</h4>{day.list.length ? <ul>{day.list.map(task => <li key={task.id}>{task.title} <span>{task.status === 'done' ? 'انجام‌شده' : task.submitted ? 'در انتظار تأیید' : 'ثبت‌شده'}</span></li>)}</ul> : <small>کار ثبت‌شده‌ای نیست</small>}</section>)}</div></> : <p>ابتدا فرزندی اضافه کنید.</p>}</details>;
}
function PendingRewardRequests({ requests, childrenList, onApprove, onDecline }: { requests: RewardRequest[]; childrenList: Child[]; onApprove: (id: string) => void; onDecline: (id: string) => void }) {
  const pending = requests.filter(request => request.status === 'pending');
  if (!pending.length) return null;
  return <section className="panel reward-requests"><div className="section-head"><div><h3>درخواست‌های جایزه</h3><p>ستاره فقط پس از تأیید والد کم می‌شود.</p></div><span className="history-badge">{toFa(pending.length)} درخواست</span></div><div className="request-list">{pending.map(request => {
    const child = childrenList.find(item => item.id === request.childId);
    const canApprove = Boolean(child && child.balance >= request.points);
    return <div className="reward-request-row" key={request.id}><span className={`mini-avatar ${child?.color ?? 'blue'}`}><AvatarContent child={child}/></span><div className="request-info"><b>{request.title}</b><small>{child?.name ?? 'فرزند حذف‌شده'} · {toFa(request.points)} ستاره · {request.time}</small></div><button className="request-approve" disabled={!canApprove} onClick={() => onApprove(request.id)}>تأیید</button><button className="request-decline" onClick={() => onDecline(request.id)}>رد</button></div>;
  })}</div></section>;
}
function PendingRewardDeliveries({ items, onDeliver, onUndo }: { items: ActivityItem[]; onDeliver: (id: string) => void; onUndo: (id: string) => void }) {
  const pending = items.filter(item => item.action === 'reward-spend' && item.deliveryStatus === 'pending' && !item.reversedBy);
  if (!pending.length) return null;
  return <section className="panel reward-requests" aria-labelledby="pending-deliveries-title"><div className="section-head"><div><h3 id="pending-deliveries-title">جایزه‌های در انتظار تحویل</h3><p>ستاره هنگام ثبت جایزه کسر شده است؛ ثبت تحویل دوباره ستاره کم نمی‌کند. سوابق قدیمی بدون وضعیت تحویل در این فهرست نیستند.</p></div><span className="history-badge">{toFa(pending.length)} جایزه</span></div><ActivityList items={pending} onDeliver={onDeliver} onUndo={id => { if (window.confirm('جایزه تحویل نشده را بازگردانید؟ ستاره‌ها به موجودی فرزند برمی‌گردند.')) onUndo(id); }}/></section>;
}
function KidMode({ child, tasks, rewards, requests, activity, syncMessage, rate, onSubmitTask, onToggleStep, onEvidence, onRequestReward, onExit }: { child?: Child; tasks: Task[]; rewards: Reward[]; requests: RewardRequest[]; activity: ActivityItem[]; syncMessage: string; rate: number; onSubmitTask: (taskId: string, childId: string) => void; onToggleStep: (taskId: string, childId: string, index: number) => void; onEvidence: (taskId: string, childId: string, change: { text?: string; photo?: string | null }) => boolean; onRequestReward: (reward: Reward, childId: string) => void; onExit: () => void }) {
  if (!child) return <main className="kid-shell" dir="rtl"><section className="kid-unavailable"><h1>پروفایل در دسترس نیست</h1><button className="soft-btn" onClick={onExit}>بازگشت به قفل والد</button></section></main>;
  const todaysTasks = tasks.filter(task => task.childId === child.id && (task.dayKey === todayKey() || (task.rotationId && task.status === 'pending')));
  const myRequests = requests.filter(request => request.childId === child.id);
  const pendingRequests = myRequests.filter(request => request.status === 'pending');
  const recentRequests = [...pendingRequests, ...myRequests.filter(request => request.status !== 'pending').slice(0, 10)];
  return <main className="kid-shell" dir="rtl"><header className="kid-header"><div className={`kid-large-avatar ${child.color}`}>{child.photo ? <img src={child.photo} alt=""/> : child.avatar}</div><div className="kid-heading"><span>سلام،</span><h1>{child.name}!</h1><p>هر روز می‌توانی چیزی تازه یاد بگیری و تجربه کنی ✨</p></div><button className="kid-parent-exit" onClick={onExit}><LockKeyhole size={17}/> ورود والد</button></header><section className="kid-balance-card"><div><small>موجودی ستاره‌های تو</small><strong>{toFa(child.balance)} <Star size={22} fill="currentColor"/></strong><span>ارزش تقریبی: {toman(child.balance, rate)}</span></div><div className="kid-balance-art">🌟</div></section><section className="kid-panel"><p className="kid-sync-status">{syncMessage}</p><div className="kid-section-title"><div><h2>کارهای امروز</h2><p>بعد از انجام کار، برای والد بفرست تا تأیید کند. نوبت‌های باز روزهای قبل نیز اینجا هستند.</p></div><span>{toFa(todaysTasks.filter(task => task.status === 'done').length)} / {toFa(todaysTasks.length)}</span></div><div className="kid-task-list">{todaysTasks.length ? todaysTasks.map(task => <ChildTask key={task.id} task={task} childId={child.id} onSubmit={onSubmitTask} onToggleStep={onToggleStep} onEvidence={onEvidence} formatPoints={toFa}/>) : <div className="kid-empty">کار برنامه‌ریزی‌شده‌ای برای امروز نیست؛ از والد یک کار تازه بخواه!</div>}</div></section><section className="kid-panel"><div className="kid-section-title"><div><h2>فروشگاه جایزه‌ها</h2><p>جایزه‌ای را انتخاب کن تا برای والد درخواست بفرستی.</p></div><Gift size={22}/></div><div className="kid-reward-list">{rewards.map(reward => { const waiting = pendingRequests.some(request => request.rewardId === reward.id); return <article className="kid-reward" key={reward.id}><span className="kid-reward-emoji">{reward.emoji}</span><div><b>{reward.title}</b><small>{toFa(reward.points)} ستاره</small></div><button disabled={waiting || child.balance < reward.points} onClick={() => onRequestReward(reward, child.id)}>{waiting ? 'در انتظار' : child.balance < reward.points ? 'ستاره کافی نیست' : 'درخواست جایزه'}</button></article>; })}</div></section><section className="kid-panel" aria-labelledby="kid-request-title"><div className="kid-section-title"><div><h2 id="kid-request-title">درخواست‌های من</h2><p>درخواست‌های در انتظار و ده درخواست اخیر اینجا دیده می‌شوند.</p></div></div>{recentRequests.length ? <ul className="kid-request-history">{recentRequests.map(request => {
    const matching = activity.filter(item => item.action === 'reward-spend' && item.requestId === request.id && item.childId === child.id);
    const transaction = matching.length === 1 ? matching[0] : undefined;
    const status = request.status === 'pending' ? 'منتظر پاسخ والد' : request.status === 'declined' ? 'والد این بار تأیید نکرد' : request.status === 'reversed' ? 'بازگردانده شد' : transaction?.reversedBy ? 'وضعیت تحویل نامشخص' : transaction?.deliveryStatus === 'delivered' ? 'تحویل داده شد' : transaction?.deliveryStatus === 'pending' ? 'تأیید شد، منتظر تحویل' : 'تأیید شد، وضعیت تحویل نامشخص';
    return <li key={request.id}><div><b>{request.title}</b><small>{toFa(request.points)} ستاره · {request.time}</small></div><span>{status}</span></li>;
  })}</ul> : <div className="kid-empty">هنوز درخواستی ثبت نکرده‌ای.</div>}</section><footer className="kid-footer"><ShieldCheck size={16}/> ستاره‌ها بعد از تأیید والد اضافه یا کم می‌شوند.</footer></main>;
}
function AvatarContent({ child }: { child?: Child }) {
  return child?.photo ? <img src={child.photo} alt={child.name ? `عکس ${child.name}` : ''}/> : child?.avatar ?? '🙂';
}
function StatCard({ icon, label, value, note, tone }: { icon: ReactNode; label: string; value: string; note: string; tone: string }) {
  return <div className="stat-card panel"><div className={`stat-icon ${tone}`}>{icon}</div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note"><span/> {note}</div></div>;
}
function TaskRow({ task, child, onApprove, onEdit, onDelete, onRemovePhoto, rate }: { task: Task; child?: Child; onApprove: () => void; onEdit: () => void; onDelete: () => void; onRemovePhoto: () => void; rate: number }) {
  return <div className={`task-row ${task.status === 'done' ? 'task-completed' : ''}`}><div className={`task-check ${task.status === 'done' ? 'is-done' : ''}`}>{task.status === 'done' ? <Check size={17}/> : <span/>}</div><div className="task-info"><b>{task.title}</b><span><span className={`mini-avatar ${child?.color ?? 'blue'}`}><AvatarContent child={child}/></span>{child?.name ?? 'بدون فرزند'}<i/>{task.category}<i/>{task.date}</span>{task.steps && task.steps.length > 0 && <small className="task-step-summary">مراحل: {task.steps.map(step => `${step.done ? '✓' : '○'} ${step.title}`).join(' · ')}</small>}{(task.evidenceText || task.evidencePhoto) && <details className="task-evidence"><summary>توضیح و عکس فرزند {task.submitted || task.status === 'done' ? '' : '(پیش‌نویس)'}</summary>{task.evidenceText && <p>{task.evidenceText}</p>}{task.evidencePhoto && <><img src={task.evidencePhoto} alt={`عکس کار ${task.title}`}/><button type="button" className="soft-btn" onClick={onRemovePhoto}>حذف عکس گزارش</button></>}</details>}</div><div className="task-points">{task.points ? <><Star size={16} fill="currentColor"/>{toFa(task.points)}<small>{toman(task.points, rate)}</small></> : <small>بدون ستاره</small>}</div><div className="task-controls">{task.status === 'pending' ? <>{task.submitted && <span className="submitted-badge">در انتظار والد</span>}<button className="approve-btn" onClick={onApprove}><Check size={17}/> تأیید</button><button className="row-icon-btn" onClick={onEdit} aria-label="ویرایش کار"><Pencil size={16}/></button><button className="row-icon-btn delete" onClick={onDelete} aria-label="حذف کار"><Trash2 size={16}/></button></> : <span className="done-label"><Check size={16}/> انجام شد</span>}</div></div>;
}
function ChildRow({ child, pointsToToman }: { child: Child; pointsToToman: number }) { return <div className="child-row"><div className={`child-avatar ${child.color}`}><AvatarContent child={child}/></div><div className="child-info"><b>{child.name}</b><small>{ageLabel(child.birthDate)}</small></div><div className="child-points"><strong>{toFa(child.balance)}</strong><span>{toman(child.balance, pointsToToman)}</span></div><Star className="child-star" size={18} fill="currentColor"/></div>; }
function ChildProfile({ child, pointsToToman, tasks, onEdit, onDelete, onAdjust, onTasks }: { child: Child; pointsToToman: number; tasks: Task[]; onEdit: () => void; onDelete: () => void; onAdjust: () => void; onTasks: () => void }) {
  const today = todayKey();
  const done = tasks.filter(task => task.childId === child.id && task.dayKey === today && task.status === 'done').length;
  const pending = tasks.filter(task => task.childId === child.id && task.dayKey === today && task.status === 'pending').length;
  return <article className="child-profile panel"><div className={`profile-avatar ${child.color}`}><AvatarContent child={child}/></div><div className="profile-name"><h3>{child.name}</h3><span>{ageLabel(child.birthDate)} · تولد {formatBirthDate(child.birthDate)}</span></div>{(child.interests || child.note) && <div className="profile-extra">{child.interests && <span className="profile-interest"><Sparkles size={13}/> {child.interests}</span>}{child.note && <p>{child.note}</p>}</div>}<div className="profile-tools"><button className="row-icon-btn" onClick={onEdit} aria-label="ویرایش فرزند"><Pencil size={17}/></button><button className="row-icon-btn delete" onClick={onDelete} aria-label="حذف فرزند"><Trash2 size={17}/></button></div><div className="profile-balance"><Coins size={20}/><strong>{toFa(child.balance)}</strong><span>ستاره</span><i/>{toman(child.balance, pointsToToman)}</div><div className="profile-progress"><div><span>وضعیت کارهای امروز</span><b>{toFa(done)} انجام‌شده · {toFa(pending)} باقی‌مانده</b></div><div className="progress-track"><i style={{ width: `${done + pending ? Math.round(done / (done + pending) * 100) : 0}%` }}/></div></div><div className="profile-footer"><span>ارزش ستاره: {toFa(pointsToToman)} تومان</span><div className="profile-footer-actions"><button className="ledger-adjust" onClick={onAdjust}>اصلاح ستاره</button><button className="text-link" onClick={onTasks}>دیدن کارها <ChevronLeft size={16}/></button></div></div></article>;
}
function RoutineRow({ routine, child, rate, onEdit, onDelete, onToggle }: { routine: Routine; child?: Child; rate: number; onEdit: () => void; onDelete: () => void; onToggle: () => void }) {
  const Icon = routine.category === 'زبان انگلیسی' ? Languages : routine.category === 'قرآن' ? BookMarked : routine.category === 'ورزش' ? Dumbbell : BookOpen;
  return <div className={`routine-row ${routine.active ? '' : 'inactive'}`}><span className="routine-icon"><Icon size={20}/></span><div className="routine-info"><b>{routine.title}</b><span>{child?.name ?? 'فرزند حذف‌شده'} · {routine.category} · {routineScheduleLabel(routine.days)}</span></div><div className="routine-reward"><strong>{toFa(routine.points)} ستاره</strong><small>{toman(routine.points, rate)}</small></div><button className={`toggle-switch ${routine.active ? 'on' : ''}`} onClick={onToggle} aria-label={routine.active ? 'متوقف کردن برنامه' : 'فعال کردن برنامه'}><i/></button><button className="row-icon-btn" onClick={onEdit} aria-label="ویرایش برنامه"><Pencil size={16}/></button><button className="row-icon-btn delete" onClick={onDelete} aria-label="حذف برنامه"><Trash2 size={16}/></button></div>;
}
function RewardCard({ reward, childrenList, onRedeem, onEdit, onDelete, rate }: { reward: Reward; childrenList: Child[]; onRedeem: (reward: Reward, child: Child) => void; onEdit: () => void; onDelete: () => void; rate: number }) {
  return <article className="reward-card panel"><div className="reward-tools"><button className="row-icon-btn" onClick={onEdit} aria-label="ویرایش جایزه"><Pencil size={16}/></button><button className="row-icon-btn delete" onClick={onDelete} aria-label="حذف جایزه"><Trash2 size={16}/></button></div><div className={`reward-emoji ${reward.color}`}>{reward.emoji}</div><h3>{reward.title}</h3><div className="reward-cost"><Star size={17} fill="currentColor"/>{toFa(reward.points)}<span>ستاره</span></div><div className="reward-money">معادل {toman(reward.points, rate)}</div><div className="reward-actions">{childrenList.map(child => <button key={child.id} className="redeem-btn" disabled={child.balance < reward.points} onClick={() => onRedeem(reward, child)}>ثبت برای {child.name}</button>)}</div></article>;
}
function LedgerReport({ items, childrenList, onUndo, onMarkPaid, onDeliver }: { items: ActivityItem[]; childrenList: Child[]; onUndo: (id: string) => void; onMarkPaid: (id: string) => void; onDeliver: (id: string) => void }) {
  const [childFilter, setChildFilter] = useState('all');
  const [kindFilter, setKindFilter] = useState('all');
  const [search, setSearch] = useState('');
  const missingIds = Array.from(new Set(items.flatMap(item => item.childId !== undefined && !childrenList.some(child => child.id === item.childId) ? [item.childId] : [])));
  const matchesKind = (item: ActivityItem) => {
    if (kindFilter === 'all') return true;
    if (kindFilter === 'task') return item.action === 'task-earn' || item.action === 'task-submit';
    if (kindFilter === 'reward') return item.action === 'reward-spend';
    if (kindFilter === 'cashout') return item.action === 'cashout';
    if (kindFilter === 'adjustment') return item.action === 'adjustment' || item.action === 'undo';
    return !item.action;
  };
  const needle = search.trim().toLocaleLowerCase('fa-IR');
  const visible = items.filter(item => (childFilter === 'all' || (childFilter === 'unassigned' ? item.childId === undefined : item.childId !== undefined && `child:${item.childId}` === childFilter)) && matchesKind(item) && (!needle || `${item.text} ${item.detail}`.toLocaleLowerCase('fa-IR').includes(needle)));
  return <section className="panel report-panel" aria-labelledby="ledger-title"><div className="section-head"><div><h3 id="ledger-title">تاریخچه‌ی خانواده</h3><p>فیلترها فقط نمایش را تغییر می‌دهند. رویدادهای قدیمی بدون نوع مشخص در دستهٔ نامشخص‌اند.</p></div><span className="history-badge"><Activity size={17}/>{toFa(items.length)} رویداد</span></div>
    <div className="ledger-filters"><label>فرزند در تاریخچه<select value={childFilter} onChange={event => setChildFilter(event.target.value)}><option value="all">همهٔ فرزندان</option>{childrenList.map(child => <option key={child.id} value={`child:${child.id}`}>{child.name}</option>)}{missingIds.map((id, index) => <option key={id} value={`child:${id}`}>فرزند حذف‌شده {toFa(index + 1)}</option>)}<option value="unassigned">بدون فرزند مشخص</option></select></label>
    <label>نوع رویداد<select value={kindFilter} onChange={event => setKindFilter(event.target.value)}><option value="all">همهٔ رویدادها</option><option value="task">کارها</option><option value="reward">جایزه‌ها</option><option value="cashout">پاداش نقدی</option><option value="adjustment">اصلاح و بازگردانی</option><option value="unknown">نوع نامشخص</option></select></label>
    <label>جست‌وجوی تاریخچه<input value={search} onChange={event => setSearch(event.target.value)} placeholder="عنوان یا توضیح"/></label><button type="button" className="soft-btn" onClick={() => { setChildFilter('all'); setKindFilter('all'); setSearch(''); }}>پاک کردن فیلترها</button></div>
    <p className="ledger-count" role="status">{toFa(visible.length)} رویداد نمایش داده می‌شود.</p><ActivityList items={visible} onUndo={onUndo} onMarkPaid={onMarkPaid} onDeliver={onDeliver}/>{!items.length ? <EmptyState icon="✨" title="هنوز گزارشی نداریم" text="با ثبت اولین کار، اینجا پر از خبرهای خوب می‌شود."/> : !visible.length && <p className="ledger-count">رویدادی با این فیلتر پیدا نشد.</p>}
  </section>;
}
function ActivityList({ items, onUndo, onMarkPaid, onDeliver }: { items: ActivityItem[]; onUndo?: (id: string) => void; onMarkPaid?: (id: string) => void; onDeliver?: (id: string) => void }) {
  return <div className="activity-list">{items.map(item => <div className="activity-row" key={item.id}>
    <div className={`activity-icon ${item.kind}`}>{item.money !== undefined ? <Wallet size={19}/> : item.kind === 'spend' ? <Gift size={19}/> : item.kind === 'task' ? <CheckCircle2 size={19}/> : <Star size={18}/>}</div>
    <div className="activity-info"><b>{item.text}</b><span>{item.detail}</span></div><div className="activity-time">{item.time}</div>
    {item.kind !== 'task' && <div className={`activity-delta ${item.kind}`}>{item.delta !== undefined ? (item.delta > 0 ? '+' : '−') : item.kind === 'spend' ? '−' : '+'}{toFa(item.points ?? 0)} <Star size={14} fill="currentColor"/></div>}
    {item.reversedBy && <span className="ledger-state">بازگردانده‌شده</span>}
    {item.action === 'cashout' && item.paymentStatus === 'pending' && !item.reversedBy && onMarkPaid && <button className="ledger-action paid" onClick={() => onMarkPaid(item.id)}>ثبت پرداخت</button>}
    {item.action === 'reward-spend' && item.deliveryStatus === 'pending' && !item.reversedBy && onDeliver && <button className="ledger-action paid" onClick={() => onDeliver(item.id)}>ثبت تحویل جایزه</button>}
    {item.action === 'reward-spend' && item.deliveryStatus === 'delivered' && <span className="ledger-state paid">تحویل‌شده</span>}
    {item.delta !== undefined && (item.delta !== 0 || item.action === 'task-earn') && item.action !== 'undo' && !item.reversedBy && item.paymentStatus !== 'paid' && item.deliveryStatus !== 'delivered' && onUndo && <button className="ledger-action" onClick={() => onUndo(item.id)}>بازگردانی</button>}
    {item.action === 'cashout' && item.paymentStatus === 'paid' && <span className="ledger-state paid">پرداخت‌شده</span>}
  </div>)}</div>;
}
function EmptyState({ icon, title, text, button, onClick }: { icon: string; title: string; text: string; button?: string; onClick?: () => void }) { return <div className="empty-state"><span>{icon}</span><b>{title}</b><p>{text}</p>{button && onClick && <button className="soft-btn" onClick={onClick}><Plus size={17}/>{button}</button>}</div>; }
function PageHeading({ title, subtitle, action, onAction }: { title: string; subtitle: string; action?: string; onAction?: () => void }) { return <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-dot"/> همراه رشد بچه‌ها</div><h1>{title}</h1><p>{subtitle}</p></div>{action && onAction && <button className="primary-btn" onClick={onAction}><Plus size={19}/>{action}</button>}</section>; }
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-head"><div><span className="modal-mark"><Sparkles size={19}/></span><h2 id="modal-title">{title}</h2></div><button className="icon-btn" onClick={onClose} aria-label="بستن"><X size={21}/></button></div>{children}</div></div>;
}
function FormContent({ type, item, childrenList, onChild, onTask, onRoutine, onParts, onReward, onClose }: {
  type: Exclude<ModalType, null>; item?: Child | Task | Routine | Reward; childrenList: Child[];
  onChild: (input: Omit<Child, 'id' | 'balance'>, id?: string) => void;
  onTask: (input: Omit<Task, 'id' | 'status' | 'date' | 'dayKey' | 'routineId'>, id?: string) => void;
  onRoutine: (input: Omit<Routine, 'id' | 'active'>, id?: string) => void;
  onParts: (type: 'task' | 'routine', titles: string[], childId: string, category: string, points: number, days: number[]) => void;
  onReward: (title: string, points: number, emoji: string, id?: string) => void;
  onClose: () => void;
}) {
  const child = type === 'child' ? item as Child | undefined : undefined;
  const task = type === 'task' ? item as Task | undefined : undefined;
  const routine = type === 'routine' ? item as Routine | undefined : undefined;
  const reward = type === 'reward' ? item as Reward | undefined : undefined;
  const [name, setName] = useState(child?.name ?? task?.title ?? routine?.title ?? reward?.title ?? '');
  const [birthDate, setBirthDate] = useState(child?.birthDate ?? '');
  const [photo, setPhoto] = useState(child?.photo ?? '');
  const [photoError, setPhotoError] = useState('');
  const [photoLoading, setPhotoLoading] = useState(false);
  const [color, setColor] = useState(child?.color ?? 'blue');
  const [interests, setInterests] = useState(child?.interests ?? '');
  const [note, setNote] = useState(child?.note ?? '');
  const [points, setPoints] = useState(task?.points ?? routine?.points ?? reward?.points ?? (type === 'reward' ? 1 : 0));
  const [childId, setChildId] = useState(task?.childId ?? routine?.childId ?? childrenList.find(candidate => ageLabel(candidate.birthDate) !== 'نوزاد')?.id ?? '');
  const [category, setCategory] = useState(task?.category ?? routine?.category ?? 'درس و گفت‌وگو');
  const [selectedParts, setSelectedParts] = useState<string[]>([]);
  const [detail, setDetail] = useState('');
  const [stepsText, setStepsText] = useState((task?.steps?.map(step => step.title) ?? routine?.steps ?? []).join('\n'));
  const [weekDays, setWeekDays] = useState<number[]>(routine?.days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [emoji, setEmoji] = useState(reward?.emoji ?? '🎁');
  const taskChildren = childrenList.filter(candidate => ageLabel(candidate.birthDate) !== 'نوزاد');
  const normalizedBirthDate = digitsToLatin(birthDate).replace(/\//g, '-').trim();
  const birthDateValid = isValidJalaliDate(normalizedBirthDate);
  const parts = category === 'نماز' ? ['نماز صبح', 'نماز ظهر', 'نماز عصر', 'نماز مغرب', 'نماز عشاء'] : category === 'قرآن' ? ['حفظ آیات جدید', 'مرور محفوظات', 'خواندن قرآن', 'گفت‌وگو دربارهٔ معنا'] : [];
  const stepTitles = stepsText.split('\n').map(step => step.trim()).filter(Boolean);
  const stepsValid = stepTitles.length <= 12 && stepTitles.every(step => step.length <= 80) && new Set(stepTitles).size === stepTitles.length;
  const partsMode = !item && (type === 'task' || type === 'routine') && selectedParts.length > 0;
  const noChildren = (type === 'task' || type === 'routine') && taskChildren.length === 0;
  const handlePhotoChange = (file?: File) => {
    if (!file) return;
    setPhotoError(''); setPhotoLoading(true);
    void prepareChildPhoto(file).then(setPhoto).catch(error => {
      setPhotoError(error instanceof Error && error.message === 'image-too-large' ? 'حجم عکس باید کمتر از ۸ مگابایت باشد.' : 'خواندن یا آماده‌سازی عکس ممکن نشد.');
    }).finally(() => setPhotoLoading(false));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if ((!partsMode && !stepsValid) || (!partsMode && !name.trim()) || (type !== 'child' && (!Number.isSafeInteger(points) || points < (type === 'reward' ? 1 : 0) || points > 100000))) return;
    if (partsMode && (type === 'task' || type === 'routine')) {
      onParts(type, selectedParts.map(part => detail.trim() ? `${part} — ${detail.trim()}` : part), childId, category, points, weekDays);
      return;
    }
    if (type === 'child') {
      if (!birthDateValid) return;
      const icon = ageLabel(normalizedBirthDate).includes('نوزاد') ? '👶🏻' : child?.avatar ?? '🧒🏻';
      onChild({ name: name.trim(), birthDate: normalizedBirthDate, avatar: icon, color, photo: photo || undefined, interests: interests.trim() || undefined, note: note.trim() || undefined }, child?.id);
    } else if (type === 'task') onTask({ title: name.trim(), childId, points, category, steps: stepTitles.length ? stepTitles.map(title => ({ title, done: task?.steps?.find(step => step.title === title)?.done ?? false })) : undefined, submitted: task?.submitted && task.childId === childId && task.title === name.trim() && task.category === category && task.points === points && JSON.stringify(task.steps?.map(step => step.title) ?? []) === JSON.stringify(stepTitles) ? true : false }, task?.id);
    else if (type === 'routine') onRoutine({ title: name.trim(), childId, points, category, days: weekDays, steps: stepTitles.length ? stepTitles : undefined }, routine?.id);
    else onReward(name.trim(), Math.max(1, Math.round(points)), emoji, reward?.id);
  };
  return <form className="form-content" onSubmit={submit}>
    {type === 'child' && <><p className="form-intro">پروفایل فرزند را با عکس، تاریخ تولد و چند علاقه‌مندی شخصی‌سازی کنید.</p><div className="child-photo-editor"><div className={`child-photo-preview ${color}`}>{photo ? <img src={photo} alt="پیش‌نمایش عکس فرزند"/> : <span>{child?.avatar ?? '🧒🏻'}</span>}</div><div className="child-photo-actions"><b>عکس پروفایل</b><small>عکس مربعی می‌شود و برای همگام‌سازی کم‌حجم ذخیره می‌شود.</small><label className="photo-select-btn"><FileText size={16}/>{photoLoading ? 'در حال آماده‌سازی…' : 'انتخاب عکس'}<input type="file" accept="image/*" disabled={photoLoading} onChange={event => { handlePhotoChange(event.target.files?.[0]); event.target.value = ''; }}/></label>{photo && <button type="button" className="remove-photo-btn" onClick={() => setPhoto('')}>حذف عکس</button>}{photoError && <small className="photo-error" role="alert">{photoError}</small>}</div></div><label>نام فرزند<input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="مثلاً آوا" maxLength={40} required/></label><div className="child-form-row"><label>تاریخ تولد شمسی<input inputMode="numeric" value={birthDate} onChange={event => setBirthDate(event.target.value)} placeholder="مثلاً ۱۴۰۵/۰۸/۱۲" required aria-invalid={birthDate.length > 0 && !birthDateValid}/></label><label>رنگ پروفایل<select value={color} onChange={event => setColor(event.target.value)}><option value="blue">آبی</option><option value="green">سبز</option><option value="pink">صورتی</option></select></label></div><small className="field-hint">روز / ماه / سال شمسی · نمونه: ۱۳۹۴/۰۱/۲۶{birthDate.length > 0 && !birthDateValid && <strong> · تاریخ را بررسی کنید</strong>}</small><label>علاقه‌مندی‌ها<input value={interests} onChange={event => setInterests(event.target.value)} placeholder="مثلاً فوتبال، نقاشی، کتاب" maxLength={80}/></label><label>یادداشت والدین <span className="optional-label">اختیاری</span><textarea value={note} onChange={event => setNote(event.target.value)} placeholder="نکته‌ای که در برنامه‌ریزی و تشویق فرزند کمک می‌کند" maxLength={240} rows={3}/></label></>}
    {type === 'task' && <><p className="form-intro">{task ? 'ویرایش، تاریخ ثبت این کار را تغییر نمی‌دهد.' : 'این کار فقط برای امروز ثبت می‌شود.'}</p><label>عنوان کار<input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="مثلاً مرتب کردن میز مطالعه" required={!partsMode} disabled={partsMode}/></label><ChildPicker value={childId} childrenList={taskChildren} onChange={setChildId} disabled={noChildren}/><CategoryPicker value={category} onChange={value => { setCategory(value); setSelectedParts([]); setDetail(''); }}/>{!item && parts.length > 0 && <ActivityParts parts={parts} selected={selectedParts} setSelected={setSelectedParts} detail={detail} setDetail={setDetail}/>}<PointsInput label="ستاره کار (صفر یعنی بدون جایزه)" value={points} min={0} onChange={setPoints}/><small className="field-hint">فعالیت بدون ستاره نیز ثبت می‌شود؛ ارتباط و گفت‌وگو مهم‌تر از امتیازند.</small></>}
    {type === 'routine' && <><p className="form-intro">این برنامه در روزهای انتخاب‌شده برای فرزند ساخته می‌شود و قابل ویرایش یا توقف است.</p><label>عنوان برنامه<input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="مثلاً حفظ پنج واژه‌ی انگلیسی" required={!partsMode} disabled={partsMode}/></label><ChildPicker value={childId} childrenList={taskChildren} onChange={setChildId} disabled={noChildren}/><CategoryPicker value={category} onChange={value => { setCategory(value); setSelectedParts([]); setDetail(''); }}/>{!item && parts.length > 0 && <ActivityParts parts={parts} selected={selectedParts} setSelected={setSelectedParts} detail={detail} setDetail={setDetail}/>}<WeekdayPicker value={weekDays} onChange={setWeekDays}/><PointsInput label="ستاره پس از تأیید روزانه (صفر یعنی بدون جایزه)" value={points} min={0} onChange={setPoints}/><small className="field-hint">با فرزندتان هدفی کوتاه و قابل تغییر انتخاب کنید؛ استراحت و علاقهٔ او مهم است.</small></>}
    {(type === 'task' || type === 'routine') && !partsMode && <label>مراحل اختیاری (هر خط یک مرحله)<textarea value={stepsText} onChange={event => setStepsText(event.target.value)} rows={3} maxLength={1000} placeholder={'مثلاً:\nآماده کردن کتاب\nمرتب کردن میز'}/><small className="field-hint">حداکثر ۱۲ مرحلهٔ متفاوت، هر کدام تا ۸۰ نویسه؛ تیک هر مرحله ستاره جداگانه ندارد و ارسال کار وابسته به تکمیل همه مراحل نیست.</small>{!stepsValid && <small className="photo-error" role="alert">مرحله‌ها باید متفاوت و کوتاه‌تر از ۸۱ نویسه باشند؛ حداکثر ۱۲ مرحله.</small>}</label>}
    {type === 'reward' && <><p className="form-intro">هزینه‌ی جایزه را با ستاره وارد کنید؛ مبلغ تومانی طبق نرخ تنظیم‌شده نمایش داده می‌شود.</p><label>نام جایزه<input autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="مثلاً یک ساعت بازی" required/></label><label>شکلک جایزه<select value={emoji} onChange={event => setEmoji(event.target.value)}>{['🎁','🎮','🍦','🍰','🛝','📚','⚽','🎨','🍿','🚲','🧸','🌳'].map(value => <option key={value}>{value}</option>)}</select></label><PointsInput label="هزینه به ستاره" value={points} onChange={setPoints}/></>}
    {noChildren && <p className="form-warning">برای ثبت کار روزانه، فرزندی غیر از نوزاد باید در خانواده باشد.</p>}
    <div className="form-actions"><button type="button" className="cancel-btn" onClick={onClose}>انصراف</button><button type="submit" className="primary-btn" disabled={noChildren || photoLoading || ((type === 'task' || type === 'routine') && !partsMode && !stepsValid) || (type !== 'child' && (!Number.isSafeInteger(points) || points < (type === 'reward' ? 1 : 0) || points > 100000)) || (type === 'child' && !birthDateValid) || (type === 'routine' && weekDays.length === 0)}><Plus size={18}/>{type === 'child' ? child ? 'ذخیره‌ی تغییرات' : 'افزودن فرزند' : type === 'task' ? task ? 'ذخیره‌ی تغییرات' : 'ثبت کار امروز' : type === 'routine' ? routine ? 'ذخیره‌ی برنامه' : 'افزودن به برنامه‌ی روزانه' : reward ? 'ذخیره‌ی جایزه' : 'ساخت جایزه'}</button></div>
  </form>;
}
function AdjustmentForm({ child, onAdjust, onClose }: { child?: Child; onAdjust: (childId: string, delta: number, reason: string) => void; onClose: () => void }) {
  const [amount, setAmount] = useState(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [reason, setReason] = useState('');
  if (!child) return <div className="form-content"><p>پروفایل فرزند پیدا نشد.</p><button className="cancel-btn" onClick={onClose}>بستن</button></div>;
  return <form className="form-content" onSubmit={event => { event.preventDefault(); onAdjust(child.id, amount * direction, reason); }}><p className="form-intro">هر اصلاح با دلیل در دفتر تراکنش ثبت می‌شود و قابل بازگردانی خواهد بود.</p><div className="adjust-current"><span>موجودی فعلی</span><b>{toFa(child.balance)} <Star size={16} fill="currentColor"/></b></div><label>نوع اصلاح<select value={direction} onChange={event => setDirection(Number(event.target.value) as 1 | -1)}><option value={1}>افزودن ستاره</option><option value={-1}>کم‌کردن ستاره</option></select></label><PointsInput label="تعداد ستاره" value={amount} onChange={setAmount}/><label>دلیل اصلاح<textarea value={reason} onChange={event => setReason(event.target.value)} placeholder="مثلاً پاداش تلاش ویژه" maxLength={120} rows={3} required/></label>{direction < 0 && amount > child.balance && <p className="cashout-warning">موجودی برای این کاهش کافی نیست.</p>}<div className="form-actions"><button type="button" className="cancel-btn" onClick={onClose}>انصراف</button><button type="submit" className="primary-btn" disabled={!Number.isSafeInteger(amount) || amount < 1 || !reason.trim() || (direction < 0 && amount > child.balance)}>ثبت اصلاح</button></div></form>;
}
function ChildPicker({ value, childrenList, onChange, disabled }: { value: string; childrenList: Child[]; onChange: (value: string) => void; disabled: boolean }) { return <label>برای کدام فرزند؟<select value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>{childrenList.map(child => <option key={child.id} value={child.id}>{child.avatar} {child.name}</option>)}</select></label>; }
function CategoryPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) { return <label>دسته‌بندی<select value={value} onChange={event => onChange(event.target.value)}>{['درس و گفت‌وگو','پژوهش و کنجکاوی','زبان انگلیسی','نماز','قرآن','گفت‌وگوی معنوی','مهربانی','ورزش','خانه','خانواده','سلامتی','مسئولیت‌پذیری','سایر'].map(item => <option key={item}>{item}</option>)}</select></label>; }
function ActivityParts({ parts, selected, setSelected, detail, setDetail }: { parts: string[]; selected: string[]; setSelected: (parts: string[]) => void; detail: string; setDetail: (detail: string) => void }) {
  return <fieldset className="activity-parts"><legend>زیرمجموعه‌های اختیاری</legend><p>می‌توانید یک یا چند مورد را انتخاب کنید؛ هر مورد جداگانه ثبت و تأیید می‌شود. بدون انتخاب، عنوان دلخواه بالا ثبت می‌شود.</p><div>{parts.map(part => <label key={part}><input type="checkbox" checked={selected.includes(part)} onChange={() => setSelected(selected.includes(part) ? selected.filter(value => value !== part) : [...selected, part])}/>{part}</label>)}</div>{selected.length > 0 && <><label>جزئیات مشترک (اختیاری)<input value={detail} onChange={event => setDetail(event.target.value)} maxLength={100} placeholder="مثلاً سورهٔ توحید، آیات ۱ تا ۴"/></label><small className="field-hint">ستارهٔ واردشده به هر مورد جداگانه تعلق می‌گیرد؛ پس از ثبت، هر مورد را می‌توانید جداگانه ویرایش کنید. بدون فشار و متناسب با سن و انتخاب خانواده برنامه‌ریزی کنید.</small></>}</fieldset>;
}
function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (value: number[]) => void }) {
  const toggle = (day: number) => onChange(value.includes(day) ? value.filter(item => item !== day) : [...value, day].sort());
  return <fieldset className="weekday-picker"><legend>روزهای تکرار</legend><div>{WEEKDAYS.map((label, index) => <label key={label} className={value.includes(index) ? 'selected' : ''}><input type="checkbox" checked={value.includes(index)} onChange={() => toggle(index)}/>{label}</label>)}</div></fieldset>;
}
function PointsInput({ label, value, onChange, min = 1 }: { label: string; value: number; onChange: (value: number) => void; min?: number }) { return <label>{label}<div className="number-input"><input type="number" min={min} max="100000" step="1" value={value} onChange={event => onChange(Number(event.target.value))}/><Star size={17} fill="currentColor"/></div></label>; }

export default App;
