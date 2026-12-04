// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { webcrypto } from 'node:crypto';
import App from '../src/App';
import { hasParentPin, saveParentPin, verifyParentPin } from '../src/parentAccess';

const STORAGE_KEY = 'setareh-family-data-v2';
const todayKey = () => {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date());
  const get = type => parts.find(item => item.type === type).value.padStart(2, '0');
  return `${get('year')}-${get('month')}-${get('day')}`;
};
const fixture = () => ({
  version: 2, dayKey: todayKey(), pointsToToman: 1000,
  children: [{ id: 'c', name: 'آوا', birthDate: '1394-01-01', avatar: '👧', color: 'pink', balance: 10 }],
  tasks: [{ id: 't', title: 'خواندن کتاب', childId: 'c', points: 5, status: 'pending', category: 'خانه', date: 'امروز', dayKey: todayKey() }],
  routines: [], rewards: [{ id: 'r', title: 'بازی', points: 3, emoji: '🎮', color: 'mint' }], requests: [], activity: [],
});
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY));

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('parent PIN', () => {
  it('stores only a salted verifier and verifies the PIN', async () => {
    expect(hasParentPin()).toBe(false);
    await saveParentPin('123456');
    expect(hasParentPin()).toBe(true);
    expect(localStorage.getItem('setareh-parent-pin-v1')).not.toContain('123456');
    expect(await verifyParentPin('123456')).toBe(true);
    expect(await verifyParentPin('654321')).toBe(false);
    await expect(saveParentPin('12')).rejects.toThrow('invalid-pin');
  });
});

describe('family flows', () => {
  it('does not overwrite unreadable saved data', async () => {
    const badData = '{bad json';
    localStorage.setItem(STORAGE_KEY, badData);
    render(<App />);
    expect(screen.getByRole('heading', { name: 'اطلاعات دستگاه خوانده نشد' })).toBeTruthy();
    await waitFor(() => expect(localStorage.getItem(STORAGE_KEY)).toBe(badData));
  });

  it('lets a child submit a task and request a reward without changing balance', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fixture()));
    await saveParentPin('1234');
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /آوا/ }));
    fireEvent.click(screen.getByRole('button', { name: 'انجام دادم' }));
    fireEvent.click(screen.getByRole('button', { name: 'درخواست جایزه' }));
    await waitFor(() => {
      expect(stored().children[0].balance).toBe(10);
      expect(stored().tasks[0].submitted).toBe(true);
      expect(stored().requests[0].status).toBe('pending');
    });
    expect(screen.getByRole('button', { name: 'در انتظار' }).disabled).toBe(true);
  });

  it('approves a child request once and records a reversal without allowing a second reversal', async () => {
    const data = fixture();
    data.requests = [{ id: 'req', childId: 'c', rewardId: 'r', title: 'بازی', points: 3, status: 'pending', time: 'امروز' }];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    await saveParentPin('1234');
    render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '۱۲۳۴' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    await screen.findByRole('navigation', { name: 'منوی اصلی' });
    fireEvent.click(within(screen.getByRole('navigation', { name: 'منوی اصلی' })).getByRole('button', { name: 'جایزه‌ها' }));
    await screen.findByText('درخواست‌های جایزه');
    const section = screen.getByText('درخواست‌های جایزه').closest('section');
    fireEvent.click(within(section).getByRole('button', { name: 'تأیید' }));
    await waitFor(() => expect(stored().children[0].balance).toBe(7));
    expect(stored().requests[0].status).toBe('approved');
    expect(stored().activity[0].delta).toBe(-3);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'منوی اصلی' })).getByRole('button', { name: 'گزارش' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'بازگردانی' })[0]);
    await waitFor(() => expect(stored().children[0].balance).toBe(10));
    expect(stored().requests[0].status).toBe('reversed');
    expect(stored().activity[0].action).toBe('undo');
    expect(screen.queryByRole('button', { name: 'بازگردانی' })).toBeNull();
  });
});

describe('transaction safeguards', () => {
  async function enterParent(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    await saveParentPin('1234');
    render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    return screen.findByRole('navigation', { name: 'منوی اصلی' });
  }

  it('approves a task once and reverses it into a pending task', async () => {
    const nav = await enterParent(fixture());
    fireEvent.click(within(nav).getByRole('button', { name: /کارها/ }));
    fireEvent.click(screen.getByRole('button', { name: 'تأیید' }));
    await waitFor(() => expect(stored().children[0].balance).toBe(15));
    expect(stored().tasks[0].status).toBe('done');
    expect(stored().activity[0].delta).toBe(5);
    fireEvent.click(within(nav).getByRole('button', { name: 'گزارش' }));
    fireEvent.click(screen.getByRole('button', { name: 'بازگردانی' }));
    await waitFor(() => expect(stored().children[0].balance).toBe(10));
    expect(stored().tasks[0].status).toBe('pending');
    expect(stored().activity[0].delta).toBe(-5);
  });

  it('records cashout as pending, then paid and not reversible', async () => {
    const nav = await enterParent(fixture());
    fireEvent.click(within(nav).getByRole('button', { name: 'جایزه‌ها' }));
    fireEvent.click(screen.getByRole('button', { name: 'تبدیل ستاره به پول نقد' }));
    fireEvent.change(screen.getByLabelText(/تعداد ستاره برای تبدیل/), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: /ثبت تبدیل/ }));
    await waitFor(() => expect(stored().children[0].balance).toBe(6));
    expect(stored().activity[0]).toMatchObject({ delta: -4, money: 4000, paymentStatus: 'pending' });
    fireEvent.click(within(nav).getByRole('button', { name: 'گزارش' }));
    fireEvent.click(screen.getByRole('button', { name: 'ثبت پرداخت' }));
    await waitFor(() => expect(stored().activity[0].paymentStatus).toBe('paid'));
    expect(screen.queryByRole('button', { name: 'بازگردانی' })).toBeNull();
  });
});

