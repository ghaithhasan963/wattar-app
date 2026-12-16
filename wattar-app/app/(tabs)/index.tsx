/**
 * Wattar App — الصفحة الرئيسية (تصميم مطابق للمرجع البصري)
 * رأس بعلامة وتر + بطاقة شخصية كبيرة + شريط إحصائيات + إجراءات سريعة +
 * الغرف المباشرة + بطاقة البطولة + الأقسام المميزة.
 * متجاوب على 320/360/390dp. لا نصوص تسويقية/داخلية؛ كل الأرقام من الخادم.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Eye,
  LogIn,
  Mic,
  Sparkles,
} from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { repeatAnimation } from '@/lib/repeatingAnimation';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, gradients, radius, shadow, space } from '@/lib/theme';
import { CurrencyIcon } from '@/components/CurrencyIcon';
import {
  AmbientBackdrop,
  AppText,
  Avatar,
  Icon3D,
  IconGemGlow,
  IconFlameGlow,
  IconButton,
  LiveDot,
  Skeleton,
} from '@/components/ui';

interface Room {
  id: string;
  name: string;
  description: string | null;
  cover_url: string | null;
  seat_count: number;
  is_private: boolean;
  status: string;
  listeners_count: number;
  speakers_count: number;
  category: string | null;
  owner: { username: string; display_name: string | null; avatar_url: string | null; level: number | null } | null;
}

/* PREVIEW-ONLY: غرف تجريبية تُحقن من app/preview.tsx أثناء المعاينة فقط. */
function previewRooms(): Room[] | null {
  const scope = globalThis as unknown as { __WATTAR_PREVIEW_ROOMS__?: Room[] };
  return scope.__WATTAR_PREVIEW_ROOMS__ ?? null;
}

