// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { webcrypto } from 'node:crypto';
import { Capacitor } from '@capacitor/core';
import App from '../src/App';
import { saveParentPin } from '../src/parentAccess';

const mocks = vi.hoisted(() => ({ back: undefined, remove: vi.fn(async () => {}), exit: vi.fn(async () => {}) }));
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(async (_event, callback) => { mocks.back = callback; return { remove: mocks.remove }; }), exitApp: mocks.exit } }));
const { remove, exit } = mocks;
const key = 'setareh-family-data-v2';
const fixture = () => ({ version: 2, dayKey: new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date()).replaceAll('/', '-'), pointsToToman: 1000, children: [{ id: 'c', name: 'آوا', birthDate: '1394-01-01', avatar: '👧', color: 'pink', balance: 10 }], tasks: [], routines: [], rewards: [], requests: [], activity: [] });
beforeEach(() => {
  localStorage.clear(); mocks.back = undefined; remove.mockClear(); exit.mockClear();
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
async function parent() {
  localStorage.setItem(key, JSON.stringify(fixture()));
  await saveParentPin('1234');
  const view = render(<App />);
  fireEvent.change(screen.getByLabelText('رمز والد'), {target: {value: '1234'}});
  fireEvent.click(screen.getByRole('button', {name: 'ورود به حالت والد'}));
  const nav = await screen.findByRole('navigation', {name: 'منوی اصلی'});
  await waitFor(() => expect(mocks.back).toBeTypeOf('function'));
  return {nav, view};
}
async function pressBack() { await act(async () => mocks.back({canGoBack: false})); }

describe('native back navigation', () => {
  it('closes the menu, guards unsaved forms and navigates through previously visited pages', async () => {
    const {nav, view} = await parent();
    fireEvent.click(within(nav).getByRole('button', {name:'فرزندان'}));
    fireEvent.click(within(nav).getByRole('button', {name:'کارها'}));
    fireEvent.click(screen.getByRole('button', {name:'باز کردن منو'}));
    await pressBack();
    expect(document.querySelector('.sidebar').classList.contains('show')).toBe(false);
    fireEvent.click(screen.getByRole('button', {name:'تعریف کار یک‌باره'}));
    fireEvent.change(screen.getByLabelText('عنوان کار'), {target:{value:'کار ناتمام'}});
    window.confirm.mockReturnValueOnce(false);
    await pressBack();
    expect(screen.getByLabelText('عنوان کار').value).toBe('کار ناتمام');
    await pressBack();
    expect(screen.queryByRole('dialog')).toBeNull();
    await pressBack();
    expect(screen.getByRole('heading', {name:'فرزندان خانواده'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button', {name:'بازگشت به صفحه قبل'}));
    expect(screen.getByRole('heading', {name: /سلام، روزتون/})).toBeTruthy();
    expect(exit).not.toHaveBeenCalled();
    window.confirm.mockReturnValueOnce(false);
    await pressBack();
    expect(exit).not.toHaveBeenCalled();
    await pressBack();
    expect(exit).toHaveBeenCalledOnce();
    view.unmount();
    await waitFor(() => expect(remove).toHaveBeenCalled());
  });
  it('returns child to lock and never bypasses parent PIN', async () => {
    localStorage.setItem(key, JSON.stringify(fixture())); await saveParentPin('1234');
    render(<App />);
    await waitFor(() => expect(mocks.back).toBeTypeOf('function'));
    fireEvent.click(screen.getByRole('button', {name:/آوا/}));
    expect(screen.getByRole('button', {name:/ورود والد/})).toBeTruthy();
    await pressBack();
    expect(screen.getByLabelText('رمز والد')).toBeTruthy();
    expect(screen.queryByRole('navigation', {name:'منوی اصلی'})).toBeNull();
  });
  it('returns from PIN change to parent without exiting', async () => {
    const {nav} = await parent();
    fireEvent.click(within(nav).getByRole('button', {name:'تنظیمات'}));
    fireEvent.click(screen.getByRole('button', {name:'تغییر رمز والد'}));
    expect(screen.getByText('قفل والد را تنظیم کنید')).toBeTruthy();
    await pressBack();
    expect(screen.getByRole('heading', {name:'تنظیمات و پشتیبان'})).toBeTruthy();
    expect(exit).not.toHaveBeenCalled();
  });
});
