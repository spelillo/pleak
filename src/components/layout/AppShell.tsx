import { useEffect, useRef, type ReactNode } from "react";
import { useLocation } from "wouter";
import { TopNav } from "@/components/nav/TopNav";
import { BottomNav } from "@/components/nav/BottomNav";

/**
 * On phones the shell is exactly one screen tall: the page content scrolls
 * inside its own container and the tab bar is an ordinary row docked under
 * it. The document itself never scrolls, so iOS Safari's toolbar never
 * collapses mid-scroll and the tab bar can't drift, bounce or ride up with
 * the page. On wider screens the document scrolls as usual.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const scrollerRef = useRef<HTMLDivElement>(null);

  // A new tab starts at the top, as it would with document scrolling.
  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [location]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-page md:block md:h-auto md:min-h-svh md:overflow-visible">
      <TopNav />
      <div
        ref={scrollerRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:overflow-visible"
      >
        <main className="mx-auto max-w-3xl px-4 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] md:px-6 md:pb-16 md:pt-10">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
