/**
 * Wattar App — المطابقة الصوتية العشوائية
 * البحث عن شريك محادثة 1-1 في غرفة مؤقتة. المنطق كما هو؛ الشاشة على نظام التصميم.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { ChevronRight, PhoneOff, Radio, Shuffle, Users } from 'lucide-react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { getPublicFeatureFlag } from '@/lib/featureFlags';
import { useAuthStore } from '@/store/auth';
import { usePreferencesStore } from '@/store/preferences';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import {
  AppText,
  Button,
  Card,
  GlowBadge,
  IconTile,
  PressableScale,
  Reveal,
  Screen,
} from '@/components/ui';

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
  const isSearching = isWaiting || isLoading;

  return (
    <Screen ambientVariant="cool">
      <View style={styles.header}>
        <PressableScale
          onPress={() => router.back()}
          accessibilityLabel="رجوع"
          hitSlop={6}
          style={styles.backButton}
        >
          <ChevronRight size={20} color={colors.textSecondary} />
        </PressableScale>
        <AppText variant="h2" style={styles.headerTitle}>مطابقة صوتية</AppText>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Reveal index={0}>
          <Card padded={false} radiusSize="xl" glowColor={colors.tealGlow} style={styles.heroCard}>
            <LinearGradient
              colors={gradients.hero}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.heroInner}>
              <GlowBadge
                label={isMatched ? 'تمت المطابقة' : isSearching ? 'جارٍ البحث' : 'جاهز للبدء'}
                color={isMatched ? colors.success : isSearching ? colors.teal : colors.primary}
                icon={<Users size={11} color={isMatched ? colors.success : isSearching ? colors.teal : colors.primary} />}
              />

              <Radar active={isSearching} />

              <AppText variant="h1" align="center" style={styles.heroTitle}>
                {isMatched ? 'لقينا لك شريك' : 'تحدّث مع شخص جديد'}
              </AppText>
              <AppText variant="body" color={colors.textSecondary} align="center" style={styles.heroSubtitle}>
                {isMatched
                  ? 'ندخلك الغرفة الآن…'
                  : isWaiting
                    ? 'نبحث عن شخص مناسب لك. ابقَ في الشاشة حتى تبدأ المحادثة.'
                    : 'اضغط ابدأ ليتم وصلك بشخص متاح في غرفة صوتية خاصة.'}
              </AppText>

              {state.status === 'disabled' || state.status === 'error' ? (
                <View style={styles.errorBox}>
                  <AppText
                    accessibilityRole="alert"
                    variant="caption"
                    color={state.status === 'disabled' ? colors.gold : colors.danger}
                    align="center"
                  >
                    {state.message}
                  </AppText>
                </View>
              ) : null}

              <View style={styles.actions}>
                {(state.status === 'idle' || state.status === 'error') && (
                  <Button
                    label="ابدأ المطابقة"
                    variant="primary"
                    size="lg"
                    fullWidth
                    icon={<Shuffle size={18} color={colors.text} />}
                    onPress={() => void startMatching()}
                  />
                )}
                {isSearching && (
                  <Button
                    label={isLoading ? 'جارٍ التجهيز…' : 'إلغاء البحث'}
                    variant="ghost"
                    size="lg"
                    fullWidth
                    loading={isLoading}
                    disabled={isLoading}
                    icon={isLoading ? undefined : <PhoneOff size={18} color={colors.text} />}
                    onPress={() => void cancelMatching()}
                  />
                )}
                {isMatched && (
                  <Button
                    label="فتح الغرفة"
                    variant="primary"
                    size="lg"
                    fullWidth
                    onPress={() => state.roomId && goToRoom(state.roomId)}
                  />
                )}
                {state.status === 'disabled' && (
                  <Button
                    label="رجوع"
                    variant="ghost"
                    size="lg"
                    fullWidth
                    onPress={() => router.back()}
                  />
                )}
              </View>
            </View>
          </Card>
        </Reveal>

        <Reveal index={1}>
          <View style={styles.steps}>
            <Step icon={<Radio size={16} color={colors.teal} />} title="مطابقة فورية" caption="شخص واحد في كل مرة" color={colors.teal} />
            <Step icon={<PhoneOff size={16} color={colors.primary} />} title="مغادرة بأي وقت" caption="بضغطة واحدة" color={colors.primary} />
          </View>
        </Reveal>
      </ScrollView>
    </Screen>
  );
}

/** نبض رادار حول الأيقونة أثناء البحث — يتوقف تماماً مع reduceMotion. */
function Radar({ active }: { active: boolean }) {
  const reduceMotion = usePreferencesStore((state) => state.reduceMotion);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!active || reduceMotion) {
      progress.value = 0;
      return;
    }
    progress.value = withRepeat(
      withTiming(1, { duration: motion.glowPulse, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [active, progress, reduceMotion]);

  const ringOne = useAnimatedStyle(() => ({
    opacity: progress.value === 0 ? 0 : 0.42 * (1 - progress.value),
    transform: [{ scale: 1 + progress.value * 0.55 }],
  }));
  const ringTwo = useAnimatedStyle(() => ({
    opacity: progress.value === 0 ? 0 : 0.3 * (1 - progress.value),
    transform: [{ scale: 1 + progress.value * 0.9 }],
  }));

  return (
    <View style={styles.radar}>
      <Animated.View pointerEvents="none" style={[styles.radarRing, ringOne]} />
      <Animated.View pointerEvents="none" style={[styles.radarRing, ringTwo]} />
      <LinearGradient
        colors={active ? gradients.teal : gradients.primary}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.radarCore}
      >
        <Radio size={32} color={colors.inkDark} />
      </LinearGradient>
    </View>
  );
}

function Step({
  icon,
  title,
  caption,
  color,
}: {
  icon: React.ReactNode;
  title: string;
  caption: string;
  color: string;
}) {
  return (
    <View style={styles.step}>
      <IconTile color={color} size={38} radiusSize="sm">{icon}</IconTile>
      <AppText variant="label" color={colors.text} numberOfLines={1}>{title}</AppText>
      <AppText variant="micro" color={colors.textMuted} numberOfLines={1}>{caption}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.glassLine,
  },
  headerTitle: { flex: 1, minWidth: 0 },
  headerSpacer: { width: 40 },
  content: {
    flexGrow: 1,
    paddingHorizontal: space.lg,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  heroCard: { overflow: 'hidden' },
  heroInner: { padding: space.lg, alignItems: 'center' },
  heroTitle: { marginTop: space.md },
  heroSubtitle: { maxWidth: 300, marginTop: 6 },
  radar: {
    width: 132,
    height: 132,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.lg,
  },
  radarRing: {
    position: 'absolute',
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 1.5,
    borderColor: colors.teal,
  },
  radarCore: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  errorBox: {
    marginTop: space.md,
    width: '100%',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  actions: { marginTop: space.lg, width: '100%', gap: space.sm },
  steps: { flexDirection: 'row', gap: space.sm },
  step: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 5,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.glassLine,
  },
});
