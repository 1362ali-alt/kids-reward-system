// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
const mock = vi.hoisted(() => ({ auth: null }));
vi.mock('../src/cloud', () => ({
  readFirebaseConfig: () => ({apiKey:'test',projectId:'test',appId:'test'}),
  watchAuth: (_config, callback) => { mock.auth = callback; return () => {}; },
  watchFamilyData: () => () => {}, writeFamilyData: vi.fn(), friendlyFirebaseError: () => 'خطا',
  parseFirebaseConfig: vi.fn(), storeFirebaseConfig: vi.fn(), createFamilyAccount: vi.fn(), loginFamilyAccount: vi.fn(), logoutFamilyAccount: vi.fn(),
}));
import App from '../src/App';
import { saveParentPin } from '../src/parentAccess';
const key = 'setareh-family-data-v2';
function family(name) { const p = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn',{year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date()); const v = t => p.find(x => x.type===t).value.padStart(2,'0'); return {version:2, dayKey:`${v('year')}-${v('month')}-${v('day')}`, pointsToToman:1000, children:[{id:'c',name,birthDate:'1394-01-01',avatar:'👧',color:'pink',balance:10}],tasks:[],routines:[],rewards:[],requests:[],activity:[]}; }
afterEach(() => {cleanup();vi.restoreAllMocks();});
it('blocks restore while auth state is unresolved, then permits it when sign-out is confirmed', async () => {
  localStorage.clear(); Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
  localStorage.setItem(key,JSON.stringify(family('آوا'))); await saveParentPin('1234'); vi.spyOn(window,'confirm').mockReturnValue(true);
  render(<App/>); fireEvent.change(screen.getByLabelText('رمز والد'),{target:{value:'1234'}}); fireEvent.click(screen.getByRole('button',{name:'ورود به حالت والد'}));
  const nav = await screen.findByRole('navigation',{name:'منوی اصلی'}); fireEvent.click(within(nav).getByRole('button',{name:'تنظیمات'}));
  const input = screen.getByLabelText('بازیابی از فایل پشتیبان'); const file = {name:'backup.json',text: async () => JSON.stringify(family('مریم'))};
  fireEvent.change(input,{target:{files:[file]}});
  expect(await screen.findByText(/پیش از بازیابی، اتصال ابری/)).toBeTruthy(); expect(JSON.parse(localStorage.getItem(key)).children[0].name).toBe('آوا');
  act(() => mock.auth(null)); fireEvent.change(input,{target:{files:[file]}});
  await waitFor(() => expect(JSON.parse(localStorage.getItem(key)).children[0].name).toBe('مریم'));
});
