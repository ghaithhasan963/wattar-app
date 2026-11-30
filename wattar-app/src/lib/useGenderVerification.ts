/**
 * Wattar — تحميل حالة تحقق الجنس من الخادم.
 * يفشل بصمت في الواجهة: حالة التحقق لا تمنع تصفح الملف أو تعديله.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import type { GenderVerificationState, GenderVerificationStatus } from './genderVerification';

const IDLE: GenderVerificationState = { status: 'none' };

export function useGenderVerification(profileId?: string | null) {
  const [verification, setVerification] = useState<GenderVerificationState>(IDLE);
  const [loading, setLoading] = useState(Boolean(profileId));

  const refresh = useCallback(async () => {
    if (!profileId) {
      setVerification(IDLE);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_my_gender_verification');
      if (error) throw error;
      const row = (data ?? IDLE) as Partial<GenderVerificationState>;
      setVerification({
        status: (row.status ?? 'none') as GenderVerificationStatus,
        review_note: row.review_note ?? null,
        created_at: row.created_at ?? null,
      });
    } catch {
      setVerification(IDLE);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { verification, loading, refresh };
}
