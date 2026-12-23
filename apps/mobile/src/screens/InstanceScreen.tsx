// SPDX-License-Identifier: AGPL-3.0-only
import type { JoinByCodeResult, Space } from '@openlive/client';
import {
  Check,
  DotsThree,
  EnvelopeSimple,
  Hash,
  Plus,
  SquaresFour,
  X,
} from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { OfflineHint } from '../components/OfflineHint.tsx';
import {
  Avatar,
  AvatarSourceProvider,
  Banner,
  Body,
  Button,
  InstanceIcon,
} from '../components/ui.tsx';
import {
  type Confirmation,
  ConfirmSheet,
  EmptyState,
  Group,
  GroupedPage,
  IconButton,
  ListRow,
  Sheet,
  Skeleton,
} from '../components/ui/index.ts';
import { useApi, useAuthHeaders } from '../hooks.ts';
import { errorText } from '../i18n/errors.ts';
import { hostLine } from '../lib/host.ts';
import { FEATURE_INVITE_DEEP_LINK } from '../lib/instance.ts';
import { canCreateSpace } from '../lib/space-create.ts';
import { useAcceptInvite, useInvitePreview, useMe, useSpaces } from '../queries.ts';
import { useInstances } from '../state.tsx';
import { useTheme } from '../theme.ts';
import { CreateSpaceSheet } from './CreateSpaceSheet.tsx';
import { JoinRoomSheet } from './JoinRoomSheet.tsx';
import { ServerActions } from './ServerActions.tsx';
import { ErrorLine, QueryFailure } from './space/shared.tsx';

/**
 * One instance: the spaces of who is signed in, an invite that came with a link, joining by code,
 * and signing in. Leaving the server is one step away (ServerActions).
 */
export function InstanceScreen({
  origin,
  invite,
  expired: wasExpired = false,
  onBack,
  onRemoved,
  onInviteDone,
  onOpenSpace,
  onOpenRoom,
  onSettings,
}: {
  origin: string;
  invite?: string | undefined;
  /** The session ended while a space or room was open: say so above the sign-in button. */
  expired?: boolean;
  onBack: () => void;
  onRemoved: (origin: string) => void;
  onInviteDone: () => void;
  onOpenSpace: (space: Space) => void;
  /** A room joined by its code. */
  onOpenRoom: (joined: JoinByCodeResult) => void;
  /** The profile and settings of this server's account. */
  onSettings: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { instances, signIn, lost } = useInstances();
  const instance = instances.find((i) => i.origin === origin);
  const spaces = useSpaces(origin);
  const me = useMe(origin);
  const [sheet, setSheet] = useState<'create' | 'join' | 'server' | null>(null);
  const openCreate = () => setSheet('create');
  const openJoin = () => setSheet('join');
  const openServer = () => setSheet('server');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  // An invite pasted in the join form behaves like one that came with a link.
  const [pasted, setPasted] = useState<string | null>(null);
  const headers = useAuthHeaders(useApi(origin));
  const [pulling, setPulling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const signedIn = Boolean(instance?.user);
  // The route says the session ended before this screen; once signed in again that is history.
  const [reauthed, setReauthed] = useState(false);
  if (signedIn && !reauthed) setReauthed(true);
  const expired = !signedIn && ((wasExpired && !reauthed) || lost.has(origin));

  // Pull to refresh: the spinner is the pull's own, not the background revalidation's.
  const pull = () => {
    setPulling(true);
    void spaces.refetch().finally(() => setPulling(false));
  };

  if (!instance) return null;

  const doSignIn = async () => {
    setBusy(true);
    setNotice(null);
    const outcome = await signIn(origin, invite);
    setBusy(false);
    if (!outcome.ok) {
      setNotice(
        outcome.reason === 'error' ? errorText(t, outcome.code) : t(`login.${outcome.reason}`),
      );
    }
  };

  // Features unknown (an older save): the link came from the instance, so it offers invites.
  const linked =
    invite && instance.features?.includes(FEATURE_INVITE_DEEP_LINK) !== false ? invite : null;
  const inviteToken = pasted ?? linked;
  const canCreate = canCreateSpace(me.data);

  return (
    <GroupedPage
      title={instance.name}
      leading={<InstanceIcon origin={origin} iconUrl={instance.iconUrl} size={32} />}
      subtitle={hostLine(instance)}
      intro={
        instance.user
          ? t('instance.intro', { name: instance.user.displayName })
          : t('instance.signedOutHint')
      }
      onBack={onBack}
      backTo={t('home.title')}
      refreshing={pulling}
      onRefresh={signedIn ? pull : undefined}
      actions={
        instance.user ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('settings.open')}
            onPress={onSettings}
            style={styles.profile}
          >
            <AvatarSourceProvider origin={origin} headers={headers}>
              <Avatar name={instance.user.displayName} url={instance.user.avatarUrl} size={32} />
            </AvatarSourceProvider>
          </Pressable>
        ) : (
          <IconButton icon={DotsThree} label={t('instance.more')} onPress={openServer} />
        )
      }
    >
      {inviteToken ? (
        signedIn && spaces.isSuccess ? (
          <InviteGroup
            key={inviteToken}
            origin={origin}
            token={inviteToken}
            onDone={() => {
              setPasted(null);
              onInviteDone();
            }}
          />
        ) : (
          <Group>
            <ListRow icon={EnvelopeSimple} title={t('invite.signInFirst')} />
          </Group>
        )
      ) : null}

      <OfflineHint hasData={signedIn && spaces.data !== undefined} />
      {signedIn && spaces.isPending && spaces.fetchStatus !== 'paused' ? (
        <Skeleton height={122} />
      ) : null}
      {signedIn && spaces.data === undefined && spaces.isError ? (
        <QueryFailure error={spaces.error} onRetry={() => void spaces.refetch()} />
      ) : null}
      {!signedIn ? (
        <>
          {expired ? <Banner>{t('instance.expired')}</Banner> : null}
          <Button
            label={busy ? t('instance.signingIn') : t('instance.signIn')}
            busy={busy}
            onPress={() => void doSignIn()}
          />
          {notice ? <Body tone="destructive">{notice}</Body> : null}
        </>
      ) : null}
      {signedIn && spaces.data ? (
        spaces.data.length === 0 ? (
          <EmptyState
            icon={<SquaresFour size={22} color={colors.mutedForeground} />}
            title={t('spaces.empty.title')}
            description={canCreate ? t('spaces.empty.description') : t('spaces.create.restricted')}
          />
        ) : (
          <Group title={t('instance.spaces')}>
            {spaces.data.map((space) => (
              <ListRow
                key={space.id}
                icon={SquaresFour}
                title={space.name}
                description={`/s/${space.slug}`}
                truncate="all"
                value={space.role ? t(`instance.role.${space.role}`) : undefined}
                chevron
                onPress={() => onOpenSpace(space)}
              />
            ))}
          </Group>
        )
      ) : null}
      {signedIn ? (
        <Group>
          {spaces.data && canCreate ? (
            <ListRow
              icon={Plus}
              title={t('spaces.create.action')}
              // One accent: accepting the invite, when there is one.
              tone={inviteToken ? 'strong' : 'action'}
              onPress={openCreate}
            />
          ) : null}
          <ListRow icon={Hash} title={t('instance.join')} tone="strong" onPress={openJoin} />
        </Group>
      ) : null}

      <CreateSpaceSheet
        origin={origin}
        open={sheet === 'create'}
        onClose={() => setSheet(null)}
        onCreated={onOpenSpace}
      />
      <JoinRoomSheet
        open={sheet === 'join'}
        onClose={() => setSheet(null)}
        origins={signedIn ? [origin] : []}
        onJoined={(_, joined) => onOpenRoom(joined)}
        onInvite={setPasted}
      />
      <Sheet
        grouped
        open={sheet === 'server'}
        onClose={() => setSheet(null)}
        leading={<InstanceIcon origin={origin} iconUrl={instance.iconUrl} />}
        title={instance.name}
        description={hostLine(instance)}
      >
        <ServerActions
          server={instance}
          ask={(confirmation) => {
            setSheet(null);
            setConfirmation(confirmation);
          }}
          onRemoved={onRemoved}
        />
      </Sheet>
      <ConfirmSheet confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </GroupedPage>
  );
}

