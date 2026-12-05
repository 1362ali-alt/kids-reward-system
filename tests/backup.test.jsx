// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { webcrypto } from 'node:crypto';
import * as backup from '../src/backup';
import App from '../src/App';
import { saveParentPin } from '../src/parentAccess';

const key = 'setareh-family-data-v2';
const day = () => {
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', { year:'numeric', month:'numeric', day:'numeric' }).formatToParts(new Date());
  const n = type => parts.find(part => part.type === type).value.padStart(2, '0');
  return `${n('year')}-${n('month')}-${n('day')}`;
};
const family = name => ({version:2, dayKey:day(), pointsToToman:1000, children:[{id:'c',name,birthDate:'1394-01-01',avatar:'👧',color:'pink',balance:10}], tasks:[], routines:[], rewards:[], requests:[], activity:[]});
const file = text => ({name:'backup.json', type:'application/json', text: async () => text});
beforeEach(() => { localStorage.clear(); Object.defineProperty(globalThis,'crypto',{value:webcrypto, configurable:true}); vi.spyOn(window,'confirm').mockReturnValue(true); });
afterEach(() => {cleanup();vi.restoreAllMocks();});
async function enter() {
  localStorage.setItem(key,JSON.stringify(family('آوا'))); await saveParentPin('1234'); render(<App/>);
  fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
  const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'تنظیمات'}));
}
it('reports cancelled and failed backup instead of claiming success', async () => {
  const save = vi.spyOn(backup,'saveBackup').mockResolvedValueOnce('cancelled').mockRejectedValueOnce(new Error('storage')).mockResolvedValueOnce('saved');
  await enter(); const button = screen.getByRole('button',{name:'دریافت فایل پشتیبان'});
  fireEvent.click(button); await screen.findByText(/ذخیره فایل لغو شد/);
  expect(JSON.parse(save.mock.calls[0][1]).data.children[0].name).toBe('آوا');
  fireEvent.click(button); await screen.findByText(/ذخیره پشتیبان انجام نشد/);
  fireEvent.click(button); await screen.findByText(/فایل ذخیره شد/);
});
it('restores family only and leaves existing Firebase config unchanged', async () => {
  localStorage.setItem('setareh-family-firebase-config-v1','bad-config');
  await enter();
  fireEvent.change(screen.getByLabelText('بازیابی از فایل پشتیبان'), {target:{files:[file(JSON.stringify({data:family('مریم'),firebaseConfig:{apiKey:'other',projectId:'other',appId:'other'}}))]}});
  await waitFor(() => expect(JSON.parse(localStorage.getItem(key)).children[0].name).toBe('مریم'));
  expect(localStorage.getItem('setareh-family-firebase-config-v1')).toBe('bad-config');
});
it('does not replace data when writing restored data fails', async () => {
  await enter();
  const old = localStorage.getItem(key);
  const original = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(k,v){if (k === key && v.includes('مریم')) throw new Error('quota'); return original.call(this,k,v);});
  fireEvent.change(screen.getByLabelText('بازیابی از فایل پشتیبان'), {target:{files:[file(JSON.stringify(family('مریم')))]}});
  await screen.findByText(/ذخیره پشتیبان روی دستگاه ممکن نشد/);
  expect(localStorage.getItem(key)).toBe(old);
});

it('round-trips Quran journal data and rejects invalid ranges without replacing the family', async () => {
  const save = vi.spyOn(backup,'saveBackup').mockResolvedValue('saved');
  await enter();
  const entry = {id:'q', childId:'c', kind:'listen', surah:'حمد', from:1, to:7, dayKey:day(), note:''};
  const valid = {...family('مریم'),quranEntries:[entry]};
  const input = screen.getByLabelText('بازیابی از فایل پشتیبان');
  fireEvent.change(input,{target:{files:[file(JSON.stringify(valid))]}});
  await waitFor(() => expect(JSON.parse(localStorage.getItem(key)).quranEntries).toEqual([entry]));
  fireEvent.click(screen.getByRole('button',{name:'دریافت فایل پشتیبان'}));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(JSON.parse(save.mock.calls[0][1]).data.quranEntries).toEqual([entry]);
  fireEvent.change(input,{target:{files:[file(JSON.stringify({...valid,quranEntries:[{...entry,to:0}]}))]}});
  await screen.findByText(/فایل پشتیبان معتبر نیست/);
  expect(JSON.parse(localStorage.getItem(key)).quranEntries).toEqual([entry]);
});

it('accepts a saved review date and rejects a malformed one without modifying data', async () => {
  await enter(); const entry = {id:'q',childId:'c',kind:'review',surah:'ناس',from:1,to:6,dayKey:day(),note:'',reviewOn:'1403-12-30'};
  const input = screen.getByLabelText('بازیابی از فایل پشتیبان');
  fireEvent.change(input,{target:{files:[file(JSON.stringify({...family('مریم'),quranEntries:[entry]}))]}});
  await waitFor(() => expect(JSON.parse(localStorage.getItem(key)).quranEntries[0].reviewOn).toBe('1403-12-30'));
  fireEvent.change(input,{target:{files:[file(JSON.stringify({...family('مریم'),quranEntries:[{...entry,reviewOn:'1404-12-30'}]}))]}});
  await screen.findByText(/فایل پشتیبان معتبر نیست/);
  expect(JSON.parse(localStorage.getItem(key)).quranEntries[0].reviewOn).toBe('1403-12-30');
});

it('round-trips task report text and photo', async () => {
  const save=vi.spyOn(backup,'saveBackup').mockResolvedValue('saved');await enter();
  const data=family('مریم');data.tasks=[{id:'x',title:'تمرین',childId:'c',points:2,status:'pending',category:'درس',date:'امروز',dayKey:day(),submitted:true,evidenceText:'تمرین انجام شد',evidencePhoto:'data:image/jpeg;base64,YWJj'}];
  fireEvent.change(screen.getByLabelText('بازیابی از فایل پشتیبان'),{target:{files:[file(JSON.stringify(data))]}});
  await waitFor(()=>expect(JSON.parse(localStorage.getItem(key)).tasks[0].evidenceText).toBe('تمرین انجام شد'));
  fireEvent.click(screen.getByRole('button',{name:'دریافت فایل پشتیبان'}));await waitFor(()=>expect(save).toHaveBeenCalled());
  expect(JSON.parse(save.mock.calls[0][1]).data.tasks[0]).toEqual(data.tasks[0]);
});

it('restores and exports rotation queues and assigned tasks without changing balances', async () => {
 const save=vi.spyOn(backup,'saveBackup').mockResolvedValue('saved'); await enter();
 const data=family('مریم');data.rotations=[{id:'turn',title:'گلدان',category:'خانه',points:2,childIds:['c'],steps:['آب بده']}];data.tasks=[{id:'t',rotationId:'turn',title:'گلدان',category:'خانه',points:2,childId:'c',status:'pending',date:'امروز',dayKey:day()}];
 fireEvent.change(screen.getByLabelText('بازیابی از فایل پشتیبان'),{target:{files:[file(JSON.stringify(data))]}});
 await waitFor(()=>expect(JSON.parse(localStorage.getItem(key)).rotations).toEqual(data.rotations));
 fireEvent.click(screen.getByRole('button',{name:'دریافت فایل پشتیبان'}));await waitFor(()=>expect(save).toHaveBeenCalled());
 const exported=JSON.parse(save.mock.calls[0][1]).data;expect(exported.rotations).toEqual(data.rotations);expect(exported.tasks).toEqual(data.tasks);expect(exported.children[0].balance).toBe(10);
});
