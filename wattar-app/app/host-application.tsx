import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, BadgeCheck, Mic } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, GlowBadge, IconButton, IconTile, Reveal, Skeleton, EmptyState } from '@/components/ui';

interface HostApplication {
  id: string;
  application_text: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string | null;
  created_at: string;
}

export default function HostApplicationScreen() {
  const router = useRouter();
  const { profile } = useAuthStore();
  const [application, setApplication] = useState<HostApplication | null>(null);
  const [isVerifiedHost, setIsVerifiedHost] = useState(false);
  const [applicationText, setApplicationText] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const load = useCallback(async () => {
    if (!profile?.id) {
      setLoading(false);
      setError('سجّل الدخول أولًا.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [applicationResult, hostResult] = await Promise.all([
        supabase
          .from('host_applications')
          .select('id, application_text, status, review_note, created_at')
          .eq('user_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('verified_hosts')
          .select('user_id')
          .eq('user_id', profile.id)
          .eq('status', 'active')
          .maybeSingle(),
      ]);
      if (applicationResult.error) throw applicationResult.error;
      if (hostResult.error) throw hostResult.error;
      setApplication(applicationResult.data as HostApplication | null);
      setIsVerifiedHost(Boolean(hostResult.data));
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل حالة الطلب.');
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    const text = applicationText.trim();
    if (text.length < 20 || text.length > 2000 || submitting) {
      Alert.alert('راجع الطلب', 'اكتب نبذة من 20 إلى 2000 حرف.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: submitError } = await supabase.rpc('submit_host_application', {
        p_application_text: text,
      });
      if (submitError) throw submitError;
      setApplicationText('');
      await load();
      Alert.alert('تم إرسال الطلب', 'سنُشعرك عند تحديث حالة طلبك.');
    } catch (caught: unknown) {
      Alert.alert('تعذر إرسال الطلب', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <AppText variant="h2" style={styles.title}>توثيق الحساب</AppText>
          <View style={styles.headerSpacer} />
        </View>

        {loading ? (
          <View style={styles.state}>
            <Card padded style={styles.skeletonCard}>
              <Skeleton width={56} height={56} borderRadius={18} />
              <Skeleton width="70%" height={18} borderRadius={radius.xs} style={{ marginTop: space.md }} />
              <Skeleton width="100%" height={12} borderRadius={radius.xs} style={{ marginTop: space.sm }} />
              <Skeleton width="90%" height={12} borderRadius={radius.xs} style={{ marginTop: space.xs }} />
            </Card>
          </View>
        ) : error ? (
          <View style={styles.state}>
            <Card padded style={styles.errorCard}>
              <AppText variant="body" color={colors.danger} align="center">{error}</AppText>
              <Button label="إعادة المحاولة" onPress={() => void load()} variant="ghost" size="sm" style={styles.retryButton} />
            </Card>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Reveal index={0}>
              <Card padded style={styles.hero} glowColor={colors.goldGlow}>
                <LinearGradient
                  colors={gradients.heroWarm}
                  start={{ x: 1, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={styles.heroGlow}
                  pointerEvents="none"
                />
                <GlowBadge label="برنامج المضيفات" color={colors.gold} />
                <IconTile color={colors.gold} size={48} radiusSize="sm">
                  <Mic size={24} color={colors.gold} />
                </IconTile>
                <AppText variant="h2" color={colors.text} align="center" style={styles.heroTitle}>
                  شارة موثوقية لحسابك
                </AppText>
                <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.heroCopy}>
                  قدّم نبذة قصيرة عنك للحصول على شارة موثوقية في الملف الشخصي.
                </AppText>
              </Card>
            </Reveal>

            {isVerifiedHost ? (
              <Reveal index={1}>
                <Card padded style={styles.statusCard} glowColor={colors.tealGlow} borderColor={colors.teal}>
                  <View style={styles.statusRow}>
                    <View style={styles.statusIconSuccess}>
                      <BadgeCheck size={22} color={colors.teal} />
                    </View>
                    <View style={styles.statusCopy}>
                      <AppText variant="bodyStrong" color={colors.text} align="right">حسابك موثّق</AppText>
                      <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.statusText}>
                        تظهر شارة التوثيق للآخرين.
                      </AppText>
                    </View>
                  </View>
                </Card>
              </Reveal>
            ) : application?.status === 'pending' ? (
              <Reveal index={1}>
                <Card padded style={styles.statusCard} glowColor={colors.goldGlow} borderColor={colors.gold}>
                  <View style={styles.statusRow}>
                    <ActivityIndicator color={colors.gold} />
                    <View style={styles.statusCopy}>
                      <AppText variant="bodyStrong" color={colors.text} align="right">طلبك قيد المراجعة</AppText>
                      <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.statusText}>
                        أرسل بتاريخ {new Date(application.created_at).toLocaleDateString('ar')}.
                      </AppText>
                    </View>
                  </View>
                </Card>
              </Reveal>
            ) : (
              <>
                {application?.status === 'rejected' ? (
                  <Reveal index={1}>
                    <Card padded style={styles.rejectedCard} glowColor={colors.dangerGlow} borderColor={colors.danger}>
                      <AppText variant="bodyStrong" color={colors.danger} align="right">لم تتم الموافقة على الطلب السابق</AppText>
                      {application.review_note ? (
                        <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.statusText}>
                          ملاحظة: {application.review_note}
                        </AppText>
                      ) : null}
                    </Card>
                  </Reveal>
                ) : null}

                <Reveal index={2}>
                  <Card padded style={styles.formCard}>
                    <AppText variant="title" color={colors.text} align="right">طلب توثيق الحساب</AppText>
                    <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.formCopy}>
                      اكتب نبذة قصيرة عنك. الحد الأدنى 20 حرفًا.
                    </AppText>
                    <TextInput
                      value={applicationText}
                      onChangeText={setApplicationText}
                      placeholder="اكتب نبذة عنك..."
                      placeholderTextColor={colors.textSecondary}
                      multiline
                      maxLength={2000}
                      textAlignVertical="top"
                      style={styles.input}
                    />
                    <AppText variant="micro" color={colors.textSecondary} style={styles.counter}>
                      {applicationText.trim().length}/2000
                    </AppText>
                    <Button
                      label={submitting ? 'جارٍ الإرسال...' : 'إرسال للمراجعة'}
                      onPress={() => void submit()}
                      disabled={submitting}
                      loading={submitting}
                      variant="primary"
                      size="lg"
                      fullWidth
                      style={styles.submitButton}
                    />
                  </Card>
                </Reveal>
              </>
            )}
          </ScrollView>
        )}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  headerSpacer: { width: 40 },
  title: { flex: 1, minWidth: 0, textAlign: 'center' },
  state: { flex: 1, justifyContent: 'center' },
  skeletonCard: { alignItems: 'center' },
  errorCard: { alignItems: 'center', gap: space.md },
  retryButton: { marginTop: space.xs },
  content: { paddingBottom: space.xxxl, gap: space.md },
  hero: { alignItems: 'center', gap: space.sm, overflow: 'hidden' },
  heroGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 120, opacity: 0.6 },
  heroTitle: { marginBottom: space.sm },
  heroCopy: { lineHeight: 20, maxWidth: 320 },
  statusCard: {},
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statusIconSuccess: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusCopy: { flex: 1, gap: space.xs, alignItems: 'flex-end' },
  statusText: { lineHeight: 20 },
  rejectedCard: { borderColor: colors.dangerGlow, backgroundColor: colors.dangerSoft },
  formCard: {},
  formCopy: { marginTop: space.xs, marginBottom: space.md, lineHeight: 20 },
  input: {
    minHeight: 150,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceGlass,
    padding: space.md,
    color: colors.text,
    fontSize: 14,
    fontFamily: fonts.medium,
    lineHeight: 22,
  },
  counter: { marginTop: space.xs, textAlign: 'left' },
  submitButton: { marginTop: space.md },
});
