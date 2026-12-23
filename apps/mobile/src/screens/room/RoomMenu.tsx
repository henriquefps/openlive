// SPDX-License-Identifier: AGPL-3.0-only
import { isManager, type Member, type Room, type Space } from '@openlive/client';
import type { Role, RoomCapabilities } from '@openlive/protocol';
import {
  Archive,
  ClockCounterClockwise,
  DotsThreeVertical,
  Key,
  Plus,
  ShareNetwork,
  SlidersHorizontal,
  Users,
  X,
} from 'phosphor-react-native';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, Text } from 'react-native';
import { Avatar, Banner, Button } from '../../components/ui.tsx';
import {
  ChoiceRow,
  type Confirmation,
  ConfirmSheet,
  Group,
  IconButton,
  ListRow,
  Sheet,
  Skeleton,
  SwitchRow,
} from '../../components/ui/index.ts';
import { toast } from '../../notices/notify.ts';
import { useScope } from '../../queries.ts';
import {
  useMembers,
  useRoomAccess,
  useRoomActions,
  useRoomInfo,
  useSpace,
} from '../../space-queries.ts';
import {
  chatFormOf,
  type ChatForm,
  endsStreams,
  featuresPatch,
  joinLink,
  RETENTION_OPTIONS,
  roomMenu,
  templateOf,
} from '../../lib/room-menu.ts';
import { ceilingOf, type Template, TEMPLATES } from '../../lib/capabilities.ts';
import { font, useTheme } from '../../theme.ts';
import { TemplatePicker } from '../space/RoomsSection.tsx';
import { ErrorLine, QueryFailure, useErrorToast } from '../space/shared.tsx';

type View_ = 'menu' | 'features' | 'access' | 'close';
const MENU: View_ = 'menu';
const FEATURES: View_ = 'features';
const ACCESS: View_ = 'access';
const CLOSE: View_ = 'close';

/**
 * The three dots of the room, in its header and in the line under the video: who is here, the quick
 * room's code and link to share, the features, who sees a restricted room, and archiving or ending
 * the room. Nothing here touches the stream player or the voice session.
 */
export function RoomMenu({
  origin,
  spaceId,
  roomId,
  title,
  spaceName,
  here,
  role,
  ended,
  liveStreams,
  size,
  onPeople,
  onClosed,
}: {
  origin: string;
  spaceId: string;
  roomId: string;
  title: string;
  spaceName: string | undefined;
  /** How many people are in the room. */
  here: number;
  /** The caller's role in the room (the room socket's `you`), when known. */
  role: Role | null | undefined;
  ended: boolean;
  liveStreams: number;
  size: 48 | 44;
  onPeople: () => void;
  /** The room was archived or ended by this person: leave its screen. */
  onClosed: () => void;
}) {
  const { t } = useTranslation();
  const scope = useScope(origin);
  const info = useRoomInfo(origin, roomId);
  const space = useSpace(origin, spaceId);
  const [view, setView] = useState<View_ | null>(null);
  const room = info.data;
  const menu =
    room && scope
      ? roomMenu({ role: role ?? space.data?.role ?? null, selfId: scope.userId, room, ended })
      : null;
  const close = () => setView(null);
  return (
    <>
      <IconButton
        icon={DotsThreeVertical}
        weight="bold"
        size={size}
        label={t('mobile.room.menu')}
        onPress={() => setView(MENU)}
      />
      <Sheet open={view === MENU} grouped onClose={close} title={title} description={spaceName}>
        <Group>
          <ListRow
            icon={Users}
            title={t('mobile.room.people')}
            value={t('room.present.title', { count: here })}
            chevron
            onPress={() => (close(), onPeople())}
          />
          {menu?.features ? (
            <ListRow
              icon={SlidersHorizontal}
              title={t('room.features.title')}
              chevron
              onPress={() => setView(FEATURES)}
            />
          ) : null}
          {menu?.access ? (
            <ListRow
              icon={Key}
              title={t('mobile.room.access')}
              chevron
              onPress={() => setView(ACCESS)}
            />
          ) : null}
        </Group>
        {room && menu ? (
          <RoomActions origin={origin} room={room} menu={menu} onAsk={() => setView(CLOSE)} />
        ) : null}
      </Sheet>
      {room && menu?.features ? (
        <FeaturesSheet
          open={view === FEATURES}
          onClose={close}
          origin={origin}
          room={room}
          space={space.data ?? null}
          liveStreams={liveStreams}
        />
      ) : null}
      {room && menu?.access ? (
        <AccessSheet open={view === ACCESS} onClose={close} origin={origin} room={room} />
      ) : null}
      {room && menu?.close ? (
        <CloseQuestion
          open={view === CLOSE}
          onClose={close}
          origin={origin}
          room={room}
          onClosed={onClosed}
        />
      ) : null}
    </>
  );
}

