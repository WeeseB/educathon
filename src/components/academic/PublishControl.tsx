import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '../../design/ui/Button';
import { DialogContent, DialogDescription, DialogRoot, DialogTitle } from '../../design/ui/Dialog';
import { cn } from '../../design/ui/cn';
import { useT } from '../../i18n/t';

/**
 * Draft ⇄ Published release control. Publishing makes marks visible to students, so both
 * directions ask for confirmation. The visible labels are kept from the original UI.
 */
export function PublishControl({
  published,
  busy,
  assessmentName,
  onToggle,
}: {
  published: boolean;
  busy: boolean;
  assessmentName: string;
  onToggle: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex h-9 shrink-0 items-center gap-2 rounded-control border px-3.5 text-sm font-medium transition-colors disabled:opacity-50',
          published
            ? 'border-attained/25 bg-attained-soft text-attained hover:brightness-[0.98]'
            : 'border-partial/30 bg-partial-soft text-partial hover:brightness-[0.98]',
        )}
      >
        <span className={cn('size-2 rounded-full', published ? 'bg-attained' : 'bg-partial')} aria-hidden />
        {published ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
        {published ? t('Published to Students') : t('Private Draft — Click to Publish')}
      </button>

      <DialogRoot open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle className="m-0 text-base font-semibold">
            {published ? t('Return marks to private draft?') : t('Publish marks to students?')}
          </DialogTitle>
          <DialogDescription className="mt-2 mb-0 text-sm leading-6 text-muted">
            {published
              ? t('Students will no longer see results for {name}. Marks and the audit trail are kept.', { name: assessmentName })
              : t('Every enrolled student will see their own exercise-level results for {name}. Peer marks stay private.', { name: assessmentName })}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('Cancel')}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onToggle();
              }}
            >
              {published ? t('Unpublish') : t('Publish')}
            </Button>
          </div>
        </DialogContent>
      </DialogRoot>
    </>
  );
}