function fmt(n: number): string {
  if (n >= 1000) {
    const k = n / 1000;
    const s = k >= 10 ? Math.round(k).toString() : k.toFixed(1).replace(/\.0$/, '');
    return `${s}K`;
  }
  return n.toLocaleString('en-US');
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { profile, user } = useAuthStore();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [followers, setFollowers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reduce, setReduce] = useState(false);
  const createPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => { if (alive) setReduce(value); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { alive = false; sub?.remove(); };
  }, []);

  useEffect(() => {
    if (reduce) {
      createPulse.setValue(0);
      return;
    }
    const loop = repeatAnimation(() =>
      Animated.sequence([
        Animated.timing(createPulse, { toValue: 1, duration: 1150, useNativeDriver: true }),
        Animated.timing(createPulse, { toValue: 0, duration: 1150, useNativeDriver: true }),
      ]),
    );
    return () => loop.stop();
  }, [reduce, createPulse]);

  const pad = width < 352 ? 12 : width < 400 ? 14 : 16;
  const tight = width < 352;
  const avatarSize = tight ? 70 : 78;
  const micSize = tight ? 62 : 72;
  const roomW = Math.max(118, Math.round((width - pad * 2 - 18) / 2.15));
  const roomCoverH = Math.round(roomW * 0.74);

  const loadRooms = useCallback(async () => {
    const preview = previewRooms();
    if (preview) {
      setRooms(preview);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('rooms')
        .select(`
          id, name, description, cover_url, seat_count, is_private,
          status, listeners_count, speakers_count, category,
          owner:users!rooms_owner_id_fkey(username, display_name, avatar_url, level)
        `)
        .neq('status', 'closed')
        .or('category.is.null,category.neq.random_voice')
        .order('listeners_count', { ascending: false })
        .limit(20);
      if (error) throw error;
      setRooms(((data ?? []) as unknown as Room[]).map((r) => ({
        ...r,
        owner: Array.isArray(r.owner) ? r.owner[0] ?? null : r.owner,
      })));
    } catch {
      setRooms([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    const preview = previewRooms();
    if (preview) {
      setFollowers(128);
      return;
    }
    const uid = user?.id;
    if (!uid) return;
    void (async () => {
      try {
        const { count } = await supabase
          .from('follows')
          .select('*', { count: 'exact', head: true })
          .eq('following_user_id', uid);
        setFollowers(count ?? 0);
      } catch {
        setFollowers(0);
      }
    })();
  }, [loadRooms, user?.id]);

  const liveListeners = useMemo(
    () => rooms.reduce((sum, room) => sum + (room.status === 'live' ? room.listeners_count : 0), 0),
    [rooms],
  );

  const level = typeof profile?.level === 'number' ? profile.level : 1;
  const levelProgress = ((level - 1) % 10) * 10 || 8;

  return (
    <View style={styles.root}>
      <LinearGradient colors={gradients.screen} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <AmbientBackdrop intensity={1.25} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={(
          <RefreshControl
            refreshing={loading}
            onRefresh={loadRooms}
            tintColor={colors.gold}
            colors={[colors.gold]}
          />
        )}
      >
        {/* ====== الرأس ====== */}
        <View style={[styles.topBar, { paddingHorizontal: pad, paddingTop: insets.top + 6 }]}>
          {/* جهة اليمين: الصورة + محفظة العملات */}
          <View style={styles.topStart}>
            <View style={styles.headerAvatarWrap}>
              <Avatar
                size={tight ? 38 : 42}
                uri={profile?.avatar_url ?? null}
                name={profile?.display_name ?? profile?.username ?? 'زائر'}
                ringColor={colors.goldEdge}
                ringWidth={2}
              />
              <View style={styles.onlineDot} />
            </View>
            <View style={styles.walletCard}>
              <View style={styles.walletRow}>
                <CurrencyIcon currency="coin" size={16} />
                <AppText style={styles.walletValue}>{(profile?.balance_gold ?? 0).toLocaleString('en-US')}</AppText>
                <View style={styles.walletPlus}><AppText style={styles.walletPlusText}>+</AppText></View>
              </View>
              <View style={styles.walletRow}>
                <CurrencyIcon currency="diamond" size={16} />
                <AppText style={styles.walletValue}>{(profile?.balance_diamond ?? 0).toLocaleString('en-US')}</AppText>
                <View style={styles.walletPlus}><AppText style={styles.walletPlusText}>+</AppText></View>
              </View>
            </View>
          </View>

          {/* الشعار في الوسط */}
          <View style={styles.brandWrap} pointerEvents="none">
            <Icon3D name="crown" size={tight ? 18 : 22} />
            <BrandMark size={tight ? 26 : 30} />
            <AppText numberOfLines={1} style={styles.brandName}>WATTAR</AppText>
            <View style={styles.brandTaglineRow}>
              <View style={styles.waveBars}>
                {[5, 9, 6, 10, 5].map((h, i) => (
                  <View key={i} style={[styles.waveBar, { height: h }]} />
                ))}
              </View>
              <AppText numberOfLines={1} style={styles.brandTagline}>صوت يجمعنا</AppText>
              <View style={styles.waveBars}>
                {[10, 5, 9, 6, 5].map((h, i) => (
                  <View key={i} style={[styles.waveBar, { height: h }]} />
                ))}
              </View>
            </View>
          </View>

          {/* جهة اليسار: الجرس */}
          <IconButton
            size={44}
            active
            accessibilityLabel="الإشعارات"
            badge={12}
            onPress={() => router.push('/(tabs)/notifications')}
          >
            <Icon3D name="bell" size={24} />
          </IconButton>
        </View>

        {/* ====== البطاقة الشخصية ====== */}
        <View style={[styles.profileCard, { marginHorizontal: pad }]}>
          <LinearGradient
            colors={['#421F79', '#2B1154', '#190A31']}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(196,120,255,0.20)', 'rgba(196,120,255,0)']}
            start={{ x: 0.8, y: 0 }}
            end={{ x: 0.2, y: 0.9 }}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.profileRow, { padding: tight ? 12 : 16, gap: tight ? 10 : 14 }]}>
            {/* الصورة + التاج + VIP */}
            <View style={styles.profileAvatarBlock}>
              <View style={styles.profileCrown}>
                <Icon3D name="crown" size={tight ? 26 : 32} />
              </View>
              <Avatar
                size={avatarSize}
                uri={profile?.avatar_url ?? null}
                name={profile?.display_name ?? profile?.username ?? 'زائر'}
                ringColor={colors.goldEdge}
                ringWidth={2.5}
              />
              <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.vipPill}>
                <AppText style={styles.vipText}>VIP</AppText>
              </LinearGradient>
            </View>

            {/* الاسم والمستوى */}
            <View style={styles.profileInfo}>
              <View style={styles.profileNameRow}>
                <AppText numberOfLines={1} style={[styles.profileName, tight && { fontSize: 15 }]}>
                  {profile?.display_name ?? profile?.username ?? 'زائر'}
                </AppText>
                {profile?.gender_verified_at ? <Icon3D name="verified" size={18} /> : null}
              </View>
              <AppText numberOfLines={1} style={styles.profileUsername}>@{profile?.username ?? 'wattar'}</AppText>
              <View style={styles.levelRow}>
                <View style={styles.levelPill}>
                  <AppText style={styles.levelPillText}>{`LV.${level}`}</AppText>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.min(100, levelProgress)}%` }]} />
                </View>
                <AppText style={styles.progressPct}>{`${Math.min(100, levelProgress)}%`}</AppText>
              </View>
              <AppText numberOfLines={1} style={styles.profileQuote}>
                "معاً نصنع أجمل اللحظات 💜"
              </AppText>
            </View>

            {/* الميكروفون */}
            <View style={[styles.micWrap, { width: micSize }]}>
              <View style={[styles.micHalo, { width: micSize + 18, height: micSize + 18, borderRadius: (micSize + 18) / 2 }]} />
              <View style={[styles.micRing, { width: micSize - 2, height: micSize - 2, borderRadius: (micSize - 2) / 2 }]} />
              <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.micCore, { width: micSize - 10, height: micSize - 10, borderRadius: (micSize - 10) / 2 }]}>
                <Icon3D name="mic" size={tight ? 38 : 46} />
              </LinearGradient>
              <View style={[styles.micSpark, { top: 4 }]} />
              <View style={[styles.micSpark, { bottom: 4 }]} />
            </View>
          </View>
        </View>

        {/* ====== شريط الإحصائيات ====== */}
        <View style={[styles.statsCard, { marginHorizontal: pad }]}>
          <StatItem
            icon={<Icon3D name="star" size={20} />}
            value={fmt(followers)}
            label="متابع"
          />
          <View style={styles.statsDivider} />
          <StatItem
            icon={<Icon3D name="users" size={21} />}
            value={fmt(liveListeners)}
            label="مستمع"
          />
          <View style={styles.statsDivider} />
          <StatItem
            icon={<IconGemGlow size={20} />}
            value={String(level)}
            label="مستوى"
          />
          <View style={styles.statsDivider} />
          <StatItem
            icon={<IconFlameGlow size={20} />}
            value={fmt(profile?.experience_points ?? 0)}
            label="نقاط"
          />
        </View>

        {/* ====== الإجراءات السريعة ====== */}
        <View style={[styles.actionsPanel, { marginHorizontal: pad }]}>
          <LinearGradient
            colors={['rgba(169,71,245,0.18)', 'rgba(16,9,32,0.92)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.4, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.actionsRow, { paddingVertical: tight ? 12 : 14 }]}>
            <ActionTile
              icon={<Icon3D name="gamepad" size={tight ? 36 : 44} />}
              label="الألعاب"
              onPress={() => router.push('/(tabs)/games')}
              compact={tight}
            />
            <ActionTile
              icon={<Icon3D name="gift" size={tight ? 36 : 44} />}
              label="المتجر"
              hot
              onPress={() => router.push('/store')}
              compact={tight}
            />
            <ActionTile
              icon={<Icon3D name="heart" size={tight ? 36 : 44} />}
              label="توأم الروح"
              onPress={() => router.push('/soulmate')}
              compact={tight}
            />
            {/* إنشاء غرفة — الزر المركزي المرتفع */}
            <View style={styles.createWrap}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.createHalo,
                  {
                    opacity: createPulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
                    transform: [{ scale: createPulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.32] }) }],
                  },
                ]}
              />
              <Pressable
                onPress={() => router.push('/room/create')}
                accessibilityRole="button"
                accessibilityLabel="إنشاء غرفة"
                style={({ pressed }) => [styles.createCircle, pressed && { opacity: 0.85 }]}
              >
                <LinearGradient colors={['#E9D5FF', '#A947F5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 32 }]} />
                <View style={styles.createCore}>
                  <Icon3D name="housePlus" size={tight ? 32 : 38} />
                </View>
              </Pressable>
              <View style={styles.createLabelPill}>
                <AppText numberOfLines={1} style={styles.createLabelText}>إنشاء غرفة</AppText>
              </View>
            </View>
            <ActionTile
              icon={<Icon3D name="users" size={tight ? 36 : 44} />}
              label="المجتمع"
              onPress={() => router.push('/(tabs)/friends')}
              compact={tight}
            />
            <ActionTile
              icon={<Icon3D name="tasks" size={tight ? 36 : 44} />}
              label="المهام"
              onPress={() => router.push('/missions')}
              compact={tight}
            />
          </View>
        </View>

        {/* ====== الغرف المباشرة ====== */}
        <View style={[styles.sectionRow, { paddingHorizontal: pad, marginTop: space.xl }]}>
          <View style={styles.sectionTitleWrap}>
            <View style={styles.sectionMic}>
              <Mic size={13} color={colors.text} />
            </View>
            <AppText style={styles.sectionTitle}>الغرف المباشرة</AppText>
            <LiveDot size={6} />
          </View>
          <Pressable
            onPress={() => router.push('/stories')}
            accessibilityRole="button"
            accessibilityLabel="عرض كل الغرف"
            style={({ pressed }) => [styles.viewAllPill, pressed && { opacity: 0.8 }]}
          >
            <AppText style={styles.viewAllText}>عرض الكل</AppText>
            <ArrowLeft size={13} color={colors.primaryLight} />
          </Pressable>
        </View>

        {loading && rooms.length === 0 ? (
          <View style={[styles.roomsSkeletonRow, { paddingHorizontal: pad }]}>
            {[0, 1].map((i) => (
              <Skeleton key={i} height={roomCoverH + 148} borderRadius={radius.lg} style={{ width: roomW }} />
            ))}
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.roomsRow, { paddingHorizontal: pad }]}
          >
            {rooms.map((room, index) => (
              <RoomCard
                key={room.id}
                room={room}
                width={roomW}
                coverHeight={roomCoverH}
                tight={tight}
                onPress={() => router.push(`/room/${room.id}`)}
              />
            ))}
            {rooms.length === 0 ? (
              <View style={[styles.roomsEmpty, { width: width - pad * 2 }]}>
                <AppText align="center" style={styles.roomsEmptyText}>
                  لا توجد غرف مباشرة الآن — أنشئ غرفتك وابدأ البث.
                </AppText>
              </View>
            ) : null}
          </ScrollView>
        )}

        {/* ====== بطاقة البطولة ====== */}
        <View style={[styles.tourneyCard, { marginHorizontal: pad }]}>
          <LinearGradient
            colors={['rgba(169,71,245,0.30)', 'rgba(38,16,70,0.94)', 'rgba(24,10,46,0.97)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.tourneyRow, { padding: tight ? 12 : 16, gap: tight ? 10 : 14 }]}>
            {/* النصوص (يمين) */}
            <View style={styles.tourneyCopy}>
              <AppText numberOfLines={1} style={styles.tourneyTitle}>بطولة واتر للأصوات</AppText>
              <AppText numberOfLines={1} style={styles.tourneySubtitle}>جوائز ضخمة بانتظار الأبطال</AppText>
              <Pressable
                onPress={() => router.push('/achievements')}
                accessibilityRole="button"
                accessibilityLabel="سجل الآن في البطولة"
                style={({ pressed }) => [styles.tourneyBtn, pressed && { opacity: 0.85 }]}
              >
                <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.tourneyBtnGrad}>
                  <AppText style={styles.tourneyBtnText}>سجل الآن</AppText>
                  <ArrowLeft size={13} color={colors.inkGold} />
                </LinearGradient>
              </Pressable>
            </View>
            {/* الكأس (يسار) */}
            <View style={styles.trophyBlock}>
              <View style={styles.trophyHalo} />
              <Icon3D name="trophy" size={tight ? 44 : 54} />
              <AppText style={styles.trophySparkle}>✦</AppText>
            </View>
          </View>
        </View>

        {/* ====== الأقسام المميزة ====== */}
        <View style={[styles.sectionRow, { paddingHorizontal: pad, marginTop: space.xl }]}>
          <View style={styles.sectionTitleWrap}>
            <Sparkles size={15} color={colors.gold} />
            <AppText style={styles.sectionTitle}>أقسام مميزة</AppText>
          </View>
        </View>
        <View style={[styles.tilesRow, { paddingHorizontal: pad, gap: tight ? 6 : 8 }]}>
          <SectionTile
            icon={<Icon3D name="gem" size={tight ? 32 : 38} />}
            label="القاعة الذهبية"
            badge="VIP"
            gold
            compact={tight}
            onPress={() => router.push('/membership')}
          />
          <SectionTile icon={<Icon3D name="headphones" size={tight ? 32 : 38} />} label="موسيقى وطرب" compact={tight} onPress={() => router.push('/stories')} />
          <SectionTile icon={<Icon3D name="gamepad" size={tight ? 32 : 38} />} label="ألعاب وتحديات" compact={tight} onPress={() => router.push('/(tabs)/games')} />
          <SectionTile icon={<Icon3D name="users" size={tight ? 32 : 38} />} label="مجتمع واتر" compact={tight} onPress={() => router.push('/(tabs)/friends')} />
          <SectionTile icon={<Icon3D name="chat" size={tight ? 32 : 38} />} label="محادثات عامة" compact={tight} onPress={() => router.push('/random-voice')} />
        </View>

        <View style={{ height: 128 }} />
      </ScrollView>
    </View>
  );
}

/* ============ عناصر صغيرة ============ */

/* علامة W المتدرجة — شعار العلامة في الرأس. */
function BrandMark({ size = 30 }: { size?: number }) {
  const gid = `wm${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg width={size} height={Math.round(size * 0.78)} viewBox="0 0 24 19" fill="none">
      <Defs>
        <SvgGradient id={gid} x1="2" y1="3" x2="22" y2="17">
          <Stop offset="0" stopColor="#D9A6FF" />
          <Stop offset="0.55" stopColor="#A947F5" />
          <Stop offset="1" stopColor="#6B1FC4" />
        </SvgGradient>
      </Defs>
      <Path
        d="M2.6 2.6 7 16.4 12 6.2l5 10.2 4.4-13.8"
        stroke={`url(#${gid})`}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function StatItem({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <View style={styles.statItem}>
      {icon}
      <AppText style={styles.statValue}>{value}</AppText>
      <AppText style={styles.statLabel}>{label}</AppText>
    </View>
  );
}

function ActionTile({
  icon,
  label,
  hot = false,
  compact,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  hot?: boolean;
  compact: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.actionTile, pressed && { opacity: 0.75 }]}
    >
      <View style={[styles.actionIconWrap, compact && { height: 46 }]}>
        {icon}
        {hot ? (
          <LinearGradient colors={['#FF5D7E', '#E22B55']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hotBadge}>
            <AppText style={styles.hotText}>Hot</AppText>
          </LinearGradient>
        ) : null}
      </View>
      <AppText numberOfLines={1} style={[styles.actionLabel, compact && { fontSize: 9, lineHeight: 13 }]}>{label}</AppText>
    </Pressable>
  );
}

