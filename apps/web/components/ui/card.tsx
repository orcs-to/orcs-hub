import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  title?: ReactNode;
  actions?: ReactNode;
};

export function Card({ title, actions, className, children, ...rest }: CardProps) {
  return (
    <section className={cn("panel", className)} {...rest}>
      {(title || actions) && (
        <header className="panel-header flex items-center justify-between">
          <span>{title}</span>
          {actions ? <span className="flex items-center gap-2">{actions}</span> : null}
        </header>
      )}
      <div className="panel-body">{children}</div>
    </section>
  );
}