describe('history preservation', () => {
  it('retains completed tasks and ledger records when a child is removed', async () => {
    const data = fixture();
    data.tasks.push({ ...data.tasks[0], id: 'done', title: 'کار قدیمی', status: 'done' });
    data.activity = [{ id: 'entry', text: 'کار قدیمی', detail: 'آوا ستاره گرفت', time: 'امروز', kind: 'earn', childId: 'c', taskId: 'done', action: 'task-earn', points: 5, delta: 5, dayKey: todayKey() }];
    data.requests = [{ id: 'req', childId: 'c', rewardId: 'r', title: 'بازی', points: 3, status: 'pending', time: 'امروز' }];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    await saveParentPin('1234');
    render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
    fireEvent.click(within(nav).getByRole('button', { name: 'فرزندان' }));
    fireEvent.click(screen.getByRole('button', { name: 'حذف فرزند' }));
    await waitFor(() => expect(stored().children).toHaveLength(0));
    expect(stored().tasks.map(task => task.id)).toEqual(['done']);
    expect(stored().activity[0]).toMatchObject({ id: 'entry', childId: 'c', taskId: 'done' });
    expect(stored().requests[0].status).toBe('declined');
  });
  it('rejects approval when a balance would exceed safe integer range', async () => {
    const data = fixture();
    data.children[0].balance = Number.MAX_SAFE_INTEGER;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    await saveParentPin('1234');
    render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
    fireEvent.click(within(nav).getByRole('button', { name: /کارها/ }));
    fireEvent.click(screen.getByRole('button', { name: 'تأیید' }));
    expect(screen.getByText('موجودی ستاره از محدودهٔ مجاز بیشتر می‌شود.')).toBeTruthy();
    expect(stored().tasks[0].status).toBe('pending');
    expect(stored().children[0].balance).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe('weekly routines', () => {
  it('creates only due active tasks for today without duplicating existing tasks', async () => {
    const data = fixture();
    const weekday = (new Date().getDay() + 1) % 7;
    const nextDay = (weekday + 1) % 7;
    const base = { title: 'برنامه', childId: 'c', points: 2, category: 'خانه', active: true };
    data.dayKey = '1400-01-01';
    data.routines = [
      { ...base, id: 'due', days: [weekday] },
      { ...base, id: 'existing', days: [weekday] },
      { ...base, id: 'other', days: [nextDay] },
      { ...base, id: 'inactive', days: [weekday], active: false },
      { ...base, id: 'legacy' },
    ];
    data.tasks.push({ ...data.tasks[0], id: 'existing-task', routineId: 'existing' });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    render(<App />);
    await waitFor(() => expect(stored().dayKey).toBe(todayKey()));
    expect(stored().tasks.filter(task => task.routineId === 'due')).toHaveLength(1);
    expect(stored().tasks.filter(task => task.routineId === 'existing')).toHaveLength(1);
    expect(stored().tasks.filter(task => task.routineId === 'legacy')).toHaveLength(1);
    expect(stored().tasks.filter(task => task.routineId === 'other' || task.routineId === 'inactive')).toHaveLength(0);
  });
});

describe('local recovery', () => {
  const backupFile = contents => {
    const file = new File(['backup'], 'backup.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => contents });
    return file;
  };

  it('keeps original data on invalid or cancelled recovery and restores only after confirmation', async () => {
    const broken = '{broken';
    const cloudConfig = 'untouched-config';
    localStorage.setItem(STORAGE_KEY, broken);
    localStorage.setItem('setareh-family-firebase-config-v1', cloudConfig);
    render(<App />);
    const input = screen.getByLabelText('بازیابی از فایل پشتیبان');
    fireEvent.change(input, { target: { files: [backupFile('{invalid')] } });
    await screen.findByRole('alert');
    expect(localStorage.getItem(STORAGE_KEY)).toBe(broken);
    vi.mocked(window.confirm).mockReturnValue(false);
    const backup = JSON.stringify({ format: 'setareh-family-backup-v1', data: fixture(), firebaseConfig: { projectId: 'not-imported' } });
    fireEvent.change(input, { target: { files: [backupFile(backup)] } });
    await waitFor(() => expect(window.confirm).toHaveBeenCalledOnce());
    expect(localStorage.getItem(STORAGE_KEY)).toBe(broken);
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.change(input, { target: { files: [backupFile(backup)] } });
    await waitFor(() => expect(stored().children[0].name).toBe('آوا'));
    expect(screen.getByRole('heading', { name: 'قفل والد را تنظیم کنید' })).toBeTruthy();
    expect(localStorage.getItem('setareh-family-firebase-config-v1')).toBe(cloudConfig);
  });

  it('requires the existing parent PIN before replacing damaged data', async () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    await saveParentPin('1234');
    render(<App />);
    expect(screen.queryByLabelText('بازیابی از فایل پشتیبان')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ورود والد برای بازیابی' }));
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    const input = await screen.findByLabelText('بازیابی از فایل پشتیبان');
    fireEvent.change(input, { target: { files: [backupFile(JSON.stringify(fixture()))] } });
    await waitFor(() => expect(stored().children[0].name).toBe('آوا'));
    expect(await screen.findByRole('navigation', { name: 'منوی اصلی' })).toBeTruthy();
  });
});

describe('supportive activities', () => {
  it('creates, completes, reloads and reverses a no-star activity without changing the balance', async () => {
    const initial = fixture();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    await saveParentPin('1234');
    const view = render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
    fireEvent.click(screen.getAllByRole('button', { name: 'تعریف کار' })[0]);
    fireEvent.change(screen.getByLabelText('عنوان کار'), { target: { value: 'گفت‌وگوی مهربانانه' } });
    expect(screen.getByLabelText('ستاره کار (صفر یعنی بدون جایزه)').value).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'ثبت کار امروز' }));
    await waitFor(() => expect(stored().tasks.some(item => item.title === 'گفت‌وگوی مهربانانه' && item.points === 0)).toBe(true));
    fireEvent.click(within(nav).getByRole('button', { name: /کارها/ }));
    const row = screen.getAllByText('گفت‌وگوی مهربانانه').map(node => node.closest('.task-row')).find(Boolean);
    fireEvent.click(within(row).getByRole('button', { name: 'تأیید' }));
    await waitFor(() => expect(stored().tasks.find(item => item.title === 'گفت‌وگوی مهربانانه').status).toBe('done'));
    expect(stored().children[0].balance).toBe(10);
    expect(stored().activity[0]).toMatchObject({ action: 'task-earn', delta: 0, kind: 'task' });
    view.unmount();
    render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    const nav2 = await screen.findByRole('navigation', { name: 'منوی اصلی' });
    fireEvent.click(within(nav2).getByRole('button', { name: 'گزارش' }));
    fireEvent.click(screen.getByRole('button', { name: 'بازگردانی' }));
    await waitFor(() => expect(stored().tasks.find(item => item.title === 'گفت‌وگوی مهربانانه').status).toBe('pending'));
    expect(stored().children[0].balance).toBe(10);
  });

  it('adds a child without automatically assigning academic or religious routines', async () => {
    const initial = fixture();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    await saveParentPin('1234');
    render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
    fireEvent.click(within(nav).getByRole('button', { name: 'فرزندان' }));
    fireEvent.click(screen.getByRole('button', { name: 'افزودن فرزند' }));
    fireEvent.change(screen.getByLabelText('نام فرزند'), { target: { value: 'ندا' } });
    fireEvent.change(screen.getByLabelText('تاریخ تولد شمسی'), { target: { value: '1400-01-01' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'افزودن فرزند' }));
    await waitFor(() => expect(stored().children).toHaveLength(2));
    expect(stored().routines).toEqual(initial.routines);
    expect(stored().tasks).toEqual(initial.tasks);
  });
});

describe('parenting guide', () => {
  it('offers optional age-specific guidance without changing saved family data', async () => {
    const data = fixture();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    await saveParentPin('1234');
    render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    await screen.findByText(/راهنمای رشد، اخلاق و معنویت/);
    fireEvent.click(screen.getByText(/راهنمای رشد، اخلاق و معنویت/));
    fireEvent.change(screen.getByLabelText('مرحلهٔ رشدی را انتخاب کنید'), { target: { value: 'early' } });
    expect(screen.getByText(/برای نوزاد و کودک خردسال/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('مرحلهٔ رشدی را انتخاب کنید'), { target: { value: 'teen' } });
    expect(screen.getByText(/دربارهٔ هدف، دلیل و حجم فعالیت با نوجوان/)).toBeTruthy();
    expect(stored()).toEqual(data);
  });
});

describe('activity subcategories', () => {
  async function openParent() {
    const data = fixture();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    await saveParentPin('1234');
    render(<App />);
    fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
    return { data, nav };
  }
  it('creates separate prayer routines and approves one without completing the others', async () => {
    const { data, nav } = await openParent();
    fireEvent.click(within(nav).getByRole('button', { name: /کارها/ }));
    fireEvent.click(screen.getAllByRole('button', { name: /افزودن برنامه/ })[0]);
    fireEvent.change(screen.getByLabelText('دسته‌بندی'), { target: { value: 'نماز' } });
    for (const title of ['نماز صبح', 'نماز ظهر', 'نماز عصر', 'نماز مغرب', 'نماز عشاء']) fireEvent.click(screen.getByRole('checkbox', { name: title }));
    fireEvent.change(screen.getByLabelText('ستاره پس از تأیید روزانه (صفر یعنی بدون جایزه)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'افزودن به برنامه‌ی روزانه' }));
    await waitFor(() => expect(stored().routines).toHaveLength(data.routines.length + 5));
    const created = stored().routines.filter(item => item.category === 'نماز');
    expect(created.map(item => item.title)).toEqual(['نماز صبح', 'نماز ظهر', 'نماز عصر', 'نماز مغرب', 'نماز عشاء']);
    expect(new Set(created.map(item => item.id)).size).toBe(5);
    expect(stored().tasks.filter(item => created.some(r => r.id === item.routineId))).toHaveLength(5);
    fireEvent.click(within(nav).getByRole('button', { name: /کارها/ }));
    const row = screen.getAllByText('نماز صبح').map(node => node.closest('.task-row')).find(Boolean);
    fireEvent.click(within(row).getByRole('button', { name: 'تأیید' }));
    await waitFor(() => expect(stored().children[0].balance).toBe(12));
    expect(stored().tasks.find(item => item.title === 'نماز صبح').status).toBe('done');
    expect(stored().tasks.find(item => item.title === 'نماز ظهر').status).toBe('pending');
  });
  it('creates Quran parts with shared detail, warns about duplicates, and preserves previous data when cancelled', async () => {
    const { nav } = await openParent();
    fireEvent.click(screen.getAllByRole('button', { name: 'تعریف کار' })[0]);
    fireEvent.change(screen.getByLabelText('دسته‌بندی'), { target: { value: 'قرآن' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'حفظ آیات جدید' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'مرور محفوظات' }));
    fireEvent.change(screen.getByLabelText('جزئیات مشترک (اختیاری)'), { target: { value: 'سوره توحید' } });
    fireEvent.click(screen.getByRole('button', { name: 'ثبت کار امروز' }));
    await waitFor(() => expect(stored().tasks.some(item => item.title === 'حفظ آیات جدید — سوره توحید')).toBe(true));
    expect(stored().tasks.some(item => item.title === 'مرور محفوظات — سوره توحید')).toBe(true);
    const before = stored();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(within(nav).getByRole('button', { name: 'خانه' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'تعریف کار' })[0]);
    fireEvent.change(screen.getByLabelText('دسته‌بندی'), { target: { value: 'قرآن' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'حفظ آیات جدید' }));
    fireEvent.change(screen.getByLabelText('جزئیات مشترک (اختیاری)'), { target: { value: 'سوره توحید' } });
    fireEvent.click(screen.getByRole('button', { name: 'ثبت کار امروز' }));
    expect(confirm).toHaveBeenCalled();
    expect(stored()).toEqual(before);
    confirm.mockRestore();
  });
});

describe('temporary routine pause', () => {
  it('preserves tasks, ledger and balance while paused, survives reload and resumes without duplicates', async () => {
    const data = fixture();
    data.routines = [{ id: 'routine', title: 'مطالعه', childId: 'c', category: 'خانه', points: 3, active: true }];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); await saveParentPin('1234');
    const view = render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'), {target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button',{name:'توقف موقت برنامه‌ها'}));
    expect(stored().routinesPaused).toBeUndefined();
    fireEvent.click(screen.getByRole('button',{name:'توقف موقت برنامه‌ها'}));
    await waitFor(() => expect(stored().routinesPaused).toBe(true));
    expect(stored().tasks).toEqual(data.tasks); expect(stored().activity).toEqual(data.activity); expect(stored().children).toEqual(data.children);
    const paused = stored(); paused.dayKey = '1400-01-01'; localStorage.setItem(STORAGE_KEY,JSON.stringify(paused));
    view.unmount(); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'), {target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav2 = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav2).getByRole('button',{name:'کارها'}));
    expect(stored().tasks).toEqual(data.tasks);
    fireEvent.click(screen.getByRole('button',{name:'از سر گرفتن برنامه‌ها'}));
    await waitFor(() => expect(stored().tasks.filter(task => task.routineId === 'routine')).toHaveLength(1));
    expect(stored().routinesPaused).toBe(false); expect(stored().children).toEqual(data.children);
    fireEvent.click(screen.getByRole('button',{name:'توقف موقت برنامه‌ها'}));
    fireEvent.click(screen.getByRole('button',{name:'از سر گرفتن برنامه‌ها'}));
    await waitFor(() => expect(stored().routinesPaused).toBe(false));
    expect(stored().tasks.filter(task => task.routineId === 'routine')).toHaveLength(1);
  });
  it('stores newly created routines without generating today tasks while paused', async () => {
    const data = {...fixture(), routinesPaused:true};
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'), {target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
    fireEvent.click(screen.getAllByRole('button',{name:'افزودن برنامه'})[0]);
    fireEvent.change(screen.getByLabelText('عنوان برنامه'),{target:{value:'بازی در طبیعت'}});
    fireEvent.click(screen.getByRole('button',{name:'افزودن به برنامه‌ی روزانه'}));
    await waitFor(() => expect(stored().routines).toHaveLength(1));
    expect(stored().tasks).toEqual(data.tasks);
    fireEvent.click(screen.getByRole('button',{name:'از سر گرفتن برنامه‌ها'}));
    await waitFor(() => expect(stored().tasks.some(task => task.title === 'بازی در طبیعت')).toBe(true));
  });
});

describe('weekly view and reward delivery', () => {
  it('shows recorded tasks for the selected child without modifying data', async () => {
    const data = fixture(); data.children.push({ ...data.children[0], id:'d', name:'مریم', balance:0 });
    data.tasks.push({ ...data.tasks[0], id:'other', childId:'d', title:'بازی گروهی', status:'done' });
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
    fireEvent.click(screen.getByText('کارهای هفت روز اخیر هر فرزند'));
    const section = screen.getByText('کارهای هفت روز اخیر هر فرزند').closest('details');
    expect(within(section).getByText(/خواندن کتاب/)).toBeTruthy();
    fireEvent.change(within(section).getByLabelText('انتخاب فرزند'),{target:{value:'d'}});
    expect(within(section).getByText(/بازی گروهی/)).toBeTruthy();
    expect(within(section).getByText('انجام‌شده')).toBeTruthy();
    expect(stored()).toEqual(data);
  });
  it('tracks delivered rewards without a second debit or allowing a refund after delivery', async () => {
    const data = fixture(); data.requests = [{id:'req', childId:'c',rewardId:'r',title:'بازی',points:3,status:'pending',time:'امروز'}];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'جایزه‌ها'}));
    fireEvent.click(within(screen.getByText('درخواست‌های جایزه').closest('section')).getByRole('button',{name:'تأیید'}));
    await waitFor(() => expect(stored().children[0].balance).toBe(7));
    expect(stored().activity[0].deliveryStatus).toBe('pending');
    fireEvent.click(within(nav).getByRole('button',{name:'گزارش'}));
    vi.mocked(window.confirm).mockReturnValueOnce(false); fireEvent.click(screen.getByRole('button',{name:'ثبت تحویل جایزه'}));
    expect(stored().activity[0].deliveryStatus).toBe('pending');
    fireEvent.click(screen.getByRole('button',{name:'ثبت تحویل جایزه'}));
    await waitFor(() => expect(stored().activity[0].deliveryStatus).toBe('delivered'));
    expect(stored().children[0].balance).toBe(7); expect(screen.queryByRole('button',{name:'بازگردانی'})).toBeNull();
  });
});

