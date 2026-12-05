// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import RotationPlans from '../src/RotationPlans';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('does not save a stale editor when another update changes the plan',()=>{
 vi.spyOn(window,'confirm').mockReturnValue(true);
 const plan={id:'r',title:'آب',category:'خانه',points:1,childIds:['a','b']};const childrenList=[{id:'a',name:'آوا'},{id:'b',name:'مریم'}];
 const onEdit=vi.fn(()=>true);const props={childrenList,tasks:[],onCreate:vi.fn(),onEdit,onAssign:vi.fn(),onSkip:vi.fn(),onRemove:vi.fn()};
 const {rerender}=render(<RotationPlans {...props} plans={[plan]}/>);fireEvent.click(screen.getByRole('button',{name:'ویرایش نوبت‌بندی آب'}));
 fireEvent.change(screen.getByLabelText('عنوان نوبت‌بندی'),{target:{value:'برنامه جدید'}});
 rerender(<RotationPlans {...props} plans={[{...plan,childIds:['b','a']}]}/>);
 const form=screen.getByRole('form',{name:'ویرایش نوبت‌بندی آب'});expect(within(form).getByRole('alert').textContent).toContain('تغییر کرده');expect(within(form).getByRole('button',{name:'ذخیره تغییرات نوبت‌بندی'}).disabled).toBe(true);expect(onEdit).not.toHaveBeenCalled();
 fireEvent.click(within(form).getByRole('button',{name:'انصراف از ویرایش نوبت‌بندی'}));fireEvent.click(screen.getByRole('button',{name:'ویرایش نوبت‌بندی آب'}));expect(screen.getByLabelText('عنوان نوبت‌بندی').value).toBe('آب');
});
