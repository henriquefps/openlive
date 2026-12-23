// SPDX-License-Identifier: AGPL-3.0-only
import { CaretRightIcon, CheckIcon } from '@phosphor-icons/react';
import { Dialog } from 'radix-ui';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

// The phone room's one kind of sheet: a handle, a title, and groups of rows on a tinted body.

/** The video a sheet must not darken or cover (the player, on a phone held upright). */
export const KEEP_VISIBLE = 'data-sheet-clear';

export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  // Read when it opens: the sheet starts under the video.
  const [clear, setClear] = useState<{ open: boolean; top: number }>({ open: false, top: 0 });
  if (open !== clear.open) {
    const video = open ? document.querySelector(`[${KEEP_VISIBLE}]`) : null;
    setClear({ open, top: Math.round(video?.getBoundingClientRect().bottom ?? 0) });
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="fixed inset-x-0 bottom-0 z-50 bg-black/55 duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
          style={{ top: clear.top }}
        />
        <Dialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          data-slot="bottom-sheet"
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-lg flex-col rounded-t-2xl bg-background text-foreground shadow-lg outline-none duration-200 data-open:animate-in data-open:slide-in-from-bottom-10 data-open:fade-in-0 data-closed:animate-out data-closed:slide-out-to-bottom-10 data-closed:fade-out-0 motion-reduce:animate-none"
          style={{ maxHeight: `calc(100dvh - ${Math.max(clear.top, 8)}px)` }}
        >
          <div
            aria-hidden
            className="mx-auto mt-2 mb-3 h-1 w-9 shrink-0 rounded-full bg-muted-foreground/50"
          />
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex min-w-0 flex-col">
              <Dialog.Title className="text-[1.0625rem] leading-snug font-semibold break-words">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="text-[0.8125rem] break-words text-muted-foreground">
                  {description}
                </Dialog.Description>
              )}
            </div>
            {children}
          </div>
          <Dialog.Close className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-2 focus-visible:right-3 focus-visible:rounded-md focus-visible:bg-card focus-visible:px-3 focus-visible:py-2">
            {t('common.close')}
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A card of rows, with a small heading and a line under it. */
export function SheetGroup({
  label,
  note,
  role,
  children,
}: {
  label?: string;
  note?: ReactNode;
  role?: 'radiogroup';
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="flex flex-col gap-1.5" aria-labelledby={label ? id : undefined}>
      {label && (
        <h3 id={id} className="eyebrow px-3.5">
          {label}
        </h3>
      )}
      <div
        role={role}
        aria-labelledby={role && label ? id : undefined}
        className="flex flex-col divide-y overflow-hidden rounded-lg border bg-card"
      >
        {children}
      </div>
      {note && <p className="px-3.5 text-[0.8125rem] text-muted-foreground">{note}</p>}
    </section>
  );
}

const ROW =
  'flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left text-[0.9375rem] outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:opacity-50 [&>svg]:size-5 [&>svg]:shrink-0';

/** What a row says: the label on one line, and a second, muted line. */
export function RowText({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate">{children}</span>
      {hint && <span className="text-[0.8125rem] text-muted-foreground">{hint}</span>}
    </span>
  );
}

/** A row that does something. `leads` marks one that opens another sheet or dialog. */
export function SheetRow({
  icon,
  children,
  hint,
  value,
  leads = false,
  destructive = false,
  className,
  ...props
}: Omit<ComponentProps<'button'>, 'value'> & {
  icon?: ReactNode;
  hint?: ReactNode;
  value?: ReactNode;
  leads?: boolean;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(
        ROW,
        destructive ? 'text-destructive' : '[&>svg]:text-muted-foreground',
        className,
      )}
      {...props}
    >
      {icon}
      <RowText hint={hint}>{children}</RowText>
      {value !== undefined && (
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{value}</span>
      )}
      {leads && <CaretRightIcon aria-hidden className="size-4!" />}
    </button>
  );
}

/** One choice of a `radiogroup`, with a check at the end of the chosen one. */
export function ChoiceRow({
  checked,
  onSelect,
  children,
  hint,
}: {
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <button type="button" role="radio" aria-checked={checked} className={ROW} onClick={onSelect}>
      <RowText hint={hint}>{children}</RowText>
      {checked && <CheckIcon aria-hidden weight="bold" className="text-primary" />}
    </button>
  );
}
