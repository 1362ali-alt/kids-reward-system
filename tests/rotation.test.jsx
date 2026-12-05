// @vitest-environment jsdom
import React from 'react';
import {webcrypto} from 'node:crypto';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import App from '../src/App';
import {saveParentPin} from '../src/parentAccess';
const key='setareh-family-data-v2';
const day=()=>new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).replaceAll('/','-');
const family=()=>({version:2,dayKey:day(),pointsToToman:1000,children:[{id:'a',name:'آوا',birthDate:'1394-01-01',avatar:'👧',color:'pink',balance:10},{id:'b',name:'مریم',birthDate:'1394-01-01',avatar:'👧',color:'pink',balance:7}],tasks:[],routines:[],rewards:[],requests:[],activity:[]});
const stored=()=>JSON.parse(localStorage.getItem(key));
const plan=()=>({id:'r',title:'گلدان',category:'خانه',points:2,childIds:['a','b'],steps:['آب بده']});
const task=()=>({id:'t',rotationId:'r',title:'گلدان',category:'خانه',points:2,childId:'a',status:'pending',date:'امروز',dayKey:day(),steps:[{title:'آب بده',done:false}]});
async function enter(){fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));const nav=await screen.findByRole('navigation',{name:'منوی اصلی'});fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));return nav;}
const panel=()=>screen.getByRole('region',{name:'نوبت‌بندی کار مشترک'});
beforeEach(()=>{localStorage.clear();Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});vi.spyOn(window,'confirm').mockReturnValue(true);});afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe('rotation plans',()=>{
 it('creates a plan in selection order and assigns exactly one task at a time',async()=>{
  const data=family();localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');const view=render(<App/>);await enter();
  fireEvent.click(within(panel()).getByText('ساخت نوبت‌بندی جدید'));fireEvent.change(within(panel()).getByLabelText('عنوان کار نوبتی'),{target:{value:'گلدان'}});
  fireEvent.click(within(panel()).getByRole('checkbox',{name:'مریم'}));fireEvent.click(within(panel()).getByRole('checkbox',{name:'آوا'}));
  fireEvent.change(within(panel()).getByLabelText('ستارهٔ کار نوبتی'),{target:{value:'2'}});fireEvent.change(within(panel()).getByLabelText(/مراحل کار نوبتی/),{target:{value:'آب بده\nآب بده'}});
  expect(within(panel()).getByRole('button',{name:'ذخیره نوبت‌بندی'}).disabled).toBe(true);fireEvent.change(within(panel()).getByLabelText(/مراحل کار نوبتی/),{target:{value:'آب بده'}});
  fireEvent.click(within(panel()).getByRole('button',{name:'ذخیره نوبت‌بندی'}));await waitFor(()=>expect(stored().rotations).toHaveLength(1));expect(stored().rotations[0].childIds).toEqual(['b','a']);expect(stored().tasks).toEqual([]);expect(stored().children).toEqual(data.children);
  window.confirm.mockReturnValueOnce(false);fireEvent.click(within(panel()).getByRole('button',{name:'واگذاری به مریم'}));expect(stored().tasks).toHaveLength(0);
  fireEvent.click(within(panel()).getByRole('button',{name:'واگذاری به مریم'}));await waitFor(()=>expect(stored().tasks).toHaveLength(1));expect(stored().tasks[0]).toMatchObject({childId:'b',rotationId:stored().rotations[0].id,points:2,status:'pending',steps:[{title:'آب بده',done:false}]});
  expect(stored().rotations[0].childIds).toEqual(['a','b']);expect(within(panel()).getByRole('button',{name:'واگذاری به آوا'}).disabled).toBe(true);expect(stored().children).toEqual(data.children);
  view.unmount();render(<App/>);await enter();expect(within(panel()).getByRole('button',{name:'واگذاری به آوا'}).disabled).toBe(true);
  const row=screen.getAllByText('گلدان').map(el=>el.closest('.task-row')).find(Boolean);fireEvent.click(within(row).getByRole('button',{name:'تأیید'}));await waitFor(()=>expect(stored().children[1].balance).toBe(9));
  fireEvent.click(within(panel()).getByRole('button',{name:'واگذاری به آوا'}));await waitFor(()=>expect(stored().tasks).toHaveLength(2));expect(stored().tasks[0].childId).toBe('a');expect(stored().children[0].balance).toBe(10);
 });
 it('skips without awarding stars and removal preserves already assigned tasks',async()=>{
  const data=family();data.rotations=[plan()];localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);await enter();
  window.confirm.mockReturnValueOnce(false);fireEvent.click(within(panel()).getByRole('button',{name:'رد کردن این نوبت'}));expect(stored().rotations[0].childIds).toEqual(['a','b']);
  fireEvent.click(within(panel()).getByRole('button',{name:'رد کردن این نوبت'}));await waitFor(()=>expect(stored().rotations[0].childIds).toEqual(['b','a']));expect(stored().children).toEqual(data.children);expect(stored().activity).toEqual([]);
  fireEvent.click(within(panel()).getByRole('button',{name:'واگذاری به مریم'}));await waitFor(()=>expect(stored().tasks).toHaveLength(1));const assigned=stored().tasks[0];
  fireEvent.click(within(panel()).getByRole('button',{name:'حذف نوبت‌بندی گلدان'}));await waitFor(()=>expect(stored().rotations).toEqual([]));expect(stored().tasks[0]).toEqual(assigned);expect(stored().children).toEqual(data.children);
 });
 it('keeps old pending rotation available for child report and step selection',async()=>{
  const data=family();data.rotations=[{...plan(),childIds:['b','a']}];data.tasks=[{...task(),dayKey:'1400-01-01',date:'گذشته'}];localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);fireEvent.click(screen.getByRole('button',{name:/آوا/}));
  fireEvent.click(screen.getByRole('checkbox',{name:'آب بده'}));fireEvent.change(screen.getByLabelText('توضیح کار «گلدان»'),{target:{value:'انجام دادم'}});fireEvent.click(screen.getByRole('button',{name:'انجام دادم'}));
  await waitFor(()=>expect(stored().tasks[0]).toMatchObject({submitted:true,evidenceText:'انجام دادم',steps:[{title:'آب بده',done:true}]}));expect(stored().children[0].balance).toBe(10);
 });
 it('rejects invalid rotation backups and keeps existing data',async()=>{
  const data=family();localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);const nav=await enter();fireEvent.click(within(nav).getByRole('button',{name:'تنظیمات'}));
  const bad={...data,rotations:[{...plan(),childIds:['a','a']}]};fireEvent.change(screen.getByLabelText('بازیابی از فایل پشتیبان'),{target:{files:[{name:'bad.json',text:async()=>JSON.stringify(bad)}]}});
  expect(await screen.findByText(/فایل پشتیبان معتبر نیست/)).toBeTruthy();expect(stored()).toEqual(data);
 });
});

