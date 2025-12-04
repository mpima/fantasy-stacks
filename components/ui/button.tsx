"use client";

import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import clsx from "clsx";
import type { ButtonHTMLAttributes, ReactNode } from "react";

const buttonStyles = cva(
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-tight transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-accent",
  {
    variants: {
      intent: {
        primary: "bg-accent text-accent-foreground shadow-[0_22px_60px_-32px_rgba(34,211,238,0.75)] hover:bg-cyan-300",
        secondary: "border border-soft bg-surface-soft text-foreground hover:border-accent-soft hover:text-accent",
        ghost: "text-muted-foreground hover:text-foreground",
        outline: "border border-soft bg-transparent text-foreground hover:border-accent hover:text-accent",
      },
      size: {
        sm: "px-4 py-2 text-xs",
        md: "px-5 py-2.5 text-sm",
        lg: "px-6 py-3 text-base",
        pill: "px-4 py-1.5 text-[11px] uppercase tracking-[0.28em]",
      },
      block: {
        true: "w-full",
      },
      subtle: {
        true: "hover:-translate-y-0.5",
      },
      disabled: {
        true: "pointer-events-none opacity-60",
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
    return (
      <Link
        href={href}
        className={clsx(composed, className, loading ? "pointer-events-none opacity-60" : undefined)}
        aria-disabled={disabled || loading}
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
