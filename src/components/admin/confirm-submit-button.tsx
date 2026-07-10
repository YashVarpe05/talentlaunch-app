"use client";

type ConfirmSubmitButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  children: React.ReactNode;
  message: string;
};

export function ConfirmSubmitButton({ children, message, ...buttonProps }: ConfirmSubmitButtonProps) {
  return (
    <button
      {...buttonProps}
      onClick={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
