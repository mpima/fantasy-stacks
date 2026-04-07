"use client";

import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import clsx from "clsx";
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";

const buttonStyles = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium tracking-tight transition-[transform,box-shadow,background-color,border-color,color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/35 focus-visible:ring-offset-1 focus-visible:ring-offset-background active:translate-y-0",
  {
    variants: {
      intent: {
        primary:
          "border border-transparent bg-foreground text-white shadow-[0_1px_1px_rgba(16,24,40,0.06),0_10px_20px_-14px_rgba(16,24,40,0.55)] hover:-translate-y-px hover:bg-slate-900 hover:shadow-[0_1px_1px_rgba(16,24,40,0.06),0_14px_24px_-12px_rgba(16,24,40,0.58)]",
        secondary:
          "border border-soft bg-surface text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.78)] hover:-translate-y-px hover:border-strong hover:bg-surface-soft hover:shadow-[0_1px_1px_rgba(16,24,40,0.03),0_8px_18px_-14px_rgba(16,24,40,0.42)]",
        ghost: "text-muted-foreground hover:bg-surface-soft hover:text-foreground",
        outline:
          "border border-soft bg-transparent text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.72)] hover:-translate-y-px hover:border-strong hover:bg-surface-soft hover:shadow-[0_1px_1px_rgba(16,24,40,0.03),0_8px_16px_-14px_rgba(16,24,40,0.35)]",
      },
      size: {
        sm: "px-3.5 py-2 text-sm",
        md: "px-4 py-2.5 text-sm",
        lg: "px-5 py-3 text-sm",
        pill: "px-3.5 py-1.5 text-xs uppercase tracking-[0.08em]",
      },
      block: {
        true: "w-full",
      },
      subtle: {
        true: "",
      },
      disabled: {
        true: "pointer-events-none opacity-60 shadow-none",
      },
    },
    defaultVariants: {
      intent: "primary",
      size: "md",
      subtle: true,
    },
  }
);

type ButtonBaseProps = {
  href?: string;
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  loading?: boolean;
} & VariantProps<typeof buttonStyles>;

type ButtonProps = ButtonBaseProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled" | "className"> & {
    className?: string;
  };

export function Button({
  intent,
  size,
  block,
  subtle,
  disabled,
  href,
  icon,
  trailingIcon,
  loading,
  className,
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const composed = buttonStyles({ intent, size, block, subtle, disabled: disabled || loading });

  const content = (
    <span className="flex items-center justify-center gap-2">
      {loading ? (
        <span className="inline-flex h-4 w-4 items-center justify-center">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
        </span>
      ) : (
        icon ?? null
      )}
      <span>{loading ? "Loading" : children}</span>
      {trailingIcon ?? null}
    </span>
  );

  if (href) {
    const isUnavailable = Boolean(disabled || loading);
    return (
      <Link
        href={href}
        className={clsx(composed, className, isUnavailable ? "pointer-events-none opacity-60" : undefined)}
        aria-disabled={isUnavailable}
        aria-busy={loading}
        tabIndex={isUnavailable ? -1 : undefined}
        onClick={isUnavailable ? (event: MouseEvent<HTMLAnchorElement>) => event.preventDefault() : undefined}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type={type}
      className={clsx(composed, className)}
      disabled={disabled || loading}
      aria-busy={loading}
      {...rest}
    >
      {content}
    </button>
  );
}
