import React from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: Array<string | undefined | null | false>) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  type = "button",
  ...props
}: ButtonProps) {
  const variants = {
    primary: "bg-[#0071E3] text-white hover:bg-[#0062C4] border border-transparent",
    secondary: "bg-[#FFFFFF] text-[#1D1D1F] border border-[#D2D2D7] hover:bg-[#F5F5F7]",
    danger: "bg-[#D92D20] text-white hover:bg-[#B42318] border border-transparent",
    ghost: "bg-transparent text-[#1D1D1F] hover:bg-[#E5E5EA]/60 border border-transparent",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs rounded-md",
    md: "h-9 px-4 text-sm rounded-lg",
    lg: "h-11 px-5 text-sm rounded-lg",
  };

  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] disabled:opacity-50 disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const inputId = id ?? props.name;
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-medium text-[#1D1D1F]">
            {label}
          </label>
        )}
        <input
          id={inputId}
          ref={ref}
          className={cn(
            "h-9 w-full rounded-lg border border-[#D2D2D7] bg-[#FFFFFF] px-3 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73] focus:border-[#0071E3] focus:outline-none focus:ring-1 focus:ring-[#0071E3] disabled:bg-[#F5F5F7]",
            error && "border-[#D92D20] focus:border-[#D92D20] focus:ring-[#D92D20]",
            className,
          )}
          {...props}
        />
        {error && <span className="text-xs text-[#D92D20]">{error}</span>}
      </div>
    );
  },
);
Input.displayName = "Input";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[#D2D2D7] bg-[#FFFFFF] p-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

export type BadgeTone = "neutral" | "blue" | "red" | "green" | "amber" | "dark";

export function StatusBadge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  const tones: Record<BadgeTone, string> = {
    neutral: "bg-[#EFEFF4] text-[#1D1D1F] border-[#D2D2D7]",
    blue: "bg-[#EAF3FC] text-[#0071E3] border-[#B6D7F9]",
    red: "bg-[#FEF3F2] text-[#D92D20] border-[#FECDCA]",
    green: "bg-[#ECFDF3] text-[#248A3D] border-[#ABEFC6]",
    amber: "bg-[#FEF9EC] text-[#B7791F] border-[#FDE68A]",
    dark: "bg-[#111318] text-[#F5F5F7] border-[#111318]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
