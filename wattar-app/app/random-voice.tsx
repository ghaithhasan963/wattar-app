import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radio, X, Loader2, PhoneOff, Shuffle } from 'lucide-react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { getPublicFeatureFlag } from '@/lib/featureFlags';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import { AppText, Button, Card, IconButton } from '@/components/ui';

type QueueStatus = 'idle' | 'waiting' | 'matched' | 'loading' | 'error' | 'disabled';

type QueueState = {
  status: QueueStatus;
  roomId?: string | null;
  partnerId?: string | null;
  queueId?: string | null;
  message?: string;
};

export default function RandomVoiceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profileId = useAuthStore((s) => s.profile?.id);
  const [state, setState] = useState<QueueState>({ status: 'loading' });
  const channelRef = useRef<RealtimeChannel | null>(null);
  const navigatedRef = useRef(false);
  const mountedRef = useRef(true);

  const cleanupChannel = useCallback(() => {
    if (channelRef.current) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
  }, []);

  const goToRoom = useCallback((roomId: string) => {
    if (navigatedRef.current) return;
    navigatedRef.current = true;
    cleanupChannel();
    router.replace(`/room/${roomId}`);
  }, [cleanupChannel, router]);

  const applyPayload = useCallback((payload: any) => {
    if (!mountedRef.current) return;
    const status = payload?.status as string | undefined;
    const roomId = payload?.room_id ?? payload?.roomId ?? null;
    if (status === 'matched' && roomId) {
      setState({ status: 'matched', roomId, partnerId: payload?.partner_id ?? null, queueId: payload?.queue_id ?? payload?.id ?? null });
      goToRoom(String(roomId));
      return;
    }
    if (status === 'waiting') {
      setState({ status: 'waiting', queueId: payload?.queue_id ?? payload?.id ?? null });
      return;
    }
    if (status === 'idle' || status === 'cancelled' || status === 'expired' || status === 'left') {
      setState({ status: 'idle' });
    }
  }, [goToRoom]);

  const subscribe = useCallback((userId: string) => {
    cleanupChannel();
    const channel = supabase
      .channel(`random-voice:${userId}:${Date.now()}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'random_voice_queue',
        filter: `user_id=eq.${userId}`,
      }, (payload) => {
        const row = (payload.new ?? payload.old ?? {}) as any;
        applyPayload(row);
      })
      .subscribe();
    channelRef.current = channel;
  }, [applyPayload, cleanupChannel]);

  const refreshCurrent = useCallback(async () => {
    const { data, error } = await supabase.rpc('random_voice_current');
    if (error) throw error;
    return data as any;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    navigatedRef.current = false;

    const init = async () => {
      try {
        const enabled = await getPublicFeatureFlag('feature_random_voice_1v1');
        if (!mountedRef.current) return;
        if (!enabled) {
          setState({ status: 'disabled', message: 'المطابقة الصوتية العشوائية غير متاحة حالياً.' });
          return;
        }
        if (!profileId) {
          setState({ status: 'error', message: 'يجب تسجيل الدخول أولاً.' });
          return;
        }
        const current = await refreshCurrent();
        if (!mountedRef.current) return;
        applyPayload(current);
        if (current?.status === 'waiting' || current?.status === 'matched') {
          subscribe(profileId);
        } else if (current?.status === 'idle' || !current?.status) {
          setState({ status: 'idle' });
        }
      } catch (e: any) {
        if (!mountedRef.current) return;
        setState({ status: 'error', message: e?.message || 'تعذر تحميل المطابقة الصوتية.' });
      }
    };

    void init();
    return () => {
      mountedRef.current = false;
      cleanupChannel();
    };
  }, [applyPayload, cleanupChannel, profileId, refreshCurrent, subscribe]);

  useEffect(() => {
    if (state.status !== 'waiting' || !profileId) return;
    const t = setInterval(async () => {
      try {
        const current = await refreshCurrent();
        if (!mountedRef.current) return;
        applyPayload(current);
      } catch {}
    }, 4000);
    return () => clearInterval(t);
  }, [state.status, profileId, refreshCurrent, applyPayload]);

  const startMatching = async () => {
    if (!profileId) return;
    try {
      setState({ status: 'loading' });
      const enabled = await getPublicFeatureFlag('feature_random_voice_1v1');
      if (!enabled) {
        setState({ status: 'disabled', message: 'المطابقة الصوتية العشوائية غير متاحة حالياً.' });
        return;
      }
      const { data, error } = await supabase.rpc('random_voice_join_queue');
      if (error) throw error;
      const payload = data as any;
      if (payload?.status === 'matched' && payload?.room_id) {
        setState({ status: 'matched', roomId: payload.room_id, partnerId: payload.partner_id });
        goToRoom(String(payload.room_id));
        return;
      }
      setState({ status: 'waiting', queueId: payload?.queue_id ?? null });
      subscribe(profileId);
    } catch (e: any) {
      setState({ status: 'error', message: e?.message || 'تعذر بدء المطابقة.' });
    }
  };

  const cancelMatching = async () => {
    try {
      setState({ status: 'loading' });
      await supabase.rpc('random_voice_leave');
      cleanupChannel();
      if (mountedRef.current) setState({ status: 'idle' });
    } catch (e: any) {
      if (mountedRef.current) setState({ status: 'error', message: e?.message || 'تعذر إلغاء المطابقة.' });
    }
  };

  const isWaiting = state.status === 'waiting';
  const isLoading = state.status === 'loading';
  const isMatched = state.status === 'matched';

  return (
    <View style={styles.root}>
      <LinearGradient colors={gradients.screen} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <IconButton size={42} accessibilityLabel="رجوع" onPress={() => router.back()}>
          <X size={20} color={colors.text} />
        </IconButton>
        <AppText variant="title">مطابقة صوتية عشوائية</AppText>
        <View style={{ width: 42 }} />
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentInner}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Card padded={false} radiusSize="xl" style={styles.heroCard}>
          <LinearGradient colors={gradients.cardGlow} style={StyleSheet.absoluteFill} />
          <View style={styles.heroInner}>
            <View style={styles.iconRing}>
              <LinearGradient colors={gradients.primary} style={styles.iconRingInner}>
                <Radio size={34} color={colors.text} />
              </LinearGradient>
            </View>
            <AppText variant="h2" style={{ textAlign: 'center', marginTop: 16 }}>تحدّث مع شخص جديد</AppText>
            <AppText variant="caption" style={{ textAlign: 'center', marginTop: 8, lineHeight: 22, color: colors.textMuted }}>
              مطابقة 1-1 داخل Wattar. نختار لك شخصًا متاحًا للدردشة الصوتية في غرفة مؤقتة وخاصة.
            </AppText>

            <View style={styles.statusBox}>
              {isLoading && <AppText variant="body" color={colors.textMuted}>جارٍ التحميل...</AppText>}
              {isWaiting && (
                <>
                  <AppText variant="bodyStrong" color={colors.teal}>نبحث عن شخص مناسب...</AppText>
                  <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 4 }}>ابقَ في هذه الشاشة حتى تتم المطابقة.</AppText>
                </>
              )}
              {isMatched && <AppText variant="bodyStrong" color={colors.success}>تمت المطابقة! جارٍ الدخول للغرفة...</AppText>}
              {state.status === 'idle' && <AppText variant="body" color={colors.textMuted}>اضغط ابدأ للبحث عن مطابقة.</AppText>}
              {state.status === 'disabled' && <AppText variant="body" color={colors.gold}>{state.message}</AppText>}
              {state.status === 'error' && <AppText variant="body" color={colors.danger}>{state.message}</AppText>}
            </View>

            <View style={styles.actions}>
              {(state.status === 'idle' || state.status === 'error') && (
                <Button label="ابدأ المطابقة" variant="primary" size="lg" icon={<Shuffle size={18} color={colors.text} />} onPress={startMatching} />
              )}
              {isWaiting && (
                <Button label="إلغاء البحث" variant="ghost" size="lg" icon={<PhoneOff size={18} color={colors.text} />} onPress={cancelMatching} />
              )}
              {isMatched && (
                <Button label="فتح الغرفة" variant="primary" size="lg" onPress={() => state.roomId && goToRoom(state.roomId)} />
              )}
              {state.status === 'disabled' && (
                <Button label="رجوع" variant="ghost" size="lg" onPress={() => router.back()} />
              )}
            </View>
          </View>
        </Card>

        <AppText variant="micro" color={colors.textMuted} style={{ textAlign: 'center', marginTop: 16, paddingHorizontal: 24, lineHeight: 18 }}>
          بالمطابقة أنت توافق على احترام قواعد المجتمع. يمكنك المغادرة أو الإبلاغ في أي وقت داخل الغرفة.
        </AppText>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: space.lg, paddingBottom: 12,
  },
  content: { flex: 1, paddingHorizontal: space.lg },
  contentInner: { flexGrow: 1, paddingTop: 24, paddingBottom: 24 },
  heroCard: { overflow: 'hidden', borderColor: colors.borderStrong },
  heroInner: { padding: 24, alignItems: 'center' },
  iconRing: {
    width: 88, height: 88, borderRadius: 44, padding: 3,
    backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primary + '40',
  },
  iconRingInner: { flex: 1, borderRadius: 41, alignItems: 'center', justifyContent: 'center' },
  statusBox: {
    marginTop: 20, width: '100%', minHeight: 72, borderRadius: radius.lg,
    backgroundColor: colors.surfaceGlass, borderWidth: 1, borderColor: colors.borderSoft,
    alignItems: 'center', justifyContent: 'center', padding: 14,
  },
  actions: { marginTop: 20, width: '100%', gap: 10 },
});
