"use client";

import { type ReactNode, useState } from "react";
import { cn } from "../../lib/cn";

type Tab = {
  id: string;
  label: ReactNode;
  content: ReactNode;
};

type TabsProps = {
  tabs: readonly Tab[];
  defaultTabId?: string;
  className?: string;
};

export function Tabs({ tabs, defaultTabId, className }: TabsProps) {
  const initial = defaultTabId ?? tabs[0]?.id;
  const [activeId, setActiveId] = useState(initial);

  return (
    <div className={cn("w-full", className)}>
      <div role="tablist" className="flex gap-1 border-b border-ink-200">
        {tabs.map((t) => {
          const isActive = t.id === activeId;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveId(t.id)}
              className={cn(
                "px-3 py-2 text-sm transition-colors -mb-px border-b-2",
                isActive
                  ? "border-ink-700 text-ink-800"
                  : "border-transparent text-ink-500 hover:text-ink-700",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div className="pt-3">
        {tabs.map((t) => (
          <div
            key={t.id}
            role="tabpanel"
            hidden={t.id !== activeId}
            aria-hidden={t.id !== activeId}
          >
            {t.content}
          </div>
        ))}
      </div>
    </div>
  );
}