describe('optional activity checklists', () => {
  it('records child step progress without awarding stars and keeps it after approval', async () => {
    const data = fixture(); data.tasks[0].steps = [{title:'انتخاب کتاب',done:false},{title:'خواندن',done:false}];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.click(screen.getByRole('button',{name:/آوا/}));
    fireEvent.click(screen.getByRole('checkbox',{name:'انتخاب کتاب'}));
    await waitFor(() => expect(stored().tasks[0].steps[0].done).toBe(true));
    expect(stored().children[0].balance).toBe(10); expect(stored().activity).toEqual([]);
    fireEvent.click(screen.getByRole('button',{name:'انجام دادم'}));
    expect(screen.getByRole('checkbox',{name:'خواندن'}).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:/ورود والد/}));
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
    expect(screen.getByText(/مراحل: ✓ انتخاب کتاب · ○ خواندن/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'تأیید'}));
    await waitFor(() => expect(stored().children[0].balance).toBe(15));
    expect(stored().tasks[0].steps).toEqual([{title:'انتخاب کتاب',done:true},{title:'خواندن',done:false}]);
  });
  it('creates a fresh unchecked checklist from a routine after the day changes', async () => {
    const data = fixture(); data.dayKey = '1400-01-01';
    data.routines = [{id:'routine',title:'آماده‌سازی',childId:'c',category:'خانه',points:0,active:true,steps:['کتاب','میز']}];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); render(<App/>);
    await waitFor(() => expect(stored().tasks.some(t => t.routineId === 'routine')).toBe(true));
    expect(stored().tasks.find(t => t.routineId === 'routine').steps).toEqual([{title:'کتاب',done:false},{title:'میز',done:false}]);
    expect(stored().children[0].balance).toBe(10);
  });
  it('validates duplicate steps and stores a one-off checklist', async () => {
    localStorage.setItem(STORAGE_KEY,JSON.stringify(fixture())); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(screen.getAllByRole('button',{name:'تعریف کار'})[0]);
    fireEvent.change(screen.getByLabelText('عنوان کار'),{target:{value:'تمرین'}});
    const field = screen.getByLabelText(/مراحل اختیاری/); fireEvent.change(field,{target:{value:'کتاب\nکتاب'}});
    expect(screen.getByRole('button',{name:'ثبت کار امروز'}).disabled).toBe(true);
    fireEvent.change(field,{target:{value:'کتاب\nمیز'}}); fireEvent.click(screen.getByRole('button',{name:'ثبت کار امروز'}));
    await waitFor(() => expect(stored().tasks.find(t => t.title === 'تمرین')?.steps).toEqual([{title:'کتاب',done:false},{title:'میز',done:false}]));
  });
});

