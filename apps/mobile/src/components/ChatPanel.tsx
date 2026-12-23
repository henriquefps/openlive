// SPDX-License-Identifier: AGPL-3.0-only
import {
  CHAT_MAX_CHARS,
  type ChatClient,
  type ChatEntry,
  type ChatState,
  charCount,
  mentionedPeople,
  type MentionOption,
  mentionOptions,
  unreadLabel,
} from '@openlive/client';
import type { Member, You } from '@openlive/protocol';
import {
  CaretUp,
  Check,
  Copy,
  PaperPlaneRight,
  PencilSimple,
  Trash,
  ArrowClockwise,
} from 'phosphor-react-native';
import { memo, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Clipboard,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { errorText } from '../i18n/errors.ts';
import { segments } from '../lib/chat-text.ts';
import {
  chatPeople,
  insertMention,
  mentionsYou,
  messageActions,
  messageTime,
  newestFirst,
  overLimit,
  type Person,
  retentionLine,
  showCounter,
} from '../lib/chat-view.ts';
import { mentionQuery } from '../lib/chat-text.ts';
import { withAlpha } from '../lib/color.ts';
import { font, radius, useTheme } from '../theme.ts';
import { Badge, Button, Group, IconButton, ListRow, Sheet } from './ui/index.ts';
import { Avatar, Banner, Body } from './ui.tsx';

const MAX_SUGGESTIONS = 5;

/** What is being written, kept by the room while the panel comes and goes. */
export interface Draft {
  get: () => string;
  set: (text: string) => void;
  /** Whom the writer picked from the list: tells apart people with the same name. */
  pick: (userId: string) => void;
  /** The picks so far, which start again. */
  takePicks: () => string[];
}

export function createDraft(): Draft {
  let text = '';
  let picks: string[] = [];
  return {
    get: () => text,
    set: (next) => void (text = next),
    pick: (userId) => void picks.push(userId),
    takePicks: () => {
      const taken = picks;
      picks = [];
      return taken;
    },
  };
}

/**
 * The room's chat, the one card of the room: history (older pages as you scroll up), send, edit
 * and delete, mentions.
 */
export function ChatPanel({
  chat,
  state,
  you,
  members,
  online,
  quick,
  retentionDays,
  locale,
  title,
  titleAction,
  side = false,
  besideField,
  draft,
  onActivity,
}: {
  chat: ChatClient;
  state: ChatState;
  you: You | null;
  members: readonly Member[];
  /** The room socket is open: sending needs it. */
  online: boolean;
  quick: boolean;
  retentionDays: number | undefined;
  locale: string;
  /** The line with "Chat"; the first thing to go when the height is short. */
  title: boolean;
  /** At the end of the title: collapse, or close in landscape. */
  titleAction?: ReactNode;
  /** A column at the side of the video, not a card. */
  side?: boolean;
  /** Before the message field: the microphone, while typing hides the voice bar. */
  besideField?: ReactNode;
  draft: Draft;
  /** Typing counts as being there. */
  onActivity: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const selfId = you?.userId ?? null;
  const people = useMemo(() => chatPeople(members, state.messages), [members, state.messages]);
  const data = useMemo(() => newestFirst(state.messages), [state.messages]);
  const [editing, setEditing] = useState<ChatEntry | null>(null);
  // "Today" for the times, fixed while the panel is open.
  const [now] = useState(Date.now);

  const [acting, setActing] = useState<ChatEntry | null>(null);
  const onAction = useCallback((message: ChatEntry) => {
    if (!message.pending) setActing(message);
  }, []);

  // A refused edit or delete: said once, then cleared.
  useEffect(() => {
    if (!state.error) return;
    const timer = setTimeout(() => chat.clearError(), 5000);
    return () => clearTimeout(timer);
  }, [state.error, chat]);

  const canWrite = state.status === 'ready' && you?.permissions.canWriteChat !== false;
  const retention = retentionLine(retentionDays, quick);
  return (
    <View
      style={[
        styles.panel,
        side ? styles.side : styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      {title ? (
        <View style={[styles.title, { borderColor: colors.border }]}>
          <Text accessibilityRole="header" style={[styles.titleText, { color: colors.foreground }]}>
            {t('chat.title')}
          </Text>
          <Text style={[styles.retention, { color: colors.mutedForeground }]} numberOfLines={1}>
            {side
              ? ''
              : t(retention.key, retention.count === undefined ? {} : { count: retention.count })}
          </Text>
          {titleAction}
        </View>
      ) : null}
      {state.error ? (
        <View style={styles.inset}>
          <Banner tone="destructive">{errorText(t, state.error)}</Banner>
        </View>
      ) : null}
      {state.status !== 'ready' && state.messages.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : state.messages.length === 0 ? (
        <View style={styles.center}>
          <Body muted>{t('chat.empty')}</Body>
        </View>
      ) : (
        <FlatList
          inverted
          style={styles.list}
          contentContainerStyle={styles.messages}
          data={data}
          keyExtractor={(m) => m.id}
          keyboardShouldPersistTaps="handled"
          onEndReached={() => chat.loadOlder()}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            state.loadingOlder ? (
              <ActivityIndicator color={colors.primary} style={styles.older} />
            ) : undefined
          }
          renderItem={({ item }) => (
            <MessageRow
              message={item}
              selfId={selfId}
              people={people}
              locale={locale}
              now={now}
              onLongPress={onAction}
              onRetry={(m) => chat.retry(m.clientId ?? '')}
              onDiscard={(m) => chat.discard(m.clientId ?? '')}
            />
          )}
        />
      )}
      {!online && state.status !== 'off' ? (
        <View style={styles.inset}>
          <Banner tone="muted">{t('chat.offline')}</Banner>
        </View>
      ) : null}
      {state.status === 'ready' && !canWrite ? (
        <Text
          style={[
            styles.composer,
            styles.readOnly,
            { color: colors.mutedForeground, borderColor: colors.border },
          ]}
        >
          {t('chat.readOnly')}
        </Text>
      ) : null}
      {canWrite ? (
        <Composer
          // Starting an edit starts a new box, with the message's text in it.
          key={editing?.id ?? 'new'}
          chat={chat}
          found={state.found}
          people={people}
          members={members}
          locale={locale}
          selfId={selfId}
          online={online}
          editing={editing}
          besideField={besideField}
          draft={draft}
          onActivity={onActivity}
          onDone={() => setEditing(null)}
        />
      ) : null}
      {acting ? (
        <MessageSheet
          message={acting}
          you={you}
          chat={chat}
          onEdit={() => setEditing(acting)}
          onClose={() => setActing(null)}
        />
      ) : null}
    </View>
  );
}

/** A long press on a message: what this person may do with it. Deleting asks in the same sheet. */
function MessageSheet({
  message,
  you,
  chat,
  onEdit,
  onClose,
}: {
  message: ChatEntry;
  you: You | null;
  chat: ChatClient;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [deleting, setDeleting] = useState(false);
  const mine = message.userId !== undefined && message.userId === you?.userId;
  const actions = messageActions(message, you);
  const done = (action: () => void) => () => {
    action();
    onClose();
  };
  const text = message.text.replace(/\s+/g, ' ');
  const quote = `"${text.length > 80 ? `${text.slice(0, 80)}…` : text}"`;
  if (deleting) {
    return (
      <Sheet
        open
        grouped
        onClose={onClose}
        onBack={() => setDeleting(false)}
        title={t('chat.delete.title')}
        description={quote}
      >
        <Text style={[styles.body, { color: colors.foreground }]}>
          {t(mine ? 'chat.delete.own' : 'chat.delete.other')}
        </Text>
        <View style={styles.confirm}>
          <Button label={t('common.cancel')} variant="outline" onPress={onClose} />
          <Button
            label={t('chat.delete.action')}
            variant="destructive"
            onPress={done(() => chat.delete(message.id))}
          />
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet
      open
      grouped
      onClose={onClose}
      title={mine ? t('mobile.chat.yourMessage') : message.authorName || t('chat.accountRemoved')}
      description={quote}
    >
      <Group>
        {actions.includes('retry') ? (
          <ListRow
            icon={ArrowClockwise}
            title={t('chat.retry')}
            onPress={done(() => chat.retry(message.clientId ?? ''))}
          />
        ) : null}
        {actions.includes('edit') ? (
          <ListRow icon={PencilSimple} title={t('chat.edit')} onPress={done(onEdit)} />
        ) : null}
        <ListRow
          icon={Copy}
          title={t('mobile.chat.copy')}
          // shortcut: React Native's own Clipboard, deprecated but still in it; expo-clipboard
          // when the app next takes a native module.
          onPress={done(() => Clipboard.setString(message.text))}
        />
      </Group>
      {actions.includes('delete') || actions.includes('discard') ? (
        <Group>
          <ListRow
            icon={Trash}
            tone="destructive"
            title={
              actions.includes('discard')
                ? t('chat.discard')
                : t(mine ? 'mobile.chat.deleteForAll' : 'chat.delete.moderate')
            }
            onPress={
              actions.includes('discard')
                ? done(() => chat.discard(message.clientId ?? ''))
                : () => setDeleting(true)
            }
          />
        </Group>
      ) : null}
    </Sheet>
  );
}

/** The chat as one line while the faces have the room: the last message and how many are unread. */
export function ChatPeek({
  state,
  members,
  onOpen,
}: {
  state: ChatState;
  members: readonly Member[];
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const last = state.messages.at(-1);
  const author = last ? last.authorName || t('chat.accountRemoved') : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        state.unread > 0
          ? `${t('mobile.chat.open')}, ${t('chat.unread', { count: state.unread })}`
          : t('mobile.chat.open')
      }
      onPress={onOpen}
      style={[
        styles.card,
        styles.peek,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      {last ? (
        <Avatar
          name={author}
          url={members.find((m) => m.userId === last.userId)?.avatarUrl}
          size={28}
        />
      ) : null}
      <View style={styles.grow}>
        <Text style={[styles.peekLine, { color: colors.foreground }]} numberOfLines={1}>
          {last ? (
            <>
              <Text style={{ fontFamily: font.semibold }}>{author}</Text> {last.text}
            </>
          ) : (
            t('chat.empty')
          )}
        </Text>
        <Text style={[styles.peekMeta, { color: colors.mutedForeground }]}>{t('chat.title')}</Text>
      </View>
      {state.unread > 0 ? <Badge label={unreadLabel(state.unread)} tone="muted" /> : null}
      <View style={styles.caret}>
        <CaretUp size={18} color={colors.foreground} />
      </View>
    </Pressable>
  );
}

const MessageRow = memo(function MessageRow({
  message,
  selfId,
  people,
  locale,
  now,
  onLongPress,
  onRetry,
  onDiscard,
}: {
  message: ChatEntry;
  selfId: string | null;
  people: readonly Person[];
  locale: string;
  now: number;
  onLongPress: (message: ChatEntry) => void;
  onRetry: (message: ChatEntry) => void;
  onDiscard: (message: ChatEntry) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const pieces = useMemo(
    () => segments(message.text, mentionedPeople(message, people)),
    [message, people],
  );
  const toYou = mentionsYou(message, selfId);
  const name = message.authorName === '' ? t('chat.accountRemoved') : message.authorName;
  const photo = people.find((p) => p.userId === message.userId)?.avatarUrl;
  return (
    <Pressable
      onLongPress={() => onLongPress(message)}
      delayLongPress={350}
      accessibilityHint={t('chat.actions', { name })}
      style={[
        styles.message,
        toYou && { backgroundColor: withAlpha(colors.primary, 0.08) },
        message.pending && { opacity: 0.6 },
      ]}
    >
      <Avatar name={name} url={photo} size={32} />
      <View style={styles.grow}>
        <View style={styles.head}>
          <Text style={[styles.author, { color: colors.foreground }]} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[styles.time, { color: colors.mutedForeground }]}>
            {messageTime(message.createdAt, now, locale)}
            {message.editedAt ? ` ${t('chat.edited')}` : ''}
          </Text>
        </View>
        <Text style={[styles.body, { color: colors.foreground }]}>
          {pieces.map((piece, i) => {
            if (piece.kind === 'link') {
              return (
                <Text
                  key={i}
                  style={{ color: colors.primary, textDecorationLine: 'underline' }}
                  onPress={() => void Linking.openURL(piece.href).catch(() => undefined)}
                  accessibilityRole="link"
                >
                  {piece.text}
                </Text>
              );
            }
            if (piece.kind === 'mention') {
              return (
                <Text
                  key={i}
                  style={{
                    fontFamily: font.semibold,
                    color: colors.primary,
                    backgroundColor: withAlpha(colors.primary, 0.12),
                  }}
                >
                  {piece.text}
                </Text>
              );
            }
            return piece.text;
          })}
        </Text>
        {message.failed ? (
          <View style={styles.failed}>
            <Text style={[styles.meta, { color: colors.destructive }]}>
              {t('chat.failed')} {errorText(t, message.failed)}
            </Text>
            <View style={styles.failedActions}>
              <Pressable accessibilityRole="button" onPress={() => onRetry(message)} hitSlop={8}>
                <Text style={[styles.link, { color: colors.primary }]}>{t('chat.retry')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => onDiscard(message)} hitSlop={8}>
                <Text style={[styles.link, { color: colors.destructive }]}>
                  {t('chat.discard')}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

function Composer({
  chat,
  found,
  people,
  members,
  locale,
  selfId,
  online,
  editing,
  besideField,
  draft,
  onActivity,
  onDone,
}: {
  chat: ChatClient;
  found: ChatState['found'];
  people: readonly Person[];
  members: readonly Member[];
  locale: string;
  selfId: string | null;
  online: boolean;
  editing: ChatEntry | null;
  besideField: ReactNode;
  draft: Draft;
  onActivity: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [text, setText] = useState(() => editing?.text ?? draft.get());
  const [caret, setCaret] = useState(text.length);
  const [focused, setFocused] = useState(false);
  // An edit is not a draft: closing it brings back what was being written.
  useEffect(() => {
    if (!editing) draft.set(text);
  }, [draft, editing, text]);

  const query = mentionQuery(text, caret);
  const typed = query?.query ?? null;
  useEffect(() => chat.suggest(typed), [chat, typed]);
  const present = useMemo(() => new Set(members.map((m) => m.userId)), [members]);
  const suggestions = query
    ? mentionOptions(found, people, present, query.query, selfId, MAX_SUGGESTIONS)
    : [];
  // An edit's picks are its own; the draft keeps the others while the panel comes and goes.
  const [ofEdit] = useState(createDraft);
  const picks = editing ? ofEdit : draft;
  const empty = text.trim() === '';
  const blocked = empty || overLimit(text) || (!editing && !online) || (editing && !online);

  const submit = () => {
    if (blocked) return;
    if (editing) chat.edit(editing.id, text, picks.takePicks());
    else chat.send(text, picks.takePicks());
    setText('');
    setCaret(0);
    onDone();
  };
  const cancel = () => {
    setText('');
    setCaret(0);
    onDone();
  };
  const pick = (person: MentionOption) => {
    const next = insertMention(text, caret, person.name);
    if (!next) return;
    picks.pick(person.userId);
    setText(next.value);
    setCaret(next.caret);
  };

  return (
    <View style={[styles.composer, { borderColor: colors.border }]}>
      {editing ? (
        <View style={styles.editing}>
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            {t('chat.editLabel')}
          </Text>
          <Pressable accessibilityRole="button" onPress={cancel} hitSlop={8}>
            <Text style={[styles.link, { color: colors.primary }]}>{t('common.cancel')}</Text>
          </Pressable>
        </View>
      ) : null}
      {suggestions.length > 0 ? (
        <View
          accessibilityLabel={t('chat.mentionSuggestions')}
          style={[styles.suggestions, { borderColor: colors.border }]}
        >
          {suggestions.map((p) => (
            <Pressable
              key={p.userId}
              accessibilityRole="button"
              onPress={() => pick(p)}
              style={styles.suggestion}
            >
              <Avatar name={p.name} url={p.avatarUrl} size={24} />
              <View style={styles.grow}>
                <Text style={[styles.body, { color: colors.foreground }]} numberOfLines={1}>
                  {p.name}
                </Text>
                {p.twin ? (
                  <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                    {t('chat.mentionTwin', {
                      role: t(`roles.${p.twin.role}`),
                      date: new Date(p.twin.since).toLocaleString(locale, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }),
                    })}
                  </Text>
                ) : null}
              </View>
              <Text style={[styles.meta, { color: colors.mutedForeground }]}>
                {t(p.present ? 'chat.mentionHere' : 'chat.mentionAway')}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.inputRow}>
        {besideField}
        <TextInput
          autoFocus={editing !== null}
          value={text}
          onChangeText={(next) => {
            onActivity();
            setText(next);
          }}
          onSelectionChange={(e) => setCaret(e.nativeEvent.selection.end)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={t('chat.placeholder')}
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={t('chat.inputLabel')}
          multiline
          // Landscape: the keyboard does not cover the video with a field of its own.
          disableFullscreenUI
          style={[
            styles.input,
            {
              color: colors.foreground,
              backgroundColor: colors.background,
              borderColor: focused ? colors.primary : colors.input,
            },
          ]}
        />
        <IconButton
          icon={editing ? Check : PaperPlaneRight}
          weight={blocked ? 'regular' : 'fill'}
          label={editing ? t('common.save') : t('chat.send')}
          size={44}
          color={blocked ? colors.mutedForeground : colors.primary}
          disabled={Boolean(blocked)}
          onPress={submit}
        />
      </View>
      {showCounter(text) ? (
        <Text
          style={[
            styles.meta,
            { color: overLimit(text) ? colors.destructive : colors.mutedForeground },
          ]}
        >
          {t('chat.counter', { count: charCount(text), max: CHAT_MAX_CHARS })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, overflow: 'hidden' },
  card: { marginHorizontal: 8, borderWidth: 1, borderRadius: radius.card },
  side: { borderLeftWidth: 1 },
  title: {
    minHeight: 44,
    paddingLeft: 14,
    paddingRight: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
  },
  titleText: { fontFamily: font.semibold, fontSize: 15 },
  retention: { flexShrink: 1, flexGrow: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  inset: { paddingHorizontal: 8, paddingVertical: 4 },
  center: { flex: 1, padding: 14, alignItems: 'center', justifyContent: 'center' },
  list: { flex: 1 },
  messages: { paddingHorizontal: 8, paddingVertical: 4 },
  older: { padding: 12 },
  message: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: radius.control,
  },
  grow: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  author: { fontFamily: font.semibold, fontSize: 14, lineHeight: 18, flexShrink: 1 },
  time: { fontFamily: font.regular, fontSize: 12 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 20 },
  meta: { fontFamily: font.regular, fontSize: 12, lineHeight: 17 },
  link: { fontFamily: font.medium, fontSize: 13 },
  failed: { gap: 4 },
  failedActions: { flexDirection: 'row', gap: 16 },
  confirm: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  composer: { gap: 6, borderTopWidth: 1, padding: 6, paddingLeft: 8 },
  readOnly: {
    paddingHorizontal: 14,
    paddingVertical: 18,
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  editing: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 },
  suggestions: { borderWidth: 1, borderRadius: radius.control, overflow: 'hidden' },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 10,
  },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 104,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: font.regular,
    fontSize: 16,
  },
  peek: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12 },
  peekLine: { fontFamily: font.regular, fontSize: 14, lineHeight: 18 },
  peekMeta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  caret: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
