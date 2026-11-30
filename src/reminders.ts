import { Capacitor } from '@capacitor/core';

const REMINDER_ID = 7401;

type ReminderResult = { ok: boolean; message: string; previousCancelled?: boolean };

export async function configureDailyReminder(enabled: boolean, time: string): Promise<ReminderResult> {
  if (!Capacitor.isNativePlatform()) return { ok: false, message: 'یادآور زمان‌بندی‌شده در نسخه‌ی نصب‌شده‌ی Android در دسترس است.' };
  const match = time.match(/^(\d{2}):(\d{2})$/);
  const hour = match ? Number(match[1]) : -1;
  const minute = match ? Number(match[2]) : -1;
  // Disabling must still work even if an old saved time is invalid.
  if (enabled && (!match || hour > 23 || minute > 59)) return { ok: false, message: 'زمان یادآور معتبر نیست.' };
  let previousCancelled = false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (!enabled) {
      await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
      return { ok: true, message: 'یادآور روزانه خاموش شد.' };
    }
    const permission = await LocalNotifications.requestPermissions();
    if (permission.display !== 'granted') return { ok: false, message: 'برای یادآور، اجازه‌ی اعلان را در تنظیمات گوشی فعال کنید.' };
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
    previousCancelled = true;
    await LocalNotifications.schedule({ notifications: [{ id: REMINDER_ID, title: 'یادآوری ستاره', body: 'کارهای امروز خانواده را بررسی و تلاش‌های بچه‌ها را تأیید کنید.', schedule: { on: { hour, minute }, repeats: true }, extra: { source: 'setareh-daily-reminder' } }] });
    return { ok: true, message: 'یادآور روزانه فعال شد.' };
  } catch {
    if (previousCancelled) return { ok: false, previousCancelled: true, message: 'تنظیم یادآور جدید ناموفق بود و یادآور قبلی لغو شده است. دوباره تلاش کنید.' };
    return { ok: false, message: 'تنظیم یادآور ناموفق بود؛ مجوز اعلان و نسخه‌ی برنامه را بررسی کنید.' };
  }
}
