// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const cloud = vi.hoisted(() => ({ onData: null, onReady: null, writes: vi.fn() }));
vi.mock('../src/cloud', () => ({
  readFirebaseConfig: () => ({ apiKey: 'test', projectId: 'test', appId: 'test' }),
  watchAuth: (_config, cb) => { cb({ uid: 'user', email: 'family@example.com' }); return () => {}; },
  watchFamilyData: (_config, _uid, _data, onData, onReady) => { cloud.onData = onData; cloud.onReady = onReady; return () => {}; },
  writeFamilyData: cloud.writes,
  friendlyFirebaseError: () => 'خطا', parseFirebaseConfig: vi.fn(), storeFirebaseConfig: vi.fn(),
  createFamilyAccount: vi.fn(), loginFamilyAccount: vi.fn(), logoutFamilyAccount: vi.fn(),
}));
import App from '../src/App';
import { saveParentPin } from '../src/parentAccess';
const key = 'setareh-family-data-v2';
const today = () => {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date());
  const get = type => parts.find(item => item.type === type).value.padStart(2, '0');
  return `${get('year')}-${get('month')}-${get('day')}`;
};
const family = name => ({ version: 2, dayKey: today(), pointsToToman: 1000, children: [{ id: 'c', name, birthDate: '1394-01-01', avatar: '👧', color: 'pink', balance: 10 }], tasks: [], routines: [], rewards: [], requests: [], activity: [] });
beforeEach(() => { localStorage.clear(); Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true }); cloud.onData = null; cloud.writes.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('preserves differing local data until the parent explicitly accepts the cloud copy', async () => {
  const local = family('نسخه محلی'), remote = family('نسخه ابری');
  localStorage.setItem(key, JSON.stringify(local));
  await saveParentPin('1234');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<App />);
  await waitFor(() => expect(cloud.onData).toBeTypeOf('function'));
  act(() => { expect(cloud.onData(remote)).toBe(false); });
  expect(JSON.parse(localStorage.getItem(key)).children[0].name).toBe('نسخه محلی');
  expect(cloud.writes).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
  fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
  const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
  fireEvent.click(within(nav).getByRole('button', { name: 'تنظیمات' }));
  const accept = screen.getByRole('button', { name: 'استفاده از نسخهٔ ابری در این دستگاه' });
  fireEvent.click(accept);
  expect(JSON.parse(localStorage.getItem(key)).children[0].name).toBe('نسخه محلی');
  confirm.mockReturnValue(true);
  fireEvent.click(accept);
  await waitFor(() => expect(JSON.parse(localStorage.getItem(key)).children[0].name).toBe('نسخه ابری'));
});

it('keeps an unsynced child edit when another device updates, despite late callbacks', async () => {
  const local = family('آوا');
  local.tasks = [{ id: 't', title: 'کتاب', childId: 'c', points: 5, status: 'pending', category: 'خانه', date: 'امروز', dayKey: today() }];
  localStorage.setItem(key, JSON.stringify(local));
  await saveParentPin('1234');
  let finishWrite;
  cloud.writes.mockReturnValue(new Promise(resolve => { finishWrite = resolve; }));
  render(<App />);
  await waitFor(() => expect(cloud.onData).toBeTypeOf('function'));
  act(() => { expect(cloud.onData(local)).toBe(true); cloud.onReady(); });
  fireEvent.click(screen.getByRole('button', { name: /آوا/ }));
  fireEvent.click(screen.getByRole('button', { name: 'انجام دادم' }));
  await waitFor(() => expect(JSON.parse(localStorage.getItem(key)).tasks[0].submitted).toBe(true));
  await waitFor(() => expect(cloud.writes).toHaveBeenCalledOnce(), { timeout: 2000 });
  expect(cloud.writes.mock.calls[0][3]).toEqual(local);
  const remote = { ...local, children: [{ ...local.children[0], balance: 20 }] };
  act(() => { expect(cloud.onData(remote)).toBe(false); cloud.onReady(); });
  expect(JSON.parse(localStorage.getItem(key)).children[0].balance).toBe(10);
  expect(JSON.parse(localStorage.getItem(key)).tasks[0].submitted).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'ورود والد' }));
  fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
  fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
  const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
  fireEvent.click(within(nav).getByRole('button', { name: 'تنظیمات' }));
  expect(screen.getByRole('alert').textContent).toContain('همگام‌سازی متوقف شد');
  expect(screen.getByRole('button', { name: 'در انتظار پایان نوشتن ابری…' }).disabled).toBe(true);
  await act(async () => { finishWrite(); await Promise.resolve(); });
  expect(screen.getByRole('alert').textContent).toContain('همگام‌سازی متوقف شد');
  expect(screen.getByRole('button', { name: 'استفاده از نسخهٔ ابری در این دستگاه' }).disabled).toBe(false);
});

