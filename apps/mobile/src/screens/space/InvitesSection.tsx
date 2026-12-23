// SPDX-License-Identifier: AGPL-3.0-only
import { type Invite, type Space, spaceAbilities } from '@openlive/client';
import { EnvelopeSimple, Plus, ShareNetwork } from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, Text } from 'react-native';
import { Button, Field } from '../../components/ui.tsx';
import {
  ChoiceRow,
  EmptyState,
  Group,
  GroupedPage,
  ListRow,
  Sheet,
  Skeleton,
  SwitchRow,
} from '../../components/ui/index.ts';
import {
  EXPIRY_HOURS,
  type InviteForm,
  inviteInput,
  inviteRoomName,
  inviteUrl,
  usesValid,
} from '../../lib/space-view.ts';
import { useRooms } from '../../queries.ts';
import { useInvites, useSpaceActions } from '../../space-queries.ts';
import { font, useTheme } from '../../theme.ts';
import { ErrorLine, QueryFailure, type SectionProps, useErrorToast } from './shared.tsx';

const INITIAL: InviteForm = {
  roomId: '',
  role: 'guest',
  canStream: false,
  requiresApproval: false,
  maxUses: '1',
  expiresInHours: 168,
};

/** Active invites: list, create (and share the link, shown once) and revoke. */
export function InvitesSection({ origin, space, page }: SectionProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const abilities = spaceAbilities(space);
  const canCreate = abilities.inviteGuests || abilities.inviteMembers;
  const invites = useInvites(origin, space.id);
  const rooms = useRooms(origin, space.id);
  const [creating, setCreating] = useState(false);
  return (
    <GroupedPage {...page} intro={t('space.invites.intro')}>
      {invites.data === undefined ? (
        invites.isError ? (
          <QueryFailure error={invites.error} onRetry={() => void invites.refetch()} />
        ) : (
          <Skeleton height={112} />
        )
      ) : invites.data.length === 0 ? (
        <EmptyState
          icon={<EnvelopeSimple size={22} color={colors.mutedForeground} />}
          title={t('space.invites.empty.title')}
          description={t('space.invites.empty.description')}
        />
      ) : (
        <Group>
          {invites.data.map((invite) => (
            <InviteRow
              key={invite.id}
              origin={origin}
              spaceId={space.id}
              invite={invite}
              roomName={inviteRoomName(invite, rooms.data)}
            />
          ))}
        </Group>
      )}
      {canCreate ? (
        <>
          <Group>
            <ListRow
              icon={Plus}
              title={t('space.invites.create.action')}
              tone="action"
              onPress={() => setCreating(true)}
            />
          </Group>
          <CreateInviteSheet
            open={creating}
            onClose={() => setCreating(false)}
            origin={origin}
            space={space}
          />
        </>
      ) : null}
    </GroupedPage>
  );
}

