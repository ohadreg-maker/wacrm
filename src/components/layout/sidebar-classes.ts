import { cn } from "@/lib/utils";

/**
 * Classes for the dashboard navigation `<aside>`.
 *
 * The drawer is anchored with `start-0` (left in LTR, right in RTL) and
 * only slides off-canvas below `lg`. The RTL off-screen class has to stay
 * inside `max-lg:`. Tailwind v4 emits an unscoped `rtl:` variant *after*
 * the `@media (width >= 64rem)` block, so it overrides `lg:translate-x-0`
 * on desktop. The sidebar is `lg:static` (in flow, width reserved) but
 * painted a full width past the inline-start edge, and `overflow-hidden`
 * on the shell clips it. Mobile kept working because that same rule is
 * what hides the drawer there — the bug only shows up at `lg+`.
 *
 * Do not mention the bare rtl translate utility in source: Tailwind scans
 * comments and strings, and generating that rule puts it back in the
 * cascade after every `lg:` translate reset.
 */
export function sidebarAsideClass(open: boolean): string {
  return cn(
    "fixed inset-y-0 start-0 z-40 flex h-full w-64 flex-col border-e border-border bg-card",
    "transition-transform duration-200 ease-out will-change-transform",
    open
      ? "translate-x-0"
      : "max-lg:-translate-x-full max-lg:rtl:translate-x-full",
    "lg:static lg:z-0 lg:w-60 lg:translate-none lg:transition-none",
  );
}
