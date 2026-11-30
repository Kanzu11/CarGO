"use client";

import type { LucideIcon } from "lucide-react";
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./Icon";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

export interface SelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<SelectOption<T>>;
  label: string;
  icon?: LucideIcon;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Custom iPhone Liquid Glass dropdown menu replacing harsh OS native pickers
 * with a crisp frosted popover synced smoothly on mobile and desktop.
 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
  icon,
  size = "md",
  className,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activeOption = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <div ref={containerRef} className={cn("relative inline-flex items-center", className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "liquid-glass-pill flex w-full items-center justify-between gap-1.5 rounded-xl font-medium text-ink transition-colors hover:bg-white/85",
          size === "sm" ? "h-8 px-2.5 text-[12px] sm:text-[13px]" : "h-10 px-3 text-[13px] sm:text-[14px]",
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {icon && <Icon icon={icon} size={13} className="shrink-0 text-live" />}
          <span className="truncate">{activeOption?.label ?? ""}</span>
        </span>
        <Icon
          icon={ChevronDown}
          size={13}
          className={cn("shrink-0 text-muted transition-transform duration-150", open && "rotate-180")}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="liquid-glass-strong absolute left-0 top-[calc(100%+6px)] z-50 min-w-[172px] animate-toast-in rounded-2xl p-1.5"
        >
          {options.map((option) => {
            const active = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors",
                  active
                    ? "bg-brand/10 font-semibold text-ink"
                    : "font-medium text-ink hover:bg-black/5",
                )}
              >
                <span className="truncate">{option.label}</span>
                {active && <Icon icon={Check} size={14} className="shrink-0 text-live" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