it('blocks reassignment and prevents a new turn after a completed task is reversed',async()=>{
 const data=family();data.rotations=[{...plan(),childIds:['b','a']}];data.tasks=[task()];localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);const nav=await enter();
 const row=screen.getAllByText('گلدان').map(el=>el.closest('.task-row')).find(Boolean);fireEvent.click(within(row).getByRole('button',{name:'ویرایش کار'}));
 fireEvent.change(screen.getByLabelText('برای کدام فرزند؟'),{target:{value:'b'}});fireEvent.click(screen.getByRole('button',{name:'ذخیره‌ی تغییرات'}));
 expect(await screen.findByText(/فرزند کار نوبتی قابل تغییر نیست/)).toBeTruthy();expect(stored().tasks[0].childId).toBe('a');
 fireEvent.click(screen.getByRole('button',{name:'انصراف'}));fireEvent.click(within(row).getByRole('button',{name:'تأیید'}));await waitFor(()=>expect(stored().children[0].balance).toBe(12));
 fireEvent.click(within(nav).getByRole('button',{name:'گزارش'}));fireEvent.click(screen.getByRole('button',{name:'بازگردانی'}));await waitFor(()=>expect(stored().tasks[0].status).toBe('pending'));expect(stored().children[0].balance).toBe(10);
 fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));expect(within(panel()).getByRole('button',{name:'واگذاری به مریم'}).disabled).toBe(true);
});