it('editing routine steps preserves checked matching steps, resets submission and keeps completed history', async () => {
  const data = fixture();
  data.routines = [{id:'rr', title:'تمرین',childId:'c',category:'خانه',points:2,active:true,steps:['الف','ب']}];
  data.tasks = [
    {...data.tasks[0],id:'current',title:'تمرین',routineId:'rr',submitted:true,steps:[{title:'الف',done:true},{title:'ب',done:false}]},
    {...data.tasks[0],id:'old',title:'تمرین قدیمی',routineId:'rr',dayKey:'1400-01-01',status:'done',steps:[{title:'الف',done:true}]},
  ];
  localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
  fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
  const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
  fireEvent.click(screen.getByRole('button',{name:'ویرایش برنامه'}));
  fireEvent.change(screen.getByLabelText(/مراحل اختیاری/),{target:{value:'الف\nج'}});
  fireEvent.click(screen.getByRole('button',{name:'ذخیره‌ی برنامه'}));
  await waitFor(() => expect(stored().tasks.find(t=>t.id==='current').steps).toEqual([{title:'الف',done:true},{title:'ج',done:false}]));
  expect(stored().tasks.find(t=>t.id==='current').submitted).toBe(false);
  expect(stored().tasks.find(t=>t.id==='old')).toEqual(data.tasks[1]);
});

