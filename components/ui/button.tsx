import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2Icon } from 'lucide-react';
import { Slot } from 'radix-ui';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md border leading-5 font-medium tabular-nums outline-none transition-[background-color,border-color,color,box-shadow,filter,opacity] duration-fast ease-out focus-visible:border-[var(--border-focus)] focus-visible:ring-3 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-base)] disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      variant: {
        primary:
          'border-transparent bg-[var(--primary)] text-[var(--primary-text)] hover:bg-[var(--primary-hover)] active:bg-[var(--primary-active)] disabled:hover:bg-[var(--primary)] dark:text-inverse',
        secondary:
          'border-[var(--border-control)] bg-panel text-primary hover:bg-subtle active:bg-muted disabled:hover:bg-panel',
        // Garis tipis seperti tombol `outline` shadcn: untuk kendali pelengkap (filter, tampilan,
        // ikon di samping aksi utama) yang tidak boleh sekuat tombol sekunder.
        outline:
          'border-default bg-panel text-primary hover:bg-subtle active:bg-muted disabled:hover:bg-panel',
        ghost:
          'border-transparent bg-transparent text-secondary hover:bg-muted hover:text-primary active:bg-inset disabled:hover:bg-transparent disabled:hover:text-secondary',
        danger:
          'border-transparent bg-[var(--danger)] text-[var(--primary-text)] hover:brightness-[0.92] active:brightness-[0.86] disabled:hover:brightness-100 dark:text-inverse',
      },
      size: {
        default: 'h-[34px] px-[14px] text-[14px]',
        sm: 'h-8 px-3 text-[13px]',
        icon: 'size-[34px] px-0',
        'icon-sm': 'size-8 px-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  },
);

type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;
type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>['size']>;

type ButtonProps = React.ComponentProps<'button'> & {
  /** Render anak (mis. `<Link>`) dengan gaya tombol, seperti `asChild` shadcn. */
  asChild?: boolean;
  loading?: boolean;
  size?: ButtonSize;
  variant?: ButtonVariant;
};

/**
 * Checklist komponen DESIGN_SYSTEM §15.3 (15 butir):
 * 1. [x] Seluruh warna menggunakan token semantik; tidak ada nilai hex langsung.
 * 2. [x] Token dan varian `dark` mendukung light serta dark mode.
 * 3. [x] Kontras AA dijaga; mode gelap primary/danger memakai `--text-inverse`.
 * 4. [x] Elemen `<button>` native dapat dioperasikan penuh dengan keyboard.
 * 5. [x] Focus-visible memakai border dan ring 3 px dari `--border-focus`.
 * 6. [x] State default, hover, active, focus, disabled, dan loading tersedia.
 * 7. [N/A] Tombol tidak menampilkan koleksi sehingga tidak memerlukan empty state.
 * 8. [N/A] Loading adalah state aksi singkat; skeleton data tidak relevan.
 * 9. [x] Transisi properti spesifik berdurasi 120 ms.
 * 10. [x] `prefers-reduced-motion` menonaktifkan transisi.
 * 11. [x] Tanpa lebar tetap sehingga tetap responsif sampai viewport 375 px.
 * 12. [x] Semantik native, disabled, dan `aria-busy` tersedia bagi screen reader.
 * 13. [x] Teks loading menggunakan Bahasa Indonesia: “Memproses…”.
 * 14. [x] Angka di dalam tombol menggunakan `tabular-nums`.
 * 15. [N/A] Tombol tidak memformat tanggal atau Rupiah.
 *
 * ADR-065: `size` (default, sm, icon, icon-sm), varian `outline`, dan `asChild` ditambahkan supaya
 * komponen shadcn (sidebar, sheet, kalender) memakai tombol yang sama.
 */
function Button({
  asChild = false,
  className,
  variant = 'primary',
  size = 'default',
  loading = false,
  disabled,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  const kelas = cn(buttonVariants({ variant, size, className }));

  if (asChild) {
    return (
      <Slot.Root
        {...props}
        data-slot="button"
        data-variant={variant}
        data-size={size}
        aria-disabled={disabled || loading || undefined}
        className={kelas}
      >
        {children}
      </Slot.Root>
    );
  }

  return (
    <button
      {...props}
      type={type}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-loading={loading ? '' : undefined}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={kelas}
    >
      {loading ? (
        size === 'icon' || size === 'icon-sm' ? (
          // Tombol ikon terlalu sempit untuk teks: putaran saja, teksnya untuk pembaca layar.
          <>
            <Loader2Icon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
            <span className="sr-only" aria-live="polite">
              Memproses…
            </span>
          </>
        ) : (
          <span aria-live="polite">Memproses…</span>
        )
      ) : (
        children
      )}
    </button>
  );
}

export { Button, buttonVariants };
export type { ButtonProps, ButtonSize, ButtonVariant };
