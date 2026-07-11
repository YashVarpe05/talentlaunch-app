import type { InputHTMLAttributes, LabelHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const control = "w-full rounded-lg border border-ui bg-control px-3 text-sm text-foreground outline-none transition-[border-color,box-shadow,background-color] placeholder:text-subtle hover:border-ui-strong focus:border-brand/70 focus:ring-2 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-50";

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-xs font-medium text-muted", className)} {...props} />;
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, "h-9", className)} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(control, "h-9 pr-8", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, "min-h-24 resize-y py-2.5", className)} {...props} />;
}

export function FormField({ label, hint, error, children, className }: {
  label?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label && <Label>{label}</Label>}
      {children}
      {(error || hint) && <p className={cn("mt-1.5 text-xs", error ? "text-danger-light" : "text-subtle")}>{error ?? hint}</p>}
    </div>
  );
}
