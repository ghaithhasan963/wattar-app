import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, ScrollView, Share, StyleSheet, View, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import {
  ChevronLeft,
  LockKeyhole,
  Pencil,
  Sparkles,
} from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { NotificationBell } from '@/components/NotificationBell';
import { useEquippedFeatures } from '@/lib/useEquippedFeatures';
import { colors, fonts, gradients, motion, radius, shadow, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Card } from '@/components/ui/Card';
import { AmbientBackdrop, AppText, AccountVerificationCard, Icon3D, ResponsiveGrid, Reveal } from '@/components/ui';
import type { Icon3DName } from '@/components/ui';

interface SocialProgress {
  level: number;
  experience_points: number;
  follower_count: number;
  following_count: number;
  is_following: boolean;
}

interface LevelRewardPreview {
  title: string | null;
  badge: string | null;
  coin_reward: number;
  free_gift_id: string | null;
  free_gift_quantity: number | null;
  free_gift: {
    name_ar: string | null;
    name: string | null;
    icon_emoji: string | null;
    is_symbolic: boolean;
    is_active: boolean;
  } | null;
}

const ZODIAC_LABELS: Record<string, string> = {
  aries: 'الحمل', taurus: 'الثور', gemini: 'الجوزاء', cancer: 'السرطان',
  leo: 'الأسد', virgo: 'العذراء', libra: 'الميزان', scorpio: 'العقرب',
  sagittarius: 'القوس', capricorn: 'الجدي', aquarius: 'الدلو', pisces: 'الحوت',
};

