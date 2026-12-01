import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Gavel, ShieldAlert } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '@/lib/supabase';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, EmptyState, GlowBadge, IconButton, IconTile, Reveal, Skeleton } from '@/components/ui';

interface ActivePenalty {
  id: string;
  penalty_type: 'warning' | 'mute' | 'kick' | 'temp_ban' | 'permanent_ban';
  reason: string;
  starts_at: string;
  ends_at: string | null;
}

interface Appeal {
  id: string;
  penalty_id: string | null;
  status: 'pending' | 'approved' | 'rejected';
  statement: string;
  review_note: string | null;
  created_at: string;
}

interface ModerationStatus {
  violations_in_window: number;
  window_days: number;
  active_penalties: ActivePenalty[];
  appeals: Appeal[];
}

const PENALTY_LABELS: Record<ActivePenalty['penalty_type'], string> = {
  warning: 'تحذير',
  mute: 'كتم المحادثة',
  kick: 'طرد من غرفة',
  temp_ban: 'حظر مؤقت',
  permanent_ban: 'حظر دائم',
};

const APPEAL_STATUS_LABELS: Record<Appeal['status'], string> = {
  pending: 'قيد المراجعة',
  approved: 'مقبول',
  rejected: 'مرفوض',
};

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function ModerationScreen() {
  const router = useRouter();
  const [status, setStatus] = useState<ModerationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [appealingPenaltyId, setAppealingPenaltyId] = useState<string | null>(null);
  const [appealText, setAppealText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_my_moderation_status');
      if (error) throw error;
      setStatus(data as ModerationStatus);
    } catch (error: unknown) {
      Alert.alert('تعذر تحميل الحالة', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const pendingAppealPenaltyIds = new Set(
    (status?.appeals ?? [])
      .filter((appeal) => appeal.status === 'pending' && appeal.penalty_id)
      .map((appeal) => appeal.penalty_id as string),
  );

  const submitAppeal = async () => {
    if (!appealingPenaltyId) return;
    const text = appealText.trim();
    if (text.length < 10) {
      Alert.alert('نص قصير', 'نص الاعتراض يجب أن يكون 10 أحرف على الأقل.');
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('submit_moderation_appeal', {
        p_penalty_id: appealingPenaltyId,
        p_statement: text,
      });
      if (error) throw error;
      setAppealingPenaltyId(null);
      setAppealText('');
      await loadStatus();
      Alert.alert('تم الإرسال', 'وصل اعتراضك وسيتم مراجعته من فريق الإشراف.');
    } catch (error: unknown) {
      Alert.alert('تعذر إرسال الاعتراض', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const penalties = status?.active_penalties ?? [];
  const appeals = status?.appeals ?? [];

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <View style={styles.headerCopy}>
            <GlowBadge label="سجل الحساب" color={colors.danger} />
            <AppText variant="h2" align="right" style={styles.headerTitle}>المخالفات والعقوبات</AppText>
          </View>
          <IconTile color={colors.danger} size={40} radiusSize="sm">
            <Gavel size={19} color={colors.danger} />
          </IconTile>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadStatus()} tintColor={colors.primary} />}
        >
          <Reveal index={0}>
            <Card padded style={styles.summaryCard} glowColor={colors.primaryGlow}>
              <LinearGradient
                colors={gradients.cardGlow}
                start={{ x: 1, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={styles.summaryGlow}
                pointerEvents="none"
              />
              <View style={styles.summaryRow}>
                <IconTile color={colors.primary} size={44} radiusSize="sm">
                  <ShieldAlert size={20} color={colors.primary} />
                </IconTile>
                <View style={styles.summaryTexts}>
                  <AppText variant="title" color={colors.text} align="right">
                    {status ? `${status.violations_in_window} مخالفة` : '—'}
                  </AppText>
                  <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.summaryLabel}>
                    خلال آخر {status?.window_days ?? 90} يوماً — تُرفع العقوبات تلقائياً عند تكرار المخالفات.
                  </AppText>
                </View>
              </View>
            </Card>
          </Reveal>

          <Reveal index={1}>
            <SectionHeader title="العقوبات السارية" accentColor={colors.danger} />
          </Reveal>

          {loading && penalties.length === 0 ? (
            <View style={styles.skeletonList}>
              {[...Array(2)].map((_, i) => (
                <Card key={i} padded style={styles.skeletonCard}>
                  <Skeleton width="45%" height={14} borderRadius={radius.xs} />
                  <Skeleton width="100%" height={12} borderRadius={radius.xs} style={{ marginTop: space.sm }} />
                  <Skeleton width="60%" height={10} borderRadius={radius.xs} style={{ marginTop: space.xs }} />
                </Card>
              ))}
            </View>
          ) : penalties.length === 0 ? (
            <Reveal index={2}>
              <Card padded style={styles.emptyCard}>
                <EmptyState
                  icon={<Gavel size={24} color={colors.textSecondary} />}
                  title="لا توجد عقوبات سارية"
                  caption="حسابك خالٍ من العقوبات النشطة حالياً."
                />
              </Card>
            </Reveal>
          ) : (
            penalties.map((penalty, index) => (
              <Reveal key={penalty.id} index={Math.min(index + 2, 8)}>
                <Card padded style={styles.penaltyCard} glowColor={colors.dangerGlow} borderColor={colors.danger}>
                  <View style={styles.penaltyHeader}>
                    <Gavel size={16} color={colors.danger} />
                    <AppText variant="bodyStrong" color={colors.text} align="right" style={styles.penaltyType}>
                      {PENALTY_LABELS[penalty.penalty_type] ?? penalty.penalty_type}
                    </AppText>
                  </View>
                  <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.penaltyReason}>
                    {penalty.reason}
                  </AppText>
                  <AppText variant="micro" color={colors.textSecondary} align="right" style={styles.penaltyMeta}>
                    {penalty.ends_at ? `حتى ${formatDateTime(penalty.ends_at)}` : 'بدون مدة محددة'}
                  </AppText>

                  {penalty.penalty_type !== 'warning' && !pendingAppealPenaltyIds.has(penalty.id) ? (
                    appealingPenaltyId === penalty.id ? (
                      <View style={styles.appealForm}>
                        <TextInput
                          style={styles.appealInput}
                          value={appealText}
                          onChangeText={setAppealText}
                          placeholder="اكتب سبب اعتراضك (10 أحرف على الأقل)..."
                          placeholderTextColor={colors.textSecondary}
                          multiline
                          textAlignVertical="top"
                          editable={!submitting}
                        />
                        <View style={styles.appealActions}>
                          <Button
                            label="إلغاء"
                            variant="ghost"
                            size="sm"
                            onPress={() => {
                              setAppealingPenaltyId(null);
                              setAppealText('');
                            }}
                            disabled={submitting}
                          />
                          <Button
                            label={submitting ? 'جارٍ الإرسال...' : 'إرسال الاعتراض'}
                            variant="primary"
                            size="sm"
                            onPress={() => void submitAppeal()}
                            disabled={submitting}
                            loading={submitting}
                          />
                        </View>
                      </View>
                    ) : (
                      <Button
                        label="تقديم اعتراض"
                        variant="ghost"
                        size="sm"
                        onPress={() => setAppealingPenaltyId(penalty.id)}
                        style={styles.appealButton}
                      />
                    )
                  ) : null}

                  {pendingAppealPenaltyIds.has(penalty.id) ? (
                    <AppText variant="micro" color={colors.gold} align="right" style={styles.pendingNote}>
                      اعتراضك قيد المراجعة
                    </AppText>
                  ) : null}
                </Card>
              </Reveal>
            ))
          )}

          <Reveal index={4}>
            <SectionHeader title="الاعتراضات" accentColor={colors.primary} />
          </Reveal>

          {appeals.length === 0 && !loading ? (
            <Reveal index={5}>
              <Card padded style={styles.emptyCard}>
                <EmptyState
                  icon={<ShieldAlert size={24} color={colors.textSecondary} />}
                  title="لا توجد اعتراضات"
                  caption="لم تقدم أي اعتراض بعد."
                />
              </Card>
            </Reveal>
          ) : (
            appeals.map((appeal, index) => (
              <Reveal key={appeal.id} index={Math.min(index + 5, 8)}>
                <Card padded style={styles.appealCard}>
                  <View style={styles.appealCardHeader}>
                    <AppText
                      variant="label"
                      color={
                        appeal.status === 'approved'
                          ? colors.success
                          : appeal.status === 'rejected'
                            ? colors.danger
                            : colors.gold
                      }
                    >
                      {APPEAL_STATUS_LABELS[appeal.status] ?? appeal.status}
                    </AppText>
                    <AppText variant="micro" color={colors.textSecondary}>
                      {formatDateTime(appeal.created_at)}
                    </AppText>
                  </View>
                  <AppText variant="caption" color={colors.text} align="right" style={styles.appealStatement}>
                    {appeal.statement}
                  </AppText>
                  {appeal.review_note ? (
                    <AppText variant="micro" color={colors.textSecondary} align="right" style={styles.appealNote}>
                      رد الإدارة: {appeal.review_note}
                    </AppText>
                  ) : null}
                </Card>
              </Reveal>
            ))
          )}
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  headerCopy: { flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-end' },
  headerTitle: { maxWidth: '100%' },
  content: { paddingBottom: space.xxxl },
  summaryCard: { marginBottom: space.sm, overflow: 'hidden' },
  summaryGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 90, opacity: 0.7 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  summaryTexts: { flex: 1, gap: 2, alignItems: 'flex-end' },
  summaryLabel: { lineHeight: 18 },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: 0 },
  emptyCard: { marginBottom: space.md },
  penaltyCard: { marginBottom: space.sm },
  penaltyHeader: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  penaltyType: { flex: 1 },
  penaltyReason: { marginTop: space.sm, lineHeight: 20 },
  penaltyMeta: { marginTop: space.xs },
  appealButton: { alignSelf: 'flex-start', marginTop: space.sm },
  pendingNote: { marginTop: space.sm },
  appealForm: { marginTop: space.md },
  appealInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    color: colors.text,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: 13,
    fontFamily: fonts.medium,
    minHeight: 88,
    textAlign: 'right',
  },
  appealActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.sm },
  appealCard: { marginBottom: space.sm },
  appealCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  appealStatement: { marginTop: space.sm, lineHeight: 20 },
  appealNote: { marginTop: space.sm, lineHeight: 18 },
});