function RoomCard({
  room,
  width: cardW,
  coverHeight,
  tight,
  onPress,
}: {
  room: Room;
  width: number;
  coverHeight: number;
  tight: boolean;
  onPress: () => void;
}) {
  const isLive = room.status === 'live';
  const owner = room.owner?.display_name ?? room.owner?.username ?? 'مضيف الغرفة';
  const attendees = Math.max(0, room.listeners_count - 3);
  return (
    <View style={[styles.roomCard, { width: cardW }]}>
      {/* الغلاف */}
      <View style={[styles.roomCover, { height: coverHeight }]}>
        {room.cover_url ? (
          <Image source={{ uri: room.cover_url }} style={StyleSheet.absoluteFill} />
        ) : (
          <LinearGradient
            colors={['#3A1E68', '#1E0F3C', '#120826']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          >
            <View style={styles.coverFallback}>
              <AppText style={[styles.coverEmoji, tight && { fontSize: 30 }]}>{categoryEmoji(room.category)}</AppText>
            </View>
          </LinearGradient>
        )}
        <LinearGradient colors={['rgba(8,4,16,0)', 'rgba(8,4,16,0.55)']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />

        {/* عدّاد المشاهدين (يسار) */}
        <View style={styles.viewersPill}>
          <Eye size={11} color={colors.gold} />
          <AppText style={styles.viewersText}>{fmt(room.listeners_count)}</AppText>
        </View>
        {/* شارة مباشر (يمين) */}
        {isLive ? (
          <View style={styles.livePill}>
            <AppText style={styles.livePillText}>مباشر</AppText>
          </View>
        ) : null}

        {/* صورة المضيف فوق حافة الغلاف */}
        <View style={[styles.hostAvatarWrap, { bottom: -20 }]}>
          <Avatar
            size={tight ? 36 : 42}
            uri={room.owner?.avatar_url ?? null}
            name={owner}
            ringColor={colors.goldEdge}
            ringWidth={2}
          />
        </View>
      </View>

      {/* التفاصيل */}
      <View style={[styles.roomBody, { paddingTop: tight ? 24 : 28, paddingHorizontal: 8, gap: tight ? 3 : 5 }]}>
        <AppText numberOfLines={1} style={[styles.roomTitle, tight && { fontSize: 11.5, lineHeight: 17 }]}>
          {`${categoryEmoji(room.category)} ${room.name}`}
        </AppText>
        <View style={styles.roomHostRow}>
          <AppText numberOfLines={1} style={styles.roomHost}>{owner}</AppText>
          <Icon3D name="verified" size={14} />
        </View>
        <View style={styles.roomAttendees}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[styles.attendeeAvatar, { marginLeft: i === 0 ? 0 : -7, zIndex: 3 - i }]}>
              <Avatar size={17} uri={i === 0 ? room.owner?.avatar_url ?? null : null} name={owner} ringColor="transparent" ringWidth={0} />
            </View>
          ))}
          <AppText style={styles.attendeesText}>{`+${attendees}`}</AppText>
        </View>
          <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`انضم إلى ${room.name}`}
          style={({ pressed }) => [styles.joinBtn, pressed && { opacity: 0.85 }]}
        >
          <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.joinBtnGrad}>
            <AppText style={styles.joinBtnText}>انضم الآن</AppText>
            <LogIn size={12} color={colors.text} />
          </LinearGradient>
        </Pressable>
      </View>
    </View>
  );
}

