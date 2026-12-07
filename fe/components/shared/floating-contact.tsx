"use client";

import { usePathname } from "next/navigation";
import { CustomerChat } from "@/features/chat/components/customer-chat";

export function FloatingContact() {
  const pathname = usePathname();

  return (
    <div className="fixed bottom-[5.5rem] right-3 z-[70] flex flex-col items-end gap-2.5 sm:right-5 sm:gap-3">
      <div>
        <CustomerChat showCallout={!pathname.startsWith("/lap-rap-pc")} />
      </div>
    </div>
  );
}