it('removes a child from future turns without changing the other child balance',async()=>{
 const data=family();data.rotations=[plan()];localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);const nav=await enter();fireEvent.click(within(nav).getByRole('button',{name:'فرزندان'}));
 const card=screen.getByRole('heading',{name:'آوا'}).closest('article');fireEvent.click(within(card).getByRole('button',{name:'حذف فرزند'}));
 await waitFor(()=>expect(stored().rotations[0].childIds).toEqual(['b']));expect(stored().children[0].balance).toBe(7);
 fireEvent.click(within(nav).getByRole('button',{name:'کارها'}));expect(within(panel()).getByRole('button',{name:'واگذاری به مریم'})).toBeTruthy();
});

it('allows explicit turn assignment while automatic routines are paused',async()=>{
 const data=family();data.rotations=[plan()];data.routinesPaused=true;localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');render(<App/>);await enter();
 fireEvent.click(within(panel()).getByRole('button',{name:'واگذاری به آوا'}));await waitFor(()=>expect(stored().tasks).toHaveLength(1));expect(stored().routinesPaused).toBe(true);expect(stored().children).toEqual(data.children);
});

it('edits future rotation order and details without changing an open or completed task',async()=>{
 const data=family();data.rotations=[{...plan(),childIds:['b','a']}];data.tasks=[{...task(),evidenceText:'گزارش قبلی',submitted:true}];localStorage.setItem(key,JSON.stringify(data));await saveParentPin('1234');const view=render(<App/>);const nav=await enter();
 fireEvent.click(within(panel()).getByRole('button',{name:'ویرایش نوبت‌بندی گلدان'}));const form=within(panel()).getByRole('form',{name:'ویرایش نوبت‌بندی گلدان'});
 fireEvent.click(within(form).getByRole('button',{name:'بردن آوا به نوبت زودتر'}));fireEvent.change(within(form).getByLabelText('عنوان نوبت‌بندی'),{target:{value:'گیاه'}});fireEvent.change(within(form).getByLabelText('ستارهٔ نوبت‌بندی'),{target:{value:'5'}});fireEvent.change(within(form).getByLabelText('مراحل نوبت‌بندی'),{target:{value:'برگ‌ها را بررسی کن'}});
 window.confirm.mockReturnValueOnce(false);fireEvent.click(within(form).getByRole('button',{name:'ذخیره تغییرات نوبت‌بندی'}));expect(stored().rotations[0]).toEqual(data.rotations[0]);
 fireEvent.click(within(form).getByRole('button',{name:'ذخیره تغییرات نوبت‌بندی'}));await waitFor(()=>expect(stored().rotations[0]).toMatchObject({title:'گیاه',points:5,childIds:['a','b'],steps:['برگ‌ها را بررسی کن']}));
 expect(stored().tasks).toEqual(data.tasks);expect(stored().children).toEqual(data.children);
 view.unmount();render(<App/>);await enter();expect(within(panel()).getByRole('button',{name:'واگذاری به آوا'}).disabled).toBe(true);
 const row=screen.getAllByText('گلدان').map(el=>el.closest('.task-row')).find(Boolean);fireEvent.click(within(row).getByRole('button',{name:'تأیید'}));await waitFor(()=>expect(stored().children[0].balance).toBe(12));
 fireEvent.click(within(panel()).getByRole('button',{name:'واگذاری به آوا'}));await waitFor(()=>expect(stored().tasks).toHaveLength(2));expect(stored().tasks[0]).toMatchObject({title:'گیاه',points:5,childId:'a',steps:[{title:'برگ‌ها را بررسی کن',done:false}]});expect(stored().tasks[1].evidenceText).toBe('گزارش قبلی');
 expect(nav).toBeTruthy();
});
