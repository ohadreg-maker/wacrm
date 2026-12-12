import { describe, expect, it } from "vitest";

import { sidebarAsideClass } from "./sidebar-classes";

describe("sidebarAsideClass", () => {
  it("does not leave an unscoped RTL translate that overrides the desktop reset", () => {
    const closed = sidebarAsideClass(false);
    const classes = closed.split(/\s+/);
    // Built at runtime so the source scanner does not emit the bare
    // variant. Tailwind sorts that variant after `lg:` utilities, so it
    // wins on desktop and slides the in-flow sidebar away.
    const bareRtlOffscreen = ["rtl", "translate-x-full"].join(":");
    const mobileRtlOffscreen = ["max-lg", bareRtlOffscreen].join(":");

    expect(classes).not.toContain(bareRtlOffscreen);
    expect(classes).toContain("max-lg:-translate-x-full");
    expect(classes).toContain(mobileRtlOffscreen);
    expect(classes).toContain("lg:static");
    expect(classes).toContain("lg:translate-none");
    expect(classes).toContain("start-0");
    expect(classes).not.toContain("left-0");
    expect(classes).not.toContain("right-0");
  });

  it("keeps the open drawer on screen at every breakpoint", () => {
    const open = sidebarAsideClass(true);

    expect(open).toContain("translate-x-0");
    expect(open).not.toContain("translate-x-full");
    expect(open).toContain("lg:static");
    expect(open).toContain("lg:translate-none");
  });
});
