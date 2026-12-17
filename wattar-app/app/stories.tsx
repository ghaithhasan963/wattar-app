import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { VideoView, useVideoPlayer } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, CirclePlay, Plus, Trash2, Video, X } from 'lucide-react-native';
import { colors, fonts, gradients, radius, space } from '@/lib/theme';
import { supabase, uploadPrivateMedia } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { Screen } from '@/components/ui/Screen';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { AppText, Avatar, EmptyState, GlowBadge, IconButton, Reveal } from '@/components/ui';

const STORY_BUCKET = 'wattar-stories';
const IMAGE_LIMIT = 10 * 1024 * 1024;
const VIDEO_LIMIT = 20 * 1024 * 1024;

interface Story {
  story_id: string;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  caption: string;
  media_path: string;
  media_type: 'image' | 'video';
  created_at: string;
  expires_at: string;
  media_url: string;
}

export default function StoriesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuthStore();
  const [stories, setStories] = useState<Story[]>([]);
  const [caption, setCaption] = useState('');
  const [selectedStory, setSelectedStory] = useState<Story | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: storiesError } = await supabase.rpc('list_active_stories');
      if (storiesError) throw storiesError;

      const activeStories = (data ?? []) as Omit<Story, 'media_url'>[];
      const signedStories = await Promise.all(activeStories.map(async (story) => {
        const remainingSeconds = Math.floor((new Date(story.expires_at).getTime() - Date.now()) / 1000);
        if (remainingSeconds <= 0) return null;
        const { data: signedUrl, error: signedUrlError } = await supabase.storage
          .from(STORY_BUCKET)
          .createSignedUrl(story.media_path, Math.min(3600, remainingSeconds));
        if (signedUrlError) throw signedUrlError;
        return { ...story, media_url: signedUrl.signedUrl };
      }));
      setStories(signedStories.filter((story): story is Story => story !== null));
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'تعذر تحميل اللحظات.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStories();
  }, [loadStories]);

  const createStory = async () => {
    if (!user?.id || uploading) return;
    setUploading(true);
    let uploadedPath: string | null = null;
    let storyCreated = false;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('إذن الصور مطلوب', 'اسمح بالوصول إلى الصور والفيديوهات لنشر لحظة.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        allowsEditing: false,
        quality: 0.8,
        videoMaxDuration: 30,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const isVideo = asset.type === 'video' || asset.mimeType?.startsWith('video/') === true;
      const mediaType: Story['media_type'] = isVideo ? 'video' : 'image';
      const contentType = asset.mimeType ?? (isVideo ? 'video/mp4' : 'image/jpeg');
      const extensions: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'video/mp4': 'mp4',
        'video/quicktime': 'mov',
      };
      const extension = extensions[contentType];
      if (!extension) {
        Alert.alert('صيغة غير مدعومة', 'اختر صورة JPG أو PNG أو WebP، أو فيديو MP4 أو MOV.');
        return;
      }
      if (asset.fileSize && asset.fileSize > (isVideo ? VIDEO_LIMIT : IMAGE_LIMIT)) {
        Alert.alert('حجم الملف كبير', isVideo ? 'الحد الأقصى للفيديو 20 ميغابايت.' : 'الحد الأقصى للصورة 10 ميغابايت.');
        return;
      }

      const fileId = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      uploadedPath = `${user.id}/story-${fileId}.${extension}`;
      await uploadPrivateMedia(
        asset.uri,
        STORY_BUCKET,
        uploadedPath,
        contentType,
        isVideo ? VIDEO_LIMIT : IMAGE_LIMIT,
      );

      const { error: createError } = await supabase.rpc('create_my_story', {
        p_media_path: uploadedPath,
        p_media_type: mediaType,
        p_caption: caption.trim(),
      });
      if (createError) throw createError;
      storyCreated = true;
      uploadedPath = null;
      setCaption('');
      await loadStories();
      Alert.alert('تم نشر اللحظة', 'ستبقى لحظتك متاحة لمدة 24 ساعة.');
    } catch (caught: unknown) {
      if (uploadedPath && !storyCreated) {
        const { error: cleanupError } = await supabase.storage.from(STORY_BUCKET).remove([uploadedPath]);
        if (cleanupError) console.warn('[Wattar] Story upload cleanup failed:', cleanupError.message);
      }
      Alert.alert('تعذر نشر اللحظة', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    } finally {
      setUploading(false);
    }
  };

  const deleteStory = async (story: Story) => {
    try {
      const { data: mediaPath, error: deleteError } = await supabase.rpc('delete_my_story', {
        p_story_id: story.story_id,
      });
      if (deleteError) throw deleteError;
      if (typeof mediaPath !== 'string') throw new Error('لم يتم إرجاع مسار ملف اللحظة');
      const { error: storageError } = await supabase.storage.from(STORY_BUCKET).remove([mediaPath]);
      if (storageError) throw storageError;
      setSelectedStory(null);
      await loadStories();
    } catch (caught: unknown) {
      Alert.alert('تعذر حذف اللحظة', caught instanceof Error ? caught.message : 'حاول مرة أخرى.');
    }
  };

  return (
    <Screen style={styles.screen}>
      <View style={styles.container}>
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <AppText variant="h2" style={styles.title}>لحظات المجتمع</AppText>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Reveal index={0}>
            <Card padded style={styles.createCard} glowColor={colors.goldGlow}>
              <LinearGradient
                colors={gradients.heroWarm}
                start={{ x: 1, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={styles.createGlow}
                pointerEvents="none"
              />
              <GlowBadge label="لحظة جديدة" color={colors.gold} />
              <AppText variant="h2" align="right">شارك لحظتك</AppText>
              <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.createDescription}>
                صورة أو فيديو حتى 30 ثانية. تختفي اللحظة بعد 24 ساعة.
              </AppText>
              <TextInput
                style={styles.captionInput}
                value={caption}
                onChangeText={setCaption}
                placeholder="أضف تعليقًا (اختياري)"
                placeholderTextColor={colors.textSecondary}
                maxLength={160}
                textAlign="right"
              />
              <Button
                label={uploading ? 'جاري النشر...' : 'اختيار صورة أو فيديو'}
                onPress={() => void createStory()}
                disabled={uploading}
                loading={uploading}
                variant="gold"
                size="md"
                fullWidth
                icon={!uploading ? <Plus size={18} color={colors.background} /> : undefined}
              />
            </Card>
          </Reveal>

          <Reveal index={1}>
            <AppText variant="label" color={colors.text} align="right" style={styles.sectionTitle}>اللحظات النشطة</AppText>
          </Reveal>

          {loading ? (
            <View style={styles.state}><ActivityIndicator color={colors.primary} /></View>
          ) : error ? (
            <Card padded style={styles.errorCard}>
              <AppText variant="caption" color={colors.danger} align="center">{error}</AppText>
              <Button label="إعادة المحاولة" onPress={() => void loadStories()} variant="ghost" size="sm" />
            </Card>
          ) : stories.length === 0 ? (
            <Reveal index={2}>
              <Card padded>
                <EmptyState
                  icon={<CirclePlay size={26} color={colors.primary} />}
                  title="لا توجد لحظات نشطة بعد"
                  caption="انشر أول لحظة لتبدأ المشاركة مع المجتمع."
                />
              </Card>
            </Reveal>
          ) : (
            stories.map((story, index) => (
              <Reveal key={story.story_id} index={Math.min(index + 2, 8)}>
                <Card
                  padded
                  style={styles.storyCard}
                  glowColor={story.media_type === 'video' ? colors.primaryGlow : colors.goldGlow}
                  borderColor={story.media_type === 'video' ? colors.primary : colors.gold}
                  accessibilityLabel={story.display_name || story.username}
                  onPress={() => setSelectedStory(story)}
                >
                  <Avatar
                    uri={story.avatar_url}
                    name={story.display_name ?? story.username}
                    size={50}
                    ringColor={story.media_type === 'video' ? colors.primary : colors.gold}
                    ringWidth={2}
                  />
                  <View style={styles.storyCopy}>
                    <AppText variant="label" color={colors.text} align="right" numberOfLines={1}>{story.display_name || story.username}</AppText>
                    <AppText variant="caption" color={colors.textSecondary} align="right" numberOfLines={2}>{story.caption || 'شارك لحظة جديدة'}</AppText>
                    <AppText variant="micro" color={colors.gold} align="right">
                      تنتهي {new Date(story.expires_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}
                    </AppText>
                  </View>
                  {story.media_type === 'video' ? (
                    <View style={[styles.storyThumb, styles.storyThumbVideo]}>
                      <Video size={18} color={colors.primary} />
                    </View>
                  ) : (
                    <Image source={{ uri: story.media_url }} style={[styles.storyThumb, styles.storyThumbImage]} />
                  )}
                </Card>
              </Reveal>
            ))
          )}
        </ScrollView>
      </View>

      <Modal visible={selectedStory !== null} transparent animationType="fade" onRequestClose={() => setSelectedStory(null)}>
        {selectedStory && (
          <View style={[styles.viewer, { paddingTop: insets.top + 8 }]}>
            <LinearGradient
              colors={gradients.screen}
              locations={[0, 0.5, 1]}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={styles.viewerHeader}>
              <Avatar
                uri={selectedStory.avatar_url}
                name={selectedStory.display_name ?? selectedStory.username}
                size={36}
                ringColor={colors.gold}
                ringWidth={1}
              />
              <View style={styles.viewerUser}>
                <AppText variant="label" color={colors.text} align="right">{selectedStory.display_name || selectedStory.username}</AppText>
                <AppText variant="micro" color={colors.textSecondary} align="right">
                  تنتهي {new Date(selectedStory.expires_at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' })}
                </AppText>
              </View>
              {selectedStory.user_id === user?.id && (
                <IconButton size={38} onPress={() => void deleteStory(selectedStory)} accessibilityLabel="حذف اللحظة">
                  <Trash2 size={18} color={colors.danger} />
                </IconButton>
              )}
              <IconButton size={38} onPress={() => setSelectedStory(null)} accessibilityLabel="إغلاق اللحظة">
                <X size={19} color={colors.text} />
              </IconButton>
            </View>
            <View style={styles.mediaFrame}>
              <StoryMedia key={selectedStory.story_id} story={selectedStory} />
            </View>
            {selectedStory.caption ? <AppText variant="body" color={colors.text} align="center" style={styles.viewerCaption}>{selectedStory.caption}</AppText> : null}
          </View>
        )}
      </Modal>
    </Screen>
  );
}

function StoryMedia({ story }: { story: Story }) {
  if (story.media_type === 'image') {
    return <Image source={{ uri: story.media_url }} style={styles.media} resizeMode="contain" />;
  }
  return <StoryVideo uri={story.media_url} />;
}

function StoryVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = false;
    videoPlayer.play();
  });
  return <VideoView player={player} style={styles.media} contentFit="contain" nativeControls />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  headerSpacer: { width: 40 },
  title: { flex: 1, minWidth: 0, textAlign: 'center' },
  content: { paddingBottom: space.xxxl, gap: space.md },
  createCard: { gap: space.sm, overflow: 'hidden' },
  createGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 110, opacity: 0.6 },
  createDescription: { lineHeight: 20 },
  captionInput: {
    minHeight: 48,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    color: colors.text,
    fontFamily: fonts.medium,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  sectionTitle: { marginTop: space.sm },
  state: { alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.sm },
  errorCard: { alignItems: 'center', gap: space.sm },
  storyCard: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  storyCopy: { flex: 1, gap: 2 },
  storyThumb: { width: 48, height: 48, borderRadius: 14 },
  storyThumbVideo: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryHaze,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  storyThumbImage: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.goldLine,
  },
  viewer: { flex: 1, backgroundColor: colors.backgroundDeep, paddingHorizontal: space.md, paddingBottom: space.xl },
  viewerHeader: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  viewerUser: { flex: 1, gap: 2 },
  mediaFrame: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  media: { width: '100%', height: '100%' },
  viewerCaption: { paddingVertical: space.lg },
});
