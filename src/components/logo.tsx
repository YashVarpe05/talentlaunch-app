import Link from "next/link";

export function Logo({ href = "/", variant = "tile" }: { href?: string; variant?: "tile" | "signal" }) {
  if (variant === "signal") {
    return <Link href={href} className="flex min-h-11 items-center gap-2.5" aria-label="Talent Launch home">
      <span className="h-2 w-2 rounded-full bg-brand shadow-[0_0_12px_rgb(91_155_230/0.65)]" aria-hidden="true" />
      <span className="font-brand whitespace-nowrap text-[13px] font-semibold uppercase text-foreground">Talent Launch</span>
    </Link>;
  }
  return (
    <Link href={href} className="flex min-h-11 items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)]">
        TL
      </span>
      <span className="font-brand text-[15px] font-medium tracking-tight">Talent Launch</span>
    </Link>
  );
}
