import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft, UserRoundX } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { colors, fonts, radius, space, motion, gradients } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AppText, Avatar, EmptyState, Reveal, Skeleton } from '@/components/ui';
import Animated, { useSharedValue, useAnimatedStyle, withDelay, withTiming, Easing } from 'react-native-reanimated';

interface BlockedUser {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

export default function BlockedUsersScreen() {
  const router = useRouter();
  const [users, setUsers] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, []);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const loadBlockedUsers = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('list_my_blocked_users');
      if (error) throw error;
      setUsers((data ?? []) as BlockedUser[]);
    } catch (error: unknown) {
      Alert.alert('تعذر تحميل القائمة', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBlockedUsers();
  }, [loadBlockedUsers]);

  const unblock = (user: BlockedUser) => {
    Alert.alert('إلغاء الحظر', `هل تريد إلغاء حظر ${user.display_name || user.username}؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'إلغاء الحظر',
        onPress: async () => {
          const { error } = await supabase.rpc('unblock_wattar_user', { p_user_id: user.user_id });
          if (error) {
            Alert.alert('تعذر إلغاء الحظر', error.message);
            return;
          }
          setUsers((current) => current.filter((item) => item.user_id !== user.user_id));
        },
      },
    ]);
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
            <AppText variant="h1" align="right">المستخدمون المحظورون</AppText>
            <AppText variant="caption" color={colors.textSecondary} align="right">يمكنك إلغاء الحظر في أي وقت</AppText>
          </View>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadBlockedUsers()} tintColor={colors.primary} />}
        >
          {loading && users.length === 0 ? (
            <View style={styles.skeletonList}>
              {[...Array(4)].map((_, i) => (
                <Card key={i} padded style={styles.skeletonCard}>
                  <View style={styles.skeletonRow}>
                    <Skeleton width={42} height={42} borderRadius={21} />
                    <View style={styles.skeletonLines}>
                      <Skeleton width="50%" height={14} borderRadius={radius.xs} />
                      <Skeleton width="35%" height={10} borderRadius={radius.xs} />
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          ) : users.length === 0 ? (
            <Card padded style={styles.emptyCard}>
              <EmptyState
                icon={<UserRoundX size={24} color={colors.textSecondary} />}
                title="لا يوجد مستخدمون محظورون"
                caption="عندما تحظر شخصاً، سيظهر هنا ويمكنك إلغاء الحظر."
              />
            </Card>
          ) : (
            users.map((user, index) => (
              <Reveal key={user.user_id} index={Math.min(index, 8)}>
                <Card padded style={styles.rowCard}>
                  <View style={styles.row}>
                    <Avatar uri={user.avatar_url} name={user.display_name || user.username} size={42} />
                    <View style={styles.userDetails}>
                      <AppText variant="title" color={colors.text} align="right">{user.display_name || user.username}</AppText>
                      <AppText variant="caption" color={colors.textSecondary} align="right">@{user.username}</AppText>
                    </View>
                    <Button
                      label="إلغاء الحظر"
                      onPress={() => unblock(user)}
                      variant="ghost"
                      size="sm"
                    />
                  </View>
                </Card>
              </Reveal>
            ))
          )}
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  headerCopy: { flex: 1 },
  content: { paddingBottom: space.xxxl },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: 0 },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skeletonLines: { flex: 1, gap: space.xs },
  emptyCard: { marginTop: space.md },
  rowCard: { marginBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  userDetails: { flex: 1, alignItems: 'flex-end', gap: 2 },
});