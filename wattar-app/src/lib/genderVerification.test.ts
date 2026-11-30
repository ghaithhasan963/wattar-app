import { describe, expect, it } from 'vitest';
import { describeGenderVerification } from './genderVerification';

describe('نصوص تحقق الجنس', () => {
  it('يعرض حالة مكتملة عند وجود تاريخ تحقق حتى لو تأخرت حالة RPC', () => {
    const view = describeGenderVerification({ status: 'none' }, '2026-11-30T00:00:00Z');
    expect(view.tone).toBe('success');
    expect(view.title).toBe('تم التحقق من حسابك');
  });

  it('يعرض حالة المراجعة بلا ادعاء اكتمال', () => {
    const view = describeGenderVerification({ status: 'pending' });
    expect(view.tone).toBe('pending');
    expect(view.actionLabel).toBe('عرض الحالة');
  });

  it('يتيح إعادة المحاولة بعد الرفض', () => {
    const view = describeGenderVerification({ status: 'rejected' });
    expect(view.tone).toBe('retry');
    expect(view.actionLabel).toBe('إعادة التحقق');
  });

  it('يستخدم نصاً محايداً قبل بدء التحقق', () => {
    const view = describeGenderVerification(null);
    expect(view.actionLabel).toBe('بدء التحقق بالكاميرا');
    expect(view.caption).toContain('الكاميرا');
  });
});
