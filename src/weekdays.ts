// JavaScript weekdays start on Sunday; the app's picker starts on Saturday.
export function saturdayFirstWeekday(date: Date): number {
  return (date.getDay() + 1) % 7;
}