function InviteRow({
  origin,
  spaceId,
  invite,
  roomName,
}: {
  origin: string;
  spaceId: string;
  invite: Invite;
  roomName: string | null;
}) {
  const { t, i18n } = useTranslation();
  const { revokeInvite } = useSpaceActions(origin, spaceId);
  const onError = useErrorToast();
  const extras = [
    ...(invite.canStream ? [t('space.invites.canStream')] : []),
    ...(invite.requiresApproval ? [t('space.invites.approval')] : []),
  ];
  const meta = t('space.invites.meta', {
    uses: invite.uses,
    maxUses: invite.maxUses,
    date: new Intl.DateTimeFormat(i18n.language, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(invite.expiresAt),
  });
  return (
    <ListRow
      title={
        roomName
          ? t('space.invites.toRoom', { room: roomName })
          : t(`space.invites.toSpace.${invite.role}`)
      }
      description={[meta, ...(extras.length > 0 ? [extras.join(' · ')] : [])].join('\n')}
      truncate={roomName ? 'title' : undefined}
      trailing={
        <Button
          size="sm"
          label={t('space.invites.revoke')}
          variant="outline"
          busy={revokeInvite.isPending}
          onPress={() => revokeInvite.mutate(invite.id, { onError })}
        />
      }
    />
  );
}

/** The web's CreateInviteDialog: the form, then the link shown once. */
function CreateInviteSheet({
  open,
  onClose,
  origin,
  space,
}: {
  open: boolean;
  onClose: () => void;
  origin: string;
  space: Space;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const abilities = spaceAbilities(space);
  const rooms = useRooms(origin, space.id);
  const { createInvite } = useSpaceActions(origin, space.id);
  const [form, setForm] = useState<InviteForm>(INITIAL);
  const [token, setToken] = useState<string | null>(null);
  const set = (change: Partial<InviteForm>) => setForm((f) => ({ ...f, ...change }));
  const roomInvite = form.roomId !== '';
  const fixedRooms = rooms.data?.filter((r) => r.kind === 'fixed' && r.archivedAt === null) ?? [];
  const roles = (abilities.inviteMembers ? ['guest', 'member'] : ['guest']) as InviteForm['role'][];

  const close = () => {
    onClose();
    setForm(INITIAL);
    setToken(null);
    createInvite.reset();
  };
  const link = token ? inviteUrl(origin, token) : '';
  const share = () =>
    // The system share sheet copies, messages or mails the link (no clipboard module is needed).
    void Share.share({ message: link }).catch(() => undefined);

  if (token) {
    return (
      <Sheet
        grouped
        open={open}
        onClose={close}
        title={t('space.invites.created.title')}
        description={t('space.invites.created.description')}
      >
        <Group
          title={t('space.invites.created.onceTitle')}
          footnote={t('space.invites.created.once')}
        >
          <Text
            selectable
            accessibilityLabel={`${t('space.invites.created.link')}: ${link}`}
            style={[styles.link, { color: colors.foreground }]}
          >
            {link}
          </Text>
        </Group>
        <Button
          label={t('mobile.space.share')}
          icon={<ShareNetwork size={18} color={colors.primaryForeground} />}
          onPress={share}
        />
        <Button label={t('common.done')} variant="outline" onPress={close} />
      </Sheet>
    );
  }
  return (
    <Sheet
      grouped
      open={open}
      onClose={close}
      title={t('space.invites.create.title')}
      description={t('space.invites.create.description')}
    >
      <Group
        title={t('space.invites.create.target')}
        footnote={
          roomInvite ? t('space.invites.create.roomHint') : t('space.invites.create.spaceHint')
        }
        accessibilityRole="radiogroup"
      >
        <ChoiceRow
          title={t('space.invites.create.wholeSpace')}
          selected={!roomInvite}
          onSelect={() => set({ roomId: '' })}
        />
        {fixedRooms.map((room) => (
          <ChoiceRow
            key={room.id}
            title={t('space.invites.toRoom', { room: room.name })}
            truncate="title"
            selected={form.roomId === room.id}
            onSelect={() => set({ roomId: room.id })}
          />
        ))}
      </Group>
      {!roomInvite ? (
        <Group title={t('space.invites.create.role')} accessibilityRole="radiogroup">
          {roles.map((role) => (
            <ChoiceRow
              key={role}
              title={t(`roles.${role}`)}
              description={t(`space.invites.create.roleHint.${role}`)}
              selected={form.role === role}
              onSelect={() => set({ role })}
            />
          ))}
        </Group>
      ) : null}
      <Group>
        {roomInvite ? (
          <SwitchRow
            title={t('space.invites.create.canStream')}
            description={t('space.invites.create.canStreamHint')}
            value={form.canStream}
            onValueChange={(on) => set({ canStream: on })}
          />
        ) : null}
        <SwitchRow
          title={t('space.invites.create.approval')}
          description={t('space.invites.create.approvalHint')}
          value={form.requiresApproval}
          onValueChange={(on) => set({ requiresApproval: on })}
        />
      </Group>
      <Field
        label={t('space.invites.create.maxUses')}
        value={form.maxUses}
        onChangeText={(text) => set({ maxUses: text })}
        keyboardType="number-pad"
        invalid={!usesValid(form.maxUses)}
      />
      <Group title={t('space.invites.create.expiry')} accessibilityRole="radiogroup">
        {EXPIRY_HOURS.map((hours) => (
          <ChoiceRow
            key={hours}
            title={t(`space.invites.create.expiryOption.${hours}`)}
            selected={form.expiresInHours === hours}
            onSelect={() => set({ expiresInHours: hours })}
          />
        ))}
      </Group>
      <ErrorLine error={createInvite.error} />
      <Button
        label={t('space.invites.create.submit')}
        disabled={!usesValid(form.maxUses)}
        busy={createInvite.isPending}
        onPress={() =>
          createInvite.mutate(inviteInput(form), { onSuccess: (result) => setToken(result.token) })
        }
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  link: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, padding: 14 },
});
