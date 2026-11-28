import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Check, Clock3, Crown, Sparkles, X } from 'lucide-react-native';
import { supabase, callFunction } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

interface VipTierPublic {
  tier: number;
  name_ar: string;
  duration_days: number;
  price_coins: number;
  frame: string | null;
  badge: string | null;
  entry_effect: string | null;
  perks: string[];
  room_kick_protection: boolean;
  offer_discount_percent: number;
  offer_active: boolean;
  effective_price_coins: number;
  offer_ends_at: string | null;
}

interface MyVip {
  active: boolean;
  tier: number | null;
  name_ar: string | null;
  frame: string | null;
  badge: string | null;
  entry_effect: string | null;
  perks: string[];
  room_kick_protection: boolean;
  starts_at: string | null;
  expires_at: string | null;
  days_remaining: number;
  purchase_kind: string | null;
}

export default function MembershipScreen() {
  const router = useRouter();
  const { profile, loadProfile } = useAuthStore();
  const [tiers, setTiers] = useState<VipTierPublic[]>([]);
  const [myVip, setMyVip] = useState<MyVip | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyTier, setBusyTier] = useState<number | null>(null);
  const purchaseAttempt = useRef<{ tier: number; key: string } | null>(null);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 14 }],
  }));

  const loadVip = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tiersResult, myVipResult] = await Promise.all([
        supabase.rpc('get_public_vip_tiers'),
        supabase.rpc('get_my_vip'),
      ]);
      if (tiersResult.error) throw tiersResult.error;
      if (myVipResult.error) throw myVipResult.error;
      setTiers((tiersResult.data ?? []) as VipTierPublic[]);
      setMyVip(myVipResult.data as MyVip);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل درجات VIP.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVip();
  }, [loadVip]);

  const balance = profile?.balance_gold ?? 0;
  const activeTier = myVip?.active ? myVip.tier : null;
  const expiresAt = myVip?.expires_at ? new Date(myVip.expires_at) : null;

  const purchase = async (tier: VipTierPublic) => {
    if (busyTier) return;
    const kind = activeTier === tier.tier ? 'renewal' : activeTier !== null && tier.tier > activeTier ? 'upgrade' : 'initial';
    const priceLine = tier.offer_active
      ? `${tier.effective_price_coins.toLocaleString()} كوين (بدل ${tier.price_coins.toLocaleString()})`
      : `${tier.effective_price_coins.toLocaleString()} كوين`;
    const note =
      kind === 'renewal'
        ? 'يبدأ التجديد من تاريخ انتهاء اشتراكك الحالي.'
        : kind === 'upgrade'
          ? 'عند الترقية تُخصم القيمة المتبقية من اشتراكك الحالي من السعر تلقائيًا.'
          : '';
    Alert.alert(
      `شراء ${tier.name_ar}`,
      `السعر: ${priceLine}\nالمدة: ${tier.duration_days} يومًا.\n${note}`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'تأكيد الشراء',
          style: 'default',
          onPress: () => void confirmPurchase(tier),
        },
      ],
    );
  };

  const confirmPurchase = async (tier: VipTierPublic) => {
    if (busyTier) return;
    setBusyTier(tier.tier);
    try {
      if (purchaseAttempt.current?.tier !== tier.tier) {
        purchaseAttempt.current = {
          tier: tier.tier,
          key: `vip-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`,
        };
      }
      const result = await callFunction<{ success?: boolean; error?: string; message?: string; subscription?: { purchase_kind: string } }>(
        'vip-purchase',
        { tier: tier.tier },
        purchaseAttempt.current.key,
      );
      if (!result?.success) {
        throw new Error(result?.message || 'تعذر إتمام الشراء.');
      }
      purchaseAttempt.current = null;
      await Promise.all([loadVip(), loadProfile()]);
      const kindAr = result.subscription?.purchase_kind === 'upgrade' ? 'الترقية' : result.subscription?.purchase_kind === 'renewal' ? 'التجديد' : 'الشراء';
      Alert.alert('تم تأكيد الطلب', `${kindAr} ناجح — تم تفعيل ${tier.name_ar}.`);
    } catch (caught: unknown) {
      Alert.alert('تعذر شراء VIP', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setBusyTier(null);
    }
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
            icon={<ArrowLeft size={20} color={colors.text} />}
          />
          <AppText variant="h1" style={styles.title}>VIP</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Reveal index={0}>
            <Card padded style={styles.heroCard} gradient={gradients.hero}>
              <View style={styles.heroContent}>
                <View style={styles.heroIcon}><Crown size={24} color={colors.gold} /></View>
                <AppText variant="h2" color={colors.text} style={styles.heroTitle}>درجات VIP</AppText>
                <AppText variant="caption" color={colors.textSecondary} style={styles.heroCopy}>
                  اشترِ أي درجة مباشرة دون المرور بالدرجات السابقة. الشراء بكوين من محفظتك فقط — لا يُمنح VIP بالشحن التراكمي أو النشاط.
                </AppText>
              </View>
            </Card>
          </Reveal>

          <Reveal index={1}>
            <Card padded style={styles.balanceCard}>
              <View style={styles.balanceRow}>
                <AppText variant="label" color={colors.textSecondary}>رصيد Coin المتاح</AppText>
                <AppText variant="numeric" color={colors.gold}>{balance.toLocaleString()}</AppText>
              </View>
            </Card>
          </Reveal>

          {myVip?.active ? (
            <Reveal index={2}>
              <Card padded style={styles.activeCard}>
                <View style={styles.activeHeading}>
                  <Check size={18} color={colors.teal} />
                  <AppText variant="bodyStrong" color={colors.teal}>اشتراكك الحالي: {myVip.name_ar}</AppText>
                </View>
                {expiresAt ? (
                  <AppText variant="caption" color={colors.text} align="right" style={styles.expiryText}>
                    ينتهي في {expiresAt.toLocaleDateString('ar', { year: 'numeric', month: 'long', day: 'numeric' })}
                    {' · '}متبقٍ {myVip.days_remaining} يومًا
                  </AppText>
                ) : null}
                {myVip.perks?.length ? (
                  <View style={styles.perkWrap}>
                    {myVip.perks.map((perk, index) => (
                      <View key={index} style={styles.perkRow}>
                        <Sparkles size={12} color={colors.teal} />
                        <AppText variant="caption" color={colors.textSecondary} style={styles.perkText}>{perk}</AppText>
                      </View>
                    ))}
                  </View>
                ) : null}
                {myVip.room_kick_protection ? (
                  <AppText variant="micro" color={colors.teal} align="right" style={styles.protectionNote}>
                    حماية من الطرد والحظر العادي داخل الغرف مفعّلة.
                  </AppText>
                ) : null}
              </Card>
            </Reveal>
          ) : null}

          {error ? (
            <Reveal index={2}>
              <Card padded style={styles.errorCard}>
                <AppText variant="body" color={colors.danger} align="center">{error}</AppText>
                <Button label="إعادة المحاولة" onPress={() => void loadVip()} variant="ghost" size="sm" style={styles.retryButton} />
              </Card>
            </Reveal>
          ) : null}

          <Reveal index={3}>
            <SectionHeader title="الدرجات المتاحة" caption="السعر والمدة والمزايا تحددها إدارة Wattar" accentColor={colors.gold} />
          </Reveal>

          {loading ? (
            <Reveal index={4}>
              <View style={styles.skeletonList}>
                {[...Array(3)].map((_, i) => (
                  <Card key={i} padded style={styles.skeletonCard}>
                    <Skeleton width="100%" height={120} borderRadius={radius.md} />
                  </Card>
                ))}
              </View>
            </Reveal>
          ) : tiers.length === 0 && !error ? (
            <Reveal index={4}>
              <Card padded style={styles.emptyCard}>
                <EmptyState
                  icon={<Crown size={24} color={colors.gold} />}
                  title="لا توجد درجات متاحة حالياً"
                  caption="قد تكون إدارة Wattar أوقفت VIP مؤقتاً."
                />
              </Card>
            </Reveal>
          ) : (
            tiers.map((tier, index) => {
              const busy = busyTier === tier.tier;
              const isCurrent = activeTier === tier.tier;
              const canAfford = balance >= tier.effective_price_coins;
              const downgradeBlocked = activeTier !== null && tier.tier < activeTier;
              const buttonLabel = busy
                ? 'جارٍ إتمام الطلب...'
                : downgradeBlocked
                  ? 'لديك اشتراك أعلى نشط'
                  : isCurrent
                    ? 'تجديد — يبدأ بعد انتهاء الحالي'
                    : activeTier !== null && tier.tier > activeTier
                      ? 'ترقية — الفرق يُحسب تلقائيًا'
                      : canAfford
                        ? 'شراء بعملة Coin'
                        : 'رصيد Coin غير كافٍ';
              return (
                <Reveal key={tier.tier} index={Math.min(index + 4, 8)}>
                  <Card padded style={styles.planCard}>
                    <View style={styles.planHeading}>
                      <View style={styles.planIcon}><Crown size={19} color={colors.gold} /></View>
                      <View style={styles.planCopy}>
                        <AppText variant="title" color={colors.text} align="right">{tier.name_ar}</AppText>
                        <View style={styles.planDurationRow}>
                          <Clock3 size={12} color={colors.textSecondary} />
                          <AppText variant="micro" color={colors.textSecondary}> {tier.duration_days} يومًا · بدون تجديد تلقائي</AppText>
                        </View>
                      </View>
                      <View style={styles.priceWrap}>
                        {tier.offer_active ? (
                          <AppText variant="micro" color={colors.textSecondary} style={styles.priceOld}>{tier.price_coins.toLocaleString()}</AppText>
                        ) : null}
                        <AppText variant="bodyStrong" color={colors.gold}>{tier.effective_price_coins.toLocaleString()} Coin</AppText>
                      </View>
                    </View>

                    {tier.offer_active ? (
                      <View style={styles.offerNote}>
                        <Sparkles size={14} color={colors.gold} />
                        <AppText variant="micro" color={colors.gold} style={styles.offerText}>عرض لفترة محدودة بخصم {tier.offer_discount_percent}%</AppText>
                      </View>
                    ) : null}

                    {tier.perks?.length ? (
                      <View style={styles.perkWrap}>
                        {tier.perks.map((perk, perkIndex) => (
                          <View key={perkIndex} style={styles.perkRow}>
                            <Sparkles size={12} color={colors.textSecondary} />
                            <AppText variant="caption" color={colors.textSecondary} style={styles.perkText}>{perk}</AppText>
                          </View>
                        ))}
                      </View>
                    ) : null}

                    {tier.room_kick_protection ? (
                      <View style={styles.protectionRow}>
                        <Check size={13} color={colors.teal} />
                        <AppText variant="micro" color={colors.teal} style={styles.protectionText}>حماية من الطرد والحظر العادي في الغرف</AppText>
                      </View>
                    ) : null}

                    <Button
                      label={buttonLabel}
                      onPress={() => void purchase(tier)}
                      disabled={!canAfford || busyTier !== null || downgradeBlocked}
                      loading={busy}
                      variant={canAfford && !downgradeBlocked ? 'gold' : 'ghost'}
                      size="md"
                      fullWidth
                      style={styles.buyButton}
                    />

                    {busyTier !== null && !busy ? (
                      <View style={styles.busyNote}>
                        <X size={12} color={colors.textSecondary} />
                        <AppText variant="micro" color={colors.textSecondary}>انتظر انتهاء الطلب الجاري.</AppText>
                      </View>
                    ) : null}
                  </Card>
                </Reveal>
              );
            })
          )}

          <Reveal index={8}>
            <AppText variant="micro" color={colors.textSecondary} align="center" style={styles.disclaimer}>
              VIP مدفوع حصراً بكوين من محفظتك ولا يتضمن أي دفع حقيقي عبر متجر التطبيقات. العقوبات الأمنية وقرارات الإدارة تتجاوز حماية VIP.
            </AppText>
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
  heroCard: { marginBottom: space.md, borderRadius: radius.xl },
  heroContent: { alignItems: 'center', gap: space.sm },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.goldSoft,
  },
  heroTitle: { textAlign: 'center', marginTop: space.xs },
  heroCopy: { textAlign: 'center', lineHeight: 20, maxWidth: 320 },
  balanceCard: { marginBottom: space.md },
  balanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activeCard: { marginBottom: space.md, borderColor: colors.tealEdge },
  activeHeading: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  expiryText: { marginTop: space.sm },
  protectionNote: { marginTop: space.xs },
  errorCard: { alignItems: 'center', gap: space.md, marginBottom: space.md },
  retryButton: { marginTop: space.xs },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: space.sm },
  emptyCard: { marginBottom: space.md },
  planCard: { marginBottom: space.md },
  planHeading: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  planIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.goldSoft,
  },
  planCopy: { flex: 1, alignItems: 'flex-end', gap: 2 },
  planDurationRow: { flexDirection: 'row', alignItems: 'center' },
  priceWrap: { alignItems: 'flex-end' },
  priceOld: { textDecorationLine: 'line-through' },
  offerNote: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.md },
  offerText: { flex: 1, textAlign: 'right' },
  perkWrap: { marginTop: space.sm, gap: space.xs },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  perkText: { flex: 1, textAlign: 'right' },
  protectionRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.sm },
  protectionText: { flex: 1, textAlign: 'right' },
  buyButton: { marginTop: space.md },
  busyNote: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.sm },
  disclaimer: { marginTop: space.md, lineHeight: 18, paddingHorizontal: space.xs },
});