/** The quick room's code to share, and the row that archives or ends the room. */
function RoomActions({
  origin,
  room,
  menu,
  onAsk,
}: {
  origin: string;
  room: Room;
  menu: ReturnType<typeof roomMenu>;
  /** Archiving or ending was tapped: the question takes the menu's place. */
  onAsk: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const share = (message: string) => void Share.share({ message }).catch(() => {});
  return (
    <>
      {menu.code && room.code ? (
        <Group title={t('room.code.label')}>
          <Text selectable style={[styles.code, { color: colors.foreground }]}>
            {room.code}
          </Text>
          <ListRow
            icon={ShareNetwork}
            title={t('mobile.room.shareCodeA11y')}
            onPress={() => share(room.code ?? '')}
          />
          <ListRow
            icon={ShareNetwork}
            title={t('mobile.room.shareLinkA11y')}
            onPress={() => share(joinLink(origin, room.code ?? ''))}
          />
        </Group>
      ) : null}
      {menu.close ? (
        <Group>
          <ListRow
            icon={Archive}
            tone="destructive"
            title={t(`mobile.room.${closeKind(room)}Action`)}
            onPress={onAsk}
          />
        </Group>
      ) : null}
    </>
  );
}

const closeKind = (room: Room) => (room.kind === 'quick' ? 'end' : 'archive');

/** "Archive Movie night?", or "End ...?" for a quick room. */
function CloseQuestion({
  open,
  onClose,
  origin,
  room,
  onClosed,
}: {
  open: boolean;
  onClose: () => void;
  origin: string;
  room: Room;
  onClosed: () => void;
}) {
  const { t } = useTranslation();
  const actions = useRoomActions(origin, room);
  const errorToast = useErrorToast();
  const kind = closeKind(room);
  const confirmation: Confirmation = {
    title: t(`room.${kind}.title`, { name: room.name }),
    message: t(`room.${kind}.description`),
    action: t(`room.${kind}.action`),
    onConfirm: () =>
      actions.close.mutate(undefined, {
        onSuccess: () => (toast(t(`mobile.room.${kind}Done`)), onClosed()),
        onError: errorToast,
      }),
  };
  return <ConfirmSheet confirmation={open ? confirmation : null} onClose={onClose} />;
}

function FeaturesSheet({
  open,
  onClose,
  origin,
  room,
  space,
  liveStreams,
}: {
  open: boolean;
  onClose: () => void;
  origin: string;
  room: Room;
  space: Space | null;
  liveStreams: number;
}) {
  const { t } = useTranslation();
  const actions = useRoomActions(origin, room);
  const stored: RoomCapabilities = room.settings.capabilities ?? TEMPLATES.streamOnly;
  const storedChat = chatFormOf(room.settings);
  const ceiling = ceilingOf(space?.effectiveSettings);
  const [value, setValue] = useState<RoomCapabilities>(stored);
  const [template, setTemplate] = useState<Template>(() => templateOf(stored));
  const [chat, setChat] = useState<ChatForm>(storedChat);
  const patch = featuresPatch({ stored, value, storedChat, chat, ceiling });
  const quick = room.kind === 'quick';
  const chatCeiling = space?.effectiveSettings.chatRetentionDays ?? 90;

  const reset = () => {
    setValue(stored);
    setTemplate(templateOf(stored));
    setChat(storedChat);
    actions.update.reset();
  };
  const close = () => {
    onClose();
    reset();
  };

  return (
    <Sheet
      grouped
      open={open}
      onClose={close}
      title={t('room.features.title')}
      description={t('room.features.description')}
    >
      <TemplatePicker
        template={template}
        capabilities={value}
        ceiling={ceiling}
        onTemplate={(next) => {
          setTemplate(next);
          if (next !== 'custom') setValue({ ...TEMPLATES[next] });
        }}
        onCapabilities={setValue}
      />
      {value.text ? (
        <>
          {quick ? (
            <Group title={t('chat.settings.retention')}>
              <ListRow icon={ClockCounterClockwise} title={t('chat.retention.quick')} />
            </Group>
          ) : (
            <Group
              title={t('chat.settings.retention')}
              footnote={t(
                chat.retention === 0
                  ? 'chat.settings.noHistoryHint'
                  : 'chat.settings.retentionHint',
              )}
              accessibilityRole="radiogroup"
            >
              {RETENTION_OPTIONS.filter((d) => d <= chatCeiling || d === chat.retention).map(
                (d) => (
                  <ChoiceRow
                    key={d}
                    title={
                      d === 0 ? t('chat.settings.noHistory') : t('chat.settings.days', { count: d })
                    }
                    selected={d === chat.retention}
                    onSelect={() => setChat({ ...chat, retention: d })}
                  />
                ),
              )}
            </Group>
          )}
          <Group>
            <SwitchRow
              title={t('chat.settings.guestsCanWrite')}
              description={t('chat.settings.guestsCanWriteHint')}
              value={chat.guestsCanWrite}
              onValueChange={(on) => setChat({ ...chat, guestsCanWrite: on })}
            />
          </Group>
        </>
      ) : null}
      {endsStreams(stored, value, liveStreams) ? (
        <Banner tone="destructive">{t('room.features.streamOff')}</Banner>
      ) : null}
      <ErrorLine error={actions.update.error} />
      <Button
        label={t('common.save')}
        disabled={patch === null}
        busy={actions.update.isPending}
        onPress={() =>
          patch &&
          actions.update.mutate(patch, {
            onSuccess: () => {
              toast(t('room.features.saved'));
              close();
            },
          })
        }
      />
    </Sheet>
  );
}

function AccessSheet({
  open,
  onClose,
  origin,
  room,
}: {
  open: boolean;
  onClose: () => void;
  origin: string;
  room: Room;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      grouped
      open={open}
      onClose={onClose}
      title={t('room.access.title', { name: room.name })}
      description={t('room.access.description')}
    >
      {open ? <AccessList origin={origin} room={room} /> : null}
    </Sheet>
  );
}

/** The web's AccessList: who has a grant (guests can get the stream permission) and who to add. */
function AccessList({ origin, room }: { origin: string; room: Room }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const access = useRoomAccess(origin, room.id);
  const members = useMembers(origin, room.spaceId);
  const actions = useRoomActions(origin, room);
  if (access.isPending || members.isPending) return <Skeleton height={112} />;
  if (access.isError || members.isError) {
    return (
      <QueryFailure
        error={access.error ?? members.error}
        onRetry={() => (void access.refetch(), void members.refetch())}
      />
    );
  }
  const byId = new Map<string, Member>(members.data.map((m) => [m.userId, m]));
  const granted = access.data.filter((a) => a.canView);
  const grantedIds = new Set(granted.map((a) => a.userId));
  const candidates = members.data.filter(
    (m) => m.bannedAt === null && !isManager(m.role) && !grantedIds.has(m.userId),
  );
  const busy = actions.grant.isPending || actions.revoke.isPending;
  return (
    <>
      <ErrorLine error={actions.grant.error ?? actions.revoke.error} />
      <Group title={t('room.access.granted')} leadingSize={granted.length > 0 ? 36 : 20}>
        {granted.length === 0 ? <ListRow icon={Users} title={t('room.access.none')} /> : null}
        {granted.map((entry) => {
          const member = byId.get(entry.userId);
          const name = member?.displayName ?? t('room.access.roomGuest');
          // Members stream anyway; the per-room stream permission is for guests.
          const guest = !member || member.role === 'guest';
          return (
            <Fragment key={entry.userId}>
              <ListRow
                leading={<Avatar name={name} url={member?.avatarUrl ?? null} size={36} />}
                title={name}
                description={member ? t(`roles.${member.role}`) : undefined}
                truncate="title"
                trailing={
                  <IconButton
                    icon={X}
                    size={44}
                    color={colors.mutedForeground}
                    label={t('room.access.revokeLabel', { name })}
                    disabled={busy}
                    onPress={() => actions.revoke.mutate(entry.userId)}
                  />
                }
              />
              {guest ? (
                <SwitchRow
                  inset
                  title={t('room.access.canStream')}
                  accessibilityLabel={`${name}, ${t('room.access.canStream')}`}
                  value={entry.canStream}
                  onValueChange={(canStream) =>
                    !busy &&
                    actions.grant.mutate({ userId: entry.userId, canView: true, canStream })
                  }
                />
              ) : null}
            </Fragment>
          );
        })}
      </Group>
      {candidates.length > 0 ? (
        <Group title={t('room.access.add')} leadingSize={36}>
          {candidates.map((member) => (
            <ListRow
              key={member.userId}
              leading={<Avatar name={member.displayName} url={member.avatarUrl} size={36} />}
              title={member.displayName}
              description={t(`roles.${member.role}`)}
              truncate="title"
              trailing={
                <IconButton
                  icon={Plus}
                  size={44}
                  weight="bold"
                  color={colors.primary}
                  label={t('room.access.grantLabel', { name: member.displayName })}
                  disabled={actions.grant.isPending}
                  onPress={() => actions.grant.mutate({ userId: member.userId, canView: true })}
                />
              }
            />
          ))}
        </Group>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  code: {
    fontFamily: font.semibold,
    fontSize: 22,
    letterSpacing: 1,
    textAlign: 'center',
    padding: 12,
  },
});
