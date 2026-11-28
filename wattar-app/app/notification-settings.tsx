/**
 * Wattar — تفضيلات الإشعارات (M9.3)
 * كل القراءة والكتابة عبر RPCs: get_my_notification_preferences /
 * set_my_notification_preference / reset_my_notification_preferences.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell, ChevronLeft, RotateCcw } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

interface NotificationPreference {
  event_type: string;
  category: string;
  label_ar: string;
  description_ar: string | null;
  can_disable_in_app: boolean;
  in_app: boolean;
  push: boolean;
  is_default: boolean;
}

const CATEGORY_ORDER = ['messages', 'social', 'gifts', 'wallet', 'account', 'support', 'marketing'] as const;

const CATEGORY_LABELS: Record<string, string> = {
  messages: 'الرسائل والدعوات',
  social: 'المجتمع والأصدقاء',
  gifts: 'الهدايا',
  wallet: 'المحفظة والأرباح',
  account: 'الحساب والعضويات',
  support: 'الدعم والإشراف',
  marketing: 'إعلانات Wattar',
};

export default function NotificationSettingsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationPreference[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.rpc('get_my_notification_preferences');
    if (error) {
      setLoadError(error.message);
      setItems([]);
    } else {
      setItems(Array.isArray(data) ? (data as NotificationPreference[]) : []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const applyPreference = useCallback(
    async (item: NotificationPreference, nextInApp: boolean, nextPush: boolean) => {
      setSaving(item.event_type);
      setItems((prev) =>
        prev.map((row) =>
          row.event_type === item.event_type ? { ...row, in_app: nextInApp, push: nextPush, is_default: false } : row,
        ),
      );
      const { error } = await supabase.rpc('set_my_notification_preference', {
        p_event_type: item.event_type,
        p_in_app: nextInApp,
        p_push: nextPush,
      });
      setSaving(null);
      if (error) {
        setItems((prev) =>
          prev.map((row) =>
            row.event_type === item.event_type ? { ...row, in_app: item.in_app, push: item.push, is_default: item.is_default } : row,
          ),
        );
        Alert.alert('تعذر حفظ التفضيل', error.message);
      }
    },
    [],
  );

  const toggleInApp = (item: NotificationPreference, value: boolean) => {
    void applyPreference(item, value, item.push);
  };

  const togglePush = (item: NotificationPreference, value: boolean) => {
    void applyPreference(item, item.in_app, value);
  };

  const resetAll = () => {
    Alert.alert(
      'استعادة الافتراضي',
      'ستُعاد كل تفضيلات الإشعارات إلى الوضع الافتراضي. هل تريد المتابعة؟',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'استعادة',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setResetting(true);
              const { error } = await supabase.rpc('reset_my_notification_preferences');
              setResetting(false);
              if (error) {
                Alert.alert('تعذر الاستعادة', error.message);
                return;
              }
              await load();
            })();
          },
        },
      ],
    );
  };

  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABELS[category] ?? category,
    rows: items.filter((item) => item.category === category),
  })).filter((group) => group.rows.length > 0);

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <View style={styles.header}>
          <Button
            label="رجوع"
            variant="ghost"
            size="sm"
            onPress={() => router.back()}
            accessibilityLabel="رجوع"
            icon={<ChevronLeft size={20} color={colors.text} />}
          />
          <AppText variant="h1" style={styles.title}>الإشعارات</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Reveal index={0}>
            <Card padded style={styles.descCard}>
              <View style={styles.descRow}>
                <Bell size={20} color={colors.primary} />
                <AppText variant="caption" color={colors.textSecondary} style={styles.descText}>
                  اختر لكل نوع من الإشعارات إن كان يظهر داخل التطبيق أو يصل كإشعار على جهازك. إشعارات الأمان والعمليات المالية تبقى داخل التطبيق دائماً.
                </AppText>
              </View>
            </Card>
          </Reveal>

          {loading ? (
            <Reveal index={1}>
              <View style={styles.skeletonList}>
                {[...Array(4)].map((_, i) => (
                  <Card key={i} padded style={styles.skeletonCard}>
                    <Skeleton width="50%" height={14} borderRadius={radius.xs} />
                    <Skeleton width="100%" height={40} borderRadius={radius.sm} style={{ marginTop: space.sm }} />
                  </Card>
                ))}
              </View>
            </Reveal>
          ) : loadError ? (
            <Reveal index={1}>
              <Card padded style={styles.errorCard}>
                <AppText variant="body" color={colors.danger} align="right">{loadError}</AppText>
                <Button label="إعادة المحاولة" onPress={() => void load()} variant="ghost" size="sm" style={styles.retryButton} />
              </Card>
            </Reveal>
          ) : (
            <>
              {grouped.map((group, groupIndex) => (
                <Reveal key={group.category} index={Math.min(groupIndex + 1, 8)}>
                  <SectionHeader title={group.label} accentColor={colors.primary} />
                  <Card padded={false} style={styles.group}>
                    {group.rows.map((item, index) => {
                      const isLast = index === group.rows.length - 1;
                      const busy = saving === item.event_type;
                      return (
                        <View key={item.event_type} style={[styles.row, !isLast && styles.rowBorder]}>
                          <View style={styles.rowCopy}>
                            <AppText variant="label" color={colors.text}>{item.label_ar}</AppText>
                            {item.description_ar ? (
                              <AppText variant="caption" color={colors.textSecondary}>{item.description_ar}</AppText>
                            ) : null}
                            <View style={styles.switchLine}>
                              <View style={styles.switchItem}>
                                <AppText variant="micro" color={colors.textSecondary}>داخل التطبيق</AppText>
                                <Switch
                                  value={item.in_app}
                                  onValueChange={(value) => toggleInApp(item, value)}
                                  disabled={busy || !item.can_disable_in_app}
                                  trackColor={{ false: colors.border, true: colors.primary }}
                                  thumbColor={colors.text}
                                  accessibilityLabel={`${item.label_ar} داخل التطبيق`}
                                />
                              </View>
                              <View style={styles.switchItem}>
                                <AppText variant="micro" color={colors.textSecondary}>على الجهاز</AppText>
                                <Switch
                                  value={item.push}
                                  onValueChange={(value) => togglePush(item, value)}
                                  disabled={busy}
                                  trackColor={{ false: colors.border, true: colors.primary }}
                                  thumbColor={colors.text}
                                  accessibilityLabel={`${item.label_ar} على الجهاز`}
                                />
                              </View>
                            </View>
                            {!item.can_disable_in_app ? (
                              <AppText variant="micro" color={colors.gold}>إشعار إلزامي — يبقى داخل التطبيق دائماً.</AppText>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </Card>
                </Reveal>
              ))}

              {grouped.length === 0 ? (
                <Reveal index={1}>
                  <Card padded style={styles.emptyCard}>
                    <EmptyState
                      icon={<Bell size={24} color={colors.textSecondary} />}
                      title="لا توجد أنواع إشعارات متاحة حالياً"
                      caption="تحقق لاحقاً عند إضافة أنواع جديدة."
                    />
                  </Card>
                </Reveal>
              ) : (
                <Reveal index={8}>
                  <Button
                    label={resetting ? 'جارٍ الاستعادة…' : 'استعادة الإعداد الافتراضي'}
                    onPress={resetAll}
                    disabled={resetting}
                    loading={resetting}
                    variant="ghost"
                    size="md"
                    fullWidth
                    icon={<RotateCcw size={17} color={colors.textSecondary} />}
                    style={styles.resetButton}
                  />
                </Reveal>
              )}
            </>
          )}
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  title: { flex: 1, textAlign: 'center' },
  content: { paddingBottom: space.xxxl },
  descCard: { marginBottom: space.md },
  descRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  descText: { flex: 1, lineHeight: 20, textAlign: 'right' },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: space.sm },
  errorCard: { alignItems: 'flex-end', gap: space.sm },
  retryButton: { alignSelf: 'flex-start' },
  group: { marginBottom: space.lg, overflow: 'hidden' },
  row: { paddingHorizontal: space.md, paddingVertical: space.md },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  rowCopy: { gap: space.xs, alignItems: 'flex-end' },
  switchLine: { flexDirection: 'row', gap: space.lg, marginTop: space.xs },
  switchItem: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  emptyCard: { marginBottom: space.md },
  resetButton: { marginTop: space.sm },
});