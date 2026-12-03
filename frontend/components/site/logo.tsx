import Image from "next/image";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Image
        src="/logo/logo.webp"
        alt=""
        width={32}
        height={32}
        loading="eager"
        className="size-8 shrink-0 object-contain"
      />
      <span className="text-[15px] font-semibold tracking-tight">KiranaPro</span>
    </span>
  );
}
