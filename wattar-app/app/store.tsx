import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ActivityIndicator, Image, ScrollView, StyleSheet, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, Coins, Gift, Sparkles, X } from 'lucide-react-native';
import { callFunction, supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { useGridColumns } from '@/lib/useGridColumns';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { GiftEffectOverlay, GiftEffectPayload } from '@/components/GiftEffectOverlay';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Controls';
import { AppText, Avatar, EmptyState, GlowBadge, IconButton, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

interface GiftItem {
  id: string;
  name: string;
  name_ar: string | null;
  icon_url: string;
  icon_emoji: string;
  animation_url: string | null;
  sound_url: string | null;
  effect_key: string | null;
  display_duration_ms: number;
  gift_type: string;
  rarity: string;
  category: string | null;
  is_premium: boolean;
  recipient_diamond_ratio: number;
  base_price: number;
  price: number;
  discount_percent: number;
  campaign: string | null;
  daily_limit_per_user: number | null;
  stock_remaining: number | null;
  available: boolean;
  unavailable_reason: string | null;
}

interface FollowedUser {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface GiftSendResult {
  gift_transaction?: { id?: string };
  sent_coins?: number;
  gift_name?: string;
}

const rarityLabels: Record<string, string> = {
  common: 'شائعة',
  uncommon: 'غير شائعة',
  rare: 'نادرة',
  epic: 'ملحمية',
  legendary: 'أسطورية',
};

const typeLabels: Record<string, string> = {
  normal: 'عادية',
  animated: 'متحركة',
  entry: 'دخول',
  huge: 'ضخمة',
  seasonal: 'موسمية',
  rare: 'نادرة',
  collective: 'جماعية',
  occasion: 'مناسبات',
};

const rarityColors: Record<string, string> = {
  common: colors.textSecondary,
  uncommon: colors.success,
  rare: colors.primaryLight,
  epic: colors.primary,
  legendary: colors.gold,
};

export default function StoreScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { profile, loadProfile } = useAuthStore();
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  const [following, setFollowing] = useState<FollowedUser[]>([]);
  const [selectedGift, setSelectedGift] = useState<GiftItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [effect, setEffect] = useState<GiftEffectPayload | null>(null);
  const sendAttempt = useRef<{ fingerprint: string; key: string } | null>(null);

  // Entrance animation
  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);

  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 16 }],
  }));

  const loadStore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [storeResult, followingResult] = await Promise.all([
        supabase.rpc('get_public_gift_store'),
        supabase.rpc('list_my_following'),
      ]);
      if (storeResult.error) throw storeResult.error;
      if (followingResult.error) throw followingResult.error;
      setGifts(((storeResult.data ?? []) as GiftItem[]).map((gift) => ({
        ...gift,
        price: Number(gift.price),
        base_price: Number(gift.base_price),
        discount_percent: Number(gift.discount_percent),
        display_duration_ms: Number(gift.display_duration_ms ?? 4000),
        available: Boolean(gift.available),
      })));
      setFollowing((followingResult.data ?? []) as FollowedUser[]);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل المتجر.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStore();
  }, [loadStore]);

  const balance = profile?.balance_gold ?? 0;

  const gap = space.md;
  const columns = useGridColumns({ minColumnWidth: 140, gap, maxColumns: 2 });
  const cardWidth = (width - space.lg * 2 - gap * (columns - 1)) / columns;

  const categories = useMemo(() => {
    const unique = Array.from(new Set(gifts.map((gift) => gift.category).filter((value): value is string => !!value)));
    return unique.sort((a, b) => a.localeCompare(b));
  }, [gifts]);

  const visibleGifts = useMemo(
    () => (category ? gifts.filter((gift) => gift.category === category) : gifts),
    [gifts, category],
  );

  const activeCampaign = useMemo(
    () => gifts.find((gift) => gift.campaign && gift.discount_percent > 0) ?? null,
    [gifts],
  );

  const clearEffect = useCallback(() => setEffect(null), []);

  const sendGift = async (recipient: FollowedUser) => {
    if (!selectedGift || busyUser) return;
    const giftSnapshot = selectedGift;
    setBusyUser(recipient.user_id);
    try {
      const fingerprint = `${recipient.user_id}:${giftSnapshot.id}:gold`;
      if (sendAttempt.current?.fingerprint !== fingerprint) {
        sendAttempt.current = {
          fingerprint,
          key: `gift-store-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`,
        };
      }
      const idempotencyKey = sendAttempt.current.key;
      const giftResult = await callFunction<GiftSendResult>('gift-send', {
        to_user_id: recipient.user_id,
        gift_id: giftSnapshot.id,
        quantity: 1,
        funding_currency: 'gold',
      }, idempotencyKey);
      sendAttempt.current = null;
      const sentGiftName = giftSnapshot.name_ar || giftSnapshot.name;
      setSelectedGift(null);
      setEffect({
        giftId: giftSnapshot.id,
        name: sentGiftName,
        emoji: giftSnapshot.icon_emoji || '🎁',
        iconUrl: giftSnapshot.icon_url ?? '',
        animationUrl: giftSnapshot.animation_url ?? null,
        soundUrl: giftSnapshot.sound_url ?? null,
        effectKey: giftSnapshot.effect_key ?? null,
        durationMs: Math.min(Math.max(giftSnapshot.display_duration_ms, 1000), 30000),
        giftType: giftSnapshot.gift_type ?? 'normal',
        rarity: giftSnapshot.rarity ?? 'common',
        price: Number(giftResult.sent_coins ?? giftSnapshot.price),
        senderName: profile?.display_name || profile?.username || 'أنت',
        receiverName: recipient.display_name || recipient.username,
      });
      try {
        await loadProfile();
      } catch (refreshError: unknown) {
        console.warn('[Wattar] Gift sent but wallet refresh failed:', refreshError);
        Alert.alert('تم إرسال الهدية', 'أُرسلت الهدية، لكن تعذر تحديث الأرصدة الآن. اسحب الشاشة للتحديث.');
      }
    } catch (caught: unknown) {
      Alert.alert('تعذر إرسال الهدية', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setBusyUser(null);
    }
  };

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <AppText variant="h2" style={styles.headerTitle}>متجر الهدايا</AppText>
          <View style={styles.headerSpacer} />
        </View>

        <Reveal index={0}>
          <Card padded style={styles.heroCard} gradient={gradients.hero} glowColor={colors.goldGlow}>
            <View style={styles.heroContent}>
              <GlowBadge label="متجر الهدايا" color={colors.gold} />
              <View style={styles.heroIcon}><Gift size={24} color={colors.gold} /></View>
              <AppText variant="h2" color={colors.text} style={styles.heroTitle}>اختَر هدية وشاركها</AppText>
              <AppText variant="caption" color={colors.textSecondary} style={styles.heroCopy}>
                اختر هديتك وأرسلها لمن تتابعه.
              </AppText>
            </View>
          </Card>
        </Reveal>

        <Reveal index={1}>
          <Card padded style={styles.walletCard} gradient={gradients.gold}>
            <View style={styles.walletHeader}>
              <View style={styles.currencyCopy}>
                <AppText variant="label" color={colors.inkGold}>رصيد Coin</AppText>
                <AppText variant="numeric" color={colors.inkGold}>{balance.toLocaleString()}</AppText>
              </View>
              <CurrencyIcon currency="coin" size={44} />
            </View>
            <AppText variant="caption" color={colors.inkGold} style={styles.walletNote}>
              Coin للاستخدام داخل Wattar.
            </AppText>
          </Card>
        </Reveal>

        {error ? (
          <Reveal index={2}>
            <Card padded style={styles.errorCard}>
              <AppText variant="body" color={colors.danger} align="center">{error}</AppText>
              <Button label="إعادة المحاولة" onPress={() => void loadStore()} variant="ghost" size="sm" style={styles.retryButton} />
            </Card>
          </Reveal>
        ) : null}

        {activeCampaign ? (
          <Reveal index={3}>
            <Card padded style={styles.campaignCard}>
              <View style={styles.campaignContent}>
                <Sparkles size={18} color={colors.gold} />
                <AppText variant="body" color={colors.gold} numberOfLines={2} style={styles.campaignText}>
                  {activeCampaign.campaign} — خصم {activeCampaign.discount_percent}% على الهدايا المشاركة
                </AppText>
              </View>
            </Card>
          </Reveal>
        ) : null}

        <Reveal index={4}>
          <SectionHeader
            title="الهدايا المتاحة"
            caption="السعر يظهر لكل هدية ويُخصم عند الإرسال"
            accentColor={colors.gold}
            padded={false}
          />
        </Reveal>

        {categories.length > 1 ? (
          <Reveal index={5}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="الكل" selected={category === null} onPress={() => setCategory(null)} />
              {categories.map((item) => (
                <Chip key={item} label={item} selected={category === item} onPress={() => setCategory(item)} />
              ))}
            </ScrollView>
          </Reveal>
        ) : null}

        {loading ? (
          <Reveal index={6}>
            <View style={styles.grid}>
              {[...Array(6)].map((_, i) => (
                <Card key={i} padded style={[styles.giftCardSkeleton, { width: cardWidth }]}>
                  <Skeleton width={66} height={66} borderRadius={radius.lg} style={styles.skeletonArt} />
                  <Skeleton width="80%" height={12} borderRadius={radius.xs} style={styles.skeletonLine} />
                  <Skeleton width="60%" height={10} borderRadius={radius.xs} style={styles.skeletonLine} />
                  <Skeleton width="40%" height={10} borderRadius={radius.xs} style={styles.skeletonLine} />
                </Card>
              ))}
            </View>
          </Reveal>
        ) : visibleGifts.length === 0 && !error ? (
          <Reveal index={6}>
            <Card padded style={styles.emptyCard}>
              <EmptyState
                icon={<Gift size={28} color={colors.gold} />}
                title="لا توجد هدايا نشطة الآن"
                caption="قد تكون جميع الهدايا مخفية أو غير متاحة حالياً."
              />
            </Card>
          </Reveal>
        ) : (
          <Reveal index={6}>
            <View style={styles.grid}>
              {visibleGifts.map((gift, index) => (
                <Reveal key={gift.id} index={index % 6} style={{ width: cardWidth }}>
                  <GiftCard
                    gift={gift}
                    width={cardWidth}
                    balance={balance}
                    onPress={() => setSelectedGift(gift)}
                    disabled={!gift.available || balance < gift.price}
                  />
                </Reveal>
              ))}
            </View>
          </Reveal>
        )}
        </ScrollView>
      </Animated.View>

      {selectedGift ? (
        <GiftRecipientModal
          gift={selectedGift}
          following={following}
          busyUser={busyUser}
          onClose={() => setSelectedGift(null)}
          onSend={sendGift}
        />
      ) : null}

      <GiftEffectOverlay effect={effect} onDone={clearEffect} />
    </Screen>
  );
}