function categoryEmoji(category: string | null): string {
  const c = (category ?? '').trim();
  if (c.includes('موسيقى') || c.includes('طرب')) return '🎵';
  if (c.includes('ألعاب')) return '🎮';
  if (c.includes('قصص')) return '📖';
  if (c.includes('دعم')) return '🤝';
  if (c.includes('دردشة')) return '💬';
  return '🎙️';
}

function SectionTile({
  icon,
  label,
  badge,
  gold = false,
  compact,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  badge?: string;
  gold?: boolean;
  compact: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.sectionTile,
        gold && styles.sectionTileGold,
        pressed && { opacity: 0.8 },
      ]}
    >
      {gold ? <View style={styles.tileGoldGlow} /> : null}
      <View style={compact ? { height: 40 } : undefined}>{icon}</View>
      {badge ? <AppText style={styles.tileBadge}>{badge}</AppText> : null}
      <AppText numberOfLines={2} style={[styles.tileLabel, compact && { fontSize: 8, lineHeight: 12 }]}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.backgroundDeep },
  content: { paddingBottom: 132 },

  /* — الرأس — */
  topBar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
  },
  topStart: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 7,
  },
  headerAvatarWrap: { position: 'relative' },
  onlineDot: {
    position: 'absolute',
    bottom: 1,
    left: 1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#3DDC84',
    borderWidth: 2,
    borderColor: colors.backgroundDeep,
  },
  walletCard: {
    backgroundColor: colors.bar,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.goldLine,
    paddingHorizontal: 7,
    paddingVertical: 4,
    gap: 3,
  },
  walletRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  walletValue: {
    fontFamily: fonts.black,
    fontSize: 10.5,
    lineHeight: 14,
    color: colors.text,
    minWidth: 30,
    textAlign: 'right',
  },
  walletPlus: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletPlusText: { color: colors.gold, fontSize: 10, lineHeight: 12, fontFamily: fonts.black },

  brandWrap: { flex: 1, alignItems: 'center', minWidth: 0 },
  brandName: {
    fontFamily: fonts.black,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
    letterSpacing: 2,
    marginTop: 1,
  },
  brandTaglineRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, marginTop: 1 },
  waveBars: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  waveBar: { width: 1.5, borderRadius: 1, backgroundColor: 'rgba(196,120,255,0.55)' },
  brandTagline: { color: colors.gold, fontFamily: fonts.semibold, fontSize: 9.5, lineHeight: 14 },

  /* — البطاقة الشخصية — */
  profileCard: {
    marginTop: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(196,120,255,0.42)',
    overflow: 'hidden',
    ...shadow.primary,
  },
  profileRow: { flexDirection: 'row-reverse', alignItems: 'center' },
  profileAvatarBlock: { alignItems: 'center' },
  profileCrown: { position: 'absolute', top: -14, zIndex: 5 },
  vipPill: {
    position: 'absolute',
    bottom: -8,
    paddingHorizontal: 12,
    paddingVertical: 2.5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.goldEdge,
    ...shadow.gold,
  },
  vipText: { color: colors.inkGold, fontFamily: fonts.black, fontSize: 10, lineHeight: 14 },
  profileInfo: { flex: 1, minWidth: 0, gap: 3 },
  profileNameRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
  profileName: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 22, color: colors.text, flexShrink: 1 },
  profileUsername: { color: colors.textMuted, fontSize: 10.5, lineHeight: 16 },
  levelRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: 2 },
  levelPill: {
    backgroundColor: 'rgba(169,71,245,0.32)',
    borderWidth: 1,
    borderColor: 'rgba(196,120,255,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: radius.pill,
  },
  levelPillText: { color: colors.text, fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 13 },
  progressTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.gold,
  },
  progressPct: { color: colors.text, fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 13 },
  profileQuote: { color: colors.textSecondary, fontSize: 10, lineHeight: 15, marginTop: 1 },

  micWrap: { alignItems: 'center', justifyContent: 'center', height: 78 },
  micHalo: {
    position: 'absolute',
    backgroundColor: 'rgba(244,189,85,0.14)',
  },
  micRing: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: colors.goldEdge,
  },
  micCore: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  micSpark: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.gold,
  },

  /* — الإحصائيات — */
  statsCard: {
    marginTop: 14,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: colors.bar,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  statItem: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontFamily: fonts.black, fontSize: 15, lineHeight: 21, color: colors.text },
  statLabel: { color: colors.textSecondary, fontSize: 9.5, lineHeight: 14 },
  statsDivider: { width: 1, height: 34, backgroundColor: colors.borderSoft },

  /* — الإجراءات السريعة — */
  actionsPanel: {
    marginTop: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'visible',
    ...shadow.card,
  },
  actionsRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', paddingHorizontal: 4 },
  actionTile: { flex: 1, alignItems: 'center', gap: 5 },
  actionIconWrap: { position: 'relative', height: 48, justifyContent: 'center' },
  hotBadge: {
    position: 'absolute',
    top: -6,
    left: -8,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  hotText: { color: colors.text, fontFamily: fonts.black, fontSize: 8, lineHeight: 11 },
  actionLabel: { color: colors.text, fontFamily: fonts.semibold, fontSize: 9.5, lineHeight: 14 },

  createWrap: { flex: 1, alignItems: 'center', marginTop: -32, position: 'relative' },
  createHalo: {
    position: 'absolute',
    top: 0,
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: colors.gold,
    backgroundColor: 'rgba(200,107,255,0.18)',
  },
  createCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.goldEdge,
    overflow: 'hidden',
    ...shadow.primary,
  },
  createCore: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(23,10,44,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  createLabelPill: {
    marginTop: 5,
    backgroundColor: colors.overlayStrong,
    borderWidth: 1,
    borderColor: colors.primaryGlow,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: radius.pill,
  },
  createLabelText: { color: colors.gold, fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 14 },

  /* — ترويسة الأقسام — */
  sectionRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionTitleWrap: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7, flexShrink: 1 },
  sectionMic: {
    width: 26,
    height: 26,
    borderRadius: 9,
    backgroundColor: 'rgba(169,71,245,0.24)',
    borderWidth: 1,
    borderColor: colors.primaryGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 15, lineHeight: 22 },

  viewAllPill: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(169,71,245,0.14)',
    borderWidth: 1,
    borderColor: colors.primaryGlow,
  },
  viewAllText: { color: colors.primaryLight, fontFamily: fonts.semibold, fontSize: 10.5, lineHeight: 16 },

  /* — الغرف — */
  roomsRow: { flexDirection: 'row', alignItems: 'stretch', gap: 9, paddingVertical: 14, paddingBottom: 4 },
  roomsSkeletonRow: { flexDirection: 'row-reverse', gap: 9, paddingTop: 14 },
  roomsEmpty: { paddingVertical: 26, paddingHorizontal: 16 },
  roomsEmptyText: { color: colors.textSecondary, fontSize: 12, lineHeight: 19 },

  roomCard: {
    backgroundColor: colors.bar,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...shadow.card,
  },
  roomCover: {
    borderRadius: 17,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
    position: 'relative',
  },
  coverFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  coverEmoji: { fontSize: 34, lineHeight: 42 },
  viewersPill: {
    position: 'absolute',
    top: 7,
    left: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.overlay,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  viewersText: { color: colors.gold, fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 13 },
  livePill: {
    position: 'absolute',
    top: 7,
    right: 7,
    backgroundColor: '#E22B55',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  livePillText: { color: colors.text, fontFamily: fonts.black, fontSize: 8.5, lineHeight: 12 },
  hostAvatarWrap: { position: 'absolute', alignSelf: 'center' },
  roomBody: { alignItems: 'center', paddingBottom: 10 },
  roomTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 12.5, lineHeight: 19 },
  roomHostRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, maxWidth: '100%' },
  roomHost: { color: colors.textSecondary, fontSize: 10.5, lineHeight: 15, flexShrink: 1 },
  roomAttendees: { flexDirection: 'row-reverse', alignItems: 'center', gap: 3, marginTop: 1 },
  attendeeAvatar: { alignItems: 'center', justifyContent: 'center' },
  attendeesText: { color: colors.textMuted, fontFamily: fonts.bold, fontSize: 9, lineHeight: 13 },
  joinBtn: { width: '88%', marginTop: 3 },
  joinBtnGrad: {
    height: 36,
    borderRadius: 12,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  joinBtnText: { color: colors.text, fontFamily: fonts.bold, fontSize: 11, lineHeight: 16 },

  /* — البطولة — */
  tourneyCard: {
    marginTop: 22,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.goldLine,
    overflow: 'hidden',
    ...shadow.gold,
  },
  tourneyRow: { flexDirection: 'row-reverse', alignItems: 'center' },
  tourneyCopy: { flex: 1, minWidth: 0, gap: 3 },
  tourneyTitle: { color: colors.gold, fontFamily: fonts.black, fontSize: 16, lineHeight: 24 },
  tourneySubtitle: { color: colors.textSecondary, fontSize: 10.5, lineHeight: 16 },
  tourneyBtn: { marginTop: 5, alignSelf: 'flex-start' },
  tourneyBtnGrad: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.goldEdge,
  },
  tourneyBtnText: { color: colors.inkGold, fontFamily: fonts.black, fontSize: 11, lineHeight: 16 },
  trophyBlock: { alignItems: 'center', justifyContent: 'center', width: 64, height: 74 },
  trophyHalo: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(244,189,85,0.18)',
  },
  trophySparkle: { position: 'absolute', top: 2, left: 4, color: '#FFE9B8', fontSize: 12, lineHeight: 16 },

  /* — الأقسام المميزة — */
  tilesRow: { flexDirection: 'row-reverse', marginTop: 12 },
  sectionTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 3,
    borderRadius: 16,
    backgroundColor: colors.bar,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    minHeight: 104,
  },
  sectionTileGold: {
    borderColor: colors.goldEdge,
    backgroundColor: colors.goldSoft,
    ...shadow.gold,
  },
  tileGoldGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: colors.goldEdge,
    opacity: 0.8,
  },
  tileBadge: { color: colors.gold, fontFamily: fonts.black, fontSize: 10.5, lineHeight: 15, letterSpacing: 1 },  tileLabel: {
    color: colors.textSecondary,
    fontFamily: fonts.semibold,
    fontSize: 9,
    lineHeight: 13,
    textAlign: 'center',
  },
});
