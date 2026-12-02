/** Normalize user-entered Persian/Arabic numerals to a sortable Jalali date key. */
export function normalizeJalaliDate(input: string): string | null {
  const latin = input.trim().replace(/[۰-۹٠-٩]/g, digit => String('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(digit) % 10)).replace(/\//g, '-');
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(latin);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (year < 1200 || year > 1500 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const offset = month <= 6 ? (month - 1) * 31 + day - 1 : month <= 11 ? 186 + (month - 7) * 30 + day - 1 : 336 + day - 1;
  const approximate = Date.UTC(year + 621, 2, 20) + offset * 86_400_000;
  const calendar = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  const exists = [-2, -1, 0, 1, 2].some(delta => {
    const parts = calendar.formatToParts(new Date(approximate + delta * 86_400_000));
    const part = (type: string) => Number(parts.find(item => item.type === type)?.value);
    return part('year') === year && part('month') === month && part('day') === day;
  });
  return exists ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
}
