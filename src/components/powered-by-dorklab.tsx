import Image from "next/image";

type PoweredByDorkLabProps = {
  align?: "start" | "center";
  className?: string;
};

export function PoweredByDorkLab({
  align = "start",
  className = "",
}: PoweredByDorkLabProps) {
  const alignment = align === "center" ? "items-center text-center" : "items-start";

  return (
    <div className={`flex flex-col ${alignment} ${className}`}>
      <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-foreground/45">
        Powered by
      </span>
      <span className="mt-2 inline-flex rounded-lg bg-white px-3 py-2 shadow-[0_12px_30px_rgba(0,0,0,0.18)] ring-1 ring-white/15">
        <Image
          src="/dorklab-logo.png"
          alt="DorkLab"
          width={150}
          height={54}
          loading="eager"
          className="h-auto w-36 sm:w-40"
        />
      </span>
    </div>
  );
}
