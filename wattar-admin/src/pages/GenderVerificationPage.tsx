import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Camera, CheckCircle2, Clock3, Loader2, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { Segmented } from '@/components/ui';
import { getErrorMessage } from '@/lib/errors';

type VerificationStatus = 'pending' | 'approved' | 'rejected';

interface VerificationRequest {
  id: string;
  user_id: string;
  claimed_gender: 'female' | 'male' | 'other';
  challenge_code: string;
  challenge_prompt_ar: string;
  image_path: string;
  status: VerificationStatus;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  current_gender: string | null;
  gender_verified_at: string | null;
  signedUrl?: string | null;
}

const STATUS_LABELS: Record<VerificationStatus, string> = {
  pending: 'قيد المراجعة',
  approved: 'موثّق',
  rejected: 'مرفوض',
};

const GENDER_LABELS: Record<string, string> = {
  female: 'أنثى',
  male: 'ذكر',
  other: 'آخر',
};

function fmtDate(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
}

export function GenderVerificationPage() {
  const { profile } = useAuthStore();
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [requests, setRequests] = useState<VerificationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_list_gender_verifications', {
        p_admin_id: profile.id,
        p_status: statusFilter,
        p_limit: 100,
      });
      if (error) throw error;
      const rows = (Array.isArray(data) ? data : []) as VerificationRequest[];
      const withUrls = await Promise.all(rows.map(async (row) => {
        if (!row.image_path) return { ...row, signedUrl: null };
        const { data: signed } = await supabase.storage
          .from('gender-verification')
          .createSignedUrl(row.image_path, 3600);
        return { ...row, signedUrl: signed?.signedUrl ?? null };
      }));
      setRequests(withUrls);
    } catch (err) {
      toast.error(getErrorMessage(err, 'تعذر تحميل طلبات توثيق الجنس'));
    } finally {
      setLoading(false);
    }
  }, [profile?.id, statusFilter]);

  useEffect(() => { void load(); }, [load]);

  const review = async (request: VerificationRequest, status: 'approved' | 'rejected') => {
    if (!profile?.id) return;
    const note = (notes[request.id] ?? '').trim();
    if (status === 'rejected' && !note) {
      toast.error('سبب الرفض مطلوب');
      return;
    }
    setBusyId(request.id);
    try {
      const { error } = await supabase.rpc('admin_review_gender_verification', {
        p_admin_id: profile.id,
        p_request_id: request.id,
        p_status: status,
        p_note: note || null,
      });
      if (error) throw error;
      toast.success(status === 'approved' ? 'تم قبول توثيق الجنس' : 'تم رفض طلب التوثيق');
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'تعذر مراجعة الطلب'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">توثيق الجنس</h1>
          <p className="mt-1 text-sm text-gray-400">مراجعة يدوية لسيلفي الكاميرا مع تحدٍ عشوائي. مجاني ولا يستخدم خدمات خارجية.</p>
        </div>
        <button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-sm text-gray-200 hover:bg-white/10">
          <RefreshCw size={16} /> تحديث
        </button>
      </div>

      <Segmented
        value={statusFilter}
        onChange={(v) => setStatusFilter(v as typeof statusFilter)}
        options={[
          { value: 'pending', label: 'قيد المراجعة' },
          { value: 'approved', label: 'مقبول' },
          { value: 'rejected', label: 'مرفوض' },
          { value: 'all', label: 'الكل' },
        ]}
      />

      {loading ? (
        <div className="flex items-center justify-center py-20 text-gray-400"><Loader2 className="animate-spin" /></div>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-10 text-center text-gray-400">لا توجد طلبات.</div>
      ) : (
        <div className="grid gap-4">
          {requests.map((req) => {
            const busy = busyId === req.id;
            return (
              <div key={req.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 md:p-5">
                <div className="flex flex-col gap-4 lg:flex-row">
                  <div className="w-full max-w-[280px] overflow-hidden rounded-xl border border-white/10 bg-black/20">
                    {req.signedUrl ? (
                      <img src={req.signedUrl} alt="سيلفي التوثيق" className="aspect-[3/4] w-full object-cover" />
                    ) : (
                      <div className="flex aspect-[3/4] items-center justify-center text-gray-500"><Camera size={28} /></div>
                    )}
                  </div>
                  <div className="flex-1 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-lg font-semibold text-white">{req.display_name || req.username || req.user_id}</div>
                        <div className="text-sm text-gray-400">@{req.username || '—'} · {req.user_id}</div>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${
                        req.status === 'approved' ? 'bg-emerald-500/15 text-emerald-300'
                        : req.status === 'rejected' ? 'bg-red-500/15 text-red-300'
                        : 'bg-amber-500/15 text-amber-300'
                      }`}>
                        {req.status === 'approved' ? <BadgeCheck size={14} /> : req.status === 'rejected' ? <XCircle size={14} /> : <Clock3 size={14} />}
                        {STATUS_LABELS[req.status]}
                      </span>
                    </div>

                    <div className="grid gap-2 text-sm text-gray-300 sm:grid-cols-2">
                      <div>الجنس في الحساب: <span className="text-white">{GENDER_LABELS[req.current_gender || ''] || req.current_gender || '—'}</span></div>
                      <div>الجنس المطلوب توثيقه: <span className="text-white">{GENDER_LABELS[req.claimed_gender] || req.claimed_gender}</span></div>
                      <div>تاريخ الطلب: <span className="text-white">{fmtDate(req.created_at)}</span></div>
                      <div>تاريخ المراجعة: <span className="text-white">{fmtDate(req.reviewed_at)}</span></div>
                    </div>

                    <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-sm">
                      <div className="mb-1 flex items-center gap-2 font-medium text-cyan-200"><ShieldAlert size={15} /> تحدي الكاميرا</div>
                      <div className="text-gray-200">{req.challenge_prompt_ar || req.challenge_code}</div>
                      <div className="mt-1 text-xs text-gray-400">تحقق أن الصورة ملتقطة بالكاميرا وتطابق التحدي والجنس المطلوب.</div>
                    </div>

                    {req.review_note ? (
                      <div className="rounded-xl bg-white/5 p-3 text-sm text-gray-300">ملاحظة المراجعة: {req.review_note}</div>
                    ) : null}

                    {req.status === 'pending' && (
                      <div className="space-y-3">
                        <textarea
                          value={notes[req.id] ?? ''}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                          placeholder="سبب الرفض (مطلوب عند الرفض) أو ملاحظة اختيارية"
                          className="min-h-[80px] w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-wattar-400"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            disabled={busy}
                            onClick={() => void review(req, 'approved')}
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            {busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} قبول التوثيق
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => void review(req, 'rejected')}
                            className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
                          >
                            {busy ? <Loader2 size={16} className="animate-spin" /> : <XCircle size={16} />} رفض
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
