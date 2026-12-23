// SPDX-License-Identifier: AGPL-3.0-only
import type { Member } from '@openlive/client';
import {
  Crown,
  DotsThreeVertical,
  Prohibit,
  UserCheck,
  UserMinus,
  Users,
} from 'phosphor-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OfflineHint } from '../../components/OfflineHint.tsx';
import { Avatar } from '../../components/ui.tsx';
import {
  ChoiceRow,
  type Confirmation,
  ConfirmSheet,
  EmptyState,
  Group,
  GroupedPage,
  ListRow,
  Sheet,
  Skeleton,
} from '../../components/ui/index.ts';
import { type MemberActions, memberActions, sortMembers } from '../../lib/space-view.ts';
import { useMembers, useSpaceActions } from '../../space-queries.ts';
import { useTheme } from '../../theme.ts';
import { QueryFailure, type SectionProps, useErrorToast } from './shared.tsx';

/** Members with their role; change role, transfer, remove and ban where the role allows. */
export function MembersSection({ origin, space, selfId, page }: SectionProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const members = useMembers(origin, space.id);
  const { active, banned } = sortMembers(members.data ?? []);
  const manages = members.data?.some((m) => memberActions(space.role, selfId, m).menu);
  const list = (people: readonly Member[]) =>
    people.map((m) => (
      <MemberRow key={m.userId} origin={origin} space={space} selfId={selfId} member={m} />
    ));
  return (
    <GroupedPage
      {...page}
      intro={manages ? t('mobile.space.membersManage') : t('mobile.space.membersIntro')}
    >
      <OfflineHint hasData={members.data !== undefined} />
      {members.data === undefined ? (
        members.isError ? (
          <QueryFailure error={members.error} onRetry={() => void members.refetch()} />
        ) : (
          <Skeleton height={122} />
        )
      ) : active.length === 0 ? (
        <EmptyState
          icon={<Users size={22} color={colors.mutedForeground} />}
          title={t('space.members.empty.title')}
          description={t('space.members.empty.description')}
        />
      ) : (
        <Group leadingSize={36}>{list(active)}</Group>
      )}
      {banned.length > 0 ? (
        <Group title={t('space.members.banned')} leadingSize={36}>
          {list(banned)}
        </Group>
      ) : null}
    </GroupedPage>
  );
}

function MemberRow({
  origin,
  space,
  selfId,
  member,
}: Omit<SectionProps, 'page'> & { member: Member }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const actions = useSpaceActions(origin, space.id);
  const onError = useErrorToast();
  const [menu, setMenu] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const can = memberActions(space.role, selfId, member);
  const name = member.displayName;
  const date = (at: number) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(at);

  const confirm = (kind: 'ban' | 'remove' | 'transfer') =>
    setConfirmation({
      title: t(`space.members.confirm.${kind}.title`, { name }),
      message: t(`space.members.confirm.${kind}.description`, { name }),
      action: t(`space.members.confirm.${kind}.action`),
      destructive: kind !== 'transfer',
      onConfirm: () => {
        if (kind === 'ban')
          actions.setBanned.mutate({ userId: member.userId, banned: true }, { onError });
        else if (kind === 'remove') actions.removeMember.mutate(member.userId, { onError });
        else actions.transfer.mutate(member.userId, { onError });
      },
    });

  return (
    <>
      <ListRow
        leading={<Avatar name={name} url={member.avatarUrl} size={36} />}
        title={member.userId === selfId ? `${name} ${t('space.members.you')}` : name}
        description={
          member.bannedAt !== null
            ? t('space.members.bannedAt', { date: date(member.bannedAt) })
            : t('space.members.joinedAt', { date: date(member.joinedAt) })
        }
        truncate="title"
        value={t(`roles.${member.role}`)}
        trailing={
          can.menu ? (
            <DotsThreeVertical size={20} weight="bold" color={colors.mutedForeground} />
          ) : undefined
        }
        onPress={can.menu ? () => setMenu(true) : undefined}
      />
      <MemberSheet
        open={menu}
        onClose={() => setMenu(false)}
        member={member}
        can={can}
        onRole={(role) => actions.changeRole.mutate({ userId: member.userId, role }, { onError })}
        onConfirm={confirm}
        onUnban={() =>
          actions.setBanned.mutate({ userId: member.userId, banned: false }, { onError })
        }
      />
      <ConfirmSheet confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}

/** The member's menu (the web's dropdown) as a sheet: the role to give, then the actions. */
function MemberSheet({
  open,
  onClose,
  member,
  can,
  onRole,
  onConfirm,
  onUnban,
}: {
  open: boolean;
  onClose: () => void;
  member: Member;
  can: MemberActions;
  onRole: (role: 'admin' | 'member' | 'guest') => void;
  onConfirm: (kind: 'ban' | 'remove' | 'transfer') => void;
  onUnban: () => void;
}) {
  const { t } = useTranslation();
  const askTransfer = () => onConfirm('transfer');
  const askRemove = () => onConfirm('remove');
  const askBan = () => onConfirm('ban');
  const then = (run: () => void) => () => {
    onClose();
    run();
  };
  return (
    <Sheet
      grouped
      open={open}
      onClose={onClose}
      leading={<Avatar name={member.displayName} url={member.avatarUrl} size={40} />}
      title={member.displayName}
      description={t(`roles.${member.role}`)}
    >
      {can.roles.length > 0 ? (
        <Group title={t('space.members.role')} accessibilityRole="radiogroup">
          {can.roles.map((role) => (
            <ChoiceRow
              key={role}
              title={t(`roles.${role}`)}
              selected={role === member.role}
              onSelect={then(() => {
                if (role !== member.role) onRole(role);
              })}
            />
          ))}
        </Group>
      ) : null}
      {can.transfer || can.unban ? (
        <Group>
          {can.transfer ? (
            <ListRow icon={Crown} title={t('space.members.transfer')} onPress={then(askTransfer)} />
          ) : null}
          {can.unban ? (
            <ListRow icon={UserCheck} title={t('space.members.unban')} onPress={then(onUnban)} />
          ) : null}
        </Group>
      ) : null}
      {can.remove || can.ban ? (
        <Group>
          {can.remove ? (
            <ListRow
              icon={UserMinus}
              title={t('space.members.remove')}
              tone="destructive"
              onPress={then(askRemove)}
            />
          ) : null}
          {can.ban ? (
            <ListRow
              icon={Prohibit}
              title={t('space.members.ban')}
              tone="destructive"
              onPress={then(askBan)}
            />
          ) : null}
        </Group>
      ) : null}
    </Sheet>
  );
}
