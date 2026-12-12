import type { ReactNode } from "react";
import { formatPhoneForDisplay } from "@/lib/whatsapp/phone-utils";
import { cn } from "@/lib/utils";

/**
 * Isolate a span so RTL layout cannot reorder its characters.
 * Use for phone numbers, emails, URLs, and code tokens.
 */
export function LtrText({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <bdi dir="ltr" className={cn("inline-block", className)}>
      {children}
    </bdi>
  );
}

export function PhoneNumber({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  return <LtrText className={className}>{formatPhoneForDisplay(value)}</LtrText>;
}
