import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(), cancel: vi.fn(), requestPermissions: vi.fn(), schedule: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.isNativePlatform } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { cancel: mocks.cancel, requestPermissions: mocks.requestPermissions, schedule: mocks.schedule } }));
import { configureDailyReminder } from '../src/reminders';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.isNativePlatform.mockReturnValue(true);
  mocks.requestPermissions.mockResolvedValue({ display: 'granted' });
  mocks.cancel.mockResolvedValue(undefined);
  mocks.schedule.mockResolvedValue(undefined);
});

describe('daily reminder', () => {
  it('rejects unsupported web and invalid times without changing notifications', async () => {
    mocks.isNativePlatform.mockReturnValue(false);
    expect((await configureDailyReminder(true, '19:00')).ok).toBe(false);
    mocks.isNativePlatform.mockReturnValue(true);
    for (const time of ['24:00', '12:60', '7:00', 'invalid']) expect((await configureDailyReminder(true, time)).ok).toBe(false);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.schedule).not.toHaveBeenCalled();
  });
  it('keeps existing reminder when permission is denied', async () => {
    mocks.requestPermissions.mockResolvedValue({ display: 'denied' });
    expect((await configureDailyReminder(true, '19:30')).ok).toBe(false);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.schedule).not.toHaveBeenCalled();
  });
  it('schedules a daily reminder after permission is granted', async () => {
    expect((await configureDailyReminder(true, '19:30')).ok).toBe(true);
    expect(mocks.cancel).toHaveBeenCalledWith({ notifications: [{ id: 7401 }] });
    expect(mocks.schedule).toHaveBeenCalledWith(expect.objectContaining({ notifications: [expect.objectContaining({ id: 7401, schedule: { on: { hour: 19, minute: 30 }, repeats: true } })] }));
  });
  it('cancels without requesting permission when disabled', async () => {
    expect((await configureDailyReminder(false, '19:30')).ok).toBe(true);
    expect(mocks.cancel).toHaveBeenCalledOnce();
    expect(mocks.requestPermissions).not.toHaveBeenCalled();
    expect(mocks.schedule).not.toHaveBeenCalled();
  });
  it('reports native scheduling errors', async () => {
    mocks.schedule.mockRejectedValue(new Error('failed'));
    expect((await configureDailyReminder(true, '19:30')).ok).toBe(false);
  });
});

it('can turn off a reminder even when the saved time is invalid', async () => {
  const result = await configureDailyReminder(false, 'invalid');
  expect(result.ok).toBe(true);
  expect(mocks.cancel).toHaveBeenCalledOnce();
  expect(mocks.requestPermissions).not.toHaveBeenCalled();
});

it('reports that the previous reminder was cancelled when rescheduling fails', async () => {
  mocks.schedule.mockRejectedValue(new Error('schedule failed'));
  const result = await configureDailyReminder(true, '09:15');
  expect(result.ok).toBe(false);
  expect(result.previousCancelled).toBe(true);
  expect(result.message).toContain('یادآور قبلی لغو شده');
});
