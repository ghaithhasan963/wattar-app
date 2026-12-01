import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronRight, RefreshCw, Send } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { colors, fonts, gradients, radius, space, shadow } from '@/lib/theme';
import { Button } from '@/components/ui/Button';
import { AmbientBackdrop, AppText, EmptyState, GlowBadge, IconButton, Reveal } from '@/components/ui';
import { Card } from '@/components/ui/Card';

interface TicketMessage {
  message_id: string;
  sender_id: string | null;
  sender_role: string;
  sender_name: string;
  body: string;
  created_at: string;
}

interface TicketDetails {
  ticket_id: string;
  subject: string;
  category: string;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
  last_message: string;
}

const statusLabel = (status: string) => {
  if (status === 'in_progress') return 'قيد المتابعة';
  if (status === 'resolved') return 'تم الحل · أرسل ردًا لإعادة الفتح';
  if (status === 'closed') return 'مغلق · أرسل ردًا لإعادة الفتح';
  return 'مفتوح';
};

export default function SupportTicketScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [ticket, setTicket] = useState<TicketDetails | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const loadTicket = useCallback(
    async (showLoader = true) => {
      if (!id) return;
      if (showLoader) setLoading(true);
      setError(null);
      try {
        const [ticketsResult, messagesResult] = await Promise.all([
          supabase.rpc('list_my_support_tickets', { p_limit: 50, p_offset: 0 }),
          supabase.rpc('list_support_ticket_messages', { p_ticket_id: id }),
        ]);
        if (ticketsResult.error) throw ticketsResult.error;
        if (messagesResult.error) throw messagesResult.error;
        const found =
          ((ticketsResult.data ?? []) as TicketDetails[]).find((item) => item.ticket_id === id) ?? null;
        if (!found) throw new Error('طلب الدعم غير موجود أو لم يعد متاحًا لحسابك.');
        setTicket(found);
        setMessages((messagesResult.data ?? []) as TicketMessage[]);
      } catch (loadError: unknown) {
        setError(loadError instanceof Error ? loadError.message : 'تعذر تحميل المحادثة.');
      } finally {
        setLoading(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      void loadTicket();
    }, [loadTicket]),
  );

  const sendMessage = async () => {
    const body = draft.trim();
    if (!body || sending || !id) return;
    setSending(true);
    try {
      const { error: sendError } = await supabase.rpc('send_support_ticket_message', {
        p_ticket_id: id,
        p_body: body,
      });
      if (sendError) throw sendError;
      setDraft('');
      await loadTicket(false);
    } catch (sendError: unknown) {
      setError(sendError instanceof Error ? sendError.message : 'تعذر إرسال الرد.');
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 84 : 0}
    >
      <AmbientBackdrop variant="cool" />

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <IconButton size={40} onPress={() => router.back()} accessibilityLabel="رجوع">
          <ChevronRight size={20} color={colors.text} />
        </IconButton>
        <View style={styles.headerCopy}>
          <GlowBadge label="طلب دعم" color={colors.teal} />
          <AppText variant="title" color={colors.text} align="right" numberOfLines={1} style={styles.headerTitle}>
            {ticket?.subject ?? 'المحادثة'}
          </AppText>
        </View>
        <IconButton size={40} onPress={() => void loadTicket(false)} accessibilityLabel="تحديث المحادثة">
          <RefreshCw size={17} color={colors.teal} />
        </IconButton>
      </View>

      {ticket ? (
        <View style={styles.ticketStatus}>
          <View style={styles.statusDot} />
          <AppText variant="micro" color={colors.textSecondary}>{statusLabel(ticket.status)}</AppText>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.messageList}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          keyboardShouldPersistTaps="handled"
        >
          {error ? (
            <Card padded style={styles.errorCard}>
              <AppText variant="caption" color={colors.danger} align="right">{error}</AppText>
            </Card>
          ) : null}

          {messages.map((item, index) => {
            const ownMessage = item.sender_id === user?.id;
            return (
              <Reveal key={item.message_id} index={Math.min(index, 6)}>
                <View style={[styles.messageRow, ownMessage && styles.ownMessageRow]}>
                  <View style={[styles.bubble, ownMessage ? styles.ownBubble : styles.staffBubble]}>
                    <LinearGradient
                      colors={ownMessage ? gradients.primarySoft : gradients.glassPanel}
                      start={{ x: ownMessage ? 1 : 0, y: 0 }}
                      end={{ x: ownMessage ? 0 : 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                      pointerEvents="none"
                    />
                    <AppText variant="micro" color={ownMessage ? colors.primaryLight : colors.teal} align="right" style={styles.senderName}>
                      {ownMessage ? 'أنت' : item.sender_name || 'فريق الدعم'}
                    </AppText>
                    <AppText variant="body" color={colors.text} align="right" style={styles.messageText}>
                      {item.body}
                    </AppText>
                    <AppText variant="micro" color={colors.textSecondary} align={ownMessage ? 'right' : 'left'} style={styles.time}>
                      {new Date(item.created_at).toLocaleString('ar', {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </AppText>
                  </View>
                </View>
              </Reveal>
            );
          })}

          {messages.length === 0 ? (
            <Card padded style={styles.emptyCard}>
              <EmptyState
                title="لا توجد رسائل"
                caption="لا توجد رسائل في هذا الطلب بعد."
              />
            </Card>
          ) : null}
        </ScrollView>
      )}

      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder="اكتب ردًا لفريق الدعم..."
          placeholderTextColor={colors.textSecondary}
          multiline
          maxLength={3000}
          editable={!sending}
          accessibilityLabel="رسالة للدعم"
        />
        <Button
          label="إرسال"
          variant="primary"
          size="sm"
          onPress={() => void sendMessage()}
          disabled={!draft.trim() || sending}
          loading={sending}
          accessibilityLabel="إرسال الرد"
          icon={!sending ? <Send size={18} color={colors.text} /> : undefined}
        />
      </View>
      <AppText variant="micro" color={colors.textSecondary} align="center" style={[styles.privacyNote, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        لا تشارك كلمات المرور أو رموز التحقق ضمن المحادثة.
      </AppText>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backgroundDeep },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-end' },
  headerTitle: { maxWidth: '100%' },
  ticketStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    alignSelf: 'center',
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.glassLine,
    marginBottom: space.sm,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.teal },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  messageList: { flexGrow: 1, padding: space.lg, paddingBottom: space.xl, gap: space.sm },
  errorCard: { marginBottom: space.sm },
  messageRow: { flexDirection: 'row', justifyContent: 'flex-start' },
  ownMessageRow: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '84%',
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    ...shadow.card,
  },
  ownBubble: { borderColor: colors.primaryGlow, borderBottomRightRadius: 6 },
  staffBubble: { borderColor: colors.glassLine, borderBottomLeftRadius: 6 },
  senderName: { marginBottom: space.xs },
  messageText: { lineHeight: 22 },
  time: { marginTop: space.sm },
  emptyCard: { marginTop: space.md },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.glassLine,
    backgroundColor: colors.bar,
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    color: colors.text,
    fontSize: 13,
    fontFamily: fonts.medium,
    textAlign: 'right',
  },
  privacyNote: { paddingTop: space.xs, paddingHorizontal: space.lg, backgroundColor: colors.bar },
});
