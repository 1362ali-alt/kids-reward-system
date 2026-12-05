// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
const mock = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock('../src/taskEvidence', async importOriginal => ({...await importOriginal(), prepareEvidencePhoto: mock.prepare}));
import App from '../src/App';
import { saveParentPin } from '../src/parentAccess';
const key='setareh-family-data-v2';
const day=()=>new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).replaceAll('/','-');
const photo='data:image/jpeg;base64,YWJj';
const fixture=()=>({version:2,dayKey:day(),pointsToToman:1000,children:[{id:'c',name:'آوا',birthDate:'1394-01-01',avatar:'👧',color:'pink',balance:10},{id:'d',name:'مریم',birthDate:'1394-01-01',avatar:'👧',color:'pink',balance:4}],tasks:[{id:'t',title:'ریاضی صفحه ۱۰',childId:'c',points:3,status:'pending',category:'درس و گفت‌وگو',date:'امروز',dayKey:day(),steps:[{title:'تمرین اول',done:false},{title:'تمرین دوم',done:false}]},{id:'q',title:'حفظ آیات',childId:'c',points:1,status:'pending',category:'قرآن',date:'امروز',dayKey:day()}],routines:[],rewards:[],requests:[],activity:[]});
const stored=()=>JSON.parse(localStorage.getItem(key));
const row=title=>screen.getByText(title).closest('article');
const parentLogin=async()=>{fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));return screen.findByRole('navigation',{name:'منوی اصلی'});};
beforeEach(()=>{localStorage.clear();Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});vi.spyOn(window,'confirm').mockReturnValue(true);mock.prepare.mockReset();mock.prepare.mockResolvedValue(photo);});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe('task reports',()=>{
 it('lets a child draft and submit separate task evidence, then lets a parent review and approve once',async()=>{
  localStorage.setItem(key,JSON.stringify(fixture()));await saveParentPin('1234');const view=render(<App/>);fireEvent.click(screen.getByRole('button',{name:/آوا/}));
  const math=row('ریاضی صفحه ۱۰'), quran=row('حفظ آیات');fireEvent.click(within(math).getByRole('checkbox',{name:'تمرین اول'}));
  fireEvent.change(within(math).getByLabelText('توضیح کار «ریاضی صفحه ۱۰»'),{target:{value:'تمرین ۱ را حل کردم\nپاسخ در عکس است'}});
  fireEvent.change(within(quran).getByLabelText('توضیح کار «حفظ آیات»'),{target:{value:'سوره ناس، آیات ۱ تا ۳'}});
  fireEvent.change(within(math).getByLabelText('انتخاب عکس این کار'),{target:{files:[new File(['pic'],'work.jpg',{type:'image/jpeg'})]}});
  await waitFor(()=>expect(stored().tasks[0].evidencePhoto).toBe(photo));
  expect(stored().children[0].balance).toBe(10);expect(stored().tasks[0].steps[0].done).toBe(true);expect(stored().tasks[1].evidenceText).toContain('سوره ناس');
  view.unmount();const again=render(<App/>);fireEvent.click(screen.getByRole('button',{name:/آوا/}));
  const reloaded=row('ریاضی صفحه ۱۰');expect(within(reloaded).getByLabelText('توضیح کار «ریاضی صفحه ۱۰»').value).toContain('تمرین ۱');
  expect(within(reloaded).getByAltText('عکس کار ریاضی صفحه ۱۰').getAttribute('src')).toBe(photo);
  fireEvent.click(within(reloaded).getByRole('button',{name:'انجام دادم'}));await waitFor(()=>expect(stored().tasks[0].submitted).toBe(true));
  expect(within(reloaded).getByLabelText('توضیح کار «ریاضی صفحه ۱۰»').disabled).toBe(true);expect(stored().children[0].balance).toBe(10);
  fireEvent.click(screen.getByRole('button',{name:'ورود والد'}));const nav=await parentLogin();fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
  const parent=screen.getAllByText('ریاضی صفحه ۱۰').map(el=>el.closest('.task-row')).find(Boolean);fireEvent.click(within(parent).getByText(/توضیح و عکس فرزند/));
  expect(within(parent).getByText(/تمرین ۱ را حل کردم/)).toBeTruthy();expect(within(parent).getByAltText('عکس کار ریاضی صفحه ۱۰').getAttribute('src')).toBe(photo);
  fireEvent.click(within(parent).getByRole('button',{name:'تأیید'}));await waitFor(()=>expect(stored().children[0].balance).toBe(13));expect(stored().tasks[0].evidenceText).toContain('تمرین ۱');
  window.confirm.mockReturnValueOnce(false);fireEvent.click(within(parent).getByRole('button',{name:'حذف عکس گزارش'}));expect(stored().tasks[0].evidencePhoto).toBe(photo);
  fireEvent.click(within(parent).getByRole('button',{name:'حذف عکس گزارش'}));await waitFor(()=>expect(stored().tasks[0].evidencePhoto).toBeUndefined());
  expect(stored().children[0].balance).toBe(13);expect(stored().tasks[0].evidenceText).toContain('تمرین ۱');again.unmount();
 });
 it('rejects a photo when the shared storage budget is full, preserving the previous data',async()=>{
  const data=fixture();data.tasks.push(...Array.from({length:6},(_,i)=>({id:`old${i}`,title:'قدیمی',childId:'c',points:0,status:'done',category:'خانه',date:'دیروز',dayKey:'1400-01-01',evidencePhoto:'data:image/jpeg;base64,'+'a'.repeat(75000)})));
  localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);fireEvent.click(screen.getByRole('button',{name:/آوا/}));
  fireEvent.change(within(row('ریاضی صفحه ۱۰')).getByLabelText('انتخاب عکس این کار'),{target:{files:[new File(['x'],'a.jpg',{type:'image/jpeg'})]}});
  expect(await screen.findByText(/فضای عکس‌های تکلیف پر است/)).toBeTruthy();expect(stored().tasks[0].evidencePhoto).toBeUndefined();expect(stored().tasks.slice(2)).toEqual(data.tasks.slice(2));
 });
 it('does not attach a photo after a child leaves while it is being processed',async()=>{
  let resolve;mock.prepare.mockReturnValue(new Promise(r=>{resolve=r;}));localStorage.setItem(key,JSON.stringify(fixture()));await saveParentPin('1234');render(<App/>);fireEvent.click(screen.getByRole('button',{name:/آوا/}));
  const math=row('ریاضی صفحه ۱۰');fireEvent.change(within(math).getByLabelText('انتخاب عکس این کار'),{target:{files:[new File(['x'],'a.jpg',{type:'image/jpeg'})]}});expect(within(math).getByRole('button',{name:'انجام دادم'}).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'ورود والد'}));resolve(photo);await waitFor(()=>expect(screen.getByLabelText('رمز والد')).toBeTruthy());expect(stored().tasks[0].evidencePhoto).toBeUndefined();
 });
 it('rejects malformed evidence in a backup without replacing data',async()=>{
  const data=fixture();localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);const nav=await parentLogin();fireEvent.click(within(nav).getByRole('button',{name:'تنظیمات'}));
  const bad=fixture();bad.tasks[0].evidencePhoto='data:image/svg+xml;base64,YWJj';fireEvent.change(screen.getByLabelText('بازیابی از فایل پشتیبان'),{target:{files:[{name:'bad.json',text:async()=>JSON.stringify(bad)}]}});
  expect(await screen.findByText(/فایل پشتیبان معتبر نیست/)).toBeTruthy();expect(stored()).toEqual(data);
 });
});

