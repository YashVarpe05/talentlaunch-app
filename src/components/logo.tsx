import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-brand-light text-sm font-bold text-white">
        TL
      </span>
      <span className="text-[15px] font-medium tracking-tight">Talent Launch</span>
    </Link>
  );
}
