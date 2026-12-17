import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Image, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { ArrowDownToLine, ArrowRightLeft, ArrowUpFromLine, ChevronLeft, Coins, Gem, History, Info, ShieldCheck, Users } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase, callFunction, uploadPrivateMedia } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/Display';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, Avatar, LevelBadge, LiveDot, ProgressRing, EmptyState, IconTile, Reveal, Skeleton } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import { IS_PLAY_STORE_BUILD } from '@/lib/appChannel';

type DepositMethodCode = 'usdt' | 'sham_cash' | 'syriatel_cash' | 'agent';

interface WalletAccess {
  allowed: boolean;
  agent_id: string | null;
  agent_name: string | null;
  group_id: string | null;
  group_name: string | null;
}

interface WalletOptions {
  diamond_to_coin_rate: number;
  diamonds_per_usd: number;
  withdrawals_enabled: boolean;
  min_withdrawal_diamonds: number;
  has_assigned_agent: boolean;
  is_verified_host: boolean;
  is_agent: boolean;
  withdrawal_fee_percent: number;
  max_withdrawal_usd_per_day: number;
  coins_per_usd: number;
  deposit_fee_percent: number;
  min_withdrawal_usd: number;
}

interface DepositMethod {
  method: DepositMethodCode;
  name_ar: string;
  instructions: string;
  min_amount_usd: number;
  max_amount_usd: number;
  effective_rate: number | null;
  fee_percent: number | null;
}

interface WalletTransaction {
  id: string;
  type: string;
  amount: number;
  currency: 'gold' | 'diamond' | string;
  reference_type: string | null;
  created_at: string;
}

interface WithdrawalRecord {
  id: string;
  amount_diamond: number;
  net_usd: number;
  status: string;
  created_at: string;
}

const WITHDRAWAL_STATUS_LABELS: Record<string, string> = {
  pending: 'قيد المراجعة',
  review: 'قيد المراجعة',
  request_info: 'مطلوب معلومات',
  approved: 'مقبول',
  rejected: 'مرفوض',
  processing: 'قيد التنفيذ',
  fail: 'فشل',
};

function getWithdrawalStatus(status: string): string {
  return WITHDRAWAL_STATUS_LABELS[status] ?? status;
}

function getTransactionLabel(item: WalletTransaction): string {
  const type = item.type;
  if (type === 'deposit') return 'شحن Coin';
  if (type === 'withdrawal') return 'سحب';
  if (type === 'gift_send') return 'هدية مرسلة';
  if (type === 'gift_receive') return 'هدية مستلمة';
  if (type === 'conversion') return 'تحويل Diamond → Coin';
  if (type === 'host_earning') return 'أرباح مضيفة';
  if (type === 'agent_commission') return 'عمولة وكيل';
  if (type === 'vip_purchase') return 'شراء VIP';
  if (type === 'protection_purchase') return 'شراء حماية';
  if (type === 'promo_dia') return 'هدية ترويجية (Diamond)';
  if (type === 'promo_gold') return 'هدية ترويجية (Coin)';
  if (type === 'level_reward') return 'مكافأة مستوى';
  if (type === 'daily_bonus') return 'مكافأة يومية';
  if (type === 'loyalty_reward') return 'مكافأة ولاء';
  if (type === 'mission_reward') return 'مكافأة مهمة';
  return type;
}

