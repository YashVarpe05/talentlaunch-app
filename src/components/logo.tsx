import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex min-h-11 items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)]">
        TL
      </span>
      <span className="text-[15px] font-medium tracking-tight">Talent Launch</span>
    </Link>
  );
}
