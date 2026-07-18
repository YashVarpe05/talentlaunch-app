import type { ComponentPropsWithRef, LabelHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const control = "w-full rounded-lg border border-ui bg-control px-3 text-sm text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.02)] outline-none transition-[border-color,box-shadow,background-color] max-sm:min-h-11 placeholder:text-subtle hover:border-ui-strong hover:bg-surface focus:border-brand/70 focus:bg-control focus:ring-2 focus:ring-brand/20 aria-invalid:border-danger/60 aria-invalid:ring-2 aria-invalid:ring-danger/15 disabled:cursor-not-allowed disabled:opacity-50";

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-xs font-medium text-muted", className)} {...props} />;
}

export function Input({ className, ...props }: ComponentPropsWithRef<"input">) {
  return <input className={cn(control, "h-10", className)} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(control, "h-10 pr-8", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, "min-h-24 py-2.5 leading-6", className)} {...props} />;
}

export function FormField({ label, help, error, required = false, children, className }: {
  label: ReactNode;
  help?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block", className)} data-invalid={error ? "true" : undefined}>
      <span className="mb-1.5 block text-xs font-medium text-muted">
        {label}
        {required && <span className="ml-1 text-danger-light" aria-hidden="true">*</span>}
      </span>
      {children}
      {error ? <span className="mt-1.5 block text-xs leading-5 text-danger-light" role="alert">{error}</span> : help ? <span className="mt-1.5 block text-xs leading-5 text-subtle">{help}</span> : null}
    </label>
  );
}
