import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, HeartHandshake, MessageCircle, Settings2 } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { getPublicFeatureFlag } from '@/lib/featureFlags';
import { colors, gradients, radius, space } from '@/lib/theme';
import {
  AppText,
  Avatar,
  Button,
  Card,
  EmptyState,
  GlowBadge,
  IconTile,
  LevelBadge,
  PressableScale,
  Reveal,
  Screen,
} from '@/components/ui';

type Suggestion = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  level: number | null;
  score: number;
  reason: string;
  last_interaction_at: string | null;
};

export default function SoulmateScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [optedOut, setOptedOut] = useState(false);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [optBusy, setOptBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const flag = await getPublicFeatureFlag('feature_soulmate_simple');
      if (!flag) {
        setEnabled(false);
        setItems([]);
        return;
      }
      setEnabled(true);
      const { data, error: rpcError } = await supabase.rpc('get_soulmate_suggestions', { p_limit: 12 });
      if (rpcError) throw rpcError;
      const payload = data as any;
      setOptedOut(Boolean(payload?.opted_out));
      setItems(Array.isArray(payload?.items) ? payload.items : []);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الاقتراحات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const startChat = async (userId: string) => {
    try {
      setBusyId(userId);
      const { data, error: rpcError } = await supabase.rpc('create_private_conversation', {
        p_other_user_id: userId,
      });
      if (rpcError) throw rpcError;
      if (data) router.push(`/messages/${data}`);
    } catch (e: any) {
      setError(e?.message || 'تعذر بدء المحادثة');
    } finally {
      setBusyId(null);
    }
  };

  const toggleOptOut = async () => {
    try {
      setOptBusy(true);
      const next = !optedOut;
      const { error: rpcError } = await supabase.rpc('set_soulmate_opt_out', { p_opt_out: next });
      if (rpcError) throw rpcError;
      setOptedOut(next);
      if (!next) await load();
      else setItems([]);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحديث الخصوصية');
    } finally {
      setOptBusy(false);
    }
  };

  return (
    <Screen ambientVariant="warm">
      <View style={styles.header}>
        <PressableScale onPress={() => router.back()} accessibilityLabel="رجوع" hitSlop={6} style={styles.headerButton}>
          <ChevronRight size={20} color={colors.textSecondary} />
        </PressableScale>
        <AppText variant="h2" style={styles.headerTitle}>توأم الروح</AppText>
        <PressableScale
          onPress={() => void toggleOptOut()}
          disabled={optBusy}
          accessibilityLabel={optedOut ? 'تفعيل الاقتراحات' : 'إيقاف الاقتراحات'}
          hitSlop={6}
          style={[styles.headerButton, optedOut && styles.headerButtonActive]}
        >
          <Settings2 size={18} color={optedOut ? colors.gold : colors.textSecondary} />
        </PressableScale>
      </View>

      {!enabled && !loading ? (
        <View style={styles.centerPad}>
          <EmptyState
            icon={<HeartHandshake size={24} color={colors.gold} />}
            title="الميزة غير مفعّلة حالياً"
            caption="سيتم تفعيل اقتراحات توأم الروح عند توفرها."
          />
        </View>
      ) : optedOut ? (
        <View style={styles.centerPad}>
          <EmptyState
            icon={<HeartHandshake size={24} color={colors.textMuted} />}
            title="اقتراحات توأم الروح متوقفة"
            caption="لقد أوقفت الاقتراحات. يمكنك تفعيلها مرة أخرى من زر الإعدادات بالأعلى."
            actionLabel={optBusy ? '...' : 'تفعيل الاقتراحات'}
            onAction={toggleOptOut}
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.user_id}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.gold} colors={[colors.gold]} />}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={(
            <Reveal index={0}>
              <Card padded={false} radiusSize="lg" glowColor={colors.goldGlow} style={styles.heroCard}>
                <LinearGradient
                  colors={gradients.heroWarm}
                  start={{ x: 1, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
                <View style={styles.heroInner}>
                  <IconTile color={colors.gold} size={44} radiusSize="sm">
                    <HeartHandshake size={22} color={colors.gold} />
                  </IconTile>
                  <View style={styles.heroCopy}>
                    <GlowBadge label="اقتراحات لك" color={colors.gold} />
                    <AppText variant="bodyStrong" style={styles.heroTitle}>أشخاص قد ترتاح لهم</AppText>
                    <AppText variant="caption" color={colors.textSecondary}>
                      ابدأ محادثة، أو تابع إلى الملف لتعرف أكثر قبل أن تقرر.
                    </AppText>
                  </View>
                </View>
              </Card>
            </Reveal>
          )}
          ListEmptyComponent={!loading ? (
            <EmptyState
              icon={<HeartHandshake size={24} color={colors.primary} />}
              title={error ? 'تعذر التحميل' : 'لا توجد اقتراحات حالياً'}
              caption={error || 'عندما تتبادل الهدايا مع أشخاص جدد، قد تظهر اقتراحات هنا.'}
              actionLabel={error ? 'إعادة المحاولة' : undefined}
              onAction={error ? load : undefined}
            />
          ) : null}
          renderItem={({ item, index }) => (
            <Reveal index={Math.min(index + 1, 6)}>
              <Card padded={false} radiusSize="lg" style={styles.itemCard}>
                <View style={styles.itemRow}>
                  <Avatar
                    uri={item.avatar_url}
                    name={item.display_name || item.username}
                    size={52}
                    ringColor={colors.glassEdge}
                    ringWidth={1}
                  />
                  <View style={styles.itemCopy}>
                    <View style={styles.nameRow}>
                      <AppText variant="bodyStrong" numberOfLines={1} style={styles.name}>
                        {item.display_name || item.username}
                      </AppText>
                      {typeof item.level === 'number' && <LevelBadge level={item.level} size="sm" />}
                    </View>
                    <AppText variant="micro" color={colors.textMuted} numberOfLines={1}>@{item.username}</AppText>
                    <AppText variant="caption" color={colors.teal} numberOfLines={2} style={styles.reason}>
                      {item.reason}
                    </AppText>
                  </View>
                </View>
                <View style={styles.itemActions}>
                  <View style={styles.actionSlot}>
                    <Button
                      label={busyId === item.user_id ? '...' : 'ابدأ محادثة'}
                      variant="primary"
                      size="sm"
                      fullWidth
                      icon={<MessageCircle size={15} color={colors.text} />}
                      onPress={() => void startChat(item.user_id)}
                      disabled={busyId === item.user_id}
                    />
                  </View>
                  <View style={styles.actionSlot}>
                    <Button
                      label="الملف"
                      variant="ghost"
                      size="sm"
                      fullWidth
                      onPress={() => router.push(`/user/${item.user_id}`)}
                    />
                  </View>
                </View>
              </Card>
            </Reveal>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.glassLine,
  },
  headerButtonActive: { borderColor: colors.goldLine, backgroundColor: colors.goldHaze },
  headerTitle: { flex: 1, minWidth: 0 },
  centerPad: { flex: 1, paddingHorizontal: space.lg, justifyContent: 'center' },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.sm },
  heroCard: { overflow: 'hidden', marginBottom: 4 },
  heroInner: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  heroCopy: { flex: 1, minWidth: 0, gap: 3 },
  heroTitle: { marginTop: 2 },
  itemCard: { padding: space.md },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  itemCopy: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1 },
  reason: { marginTop: 4 },
  itemActions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  actionSlot: { flex: 1, minWidth: 0 },
});
