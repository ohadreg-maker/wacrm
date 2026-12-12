"use client"

import * as React from "react"
import { Switch as SwitchPrimitive } from "@base-ui/react/switch"

import { cn } from "@/lib/utils"

// Root: primary token when checked (responds to the active color theme),
// slate when unchecked.
function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "data-[checked]:bg-primary data-[unchecked]:bg-muted",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          // Margin on the inline-start edge, not `translate-x`. The thumb
          // already sits on the start side, which is the right under
          // `dir="rtl"`; a physical translate pushes it off the track.
          "pointer-events-none block h-4 w-4 shrink-0 rounded-full bg-card shadow-sm ring-0 transition-[margin-inline-start] duration-200",
          "data-[checked]:ms-4",
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
