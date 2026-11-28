import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeartHandshake, MessageCircle, Settings2, X } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { getPublicFeatureFlag } from '@/lib/featureFlags';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import { AppText, Avatar, Button, Card, EmptyState, IconButton, LevelBadge } from '@/components/ui';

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
  const insets = useSafeAreaInsets();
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
    <View style={styles.root}>
      <LinearGradient colors={gradients.screen} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <IconButton size={42} accessibilityLabel="رجوع" onPress={() => router.back()}>
          <X size={20} color={colors.text} />
        </IconButton>
        <AppText variant="title">توأم الروح</AppText>
        <IconButton size={42} accessibilityLabel="إعدادات الخصوصية" onPress={toggleOptOut}>
          <Settings2 size={18} color={optedOut ? colors.gold : colors.text} />
        </IconButton>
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
          ListHeaderComponent={(
            <Card padded={false} radiusSize="lg" style={styles.heroCard}>
              <LinearGradient colors={gradients.cardGlow} style={StyleSheet.absoluteFill} />
              <View style={styles.heroInner}>
                <View style={styles.heroIcon}><HeartHandshake size={22} color={colors.primary} /></View>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong">اقتراحات خفيفة بناءً على تفاعلك</AppText>
                  <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                    أشخاص تبادلتم الهدايا مؤخرًا. يمكنك بدء محادثة أو تجاهل الاقتراح.
                  </AppText>
                </View>
              </View>
            </Card>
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
          renderItem={({ item }) => (
            <Card padded={false} radiusSize="lg" style={styles.itemCard}>
              <View style={styles.itemRow}>
                <Avatar uri={item.avatar_url} name={item.display_name || item.username} size={52} />
                <View style={styles.itemCopy}>
                  <View style={styles.nameRow}>
                    <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                      {item.display_name || item.username}
                    </AppText>
                    {typeof item.level === 'number' && <LevelBadge level={item.level} size="sm" />}
                  </View>
                  <AppText variant="micro" color={colors.textMuted} numberOfLines={1}>@{item.username}</AppText>
                  <AppText variant="caption" color={colors.teal} style={{ marginTop: 4 }}>{item.reason}</AppText>
                </View>
              </View>
              <View style={styles.itemActions}>
                <Button
                  label={busyId === item.user_id ? '...' : 'ابدأ محادثة'}
                  variant="primary"
                  size="sm"
                  icon={<MessageCircle size={15} color={colors.text} />}
                  onPress={() => startChat(item.user_id)}
                  disabled={busyId === item.user_id}
                />
                <Button
                  label="الملف"
                  variant="ghost"
                  size="sm"
                  onPress={() => router.push(`/user/${item.user_id}`)}
                />
              </View>
            </Card>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: space.lg, paddingBottom: 12,
  },
  centerPad: { flex: 1, paddingHorizontal: space.lg, justifyContent: 'center' },
  list: { paddingHorizontal: space.lg, paddingBottom: 40, gap: 10 },
  heroCard: { overflow: 'hidden', borderColor: colors.borderStrong, marginBottom: 4 },
  heroInner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  heroIcon: {
    width: 42, height: 42, borderRadius: 14, backgroundColor: colors.primarySoft,
    borderWidth: 1, borderColor: colors.primary + '35', alignItems: 'center', justifyContent: 'center',
  },
  itemCard: { padding: 14, borderColor: colors.borderSoft },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemCopy: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
});