describe('Quran journal', () => {
  it('records and reloads review without changing tasks or stars, then confirms deletion', async () => {
    const original = fixture(); localStorage.setItem(STORAGE_KEY, JSON.stringify(original)); await saveParentPin('1234');
    const view = render(<App/>);
    const enter = async () => {
      fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
      const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
    };
    await enter();
    fireEvent.change(screen.getByLabelText('نوع فعالیت'),{target:{value:'review'}});
    fireEvent.change(screen.getByLabelText('نام سوره'),{target:{value:'ناس'}});
    fireEvent.change(screen.getByLabelText('از آیه'),{target:{value:'5'}});
    fireEvent.change(screen.getByLabelText('تا آیه'),{target:{value:'2'}});
    expect(screen.getByRole('button',{name:'ثبت در دفتر قرآن'}).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('تا آیه'),{target:{value:'6'}});
    fireEvent.change(screen.getByLabelText('یادداشت اختیاری'),{target:{value:'با همراهی'}});
    fireEvent.click(screen.getByRole('button',{name:'ثبت در دفتر قرآن'}));
    await waitFor(() => expect(stored().quranEntries).toHaveLength(1));
    expect(stored().quranEntries[0]).toMatchObject({childId:'c',kind:'review',surah:'ناس',from:5,to:6,dayKey:todayKey(),note:'با همراهی'});
    expect(stored().children).toEqual(original.children); expect(stored().tasks).toEqual(original.tasks); expect(stored().activity).toEqual([]);
    view.unmount(); render(<App/>); await enter();
    expect(screen.getByText(/مرور · ناس، آیات 5 تا 6/)).toBeTruthy();
    window.confirm.mockReturnValueOnce(false); fireEvent.click(screen.getByRole('button',{name:/حذف ثبت ناس/})); expect(stored().quranEntries).toHaveLength(1);
    fireEvent.click(screen.getByRole('button',{name:/حذف ثبت ناس/})); await waitFor(() => expect(stored().quranEntries).toHaveLength(0));
  });
});

