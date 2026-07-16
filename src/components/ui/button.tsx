import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

const variants: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-brand text-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] hover:bg-brand-strong",
  secondary: "border-ui bg-surface-raised text-foreground hover:border-ui-strong hover:bg-surface-hover",
  ghost: "border-transparent bg-transparent text-muted hover:bg-surface-hover hover:text-foreground",
  danger: "border-danger/35 bg-danger/10 text-danger-light hover:bg-danger/18",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 px-3 text-xs",
  md: "h-9 gap-2 px-4 text-sm",
  lg: "h-11 gap-2 px-5 text-sm",
  icon: "h-9 w-9 justify-center p-0",
};

export function buttonStyles({
  variant = "secondary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-lg border font-medium transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45",
    variants[variant],
    sizes[size],
    className,
  );
}

export function Button({
  variant,
  size,
  className,
  type = "button",
  pending = false,
  pendingLabel,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pending?: boolean;
  pendingLabel?: ReactNode;
}) {
  return (
    <button
      type={type}
      className={buttonStyles({ variant, size, className })}
      aria-busy={pending || undefined}
      disabled={disabled || pending}
      {...props}
    >
      {pending ? (
        <>
          <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border border-current/30 border-t-current motion-reduce:animate-none" aria-hidden="true" />
          {pendingLabel ?? children}
        </>
      ) : children}
    </button>
  );
}
