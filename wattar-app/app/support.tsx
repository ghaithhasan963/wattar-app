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
import { ChevronLeft, CircleHelp, Plus, Send, TicketCheck, X } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { supabase } from '@/lib/supabase';
import { colors, fonts, motion, radius, space } from '@/lib/theme';
import { Screen } from '@/components/ui/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/Display';
import { AppText, EmptyState, Reveal, Skeleton } from '@/components/ui';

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
          <Button
            label="رجوع"
            variant="ghost"
            size="sm"
            onPress={() => router.back()}
            accessibilityLabel="رجوع"
            icon={<ChevronLeft size={20} color={colors.text} />}
          />
          <View style={styles.headerCopy}>
            <AppText variant="micro" color={colors.teal} align="right" style={styles.eyebrow}>
              WATTAR · مساعدة مباشرة
            </AppText>
            <AppText variant="h1" align="right">مركز الدعم</AppText>
          </View>
          <View style={styles.headerIcon}>
            <CircleHelp size={20} color={colors.teal} />
          </View>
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
            <Card padded style={styles.introCard}>
              <View style={styles.introRow}>
                <View style={styles.introIcon}>
                  <TicketCheck size={20} color={colors.primary} />
                </View>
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
                  <AppText variant="bodyStrong" color={colors.text} align="right" style={styles.ticketSubject}>
                    {ticket.subject}
                  </AppText>
                  <AppText variant="caption" color={colors.textSecondary} align="right" numberOfLines={2} style={styles.ticketPreview}>
                    {ticket.last_message}
                  </AppText>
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
            <View style={styles.modalHeader}>
              <AppText variant="title" color={colors.text}>فتح طلب دعم</AppText>
              <Button
                label="إغلاق"
                variant="ghost"
                size="sm"
                onPress={() => setCreateVisible(false)}
                accessibilityLabel="إغلاق"
                icon={<X size={18} color={colors.textSecondary} />}
              />
            </View>

            <AppText variant="label" color={colors.text} align="right" style={styles.fieldLabel}>التصنيف</AppText>
            <View style={styles.categoryGrid}>
              {categories.map((item) => {
                const active = category === item.id;
                return (
                  <Button
                    key={item.id}
                    label={item.label}
                    variant={active ? 'primary' : 'ghost'}
                    size="sm"
                    onPress={() => setCategory(item.id)}
                  />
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
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { letterSpacing: 0.5 },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tealSoft,
  },
  content: { paddingBottom: space.xxxl },
  introCard: { marginBottom: space.md },
  introRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  introIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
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
  statusPill: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.sm, backgroundColor: colors.tealSoft },
  statusResolved: { backgroundColor: colors.successSoft },
  ticketSubject: { marginTop: space.sm },
  ticketPreview: { marginTop: space.xs, lineHeight: 20 },
  ticketCategory: { marginTop: space.sm },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  modal: {
    padding: space.lg,
    paddingBottom: space.xxxl,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  fieldLabel: { marginTop: space.sm, marginBottom: space.xs },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  modalInput: {
    minHeight: 46,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    textAlign: 'right',
    fontSize: 13,
    fontFamily: fonts.medium,
  },
  bodyInput: { minHeight: 100, paddingTop: space.sm },
  privacyNote: { marginTop: space.sm, lineHeight: 18 },
  submitButton: { marginTop: space.md },
});
