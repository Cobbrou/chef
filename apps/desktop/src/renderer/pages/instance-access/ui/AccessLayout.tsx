import type { ReactNode } from "react";

import chefLogo from "../../../../../assets/chef.svg";

export function AccessLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-svh flex-col items-center justify-center bg-muted/50 px-6 py-12 outline-none"
    >
      <div data-title-bar className="fixed inset-x-0 top-0 h-10" />
      <div className="flex w-full max-w-sm flex-col gap-8">
        <header className="flex flex-col items-center gap-4 text-center">
          <img src={chefLogo} alt="" className="size-10" />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-xl font-semibold tracking-tight text-balance">{title}</h1>
            <p className="text-sm text-pretty text-muted-foreground">{description}</p>
          </div>
        </header>
        {children}
        {footer && <footer className="text-center text-sm text-muted-foreground">{footer}</footer>}
      </div>
    </main>
  );
}
