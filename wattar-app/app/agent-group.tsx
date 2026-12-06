import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  Pressable,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Check, Clock3, Flag, Send, Shield, Users } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { useEquippedFeatures } from '@/lib/useEquippedFeatures';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AppText, Avatar, EmptyState, GlowBadge, IconButton, IconTile, Reveal } from '@/components/ui';

interface AgentGroup {
  group_id: string;
  agent_id: string;
  agent_name: string;
  group_name: string;
  membership_id: string | null;
  membership_status: 'pending' | 'active' | null;
  is_agent?: boolean;
}

interface GroupMessage {
  message_id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string | null;
  body: string;
  created_at: string;
}

interface GroupMember {
  membership_id: string;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  membership_status: 'pending' | 'active' | string;
  requested_at: string;
  muted_until: string | null;
}

export default function AgentGroupScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const equipped = useEquippedFeatures();
  const bubble = equipped.bubble;
  const [groups, setGroups] = useState<AgentGroup[]>([]);
  const [availableGroups, setAvailableGroups] = useState<AgentGroup[]>([]);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const selectedGroup = groups.find((group) => group.group_id === selectedGroupId)
    ?? groups.find((group) => group.membership_status === 'active' || group.is_agent)
    ?? null;

  const loadScreen = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError(null);
    try {
      const [myGroupsResult, availableResult] = await Promise.all([
        supabase.rpc('list_my_agent_groups'),
        supabase.rpc('list_available_agent_groups'),
      ]);
      if (myGroupsResult.error) throw myGroupsResult.error;
      if (availableResult.error) throw availableResult.error;

      const myGroups = (myGroupsResult.data ?? []) as AgentGroup[];
      const available = (availableResult.data ?? []) as AgentGroup[];
      setGroups(myGroups);
      setAvailableGroups(available);

      const preferredGroup = myGroups.find((group) => group.is_agent)
        ?? myGroups.find((group) => group.membership_status === 'active');
      const groupId = myGroups.some((group) => group.group_id === selectedGroupId)
        ? selectedGroupId
        : preferredGroup?.group_id ?? null;
      setSelectedGroupId(groupId);

      if (!groupId) {
        setMessages([]);
        setMembers([]);
        return;
      }

      const group = myGroups.find((item) => item.group_id === groupId);
      const messagesResult = await supabase.rpc('list_agent_group_messages', {
        p_group_id: groupId,
        p_before: null,
      });
      if (messagesResult.error) throw messagesResult.error;
      setMessages(((messagesResult.data ?? []) as GroupMessage[]).reverse());

      if (group?.is_agent) {
        const membersResult = await supabase.rpc('list_agent_group_members', {
          p_group_id: groupId,
        });
        if (membersResult.error) throw membersResult.error;
        setMembers((membersResult.data ?? []) as GroupMember[]);
      } else {
        setMembers([]);
      }
    } catch (loadError: unknown) {
      const message = loadError instanceof Error ? loadError.message : 'تعذر تحميل مجموعة الوكيل.';
      setError(message);
      if (showLoading) Alert.alert('تعذر تحميل المجموعة', message);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [selectedGroupId]);

  useEffect(() => {
    void loadScreen();
    const timer = setInterval(() => {
      void loadScreen(false).catch((refreshError: unknown) => {
        console.error('[Wattar] Failed to refresh agent group:', refreshError);
      });
    }, 10000);
    return () => clearInterval(timer);
  }, [loadScreen]);

  const requestMembership = async (agentId: string) => {
    setBusy(true);
    try {
      const { error: requestError } = await supabase.rpc('request_agent_group_membership', {
        p_agent_id: agentId,
      });
      if (requestError) throw requestError;
      Alert.alert('تم إرسال الطلب', 'بانتظار موافقة الوكيل أو الإدارة.');
      await loadScreen();
    } catch (requestError: unknown) {
      Alert.alert('تعذر إرسال الطلب', requestError instanceof Error ? requestError.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const reviewMembership = async (membershipId: string, accept: boolean) => {
    setBusy(true);
    try {
      const { error: reviewError } = await supabase.rpc('review_agent_group_membership', {
        p_membership_id: membershipId,
        p_accept: accept,
      });
      if (reviewError) throw reviewError;
      await loadScreen();
    } catch (reviewError: unknown) {
      Alert.alert('تعذر تحديث الطلب', reviewError instanceof Error ? reviewError.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const moderateMember = async (member: GroupMember, action: 'mute' | 'unmute' | 'remove') => {
    setBusy(true);
    try {
      const { error: moderationError } = await supabase.rpc('moderate_agent_group_member', {
        p_membership_id: member.membership_id,
        p_action: action,
      });
      if (moderationError) throw moderationError;
      await loadScreen();
    } catch (moderationError: unknown) {
      Alert.alert('تعذر تنفيذ الإجراء', moderationError instanceof Error ? moderationError.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const reportMessage = (message: GroupMessage) => {
    Alert.alert('الإبلاغ عن الرسالة', 'سيصل البلاغ إلى فريق الإشراف.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'إبلاغ',
        style: 'destructive',
        onPress: async () => {
          const { error: reportError } = await supabase.rpc('report_agent_group_message', {
            p_message_id: message.message_id,
            p_reason: 'محتوى غير مناسب',
          });
          if (reportError) Alert.alert('تعذر إرسال البلاغ', reportError.message);
          else Alert.alert('تم استلام البلاغ', 'سيراجعه فريق Wattar.');
        },
      },
    ]);
  };

  const sendMessage = async () => {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const { error: sendError } = await supabase.rpc('send_agent_group_message', {
        p_body: body,
      });
      if (sendError) throw sendError;
      setDraft('');
      await loadScreen(false);
    } catch (sendError: unknown) {
      Alert.alert('تعذر إرسال الرسالة', sendError instanceof Error ? sendError.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const myPendingAgentIds = new Set(
    groups.filter((group) => group.membership_status === 'pending').map((group) => group.agent_id),
  );
  const hasActiveGroup = Boolean(
    selectedGroup && (selectedGroup.membership_status === 'active' || selectedGroup.is_agent),
  );

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <View style={styles.headerCopy}>
            <GlowBadge label="مجموعة الوكيل" color={colors.gold} />
            <AppText variant="h2" align="right" style={styles.headerTitle}>مجموعة خاصة ومحادثة</AppText>
          </View>
          <IconTile color={colors.gold} size={40} radiusSize="sm">
            <Users size={19} color={colors.gold} />
          </IconTile>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => loadScreen()} tintColor={colors.gold} />}
        >
          {error ? (
            <Card padded style={styles.errorCard}>
              <AppText variant="caption" color={colors.danger} align="right">{error}</AppText>
            </Card>
          ) : null}

          {selectedGroup && hasActiveGroup ? (
            <Reveal index={0}>
              <Card padded style={styles.card} glowColor={colors.goldGlow}>
                <LinearGradient
                  colors={gradients.cardGlow}
                  start={{ x: 1, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={styles.cardGlow}
                  pointerEvents="none"
                />
                <View style={styles.groupHeading}>
                  <IconTile color={colors.gold} size={40} radiusSize="sm">
                    <Shield size={19} color={colors.gold} />
                  </IconTile>
                  <View style={styles.headerCopy}>
                    <AppText variant="label" color={colors.text} align="right">{selectedGroup.group_name}</AppText>
                    <AppText variant="micro" color={colors.textSecondary} align="right">بإشراف {selectedGroup.agent_name}</AppText>
                  </View>
                  <View style={styles.privateBadge}><AppText variant="micro" color={colors.gold}>خاصة</AppText></View>
                </View>

                <View style={styles.messageList}>
                  {messages.length ? messages.map((message) => {
                    const own = message.sender_id === user?.id;
                    return (
                      <View key={message.message_id} style={[styles.messageRow, own && styles.messageRowOwn]}>
                        <Avatar uri={message.sender_avatar} name={message.sender_name} size={34} ringColor={own ? colors.primaryLight : colors.goldLine} ringWidth={1} />
                        <View style={[styles.messageBody, own ? [styles.messageBodyOwn, bubble ? { backgroundColor: `${bubble.colorA}33`, borderColor: bubble.colorA } : undefined] : undefined]}>
                          <View style={styles.messageTop}>
                            <AppText variant="micro" color={own ? colors.primaryLight : colors.gold}>{own ? 'أنت' : message.sender_name}</AppText>
                            <AppText variant="micro" color={colors.textSecondary}>{new Date(message.created_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}</AppText>
                          </View>
                          <AppText variant="caption" color={colors.text} align="right" style={styles.messageText}>{message.body}</AppText>
                        </View>
                        {!selectedGroup.is_agent && !own ? (
                          <Pressable onPress={() => reportMessage(message)} accessibilityLabel="الإبلاغ عن الرسالة" style={styles.flagBtn}>
                            <Flag size={16} color={colors.textSecondary} />
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  }) : (
                    <EmptyState title="لا توجد رسائل بعد" caption="ابدأ الحديث مع مجموعتك." />
                  )}
                </View>

                <View style={styles.composer}>
                  <TextInput
                    style={styles.input}
                    value={draft}
                    onChangeText={setDraft}
                    placeholder="اكتب رسالة للمجموعة..."
                    placeholderTextColor={colors.textSecondary}
                    maxLength={2000}
                    multiline
                  />
                  <Button
                    label="إرسال"
                    variant="primary"
                    size="sm"
                    onPress={() => void sendMessage()}
                    disabled={!draft.trim() || busy}
                    loading={busy}
                    accessibilityLabel="إرسال الرسالة"
                    icon={!busy ? <Send size={16} color={colors.text} /> : undefined}
                  />
                </View>
              </Card>
            </Reveal>
          ) : null}

          {selectedGroup?.membership_status === 'pending' && !hasActiveGroup ? (
            <Reveal index={0}>
              <Card padded style={styles.statusCard}>
                <Clock3 size={22} color={colors.gold} />
                <View style={styles.headerCopy}>
                  <AppText variant="label" color={colors.text} align="right">طلبك قيد المراجعة</AppText>
                  <AppText variant="caption" color={colors.textSecondary} align="right">ستظهر المجموعة بعد موافقة الوكيل أو الإدارة.</AppText>
                </View>
              </Card>
            </Reveal>
          ) : null}

          {!hasActiveGroup ? (
            <Reveal index={1}>
              <Card padded style={styles.section}>
                <AppText variant="h2" align="right">اختر وكيلًا للانضمام</AppText>
                <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.sectionHint}>
                  المحفظة والشحن يتاحان بعد قبول طلبك من وكيل نشط.
                </AppText>
                {availableGroups.map((group) => {
                  const isPending = group.membership_status === 'pending' || myPendingAgentIds.has(group.agent_id);
                  const isActive = group.membership_status === 'active';
                  return (
                    <View key={group.group_id} style={styles.agentCard}>
                      <View style={styles.groupIcon}><Users size={18} color={colors.primary} /></View>
                      <View style={styles.headerCopy}>
                        <AppText variant="label" color={colors.text} align="right">{group.agent_name}</AppText>
                        <AppText variant="micro" color={colors.textSecondary} align="right">{group.group_name} · مجموعة خاصة</AppText>
                      </View>
                      {isActive ? (
                        <AppText variant="micro" color={colors.success}>عضو</AppText>
                      ) : (
                        <Button
                          label={isPending ? 'قيد المراجعة' : 'طلب انضمام'}
                          variant={isPending ? 'ghost' : 'primary'}
                          size="sm"
                          onPress={() => void requestMembership(group.agent_id)}
                          disabled={isPending || busy}
                        />
                      )}
                    </View>
                  );
                })}
                {!availableGroups.length && !loading ? (
                  <EmptyState title="لا يوجد وكلاء متاحون" caption="لا يوجد وكلاء نشطون متاحون حاليًا." />
                ) : null}
              </Card>
            </Reveal>
          ) : null}

          {selectedGroup?.is_agent ? (
            <Reveal index={2}>
              <Card padded style={styles.section}>
                <AppText variant="h2" align="right">إدارة الأعضاء والطلبات</AppText>
                {members.map((member) => (
                  <View key={member.membership_id} style={styles.memberRow}>
                    <View style={styles.headerCopy}>
                      <AppText variant="label" color={colors.text} align="right">{member.display_name || member.username}</AppText>
                      <AppText variant="micro" color={colors.textSecondary} align="right">
                        {member.membership_status === 'pending' ? 'طلب انضمام جديد' : `@${member.username}`}
                      </AppText>
                    </View>
                    {member.membership_status === 'pending' ? (
                      <View style={styles.memberActions}>
                        <Pressable onPress={() => void reviewMembership(member.membership_id, true)} disabled={busy} style={styles.iconAction} accessibilityLabel="قبول">
                          <Check size={18} color={colors.success} />
                        </Pressable>
                        <Pressable onPress={() => void reviewMembership(member.membership_id, false)} disabled={busy} style={styles.iconAction} accessibilityLabel="رفض">
                          <AppText variant="micro" color={colors.danger}>رفض</AppText>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.memberActions}>
                        <Pressable
                          onPress={() => void moderateMember(member, member.muted_until ? 'unmute' : 'mute')}
                          disabled={busy}
                          style={styles.iconAction}
                        >
                          <AppText variant="micro" color={colors.danger}>{member.muted_until ? 'إلغاء الكتم' : 'كتم 24س'}</AppText>
                        </Pressable>
                        <Pressable
                          onPress={() => Alert.alert('إزالة العضو؟', 'سيحتاج إلى طلب جديد للانضمام مرة أخرى.', [
                            { text: 'إلغاء', style: 'cancel' },
                            { text: 'إزالة', style: 'destructive', onPress: () => { void moderateMember(member, 'remove'); } },
                          ])}
                          disabled={busy}
                          style={styles.iconAction}
                        >
                          <AppText variant="micro" color={colors.danger}>إزالة</AppText>
                        </Pressable>
                      </View>
                    )}
                  </View>
                ))}
                {!members.length ? <EmptyState title="لا توجد طلبات" caption="لا توجد طلبات أو أعضاء لعرضهم." /> : null}
              </Card>
            </Reveal>
          ) : null}
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  headerCopy: { flex: 1, minWidth: 0 },
  headerTitle: { maxWidth: '100%' },
  content: { paddingBottom: space.xxxl, gap: space.md },
  errorCard: { backgroundColor: colors.dangerHaze, borderColor: colors.dangerLine },
  card: { gap: 0, overflow: 'hidden' },
  cardGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 100, opacity: 0.6 },
  groupHeading: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  groupIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  privateBadge: { backgroundColor: colors.goldHaze, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 5, borderWidth: 1, borderColor: colors.goldLine },
  messageList: { gap: space.md, paddingVertical: space.md },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  messageRowOwn: { flexDirection: 'row-reverse' },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  avatarFallback: { backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  messageBody: { flex: 1, backgroundColor: colors.surfaceGlass, borderRadius: radius.md, padding: space.sm, borderWidth: 1, borderColor: colors.glassLine },
  messageBodyOwn: { backgroundColor: colors.primaryHaze, borderColor: colors.primaryLight },
  messageTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  messageText: { lineHeight: 20 },
  flagBtn: { padding: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, borderTopWidth: 1, borderTopColor: colors.glassLine, paddingTop: space.md },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    backgroundColor: colors.surfaceGlass,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    color: colors.text,
    textAlign: 'right',
    fontSize: 13,
    fontFamily: fonts.medium,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  section: { gap: space.sm },
  sectionHint: { lineHeight: 18, marginBottom: space.xs },
  agentCard: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.borderSoft },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  memberActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  iconAction: { padding: space.sm, minHeight: 36, justifyContent: 'center' },
});
