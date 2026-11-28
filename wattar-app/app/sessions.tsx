import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft, LogOut, ShieldCheck, Smartphone } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { deviceIdentity } from '@/lib/device';
import {
  formatLastUsed,
  getDeviceSubtitle,
  getPlatformLabel,
  isThisDevice,
  toSessionDevices,
  type SessionDevice,
} from '@/lib/sessions';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

export default function SessionsScreen() {
  const router = useRouter();
  const { signOut } = useAuthStore();
  const [sessions, setSessions] = useState<SessionDevice[]>([]);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [revoking, setRevoking] = useState(false);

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
    try {
      const id = await deviceIdentity.getId();
      setDeviceId(id);
      const { data, error } = await supabase.rpc('list_my_sessions');
      if (error) throw error;
      setSessions(toSessionDevices(data));
    } catch (error: unknown) {
      Alert.alert('تعذر تحميل الجلسات', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const revokeOthers = () => {
    Alert.alert(
      'إنهاء الجلسات الأخرى',
      'سيتم تسجيل الخروج من جميع الأجهزة الأخرى المرتبطة بحسابك. يبقى هذا الجهاز مسجّلًا.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'إنهاء الجلسات الأخرى',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setRevoking(true);
              try {
                await signOut('others');
                const { error } = await supabase.rpc('revoke_all_my_sessions', {
                  p_keep_device_id: deviceId,
                });
                if (error) throw error;
                await load();
              } catch (error: unknown) {
                Alert.alert(
                  'تعذر إنهاء الجلسات',
                  error instanceof Error ? error.message : 'حاول مرة أخرى.',
                );
              } finally {
                setRevoking(false);
              }
            })();
          },
        },
      ],
    );
  };

  const signOutThisDevice = () => {
    Alert.alert('تسجيل الخروج', 'هل تريد تسجيل الخروج من هذا الجهاز؟', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'تسجيل الخروج',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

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
          <AppText variant="h1" style={styles.title}>الأجهزة والجلسات</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.primary} />}
        >
          <Reveal index={0}>
            <Card padded style={styles.noteCard}>
              <View style={styles.noteRow}>
                <ShieldCheck size={20} color={colors.primary} />
                <AppText variant="caption" color={colors.textSecondary} style={styles.noteText}>
                  هذه الأجهزة سجّلت الدخول إلى حسابك. إنهاء جميع الجلسات الأخرى يخرجها فعليًا، بينما إنهاء جهاز واحد يُبعده عن هذه القائمة فقط.
                </AppText>
              </View>
            </Card>
          </Reveal>

          {loading && sessions.length === 0 ? (
            <Reveal index={1}>
              <View style={styles.skeletonList}>
                {[...Array(3)].map((_, i) => (
                  <Card key={i} padded style={styles.skeletonCard}>
                    <View style={styles.skeletonRow}>
                      <Skeleton width={34} height={34} borderRadius={11} />
                      <View style={styles.skeletonLines}>
                        <Skeleton width="50%" height={14} borderRadius={radius.xs} />
                        <Skeleton width="70%" height={10} borderRadius={radius.xs} />
                        <Skeleton width="40%" height={10} borderRadius={radius.xs} />
                      </View>
                    </View>
                  </Card>
                ))}
              </View>
            </Reveal>
          ) : sessions.length === 0 ? (
            <Reveal index={1}>
              <Card padded style={styles.emptyCard}>
                <EmptyState
                  icon={<Smartphone size={24} color={colors.textSecondary} />}
                  title="لا توجد جلسات مسجّلة بعد"
                  caption="عند تسجيل الدخول من أجهزة أخرى، ستظهر هنا."
                />
              </Card>
            </Reveal>
          ) : (
            <Reveal index={1}>
              <Card padded={false} style={styles.group}>
                {sessions.map((session, index) => {
                  const current = isThisDevice(session, deviceId);
                  return (
                    <View
                      key={session.id}
                      style={[styles.row, index < sessions.length - 1 && styles.rowBorder]}
                    >
                      <View style={styles.rowIcon}>
                        <Smartphone size={18} color={colors.primary} />
                      </View>
                      <View style={styles.rowCopy}>
                        <View style={styles.nameLine}>
                          <AppText variant="label" color={colors.text}>{getPlatformLabel(session)}</AppText>
                          {current ? (
                            <View style={styles.badge}>
                              <AppText variant="micro" color={colors.primary}>هذا الجهاز</AppText>
                            </View>
                          ) : null}
                        </View>
                        <AppText variant="caption" color={colors.textSecondary}>{getDeviceSubtitle(session)}</AppText>
                        <AppText variant="micro" color={colors.textSecondary}>
                          {session.is_active ? 'نشطة' : 'منتهية'} · آخر استخدام {formatLastUsed(session.last_used_at)}
                        </AppText>
                      </View>
                    </View>
                  );
                })}
              </Card>
            </Reveal>
          )}

          <Reveal index={2}>
            <Button
              label={revoking ? 'جارٍ إنهاء الجلسات...' : 'إنهاء جميع الجلسات الأخرى'}
              onPress={revokeOthers}
              disabled={revoking || loading}
              loading={revoking}
              variant="ghost"
              size="lg"
              fullWidth
              icon={<LogOut size={18} color={colors.text} />}
              style={styles.secondaryButton}
            />

            <Button
              label="تسجيل الخروج من هذا الجهاز"
              onPress={signOutThisDevice}
              variant="danger"
              size="lg"
              fullWidth
              icon={<LogOut size={18} color={colors.text} />}
              style={styles.signOutButton}
            />
          </Reveal>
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
  noteCard: { marginBottom: space.md },
  noteRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  noteText: { flex: 1, lineHeight: 20, textAlign: 'right' },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: 0 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skeletonLines: { flex: 1, gap: space.xs },
  emptyCard: { marginTop: space.md },
  group: { marginBottom: space.md, overflow: 'hidden' },
  row: { minHeight: 74, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingVertical: space.md, gap: space.sm },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  rowCopy: { flex: 1, gap: 2, alignItems: 'flex-end' },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  secondaryButton: { marginTop: space.sm },
  signOutButton: { marginTop: space.sm },
});