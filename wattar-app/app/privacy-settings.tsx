import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft, DoorOpen, Eye, HeartHandshake, Lock, Mail, MessageCircle, Shield, UserCheck } from 'lucide-react-native';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { usePrivacySettings } from '@/hooks/usePrivacySettings';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import {
  PRIVACY_LEVELS,
  PRIVACY_LABELS,
  PRIVACY_ACTIONS,
  type PrivacyLevel,
  type PrivacySettings,
} from '@/lib/privacy';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';
import { useEffect } from 'react';

const ICONS: Record<keyof PrivacySettings, React.ComponentType<{ size: number; color: string }>> = {
  can_follow: UserCheck,
  can_message: MessageCircle,
  can_friend_request: Mail,
  can_view_stories: Eye,
  can_view_info: Shield,
  can_enter_rooms: DoorOpen,
};

export default function PrivacySettingsScreen() {
  const router = useRouter();
  const { settings, loading, error, update } = usePrivacySettings();
  const [saving, setSaving] = useState<keyof PrivacySettings | null>(null);
  const profileId = useAuthStore((s) => s.profile?.id);
  const [soulmateOptOut, setSoulmateOptOut] = useState<boolean | null>(null);
  const [soulmateSaving, setSoulmateSaving] = useState(false);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);

  useEffect(() => {
    if (!profileId) return;
    void supabase
      .from('users')
      .select('soulmate_opt_out')
      .eq('id', profileId)
      .maybeSingle()
      .then(({ data }) => {
        if (data && typeof (data as any).soulmate_opt_out === 'boolean') {
          setSoulmateOptOut((data as any).soulmate_opt_out);
        } else {
          setSoulmateOptOut(false);
        }
      });
  }, [profileId]);

  const toggleSoulmateOptOut = async () => {
    if (soulmateOptOut == null || soulmateSaving) return;
    const next = !soulmateOptOut;
    setSoulmateSaving(true);
    const { error: rpcError } = await supabase.rpc('set_soulmate_opt_out', { p_opt_out: next });
    setSoulmateSaving(false);
    if (rpcError) {
      Alert.alert('تعذر الحفظ', rpcError.message || 'حدث خطأ غير متوقع.');
      return;
    }
    setSoulmateOptOut(next);
  };
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const handleChange = async (key: keyof PrivacySettings, value: PrivacyLevel) => {
    setSaving(key);
    const ok = await update({ [key]: value });
    setSaving(null);
    if (!ok) {
      Alert.alert('تعذر الحفظ', error || 'حدث خطأ غير متوقع. حاول مرة أخرى.');
    }
  };

  const renderLevelButton = (key: keyof PrivacySettings, level: PrivacyLevel) => {
    const active = settings[key] === level;
    return (
      <Pressable
        key={level}
        style={[styles.levelBtn, active && styles.levelBtnActive]}
        onPress={() => void handleChange(key, level)}
        disabled={saving === key}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
      >
        <AppText
          variant="micro"
          color={active ? colors.primary : colors.textSecondary}
          style={active ? styles.levelBtnTextActive : undefined}
        >
          {PRIVACY_LABELS[level]}
        </AppText>
      </Pressable>
    );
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
          <AppText variant="h1" style={styles.title}>إعدادات الخصوصية</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Reveal index={0}>
            <Card padded style={styles.descCard}>
              <View style={styles.descRow}>
                <Lock size={20} color={colors.primary} />
                <AppText variant="caption" color={colors.textSecondary} style={styles.descText}>
                  اختر من يستطيع تنفيذ كل إجراء على حسابك. التغيير فوري ويُحفظ على الخادم.
                </AppText>
              </View>
            </Card>
          </Reveal>

          {loading ? (
            <Reveal index={1}>
              <View style={styles.skeletonList}>
                {[...Array(4)].map((_, i) => (
                  <Card key={i} padded style={styles.skeletonCard}>
                    <Skeleton width="60%" height={14} borderRadius={radius.xs} />
                    <Skeleton width="100%" height={36} borderRadius={radius.sm} style={{ marginTop: space.sm }} />
                  </Card>
                ))}
              </View>
            </Reveal>
          ) : (
            PRIVACY_ACTIONS.map((action, index) => {
              const Icon = ICONS[action.key];
              return (
                <Reveal key={action.key} index={Math.min(index + 1, 8)}>
                  <Card padded={false} style={styles.group}>
                    <View style={styles.row}>
                      <View style={styles.rowIcon}>
                        <Icon size={18} color={colors.primary} />
                      </View>
                      <View style={styles.rowCopy}>
                        <AppText variant="label" color={colors.text}>{action.label}</AppText>
                        <AppText variant="caption" color={colors.textSecondary}>{action.description}</AppText>
                      </View>
                    </View>
                    <View style={styles.levelsRow}>
                      {PRIVACY_LEVELS.map((level) => renderLevelButton(action.key, level))}
                    </View>
                  </Card>
                </Reveal>
              );
            })
          )}

          <Reveal index={7}>
            <Card padded={false} style={styles.group}>
              <View style={styles.row}>
                <View style={styles.rowIcon}>
                  <HeartHandshake size={18} color={colors.primary} />
                </View>
                <View style={styles.rowCopy}>
                  <AppText variant="label" color={colors.text}>اقتراحات توأم الروح</AppText>
                  <AppText variant="caption" color={colors.textSecondary}>
                    اقتراحات خفيفة داخل التطبيق بناءً على تفاعلك. يمكنك إيقافها في أي وقت.
                  </AppText>
                </View>
              </View>
              <View style={styles.levelsRow}>
                <Pressable
                  style={[styles.levelBtn, !soulmateOptOut && styles.levelBtnActive]}
                  onPress={() => { if (soulmateOptOut) void toggleSoulmateOptOut(); }}
                  disabled={soulmateSaving || soulmateOptOut == null}
                >
                  <AppText variant="micro" color={!soulmateOptOut ? colors.primary : colors.textSecondary}>مفعّل</AppText>
                </Pressable>
                <Pressable
                  style={[styles.levelBtn, !!soulmateOptOut && styles.levelBtnActive]}
                  onPress={() => { if (!soulmateOptOut) void toggleSoulmateOptOut(); }}
                  disabled={soulmateSaving || soulmateOptOut == null}
                >
                  <AppText variant="micro" color={soulmateOptOut ? colors.primary : colors.textSecondary}>إيقاف</AppText>
                </Pressable>
              </View>
            </Card>
          </Reveal>

          <Reveal index={8}>
            <Card padded style={styles.noteCard}>
              <View style={styles.descRow}>
                <Shield size={18} color={colors.primary} />
                <AppText variant="caption" color={colors.textSecondary} style={styles.descText}>
                  «الأصدقاء فقط» = صداقة مقبولة من الطرفين. «لا أحد» = لا يستطيع أحد (حتى الأصدقاء). الحظر يتقدم على إعدادات الخصوصية دائماً.
                </AppText>
              </View>
            </Card>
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
  descCard: { marginBottom: space.md },
  descRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  descText: { flex: 1, lineHeight: 20, textAlign: 'right' },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: space.sm },
  group: { marginBottom: space.md, overflow: 'hidden' },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingTop: space.md, gap: space.sm },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  rowCopy: { flex: 1, gap: 2, alignItems: 'flex-end' },
  levelsRow: { flexDirection: 'row', gap: space.xs, padding: space.md },
  levelBtn: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  levelBtnActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  levelBtnTextActive: { fontFamily: fonts.semibold },
  noteCard: { marginTop: space.sm },
});