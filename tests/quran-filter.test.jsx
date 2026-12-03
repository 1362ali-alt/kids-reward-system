// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import QuranJournal from '../src/QuranJournal';

afterEach(cleanup);
const childrenList = [{id:'all',name:'آوا'}, {id:'b',name:'مریم'}];
const entry = (id, childId, surah, reviewOn) => ({id,childId,surah,kind:'memorize',from:1,to:3,dayKey:'1404-01-01',note:'',...(reviewOn ? {reviewOn}: {})});
const entries = [entry('1','all','ناس','1404-01-01'),entry('2','all','فلق','1404-01-03'),entry('3','b','حمد'),entry('4','deleted','کوثر','1403-12-30')];
const callbacks = {onAdd:vi.fn(),onSchedule:vi.fn(),onReviewed:vi.fn(),onDelete:vi.fn()};
const shown = name => !screen.getByText(new RegExp(name)).closest('li').hidden;

describe('Quran journal filters', () => {
  it('filters by child and review status without losing rows or unsaved date edits', () => {
    render(<QuranJournal childrenList={childrenList} entries={entries} today="1404-01-02" {...callbacks}/>);
    expect(screen.getByRole('status').textContent).toContain('۲ مرور موعدرسیده');
    const row = screen.getByText(/ناس، آیات/).closest('li');
    fireEvent.click(within(row).getByRole('button',{name:'تغییر تاریخ مرور'}));
    fireEvent.change(within(row).getByLabelText('تاریخ شمسی مرور'),{target:{value:'۱۴۰۴/۰۲/۰۱'}});
    fireEvent.change(screen.getByLabelText('نمایش ثبت‌های فرزند'),{target:{value:'child:b'}});
    expect(shown('ناس، آیات')).toBe(false); expect(shown('حمد، آیات')).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('۰ مرور موعدرسیده');
    fireEvent.change(screen.getByLabelText('نمایش ثبت‌های فرزند'),{target:{value:'child:all'}});
    expect(within(row).getByLabelText('تاریخ شمسی مرور').value).toBe('۱۴۰۴/۰۲/۰۱');
    fireEvent.change(screen.getByLabelText('وضعیت مرور'),{target:{value:'future'}});
    expect(shown('فلق، آیات')).toBe(true); expect(shown('ناس، آیات')).toBe(false);
    fireEvent.change(screen.getByLabelText('وضعیت مرور'),{target:{value:'none'}});
    expect(screen.getByText('با این فیلتر موردی پیدا نشد.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('نمایش ثبت‌های فرزند'),{target:{value:'child:deleted'}});
    fireEvent.change(screen.getByLabelText('وضعیت مرور'),{target:{value:'due'}});
    expect(shown('کوثر، آیات')).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('۱ مرور موعدرسیده');
    expect(callbacks.onSchedule).not.toHaveBeenCalled(); expect(callbacks.onDelete).not.toHaveBeenCalled();
  });
  it('uses today inclusively and updates results when a review is completed', () => {
    const {rerender} = render(<QuranJournal childrenList={childrenList} entries={entries} today="1404-01-01" {...callbacks}/>);
    fireEvent.change(screen.getByLabelText('وضعیت مرور'),{target:{value:'due'}});
    expect(shown('ناس، آیات')).toBe(true); expect(shown('فلق، آیات')).toBe(false);
    rerender(<QuranJournal childrenList={childrenList} entries={[{...entries[0],reviewOn:undefined},...entries.slice(1)]} today="1404-01-01" {...callbacks}/>);
    expect(shown('ناس، آیات')).toBe(false); expect(screen.getByRole('status').textContent).toContain('۱ مرور موعدرسیده');
  });
});
