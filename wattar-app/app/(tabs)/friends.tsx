import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ChevronLeft,
  Dices,
  MessageCircle,
  MoreHorizontal,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import {
  AppText,
  Avatar,
  Button,
  Card,
  Chip,
  EmptyState,
  GlowBadge,
  IconButton,
  IconTile,
  PressableScale,
  Reveal,
  Screen,
  SectionHeader,
  StatPill,
} from '@/components/ui';

interface PublicUser {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio?: string | null;
  is_online: boolean;
}

interface FriendRequest extends PublicUser {
  request_id: string;
  direction: 'incoming' | 'outgoing';
  status: string;
  created_at: string;
}

interface PrivateConversation extends PublicUser {
  conversation_id: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

interface RoomInvitation {
  invitation_id: string;
  room_id: string;
  room_name: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string | null;
  created_at: string;
}

interface DiceChallenge {
  challenge_id: string;
  game_type: string;
  max_players: 2 | 4;
  challenge_status: 'pending' | 'ready' | 'playing' | 'completed' | 'cancelled';
  my_status: 'pending' | 'accepted' | 'declined';
  my_roll: number | null;
  winner_id: string | null;
  created_at: string;
  participants: Array<{
    user_id: string;
    display_name: string;
    status: string;
    dice_roll: number | null;
  }>;
}

type SocialTab = 'friends' | 'following' | 'messages' | 'requests' | 'invites' | 'challenges';
type SocialSection = 'network' | 'inbox' | 'play';

function formatRelativeTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const diffMinutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMinutes < 1) return 'الآن';
  if (diffMinutes < 60) return `قبل ${diffMinutes} د`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `قبل ${diffHours} س`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `قبل ${diffDays} ي`;
  return date.toLocaleDateString('ar', { day: 'numeric', month: 'short' });
}