export default function WalletScreen() {
  const { profile, loadProfile } = useAuthStore();
  const [access, setAccess] = useState<WalletAccess | null>(null);
  const [methods, setMethods] = useState<DepositMethod[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [walletOptions, setWalletOptions] = useState<WalletOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal states
  const [depositVisible, setDepositVisible] = useState(false);
  const [conversionVisible, setConversionVisible] = useState(false);
  const [withdrawalVisible, setWithdrawalVisible] = useState(false);

  // Entrance animation
  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);

  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 16 }],
  }));

  const loadWallet = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const { data: accessData, error: accessError } = await supabase.rpc('get_my_wallet_access');
      if (accessError) throw accessError;
      const accessRow = Array.isArray(accessData) ? accessData[0] : accessData;
      const walletAccess = accessRow && typeof accessRow === 'object'
        ? accessRow as WalletAccess
        : null;
      setAccess(walletAccess?.allowed ? walletAccess : null);

      if (!walletAccess?.allowed) {
        setMethods([]);
        setTransactions([]);
        setWithdrawals([]);
        setWalletOptions(null);
        return;
      }

      const [methodsResult, transactionsResult, optionsResult, withdrawalsResult] = await Promise.all([
        supabase.rpc('list_my_deposit_methods'),
        supabase
          .from('wallet_transactions')
          .select('id, type, amount, currency, reference_type, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.rpc('get_my_wallet_options'),
        supabase
          .from('diamond_withdrawals')
          .select('id, amount_diamond, net_usd, status, created_at')
          .order('created_at', { ascending: false })
          .limit(10),
      ]);
      if (methodsResult.error) throw methodsResult.error;
      if (transactionsResult.error) throw transactionsResult.error;
      if (optionsResult.error) throw optionsResult.error;
      if (withdrawalsResult.error) throw withdrawalsResult.error;
      setMethods((methodsResult.data ?? []) as DepositMethod[]);
      setTransactions((transactionsResult.data ?? []) as WalletTransaction[]);
      setWithdrawals((withdrawalsResult.data ?? []) as WithdrawalRecord[]);
      const optionsRow = Array.isArray(optionsResult.data) ? optionsResult.data[0] : optionsResult.data;
      setWalletOptions(optionsRow ? optionsRow as WalletOptions : null);
      await loadProfile();
    } catch (loadError: unknown) {
      const message = loadError instanceof Error ? loadError.message : 'تعذر تحميل المحفظة.';
      setError(message);
      if (showLoading) Alert.alert('تعذر تحميل المحفظة', message);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [loadProfile]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const coinBalance = Number(profile?.balance_gold ?? 0);
  const diamondBalance = Number(profile?.balance_diamond ?? 0);
  const coinPerDiamond = Number(walletOptions?.diamond_to_coin_rate ?? 0);
  const diamondsPerUsd = Number(walletOptions?.diamonds_per_usd ?? 0);
  const withdrawalFeePercent = Number(walletOptions?.withdrawal_fee_percent ?? 0);
  const minWithdrawalDiamonds = Number(walletOptions?.min_withdrawal_diamonds ?? 0);
  const minWithdrawalUsd = Number(walletOptions?.min_withdrawal_usd ?? 0);
  const isHost = walletOptions?.is_verified_host === true;
  const isAgent = walletOptions?.is_agent === true;
  /* نسخة Google Play: واجهة السحب النقدي مخفية كلياً (متطلب سياسات المتجر —
     صرف المضيفين/الوكلاء يديره المكتب عبر الإدارة خارج التطبيق). */
  const canWithdraw = !IS_PLAY_STORE_BUILD && Boolean(walletOptions?.withdrawals_enabled) && (isHost || isAgent);
  const diamondCoinValue = Math.floor(diamondBalance * coinPerDiamond);

  const eligibilityHint = useMemo(() => {
    if (!walletOptions) return '';
    if (isHost || isAgent) return 'يمكنك تحويل Diamond إلى Coin أو سحبه حسب الخيارات المتاحة لحسابك.';
    return 'يمكن تحويل Diamond إلى Coin للاستخدام داخل التطبيق.';
  }, [isAgent, isHost, walletOptions]);

  const handleRefresh = () => {
    void loadWallet();
  };

  /* نسخة Google Play: الشحن عبر Google Play Billing فقط (سياسة المتجر).
     التكامل الفعلي بالمكتبة والمنتجات يُفعَّل عند توفر حساب Play والمنتجات — PLAY_STORE_PLAN.md.
     النسخة الكاملة: قنوات الشحن اليدوية الحالية (وكلاء/تحويل). */
  const handleDepositPress = () => {
    if (IS_PLAY_STORE_BUILD) {
      Alert.alert(
        'شحن عبر Google Play',
        'سيتم تفعيل شراء Coin مباشرة عبر متجر Google Play قريباً.',
      );
      return;
    }
    if (methods.length) setDepositVisible(true);
  };

  return (
    <Screen ambientVariant="warm" style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
        <SectionHeader
          title="المحفظة"
          caption="أرصدتك وتحويلاتك"
          accentColor={colors.gold}
          padded={false}
          style={styles.pageHeader}
          action={(
            <IconTile color={colors.gold} size={40} radiusSize="sm">
              <Coins size={19} color={colors.gold} />
            </IconTile>
          )}
        />

        {error ? (
          <Card padded style={styles.errorCard}>
            <View style={styles.errorContent}>
              <AppText variant="body" color={colors.danger} align="center">{error}</AppText>
              <Button
                label="إعادة المحاولة"
                onPress={handleRefresh}
                variant="ghost"
                size="sm"
                style={styles.retryButton}
              />
            </View>
          </Card>
        ) : null}

        {loading && !access ? (
          <Card padded style={styles.loadingCard}>
            <Skeleton width="55%" height={22} borderRadius={radius.xs} />
            <Skeleton width="100%" height={46} borderRadius={radius.md} style={styles.skeletonBlock} />
            <Skeleton width="80%" height={46} borderRadius={radius.md} style={styles.skeletonBlock} />
          </Card>
        ) : !access ? (
          <Card padded style={styles.gateCard}>
            <View style={styles.gateContent}>
              <View style={styles.gateIcon}>
                <ShieldCheck size={28} color={colors.gold} />
              </View>
              <AppText variant="h2" align="center">المحفظة غير متاحة حاليًا</AppText>
              <AppText variant="body" color={colors.textSecondary} align="center" style={styles.gateText}>
                المحفظة غير متاحة لهذا الحساب حاليًا.
              </AppText>
            </View>
          </Card>
        ) : (
          <>
            {access.agent_name ? (
              <Card padded style={styles.agentCard}>
                <View style={styles.agentContent}>
                  <ShieldCheck size={17} color={colors.success} />
                  <AppText variant="body" color={colors.text}>
                    وكيلك المعتمد: <AppText variant="bodyStrong" color={colors.success}>{access.agent_name}</AppText>
                  </AppText>
                </View>
              </Card>
            ) : null}

            <View style={styles.balanceHero}>
              <Reveal index={0}>
                <Card
                  padded={false}
                  radiusSize="xl"
                  style={styles.balanceCard}
                  glowColor={colors.goldGlow}
                  borderColor={colors.goldLine}
                >
                  <LinearGradient
                    colors={gradients.heroWarm}
                    start={{ x: 0.9, y: 0 }}
                    end={{ x: 0.1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  />
                  <View style={styles.balanceRow}>
                    <View style={styles.balanceItem}>
                      <View style={[styles.balanceIcon, styles.balanceIconGold]}>
                        <CurrencyIcon currency="coin" size={26} />
                      </View>
                      <AppText variant="micro" color={colors.textMuted}>رصيد Coin</AppText>
                      <AppText
                        variant="display"
                        color={colors.gold}
                        style={styles.balanceValue}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.55}
                      >
                        {coinBalance.toLocaleString()}
                      </AppText>
                      <AppText variant="caption" color={colors.textSecondary} style={styles.balanceHint} numberOfLines={2}>
                        للشحن والهدايا والألعاب
                      </AppText>
                    </View>
                    <View style={styles.balanceDivider} />
                    <View style={styles.balanceItem}>
                      <View style={[styles.balanceIcon, styles.balanceIconTeal]}>
                        <CurrencyIcon currency="diamond" size={26} />
                      </View>
                      <AppText variant="micro" color={colors.textMuted}>رصيد Diamond</AppText>
                      <AppText
                        variant="display"
                        color={colors.teal}
                        style={styles.balanceValue}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.55}
                      >
                        {diamondBalance.toLocaleString()}
                      </AppText>
                      <AppText variant="caption" color={colors.textSecondary} style={styles.balanceHint} numberOfLines={2}>
                        {coinPerDiamond > 0
                          ? `تعادل ${diamondCoinValue.toLocaleString()} Coin`
                          : 'أرباح الهدايا والمضيفات'}
                      </AppText>
                    </View>
                  </View>
                </Card>
              </Reveal>
            </View>

            <Reveal index={1}>
              <View style={styles.quickNav}>
                <Pressable
                  onPress={IS_PLAY_STORE_BUILD || methods.length ? handleDepositPress : undefined}
                  disabled={!IS_PLAY_STORE_BUILD && !methods.length}
                  accessibilityRole="button"
                  accessibilityLabel="شحن Coin"
                  style={({ pressed }) => [styles.quickNavChip, { borderColor: colors.goldLine, backgroundColor: colors.goldSoft }, pressed && { opacity: 0.7 }]}>
                  <ArrowDownToLine size={16} color={colors.gold} />
                  <AppText variant="micro" color={colors.gold}>شحن</AppText>
                </Pressable>
                <Pressable
                  onPress={coinPerDiamond > 0 && diamondBalance > 0 ? () => setConversionVisible(true) : undefined}
                  disabled={!(coinPerDiamond > 0 && diamondBalance > 0)}
                  accessibilityRole="button"
                  accessibilityLabel="تحويل Diamond"
                  style={({ pressed }) => [styles.quickNavChip, { borderColor: colors.tealLine, backgroundColor: colors.tealSoft }, pressed && { opacity: 0.7 }]}>
                  <ArrowRightLeft size={16} color={colors.teal} />
                  <AppText variant="micro" color={colors.teal}>تحويل</AppText>
                </Pressable>
                {!IS_PLAY_STORE_BUILD && (
                <Pressable
                  onPress={canWithdraw ? () => setWithdrawalVisible(true) : undefined}
                  disabled={!canWithdraw}
                  accessibilityRole="button"
                  accessibilityLabel="سحب نقدي"
                  style={({ pressed }) => [styles.quickNavChip, { borderColor: colors.primaryGlow, backgroundColor: colors.primarySoft }, pressed && { opacity: 0.7 }]}>
                  <ArrowUpFromLine size={16} color={colors.primary} />
                  <AppText variant="micro" color={colors.primary}>سحب</AppText>
                </Pressable>
                )}
              </View>
              <View style={styles.quickActions}>
                <Card padded onPress={IS_PLAY_STORE_BUILD || methods.length ? handleDepositPress : undefined} style={styles.quickAction} glowColor={colors.goldGlow}>
                  <View style={styles.quickContent}>
                    <IconTile color={colors.gold} size={42} radiusSize="md">
                      <ArrowDownToLine size={20} color={colors.gold} />
                    </IconTile>
                    <View style={styles.quickText}>
                      <AppText variant="title">شحن Coin</AppText>
                      <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
                        {IS_PLAY_STORE_BUILD
                          ? 'عبر Google Play'
                          : `1$ = ${Number(walletOptions?.coins_per_usd ?? 3000).toLocaleString()} Coin`}
                      </AppText>
                    </View>
                    <ChevronLeft size={17} color={colors.textMuted} />
                  </View>
                </Card>

                <Card padded onPress={coinPerDiamond > 0 && diamondBalance > 0 ? () => setConversionVisible(true) : undefined} style={styles.quickAction} glowColor={colors.tealGlow}>
                  <View style={styles.quickContent}>
                    <IconTile color={colors.teal} size={42} radiusSize="md">
                      <ArrowRightLeft size={20} color={colors.teal} />
                    </IconTile>
                    <View style={styles.quickText}>
                      <AppText variant="title">تحويل Diamond</AppText>
                      <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
                        {coinPerDiamond > 0 ? `1 Diamond = ${coinPerDiamond.toLocaleString()} Coin` : 'غير مفعّل'}
                      </AppText>
                    </View>
                    <ChevronLeft size={17} color={colors.textMuted} />
                  </View>
                </Card>

                {!IS_PLAY_STORE_BUILD && (
                <Card padded onPress={canWithdraw ? () => setWithdrawalVisible(true) : undefined} style={styles.quickAction} glowColor={colors.primaryGlow}>
                  <View style={styles.quickContent}>
                    <IconTile color={colors.primary} size={42} radiusSize="md">
                      <ArrowUpFromLine size={20} color={colors.primary} />
                    </IconTile>
                    <View style={styles.quickText}>
                      <AppText variant="title">سحب نقدي</AppText>
                      <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>
                        {canWithdraw
                          ? `الحد الأدنى $${minWithdrawalUsd.toFixed(0)}`
                          : isHost || isAgent ? 'غير مفعّل حاليًا' : 'للمضيفات والوكلاء'}
                      </AppText>
                    </View>
                    <ChevronLeft size={17} color={colors.textMuted} />
                  </View>
                </Card>
                )}
              </View>
            </Reveal>

            <Reveal index={2}>
              <Card padded style={styles.eligibilityCard} glowColor={colors.goldGlow}>
                <View style={styles.eligibilityContent}>
                  <IconTile color={colors.gold} size={38} radiusSize="sm">
                    <Info size={18} color={colors.gold} />
                  </IconTile>
                  <AppText variant="body" style={styles.eligibilityText}>{eligibilityHint}</AppText>
                </View>
              </Card>
            </Reveal>

            {coinPerDiamond > 0 && diamondBalance > 0 ? (
              <Reveal index={3}>
                <Card padded style={styles.conversionCard}>
                  <View style={styles.conversionHeader}>
                    <AppText variant="h2">تحويل Diamond إلى Coin</AppText>
                    <View style={styles.ratePill}>
                      <AppText variant="label" color={colors.inkGold}>1 Diamond = {coinPerDiamond.toLocaleString()} Coin</AppText>
                    </View>
                  </View>
                  <AppText variant="caption" color={colors.textSecondary} style={styles.conversionCopy}>
                    حوّل أرباحك إلى Coin للاستخدام داخل التطبيق: الهدايا، الألعاب، والرسائل المدفوعة.
                  </AppText>
                  <View style={styles.conversionPreview}>
                    <View style={styles.conversionSide}>
                      <AppText variant="caption" color={colors.textSecondary}>ستحصل على</AppText>
                      <AppText variant="numeric" color={colors.gold}>{diamondCoinValue.toLocaleString()} Coin</AppText>
                    </View>
                    <View style={styles.conversionArrow}><ArrowRightLeft size={24} color={colors.teal} /></View>
                    <View style={styles.conversionSide}>
                      <AppText variant="caption" color={colors.textSecondary}>من رصيدك</AppText>
                      <AppText variant="numeric" color={colors.teal}>{diamondBalance.toLocaleString()} Diamond</AppText>
                    </View>
                  </View>
                  <Button
                    label="اختيار مبلغ التحويل"
                    onPress={() => setConversionVisible(true)}
                    variant="teal"
                    size="md"
                    fullWidth
                    style={styles.conversionButton}
                  />
                </Card>
              </Reveal>
            ) : null}

            {!methods.length ? (
              <Reveal index={5}>
                <Card padded style={styles.emptyCard}>
                  <EmptyState
                    icon={<Coins size={24} color={colors.gold} />}
                    title="لا توجد وسائل شحن حالياً"
                    caption="ستظهر وسائل الشحن هنا عند تفعيلها."
                  />
                </Card>
              </Reveal>
            ) : null}

            {withdrawals.length ? (
              <Reveal index={6}>
                <Card padded style={styles.historyCard}>
                  <SectionHeader
                    title="طلبات السحب"
                    accentColor={colors.success}
                    padded={false}
                    action={<ArrowUpFromLine size={17} color={colors.success} />}
                  />
                  {withdrawals.map((withdrawal) => (
                    <View key={withdrawal.id} style={styles.withdrawalRow}>
                      <View style={styles.withdrawalInfo}>
                        <AppText variant="label" color={colors.success}>{getWithdrawalStatus(withdrawal.status)}</AppText>
                        <AppText variant="caption" color={colors.textSecondary}>
                          {new Date(withdrawal.created_at).toLocaleString('ar')}
                        </AppText>
                      </View>
                      <View style={styles.withdrawalAmounts}>
                        <AppText variant="bodyStrong" color={colors.teal}>
                          {Number(withdrawal.amount_diamond).toLocaleString()} Diamond
                        </AppText>
                        <AppText variant="caption" color={colors.textSecondary}>
                          صافي ${Number(withdrawal.net_usd).toFixed(2)}
                        </AppText>
                      </View>
                    </View>
                  ))}
                </Card>
              </Reveal>
            ) : null}

            <Reveal index={7}>
              <Card padded style={styles.historyCard}>
                <SectionHeader
                  title="سجل المعاملات"
                  accentColor={colors.gold}
                  padded={false}
                  action={<History size={17} color={colors.gold} />}
                />
                {transactions.length ? (
                  transactions.map((item, idx) => {
                    const isDiamond = item.currency === 'diamond';
                    return (
                      <View key={item.id} style={[styles.transactionRow, idx < transactions.length - 1 && styles.separator]}>
                        <View
                          style={[
                            styles.transactionTile,
                            isDiamond
                              ? { backgroundColor: colors.tealHaze, borderColor: colors.tealLine }
                              : { backgroundColor: colors.goldHaze, borderColor: colors.goldLine },
                          ]}
                        >
                          <CurrencyIcon currency={isDiamond ? 'diamond' : 'coin'} size={16} />
                        </View>
                        <View style={styles.transactionInfo}>
                          <AppText variant="label">{getTransactionLabel(item)}</AppText>
                          <AppText variant="caption" color={colors.textSecondary}>
                            {new Date(item.created_at).toLocaleString('ar')}
                          </AppText>
                        </View>
                        <AppText
                          variant="bodyStrong"
                          color={Number(item.amount) > 0 ? colors.success : colors.danger}
                          style={styles.transactionAmount}
                        >
                          {Number(item.amount) > 0 ? '+' : ''}{Number(item.amount).toLocaleString()}
                        </AppText>
                      </View>
                    );
                  })
                ) : (
                  <EmptyState
                    icon={<History size={24} color={colors.textSecondary} />}
                    title="لا توجد معاملات بعد"
                    caption="عند شحن Coin أو استلام أرباح، ستظهر هنا."
                  />
                )}
              </Card>
            </Reveal>
          </>
        )}
        </ScrollView>
      </Animated.View>

      {access ? (
        <DepositSheet
          visible={depositVisible}
          onClose={() => setDepositVisible(false)}
          methods={methods}
          coinBalance={coinBalance}
          options={walletOptions}
          onSuccess={loadWallet}
        />
      ) : null}

      {access && coinPerDiamond > 0 ? (
        <ConversionSheet
          visible={conversionVisible}
          onClose={() => setConversionVisible(false)}
          balance={diamondBalance}
          rate={coinPerDiamond}
          onSuccess={loadWallet}
        />
      ) : null}

      {access && canWithdraw ? (
        <WithdrawalSheet
          visible={withdrawalVisible}
          onClose={() => setWithdrawalVisible(false)}
          balance={diamondBalance}
          minimum={minWithdrawalDiamonds}
          minimumUsd={minWithdrawalUsd}
          rate={diamondsPerUsd}
          feePercent={withdrawalFeePercent}
          maxDailyUsd={Number(walletOptions?.max_withdrawal_usd_per_day ?? 0)}
          hasAgent={walletOptions?.has_assigned_agent === true}
          onSuccess={loadWallet}
        />
      ) : null}
    </Screen>
  );
}