it('schedules, reschedules and records Quran review without affecting stars', async () => {
  const data = fixture(); data.quranEntries = [{id:'q',childId:'c',kind:'memorize',surah:'ناس',from:1,to:6,dayKey:todayKey(),note:'یادداشت'}];
  localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234');
  const view = render(<App/>);
  const enter = async () => { fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'})); const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'کارها'})); };
  await enter(); fireEvent.click(screen.getByRole('button',{name:'تعیین تاریخ مرور'}));
  const date = screen.getByLabelText('تاریخ شمسی مرور');
  fireEvent.change(date,{target:{value:'۱۴۰۴/۱۲/۳۰'}}); expect(screen.getByRole('button',{name:'ذخیره تاریخ مرور'}).disabled).toBe(true);
  fireEvent.change(date,{target:{value:'۱۴۰۳/۱۲/۳۰'}}); fireEvent.click(screen.getByRole('button',{name:'ذخیره تاریخ مرور'}));
  await waitFor(() => expect(stored().quranEntries[0].reviewOn).toBe('1403-12-30'));
  expect(screen.getByText(/مرور پیشنهادی: 1403-12-30 · موعد رسیده/)).toBeTruthy();
  view.unmount(); render(<App/>); await enter(); expect(screen.getByText(/مرور پیشنهادی: 1403-12-30/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'تغییر تاریخ مرور'})); fireEvent.change(screen.getByLabelText('تاریخ شمسی مرور'),{target:{value:'۱۵۰۰/۰۱/۰۱'}}); fireEvent.click(screen.getByRole('button',{name:'ذخیره تاریخ مرور'}));
  expect(await screen.findByText(/در آینده/)).toBeTruthy();
  window.confirm.mockReturnValueOnce(false); fireEvent.click(screen.getByRole('button',{name:'ثبت انجام مرور'})); expect(stored().quranEntries).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'ثبت انجام مرور'}));
  await waitFor(() => expect(stored().quranEntries).toHaveLength(2));
  expect(stored().quranEntries[0]).toMatchObject({kind:'review',surah:'ناس',from:1,to:6,dayKey:todayKey()});
  expect(stored().quranEntries[1].reviewOn).toBeUndefined();
  expect(stored().children).toEqual(data.children); expect(stored().tasks).toEqual(data.tasks); expect(stored().activity).toEqual(data.activity);
  fireEvent.click(screen.getAllByRole('button',{name:'تعیین تاریخ مرور'})[0]); fireEvent.change(screen.getByLabelText('تاریخ شمسی مرور'),{target:{value:'1405/01/01'}}); fireEvent.click(screen.getByRole('button',{name:'ذخیره تاریخ مرور'}));
  fireEvent.click(screen.getByRole('button',{name:'تغییر تاریخ مرور'})); fireEvent.change(screen.getByLabelText('تاریخ شمسی مرور'),{target:{value:''}}); fireEvent.click(screen.getByRole('button',{name:'ذخیره تاریخ مرور'}));
  await waitFor(() => expect(stored().quranEntries.every(entry => !entry.reviewOn)).toBe(true));
});