it('keeps prior-day submitted reports visible and approvable after rollover',async()=>{
 const data=fixture();data.tasks[0]={...data.tasks[0],dayKey:'1400-01-01',date:'روز قبل',submitted:true,evidenceText:'گزارش دیروز',evidencePhoto:photo};
 localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);const nav=await parentLogin();fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));
 const section=screen.getByText('کارهای روزهای قبل در انتظار تأیید').closest('section');const old=within(section).getByText('ریاضی صفحه ۱۰').closest('.task-row');
 fireEvent.click(within(old).getByText(/توضیح و عکس فرزند/));expect(within(old).getByText('گزارش دیروز')).toBeTruthy();fireEvent.click(within(old).getByRole('button',{name:'تأیید'}));
 await waitFor(()=>expect(stored().children[0].balance).toBe(13));expect(stored().tasks[0].evidencePhoto).toBe(photo);expect(screen.queryByText('کارهای روزهای قبل در انتظار تأیید')).toBeNull();
});

it('prevents transferring a report to another child and resets submission after a material edit',async()=>{
 const data=fixture();data.tasks[0]={...data.tasks[0],submitted:true,evidenceText:'جواب من',evidencePhoto:photo};localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);
 const nav=await parentLogin();fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));const task=screen.getAllByText('ریاضی صفحه ۱۰').map(el=>el.closest('.task-row')).find(Boolean);
 fireEvent.click(within(task).getByRole('button',{name:'ویرایش کار'}));
 fireEvent.change(screen.getByLabelText('برای کدام فرزند؟'),{target:{value:'d'}});fireEvent.click(screen.getByRole('button',{name:'ذخیره‌ی تغییرات'}));
 expect(await screen.findByText(/کار دارای توضیح یا عکس را به فرزند دیگری منتقل نکنید/)).toBeTruthy();expect(stored().tasks[0].childId).toBe('c');
 fireEvent.change(screen.getByLabelText('برای کدام فرزند؟'),{target:{value:'c'}});fireEvent.change(screen.getByLabelText('عنوان کار'),{target:{value:'ریاضی صفحه ۱۱'}});fireEvent.click(screen.getByRole('button',{name:'ذخیره‌ی تغییرات'}));
 await waitFor(()=>expect(stored().tasks[0].title).toBe('ریاضی صفحه ۱۱'));expect(stored().tasks[0].submitted).toBe(false);expect(stored().tasks[0].evidenceText).toBe('جواب من');expect(stored().tasks[0].evidencePhoto).toBe(photo);
});

it('makes a fresh routine task without copying a previous day report',async()=>{
 const data=fixture();data.dayKey='1400-01-01';data.routines=[{id:'r',title:'تمرین روزانه',childId:'c',points:1,category:'درس',active:true,steps:['صفحه اول']}];data.tasks=[{...data.tasks[0],id:'old',routineId:'r',dayKey:'1400-01-01',status:'done',evidenceText:'گزارش دیروز',evidencePhoto:photo}];
 localStorage.setItem(key,JSON.stringify(data));render(<App/>);await waitFor(()=>expect(stored().tasks.some(t=>t.routineId==='r' && t.dayKey===day())).toBe(true));
 const today=stored().tasks.find(t=>t.routineId==='r' && t.dayKey===day());expect(today.evidenceText).toBeUndefined();expect(today.evidencePhoto).toBeUndefined();expect(today.steps).toEqual([{title:'صفحه اول',done:false}]);expect(stored().tasks.find(t=>t.id==='old').evidencePhoto).toBe(photo);
});
