import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function BentoCard({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-slate-200 bg-white p-5 shadow-sm",
        className,
      )}
    >
      {title && (
        <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          {title}
        </h4>
      )}
      {children}
    </section>
  );
}