/** An invite to a space, or to one of its rooms: accept it, or leave it for later. */
function InviteGroup({
  origin,
  token,
  onDone,
}: {
  origin: string;
  token: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const previewQuery = useInvitePreview(origin, token);
  const accept = useAcceptInvite(origin, token);
  const preview = previewQuery.data;
  const error = accept.error ?? previewQuery.error;
  const result = accept.data;

  if (error) {
    return (
      <>
        <ErrorLine error={error} />
        <Group>
          <ListRow icon={X} title={t('invite.dismiss')} tone="strong" onPress={onDone} />
        </Group>
      </>
    );
  }
  if (!preview) return null;
  return (
    <Group>
      <ListRow
        icon={EnvelopeSimple}
        title={t('invite.title', { space: preview.spaceName })}
        description={
          result
            ? result.status === 'joined'
              ? t('invite.joined', { space: preview.spaceName })
              : t('invite.pending')
            : [
                ...(preview.roomName ? [t('invite.room', { room: preview.roomName })] : []),
                t('invite.asRole', { role: t(`instance.role.${preview.role}`) }),
              ].join('\n')
        }
      />
      {result ? (
        <ListRow icon={Check} title={t('common.done')} tone="strong" onPress={onDone} />
      ) : (
        <>
          <ListRow
            icon={Check}
            title={preview.requiresApproval ? t('invite.request') : t('invite.accept')}
            tone="action"
            disabled={accept.isPending}
            trailing={
              accept.isPending ? <ActivityIndicator color={colors.mutedForeground} /> : undefined
            }
            onPress={() => accept.mutate()}
          />
          <ListRow icon={X} title={t('invite.dismiss')} tone="strong" onPress={onDone} />
        </>
      )}
    </Group>
  );
}

const styles = StyleSheet.create({
  profile: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
