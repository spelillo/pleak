import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";
import { springSnappy } from "@/lib/motion";
import { isItemActive, navItems } from "./nav-items";

function isTextField(el: Element | null) {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || (el as HTMLElement).isContentEditable) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !["button", "checkbox", "radio", "range", "submit", "reset", "file", "color"].includes(el.type);
}

/**
 * While a text field has focus the on-screen keyboard is up; on some
 * phones that pushes a bottom bar up over the content. Step out of the way.
 */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const update = () => setOpen(isTextField(document.activeElement));
    // On focusout, activeElement is still the old field; check next tick.
    const onFocusOut = () => setTimeout(update, 0);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  return open;
}

/**
 * A tab bar docked to the bottom edge of the screen. It is a normal row
 * at the end of the app shell (not floating over the page), so content
 * never scrolls underneath it and it never moves.
 */
export function BottomNav() {
  const [location] = useLocation();
  const reduceMotion = useReducedMotion();
  const keyboardOpen = useKeyboardOpen();

  return (
    <nav
      className={cn(
        "relative z-50 shrink-0 border-t border-hairline bg-canvas pb-[env(safe-area-inset-bottom)] md:hidden",
        keyboardOpen && "hidden",
      )}
      aria-label="Primary"
    >
      <div className="mx-auto flex max-w-md px-2 pt-1">
        {navItems.map((item) => {
          const isActive = isItemActive(item.path, location);
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              href={item.path}
              className={cn(
                "relative flex h-14 flex-1 select-none flex-col items-center justify-center gap-0.5 rounded-lg text-[0.6875rem] font-semibold transition-[color,transform] duration-100 active:scale-95",
                isActive ? "text-brand-blue" : "text-muted",
              )}
              aria-current={isActive ? "page" : undefined}
            >
              {isActive && (
                <motion.span
                  layoutId="tab-highlight"
                  className="absolute inset-x-3 inset-y-1 rounded-lg bg-brand-blue/10"
                  transition={reduceMotion ? { duration: 0 } : springSnappy}
                />
              )}
              <Icon size={24} weight={isActive ? "fill" : "regular"} className="relative" />
              <span className="label-tracked relative">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
