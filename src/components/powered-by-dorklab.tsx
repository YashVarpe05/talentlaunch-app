import Image from "next/image";

type PoweredByDorkLabProps = {
  align?: "start" | "center";
  className?: string;
  compact?: boolean;
};

export function PoweredByDorkLab({
  align = "start",
  className = "",
  compact = false,
}: PoweredByDorkLabProps) {
  const alignment = align === "center" ? "items-center text-center" : "items-start";

  return (
    <div className={`flex flex-col ${alignment} ${className}`}>
      <span className="text-[10px] font-medium uppercase text-subtle">
        Powered by
      </span>
      <span className={`mt-2 inline-flex rounded-md bg-white shadow-[0_12px_30px_rgba(0,0,0,0.18)] ring-1 ring-white/15 ${compact ? "px-2 py-1.5" : "px-3 py-2"}`}>
        <Image
          src="/dorklab-logo.png"
          alt="DorkLab"
          width={150}
          height={54}
          sizes={compact ? "96px" : "160px"}
          className={`h-auto ${compact ? "w-24" : "w-36 sm:w-40"}`}
        />
      </span>
    </div>
  );
}
