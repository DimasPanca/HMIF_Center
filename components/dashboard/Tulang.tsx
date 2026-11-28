import { cn } from '@/lib/utils';

/** Balok kerangka pemuatan: bentuknya ditentukan pemanggil supaya sama dengan isi aslinya. */
export function Tulang({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block animate-pulse rounded-md bg-muted motion-reduce:animate-none',
        className,
      )}
    />
  );
}