describe('pending reward deliveries', () => {
  it('lists only undelivered current transactions and delivers without changing the balance', async () => {
    const data = fixture(); const reward = {id:'a',text:'دوچرخه',detail:'آوا',time:'امروز',kind:'spend',action:'reward-spend',childId:'c',points:3,delta:-3,deliveryStatus:'pending'};
    data.activity = [reward,{...reward,id:'legacy',text:'قدیمی',deliveryStatus:undefined},{...reward,id:'delivered',text:'تحویل‌شده قبلی',deliveryStatus:'delivered'},{...reward,id:'reversed',text:'بازگردانده',reversedBy:'rev'}, {id:'rev',text:'اصلاح',detail:'آوا',time:'امروز',kind:'earn',action:'undo',points:3,delta:3}];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav=await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'جایزه‌ها'}));
    const panel=screen.getByRole('region',{name:'جایزه‌های در انتظار تحویل'});
    expect(within(panel).getByText('دوچرخه')).toBeTruthy(); expect(within(panel).queryByText('قدیمی')).toBeNull(); expect(within(panel).queryByText('بازگردانده')).toBeNull(); expect(within(panel).queryByText('تحویل‌شده قبلی')).toBeNull();
    window.confirm.mockReturnValueOnce(false); fireEvent.click(within(panel).getByRole('button',{name:'ثبت تحویل جایزه'})); expect(stored().activity[0].deliveryStatus).toBe('pending');
    fireEvent.click(within(panel).getByRole('button',{name:'ثبت تحویل جایزه'}));
    await waitFor(() => expect(stored().activity[0].deliveryStatus).toBe('delivered'));
    expect(stored().children[0].balance).toBe(10); expect(screen.queryByRole('region',{name:'جایزه‌های در انتظار تحویل'})).toBeNull();
    fireEvent.click(within(nav).getByRole('button',{name:'گزارش'})); expect(screen.getByText('ثبت‌های جایزه')).toBeTruthy();
  });
  it('removes reversed pending delivery and restores stars once', async () => {
    const data = fixture(); data.children[0].balance=7; data.requests=[{id:'rq',childId:'c',rewardId:'r',title:'بازی',points:3,status:'approved',time:'امروز'}]; data.activity=[{id:'x',text:'بازی',detail:'آوا',time:'امروز',kind:'spend',action:'reward-spend',requestId:'rq',childId:'c',points:3,delta:-3,deliveryStatus:'pending'}];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav=await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'جایزه‌ها'}));
    fireEvent.click(within(screen.getByRole('region',{name:'جایزه‌های در انتظار تحویل'})).getByRole('button',{name:'بازگردانی'}));
    await waitFor(() => expect(stored().children[0].balance).toBe(10));
    expect(stored().requests[0].status).toBe('reversed'); expect(stored().activity.find(item=>item.id==='x').reversedBy).toBeTruthy();
    expect(screen.queryByRole('region',{name:'جایزه‌های در انتظار تحویل'})).toBeNull();
  });
});

describe('child reward request history', () => {
  it('shows only the selected child’s actual requests, without guessing legacy delivery or changing data', async () => {
    const data = fixture(); data.children.push({...data.children[0],id:'d',name:'مریم'});
    const req = (id, title, status, childId='c') => ({id,childId,rewardId:'r',title,points:3,status,time:'امروز'});
    data.requests=[req('p','درخواست منتظر','pending'),req('d','هدیه تحویل','approved'),req('w','هدیه آماده','approved'),req('u','هدیه قدیمی','approved'),req('n','هدیه ردشده','declined'),req('r','هدیه بازگشتی','reversed'),req('other','راز فرزند دیگر','pending','d')];
    data.activity=[{id:'ad',text:'هدیه تحویل',detail:'آوا',time:'امروز',kind:'spend',action:'reward-spend',requestId:'d',childId:'c',points:3,delta:-3,deliveryStatus:'delivered'}, {id:'aw',text:'هدیه آماده',detail:'آوا',time:'امروز',kind:'spend',action:'reward-spend',requestId:'w',childId:'c',points:3,delta:-3,deliveryStatus:'pending'}];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>); fireEvent.click(screen.getByRole('button',{name:/آوا/}));
    const panel=screen.getByRole('region',{name:'درخواست‌های من'});
    const statusFor=title=>within(within(panel).getByText(title).closest('li'));
    expect(statusFor('درخواست منتظر').getByText('منتظر پاسخ والد')).toBeTruthy();
    expect(statusFor('هدیه تحویل').getByText('تحویل داده شد')).toBeTruthy();
    expect(statusFor('هدیه آماده').getByText('تأیید شد، منتظر تحویل')).toBeTruthy();
    expect(statusFor('هدیه قدیمی').getByText('تأیید شد، وضعیت تحویل نامشخص')).toBeTruthy();
    expect(statusFor('هدیه ردشده').getByText('والد این بار تأیید نکرد')).toBeTruthy();
    expect(statusFor('هدیه بازگشتی').getByText('بازگردانده شد')).toBeTruthy();
    expect(within(panel).queryByText('راز فرزند دیگر')).toBeNull(); expect(stored()).toEqual(data);
  });
  it('updates from request to approval and delivery, including after reload', async () => {
    localStorage.setItem(STORAGE_KEY,JSON.stringify(fixture())); await saveParentPin('1234'); const view=render(<App/>);
    fireEvent.click(screen.getByRole('button',{name:/آوا/})); fireEvent.click(screen.getByRole('button',{name:'درخواست جایزه'}));
    expect(within(screen.getByRole('region',{name:'درخواست‌های من'})).getByText('منتظر پاسخ والد')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:/ورود والد/})); fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav=await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'جایزه‌ها'})); fireEvent.click(within(screen.getByText('درخواست‌های جایزه').closest('section')).getByRole('button',{name:'تأیید'}));
    fireEvent.click(within(screen.getByRole('region',{name:'جایزه‌های در انتظار تحویل'})).getByRole('button',{name:'ثبت تحویل جایزه'}));
    await waitFor(()=>expect(stored().activity[0].deliveryStatus).toBe('delivered')); expect(stored().children[0].balance).toBe(7);
    view.unmount(); render(<App/>); fireEvent.click(screen.getByRole('button',{name:/آوا/})); expect(within(screen.getByRole('region',{name:'درخواست‌های من'})).getByText('تحویل داده شد')).toBeTruthy();
  });
});

