// SPDX-License-Identifier: AGPL-3.0-only
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { setSpaceSuspended, type SpaceUsage } from '../../../api/admin.ts';
import { errorBodyOf } from '../../../api/client.ts';
import { translateError } from '../../../i18n/errors.ts';
import { DataCard, DataCardActions, DataList } from '../../data-list.tsx';
import { StatusBadge } from '../../StatusBadge.tsx';
import { formatGigabytes } from '../format.ts';

/** /admin/spaces: every space, its members and estimated use, and its suspension. */
export function SpacesPanel({ spaces }: { spaces: SpaceUsage[] }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const toggle = useMutation({
    mutationFn: ({ id, suspend }: { id: string; suspend: boolean }) =>
      setSpaceSuspended(id, suspend),
  });
  return (
    <div className="flex flex-col gap-3" data-testid="admin-spaces">
      {toggle.isError && (
        <Alert variant="destructive">
          <AlertDescription>{translateError(errorBodyOf(toggle.error), t)}</AlertDescription>
        </Alert>
      )}
      {spaces.length === 0 ? (
        <p className="text-[0.9375rem] text-muted-foreground">{t('admin.overview.spaces.empty')}</p>
      ) : (
        <DataList
          items={spaces}
          getKey={(space) => space.id}
          renderTable={(items) => (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-auto min-w-40 pl-4">
                    {t('admin.overview.spaces.name')}
                  </TableHead>
                  <TableHead className="hidden w-28 text-right sm:table-cell">
                    {t('admin.overview.spaces.members')}
                  </TableHead>
                  <TableHead className="w-32 text-right">
                    {t('admin.overview.spaces.usage')}
                  </TableHead>
                  <TableHead className="hidden w-32 md:table-cell">
                    {t('admin.overview.spaces.status')}
                  </TableHead>
                  <TableHead className="w-40 pr-4 text-right">
                    <span className="sr-only">{t('admin.overview.spaces.actions')}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((space) => {
                  const suspended = space.suspendedAt !== null;
                  return (
                    <TableRow key={space.id}>
                      <TableCell className="py-2 pl-4">
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-[0.9375rem]">{space.name}</span>
                          <span className="truncate font-mono text-[0.8125rem] text-muted-foreground">
                            {space.slug}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">
                        {space.members}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatGigabytes(space.estimatedGB, locale)}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <StatusBadge tone={suspended ? 'failed' : 'ok'}>
                          {suspended
                            ? t('admin.overview.spaces.suspended')
                            : t('admin.overview.spaces.active')}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <Button
                          variant={suspended ? 'outline' : 'destructive'}
                          size="sm"
                          disabled={toggle.isPending}
                          aria-label={t(
                            suspended
                              ? 'admin.overview.spaces.unsuspendLabel'
                              : 'admin.overview.spaces.suspendLabel',
                            { name: space.name },
                          )}
                          onClick={() => toggle.mutate({ id: space.id, suspend: !suspended })}
                        >
                          {suspended
                            ? t('admin.overview.spaces.unsuspend')
                            : t('admin.overview.spaces.suspend')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          renderCard={(space) => {
            const suspended = space.suspendedAt !== null;
            return (
              <DataCard
                title={space.name}
                badge={
                  <StatusBadge tone={suspended ? 'failed' : 'ok'}>
                    {suspended
                      ? t('admin.overview.spaces.suspended')
                      : t('admin.overview.spaces.active')}
                  </StatusBadge>
                }
                meta={[
                  <span key="slug" className="font-mono [overflow-wrap:anywhere]">
                    {space.slug}
                  </span>,
                  t('admin.overview.spaces.membersMeta', { count: space.members }),
                  formatGigabytes(space.estimatedGB, locale),
                ]}
                actions={
                  <DataCardActions
                    label={t('admin.overview.spaces.rowActions', { name: space.name })}
                  >
                    <DropdownMenuItem
                      variant={suspended ? 'default' : 'destructive'}
                      disabled={toggle.isPending}
                      onSelect={() => toggle.mutate({ id: space.id, suspend: !suspended })}
                    >
                      {suspended
                        ? t('admin.overview.spaces.unsuspend')
                        : t('admin.overview.spaces.suspend')}
                    </DropdownMenuItem>
                  </DataCardActions>
                }
              />
            );
          }}
        />
      )}
    </div>
  );
}
