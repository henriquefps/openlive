// SPDX-License-Identifier: AGPL-3.0-only
import type { JoinRequest } from '@openlive/client';
import { Check, HandWaving, X } from 'phosphor-react-native';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../components/ui.tsx';
import {
  EmptyState,
  Group,
  GroupedPage,
  IconButton,
  ListRow,
  Skeleton,
} from '../../components/ui/index.ts';
import { inviteRoomName } from '../../lib/space-view.ts';
import { useRooms } from '../../queries.ts';
import { useJoinRequests, useSpaceActions } from '../../space-queries.ts';
import { useTheme } from '../../theme.ts';
import { QueryFailure, type SectionProps, useErrorToast } from './shared.tsx';

/** Pending join requests: approve or reject (owners and admins). */
export function RequestsSection({ origin, space, page }: SectionProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const requests = useJoinRequests(origin, space.id);
  const rooms = useRooms(origin, space.id);
  return (
    <GroupedPage {...page} intro={t('mobile.space.requestsIntro')}>
      {requests.data === undefined ? (
        requests.isError ? (
          <QueryFailure error={requests.error} onRetry={() => void requests.refetch()} />
        ) : (
          <Skeleton height={112} />
        )
      ) : requests.data.length === 0 ? (
        <EmptyState
          icon={<HandWaving size={22} color={colors.mutedForeground} />}
          title={t('space.requests.empty.title')}
          description={t('space.requests.empty.description')}
        />
      ) : (
        <Group leadingSize={36}>
          {requests.data.map((request) => (
            <RequestRow
              key={request.id}
              origin={origin}
              spaceId={space.id}
              request={request}
              roomName={inviteRoomName(request, rooms.data)}
            />
          ))}
        </Group>
      )}
    </GroupedPage>
  );
}

function RequestRow({
  origin,
  spaceId,
  request,
  roomName,
}: {
  origin: string;
  spaceId: string;
  request: JoinRequest;
  roomName: string | null;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { decideJoinRequest: decide } = useSpaceActions(origin, spaceId);
  const onError = useErrorToast();
  const name = request.displayName ?? t('space.requests.unknown');
  const run = (decision: 'approve' | 'reject') =>
    decide.mutate({ joinRequestId: request.id, decision }, { onError });
  const reject = () => run('reject');
  const approve = () => run('approve');
  return (
    <ListRow
      leading={<Avatar name={name} size={36} />}
      title={name}
      description={t(roomName ? 'space.requests.toRoom' : 'space.requests.toSpace', {
        room: roomName,
        date: new Intl.DateTimeFormat(i18n.language, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(request.createdAt),
      })}
      truncate="title"
      trailing={
        <>
          <IconButton
            icon={X}
            size={44}
            color={colors.mutedForeground}
            label={t('space.requests.rejectLabel', { name })}
            disabled={decide.isPending}
            onPress={reject}
          />
          <IconButton
            icon={Check}
            size={44}
            weight="bold"
            color={colors.primary}
            label={t('space.requests.approveLabel', { name })}
            disabled={decide.isPending}
            onPress={approve}
          />
        </>
      }
    />
  );
}