// ============================================================
// Deposit Sheet
// ============================================================
function DepositSheet({
  visible,
  onClose,
  methods,
  coinBalance,
  options,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  methods: DepositMethod[];
  coinBalance: number;
  options: WalletOptions | null;
  onSuccess: () => Promise<void>;
}) {
  const { profile } = useAuthStore();
  const [methodCode, setMethodCode] = useState<DepositMethodCode | null>(methods[0]?.method ?? null);
  const [amount, setAmount] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [network, setNetwork] = useState<'trc20' | 'bep20'>('trc20');
  const [txHash, setTxHash] = useState('');
  const [fromAddress, setFromAddress] = useState('');
  const [usdtWallets, setUsdtWallets] = useState<{ trc20?: string; bep20?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState<{ fingerprint: string; key: string } | null>(null);
  const selectedMethod = methods.find((method) => method.method === methodCode) ?? methods[0] ?? null;

  useEffect(() => {
    if (!selectedMethod || !methods.some((method) => method.method === methodCode)) {
      setMethodCode(methods[0]?.method ?? null);
    }
  }, [methodCode, methods, selectedMethod]);

  useEffect(() => {
    if (selectedMethod?.method !== 'usdt' || usdtWallets) return;
    supabase
      .from('admin_settings')
      .select('value')
      .eq('key', 'usdt_wallets')
      .maybeSingle()
      .then(({ data }: { data: { value: unknown } | null }) => {
        const value = data?.value;
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          setUsdtWallets(value as { trc20?: string; bep20?: string });
        }
      });
  }, [selectedMethod?.method, usdtWallets]);

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.7,
    });
    if (!result.canceled) setImage(result.assets[0].uri);
  };

  const numericAmount = Number(amount);
  const feePercent = Number(selectedMethod?.fee_percent ?? options?.deposit_fee_percent ?? 0);
  const rate = Number(selectedMethod?.effective_rate ?? options?.coins_per_usd ?? 0);
  const feeUsd = Number.isFinite(numericAmount) && numericAmount > 0
    ? Math.round(numericAmount * feePercent) / 100
    : 0;
  const creditedUsd = Math.max(0, Math.round((numericAmount - feeUsd) * 100) / 100);
  const coinsToReceive = Math.floor(creditedUsd * rate);

  const submit = async () => {
    if (!selectedMethod || !Number.isFinite(numericAmount)
      || numericAmount < Number(selectedMethod.min_amount_usd)
      || numericAmount > Number(selectedMethod.max_amount_usd)
      || !externalRef.trim() || !image) {
      Alert.alert('راجع البيانات', `أدخل مبلغًا بين $${selectedMethod?.min_amount_usd ?? 1} و$${selectedMethod?.max_amount_usd ?? 2000}، ورقم العملية وصورة الإثبات.`);
      return;
    }
    if (selectedMethod.method === 'usdt') {
      const hash = txHash.trim();
      const validHash = network === 'trc20'
        ? /^[0-9a-fA-F]{64}$/.test(hash)
        : /^0x[0-9a-fA-F]{64}$/.test(hash);
      if (!validHash) {
        Alert.alert('رقم العملية غير صالح', network === 'trc20'
          ? 'أدخل رقم عملية TRC20 (64 حرفًا سداسي عشري).'
          : 'أدخل رقم عملية BEP20 (0x متبوعة بـ64 حرفًا سداسي عشري).');
        return;
      }
      if (fromAddress.trim()) {
        const validAddress = network === 'trc20'
          ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(fromAddress.trim())
          : /^0x[0-9a-fA-F]{40}$/.test(fromAddress.trim());
        if (!validAddress) {
          Alert.alert('عنوان المرسل غير صالح', 'تأكد من صحة عنوان محفظتك.');
          return;
        }
      }
    }

    const fingerprint = `${selectedMethod.method}:${numericAmount}:${externalRef.trim()}`;
    const idempotencyKey = attempt?.fingerprint === fingerprint
      ? attempt.key
      : `deposit-${profile?.id ?? 'user'}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setAttempt({ fingerprint, key: idempotencyKey });
    setLoading(true);
    try {
      const extension = image.split('?')[0].split('.').pop()?.toLowerCase() === 'png' ? 'png' : 'jpg';
      const proofUrl = await uploadPrivateMedia(
        image,
        'deposit-proofs',
        `dep_${profile?.id ?? 'user'}_${Date.now()}.${extension}`,
        extension === 'png' ? 'image/png' : 'image/jpeg',
        5 * 1024 * 1024,
      );
      await callFunction('deposit-request', {
        method: selectedMethod.method,
        amount_usd: numericAmount,
        external_ref: externalRef.trim(),
        proof_url: proofUrl,
        ...(selectedMethod.method === 'usdt' ? {
          usdt_network: network,
          usdt_tx_hash: txHash.trim(),
          usdt_from_address: fromAddress.trim() || undefined,
        } : {}),
      }, idempotencyKey);
      setAttempt(null);
      Alert.alert('تم استلام الطلب', 'سيظهر الرصيد بعد مراجعة إثبات الشحن.');
      await onSuccess();
      onClose();
    } catch (submitError: unknown) {
      Alert.alert('تعذر إرسال الطلب', submitError instanceof Error ? submitError.message : 'حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="شحن Coin"
      subtitle="اختر وسيلة الدفع، وسنوضّح لك المبلغ والعمولة وما ستحصل عليه بالضبط."
      maxHeight="90%"
    >
      <View style={styles.sheetContent}>
        <View style={styles.compactBalance}>
          <Coins size={15} color={colors.gold} />
          <AppText variant="body">رصيدك الحالي: {coinBalance.toLocaleString()} Coin</AppText>
        </View>

        <AppText variant="label">وسيلة الشحن</AppText>
        <View style={styles.methodCards}>
          {methods.map((method) => {
            const active = selectedMethod?.method === method.method;
            return (
              <Card
                key={method.method}
                padded
                onPress={loading ? undefined : () => setMethodCode(method.method)}
                style={[styles.methodCard, active && styles.methodCardActive]}
                glowColor={active ? colors.primaryGlow : undefined}
              >
                <AppText variant="title" color={active ? colors.primary : colors.text}>{method.name_ar}</AppText>
                <AppText variant="caption" color={colors.textSecondary}>
                  ${Number(method.min_amount_usd).toFixed(0)} – ${Number(method.max_amount_usd).toFixed(0)}
                </AppText>
                {active && <View style={styles.methodActiveDot} />}
              </Card>
            );
          })}
        </View>

        {selectedMethod?.instructions ? (
          <Card padded style={styles.instructionsCard}>
            <AppText variant="label" color={colors.gold}>تعليمات الدفع</AppText>
            <AppText variant="body" color={colors.textSecondary} style={{ marginTop: space.xs }}>
              {selectedMethod.instructions}
            </AppText>
          </Card>
        ) : null}

        <AppText variant="label">المبلغ بالدولار</AppText>
        <View style={styles.amountInputRow}>
          <TextInput
            style={[styles.inputField, styles.amountInput]}
            value={amount}
            onChangeText={setAmount}
            placeholder={`من ${selectedMethod?.min_amount_usd ?? 1}`}
            placeholderTextColor={colors.textSecondary}
            keyboardType="decimal-pad"
            editable={!loading}
          />
          <View style={styles.amountCurrency}>
            <AppText variant="bodyStrong" color={colors.gold}>USD</AppText>
          </View>
        </View>

        {numericAmount > 0 ? (
          <Card padded style={styles.mathCard}>
            <View style={styles.mathRow}>
              <AppText variant="label">المبلغ المُدخل</AppText>
              <AppText variant="bodyStrong" color={colors.gold}>${numericAmount.toFixed(2)}</AppText>
            </View>
            <View style={styles.mathRow}>
              <AppText variant="label">عمولة الشحن ({feePercent.toFixed(2)}%)</AppText>
              <AppText variant="bodyStrong" color={colors.danger}>−${feeUsd.toFixed(2)}</AppText>
            </View>
            <View style={styles.mathRow}>
              <AppText variant="label">المبلغ الصافي</AppText>
              <AppText variant="bodyStrong" color={colors.teal}>${creditedUsd.toFixed(2)}</AppText>
            </View>
            <View style={styles.mathDivider} />
            <View style={styles.mathRowHighlight}>
              <AppText variant="title">سوف تحصل على</AppText>
              <AppText variant="numeric" color={colors.gold}>{coinsToReceive.toLocaleString()} Coin</AppText>
            </View>
            <AppText variant="caption" color={colors.textSecondary} style={styles.mathHint}>
              سعر الصرف: 1$ = {rate.toLocaleString()} Coin
            </AppText>
          </Card>
        ) : null}

        <AppText variant="label">رقم العملية / مرجع الحوالة</AppText>
        <TextInput
          style={styles.inputField}
          value={externalRef}
          onChangeText={setExternalRef}
          placeholder="أدخل الرقم كما يظهر في إيصال الدفع"
          placeholderTextColor={colors.textSecondary}
          editable={!loading}
          maxLength={200}
        />

        {selectedMethod?.method === 'usdt' ? (
          <>
            <AppText variant="label">شبكة USDT</AppText>
            <View style={styles.segmented}>
              {(['trc20', 'bep20'] as const).map((item) => (
                <Card
                  key={item}
                  padded
                  onPress={loading ? undefined : () => setNetwork(item)}
                  style={[styles.segment, network === item && styles.segmentActive]}
                  glowColor={network === item ? colors.primaryGlow : undefined}
                >
                  <AppText variant="bodyStrong" color={network === item ? colors.text : colors.textSecondary}>
                    {item === 'trc20' ? 'TRC20' : 'BEP20'}
                  </AppText>
                </Card>
              ))}
            </View>
            {usdtWallets?.[network] ? (
              <Card padded style={styles.instructionsCard}>
                <AppText variant="label" color={colors.gold}>عنوان المحفظة للاستلام</AppText>
                <AppText variant="body" selectable style={{ marginTop: space.xs }}>{usdtWallets[network]}</AppText>
              </Card>
            ) : null}
            <AppText variant="label">رقم عملية التحويل (TxID)</AppText>
            <TextInput
              style={styles.inputField}
              value={txHash}
              onChangeText={setTxHash}
              placeholder={network === 'trc20' ? '64 حرفًا سداسي عشري' : '0x + 64 حرفًا سداسي عشري'}
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
              maxLength={80}
            />
            <AppText variant="label">عنوان محفظتك (اختياري)</AppText>
            <TextInput
              style={styles.inputField}
              value={fromAddress}
              onChangeText={setFromAddress}
              placeholder="العنوان الذي أرسلت منه USDT"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
              maxLength={60}
            />
          </>
        ) : null}

        <AppText variant="label">صورة إثبات الدفع</AppText>
        <TouchableOpacity style={styles.proofPicker} onPress={pickImage} disabled={loading}>
          {image ? (
            <Image source={{ uri: image }} style={styles.proofPreview} />
          ) : (
            <View style={styles.proofPlaceholder}>
              <AppText variant="body" color={colors.textSecondary}>اضغط لاختيار صورة الإيصال</AppText>
            </View>
          )}
        </TouchableOpacity>

        <View style={styles.sheetActions}>
          <Button label="إلغاء" onPress={onClose} variant="ghost" size="md" fullWidth disabled={loading} />
          <Button label="إرسال الطلب" onPress={submit} variant="primary" size="md" fullWidth loading={loading} />
        </View>
      </View>
    </Sheet>
  );
}

// ============================================================
// Conversion Sheet
// ============================================================
function ConversionSheet({
  visible,
  onClose,
  balance,
  rate,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  balance: number;
  rate: number;
  onSuccess: () => Promise<void>;
}) {
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState<{ fingerprint: string; key: string } | null>(null);

  const diamonds = Number(amount);
  const validAmount = Number.isSafeInteger(diamonds) && diamonds > 0 && diamonds <= balance;
  const coins = validAmount ? Math.floor(diamonds * rate) : 0;

  const submit = async () => {
    if (!validAmount) {
      Alert.alert('راجع المبلغ', `أدخل عددًا صحيحًا من Diamond بين 1 و${balance.toLocaleString()}.`);
      return;
    }
    const fingerprint = String(diamonds);
    const key = attempt?.fingerprint === fingerprint
      ? attempt.key
      : `convert-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    setAttempt({ fingerprint, key });
    setLoading(true);
    try {
      const { error: convertError } = await supabase.rpc('convert_my_diamonds_to_coins', {
        p_amount_diamond: diamonds,
        p_idempotency_key: key,
      });
      if (convertError) throw convertError;
      setAttempt(null);
      setAmount('');
      Alert.alert('تم التحويل', `أُضيف ${coins.toLocaleString()} Coin إلى رصيدك.`);
      await onSuccess();
    } catch (error: unknown) {
      Alert.alert('تعذر التحويل', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="تحويل Diamond إلى Coin"
      subtitle="التحويل فوري داخل التطبيق من Diamond إلى Coin."
      maxHeight="85%"
    >
      <View style={styles.sheetContent}>
        <Card padded={false} gradient={gradients.teal} style={styles.conversionRateCard}>
          <View style={styles.conversionRateRow}>
            <View style={styles.conversionRateSide}>
              <Gem size={24} color={colors.text} />
              <AppText variant="label" color={colors.text}>Diamond</AppText>
            </View>
            <ArrowRightLeft size={20} color={colors.text} />
            <View style={styles.conversionRateSide}>
              <Coins size={24} color={colors.text} />
              <AppText variant="label" color={colors.text}>Coin</AppText>
            </View>
          </View>
          <AppText variant="numeric" color={colors.text} style={styles.conversionRateValue}>1 = {rate.toLocaleString()}</AppText>
        </Card>

        <AppText variant="label">عدد Diamond المراد تحويله · رصيدك {balance.toLocaleString()}</AppText>
        <View style={styles.amountInputRow}>
          <TextInput
            style={[styles.inputField, styles.amountInput]}
            value={amount}
            onChangeText={setAmount}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.textSecondary}
            editable={!loading}
          />
          <Button
            label="الكل"
            onPress={() => setAmount(String(balance))}
            variant="ghost"
            size="sm"
            disabled={loading}
            style={styles.maxButton}
          />
        </View>

        <Card padded style={styles.mathCard}>
          <View style={styles.mathRow}>
            <AppText variant="label">المبلغ المحوّل</AppText>
            <AppText variant="bodyStrong" color={colors.teal}>{validAmount ? diamonds.toLocaleString() : 0} Diamond</AppText>
          </View>
          <View style={styles.mathRow}>
            <AppText variant="label">رسوم التحويل</AppText>
            <AppText variant="bodyStrong" color={colors.success}>بدون رسوم</AppText>
          </View>
          <View style={styles.mathDivider} />
          <View style={styles.mathRowHighlight}>
            <AppText variant="title">سوف تحصل على</AppText>
            <AppText variant="numeric" color={colors.gold}>{coins.toLocaleString()} Coin</AppText>
          </View>
        </Card>

        <View style={styles.sheetActions}>
          <Button label="إلغاء" onPress={onClose} variant="ghost" size="md" fullWidth disabled={loading} />
          <Button
            label="تحويل الآن"
            onPress={submit}
            variant="teal"
            size="md"
            fullWidth
            loading={loading}
            disabled={loading || !validAmount}
          />
        </View>
      </View>
    </Sheet>
  );
}

