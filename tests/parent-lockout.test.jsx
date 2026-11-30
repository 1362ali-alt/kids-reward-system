// @vitest-environment jsdom
import React from 'react';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AccessGate from '../src/AccessGate';
import { clearPinAttempts, readPinAttempts, recordPinFailure, saveParentPin } from '../src/parentAccess';

beforeEach(() => { localStorage.clear(); Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('retains incorrect-attempt count and lockout when the gate is reopened', async () => {
  await saveParentPin('1234');
  const unlocked = vi.fn();
  const props = { mode: 'locked', childrenList: [], onUnlocked: unlocked, onKidMode: vi.fn() };
  let view = render(<AccessGate {...props} />);
  for (let i = 0; i < 5; i++) {
    if (i === 3) { view.unmount(); view = render(<AccessGate {...props} />); }
    const input = screen.getByLabelText('رمز والد');
    fireEvent.change(input, { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حالت والد' }));
    await waitFor(() => expect(input.value).toBe(''));
  }
  expect(readPinAttempts().blockedUntil).toBeGreaterThan(Date.now());
  view.unmount();
  view = render(<AccessGate {...props} />);
  expect(screen.getByRole('button', { name: 'ورود به حالت والد' }).disabled).toBe(true);
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(unlocked).not.toHaveBeenCalled();
  view.unmount();
});

it('expires lockout and permits clearing attempts after a successful entry', () => {
  let attempts = { failures: 0, blockedUntil: 0 };
  for (let i = 0; i < 5; i++) attempts = recordPinFailure(attempts, 1000);
  expect(readPinAttempts(30_999).blockedUntil).toBe(31_000);
  expect(readPinAttempts(31_000)).toEqual({ failures: 0, blockedUntil: 0 });
  clearPinAttempts();
  expect(readPinAttempts(1000)).toEqual({ failures: 0, blockedUntil: 0 });
});
