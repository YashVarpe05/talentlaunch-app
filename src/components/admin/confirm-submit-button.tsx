"use client";

import { useRef, useState } from "react";
import { ConfirmationDialog } from "@/components/ui/dialog";

type ConfirmSubmitButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  children: React.ReactNode;
  message: string;
};

export function ConfirmSubmitButton({ children, message, ...buttonProps }: ConfirmSubmitButtonProps) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  return (
    <>
      <button
        {...buttonProps}
        type="button"
        onClick={(event) => {
          formRef.current = event.currentTarget.form;
          setOpen(true);
        }}
      >
        {children}
      </button>
      <ConfirmationDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          formRef.current?.requestSubmit();
        }}
        title="Confirm admin action"
        description={message}
        confirmLabel="Continue"
      />
    </>
  );
}
