import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, CircleHelp, Plus, Send, TicketCheck, X } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { supabase } from '@/lib/supabase';
import { colors, fonts, gradients, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, EmptyState, GlowBadge, IconButton, IconTile, PressableScale, Reveal, Skeleton } from '@/components/ui';

interface SupportTicket {
  ticket_id: string;
  subject: string;
  category: string;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
  last_message: string;
}

const categories = [
  { id: 'account', label: 'الحساب' },
  { id: 'deposit', label: 'الشحن' },
  { id: 'withdrawal', label: 'السحب' },
  { id: 'technical', label: 'مشكلة تقنية' },
  { id: 'report', label: 'بلاغ' },
  { id: 'other', label: 'أخرى' },
] as const;

const ticketStatus = (status: string) => {
  if (status === 'in_progress') return 'قيد المتابعة';
  if (status === 'resolved') return 'تم الحل';
  if (status === 'closed') return 'مغلق';
  return 'مفتوح';
};

export default function SupportScreen() {
  const router = useRouter();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createVisible, setCreateVisible] = useState(false);
  const [category, setCategory] = useState<(typeof categories)[number]['id']>('other');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const entrance = useSharedValue(0);
  React.useEffect(() => {
    entrance.value = withDelay(60, withTiming(1, { duration: motion.entrance, easing: Easing.out(Easing.cubic) }));
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));

  const loadTickets = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError(null);
    try {
      const { data, error: queryError } = await supabase.rpc('list_my_support_tickets', {
        p_limit: 50,
        p_offset: 0,
      });
      if (queryError) throw queryError;
      setTickets((data ?? []) as SupportTicket[]);
    } catch (loadError: unknown) {
      const message = loadError instanceof Error ? loadError.message : 'تعذر تحميل طلبات الدعم.';
      setError(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadTickets();
    }, [loadTickets]),
  );

  const submitTicket = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const { data, error: createError } = await supabase.rpc('create_support_ticket', {
        p_category: category,
        p_subject: subject.trim(),
        p_body: body.trim(),
      });
      if (createError) throw createError;
      const result = data as { ticket_id?: string } | null;
      if (!result?.ticket_id) throw new Error('لم يصل رقم طلب الدعم.');
      setCreateVisible(false);
      setSubject('');
      setBody('');
      router.push(`/support/${result.ticket_id}`);
    } catch (createError: unknown) {
      setError(createError instanceof Error ? createError.message : 'تعذر إرسال طلب الدعم.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen style={styles.screen}>
      <Animated.View style={[styles.container, entranceStyle]}>
        <View style={styles.header}>
          <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
            <ChevronRight size={20} color={colors.text} />
          </IconButton>
          <View style={styles.headerCopy}>
            <GlowBadge label="مركز الدعم" color={colors.teal} />
            <AppText variant="h2" align="right" style={styles.headerTitle}>كيف نقدر نساعدك؟</AppText>
          </View>
          <IconTile color={colors.teal} size={40} radiusSize="sm">
            <CircleHelp size={20} color={colors.teal} />
          </IconTile>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadTickets(false);
              }}
              tintColor={colors.primary}
            />
          }
        >
          <Reveal index={0}>
            <Card padded style={styles.introCard} glowColor={colors.tealGlow}>
              <LinearGradient
                colors={gradients.cardGlow}
                start={{ x: 1, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={styles.introGlow}
                pointerEvents="none"
              />
              <View style={styles.introRow}>
                <IconTile color={colors.primary} size={44} radiusSize="sm">
                  <TicketCheck size={20} color={colors.primary} />
                </IconTile>
                <View style={styles.introCopy}>
                  <AppText variant="bodyStrong" color={colors.text} align="right">نحن هنا لمساعدتك</AppText>
                  <AppText variant="caption" color={colors.textSecondary} align="right" style={styles.introText}>
                    أنشئ طلبًا مع وصف واضح، وتابع الردود وحالة المعالجة من هنا.
                  </AppText>
                </View>
              </View>
            </Card>
          </Reveal>

          <Reveal index={1}>
            <View style={styles.sectionHeading}>
              <View style={styles.sectionCopy}>
                <AppText variant="title" color={colors.text} align="right">طلباتي</AppText>
                <AppText variant="caption" color={colors.textSecondary} align="right">
                  متابعة خاصة بينك وبين فريق الدعم
                </AppText>
              </View>
              <Button
                label="طلب جديد"
                variant="primary"
                size="sm"
                onPress={() => setCreateVisible(true)}
                icon={<Plus size={16} color={colors.text} />}
              />
            </View>
          </Reveal>

          {error ? (
            <Reveal index={2}>
              <Card padded style={styles.errorCard}>
                <AppText variant="caption" color={colors.danger} align="right">{error}</AppText>
              </Card>
            </Reveal>
          ) : null}

          {loading ? (
            <View style={styles.skeletonList}>
              {[...Array(3)].map((_, i) => (
                <Card key={i} padded style={styles.skeletonCard}>
                  <Skeleton width="40%" height={12} borderRadius={radius.xs} />
                  <Skeleton width="80%" height={14} borderRadius={radius.xs} style={{ marginTop: space.sm }} />
                  <Skeleton width="100%" height={10} borderRadius={radius.xs} style={{ marginTop: space.xs }} />
                </Card>
              ))}
            </View>
          ) : tickets.length === 0 ? (
            <Reveal index={2}>
              <Card padded style={styles.emptyCard}>
                <EmptyState
                  icon={<TicketCheck size={24} color={colors.textSecondary} />}
                  title="لا توجد طلبات بعد"
                  caption="سيظهر طلبك هنا بمجرد إرساله."
                />
              </Card>
            </Reveal>
          ) : (
            tickets.map((ticket, index) => (
              <Reveal key={ticket.ticket_id} index={Math.min(index + 2, 8)}>
                <Card
                  padded
                  style={styles.ticketCard}
                  glowColor={ticket.status === 'resolved' ? colors.success : colors.tealGlow}
                  borderColor={ticket.status === 'resolved' ? colors.success : colors.teal}
                  accessibilityLabel={ticket.subject}
                  onPress={() => router.push(`/support/${ticket.ticket_id}`)}
                >
                  <View style={styles.ticketTop}>
                    <View style={[styles.statusPill, ticket.status === 'resolved' && styles.statusResolved]}>
                      <AppText
                        variant="micro"
                        color={ticket.status === 'resolved' ? colors.success : colors.teal}
                      >
                        {ticketStatus(ticket.status)}
                      </AppText>
                    </View>
                    <AppText variant="micro" color={colors.textSecondary}>
                      {new Date(ticket.updated_at).toLocaleDateString('ar', { day: 'numeric', month: 'short' })}
                    </AppText>
                  </View>
                  <View style={styles.ticketBody}>
                    <View style={styles.ticketCopy}>
                      <AppText variant="bodyStrong" color={colors.text} align="right" style={styles.ticketSubject}>
                        {ticket.subject}
                      </AppText>
                      <AppText variant="caption" color={colors.textSecondary} align="right" numberOfLines={2} style={styles.ticketPreview}>
                        {ticket.last_message}
                      </AppText>
                    </View>
                    <ChevronRight size={17} color={colors.textMuted} />
                  </View>
                  <AppText variant="micro" color={colors.gold} align="right" style={styles.ticketCategory}>
                    {categories.find((item) => item.id === ticket.category)?.label ?? 'أخرى'}
                  </AppText>
                </Card>
              </Reveal>
            ))
          )}
        </ScrollView>
      </Animated.View>

      <Modal visible={createVisible} animationType="slide" transparent onRequestClose={() => setCreateVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modal}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <AppText variant="h2" color={colors.text} style={styles.modalTitle}>فتح طلب دعم</AppText>
              <IconButton size={36} onPress={() => setCreateVisible(false)} accessibilityLabel="إغلاق">
                <X size={18} color={colors.textSecondary} />
              </IconButton>
            </View>

            <AppText variant="label" color={colors.text} align="right" style={styles.fieldLabel}>التصنيف</AppText>
            <View style={styles.categoryGrid}>
              {categories.map((item) => {
                const active = category === item.id;
                return (
                  <PressableScale
                    key={item.id}
                    onPress={() => setCategory(item.id)}
                    accessibilityLabel={item.label}
                    style={[styles.categoryChip, active && styles.categoryChipActive]}
                  >
                    {active ? (
                      <LinearGradient
                        colors={gradients.primarySoft}
                        start={{ x: 1, y: 0 }}
                        end={{ x: 0, y: 1 }}
                        style={StyleSheet.absoluteFill}
                        pointerEvents="none"
                      />
                    ) : null}
                    <AppText variant="caption" color={active ? colors.text : colors.textSecondary}>
                      {item.label}
                    </AppText>
                  </PressableScale>
                );
              })}
            </View>

            <AppText variant="label" color={colors.text} align="right" style={styles.fieldLabel}>عنوان الطلب</AppText>
            <TextInput
              style={styles.modalInput}
              value={subject}
              onChangeText={setSubject}
              placeholder="مثال: مشكلة في طلب الشحن"
              placeholderTextColor={colors.textSecondary}
              maxLength={120}
            />

            <AppText variant="label" color={colors.text} align="right" style={styles.fieldLabel}>اشرح المشكلة</AppText>
            <TextInput
              style={[styles.modalInput, styles.bodyInput]}
              value={body}
              onChangeText={setBody}
              placeholder="اكتب التفاصيل التي تساعدنا على فهم المشكلة..."
              placeholderTextColor={colors.textSecondary}
              multiline
              textAlignVertical="top"
              maxLength={3000}
            />

            <AppText variant="micro" color={colors.gold} align="right" style={styles.privacyNote}>
              لا تكتب كلمة المرور أو رمز التحقق أو بيانات بطاقتك.
            </AppText>

            <Button
              label={submitting ? 'جارٍ الإرسال...' : 'إرسال الطلب'}
              variant="primary"
              size="lg"
              fullWidth
              onPress={() => void submitTicket()}
              disabled={submitting || subject.trim().length < 5 || body.trim().length < 10}
              loading={submitting}
              icon={!submitting ? <Send size={17} color={colors.text} /> : undefined}
              style={styles.submitButton}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  headerCopy: { flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-end' },
  headerTitle: { maxWidth: '100%' },
  content: { paddingBottom: space.xxxl },
  introCard: { marginBottom: space.md, overflow: 'hidden' },
  introGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 90, opacity: 0.7 },
  introRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  introCopy: { flex: 1, gap: 4 },
  introText: { lineHeight: 20 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  sectionCopy: { flex: 1, gap: 2 },
  errorCard: { marginBottom: space.sm },
  skeletonList: { gap: space.sm },
  skeletonCard: { marginBottom: 0 },
  emptyCard: { marginBottom: space.md },
  ticketCard: { marginBottom: space.sm },
  ticketTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ticketBody: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  ticketCopy: { flex: 1, minWidth: 0 },
  statusPill: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.tealSoft },
  statusResolved: { backgroundColor: colors.successSoft },
  ticketSubject: { marginTop: 0 },
  ticketPreview: { marginTop: space.xs, lineHeight: 20 },
  ticketCategory: { marginTop: space.sm },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  modal: {
    padding: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxxl,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    backgroundColor: colors.sheet,
    borderTopWidth: 1,
    borderColor: colors.glassLine,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    marginBottom: space.md,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, marginBottom: space.md },
  modalTitle: { flex: 1, minWidth: 0 },
  fieldLabel: { marginTop: space.sm, marginBottom: space.xs },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  categoryChip: {
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceGlass,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  categoryChipActive: { borderColor: colors.primary },
  modalInput: {
    minHeight: 46,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    color: colors.text,
    textAlign: 'right',
    fontSize: 13,
    fontFamily: fonts.medium,
  },
  bodyInput: { minHeight: 100, paddingTop: space.sm },
  privacyNote: { marginTop: space.sm, lineHeight: 18 },
  submitButton: { marginTop: space.md },
});
