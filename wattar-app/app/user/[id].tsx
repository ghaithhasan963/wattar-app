import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  Pressable,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  BadgeCheck,
  ChevronRight,
  ImagePlus,
  LockKeyhole,
  MessageCircle,
  Mic,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  UserRoundX,
  Users,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { supabase, uploadPrivateMedia } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, Avatar, EmptyState, GlowBadge, IconButton, Reveal, Skeleton, StatPill } from '@/components/ui';

const POST_BUCKET = 'wattar-posts';
const IMAGE_LIMIT = 10 * 1024 * 1024;

interface WattarProfile {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  is_private: boolean;
  is_friend: boolean;
  is_following: boolean;
  is_verified_host?: boolean;
  is_host_program_member?: boolean;
}

interface SocialProgress {
  level: number;
  experience_points: number;
  follower_count: number;
  following_count: number;
}

interface ProfilePost {
  post_id: string;
  user_id: string;
  caption: string;
  media_path: string;
  created_at: string;
  media_url: string;
}

export default function UserProfileScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuthStore();
  const [profile, setProfile] = useState<WattarProfile | null>(null);
  const [progress, setProgress] = useState<SocialProgress | null>(null);
  const [posts, setPosts] = useState<ProfilePost[]>([]);
  const [achievements, setAchievements] = useState<{ key: string; title: string; emoji: string }[]>([]);
  const [caption, setCaption] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOwnProfile = user?.id === id;

  const entrance = useSharedValue(0);
  useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const loadProfile = useCallback(async () => {
    if (!id) {
      setLoading(false);
      setError('رابط الملف الشخصي غير صالح.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data: profileData, error: profileError } = await supabase.rpc('get_wattar_profile', {
        p_user_id: id,
      });
      if (profileError) throw profileError;
      const profileRow = Array.isArray(profileData) ? profileData[0] : profileData;
      if (!profileRow || typeof profileRow !== 'object') {
        setProfile(null);
        setPosts([]);
        setProgress(null);
        return;
      }

      const [hostResult, hostProgramResult] = await Promise.all([
        supabase
          .from('verified_hosts')
          .select('user_id')
          .eq('user_id', id)
          .eq('status', 'active')
          .maybeSingle(),
        supabase.rpc('is_wattar_host_program_member', { p_user_id: id }),
      ]);
      if (hostResult.error) throw hostResult.error;
      if (hostProgramResult.error) throw hostProgramResult.error;

      const loadedProfile = {
        ...(profileRow as WattarProfile),
        is_verified_host: Boolean(hostResult.data),
        is_host_program_member: hostProgramResult.data === true,
      };
      setProfile(loadedProfile);
      if (loadedProfile.is_private) {
        setPosts([]);
        setProgress(null);
        setAchievements([]);
        return;
      }

      const [postsResult, progressResult, achievementsResult] = await Promise.all([
        supabase.rpc('list_wattar_profile_posts', { p_user_id: id }),
        supabase.rpc('get_wattar_progress', { p_user_id: id }),
        supabase.rpc('get_user_achievements', { p_user_id: id }),
      ]);
      if (postsResult.error) throw postsResult.error;
      if (progressResult.error) throw progressResult.error;
      if (achievementsResult.error) throw achievementsResult.error;

      const postRows = (postsResult.data ?? []) as Omit<ProfilePost, 'media_url'>[];
      const signedPosts = await Promise.all(
        postRows.map(async (post) => {
          const { data: signedUrl, error: signedUrlError } = await supabase.storage
            .from(POST_BUCKET)
            .createSignedUrl(post.media_path, 3600);
          if (signedUrlError) throw signedUrlError;
          return { ...post, media_url: signedUrl.signedUrl };
        }),
      );
      const progressRow = Array.isArray(progressResult.data) ? progressResult.data[0] : progressResult.data;
      setPosts(signedPosts);
      setProgress(progressRow && typeof progressRow === 'object' ? (progressRow as SocialProgress) : null);
      setAchievements((achievementsResult.data ?? []) as { key: string; title: string; emoji: string }[]);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل الملف الشخصي.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const sendFriendRequest = async () => {
    if (!profile || busy) return;
    setBusy(true);
    try {
      const { error: requestError } = await supabase.rpc('send_friend_request', {
        p_recipient_id: profile.user_id,
      });
      if (requestError) throw requestError;
      Alert.alert('تم إرسال الطلب', `أرسلنا طلب صداقة إلى @${profile.username}.`);
    } catch (caught: unknown) {
      Alert.alert('تعذر إرسال الطلب', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const openConversation = async () => {
    if (!profile || busy) return;
    setBusy(true);
    try {
      const { data, error: conversationError } = await supabase.rpc('create_private_conversation', {
        p_other_user_id: profile.user_id,
      });
      if (conversationError) throw conversationError;
      if (!data) throw new Error('لم يتم إنشاء المحادثة.');
      router.push(`/messages/${data}`);
    } catch (caught: unknown) {
      Alert.alert('تعذر فتح المحادثة', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const toggleFollow = async () => {
    if (!profile || busy) return;
    const wasFollowing = profile.is_following;
    setBusy(true);
    try {
      const { error: followError } = await supabase.rpc(
        wasFollowing ? 'unfollow_wattar_user' : 'follow_wattar_user',
        { p_user_id: profile.user_id },
      );
      if (followError) throw followError;
      setProfile((current) => (current ? { ...current, is_following: !wasFollowing } : current));
      setProgress((current) =>
        current ? { ...current, follower_count: Math.max(0, current.follower_count + (wasFollowing ? -1 : 1)) } : current,
      );
    } catch (caught: unknown) {
      Alert.alert('تعذر تحديث المتابعة', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const blockUser = () => {
    if (!profile || busy) return;
    Alert.alert(
      'حظر المستخدم؟',
      'لن تتمكنا من مراسلة أو متابعة بعضكما، وستُلغى طلبات الصداقة المعلّقة والدعوات.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حظر',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const { error: blockError } = await supabase.rpc('block_wattar_user', {
                p_user_id: profile.user_id,
              });
              if (blockError) throw blockError;
              Alert.alert('تم الحظر', 'لن يظهر لك هذا المستخدم بعد الآن. يمكنك إلغاء الحظر من الإعدادات.');
              router.back();
            } catch (caught: unknown) {
              Alert.alert('تعذر حظر المستخدم', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const createPost = async () => {
    if (!user?.id || uploading) return;
    setUploading(true);
    let uploadedPath: string | null = null;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('إذن الصور مطلوب', 'اسمح بالوصول إلى الصور لاختيار صورة للمنشور.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.85,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const contentType = asset.mimeType ?? 'image/jpeg';
      const extensions: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
      };
      const extension = extensions[contentType];
      if (!extension) {
        Alert.alert('صيغة غير مدعومة', 'اختر صورة JPG أو PNG أو WebP.');
        return;
      }
      if (asset.fileSize && asset.fileSize > IMAGE_LIMIT) {
        Alert.alert('حجم الصورة كبير', 'الحد الأقصى للصورة 10 ميغابايت.');
        return;
      }

      uploadedPath = `${user.id}/post-${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
      await uploadPrivateMedia(asset.uri, POST_BUCKET, uploadedPath, contentType, IMAGE_LIMIT);
      const { error: postError } = await supabase.rpc('create_my_post', {
        p_media_path: uploadedPath,
        p_caption: caption.trim(),
      });
      if (postError) throw postError;
      uploadedPath = null;
      setCaption('');
      await loadProfile();
      Alert.alert('تم نشر الصورة', 'أُضيفت الصورة إلى ملفك الشخصي.');
    } catch (caught: unknown) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from(POST_BUCKET).remove([uploadedPath]);
        if (cleanupError) console.warn('[Wattar] Post upload cleanup failed:', cleanupError.message);
      }
      Alert.alert('تعذر نشر الصورة', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setUploading(false);
    }
  };

  const deletePost = async (post: ProfilePost) => {
    try {
      const { data: mediaPath, error: deleteError } = await supabase.rpc('delete_my_post', {
        p_post_id: post.post_id,
      });
      if (deleteError) throw deleteError;
      if (typeof mediaPath !== 'string') throw new Error('لم يتم إرجاع مسار الصورة');
      const { error: storageError } = await supabase.storage.from(POST_BUCKET).remove([mediaPath]);
      if (storageError) throw storageError;
      await loadProfile();
    } catch (caught: unknown) {
      Alert.alert('تعذر حذف المنشور', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    }
  };

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <AppText variant="h2" style={styles.title}>الملف الشخصي</AppText>
          <View style={styles.headerSpacer} />
        </View>

        {loading ? (
          <View style={styles.state}>
            <Card padded style={styles.skeletonCard}>
              <Skeleton width={96} height={96} borderRadius={48} />
              <Skeleton width="60%" height={18} borderRadius={radius.xs} style={{ marginTop: space.md }} />
              <Skeleton width="40%" height={12} borderRadius={radius.xs} style={{ marginTop: space.sm }} />
            </Card>
          </View>
        ) : error ? (
          <View style={styles.state}>
            <Card padded style={styles.errorCard}>
              <AppText variant="body" color={colors.danger} align="center">{error}</AppText>
              <Button label="إعادة المحاولة" onPress={() => void loadProfile()} variant="ghost" size="sm" />
            </Card>
          </View>
        ) : !profile ? (
          <View style={styles.state}>
            <Card padded>
              <EmptyState title="الحساب غير متاح" caption="هذا الحساب غير متاح حالياً." />
            </Card>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Reveal index={0}>
              <Card padded style={styles.profileCard} glowColor={colors.primaryGlow}>
                <LinearGradient
                  colors={gradients.cardGlow}
                  start={{ x: 1, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={styles.profileBanner}
                  pointerEvents="none"
                />
                <Avatar
                  uri={profile.avatar_url}
                  name={profile.display_name || profile.username}
                  size={96}
                  ringColor={colors.primaryGlow}
                  ringWidth={2}
                />
                <AppText variant="h2" color={colors.text} align="center" style={styles.displayName}>
                  {profile.display_name || profile.username}
                </AppText>
                <AppText variant="caption" color={colors.textSecondary} align="center">@{profile.username}</AppText>

                {profile.is_verified_host ? (
                  <GlowBadge
                    label="حساب موثّق"
                    color={colors.gold}
                    icon={<BadgeCheck size={12} color={colors.gold} />}
                    style={styles.badgeGap}
                  />
                ) : null}

                {profile.is_host_program_member ? (
                  <GlowBadge
                    label="عضوة برنامج المضيفات"
                    color={colors.primary}
                    icon={<Mic size={12} color={colors.primary} />}
                    style={styles.badgeGap}
                  />
                ) : null}

                {!isOwnProfile ? (
                  <Button
                    label={busy ? '...' : 'مراسلة'}
                    onPress={() => void openConversation()}
                    disabled={busy}
                    variant="primary"
                    size="md"
                    icon={!busy ? <MessageCircle size={16} color={colors.text} /> : undefined}
                    style={styles.messageButton}
                  />
                ) : null}

                {!profile.is_private && profile.bio ? (
                  <AppText variant="caption" color={colors.text} align="center" style={styles.bio}>
                    {profile.bio}
                  </AppText>
                ) : null}

                {profile.is_private ? (
                  <View style={styles.privateNotice}>
                    <LockKeyhole size={17} color={colors.gold} />
                    <AppText variant="label" color={colors.gold}>هذا الملف مقيّد الخصوصية</AppText>
                  </View>
                ) : (
                  <>
                    <View style={styles.stats}>
                      <StatPill
                        icon={<Users size={14} color={colors.primary} />}
                        value={String(progress?.follower_count ?? 0)}
                        label="متابع"
                        style={styles.statSlot}
                      />
                      <StatPill
                        icon={<Users size={14} color={colors.teal} />}
                        value={String(progress?.following_count ?? 0)}
                        label="يتابع"
                        style={styles.statSlot}
                      />
                    </View>

                    {!isOwnProfile ? (
                      <View style={styles.actions}>
                        {!profile.is_friend ? (
                          <Button
                            label="إضافة صديق"
                            onPress={() => void sendFriendRequest()}
                            disabled={busy}
                            variant="ghost"
                            size="sm"
                            icon={<UserPlus size={16} color={colors.text} />}
                          />
                        ) : null}
                        <Button
                          label={profile.is_following ? 'إلغاء المتابعة' : 'متابعة'}
                          onPress={() => void toggleFollow()}
                          disabled={busy}
                          loading={busy}
                          variant="primary"
                          size="sm"
                          icon={!busy ? (profile.is_following ? <UserCheck size={16} color={colors.text} /> : <UserPlus size={16} color={colors.text} />) : undefined}
                        />
                      </View>
                    ) : null}
                  </>
                )}

                {!isOwnProfile ? (
                  <Pressable
                    style={styles.blockButton}
                    onPress={blockUser}
                    disabled={busy}
                    accessibilityLabel="حظر المستخدم"
                  >
                    <UserRoundX size={15} color={colors.danger} />
                    <AppText variant="micro" color={colors.danger}>حظر المستخدم</AppText>
                  </Pressable>
                ) : null}
              </Card>
            </Reveal>

            {!profile.is_private && achievements.length ? (
              <Reveal index={1}>
                <Card padded style={styles.achievementsCard}>
                  <SectionHeader title="الإنجازات" accentColor={colors.gold} />
                  <View style={styles.achievementsWrap}>
                    {achievements.map((item) => (
                      <View key={item.key} style={styles.achievementChip}>
                        <AppText variant="caption">{item.emoji}</AppText>
                        <AppText variant="micro" color={colors.gold}>{item.title}</AppText>
                      </View>
                    ))}
                  </View>
                </Card>
              </Reveal>
            ) : null}

            {profile.is_private ? (
              <Reveal index={1}>
                <Card padded style={styles.emptyCard}>
                  <EmptyState
                    icon={<LockKeyhole size={24} color={colors.gold} />}
                    title="الصور غير متاحة"
                    caption="قد تكون متاحة للأصدقاء فقط. أرسل طلب صداقة إن كان صاحب الملف يعرفك."
                    actionLabel={!profile.is_friend && !isOwnProfile ? 'إرسال طلب صداقة' : undefined}
                    onAction={!profile.is_friend && !isOwnProfile ? () => void sendFriendRequest() : undefined}
                  />
                </Card>
              </Reveal>
            ) : (
              <>
                {isOwnProfile ? (
                  <Reveal index={2}>
                    <Card padded style={styles.createCard}>
                      <SectionHeader title="شارك صورة" accentColor={colors.primary} />
                      <TextInput
                        style={styles.captionInput}
                        value={caption}
                        onChangeText={setCaption}
                        placeholder="اكتب تعليقًا (اختياري)"
                        placeholderTextColor={colors.textSecondary}
                        maxLength={500}
                        multiline
                        textAlign="right"
                      />
                      <Button
                        label={uploading ? 'جارٍ النشر...' : 'نشر صورة'}
                        onPress={() => void createPost()}
                        disabled={uploading}
                        loading={uploading}
                        variant="primary"
                        size="md"
                        fullWidth
                        icon={!uploading ? <ImagePlus size={17} color={colors.text} /> : undefined}
                      />
                      <AppText variant="micro" color={colors.textSecondary} align="right" style={styles.limitText}>
                        صور JPG أو PNG أو WebP، حتى 10 ميغابايت. الحد اليومي 10 منشورات.
                      </AppText>
                    </Card>
                  </Reveal>
                ) : null}

                <Reveal index={3}>
                  <SectionHeader title="المنشورات" accentColor={colors.teal} />
                </Reveal>

                {posts.length ? (
                  posts.map((post, index) => (
                    <Reveal key={post.post_id} index={Math.min(index + 4, 8)}>
                      <Card padded={false} style={styles.postCard}>
                        <Image source={{ uri: post.media_url }} style={styles.postImage} resizeMode="cover" />
                        <View style={styles.postFooter}>
                          <AppText variant="micro" color={colors.textSecondary}>
                            {new Date(post.created_at).toLocaleDateString('ar')}
                          </AppText>
                          {isOwnProfile ? (
                            <Pressable onPress={() => void deletePost(post)} accessibilityLabel="حذف المنشور" style={styles.deleteButton}>
                              <Trash2 size={17} color={colors.danger} />
                            </Pressable>
                          ) : null}
                        </View>
                        {post.caption ? (
                          <AppText variant="caption" color={colors.text} align="right" style={styles.postCaption}>
                            {post.caption}
                          </AppText>
                        ) : null}
                      </Card>
                    </Reveal>
                  ))
                ) : (
                  <Reveal index={4}>
                    <Card padded style={styles.emptyCard}>
                      <EmptyState
                        icon={<ImagePlus size={24} color={colors.primary} />}
                        title="لا توجد منشورات بعد"
                        caption={isOwnProfile ? 'شارك أول صورة من ملفك.' : 'لم يشارك هذا المستخدم صورًا بعد.'}
                      />
                    </Card>
                  </Reveal>
                )}
              </>
            )}
          </ScrollView>
        )}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  headerSpacer: { width: 40 },
  title: { flex: 1, minWidth: 0, textAlign: 'center' },
  content: { paddingBottom: space.xxxl },
  state: { flex: 1, justifyContent: 'center' },
  skeletonCard: { alignItems: 'center' },
  errorCard: { alignItems: 'center', gap: space.md },
  profileCard: { alignItems: 'center', marginBottom: space.md, overflow: 'hidden' },
  profileBanner: { position: 'absolute', top: 0, left: 0, right: 0, height: 120, opacity: 0.7 },
  displayName: { marginTop: space.md },
  badgeGap: { marginTop: space.sm },
  hostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    marginTop: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.goldHaze,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  hostProgramBadge: { backgroundColor: colors.primarySoft, borderColor: colors.borderStrong },
  messageButton: { marginTop: space.md },
  bio: { marginTop: space.md, lineHeight: 20, maxWidth: 320 },
  privateNotice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  stats: { flexDirection: 'row', gap: space.sm, marginTop: space.md, alignSelf: 'stretch' },
  statSlot: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md, flexWrap: 'wrap', justifyContent: 'center' },
  blockButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    marginTop: space.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.dangerLine,
    backgroundColor: colors.dangerHaze,
  },
  achievementsCard: { marginBottom: space.md },
  achievementsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  achievementChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  createCard: { marginBottom: space.md },
  captionInput: {
    minHeight: 52,
    maxHeight: 120,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 13,
    fontFamily: fonts.medium,
    marginBottom: space.md,
  },
  limitText: { marginTop: space.sm, lineHeight: 18 },
  postCard: { overflow: 'hidden', marginBottom: space.md },
  postImage: { width: '100%', aspectRatio: 1, backgroundColor: colors.surfaceMuted },
  postFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingTop: space.md,
  },
  deleteButton: { padding: space.xs },
  postCaption: { paddingHorizontal: space.md, paddingVertical: space.sm, lineHeight: 20 },
  emptyCard: { marginBottom: space.md },
});
