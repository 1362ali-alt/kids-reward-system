import { describe, expect, it } from 'vitest';
import { saturdayFirstWeekday } from '../src/weekdays';

describe('Saturday-first weekday mapping', () => {
  it('maps each local weekday from Saturday zero through Friday six', () => {
    // Noon avoids local midnight/time-zone transitions.
    const saturday = new Date(2026, 10, 14, 12);
    for (let day = 0; day < 7; day++) {
      const date = new Date(saturday);
      date.setDate(saturday.getDate() + day);
      expect(saturdayFirstWeekday(date)).toBe(day);
    }
  });
});