export default function ProfileScreen() {
  const router = useRouter();
  const { profile, signOut, updateProfileVisibility } = useAuthStore();
  const equipped = useEquippedFeatures();
  const frameColor = equipped.frame?.colorA ?? null;
  const [progress, setProgress] = useState<SocialProgress | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [nextReward, setNextReward] = useState<LevelRewardPreview | null>(null);
  const [achievements, setAchievements] = useState<{ key: string; title: string; emoji: string; unlocked: boolean }[]>([]);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));
  const avatarGlow = useSharedValue(0);
  useEffect(() => {
    avatarGlow.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [avatarGlow]);
  const avatarGlowStyle = useAnimatedStyle(() => ({
    opacity: 0.32 + avatarGlow.value * 0.34,
    transform: [{ scale: 1 + avatarGlow.value * 0.08 }],
  }));

  const loadProgress = useCallback(async () => {
    if (!profile?.id) return;
    setProgressError(null);
    try {
      const { data, error } = await supabase.rpc('get_wattar_progress', {
        p_user_id: profile.id,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      setProgress(row && typeof row === 'object' ? row as SocialProgress : null);
    } catch (error: unknown) {
      setProgressError(error instanceof Error ? error.message : 'تعذر تحميل التقدم الاجتماعي.');
    }
  }, [profile?.id]);

  const navScale = useSharedValue(1);
  const navStyle = useAnimatedStyle(() => ({ transform: [{ scale: navScale.value }] }));

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  const handleShare = async () => {
    if (!profile?.referral_code) return;
    try {
      await Share.share({
        message: `انضم إلى Wattar معي! استخدم كود الإحالة: ${profile.referral_code}`,
      });
    } catch (error: unknown) {
      Alert.alert('تعذرت المشاركة', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    }
  };

  const handleSignOut = async () => {
    Alert.alert(
      'تسجيل الخروج',
      'هل تريد تسجيل الخروج من حسابك؟',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'خروج',
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut();
              router.replace('/(auth)/login');
            } catch (error: unknown) {
              Alert.alert('تعذر تسجيل الخروج', error instanceof Error ? error.message : 'حاول مرة أخرى.');
            }
          },
        },
      ],
    );
  };

  const toggleProfileVisibility = async () => {
    if (!profile || privacyBusy) return;
    const nextVisibility = profile.profile_visibility === 'friends' ? 'public' : 'friends';
    setPrivacyBusy(true);
    try {
      await updateProfileVisibility(nextVisibility);
    } catch (error: unknown) {
      Alert.alert('تعذر تحديث الخصوصية', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setPrivacyBusy(false);
    }
  };

  const level = Math.max(1, progress?.level ?? profile?.level ?? 1);
  const levelBadgeColor = level >= 50 ? colors.primary : level >= 25 ? colors.teal : level >= 10 ? colors.textSecondary : colors.gold;
  const experience = Math.max(0, progress?.experience_points ?? profile?.experience_points ?? 0);
  const levelStart = (level - 1) ** 2 * 100;
  const nextLevelAt = level ** 2 * 100;
  const levelProgress = Math.max(0, Math.min(1, (experience - levelStart) / (nextLevelAt - levelStart)));

  useEffect(() => {
    let cancelled = false;
    const nextLevel = level + 1;
    (async () => {
      const { data } = await supabase
        .from('level_rewards')
        .select('title,badge,coin_reward,free_gift_id,free_gift_quantity')
        .eq('level', nextLevel)
        .eq('is_active', true)
        .maybeSingle();
      if (cancelled) return;
      if (!data) {
        setNextReward(null);
        return;
      }
      let gift: LevelRewardPreview['free_gift'] = null;
      if (data.free_gift_id) {
        const { data: giftRow } = await supabase
          .from('gifts')
          .select('name_ar,name,icon_emoji,is_symbolic,is_active')
          .eq('id', data.free_gift_id)
          .maybeSingle();
        if (cancelled) return;
        gift = (giftRow as LevelRewardPreview['free_gift']) ?? null;
      }
      setNextReward({ ...(data as unknown as LevelRewardPreview), free_gift: gift });
    })().catch(() => {
      if (!cancelled) setNextReward(null);
    });
    return () => {
      cancelled = true;
    };
  }, [level]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.rpc('get_my_achievements');
      if (cancelled) return;
      const rows = (data as { key: string; title: string; emoji: string; unlocked: boolean }[] | null) ?? [];
      setAchievements(rows.map((row) => ({ key: row.key, title: row.title, emoji: row.emoji, unlocked: row.unlocked })));
    })().catch(() => {
      if (!cancelled) setAchievements([]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const unlockedAchievements = achievements.filter((item) => item.unlocked);

  const nextRewardParts = nextReward
    ? [
        nextReward.free_gift && nextReward.free_gift.is_symbolic && nextReward.free_gift.is_active
          ? `${nextReward.free_gift.icon_emoji ?? '🎁'} ${nextReward.free_gift.name_ar || nextReward.free_gift.name || 'هدية رمزية'}${
              Number(nextReward.free_gift_quantity ?? 1) > 1 ? ` ×${nextReward.free_gift_quantity}` : ''
            }`
          : null,
        Number(nextReward.coin_reward ?? 0) > 0 ? `${Number(nextReward.coin_reward).toLocaleString()} Coin` : null,
        nextReward.title ? `لقب «${nextReward.title}»` : null,
        nextReward.badge ? `شارة «${nextReward.badge}»` : null,
      ].filter(Boolean)
    : [];
  const displayName = profile?.display_name || profile?.username || 'مستخدم Wattar';
  const isPrivate = profile?.profile_visibility === 'friends';
  const giftsSent = Number(profile?.total_gifts_sent ?? 0);
  const giftsReceived = Number(profile?.total_gifts_received ?? 0);

  return (
    <Screen style={styles.screen}>
      <AmbientBackdrop intensity={0.85} />
      <Animated.ScrollView
        style={entranceStyle}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient colors={gradients.bar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.navBar}>
          <View style={styles.topBarCopy}>
            <AppText variant="h1" align="right" numberOfLines={1}>ملفي الشخصي</AppText>
            <AppText variant="caption" color={colors.textSecondary} align="right" numberOfLines={1}>هويتك ومكانتك داخل Wattar</AppText>
            <View style={styles.headerAccent} />
          </View>
          <View style={styles.topActions}>
            <NotificationBell />
            <Pressable style={styles.settingsButton} onPress={() => router.push('/settings')} onPressIn={() => { navScale.value = withSpring(0.9, motion.spring); }} onPressOut={() => { navScale.value = withSpring(1, motion.spring); }} accessibilityRole="button" accessibilityLabel="الإعدادات">
              <Animated.View style={navStyle}>
                <Icon3D name="sliders" size={21} />
              </Animated.View>
            </Pressable>
          </View>
        </LinearGradient>

        <Reveal index={0}>
          <Card padded style={styles.profileCard} glowColor={colors.primaryGlow} borderColor={colors.goldLine} gradient={gradients.cardGlow}>
            <View style={styles.profileInner}>
            <View style={styles.profileGlow} />
            <View style={styles.profileGlowGold} />
            <LinearGradient colors={gradients.hero} style={styles.cardCover} pointerEvents="none" />
            <View style={styles.waveRow} pointerEvents="none">
              {[5, 10, 7, 13, 6, 11, 5, 9, 14, 6, 10, 5].map((h, i) => (
                <View key={i} style={[styles.waveBar, { height: h, opacity: 0.18 + (i % 3) * 0.09 }]} />
              ))}
            </View>
            <View style={styles.profileTopRow}>
              <View style={styles.visibilityPill}>
                {isPrivate ? <LockKeyhole size={11} color={colors.gold} /> : <Icon3D name="users" size={13} />}
                <AppText variant="micro" color={isPrivate ? colors.gold : colors.teal}>{isPrivate ? 'خاص بالأصدقاء' : 'ملف عام'}</AppText>
              </View>
              <Pressable style={styles.editChip} onPress={() => router.push('/profile/edit')} accessibilityRole="button">
                <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <Pencil size={13} color={colors.text} />
                <AppText variant="micro" color={colors.text}>تعديل</AppText>
              </Pressable>
            </View>

            <View style={[styles.avatarOuter, frameColor ? { borderColor: frameColor, shadowColor: frameColor } : null]}>
              <Animated.View style={[styles.avatarGlow, avatarGlowStyle]} pointerEvents="none" />
              <View style={styles.avatarCrown}><Icon3D name="crown" size={26} /></View>
              <View style={styles.avatar}>
                {profile?.avatar_url ? (
                  <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
                ) : (
                  <Icon3D name="user" size={38} />
                )}
              </View>
              <View style={[styles.levelBadge, { backgroundColor: levelBadgeColor }]}>
                <Icon3D name="star" size={16} />
              </View>
            </View>
            {equipped.frame ? (
              <View style={styles.frameBadge}>
                <AppText variant="micro" color={colors.text}>{equipped.frame.emoji} {equipped.frame.name_ar}</AppText>
              </View>
            ) : null}

            <View style={styles.nameRow}>
              <AppText variant="h2" align="center" style={styles.displayName}>{displayName}</AppText>
              {profile?.gender_verified_at ? <Icon3D name="verified" size={18} /> : null}
            </View>
            <AppText variant="caption" color={colors.textSecondary} align="center">@{profile?.username}</AppText>
            {profile?.bio ? <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.bio}>{profile.bio}</AppText> : null}

            <View style={styles.chipsRow}>
              <Pressable style={[styles.chip, styles.chipGold]} onPress={() => router.push('/profile/edit')} accessibilityRole="button">
                <Icon3D name="star" size={14} />
                <AppText variant="micro" color={colors.text}>المستوى {level}</AppText>
              </Pressable>
              {profile?.gender ? (
                <View style={[styles.chip, styles.chipTeal]}>
                  <Icon3D name="user" size={14} />
                  <AppText variant="micro" color={colors.text}>
                    {profile.gender === 'female' ? 'أنثى' : profile.gender === 'male' ? 'ذكر' : 'آخر'}
                  </AppText>
                </View>
              ) : null}
              {profile?.zodiac_sign ? (
              <View style={[styles.chip, styles.chipNeutral]}>
                  <Sparkles size={11} color={colors.gold} />
                  <AppText variant="micro" color={colors.text}>{ZODIAC_LABELS[profile.zodiac_sign] ?? profile.zodiac_sign}</AppText>
                </View>
              ) : null}
              <Pressable style={[styles.chip, styles.chipInteractive]} onPress={toggleProfileVisibility} disabled={privacyBusy} accessibilityRole="button">
                <LockKeyhole size={11} color={colors.gold} />
                <AppText variant="micro" color={colors.text}>{privacyBusy ? 'جارٍ الحفظ…' : isPrivate ? 'أصدقاء فقط' : 'ملف عام'}</AppText>
              </Pressable>
            </View>
            </View>
          </Card>
        </Reveal>

        <Reveal index={1}>
          <AccountVerificationCard
            profileId={profile?.id}
            verifiedAt={profile?.gender_verified_at}
            onPress={() => router.push('/profile/verification')}
            style={styles.verificationCard}
          />
        </Reveal>

        <Reveal index={2}>
          <Card padded={false} style={styles.statsCardWrap}>
            <View style={styles.statsRow}>
              <Pressable style={styles.statCard} onPress={() => router.push('/(tabs)/friends')} accessibilityRole="button">
                <Icon3D name="users" size={21} />
                <AppText variant="h2" align="center" numberOfLines={1} adjustsFontSizeToFit>{(progress?.follower_count ?? 0).toLocaleString()}</AppText>
                <AppText variant="micro" color={colors.textSecondary} align="center" numberOfLines={1}>متابعون</AppText>
              </Pressable>
              <Pressable style={styles.statCard} onPress={() => router.push('/(tabs)/friends')} accessibilityRole="button">
                <Icon3D name="userPlus" size={21} />
                <AppText variant="h2" align="center" numberOfLines={1} adjustsFontSizeToFit>{(progress?.following_count ?? 0).toLocaleString()}</AppText>
                <AppText variant="micro" color={colors.textSecondary} align="center" numberOfLines={1}>أتابع</AppText>
              </Pressable>
              <View style={styles.statCard}>
                <Icon3D name="gift" size={21} />
                <AppText variant="h2" color={colors.gold} align="center" numberOfLines={1} adjustsFontSizeToFit>{giftsSent.toLocaleString()}</AppText>
                <AppText variant="micro" color={colors.textSecondary} align="center" numberOfLines={1}>هدايا أرسلت</AppText>
              </View>
              <View style={styles.statCard}>
                <Icon3D name="heart" size={21} />
                <AppText variant="h2" color={colors.teal} align="center" numberOfLines={1} adjustsFontSizeToFit>{giftsReceived.toLocaleString()}</AppText>
                <AppText variant="micro" color={colors.textSecondary} align="center" numberOfLines={1}>هدايا وصلت</AppText>
              </View>
            </View>
          </Card>
        </Reveal>

        <Reveal index={3}>
          <Card padded style={styles.levelCard} glowColor={colors.goldGlow} borderColor={colors.goldLine} gradient={gradients.heroWarm}>
            <View style={styles.levelTop}>
              <View style={styles.levelIcon}><Sparkles size={17} color={colors.gold} /></View>
              <View style={styles.levelCopy}>
                <AppText variant="label" color={colors.gold} align="right">التقدم إلى المستوى {level + 1}</AppText>
                <AppText variant="micro" color={colors.textSecondary} align="right">المستويات تُكتسب بالنشاط والمشاركة ولا تُشترى</AppText>
              </View>
              <AppText variant="micro" color={colors.text}>{experience.toLocaleString()} XP</AppText>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(levelProgress * 100)}%` }]} />
            </View>
            <AppText variant="micro" color={colors.textSecondary} align="right" style={styles.nextLevelText}>
              {Math.max(0, nextLevelAt - experience).toLocaleString()} XP متبقية للمستوى التالي
            </AppText>
            {nextRewardParts.length ? (
              <View style={styles.levelReward}>
                <Icon3D name="gift" size={16} />
                <AppText variant="micro" color={colors.gold} align="right" style={styles.levelRewardText}>
                  مكافأة المستوى {level + 1}: {nextRewardParts.join(' · ')}
                </AppText>
              </View>
            ) : null}
            {progressError ? <AppText variant="micro" color={colors.danger} align="right" style={styles.progressError}>{progressError}</AppText> : null}
          </Card>
        </Reveal>

        <Reveal index={4}>
          <Pressable style={styles.achievementsCard} onPress={() => router.push('/achievements')} accessibilityRole="button">
            <View style={styles.achievementsIcon}><Icon3D name="trophy" size={20} /></View>
            <View style={styles.achievementsCopy}>
              <AppText variant="label" color={colors.text} align="right">الإنجازات</AppText>
              <AppText variant="micro" color={colors.textSecondary} align="right">
                {achievements.length
                  ? `${unlockedAchievements.length} من ${achievements.length} إنجاز مفتوح`
                  : 'اكتشف إنجازاتك من نشاطك في Wattar'}
              </AppText>
              {unlockedAchievements.length ? (
                <View style={styles.achievementsEmojis}>
                  {unlockedAchievements.slice(0, 5).map((item) => (
                    <View key={item.key} style={styles.achievementEmojiChip}>
                      <AppText variant="caption">{item.emoji}</AppText>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
            <ChevronLeft size={17} color={colors.textSecondary} />
          </Pressable>
        </Reveal>

        <Reveal index={5}>
          <Card padded style={styles.walletCard} glowColor={colors.tealGlow}>
            <View style={styles.walletHeading}>
              <AppText variant="label" color={colors.text}>أرصدتي</AppText>
              <Pressable onPress={() => router.push('/(tabs)/wallet')} style={styles.walletLink}>
                <AppText variant="micro" color={colors.gold}>فتح المحفظة</AppText>
                <ChevronLeft size={15} color={colors.gold} />
              </Pressable>
            </View>
            <View style={styles.balanceRow}>
              <View style={styles.balanceItem}>
                <View style={styles.coinsIcon}><Icon3D name="coins" size={20} /></View>
                <View style={styles.balanceTextWrap}>
                  <AppText variant="label" color={colors.text}>{Number(profile?.balance_gold ?? 0).toLocaleString()}</AppText>
                  <AppText variant="micro" color={colors.textSecondary}>Coin للاستخدام داخل التطبيق</AppText>
                </View>
              </View>
              <View style={styles.balanceItem}>
                <View style={styles.gemsIcon}><Icon3D name="gem" size={19} /></View>
                <View style={styles.balanceTextWrap}>
                  <AppText variant="label" color={colors.text}>{Number(profile?.balance_diamond ?? 0).toLocaleString()}</AppText>
                  <AppText variant="micro" color={colors.textSecondary}>Diamond قابل للتحويل أو السحب</AppText>
                </View>
              </View>
            </View>
            <View style={styles.walletActions}>
              <Pressable style={styles.walletAction} onPress={() => router.push('/(tabs)/wallet')}>
                <Icon3D name="topup" size={19} />
                <AppText variant="micro" color={colors.text}>شحن</AppText>
              </Pressable>
              <Pressable style={styles.walletAction} onPress={() => router.push('/(tabs)/wallet')}>
                <Icon3D name="withdraw" size={19} />
                <AppText variant="micro" color={colors.text}>سحب</AppText>
              </Pressable>
              <Pressable style={styles.walletAction} onPress={() => router.push('/(tabs)/wallet')}>
                <Icon3D name="history" size={19} />
                <AppText variant="micro" color={colors.text}>السجل</AppText>
              </Pressable>
            </View>
          </Card>
        </Reveal>

        <Reveal index={6}>
          <ResponsiveGrid minColumnWidth={132} gap={space.sm} maxColumns={3} style={styles.quickGrid}>
            <QuickAction icon="files" label="ملفي والمنشورات" color={colors.primary} onPress={() => profile?.id && router.push(`/user/${profile.id}`)} />
            <QuickAction icon="personAdd" label="التقديم كمضيف" color={colors.gold} onPress={() => router.push('/host-application')} />
            <QuickAction icon="shield" label={isPrivate ? 'الملف للأصدقاء' : 'الملف عام'} color={colors.teal} onPress={toggleProfileVisibility} />
            <QuickAction icon="crown" label="عضوية VIP" color={colors.gold} onPress={() => router.push('/membership')} />
            <QuickAction icon="shield" label="حمايات الغرف" color={colors.teal} onPress={() => router.push('/protection')} />
            <QuickAction icon="heart" label="سلسلة الولاء" color={colors.gold} onPress={() => router.push('/loyalty')} />
          </ResponsiveGrid>
        </Reveal>

        {profile?.referral_code ? (
          <Reveal index={7}>
            <Pressable style={styles.referralCard} onPress={handleShare} accessibilityRole="button">
              <View style={styles.referralIcon}><Icon3D name="personAdd" size={19} /></View>
              <View style={styles.referralCopy}>
                <AppText variant="micro" color={colors.textSecondary} align="right">كود الدعوة الخاص بك</AppText>
                <AppText variant="h2" color={colors.gold} align="right" style={styles.referralCode}>{profile.referral_code}</AppText>
              </View>
              <View style={styles.referralShare}><AppText variant="micro" color={colors.gold}>مشاركة</AppText></View>
            </Pressable>
          </Reveal>
        ) : null}

        <Reveal index={8}>
          <MenuSection title="الحساب والأمان">
            <MenuItem icon="sliders" label="إعدادات الحساب" hint="التفضيلات والإشعارات" onPress={() => router.push('/settings')} />
            <MenuItem icon="shield" label="الخصوصية" hint={isPrivate ? 'الأصدقاء فقط' : 'عام'} onPress={() => router.push('/privacy-settings')} />
            <MenuItem icon="shield" label="المستخدمون المحظورون" onPress={() => router.push('/blocked-users')} />
          </MenuSection>
        </Reveal>

        <Reveal index={9}>
          <MenuSection title="المجتمع">
            <MenuItem icon="users" label="الأصدقاء والمتابعة" onPress={() => router.push('/(tabs)/friends')} />
            <MenuItem icon="history" label="المحفظة وسجل المعاملات" onPress={() => router.push('/(tabs)/wallet')} />
            <MenuItem icon="headset" label="الدعم والمساعدة" onPress={() => router.push('/support')} />
          </MenuSection>
        </Reveal>

        <Pressable style={styles.signOutButton} onPress={handleSignOut} accessibilityRole="button">
          <Icon3D name="logout" size={20} />
          <AppText variant="label" color={colors.danger}>تسجيل الخروج</AppText>
        </Pressable>
        <AppText variant="micro" color={colors.textSecondary} align="center" style={styles.version}>Wattar · مجتمع الصوت</AppText>
      </Animated.ScrollView>
    </Screen>
  );
}

function QuickAction({
  icon,
  label,
  color,
  onPress,
}: {
  icon: Icon3DName;
  label: string;
  color: string;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const pressedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => { scale.value = withSpring(0.96, motion.spring); }}
      onPressOut={() => { scale.value = withSpring(1, motion.spring); }}
      accessibilityRole="button"
    >
      <Animated.View style={[styles.quickCard, pressedStyle]}>
        <View style={[styles.quickIcon, { backgroundColor: `${color}1F` }]}>
          <Icon3D name={icon} size={21} />
        </View>
        <AppText variant="micro" color={colors.text} align="right" style={styles.quickLabel} numberOfLines={2}>{label}</AppText>
      </Animated.View>
    </Pressable>
  );
}

function MenuSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.menuSection}>
      <AppText variant="micro" color={colors.textSecondary} align="right" style={styles.menuSectionTitle}>{title}</AppText>
      <Card padded={false} style={styles.menuCard}>{children}</Card>
    </View>
  );
}

function MenuItem({
  icon,
  label,
  hint,
  onPress,
}: {
  icon: Icon3DName;
  label: string;
  hint?: string;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const pressedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => { scale.value = withSpring(0.985, motion.spring); }}
      onPressOut={() => { scale.value = withSpring(1, motion.spring); }}
      accessibilityRole="button"
    >
      <Animated.View style={[styles.menuItem, pressedStyle]}>
        <View style={styles.menuIcon}><Icon3D name={icon} size={20} /></View>
        <View style={styles.menuCopy}>
          <AppText variant="caption" color={colors.text} align="right">{label}</AppText>
          {hint ? <AppText variant="micro" color={colors.textSecondary} align="right">{hint}</AppText> : null}
        </View>
        <ChevronLeft size={17} color={colors.gold} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: 112 },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginBottom: space.md, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.borderLight, shadowColor: colors.shadowInk, shadowOpacity: 0.35, shadowRadius: 14, elevation: 6 },
  topBarCopy: { flex: 1, minWidth: 0 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 0 },
  settingsButton: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primaryGlow, shadowColor: colors.primary, shadowOpacity: 0.28, shadowRadius: 10, elevation: 4 },
  headerAccent: { width: 34, height: 3, borderRadius: 2, backgroundColor: colors.gold, marginTop: 6, marginRight: 2, shadowColor: colors.gold, shadowOpacity: 0.6, shadowRadius: 6 },
  profileCard: { width: '100%', overflow: 'hidden' },
  profileInner: { width: '100%', alignItems: 'center' },
  profileGlow: { position: 'absolute', top: -95, width: 270, height: 170, borderRadius: 110, backgroundColor: colors.primaryHaze, opacity: 0.9 },
  profileGlowGold: { position: 'absolute', bottom: -110, left: -40, width: 220, height: 160, borderRadius: 110, backgroundColor: colors.goldHaze },
  cardCover: { position: 'absolute', top: 0, left: 0, right: 0, height: 150 },
  waveRow: { position: 'absolute', top: 28, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  waveBar: { width: 2, borderRadius: 2, backgroundColor: colors.gold },
  profileTopRow: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  visibilityPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: space.sm, paddingVertical: 5, borderRadius: 20, backgroundColor: colors.surfaceGlass, borderWidth: 1, borderColor: colors.borderSoft },
  editChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: space.md, paddingVertical: 7, borderRadius: 20, overflow: 'hidden', shadowColor: colors.primary, shadowOpacity: 0.4, shadowRadius: 10 },
  avatarOuter: { width: 96, height: 96, borderRadius: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.gold, backgroundColor: colors.goldSoft, marginTop: 28, shadowColor: colors.gold, shadowOpacity: 0.4, shadowRadius: 18, elevation: 8 },
  frameBadge: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  avatarGlow: { position: 'absolute', width: 118, height: 118, borderRadius: 59, backgroundColor: colors.primaryGlow },
  avatarCrown: { position: 'absolute', top: -26, zIndex: 5 },
  avatar: { width: 84, height: 84, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted, overflow: 'hidden', borderWidth: 2, borderColor: colors.goldEdge },
  avatarImage: { width: '100%', height: '100%' },
  levelBadge: { position: 'absolute', bottom: -3, right: -3, width: 26, height: 26, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.surface },
  nameRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: space.md },
  displayName: {},
  bio: { lineHeight: 19, marginTop: space.sm, maxWidth: 290 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm, marginTop: space.md },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: space.md, paddingVertical: 7, borderRadius: 20, backgroundColor: colors.surfaceGlass, borderWidth: 1, borderColor: colors.borderSoft },
  chipGold: { borderColor: colors.goldLine, backgroundColor: colors.goldSoft },
  chipTeal: { borderColor: colors.tealLine, backgroundColor: colors.tealSoft },
  chipNeutral: { borderColor: colors.primaryGlow, backgroundColor: colors.primarySoft },
  chipInteractive: { backgroundColor: colors.goldSoft, borderColor: colors.goldLine },
  chipVerified: { backgroundColor: colors.tealSoft, borderColor: colors.tealLine },
  statsCardWrap: { marginTop: space.md },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: space.sm, paddingHorizontal: space.xs },
  statCard: { width: '50%', alignItems: 'center', gap: 5, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSoft },
  statDivider: { width: 1, height: 28, backgroundColor: colors.borderSoft },
  levelCard: { marginTop: space.md },
  levelTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  levelIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.goldLine, shadowColor: colors.gold, shadowOpacity: 0.25, shadowRadius: 8 },
  levelCopy: { flex: 1, gap: 2 },
  progressTrack: { height: 9, overflow: 'hidden', borderRadius: 8, backgroundColor: colors.surfaceMuted, marginTop: space.md, borderWidth: 1, borderColor: colors.borderSoft },
  progressFill: { height: '100%', borderRadius: 8, backgroundColor: colors.gold, shadowColor: colors.gold, shadowOpacity: 0.8, shadowRadius: 10 },
  nextLevelText: { marginTop: space.sm },
  levelReward: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.sm, paddingVertical: 7, paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: colors.goldSoft },
  levelRewardText: { flex: 1, lineHeight: 16 },
  progressError: { marginTop: space.sm },
  achievementsCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surfaceGlass, borderWidth: 1, borderColor: colors.goldLine, ...shadow.card },
  achievementsIcon: { width: 38, height: 38, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft, borderWidth: 1, borderColor: colors.goldLine },
  achievementsCopy: { flex: 1, gap: 3 },
  achievementsEmojis: { flexDirection: 'row', gap: 5, marginTop: 3 },
  achievementEmojiChip: { width: 26, height: 26, borderRadius: radius.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldHaze },
  walletCard: { marginTop: space.md },
  walletHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  walletLink: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  balanceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.md },
  balanceItem: { flexGrow: 1, flexBasis: '46%', flexDirection: 'row', alignItems: 'center', gap: space.sm },
  balanceTextWrap: { flex: 1 },
  coinsIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft },
  gemsIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tealSoft },
  balanceDivider: { width: 1, height: 32, backgroundColor: colors.borderSoft, marginHorizontal: space.sm },
  walletActions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  walletAction: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, minHeight: 44, borderRadius: 12, backgroundColor: colors.surfaceGlass, borderWidth: 1, borderColor: colors.borderStrong },
  verificationCard: { marginTop: space.md },
  quickGrid: { marginTop: space.md },
  quickCard: { width: '100%', minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, borderRadius: 16, backgroundColor: colors.surfaceGlass, borderWidth: 1, borderColor: colors.borderStrong, ...shadow.card },
  quickIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { flex: 1 },
  referralCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md, padding: space.md, borderRadius: 18, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.goldLine },
  referralIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft },
  referralCopy: { flex: 1, gap: 2 },
  referralCode: { letterSpacing: 1.5 },
  referralShare: { paddingHorizontal: space.md, paddingVertical: 7, borderRadius: 10, backgroundColor: colors.goldSoft },
  menuSection: { marginTop: space.lg },
  menuSectionTitle: { marginBottom: space.sm, paddingHorizontal: 4 },
  menuCard: { paddingHorizontal: space.md },
  menuItem: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSoft },
  menuIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceGlass, borderWidth: 1, borderColor: colors.goldLine },
  menuCopy: { flex: 1, gap: 2 },
  signOutButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: 48, marginTop: space.lg, borderRadius: 14, backgroundColor: colors.dangerSoft, borderWidth: 1, borderColor: colors.dangerLine, shadowColor: colors.danger, shadowOpacity: 0.2, shadowRadius: 10 },
  version: { marginTop: space.md },
});
