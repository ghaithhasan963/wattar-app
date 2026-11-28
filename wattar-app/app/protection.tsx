import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Check, ShieldCheck, X } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { supabase, callFunction } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';

interface ProtectionProductPublic {
  id: string;
  kind: 'anti_kick' | 'anti_ban';
  mode: 'permanent' | 'subscription' | 'bundle';
  name_ar: string;
  price_coins: number;
  duration_days: number | null;
}

interface MyProtection {
  kind: 'anti_kick' | 'anti_ban';
  name_ar: string;
  permanent: boolean;
  expires_at: string | null;
  active: boolean;
}

const kindLabels: Record<string, string> = {
  anti_kick: 'مانع الطرد',
  anti_ban: 'مانع الحظر',
};

const kindDescriptions: Record<string, string> = {
  anti_kick: 'يمنع إدارة الغرفة (المالك والمشرفون) من طردك من الغرفة.',
  anti_ban: 'يمنع إدارة الغرفة (المالك والمشرفون) من حظرك من الغرفة.',
};

export default function ProtectionScreen() {
  const router = useRouter();
  const { profile, loadProfile } = useAuthStore();
  const [products, setProducts] = useState<ProtectionProductPublic[]>([]);
  const [myProtections, setMyProtections] = useState<MyProtection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const purchaseAttempt = useRef<{ productId: string; key: string } | null>(null);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const loadProtections = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [productsResult, myResult] = await Promise.all([
        supabase.rpc('get_public_protection_products'),
        supabase.rpc('get_my_protections'),
      ]);
      if (productsResult.error) throw productsResult.error;
      if (myResult.error) throw myResult.error;
      setProducts((productsResult.data ?? []) as ProtectionProductPublic[]);
      setMyProtections((myResult.data ?? []) as MyProtection[]);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل منتجات الحماية.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProtections();
  }, [loadProtections]);

  const balance = profile?.balance_gold ?? 0;
  const activeByKind: Record<string, MyProtection | undefined> = {};
  for (const p of myProtections) activeByKind[p.kind] = p;

  const purchase = async (product: ProtectionProductPublic) => {
    if (busyId) return;
    const current = activeByKind[product.kind];
    const permanent = product.mode === 'permanent';
    const stacking = current && product.mode !== 'permanent' && (current.expires_at !== null || current.permanent);
    const note = permanent
      ? current?.permanent
        ? 'لديك حماية دائمة من هذا النوع بالفعل.'
        : 'حماية دائمة — بلا تاريخ انتهاء.'
      : stacking
        ? 'ستُمدد مدة حمايتك الحالية من تاريخ انتهائها.'
        : 'حماية لفترة محدودة تبدأ من الآن.';
    Alert.alert(
      `شراء ${product.name_ar}`,
      `السعر: ${product.price_coins.toLocaleString()} كوين.\n${note}`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'تأكيد الشراء',
          style: 'default',
          onPress: () => void confirmPurchase(product),
        },
      ],
    );
  };

  const confirmPurchase = async (product: ProtectionProductPublic) => {
    if (busyId) return;
    setBusyId(product.id);
    try {
      if (purchaseAttempt.current?.productId !== product.id) {
        purchaseAttempt.current = {
          productId: product.id,
          key: `prot-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`,
        };
      }
      const result = await callFunction<{ success?: boolean; error?: string; message?: string }>(
        'protection-purchase',
        { product_id: product.id },
        purchaseAttempt.current.key,
      );
      if (!result?.success) {
        throw new Error(result?.message || 'تعذر إتمام الشراء.');
      }
      purchaseAttempt.current = null;
      await Promise.all([loadProtections(), loadProfile()]);
      Alert.alert('تم تأكيد الطلب', `تم تفعيل ${product.name_ar}.`);
    } catch (caught: unknown) {
      Alert.alert('تعذر شراء الحماية', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setBusyId(null);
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
          <AppText variant="h1" style={styles.title}>حمايات الغرف</AppText>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Reveal index={0}>
            <Card padded style={styles.hero}>
              <View style={styles.heroIcon}>
                <ShieldCheck size={24} color={colors.teal} />
              </View>
              <AppText variant="h2" color={colors.text} align="center" style={styles.heroTitle}>
                أدوات الحماية المدفوعة
              </AppText>
              <AppText variant="caption" color={colors.textSecondary} align="center" style={styles.heroCopy}>
                مانع الطرد ومانع الحظر — دائم أو اشتراك أو باقة، تُشترى بكوين من محفظتك فقط. تمنع إدارة الغرفة (المالك والمشرفون) فقط؛ لا تنفع ضد قرار الإدارة والمخالفات الجسيمة.
              </AppText>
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

          {myProtections.length > 0 ? (
            <Reveal index={2}>
              <Card padded style={styles.activeCard}>
                {myProtections.map((p, index) => (
                  <View key={p.kind} style={[styles.activeRow, index > 0 && styles.activeRowSpaced]}>
                    <Check size={16} color={p.active ? colors.teal : colors.textSecondary} />
                    <AppText variant="caption" color={p.active ? colors.teal : colors.textSecondary} align="right" style={styles.activeTitle}>
                      {kindLabels[p.kind] ?? p.kind} —{' '}
                      {p.active
                        ? p.permanent
                          ? 'دائم'
                          : `ينتهي في ${new Date(p.expires_at as string).toLocaleDateString('ar', { year: 'numeric', month: 'long', day: 'numeric' })}`
                        : 'منتهي'}
                    </AppText>
                  </View>
                ))}
              </Card>
            </Reveal>
          ) : null}

          {error ? (
            <Reveal index={2}>
              <Card padded style={styles.errorCard}>
                <AppText variant="body" color={colors.danger} align="right">{error}</AppText>
                <Button label="إعادة المحاولة" onPress={() => void loadProtections()} variant="ghost" size="sm" style={styles.retryButton} />
              </Card>
            </Reveal>
          ) : null}

          <Reveal index={3}>
            <SectionHeader title="المنتجات المتاحة" caption="الأسعار تحددها إدارة Wattar" accentColor={colors.teal} />
          </Reveal>

          {loading ? (
            <View style={styles.skeletonList}>
              {[...Array(3)].map((_, i) => (
                <Card key={i} padded style={styles.skeletonCard}>
                  <Skeleton width="60%" height={14} borderRadius={radius.xs} />
                  <Skeleton width="100%" height={12} borderRadius={radius.xs} style={{ marginTop: space.sm }} />
                  <Skeleton width="100%" height={40} borderRadius={radius.md} style={{ marginTop: space.md }} />
                </Card>
              ))}
            </View>
          ) : products.length === 0 && !error ? (
            <Reveal index={4}>
              <Card padded style={styles.emptyCard}>
                <EmptyState
                  icon={<ShieldCheck size={24} color={colors.textSecondary} />}
                  title="لا توجد منتجات متاحة حالياً"
                  caption="تحقق لاحقاً عند توفر منتجات حماية."
                />
              </Card>
            </Reveal>
          ) : (
            products.map((product, index) => {
              const busy = busyId === product.id;
              const canAfford = balance >= product.price_coins;
              const current = activeByKind[product.kind];
              const alreadyPermanent = product.mode === 'permanent' && current?.permanent;
              const buttonLabel = busy
                ? 'جارٍ إتمام الطلب...'
                : alreadyPermanent
                  ? 'لديك حماية دائمة من هذا النوع'
                  : canAfford
                    ? 'شراء بعملة Coin'
                    : 'رصيد Coin غير كافٍ';
              return (
                <Reveal key={product.id} index={Math.min(index + 4, 8)}>
                  <Card padded style={styles.planCard}>
                    <View style={styles.planHeading}>
                      <View style={styles.planIcon}>
                        <ShieldCheck size={18} color={colors.teal} />
                      </View>
                      <View style={styles.planCopy}>
                        <AppText variant="title" color={colors.text} align="right">{product.name_ar}</AppText>
                        <AppText variant="micro" color={colors.textSecondary} align="right">
                          {product.mode === 'permanent'
                            ? 'دائم — بلا تاريخ انتهاء'
                            : `${product.duration_days} يومًا · تُمدد من تاريخ الانتهاء`}
                        </AppText>
                      </View>
                      <AppText variant="bodyStrong" color={colors.gold}>
                        {product.price_coins.toLocaleString()} Coin
                      </AppText>
                    </View>

                    <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.kindDesc}>
                      {kindDescriptions[product.kind] ?? ''}
                    </AppText>

                    <Button
                      label={buttonLabel}
                      onPress={() => void purchase(product)}
                      disabled={!canAfford || busyId !== null || alreadyPermanent}
                      loading={busy}
                      variant={canAfford && !alreadyPermanent ? 'primary' : 'ghost'}
                      size="md"
                      fullWidth
                      style={styles.buyButton}
                    />

                    {busyId !== null && !busy ? (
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
              الحمايات تُشترى حصراً بكوين من محفظتك ولا تتضمن أي دفع حقيقي عبر متجر التطبيقات. قرار الإدارة والمخالفات الجسيمة يتجاوز كل الحمايات.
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
  hero: { alignItems: 'center', marginBottom: space.md, borderColor: colors.tealEdge },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tealSoft,
    marginBottom: space.sm,
  },
  heroTitle: { marginBottom: space.xs },
  heroCopy: { lineHeight: 20, maxWidth: 320 },
  balanceCard: { marginBottom: space.md },
  balanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activeCard: { marginBottom: space.md, borderColor: colors.tealEdge, backgroundColor: colors.tealSoft },
  activeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  activeRowSpaced: { marginTop: space.sm },
  activeTitle: { flex: 1 },
  errorCard: { alignItems: 'flex-end', gap: space.sm, marginBottom: space.md },
  retryButton: { alignSelf: 'flex-start' },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: 0 },
  emptyCard: { marginBottom: space.md },
  planCard: { marginBottom: space.sm },
  planHeading: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  planIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tealSoft,
  },
  planCopy: { flex: 1, gap: 2, alignItems: 'flex-end' },
  kindDesc: { marginTop: space.sm, lineHeight: 20 },
  buyButton: { marginTop: space.md },
  busyNote: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.sm },
  disclaimer: { marginTop: space.md, lineHeight: 18, paddingHorizontal: space.xs },
});
