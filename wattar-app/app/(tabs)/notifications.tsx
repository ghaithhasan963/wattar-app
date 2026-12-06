import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BadgeCheck, Bell, CheckCheck, ChevronLeft, Gift, MessageCircle, Mic, UserCheck, UserPlus, Wallet } from 'lucide-react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

interface NotificationRow {
  id: string;
  event_type: string;
  actor_id: string | null;
  title: string;
  body: string;
  route: string | null;
  read_at: string | null;
  created_at: string;
  actor_name?: string | null;
  actor_avatar?: string | null;
}

interface ActorRow {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

type FilterKey = 'all' | 'unread' | 'messages' | 'gifts' | 'transactions' | 'community';

const filters: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'الكل' },
  { key: 'unread', label: 'غير مقروء' },
  { key: 'messages', label: 'رسائل' },
  { key: 'gifts', label: 'هدايا' },
  { key: 'transactions', label: 'معاملات' },
  { key: 'community', label: 'مجتمع' },
];

const eventColors: Record<string, string> = {
  friend_request: colors.primary,
  friend_accepted: colors.teal,
  private_message: colors.primaryLight,
  room_invitation: colors.gold,
  new_follower: colors.primary,
  gift_received: colors.gold,
  deposit_update: colors.success,
  withdrawal_update: colors.teal,
  host_update: colors.teal,
  membership_update: colors.gold,
};

function dayKey(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'اليوم';
  if (date.toDateString() === yesterday.toDateString()) return 'أمس';
  return date.toLocaleDateString('ar', { day: 'numeric', month: 'long', year: 'numeric' });
}

function matchesFilter(item: NotificationRow, filter: FilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'unread') return !item.read_at;
  if (filter === 'messages') return item.event_type === 'private_message';
  if (filter === 'gifts') return item.event_type === 'gift_received';
  if (filter === 'transactions') {
    return item.event_type === 'deposit_update' || item.event_type === 'withdrawal_update';
  }
  return ['friend_request', 'friend_accepted', 'new_follower', 'room_invitation', 'host_update', 'dice_challenge']
    .includes(item.event_type);
}