describe('ledger filters', () => {
  it('filters history by child, type and text without changing records, and includes legacy and removed children', async () => {
    const data=fixture(); data.children.push({...data.children[0],id:'all',name:'مریم'});
    const event=(id,text,action,childId) => ({id,text,detail:`توضیح ${text}`,time:'امروز',kind:'task',...(action ? {action}:{}),...(childId === undefined ? {} : {childId})});
    data.activity=[event('1','خواندن کتاب','task-earn','c'),event('2','جایزه بازی','reward-spend','all'),event('3','اصلاح قدیمی','undo','removed'),event('4','رویداد قدیمی',undefined,undefined)];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav=await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'گزارش'}));
    const panel=screen.getByRole('region',{name:'تاریخچه‌ی خانواده'}); expect(within(panel).getByRole('status').textContent).toContain('۴');
    fireEvent.change(within(panel).getByLabelText('فرزند در تاریخچه'),{target:{value:'child:all'}});
    expect(within(panel).getByText('جایزه بازی')).toBeTruthy(); expect(within(panel).queryByText('خواندن کتاب')).toBeNull();
    fireEvent.change(within(panel).getByLabelText('نوع رویداد'),{target:{value:'task'}}); expect(within(panel).getByText('رویدادی با این فیلتر پیدا نشد.')).toBeTruthy();
    fireEvent.change(within(panel).getByLabelText('نوع رویداد'),{target:{value:'reward'}}); fireEvent.change(within(panel).getByLabelText('جست‌وجوی تاریخچه'),{target:{value:'توضیح'}}); expect(within(panel).getByText('جایزه بازی')).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button',{name:'پاک کردن فیلترها'}));
    fireEvent.change(within(panel).getByLabelText('فرزند در تاریخچه'),{target:{value:'child:removed'}}); expect(within(panel).getByText('اصلاح قدیمی')).toBeTruthy();
    fireEvent.change(within(panel).getByLabelText('فرزند در تاریخچه'),{target:{value:'unassigned'}}); fireEvent.change(within(panel).getByLabelText('نوع رویداد'),{target:{value:'unknown'}}); expect(within(panel).getByText('رویداد قدیمی')).toBeTruthy();
    expect(stored()).toEqual(data);
  });
  it('keeps filtered transaction actions operational', async () => {
    const data=fixture(); data.children[0].balance=7; data.activity=[{id:'x',text:'بازی',detail:'آوا',time:'امروز',kind:'spend',action:'reward-spend',childId:'c',points:3,delta:-3,deliveryStatus:'pending'}];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    const nav=await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'گزارش'}));
    fireEvent.change(screen.getByLabelText('نوع رویداد'),{target:{value:'reward'}}); fireEvent.click(screen.getByRole('button',{name:'بازگردانی'}));
    await waitFor(()=>expect(stored().children[0].balance).toBe(10)); expect(stored().activity.find(item=>item.id==='x').reversedBy).toBeTruthy();
    expect(screen.queryByRole('button',{name:'بازگردانی'})).toBeNull();
  });
});

describe('getting started and privacy guidance', () => {
  it('explains actual privacy limits without changing data and links to backup settings', async () => {
    const data=fixture(); localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); await saveParentPin('1234'); render(<App/>);
    fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
    await screen.findByRole('navigation',{name:'منوی اصلی'});
    const guide=screen.getByText('شروع و حریم خصوصی').closest('details'); fireEvent.click(within(guide).getByText('شروع و حریم خصوصی'));
    expect(within(guide).getByText(/فایل پشتیبان JSON رمزگذاری نشده/)).toBeTruthy();
    expect(within(guide).getByText(/ورود به پروفایل کودک رمز جداگانه ندارد/)).toBeTruthy();
    expect(within(guide).getByText(/Firebase واقعی هنوز آزموده نشده/)).toBeTruthy();
    expect(stored()).toEqual(data);
    fireEvent.click(within(guide).getByRole('button',{name:'رفتن به تنظیمات و پشتیبان'}));
    expect(screen.getByRole('heading',{name:'تنظیمات و پشتیبان'})).toBeTruthy(); expect(stored()).toEqual(data);
  });
  it('does not claim data stays only on device when cloud may be in use', async () => {
    localStorage.setItem(STORAGE_KEY,JSON.stringify(fixture())); await saveParentPin('1234'); render(<App/>);
    expect(screen.getByText(/در صورت استفاده از اتصال ابری، به Firebase نیز ارسال می‌شود/)).toBeTruthy();
  });
});
