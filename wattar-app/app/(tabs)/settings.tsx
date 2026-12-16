import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { Bell, ChevronLeft, Globe, HelpCircle, KeyRound, LogOut, MessageCircle, Shield, ShieldAlert, Smartphone, Sparkles, Trash2, User } from 'lucide-react-native';
import { useAuthStore } from '@/store/auth';
import { ChatTextSize, usePreferencesStore } from '@/store/preferences';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { callFunction, supabase } from '@/lib/supabase';
import {
  disableSocialPushNotifications,
  enableSocialPushNotifications,
  getSocialPushEnabled,
} from '@/lib/notifications';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, AccountVerificationCard, Reveal } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

export default function SettingsScreen() {
  const router = useRouter();
  const { profile, signOut } = useAuthStore();
  const { reduceMotion, chatTextSize, setReduceMotion, setChatTextSize } = usePreferencesStore();
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [hostOutreachOptOut, setHostOutreachOptOut] = useState<boolean | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  useEffect(() => {
    getSocialPushEnabled().then(setNotificationsEnabled).catch((error: unknown) => {
      console.warn('[Wattar] Failed to check notification settings:', error);
    });
  }, []);

  useEffect(() => {
    void supabase.rpc('get_my_host_outreach_preference').then(
      ({ data, error }) => {
        if (error) {
          console.warn('[Wattar] Failed to load host outreach preference:', error.message);
          return;
        }
        setHostOutreachOptOut(data === true);
      },
      (error: unknown) => {
        console.warn('[Wattar] Failed to load host outreach preference:', error);
      },
    );
  }, []);

  const updateMotionPreference = async (enabled: boolean) => {
    try {
      await setReduceMotion(enabled);
    } catch (error: unknown) {
      Alert.alert('تعذر حفظ الإعداد', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    }
  };

  const updateChatTextSize = async (size: ChatTextSize) => {
    try {
      await setChatTextSize(size);
    } catch (error: unknown) {
      Alert.alert('تعذر حفظ الإعداد', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    }
  };

  const updateNotifications = async (enabled: boolean) => {
    try {
      if (enabled) await enableSocialPushNotifications();
      else await disableSocialPushNotifications();
      setNotificationsEnabled(enabled);
    } catch (error: unknown) {
      Alert.alert('تعذر تحديث الإشعارات', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    }
  };

  const updateHostOutreach = async (enabled: boolean) => {
    try {
      const { error } = await supabase.rpc('set_my_host_outreach_preference', {
        p_opt_out: !enabled,
      });
      if (error) throw error;
      setHostOutreachOptOut(!enabled);
    } catch (error: unknown) {
      Alert.alert('تعذر تحديث الخصوصية', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    }
  };

  const handleSignOut = () => {
    Alert.alert('تسجيل الخروج', 'هل تريد تسجيل الخروج من حسابك؟', [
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

  const handleDeleteAccount = () => {
    Alert.alert(
      'حذف الحساب نهائيًا',
      'ستُزال بيانات الدخول والوسائط، ويُخفى ملفك ومحتواك عن المستخدمين. ستُحفظ سجلات المعاملات المالية الضرورية. لا يمكن التراجع عن هذا الإجراء.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف حسابي',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeletingAccount(true);
              try {
                await callFunction('delete-account', { confirmation: 'DELETE' });
                await signOut('local');
                router.replace('/(auth)/login');
              } catch (error: unknown) {
                Alert.alert(
                  'تعذر حذف الحساب',
                  error instanceof Error ? error.message : 'تحقق من اتصال الإنترنت وحاول مجددًا.',
                );
              } finally {
                setDeletingAccount(false);
              }
            })();
          },
        },
      ],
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
          <AppText variant="h1" style={styles.title}>الإعدادات</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Reveal index={0}>
            <Card padded style={styles.accountCard} gradient={gradients.hero}>
              <View style={styles.accountRow}>
                <View style={styles.accountIcon}><User size={22} color={colors.primary} /></View>
                <View style={styles.accountText}>
                  <AppText variant="title" color={colors.text}>{profile?.display_name || profile?.username || 'حسابي'}</AppText>
                  <AppText variant="caption" color={colors.textSecondary}>@{profile?.username || '—'}</AppText>
                </View>
              </View>
            </Card>
          </Reveal>

          <Reveal index={1}>
            <SectionHeader title="توثيق الحساب" accentColor={colors.teal} padded={false} />
            <AccountVerificationCard
              profileId={profile?.id}
              verifiedAt={profile?.gender_verified_at}
              onPress={() => router.push('/profile/verification')}
              style={styles.verificationCard}
            />
          </Reveal>

          <Reveal index={2}>
            <SectionHeader title="التخصيص" accentColor={colors.primary} padded={false} />
            <Card padded={false} style={styles.group}>
              <SettingToggle
                icon={Sparkles}
                label="تقليل الحركة"
                description="إيقاف الحركات الانتقالية لتجربة أهدأ"
                value={reduceMotion}
                onValueChange={updateMotionPreference}
                accessibilityLabel="تقليل الحركة"
              />
              <View style={styles.separator} />
              <SettingToggle
                icon={Bell}
                label="الإشعارات"
                description={
                  notificationsEnabled
                    ? 'مفعلة على هذا الجهاز. فعّلها أيضًا على الجهاز الذي تريد استقبال الإشعارات عليه.'
                    : 'فعّلها على جهاز كل حساب لاستقبال طلبات الصداقة والرسائل ودعوات الغرف.'
                }
                value={notificationsEnabled}
                onValueChange={updateNotifications}
                accessibilityLabel="إشعارات Wattar"
              />
              <View style={styles.separator} />
              <SettingRow
                icon={Bell}
                label="أنواع الإشعارات"
                value="تحكم"
                onPress={() => router.push('/notification-settings')}
              />
              <View style={styles.separator} />
              <SettingToggle
                icon={MessageCircle}
                label="رسائل المضيفات الافتتاحية"
                description={
                  hostOutreachOptOut === null
                    ? 'جارٍ تحميل تفضيلك...'
                    : hostOutreachOptOut
                      ? 'متوقفة. لن تبدأ المضيفات محادثات جديدة معك.'
                      : 'قد تصلك رسائل تعارف محدودة، ويمكنك تجاهلها أو حظر المرسل.'
                }
                value={hostOutreachOptOut === false}
                onValueChange={updateHostOutreach}
                disabled={hostOutreachOptOut === null}
                accessibilityLabel="رسائل المضيفات الافتتاحية"
              />
              <View style={styles.separator} />
              <View style={styles.fontSizeSection}>
                <View style={styles.sectionHead}>
                  <AppText variant="label" color={colors.text}>حجم نص المحادثة</AppText>
                  <AppText variant="micro" color={colors.textSecondary}>اختر ما يناسبك</AppText>
                </View>
                <View style={styles.sizeOptions}>
                  {([
                    ['small', 'صغير'],
                    ['medium', 'متوسط'],
                    ['large', 'كبير'],
                  ] as const).map(([size, label]) => (
                    <Pressable
                      key={size}
                      style={({ pressed }) => [styles.sizeOption,
                        chatTextSize === size && styles.sizeOptionActive, pressed && { opacity: 0.8 }]}
                      onPress={() => void updateChatTextSize(size)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: chatTextSize === size }}
                    >
                      <AppText
                        variant="label"
                        color={chatTextSize === size ? colors.inkTeal : colors.textSecondary}
                      >
                        {label}
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              </View>
            </Card>
          </Reveal>

          <Reveal index={3}>
            <SectionHeader title="الحساب والدعم" accentColor={colors.gold} padded={false} style={styles.sectionSpacing} />
            <Card padded={false} style={styles.group}>
              <SettingRow icon={Shield} label="إعدادات الخصوصية" value="إدارة" onPress={() => router.push('/privacy-settings')} />
              <View style={styles.separator} />
              <SettingRow icon={KeyRound} label="كلمة المرور" value="تغيير" onPress={() => router.push('/password')} />
              <View style={styles.separator} />
              <SettingRow icon={Smartphone} label="الأجهزة والجلسات" value="إدارة" onPress={() => router.push('/sessions')} />
              <View style={styles.separator} />
              <SettingRow icon={Shield} label="المستخدمون المحظورون" value="إدارة" onPress={() => router.push('/blocked-users')} />
              <View style={styles.separator} />
              <SettingRow icon={ShieldAlert} label="المخالفات والعقوبات" value="سجلي" onPress={() => router.push('/moderation')} />
              <View style={styles.separator} />
              <SettingRow icon={HelpCircle} label="المساعدة والدعم" value="تذاكري" onPress={() => router.push('/support')} />
            </Card>
          </Reveal>

          <Reveal index={4}>
            <Button
              label={deletingAccount ? 'جارٍ حذف الحساب...' : 'حذف الحساب نهائيًا'}
              onPress={handleDeleteAccount}
              disabled={deletingAccount}
              variant="danger"
              size="lg"
              fullWidth
              icon={<Trash2 size={18} color={colors.text} />}
              style={styles.deleteButton}
            />

            <Button
              label="تسجيل الخروج"
              onPress={handleSignOut}
              variant="ghost"
              size="lg"
              fullWidth
              icon={<LogOut size={18} color={colors.danger} />}
              style={styles.signOutButton}
            />

            <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.version}>
              Wattar · نسخة تجريبية {Constants.expoConfig?.version ?? '1.0.0'}
              {Constants.expoConfig?.android?.versionCode != null ? ` · بناء ${Constants.expoConfig.android.versionCode}` : ''}
            </AppText>
          </Reveal>
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

function SettingToggle({
  icon: Icon,
  label,
  description,
  value,
  onValueChange,
  disabled,
  accessibilityLabel,
}: {
  icon: typeof Globe;
  label: string;
  description: string;
  value: boolean;
  onValueChange: (v: boolean) => void | Promise<void>;
  disabled?: boolean;
  accessibilityLabel: string;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}><Icon size={18} color={colors.primary} /></View>
      <View style={styles.settingCopy}>
        <AppText variant="label" color={colors.text}>{label}</AppText>
        <AppText variant="caption" color={colors.textSecondary}>{description}</AppText>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: colors.border, true: colors.primary }}
        thumbColor={colors.text}
        accessibilityLabel={accessibilityLabel}
      />
    </View>
  );
}

function SettingRow({
  icon: Icon,
  label,
  value,
  onPress,
}: {
  icon: typeof Globe;
  label: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button">
      <View style={styles.rowIcon}><Icon size={18} color={colors.primary} /></View>
      <AppText variant="label" color={colors.text} style={styles.rowLabel}>{label}</AppText>
      <AppText variant="caption" color={colors.textSecondary} style={styles.rowValue} numberOfLines={1}>{value}</AppText>
      <ChevronLeft size={17} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  title: { flex: 1, textAlign: 'center' },
  content: { paddingBottom: space.xxxl },
  accountCard: { marginBottom: space.lg, borderRadius: radius.xl },
  verificationCard: { marginBottom: space.lg },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  accountIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  accountText: { flex: 1, alignItems: 'flex-end', gap: 2 },
  group: { marginBottom: space.lg, overflow: 'hidden' },
  row: { minHeight: 62, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs },
  separator: { height: 1, backgroundColor: colors.borderSoft, marginHorizontal: space.md },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  rowLabel: { flex: 1, flexShrink: 1, textAlign: 'right' },
  rowValue: { flexShrink: 0 },
  settingCopy: { flex: 1, flexShrink: 1, gap: 2, alignItems: 'flex-end' },
  fontSizeSection: { padding: space.md, gap: space.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  sizeOptions: { flexDirection: 'row', gap: space.sm },
  sizeOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  sizeOptionActive: { backgroundColor: colors.primary, borderColor: colors.primaryLight },
  sectionSpacing: { marginTop: space.sm },
  deleteButton: { marginTop: space.md },
  signOutButton: { marginTop: space.sm },
  version: { marginTop: space.lg },
});