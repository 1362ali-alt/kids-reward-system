import { describe, expect, it } from 'vitest';
import { normalizeJalaliDate } from '../src/jalaliDate';
describe('Jalali review dates', () => {
  it('normalizes Persian and Arabic digits and accepts valid leap days', () => {
    expect(normalizeJalaliDate(' ۱۴۰۳/۱۲/۳۰ ')).toBe('1403-12-30');
    expect(normalizeJalaliDate('١٤٠٤/١/٢')).toBe('1404-01-02');
  });
  it('rejects invalid dates and non-dates', () => {
    for (const input of ['1404-12-30','1404/07/31','1404/13/01','1404-00-01','', '1501/01/01']) expect(normalizeJalaliDate(input)).toBeNull();
  });
});