export default function FriendsScreen() {
  const router = useRouter();
  const currentUserId = useAuthStore((state) => state.user?.id);
  const [activeTab, setActiveTab] = useState<SocialTab>('friends');
  const [activeSection, setActiveSection] = useState<SocialSection>('network');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicUser[]>([]);
  const [friends, setFriends] = useState<PublicUser[]>([]);
  const [following, setFollowing] = useState<PublicUser[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [conversations, setConversations] = useState<PrivateConversation[]>([]);
  const [invitations, setInvitations] = useState<RoomInvitation[]>([]);
  const [challenges, setChallenges] = useState<DiceChallenge[]>([]);
  const [challengePlayers, setChallengePlayers] = useState<2 | 4>(2);
  const [selectedOpponents, setSelectedOpponents] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadSocialData = useCallback(async () => {
    setLoading(true);
    try {
      const [friendsResult, requestsResult, conversationsResult, invitesResult, challengesResult, followingResult] = await Promise.all([
        supabase.rpc('list_my_friends'),
        supabase.rpc('list_my_friend_requests'),
        supabase.rpc('list_my_private_conversations'),
        supabase.rpc('list_my_room_invitations'),
        supabase.rpc('list_my_dice_challenges'),
        supabase.rpc('list_my_following'),
      ]);
      const firstError = friendsResult.error ?? requestsResult.error
        ?? conversationsResult.error ?? invitesResult.error ?? challengesResult.error ?? followingResult.error;
      if (firstError) throw firstError;
      setFriends((friendsResult.data ?? []) as PublicUser[]);
      setRequests((requestsResult.data ?? []) as FriendRequest[]);
      setConversations((conversationsResult.data ?? []) as PrivateConversation[]);
      setInvitations((invitesResult.data ?? []) as RoomInvitation[]);
      setChallenges((challengesResult.data ?? []) as DiceChallenge[]);
      setFollowing((followingResult.data ?? []) as PublicUser[]);
    } catch (error: unknown) {
      Alert.alert(
        'تعذر تحميل المجتمع',
        error instanceof Error ? error.message : 'تحقق من اتصال الإنترنت وحاول مجددًا.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSocialData();
  }, [loadSocialData]);

  useEffect(() => {
    const channel = supabase
      .channel('social-challenge-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, () => {
        loadSocialData().catch((error: unknown) => {
          console.error('[Wattar] Failed to refresh friend requests:', error);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_invitations' }, () => {
        loadSocialData().catch((error: unknown) => {
          console.error('[Wattar] Failed to refresh room invitations:', error);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_challenges' }, () => {
        loadSocialData().catch((error: unknown) => {
          console.error('[Wattar] Failed to refresh challenges:', error);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_challenge_players' }, () => {
        loadSocialData().catch((error: unknown) => {
          console.error('[Wattar] Failed to refresh challenge participants:', error);
        });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadSocialData]);

  const searchUsers = async () => {
    Keyboard.dismiss();
    const term = query.trim();
    if (term.length < 2) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }
    setSearching(true);
    try {
      const { data, error } = await supabase.rpc('search_wattar_users', { p_query: term });
      if (error) throw error;
      setSearchResults((data ?? []) as PublicUser[]);
      setHasSearched(true);
    } catch (error: unknown) {
      Alert.alert(
        'تعذر البحث',
        error instanceof Error ? error.message : 'حاول مرة أخرى بعد قليل.',
      );
    } finally {
      setSearching(false);
    }
  };

  const sendRequest = async (target: PublicUser) => {
    setBusyId(target.user_id);
    try {
      const { data, error } = await supabase.rpc('send_friend_request', {
        p_recipient_id: target.user_id,
      });
      if (error) throw error;
      if (typeof data !== 'string') throw new Error('لم يتم إنشاء طلب الصداقة');
      Alert.alert('تم إرسال الطلب', `أرسلنا طلب صداقة إلى ${target.display_name || target.username}.`);
      setSearchResults((items) => items.filter((item) => item.user_id !== target.user_id));
      await loadSocialData();
    } catch (error: unknown) {
      Alert.alert('تعذر إرسال الطلب', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setBusyId(null);
    }
  };

  const respondToRequest = async (request: FriendRequest, accept: boolean) => {
    setBusyId(request.request_id);
    try {
      const { error } = await supabase.rpc('respond_friend_request', {
        p_request_id: request.request_id,
        p_accept: accept,
      });
      if (error) throw error;
      await loadSocialData();
    } catch (error: unknown) {
      Alert.alert('تعذر تحديث الطلب', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setBusyId(null);
    }
  };

  const openConversation = async (friend: PublicUser) => {
    setBusyId(friend.user_id);
    try {
      const { data, error } = await supabase.rpc('create_private_conversation', {
        p_other_user_id: friend.user_id,
      });
      if (error) throw error;
      if (!data) throw new Error('لم يتم إنشاء المحادثة');
      router.push(`/messages/${data}`);
    } catch (error: unknown) {
      Alert.alert('تعذر فتح المحادثة', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleFollow = async (person: PublicUser) => {
    const isFollowing = following.some((item) => item.user_id === person.user_id);
    setBusyId(person.user_id);
    try {
      const { error } = await supabase.rpc(
        isFollowing ? 'unfollow_wattar_user' : 'follow_wattar_user',
        { p_user_id: person.user_id },
      );
      if (error) throw error;
      setFollowing((current) => isFollowing
        ? current.filter((item) => item.user_id !== person.user_id)
        : [person, ...current]);
    } catch (error: unknown) {
      Alert.alert(
        isFollowing ? 'تعذر إلغاء المتابعة' : 'تعذرت المتابعة',
        error instanceof Error ? error.message : 'حاول مرة أخرى.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const respondToInvitation = async (invitation: RoomInvitation, accept: boolean) => {
    setBusyId(invitation.invitation_id);
    try {
      const { data, error } = await supabase.rpc('respond_room_invitation', {
        p_invitation_id: invitation.invitation_id,
        p_accept: accept,
      });
      if (error) throw error;
      await loadSocialData();
      if (accept && data) router.push(`/room/${data}`);
    } catch (error: unknown) {
      Alert.alert('تعذر معالجة الدعوة', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setBusyId(null);
    }
  };

  const toggleOpponent = (userId: string) => {
    setSelectedOpponents((current) => current.includes(userId)
      ? current.filter((id) => id !== userId)
      : current.length < challengePlayers - 1 ? [...current, userId] : current);
  };

  const createChallenge = async () => {
    if (selectedOpponents.length !== challengePlayers - 1) {
      Alert.alert('اختر اللاعبين', challengePlayers === 2
        ? 'اختر صديقًا واحدًا للتحدي الثنائي.'
        : 'اختر ثلاثة أصدقاء للتحدي الرباعي.');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('create_dice_challenge', {
        p_opponent_ids: selectedOpponents,
        p_max_players: challengePlayers,
      });
      if (error) throw error;
      if (typeof data !== 'string') throw new Error('لم يتم إنشاء التحدي');
      setSelectedOpponents([]);
      Alert.alert('تم إرسال التحدي', 'سيظهر التحدي للأصدقاء.');
      await loadSocialData();
    } catch (error: unknown) {
      Alert.alert('تعذر إنشاء التحدي', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  const respondToChallenge = async (challenge: DiceChallenge, accept: boolean) => {
    setBusyId(challenge.challenge_id);
    try {
      const { error } = await supabase.rpc('respond_dice_challenge', {
        p_challenge_id: challenge.challenge_id,
        p_accept: accept,
      });
      if (error) throw error;
      await loadSocialData();
    } catch (error: unknown) {
      Alert.alert('تعذر تحديث التحدي', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setBusyId(null);
    }
  };

  const rollChallenge = async (challenge: DiceChallenge) => {
    setBusyId(challenge.challenge_id);
    try {
      const { error } = await supabase.rpc('roll_dice_challenge', {
        p_challenge_id: challenge.challenge_id,
      });
      if (error) throw error;
      await loadSocialData();
    } catch (error: unknown) {
      Alert.alert('تعذر رمي النرد', error instanceof Error ? error.message : 'حاول مرة أخرى.');
    } finally {
      setBusyId(null);
    }
  };

  const moderateUser = (person: PublicUser) => {
    Alert.alert(person.display_name || person.username, 'إدارة تفاعلك مع هذا المستخدم', [
      {
        text: 'إبلاغ',
        onPress: () => {
          Alert.alert('إرسال بلاغ', 'هل تريد الإبلاغ عن هذا الحساب بسبب سلوك غير مناسب؟', [
            { text: 'إلغاء', style: 'cancel' },
            {
              text: 'إرسال البلاغ',
              onPress: async () => {
                const { error } = await supabase.rpc('report_wattar_user', {
                  p_user_id: person.user_id,
                  p_reason: 'سلوك غير مناسب',
                });
                if (error) Alert.alert('تعذر إرسال البلاغ', error.message);
                else Alert.alert('تم استلام البلاغ', 'سيراجعه فريق Wattar.');
              },
            },
          ]);
        },
      },
      {
        text: 'حظر',
        style: 'destructive',
        onPress: () => Alert.alert('حظر المستخدم؟', 'لن تتمكنوا من مراسلة أو دعوة بعضكما.', [
          { text: 'إلغاء', style: 'cancel' },
          {
            text: 'حظر',
            style: 'destructive',
            onPress: async () => {
              const { error } = await supabase.rpc('block_wattar_user', { p_user_id: person.user_id });
              if (error) Alert.alert('تعذر حظر المستخدم', error.message);
              else await loadSocialData();
            },
          },
        ]),
      },
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };

  const incomingRequestCount = requests.filter((request) => request.direction === 'incoming').length;
  const unreadMessageCount = conversations.reduce((total, conversation) => total + conversation.unread_count, 0);
  const sectionTabs: { key: SocialSection; label: string; count?: number }[] = [
    { key: 'network', label: 'شبكتي', count: friends.length },
    { key: 'inbox', label: 'الوارد', count: incomingRequestCount + invitations.length + unreadMessageCount },
    { key: 'play', label: 'التحديات' },
  ];
  const tabs: { key: SocialTab; label: string; count?: number }[] = activeSection === 'network'
    ? [
      { key: 'friends', label: 'أصدقائي', count: friends.length },
      { key: 'following', label: 'أتابع', count: following.length },
    ]
    : activeSection === 'inbox'
      ? [
        { key: 'messages', label: 'الرسائل', count: unreadMessageCount },
        { key: 'requests', label: 'طلبات الصداقة', count: incomingRequestCount },
        { key: 'invites', label: 'دعوات الغرف', count: invitations.length },
      ]
      : [{ key: 'challenges', label: 'تحديات النرد' }];

  const selectSection = (section: SocialSection) => {
    setActiveSection(section);
    setActiveTab(section === 'network' ? 'friends' : section === 'inbox' ? 'messages' : 'challenges');
    setQuery('');
    setSearchResults([]);
    setHasSearched(false);
    Keyboard.dismiss();
  };

  const activeTabLabel = tabs.find((tab) => tab.key === activeTab)?.label ?? '';
  const sectionDescription = activeSection === 'network'
    ? 'اكتشف أصدقاءك وتابع الحسابات التي تهمك.'
    : activeSection === 'inbox'
      ? 'رسائلك وطلبات التواصل ودعوات الغرف في مكان واحد.'
      : 'تحديات نرد مع أصدقائك.';
  const sectionAccent = activeSection === 'network'
    ? colors.gold
    : activeSection === 'inbox'
      ? colors.blue
      : colors.teal;

  const renderUser = (person: PublicUser, action: 'add' | 'message' | 'follow') => {
    const isFollowing = following.some((item) => item.user_id === person.user_id);
    const name = person.display_name || person.username;
    return (
      <Card
        key={person.user_id}
        padded={false}
        radiusSize="lg"
        sheen={false}
        style={styles.personCard}
        borderColor={person.is_online ? colors.successLine : colors.borderSoft}
      >
        <View style={styles.personRow}>
          <Avatar
            uri={person.avatar_url}
            name={name}
            size={48}
            ringColor={person.is_online ? colors.success : undefined}
            ringWidth={2}
          />
          <PressableScale
            onPress={() => router.push(`/user/${person.user_id}`)}
            accessibilityRole="link"
            accessibilityLabel={`عرض ملف ${name}`}
            style={styles.personDetails}
          >
            <View style={styles.personCopy}>
              <AppText variant="bodyStrong" numberOfLines={1}>{name}</AppText>
              <View style={styles.personMetaRow}>
                <AppText variant="caption" color={colors.textMuted} numberOfLines={1} style={styles.personUsername}>
                  @{person.username}
                </AppText>
                <View style={[styles.statusDot, { backgroundColor: person.is_online ? colors.success : colors.textMuted }]} />
                <AppText variant="micro" color={person.is_online ? colors.success : colors.textMuted}>
                  {person.is_online ? 'متصل الآن' : 'غير متصل'}
                </AppText>
              </View>
            </View>
          </PressableScale>
          <IconButton
            size={36}
            active
            onPress={() => action === 'add'
              ? sendRequest(person)
              : action === 'message'
                ? openConversation(person)
                : toggleFollow(person)}
            accessibilityLabel={action === 'add' ? 'إضافة صديق' : action === 'message' ? 'إرسال رسالة' : isFollowing ? 'إلغاء المتابعة' : 'متابعة المستخدم'}
          >
            {busyId === person.user_id ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : action === 'add' ? (
              <UserPlus size={17} color={colors.primary} />
            ) : action === 'message' ? (
              <MessageCircle size={17} color={colors.primary} />
            ) : (
              <UserCheck size={17} color={isFollowing ? colors.gold : colors.primary} />
            )}
          </IconButton>
          {action === 'add' ? (
            <IconButton
              size={32}
              onPress={() => toggleFollow(person)}
              accessibilityLabel={isFollowing ? 'إلغاء المتابعة' : 'متابعة المستخدم'}
            >
              <UserCheck size={16} color={isFollowing ? colors.gold : colors.textSecondary} />
            </IconButton>
          ) : null}
          <IconButton
            size={32}
            onPress={() => moderateUser(person)}
            accessibilityLabel="خيارات الحظر والإبلاغ"
          >
            <MoreHorizontal size={18} color={colors.textMuted} />
          </IconButton>
        </View>
      </Card>
    );
  };

  const renderContent = () => {
    if (activeTab === 'challenges') {
      return (
        <View>
          <Card padded radiusSize="xl" style={styles.challengeCreateCard} glowColor={colors.goldGlow}>
            <LinearGradient
              colors={gradients.heroWarm}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.challengeHeading}>
              <IconTile color={colors.gold} size={40} radiusSize="sm">
                <Dices size={20} color={colors.gold} />
              </IconTile>
              <View style={styles.challengeHeadingCopy}>
                <AppText variant="h2">تحدي النرد</AppText>
                <AppText variant="caption" color={colors.textSecondary}>نرد اجتماعي مع أصدقائك، دون رهان.</AppText>
              </View>
            </View>
            <View style={styles.playerCountRow}>
              {([2, 4] as const).map((count) => (
                <Chip
                  key={count}
                  label={`${count} لاعبين`}
                  selected={challengePlayers === count}
                  onPress={() => { setChallengePlayers(count); setSelectedOpponents([]); }}
                  style={styles.playerCountChip}
                />
              ))}
            </View>
            {friends.length ? friends.map((friend) => {
              const selected = selectedOpponents.includes(friend.user_id);
              const locked = !selected && selectedOpponents.length >= challengePlayers - 1;
              return (
                <PressableScale
                  key={friend.user_id}
                  onPress={() => toggleOpponent(friend.user_id)}
                  disabled={locked}
                  accessibilityLabel={`${selected ? 'إزالة' : 'اختيار'} ${friend.display_name || friend.username}`}
                  style={styles.opponentRow}
                >
                  <View style={[styles.opponentInner, locked && styles.opponentLocked]}>
                    <Avatar uri={friend.avatar_url} name={friend.display_name || friend.username} size={34} />
                    <AppText variant="label" numberOfLines={1} style={styles.flexText}>
                      {friend.display_name || friend.username}
                    </AppText>
                    <View style={[styles.checkbox, selected && styles.checkboxActive]}>
                      {selected ? <AppText style={styles.checkboxCheck}>✓</AppText> : null}
                    </View>
                  </View>
                </PressableScale>
              );
            }) : (
              <EmptyState
                icon={<Users size={22} color={colors.gold} />}
                title="أضف صديقًا أولًا"
                caption="ستظهر قائمة أصدقائك هنا لاختيار منافس."
              />
            )}
            <Button
              label="إرسال التحدي"
              icon={<Dices size={17} color={colors.text} />}
              onPress={createChallenge}
              disabled={!friends.length}
              loading={loading}
              fullWidth
              style={styles.challengeSubmit}
              accessibilityLabel="إرسال تحدي النرد"
            />
          </Card>

          {challenges.filter((challenge) => challenge.challenge_status !== 'cancelled').map((challenge) => (
            <Card key={challenge.challenge_id} padded radiusSize="lg" style={styles.challengeCard} sheen={false}>
              <View style={styles.challengeHeading}>
                <IconTile color={colors.teal} size={34} radiusSize="sm">
                  <Dices size={17} color={colors.teal} />
                </IconTile>
                <View style={styles.challengeHeadingCopy}>
                  <AppText variant="title">{challenge.max_players} لاعبين · نرد</AppText>
                  <AppText variant="micro" color={colors.textMuted}>
                    {challenge.challenge_status === 'completed'
                      ? 'انتهى'
                      : challenge.challenge_status === 'pending' ? 'بانتظار القبول' : 'جولة جارية'}
                  </AppText>
                </View>
                <GlowBadge
                  label={challenge.challenge_status === 'completed' ? 'مكتمل' : 'نشط'}
                  color={challenge.challenge_status === 'completed' ? colors.success : colors.teal}
                />
              </View>
              <View style={styles.participants}>
                {challenge.participants.map((participant) => (
                  <View key={participant.user_id} style={styles.challengeParticipant}>
                    <AppText variant="caption" numberOfLines={1} style={styles.flexText}>
                      {participant.display_name}{participant.user_id === challenge.winner_id ? ' · الفائز' : ''}
                    </AppText>
                    <AppText variant="micro" color={colors.gold} style={styles.challengeScore}>
                      {challenge.challenge_status === 'completed'
                        ? participant.dice_roll ?? 'تعادل'
                        : participant.status === 'accepted' && participant.user_id === currentUserId
                          ? challenge.my_roll ? `رميت ${challenge.my_roll}` : 'دورك'
                          : participant.status === 'pending' ? 'بانتظار القبول' : 'مستعد'}
                    </AppText>
                  </View>
                ))}
              </View>
              {challenge.my_status === 'pending' && challenge.challenge_status === 'pending' ? (
                <View style={styles.inviteActions}>
                  <Button
                    label="قبول"
                    size="sm"
                    variant="primary"
                    onPress={() => respondToChallenge(challenge, true)}
                    disabled={busyId === challenge.challenge_id}
                    style={styles.flexButton}
                  />
                  <Button
                    label="رفض"
                    size="sm"
                    variant="ghost"
                    onPress={() => respondToChallenge(challenge, false)}
                    disabled={busyId === challenge.challenge_id}
                    style={styles.flexButton}
                  />
                </View>
              ) : null}
              {['ready', 'playing'].includes(challenge.challenge_status) && challenge.my_status === 'accepted' && challenge.my_roll === null ? (
                <Button
                  label="ارمِ النرد"
                  icon={<Dices size={17} color={colors.text} />}
                  onPress={() => rollChallenge(challenge)}
                  loading={busyId === challenge.challenge_id}
                  fullWidth
                  style={styles.rollButton}
                />
              ) : null}
              {challenge.my_roll !== null && challenge.challenge_status !== 'completed' ? (
                <AppText variant="caption" color={colors.textSecondary} style={styles.challengeNote}>
                  ظهرت لك {challenge.my_roll} · بانتظار بقية اللاعبين
                </AppText>
              ) : null}
              {challenge.challenge_status === 'completed' ? (
                <AppText variant="caption" color={colors.success} style={styles.challengeNote}>
                  {challenge.winner_id ? 'انتهى التحدي! الفائز صاحب أعلى نتيجة.' : 'انتهى التحدي بالتعادل.'}
                </AppText>
              ) : null}
            </Card>
          ))}
          {!challenges.length ? (
            <EmptyState
              icon={<Dices size={24} color={colors.gold} />}
              title="لا تحديات بعد"
              caption="أرسل تحدي نرد إلى أصدقائك."
            />
          ) : null}
        </View>
      );
    }
    if (activeTab === 'friends') {
      return (
        <View>
          <Card padded={false} radiusSize="lg" sheen={false} style={styles.searchCard}>
            <View style={styles.searchRow}>
              <Search size={18} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="ابحث بالاسم أو اسم المستخدم"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                returnKeyType="search"
                onSubmitEditing={searchUsers}
              />
              {query.length > 0 ? (
                <PressableScale
                  onPress={() => {
                    setQuery('');
                    setSearchResults([]);
                    setHasSearched(false);
                    Keyboard.dismiss();
                  }}
                  accessibilityLabel="مسح البحث"
                >
                  <AppText variant="label" color={colors.textMuted}>مسح</AppText>
                </PressableScale>
              ) : null}
              <Button
                label="بحث"
                size="sm"
                onPress={searchUsers}
                loading={searching}
                accessibilityLabel="بحث عن مستخدم"
              />
            </View>
          </Card>
          {query.trim().length < 2 ? (
            <AppText variant="caption" color={colors.textMuted} style={styles.searchHint}>
              اكتب اسمًا أو اسم مستخدم من حرفين على الأقل، ثم اضغط بحث.
            </AppText>
          ) : null}
          {searchResults.map((person) => renderUser(person, 'add'))}
          {hasSearched && !searching && searchResults.length === 0 ? (
            <EmptyState
              icon={<Search size={24} color={colors.blue} />}
              title="لا نتائج"
              caption="ما لقينا حسابًا مطابقًا. تأكد من الاسم وجرب مرة ثانية."
            />
          ) : null}
          {searchResults.length > 0 ? <View style={styles.divider} /> : null}
          <SectionHeader
            title="أصدقائي"
            caption="محادثاتك المباشرة مع من تعرفهم"
            accentColor={colors.primary}
            padded={false}
            style={styles.sectionHeading}
            action={<AppText variant="micro" color={colors.gold}>{friends.length}</AppText>}
          />
          {friends.length
            ? friends.map((person) => renderUser(person, 'message'))
            : (
              <EmptyState
                icon={<UserPlus size={24} color={colors.primary} />}
                title="لا أصدقاء بعد"
                caption="ابحث عن حساب وأرسل طلب صداقة لتبدأ المحادثة."
              />
            )}
        </View>
      );
    }
    if (activeTab === 'messages') {
      const ordered = [...conversations].sort((a, b) => {
        const left = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
        const right = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
        return right - left;
      });
      return (
        <View>
          {ordered.length ? ordered.map((conversation) => {
            const name = conversation.display_name || conversation.username;
            return (
              <Card
                key={conversation.conversation_id}
                padded={false}
                radiusSize="lg"
                sheen={false}
                style={styles.personCard}
                borderColor={conversation.unread_count > 0 ? colors.borderStrong : colors.borderSoft}
                glowColor={conversation.unread_count > 0 ? colors.primaryGlow : undefined}
                onPress={() => router.push(`/messages/${conversation.conversation_id}`)}
                accessibilityLabel={`فتح محادثة ${name}`}
              >
                <View style={styles.personRow}>
                  <View>
                    <Avatar
                      uri={conversation.avatar_url}
                      name={name}
                      size={48}
                      ringColor={conversation.is_online ? colors.success : undefined}
                      ringWidth={2}
                    />
                    {conversation.is_online ? <View style={styles.onlineDot} /> : null}
                  </View>
                  <View style={styles.personDetails}>
                    <View style={styles.conversationTitleRow}>
                      <AppText variant="bodyStrong" numberOfLines={1} style={styles.flexText}>{name}</AppText>
                      <AppText variant="micro" color={colors.textMuted}>{formatRelativeTime(conversation.last_message_at)}</AppText>
                    </View>
                    <AppText
                      variant="caption"
                      color={conversation.unread_count > 0 ? colors.text : colors.textMuted}
                      numberOfLines={1}
                    >
                      {conversation.last_message || 'ابدأ المحادثة'}
                    </AppText>
                  </View>
                  {conversation.unread_count > 0 ? (
                    <View style={styles.unreadBadge}>
                      <AppText style={styles.unreadText}>{conversation.unread_count > 99 ? '99+' : conversation.unread_count}</AppText>
                    </View>
                  ) : (
                    <ChevronLeft size={16} color={colors.textMuted} />
                  )}
                </View>
              </Card>
            );
          }) : (
            <EmptyState
              icon={<MessageCircle size={24} color={colors.blue} />}
              title="لا محادثات بعد"
              caption="ابدأ محادثة من قائمة الأصدقاء."
            />
          )}
        </View>
      );
    }
    if (activeTab === 'following') {
      return (
        <View>
          {following.length
            ? following.map((person) => renderUser(person, 'follow'))
            : (
              <EmptyState
                icon={<UserCheck size={24} color={colors.primary} />}
                title="لا متابعات بعد"
                caption="ابحث عن حساب في تبويب الأصدقاء واضغط متابعة."
              />
            )}
        </View>
      );
    }
    if (activeTab === 'requests') {
      const incoming = requests.filter((request) => request.direction === 'incoming');
      const outgoing = requests.filter((request) => request.direction === 'outgoing');
      return (
        <View>
          {incoming.length ? (
            <View>
              <SectionHeader
                title="طلبات واردة"
                accentColor={colors.success}
                padded={false}
                style={styles.sectionHeading}
                action={<AppText variant="micro" color={colors.gold}>{incoming.length}</AppText>}
              />
              {incoming.map((request) => {
                const name = request.display_name || request.username;
                return (
                  <Card key={request.request_id} padded={false} radiusSize="lg" sheen={false} style={styles.personCard}>
                    <View style={styles.personRow}>
                      <Avatar uri={request.avatar_url} name={name} size={46} />
                      <PressableScale
                        onPress={() => router.push(`/user/${request.user_id}`)}
                        accessibilityRole="link"
                        accessibilityLabel={`عرض ملف ${name}`}
                        style={styles.personDetails}
                      >
                        <View style={styles.personCopy}>
                          <AppText variant="bodyStrong" numberOfLines={1}>{name}</AppText>
                          <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
                            @{request.username} أرسل طلب صداقة
                          </AppText>
                        </View>
                      </PressableScale>
                      <IconButton
                        size={36}
                        active
                        onPress={() => respondToRequest(request, true)}
                        accessibilityLabel="قبول طلب الصداقة"
                      >
                        {busyId === request.request_id
                          ? <ActivityIndicator size="small" color={colors.success} />
                          : <UserCheck size={17} color={colors.success} />}
                      </IconButton>
                      <IconButton
                        size={32}
                        onPress={() => respondToRequest(request, false)}
                        accessibilityLabel="رفض طلب الصداقة"
                      >
                        <AppText variant="micro" color={colors.danger}>رفض</AppText>
                      </IconButton>
                    </View>
                  </Card>
                );
              })}
            </View>
          ) : null}
          {outgoing.length ? (
            <View>
              <SectionHeader
                title="طلبات مرسلة"
                accentColor={colors.blue}
                padded={false}
                style={styles.sectionHeading}
                action={<AppText variant="micro" color={colors.gold}>{outgoing.length}</AppText>}
              />
              {outgoing.map((request) => {
                const name = request.display_name || request.username;
                return (
                  <Card key={request.request_id} padded={false} radiusSize="lg" sheen={false} style={styles.personCard}>
                    <View style={styles.personRow}>
                      <Avatar uri={request.avatar_url} name={name} size={46} />
                      <View style={styles.personDetails}>
                        <View style={styles.personCopy}>
                          <AppText variant="bodyStrong" numberOfLines={1}>{name}</AppText>
                          <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
                            @{request.username} · بانتظار الرد
                          </AppText>
                        </View>
                      </View>
                      <View style={styles.pendingChip}>
                        <AppText variant="micro" color={colors.textSecondary}>قيد الانتظار</AppText>
                      </View>
                    </View>
                  </Card>
                );
              })}
            </View>
          ) : null}
          {incoming.length === 0 && outgoing.length === 0 ? (
            <EmptyState
              icon={<UserPlus size={24} color={colors.primary} />}
              title="لا طلبات صداقة"
              caption="ما عندك طلبات صداقة جديدة."
            />
          ) : null}
        </View>
      );
    }
    return (
      <View>
        {invitations.length ? invitations.map((invitation) => (
          <Card key={invitation.invitation_id} padded radiusSize="lg" sheen={false} style={styles.invitationCard}>
            <View style={styles.inviteHeader}>
              <Avatar uri={invitation.sender_avatar} name={invitation.sender_name} size={42} />
              <View style={styles.inviteCopy}>
                <AppText variant="bodyStrong" numberOfLines={1}>{invitation.sender_name} دعاك إلى غرفة</AppText>
                <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>{invitation.room_name}</AppText>
              </View>
              <GlowBadge label="دعوة" color={colors.teal} />
            </View>
            <View style={styles.inviteActions}>
              <Button
                label="انضمام"
                size="sm"
                variant="primary"
                onPress={() => respondToInvitation(invitation, true)}
                disabled={busyId === invitation.invitation_id}
                style={styles.flexButton}
              />
              <Button
                label="تجاهل"
                size="sm"
                variant="ghost"
                onPress={() => respondToInvitation(invitation, false)}
                disabled={busyId === invitation.invitation_id}
                style={styles.flexButton}
              />
            </View>
          </Card>
        )) : (
          <EmptyState
            icon={<Users size={24} color={colors.teal} />}
            title="لا دعوات غرف"
            caption="ما عندك دعوات غرف حاليًا."
          />
        )}
      </View>
    );
  };

  return (
    <Screen ambientVariant="cool">
      <FlatList
        data={[{ key: activeTab }]}
        keyExtractor={(item) => item.key}
        renderItem={renderContent}
        ListHeaderComponent={(
          <View style={styles.listHeader}>
            <Reveal index={0}>
              <Card padded={false} radiusSize="xl" glowColor={colors.primaryGlow} style={styles.hero}>
                <LinearGradient
                  colors={gradients.aurora}
                  start={{ x: 1, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
                <View style={styles.heroInner}>
                  <View style={styles.heroTop}>
                    <IconTile color={colors.gold} size={50} radiusSize="md">
                      <Users size={24} color={colors.gold} />
                    </IconTile>
                    <View style={styles.heroCopy}>
                      <GlowBadge label="شبكتك" color={colors.teal} />
                      <AppText variant="h1" numberOfLines={1}>المجتمع</AppText>
                      <AppText variant="caption" color={colors.textSecondary} numberOfLines={2}>
                        أصدقاؤك ومتابعاتك ومحادثاتك
                      </AppText>
                    </View>
                  </View>
                  <PressableScale
                    onPress={() => router.push('/agent-group')}
                    accessibilityLabel="فتح مجموعة الوكيل"
                    style={styles.agentGroupButton}
                  >
                    <LinearGradient colors={gradients.glassPanel} style={styles.agentGroupInner}>
                      <IconTile color={colors.gold} size={30} radiusSize="sm">
                        <Users size={15} color={colors.gold} />
                      </IconTile>
                      <AppText variant="label" color={colors.gold} style={styles.flexText}>مجموعة الوكيل</AppText>
                      <ChevronLeft size={15} color={colors.gold} />
                    </LinearGradient>
                  </PressableScale>
                </View>
              </Card>
            </Reveal>

            <Reveal index={1}>
              <View style={styles.sectionTabs}>
                {sectionTabs.map((section) => {
                  const active = activeSection === section.key;
                  const content = (
                    <>
                      <AppText
                        variant="label"
                        color={active ? colors.text : colors.textSecondary}
                        numberOfLines={1}
                        style={styles.sectionTabLabel}
                      >
                        {section.label}
                      </AppText>
                      {section.count ? (
                        <View style={[styles.sectionCount, active && styles.sectionCountActive]}>
                          <AppText style={styles.sectionCountText}>{section.count > 99 ? '99+' : section.count}</AppText>
                        </View>
                      ) : null}
                    </>
                  );
                  return (
                    <PressableScale
                      key={section.key}
                      onPress={() => selectSection(section.key)}
                      accessibilityLabel={section.label}
                      style={styles.sectionTabSlot}
                    >
                      {active ? (
                        <LinearGradient
                          colors={gradients.primary}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.sectionTab}
                        >
                          {content}
                        </LinearGradient>
                      ) : (
                        <View style={[styles.sectionTab, styles.sectionTabIdle]}>{content}</View>
                      )}
                    </PressableScale>
                  );
                })}
              </View>
            </Reveal>

            <Reveal index={2}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.subTabs}
                keyboardShouldPersistTaps="handled"
              >
                {tabs.map((tab) => {
                  const active = activeTab === tab.key;
                  return (
                    <PressableScale
                      key={tab.key}
                      onPress={() => {
                        setActiveTab(tab.key);
                        setQuery('');
                        setSearchResults([]);
                        setHasSearched(false);
                        Keyboard.dismiss();
                      }}
                      accessibilityLabel={tab.label}
                    >
                      <View style={[styles.subTab, active && styles.subTabActive]}>
                        <AppText variant="label" color={active ? colors.text : colors.textSecondary}>
                          {tab.label}
                        </AppText>
                        {tab.count ? (
                          <AppText variant="micro" color={active ? colors.gold : colors.textMuted}>
                            {tab.count > 99 ? '99+' : tab.count}
                          </AppText>
                        ) : null}
                      </View>
                    </PressableScale>
                  );
                })}
              </ScrollView>
            </Reveal>

            <Reveal index={3}>
              <SectionHeader
                title={activeTabLabel}
                caption={sectionDescription}
                accentColor={sectionAccent}
                padded={false}
                style={styles.sectionHeading}
              />
              {activeSection === 'network' ? (
                <Card padded={false} radiusSize="lg" sheen={false} style={styles.statsCard}>
                  <StatPill
                    icon={<Users size={16} color={colors.gold} />}
                    value={String(friends.length)}
                    label="أصدقاء"
                    color={colors.gold}
                  />
                  <View style={styles.networkStatDivider} />
                  <StatPill
                    icon={<UserCheck size={16} color={colors.primary} />}
                    value={String(following.length)}
                    label="متابعة"
                    color={colors.primaryLight}
                  />
                </Card>
              ) : null}
            </Reveal>
          </View>
        )}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadSocialData} tintColor={colors.gold} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flexText: { flex: 1, minWidth: 0 },
  flexButton: { flex: 1 },
  listHeader: { gap: space.sm },
  list: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: 118 },
  hero: { overflow: 'hidden' },
  heroInner: { padding: space.lg, gap: space.md },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  heroCopy: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 3 },
  agentGroupButton: { borderRadius: radius.md, overflow: 'hidden' },
  agentGroupInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  sectionTabs: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  sectionTabSlot: { flex: 1, minWidth: 0 },
  sectionTab: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
    borderRadius: radius.md,
  },
  sectionTabIdle: {
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  sectionTabLabel: { flexShrink: 1, fontSize: 11, lineHeight: 16 },
  sectionCount: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCountActive: { backgroundColor: colors.inkShadow },
  sectionCountText: { color: colors.text, fontFamily: fonts.black, fontSize: 10, lineHeight: 14 },
  subTabs: { gap: space.sm, paddingTop: space.sm, paddingBottom: 2 },
  subTab: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.surfaceGlass,
  },
  subTabActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  sectionHeading: { marginTop: space.md, marginBottom: space.xs },
  statsCard: { flexDirection: 'row', alignItems: 'center', marginBottom: space.sm },
  networkStatDivider: { width: 1, alignSelf: 'stretch', marginVertical: 10, backgroundColor: colors.glassEdge },
  personCard: { marginBottom: space.sm, overflow: 'hidden' },
  personRow: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  personDetails: { flex: 1, minWidth: 0 },
  personCopy: { gap: 2 },
  personMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  personUsername: { flexShrink: 1 },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.background,
  },
  moreButton: { width: 32 },
  searchCard: { marginBottom: space.xs, overflow: 'hidden' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 56,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 13,
    fontFamily: fonts.medium,
    paddingVertical: 8,
    textAlign: 'right',
  },
  searchHint: { marginHorizontal: 2, marginBottom: space.sm },
  divider: { height: 1, backgroundColor: colors.borderSoft, marginVertical: space.md },
  conversationTitleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  unreadBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  unreadText: { color: colors.text, fontFamily: fonts.black, fontSize: 11, lineHeight: 14 },
  pendingChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  invitationCard: { marginBottom: space.sm },
  inviteHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  inviteCopy: { flex: 1, minWidth: 0, gap: 1 },
  inviteActions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  challengeCreateCard: { marginBottom: space.md, overflow: 'hidden' },
  challengeHeading: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  challengeHeadingCopy: { flex: 1, minWidth: 0, gap: 1 },
  playerCountRow: { flexDirection: 'row', gap: space.sm, marginVertical: space.xs },
  playerCountChip: { flex: 1 },
  opponentRow: { marginTop: 2 },
  opponentInner: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  opponentLocked: { opacity: 0.45 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.textMuted,
  },
  checkboxActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkboxCheck: { color: colors.text, fontFamily: fonts.black, fontSize: 12, lineHeight: 16 },
  challengeSubmit: { marginTop: space.md },
  challengeCard: { marginBottom: space.sm },
  participants: { gap: 2 },
  challengeParticipant: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSoft,
  },
  challengeScore: { flexShrink: 0 },
  challengeNote: { marginTop: space.sm },
  rollButton: { marginTop: space.md },
});