export default function NotificationsScreen() {
  const router = useRouter();
  const profileId = useAuthStore((state) => state.profile?.id);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [filter, setFilter] = useState<FilterKey>('all');

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const loadNotifications = useCallback(async (showLoader = false) => {
    if (!profileId) return;
    if (showLoader) setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from('user_notifications')
        .select('id, event_type, actor_id, title, body, route, read_at, created_at')
        .eq('user_id', profileId)
        .order('created_at', { ascending: false })
        .limit(120);
      if (error) throw error;
      const rows = (data ?? []) as NotificationRow[];
      const actorIds = Array.from(new Set(rows.map((row) => row.actor_id).filter(Boolean))) as string[];
      let actors: Record<string, ActorRow> = {};
      if (actorIds.length) {
        const { data: actorRows } = await supabase
          .from('users')
          .select('id, username, display_name, avatar_url')
          .in('id', actorIds);
        actors = ((actorRows ?? []) as ActorRow[]).reduce<Record<string, ActorRow>>((map, actor) => {
          map[actor.id] = actor;
          return map;
        }, {});
      }
      setNotifications(rows.map((row) => {
        const actor = row.actor_id ? actors[row.actor_id] : undefined;
        return {
          ...row,
          actor_name: actor ? (actor.display_name || actor.username) : null,
          actor_avatar: actor?.avatar_url ?? null,
        };
      }));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'تعذر تحميل الإشعارات.';
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void loadNotifications(true);
    if (!profileId) return;
    const channel: RealtimeChannel = supabase
      .channel(`notifications:${profileId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'user_notifications',
        filter: `user_id=eq.${profileId}`,
      }, () => { void loadNotifications(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadNotifications, profileId]);

  const unreadCount = notifications.filter((item) => !item.read_at).length;

  const sections = useMemo(() => {
    const filtered = notifications.filter((item) => matchesFilter(item, filter));
    const grouped: Array<{ title: string; data: NotificationRow[] }> = [];
    filtered.forEach((item) => {
      const key = dayKey(item.created_at);
      const last = grouped[grouped.length - 1];
      if (last && last.title === key) last.data.push(item);
      else grouped.push({ title: key, data: [item] });
    });
    return grouped;
  }, [filter, notifications]);

  const markAllRead = async () => {
    if (!profileId || markingAll) return;
    const unreadIds = notifications.filter((item) => !item.read_at).map((item) => item.id);
    if (!unreadIds.length) return;
    setMarkingAll(true);
    try {
      const { error } = await supabase
        .from('user_notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', profileId)
        .is('read_at', null);
      if (error) throw error;
      await loadNotifications();
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : 'تعذر تحديث الإشعارات.');
    } finally {
      setMarkingAll(false);
    }
  };

  const openNotification = async (item: NotificationRow) => {
    if (!profileId) return;
    if (!item.read_at) {
      const { error } = await supabase
        .from('user_notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', item.id)
        .eq('user_id', profileId);
      if (error) {
        setLoadError(error.message);
        return;
      }
      setNotifications((current) => current.map((notification) =>
        notification.id === item.id ? { ...notification, read_at: new Date().toISOString() } : notification));
    }
    const route = resolveNotificationRoute(item.route);
    if (route) router.push(route);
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
          <View style={styles.headerCopy}>
            <AppText variant="h1" align="right">الإشعارات</AppText>
            <AppText variant="caption" color={colors.textSecondary} align="right">
              {unreadCount > 0 ? `${unreadCount} إشعار غير مقروء` : 'كل شيء مقروء'}
            </AppText>
          </View>
          <Pressable
            style={[styles.markAllButton, markingAll && styles.disabled]}
            onPress={() => void markAllRead()}
            disabled={markingAll || unreadCount === 0}
            accessibilityRole="button"
            accessibilityLabel="تعليم الكل كمقروء"
          >
            {markingAll ? <ActivityIndicator size="small" color={colors.primary} /> : <CheckCheck size={19} color={colors.primary} />}
          </Pressable>
        </View>

        <View style={styles.filterWrap}>
          <View style={styles.filterRow}>
            {filters.map((item) => {
              const active = filter === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={({ pressed }) => [styles.filterChip, active && styles.filterChipActive, pressed && { opacity: 0.8 }]}
                  onPress={() => setFilter(item.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <AppText variant="micro" color={active ? colors.inkTeal : colors.textSecondary}>{item.label}</AppText>
                  {item.key === 'unread' && unreadCount > 0 ? (
                    <View style={styles.filterBadge}><AppText variant="micro" color={colors.text}>{unreadCount}</AppText></View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        {loadError ? (
          <Card padded style={styles.errorCard} onPress={() => void loadNotifications(true)}>
            <AppText variant="body" color={colors.danger} align="right">{loadError}</AppText>
            <AppText variant="caption" color={colors.textSecondary} align="right">اضغط لإعادة المحاولة</AppText>
          </Card>
        ) : null}

        {loading && notifications.length === 0 ? (
          <View style={styles.skeletonList}>
            {[...Array(5)].map((_, i) => (
              <Card key={i} padded style={styles.skeletonCard}>
                <View style={styles.skeletonRow}>
                  <Skeleton width={44} height={44} borderRadius={radius.md} />
                  <View style={styles.skeletonLines}>
                    <Skeleton width="60%" height={14} borderRadius={radius.xs} />
                    <Skeleton width="90%" height={10} borderRadius={radius.xs} />
                    <Skeleton width="40%" height={8} borderRadius={radius.xs} />
                  </View>
                </View>
              </Card>
            ))}
          </View>
        ) : sections.length === 0 ? (
          <View style={styles.state}>
            <EmptyState
              icon={<Bell size={28} color={colors.primary} />}
              title={filter === 'all' ? 'لا توجد إشعارات بعد' : 'لا توجد إشعارات في هذا القسم'}
              caption="سنُظهر هنا أسماء المرسلين وتفاصيل الرسائل والهدايا وتحديثات المعاملات."
            />
          </View>
        ) : (
          <SectionList
            sections={sections.map((section) => ({ ...section, title: section.title }))}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            stickySectionHeadersEnabled={false}
            onRefresh={() => void loadNotifications(true)}
            refreshing={loading}
            renderSectionHeader={({ section }) => (
              <View style={styles.sectionHeader}>
                <View style={styles.sectionLine} />
                <AppText variant="micro" color={colors.textSecondary}>{formatDayLabel(section.data[0]?.created_at ?? new Date().toISOString())}</AppText>
                <View style={styles.sectionLine} />
              </View>
            )}
            renderItem={({ item, index }) => (
              <Reveal index={Math.min(index, 6)}>
                <Pressable
                  style={[styles.notification, !item.read_at && styles.unread]}
                  onPress={() => void openNotification(item)}
                  accessibilityRole="button"
                >
                  <View style={[styles.notificationIcon, { backgroundColor: `${eventColors[item.event_type] ?? colors.primary}22` }]}>
                    {item.actor_avatar ? (
                      <Image source={{ uri: item.actor_avatar }} style={styles.actorAvatar} />
                    ) : (
                      <EventIcon type={item.event_type} />
                    )}
                  </View>
                  <View style={styles.notificationCopy}>
                    <View style={styles.notificationTitleRow}>
                      <AppText variant="label" color={colors.text} numberOfLines={1} style={styles.notificationTitle}>{item.title}</AppText>
                      {!item.read_at && <View style={styles.unreadDot} />}
                    </View>
                    <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} align="right">{item.body}</AppText>
                    <View style={styles.metaRow}>
                      {item.actor_name ? (
                        <AppText variant="micro" color={colors.gold} numberOfLines={1} style={styles.actorName}>{item.actor_name}</AppText>
                      ) : null}
                      <AppText variant="micro" color={colors.textSecondary}>
                        {new Date(item.created_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}
                      </AppText>
                    </View>
                  </View>
                  <ChevronLeft size={16} color={colors.textSecondary} />
                </Pressable>
              </Reveal>
            )}
          />
        )}
      </Animated.View>
    </Screen>
  );
}

function EventIcon({ type }: { type: string }) {
  const color = eventColors[type] ?? colors.primary;
  if (type === 'private_message') return <MessageCircle size={19} color={color} />;
  if (type === 'gift_received') return <Gift size={19} color={color} />;
  if (type === 'room_invitation') return <Mic size={19} color={color} />;
  if (type === 'new_follower') return <UserPlus size={19} color={color} />;
  if (type === 'friend_request' || type === 'friend_accepted') return <UserCheck size={19} color={color} />;
  if (type === 'deposit_update' || type === 'withdrawal_update') return <Wallet size={19} color={color} />;
  if (type === 'host_update') return <BadgeCheck size={19} color={color} />;
  return <Bell size={19} color={color} />;
}

function resolveNotificationRoute(route: string | null): '/(tabs)/friends' | '/(tabs)/wallet' | '/(tabs)/profile' | '/membership' | '/protection' | '/loyalty' | '/host-application' | `/messages/${string}` | `/room/${string}` | null {
  if (route === '/(tabs)/friends' || route === '/(tabs)/wallet') return route;
  if (route === '/(tabs)/profile' || route === '/membership' || route === '/protection' || route === '/loyalty' || route === '/host-application') return route;
  if (!route) return null;
  const match = route.match(/^\/(messages|room)\/([0-9a-f]{8}-[0-9a-f-]{27})$/i);
  if (!match) return null;
  return `/${match[1]}/${match[2]}` as `/messages/${string}` | `/room/${string}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.sm },
  headerCopy: { flex: 1 },
  markAllButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  disabled: { opacity: 0.4 },
  filterWrap: { paddingBottom: space.sm, marginTop: space.xs },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: space.sm,
    minHeight: 48,
    minWidth: 88,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  filterChipActive: { backgroundColor: colors.primary, borderColor: colors.primaryLight },
  filterBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  list: { paddingBottom: space.xxxl },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md, marginBottom: space.sm, paddingHorizontal: space.xs },
  sectionLine: { flex: 1, height: 1, backgroundColor: colors.borderSoft },
  notification: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    marginBottom: space.sm,
  },
  unread: { borderColor: colors.primaryGlow, backgroundColor: colors.surfaceElevated },
  notificationIcon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  actorAvatar: { width: '100%', height: '100%' },
  notificationCopy: { flex: 1, alignItems: 'flex-end', gap: 2 },
  notificationTitleRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: '100%' },
  notificationTitle: { flexShrink: 1, textAlign: 'right' },
  unreadDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.xs, marginTop: 2 },
  actorName: { maxWidth: 120 },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  errorCard: { marginBottom: space.sm },
  skeletonList: { gap: space.sm, paddingTop: space.sm },
  skeletonCard: { marginBottom: 0 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skeletonLines: { flex: 1, gap: space.xs },
});