// ============================================================
// Gift Card Component
// ============================================================
function GiftCard({
  gift,
  width,
  balance,
  onPress,
  disabled,
}: {
  gift: GiftItem;
  width: number;
  balance: number;
  onPress: () => void;
  disabled: boolean;
}) {
  const canAfford = balance >= gift.price;
  const sendable = gift.available && canAfford;
  const remoteIcon = /^https:\/\//i.test(gift.icon_url) ? gift.icon_url : null;
  const tint = rarityColors[gift.rarity] ?? rarityColors.common;

  return (
    <Card
      padded
      onPress={sendable ? onPress : undefined}
      accessibilityLabel={gift.name_ar || gift.name}
      glowColor={sendable ? tint : undefined}
      borderColor={sendable ? tint : colors.borderSoft}
      style={[styles.giftCard, { width }, !gift.available && styles.giftCardDisabled]}
    >
      <View style={styles.giftArt}>
        <LinearGradient
          colors={[`${tint}33`, `${tint}12`]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {remoteIcon ? (
          <View style={styles.giftImageWrapper}>
            <Image source={{ uri: remoteIcon }} style={styles.giftImage} resizeMode="contain" />
          </View>
        ) : (
          <AppText style={styles.giftEmoji}>{gift.icon_emoji}</AppText>
        )}
      </View>

      <View style={styles.badges}>
        <AppText
          variant="micro"
          color={tint}
          style={[styles.rarityBadge, { borderColor: tint }]}
        >
          {rarityLabels[gift.rarity] ?? gift.rarity}
        </AppText>
        {gift.gift_type !== 'normal' ? (
          <AppText variant="micro" style={styles.typeBadge}>{typeLabels[gift.gift_type] ?? gift.gift_type}</AppText>
        ) : null}
        {gift.is_premium ? <AppText variant="micro" style={styles.premiumBadge}>مميزة</AppText> : null}
      </View>

      <AppText variant="title" numberOfLines={1} style={styles.giftName}>
        {gift.name_ar || gift.name}
      </AppText>

      <View style={styles.priceLine}>
        <Coins size={13} color={colors.gold} />
        <AppText variant="bodyStrong" color={colors.gold} style={styles.giftPrice}>
          {gift.price.toLocaleString()}
        </AppText>
        {gift.discount_percent > 0 ? (
          <AppText variant="caption" color={colors.textSecondary} style={styles.basePrice}>
            {gift.base_price.toLocaleString()}
          </AppText>
        ) : null}
      </View>

      {gift.discount_percent > 0 ? (
        <AppText variant="micro" color={colors.success} style={styles.discountText}>
          خصم {gift.discount_percent}%
        </AppText>
      ) : null}

      {gift.stock_remaining !== null ? (
        <AppText variant="micro" color={colors.textSecondary} style={styles.stockText}>
          متبقٍ {gift.stock_remaining}
        </AppText>
      ) : null}

      {gift.daily_limit_per_user !== null ? (
        <AppText variant="micro" color={colors.textSecondary} style={styles.stockText}>
          حد يومي {gift.daily_limit_per_user}
        </AppText>
      ) : null}

      <Button
        label={!gift.available
          ? (gift.unavailable_reason ?? 'غير متاحة')
          : canAfford
          ? 'إرسال هدية'
          : 'الرصيد غير كافٍ'}
        onPress={onPress}
        disabled={!sendable}
        variant={sendable ? 'primary' : 'ghost'}
        size="sm"
        fullWidth
        style={styles.sendButton}
      />
    </Card>
  );
}

// ============================================================
// Gift Recipient Modal
// ============================================================
function GiftRecipientModal({
  gift,
  following,
  busyUser,
  onClose,
  onSend,
}: {
  gift: GiftItem;
  following: FollowedUser[];
  busyUser: string | null;
  onClose: () => void;
  onSend: (recipient: FollowedUser) => void;
}) {
  return (
    <Animated.View style={styles.modalBackdrop}>
      <Animated.View style={styles.modalCard}>
        <View style={styles.sheetHandle} />
        <View style={styles.modalHeader}>
          <AppText variant="h2" style={styles.modalTitle}>إلى من ترسل الهدية؟</AppText>
          <IconButton size={36} onPress={onClose} accessibilityLabel="إغلاق">
            <X size={18} color={colors.textSecondary} />
          </IconButton>
        </View>
        <AppText variant="body" color={colors.gold} style={styles.modalSubtitle}>
          {gift.name_ar || gift.name} · {gift.price.toLocaleString()} Coins
        </AppText>

        {following.length === 0 ? (
          <View style={styles.noFollowing}>
            <AppText variant="body" color={colors.textSecondary} align="center" style={styles.emptyTitle}>
              تابع أشخاصًا أولًا لإرسال هدية من المتجر.
            </AppText>
            <Button
              label="اكتشاف المجتمع"
              onPress={() => { onClose(); }}
              variant="primary"
              size="md"
              style={styles.communityButton}
            />
          </View>
        ) : (
          <ScrollView style={styles.recipientList} nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {following.map((item) => (
              <TouchableOpacity
                key={item.user_id}
                style={styles.recipient}
                onPress={() => void onSend(item)}
                disabled={busyUser !== null}
              >
                <Avatar uri={item.avatar_url} name={item.display_name || item.username} size={42} />
                <View style={styles.recipientCopy}>
                  <AppText variant="title" color={colors.text}>{item.display_name || item.username}</AppText>
                  <AppText variant="caption" color={colors.textSecondary}>@{item.username}</AppText>
                </View>
                {busyUser === item.user_id ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Gift size={18} color={colors.gold} />
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1 },
  scrollContent: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  headerTitle: { flex: 1, minWidth: 0, textAlign: 'center' },
  headerSpacer: { width: 40 },
  heroCard: { marginBottom: space.md, borderRadius: radius.xl },
  heroContent: { alignItems: 'flex-end', gap: space.sm },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 18,
    backgroundColor: colors.goldHaze,
    borderWidth: 1,
    borderColor: colors.goldLine,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  heroTitle: { textAlign: 'right', width: '100%' },
  heroCopy: { textAlign: 'right', width: '100%', lineHeight: 22 },
  walletCard: { marginBottom: space.md, borderRadius: radius.xl },
  walletHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  currencyCopy: { alignItems: 'flex-end' },
  walletNote: { marginTop: space.sm, textAlign: 'right', lineHeight: 20 },
  errorCard: { marginBottom: space.md, alignItems: 'center' },
  retryButton: { marginTop: space.md },
  campaignCard: { marginBottom: space.md },
  campaignContent: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  campaignText: { flex: 1, textAlign: 'right', lineHeight: 22 },
  chips: { flexDirection: 'row', gap: space.sm, paddingVertical: space.xs, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginBottom: space.lg },
  giftCardSkeleton: { minHeight: 200 },
  skeletonArt: { marginBottom: space.md },
  skeletonLine: { marginBottom: space.sm },
  emptyCard: { marginTop: space.md, marginBottom: space.md },
  giftCard: { minHeight: 220, alignItems: 'center' },
  giftCardDisabled: { opacity: 0.55 },
  giftArt: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.glassLine,
  },
  giftImageWrapper: { width: 56, height: 56, borderRadius: 18, overflow: 'hidden' },
  giftImage: { width: '100%', height: '100%' },
  giftEmoji: { fontSize: 36 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.xs, marginBottom: space.xs },
  rarityBadge: { fontFamily: fonts.bold, borderWidth: 1, borderRadius: radius.xs, paddingHorizontal: space.xs, paddingVertical: 1 },
  typeBadge: { color: colors.textSecondary, fontFamily: fonts.semibold, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xs, paddingHorizontal: space.xs, paddingVertical: 1 },
  premiumBadge: { color: colors.gold, fontFamily: fonts.bold },
  giftName: { textAlign: 'center', marginBottom: space.xs, width: '100%' },
  priceLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, marginBottom: space.xs },
  giftPrice: { fontFamily: fonts.black },
  basePrice: { textDecorationLine: 'line-through' },
  discountText: { fontFamily: fonts.bold, marginBottom: space.xs },
  stockText: { marginBottom: space.xs },
  sendButton: { marginTop: space.sm },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  modalCard: {
    maxHeight: '75%',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    backgroundColor: colors.sheet,
    borderTopWidth: 1,
    borderColor: colors.glassLine,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    marginBottom: space.md,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginBottom: space.sm },
  modalTitle: { flex: 1, minWidth: 0 },
  modalSubtitle: { textAlign: 'right', marginBottom: space.md },
  noFollowing: { alignItems: 'center', gap: space.lg, paddingVertical: space.xxl },
  emptyTitle: { maxWidth: 260, lineHeight: 22 },
  communityButton: { minWidth: 180 },
  recipientList: { maxHeight: 400 },
  recipient: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  recipientCopy: { flex: 1, alignItems: 'flex-end', gap: 2 },
});