it('does not treat a different map key order as a cloud conflict', async () => {
  const local = family('آوا');
  const reorder = value => Array.isArray(value) ? value.map(reorder) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reorder(item)])) : value;
  const remote = reorder(local);
  localStorage.setItem(key, JSON.stringify(local));
  await saveParentPin('1234');
  render(<App />);
  await waitFor(() => expect(cloud.onData).toBeTypeOf('function'));
  act(() => { expect(cloud.onData(remote)).toBe(true); cloud.onReady(); });
  expect(cloud.writes).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
  fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
  const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
  fireEvent.click(within(nav).getByRole('button', { name: 'تنظیمات' }));
  expect(screen.queryByRole('button', { name: 'استفاده از نسخهٔ ابری در این دستگاه' })).toBeNull();
  expect(JSON.parse(localStorage.getItem(key)).children[0].name).toBe('آوا');
});

it('does not restore a backup while signed into the cloud', async () => {
  const local = family('آوا'); localStorage.setItem(key, JSON.stringify(local)); await saveParentPin('1234');
  render(<App />);
  await waitFor(() => expect(cloud.onData).toBeTypeOf('function'));
  fireEvent.change(screen.getByLabelText('رمز والد'), { target: { value: '1234' } });
  fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
  const nav = await screen.findByRole('navigation', { name: 'منوی اصلی' });
  fireEvent.click(within(nav).getByRole('button', { name: 'تنظیمات' }));
  const input = screen.getByLabelText('بازیابی از فایل پشتیبان');
  fireEvent.change(input, { target: { files: [{name:'backup.json', text: async () => JSON.stringify(family('نسخه دیگر'))}] } });
  expect(await screen.findByText(/پیش از بازیابی، اتصال ابری را بررسی کنید/)).toBeTruthy();
  expect(JSON.parse(localStorage.getItem(key))).toEqual(local);
  expect(cloud.writes).not.toHaveBeenCalled();
});

it('blocks accepting cloud data while local storage is failing and preserves in-memory edits', async () => {
  const local=family('آوا'); local.tasks=[{id:'t',title:'کتاب',childId:'c',points:2,status:'pending',category:'خانه',date:'امروز',dayKey:today()}];
  localStorage.setItem(key,JSON.stringify(local)); await saveParentPin('1234');
  const original=Storage.prototype.setItem; let fail=false; vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(k,v){if(k===key && fail) throw new Error('quota');return original.call(this,k,v);});
  render(<App/>); await waitFor(()=>expect(cloud.onData).toBeTypeOf('function'));
  act(()=>{expect(cloud.onData(local)).toBe(true);cloud.onReady();});
  fireEvent.click(screen.getByRole('button',{name:/آوا/})); fail=true; fireEvent.click(screen.getByRole('button',{name:'انجام دادم'})); await screen.findByText('ذخیره روی دستگاه انجام نشد');
  act(()=>{expect(cloud.onData({...local,children:[{...local.children[0],balance:20}]})).toBe(false);});
  fireEvent.click(screen.getByRole('button',{name:'ورود والد'}));fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
  const nav=await screen.findByRole('navigation',{name:'منوی اصلی'});fireEvent.click(within(nav).getByRole('button',{name:'تنظیمات'}));
  fireEvent.click(screen.getByRole('button',{name:'استفاده از نسخهٔ ابری در این دستگاه'}));
  expect(await screen.findByText(/ابتدا خطای ذخیرهٔ دستگاه را رفع کنید/)).toBeTruthy();
  fail=false;fireEvent.click(screen.getByRole('button',{name:'تلاش دوباره برای ذخیره'}));
  await waitFor(()=>expect(JSON.parse(localStorage.getItem(key)).tasks[0].submitted).toBe(true));expect(JSON.parse(localStorage.getItem(key)).children[0].balance).toBe(10);
});

it('accepts a simulated remote child task report for parent review and approval', async () => {
  const local=family('آوا'); local.tasks=[{id:'t',title:'تکلیف مدرسه',childId:'c',points:3,status:'pending',category:'درس',date:'امروز',dayKey:today()}];
  localStorage.setItem(key,JSON.stringify(local));await saveParentPin('1234'); render(<App/>);
  await waitFor(()=>expect(cloud.onData).toBeTypeOf('function'));
  act(()=>{expect(cloud.onData(local)).toBe(true);cloud.onReady();});
  const remote={...local,tasks:[{...local.tasks[0],submitted:true,evidenceText:'صفحه ۱۰ حل شد',evidencePhoto:'data:image/jpeg;base64,YWJj'}]};
  act(()=>{expect(cloud.onData(remote)).toBe(true);cloud.onReady();});
  await waitFor(()=>expect(JSON.parse(localStorage.getItem(key)).tasks[0].evidenceText).toBe('صفحه ۱۰ حل شد'));
  fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
  const nav=await screen.findByRole('navigation',{name:'منوی اصلی'});fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
  const task=screen.getAllByText('تکلیف مدرسه').map(el=>el.closest('.task-row')).find(Boolean);
  fireEvent.click(within(task).getByText(/توضیح و عکس فرزند/));expect(within(task).getByText('صفحه ۱۰ حل شد')).toBeTruthy();expect(within(task).getByAltText('عکس کار تکلیف مدرسه')).toBeTruthy();
  fireEvent.click(within(task).getByRole('button',{name:'تأیید'}));await waitFor(()=>expect(JSON.parse(localStorage.getItem(key)).children[0].balance).toBe(13));
});