// ============================================================
// Withdrawal Sheet
// ============================================================
function WithdrawalSheet({
  visible,
  onClose,
  balance,
  minimum,
  minimumUsd,
  rate,
  feePercent,
  maxDailyUsd,
  hasAgent,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  balance: number;
  minimum: number;
  minimumUsd: number;
  rate: number;
  feePercent: number;
  maxDailyUsd: number;
  hasAgent: boolean;
  onSuccess: () => Promise<void>;
}) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<DepositMethodCode>(hasAgent ? 'agent' : 'usdt');
  const [address, setAddress] = useState('');
  const [network, setNetwork] = useState<'trc20' | 'bep20'>('trc20');
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    if (method === 'agent' && !hasAgent) setMethod('usdt');
  }, [hasAgent, method]);

  const diamonds = Number(amount);
  const grossUsd = diamonds > 0 && rate > 0 ? diamonds / rate : 0;
  const feeUsd = grossUsd * feePercent / 100;
  const netUsd = Math.max(0, grossUsd - feeUsd);
  const belowMinimum = diamonds > 0 && diamonds < minimum;

  const submit = async () => {
    if (!Number.isSafeInteger(diamonds) || diamonds <= 0) {
      Alert.alert('راجع المبلغ', 'أدخل عددًا صحيحًا من Diamond.');
      return;
    }
    if (diamonds > balance) {
      Alert.alert('راجع المبلغ', `رصيدك ${balance.toLocaleString()} Diamond فقط.`);
      return;
    }
    if (diamonds < minimum) {
      Alert.alert('أقل من الحد الأدنى', `الحد الأدنى للسحب ${minimum.toLocaleString()} Diamond (${minimumUsd}$).`);
      return;
    }
    if (netUsd > maxDailyUsd) {
      Alert.alert('يتجاوز الحد اليومي', `الحد الأقصى للسحب اليومي ${maxDailyUsd.toLocaleString()}$.`);
      return;
    }
    if (method === 'usdt') {
      if (!address.trim()) {
        Alert.alert('عنوان المحفظة مطلوب', 'أدخل عنوان محفظة USDT الخاصة بك.');
        return;
      }
      const validAddress = network === 'trc20'
        ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address.trim())
        : /^0x[0-9a-fA-F]{40}$/.test(address.trim());
      if (!validAddress) {
        Alert.alert('عنوان غير صالح', network === 'trc20'
          ? 'أدخل عنوان TRC20 صحيح (يبدأ بـ T، 34 حرفًا).'
          : 'أدخل عنوان BEP20 صحيح (يبدأ بـ 0x، 42 حرفًا).');
        return;
      }
    }

    const fingerprint = `withdraw:${method}:${diamonds}:${address.trim()}`;
    const idempotencyKey = attempt?.fingerprint === fingerprint
      ? attempt.key
      : `withdraw-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    setAttempt({ fingerprint, key: idempotencyKey });
    setLoading(true);
    try {
      await callFunction('withdrawal-request', {
        amount_diamond: diamonds,
        method,
        usdt_network: method === 'usdt' ? network : undefined,
        usdt_address: method === 'usdt' ? address.trim() : undefined,
      }, idempotencyKey);
      setAttempt(null);
      setAmount('');
      Alert.alert('تم تقديم طلب السحب', 'سيتم مراجعة الطلب ومعالجته.');
      await onSuccess();
      onClose();
    } catch (error: unknown) {
      Alert.alert('تعذر تقديم الطلب', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="سحب نقدي"
      subtitle="حوّل Diamond إلى دولار واسحبه إلى محفظتك أو عبر وكيلك."
      maxHeight="90%"
    >
      <View style={styles.sheetContent}>
        <View style={styles.compactBalance}>
          <Gem size={15} color={colors.teal} />
          <AppText variant="body">رصيدك: {balance.toLocaleString()} Diamond</AppText>
        </View>

        <AppText variant="label">طريقة السحب</AppText>
        <View style={styles.methodCards}>
          <Card
            padded
            onPress={loading ? undefined : () => setMethod('usdt')}
            style={[styles.methodCard, method === 'usdt' && styles.methodCardActive]}
            glowColor={method === 'usdt' ? colors.primaryGlow : undefined}
          >
            <View style={styles.methodCardIcon}><ArrowUpFromLine size={20} color={colors.primary} /></View>
            <View style={styles.methodCardText}>
              <AppText variant="title" color={method === 'usdt' ? colors.primary : colors.text}>USDT (TRC20 / BEP20)</AppText>
              <AppText variant="caption" color={colors.textSecondary}>إلى محفظتك مباشرة</AppText>
            </View>
            {method === 'usdt' && <View style={styles.methodActiveDot} />}
          </Card>
          {hasAgent ? (
            <Card
              padded
              onPress={loading ? undefined : () => setMethod('agent')}
              style={[styles.methodCard, method === 'agent' && styles.methodCardActive]}
              glowColor={method === 'agent' ? colors.goldGlow : undefined}
            >
              <View style={styles.methodCardIcon}><Users size={20} color={colors.gold} /></View>
              <View style={styles.methodCardText}>
                <AppText variant="title" color={method === 'agent' ? colors.gold : colors.text}>عبر وكيلك</AppText>
                <AppText variant="caption" color={colors.textSecondary}>تسليم نقدي / تحويل محلي</AppText>
              </View>
              {method === 'agent' && <View style={styles.methodActiveDot} />}
            </Card>
          ) : null}
        </View>

        {method === 'usdt' ? (
          <>
            <AppText variant="label">شبكة USDT</AppText>
            <View style={styles.segmented}>
              {(['trc20', 'bep20'] as const).map((item) => (
                <Card
                  key={item}
                  padded
                  onPress={loading ? undefined : () => setNetwork(item)}
                  style={[styles.segment, network === item && styles.segmentActive]}
                  glowColor={network === item ? colors.primaryGlow : undefined}
                >
                  <AppText variant="bodyStrong" color={network === item ? colors.text : colors.textSecondary}>
                    {item === 'trc20' ? 'TRC20' : 'BEP20'}
                  </AppText>
                </Card>
              ))}
            </View>
            <AppText variant="label">عنوان محفظة USDT</AppText>
            <TextInput
              style={styles.inputField}
              value={address}
              onChangeText={setAddress}
              placeholder={network === 'trc20' ? 'عنوان TRC20 (يبدأ بـ T)' : 'عنوان BEP20 (يبدأ بـ 0x)'}
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
              maxLength={60}
            />
          </>
        ) : null}

        <AppText variant="label">المبلغ المراد سحبه (Diamond)</AppText>
        <View style={styles.amountInputRow}>
          <TextInput
            style={[styles.inputField, styles.amountInput]}
            value={amount}
            onChangeText={setAmount}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.textSecondary}
            editable={!loading}
          />
          <Button
            label="الكل"
            onPress={() => setAmount(String(balance))}
            variant="ghost"
            size="sm"
            disabled={loading}
            style={styles.maxButton}
          />
        </View>

        <Card padded style={styles.mathCard}>
          <View style={styles.mathRow}>
            <AppText variant="label">المبلغ المُدخل</AppText>
            <AppText variant="bodyStrong" color={colors.teal}>{Number.isSafeInteger(diamonds) ? diamonds.toLocaleString() : 0} Diamond</AppText>
          </View>
          <View style={styles.mathRow}>
            <AppText variant="label">المبلغ الإجمالي</AppText>
            <AppText variant="bodyStrong" color={colors.gold}>${grossUsd.toFixed(2)}</AppText>
          </View>
          <View style={styles.mathRow}>
            <AppText variant="label">رسوم السحب ({feePercent.toFixed(2)}%)</AppText>
            <AppText variant="bodyStrong" color={colors.danger}>−${feeUsd.toFixed(2)}</AppText>
          </View>
          <View style={styles.mathDivider} />
          <View style={styles.mathRowHighlight}>
            <AppText variant="title">صافي ما ستستلمه</AppText>
            <AppText variant="numeric" color={colors.success}>${netUsd.toFixed(2)}</AppText>
          </View>
          <AppText variant="caption" color={colors.textSecondary} style={styles.mathHint}>
            الحد الأدنى: ${minimumUsd.toFixed(0)} · الحد اليومي: ${maxDailyUsd.toLocaleString()}$
          </AppText>
          {belowMinimum && (
            <AppText variant="caption" color={colors.danger} style={styles.warningText}>
              أقل من الحد الأدنى (${minimum.toLocaleString()} Diamond)
            </AppText>
          )}
        </Card>

        <View style={styles.sheetActions}>
          <Button label="إلغاء" onPress={onClose} variant="ghost" size="md" fullWidth disabled={loading} />
          <Button
            label="تقديم طلب السحب"
            onPress={submit}
            variant="primary"
            size="md"
            fullWidth
            loading={loading}
            disabled={loading || belowMinimum || diamonds <= 0 || diamonds > balance || netUsd > maxDailyUsd}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1 },
  scrollContent: { paddingHorizontal: space.lg, paddingBottom: 118 },
  pageHeader: { marginTop: space.sm, marginBottom: space.md },
  errorCard: { marginTop: space.md, marginBottom: space.md },
  errorContent: { alignItems: 'center', gap: space.md },
  retryButton: { marginTop: space.xs },
  loadingCard: { marginTop: space.md, marginBottom: space.md, gap: space.sm },
  skeletonBlock: { marginTop: space.xs },
  gateCard: { marginTop: space.md, marginBottom: space.md },
  gateContent: { alignItems: 'center', gap: space.md },
  gateIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: colors.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  gateText: { maxWidth: 280 },
  agentCard: { marginTop: space.md, marginBottom: space.md },
  agentContent: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  balanceHero: { marginTop: space.md, marginBottom: space.lg },
  balanceCard: {
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingHorizontal: space.lg,
    paddingVertical: space.xl,
    gap: space.sm,
  },
  balanceItem: { flex: 1, flexBasis: 0, minWidth: 0, alignItems: 'center', gap: 2 },
  balanceIcon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
    borderWidth: 1,
  },
  balanceIconGold: {
    backgroundColor: colors.goldHaze,
    borderColor: colors.goldLine,
    shadowColor: colors.gold,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  balanceIconTeal: {
    backgroundColor: colors.tealHaze,
    borderColor: colors.tealLine,
    shadowColor: colors.teal,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  balanceValue: { marginTop: 3, lineHeight: 38 },
  balanceDivider: { width: 1, alignSelf: 'stretch', marginVertical: space.sm, backgroundColor: colors.glassEdge },
  balanceHint: { marginTop: 2, textAlign: 'center' },
  quickActions: { gap: space.sm, marginBottom: space.lg },
  quickNav: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  quickNavChip: {
    flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, borderRadius: radius.md, borderWidth: 1,
  },
  quickAction: { width: '100%' },
  quickContent: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  quickText: { flex: 1, minWidth: 0, alignItems: 'flex-end', gap: 2 },
  eligibilityCard: { marginBottom: space.lg },
  eligibilityContent: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  eligibilityText: { flex: 1, minWidth: 0, lineHeight: 21 },
  conversionCard: { marginBottom: space.lg },
  conversionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.md },
  ratePill: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  conversionCopy: { marginBottom: space.md, lineHeight: 22 },
  conversionPreview: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  conversionSide: { alignItems: 'flex-end', gap: space.xs },
  conversionArrow: { opacity: 0.6 },
  conversionButton: { marginTop: space.md },
  noticeCard: { marginBottom: space.lg },
  noticeCopy: { marginTop: space.sm, lineHeight: 22 },
  noticeList: { gap: space.md, marginTop: space.md },
  noticeItem: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  noticeBullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.gold,
    marginTop: 8,
    flexShrink: 0,
  },
  emptyCard: { marginTop: space.md, marginBottom: space.md },
  historyCard: { marginTop: space.md },
  withdrawalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.md },
  withdrawalInfo: { alignItems: 'flex-end', gap: 2 },
  withdrawalAmounts: { alignItems: 'flex-end', gap: 2 },
  transactionRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  transactionTile: {
    width: 34,
    height: 34,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transactionInfo: { flex: 1, minWidth: 0, alignItems: 'flex-end', gap: 2 },
  transactionAmount: { textAlign: 'right' },
  separator: { height: 1, backgroundColor: colors.borderSoft, opacity: 0.5, marginHorizontal: space.md },
  sheetContent: { paddingTop: space.sm, gap: space.lg },
  compactBalance: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
  methodCards: { gap: space.sm, marginBottom: space.md },
  methodCard: { flex: 1 },
  methodCardActive: { borderColor: colors.primary, borderWidth: 2 },
  methodCardIcon: { marginBottom: space.xs },
  methodCardText: { alignItems: 'flex-end', gap: 2, flex: 1 },
  methodActiveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    alignSelf: 'center',
    marginTop: space.xs,
  },
  instructionsCard: { marginBottom: space.md },
  amountInputRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  inputField: {
    flex: 1,
    minHeight: 52,
    color: colors.text,
    fontSize: 15,
    fontFamily: fonts.regular,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  amountInput: { flex: 1 },
  amountCurrency: { paddingHorizontal: space.md },
  mathCard: { marginTop: space.md, marginBottom: space.md },
  mathRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.xs },
  mathRowHighlight: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.sm },
  mathDivider: { height: 1, backgroundColor: colors.borderSoft, opacity: 0.5, marginVertical: space.sm },
  mathHint: { marginTop: space.xs, textAlign: 'center' },
  warningText: { marginTop: space.xs, textAlign: 'center' },
  proofPicker: {
    aspectRatio: 1,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    borderStyle: 'dashed',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceGlass,
  },
  proofPreview: { width: '100%', height: '100%' },
  proofPlaceholder: { alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' },
  segmented: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  segment: { flex: 1, alignItems: 'center' },
  segmentActive: { 
    shadowColor: colors.primaryGlow,
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  conversionRateCard: { borderRadius: radius.xl, overflow: 'hidden', marginBottom: space.lg },
  conversionRateRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, padding: space.lg },
  conversionRateSide: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  conversionRateValue: { marginTop: space.xs, textAlign: 'center' },
  maxButton: { minWidth: 70 },
  sheetActions: { flexDirection: 'row', gap: space.sm, marginTop: space.lg, flexWrap: 'wrap' },
});