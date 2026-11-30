/**
 * Wattar — حالة تحقق الجنس.
 * النصوص هنا هي النسخة المحايدة الوحيدة المعروضة في واجهة العميل.
 */
export type GenderVerificationStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface GenderVerificationState {
  status: GenderVerificationStatus;
  review_note?: string | null;
  created_at?: string | null;
}

export type GenderVerificationTone = 'idle' | 'pending' | 'success' | 'retry';

export interface GenderVerificationView {
  tone: GenderVerificationTone;
  title: string;
  caption: string;
  actionLabel: string;
}

export function describeGenderVerification(
  state: Pick<GenderVerificationState, 'status'> | null | undefined,
  verifiedAt?: string | null,
): GenderVerificationView {
  const status = state?.status ?? 'none';
  if (verifiedAt || status === 'approved') {
    return {
      tone: 'success',
      title: 'تم التحقق من حسابك',
      caption: 'اكتمل التحقق بنجاح.',
      actionLabel: 'عرض الحالة',
    };
  }
  if (status === 'pending') {
    return {
      tone: 'pending',
      title: 'التحقق قيد المراجعة',
      caption: 'سيظهر لك تحديث الحالة هنا.',
      actionLabel: 'عرض الحالة',
    };
  }
  if (status === 'rejected') {
    return {
      tone: 'retry',
      title: 'تعذر إكمال التحقق',
      caption: 'التقط سيلفي جديدًا للمحاولة مرة أخرى.',
      actionLabel: 'إعادة التحقق',
    };
  }
  return {
    tone: 'idle',
    title: 'حسابك غير موثّق بعد',
    caption: 'التقط سيلفي من الكاميرا لإتمام التحقق.',
    actionLabel: 'بدء التحقق بالكاميرا',
  };
}
