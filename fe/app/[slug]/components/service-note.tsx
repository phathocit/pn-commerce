import { ShieldCheck } from "lucide-react";

export function ServiceNote({
  icon: Icon,
  label,
}: {
  icon: typeof ShieldCheck;
  label: string;
}) {
  return (
    <div className="flex items-center gap-1.5 bg-slate-50 p-2 font-bold text-slate-700 lg:p-1.5">
      <Icon className="h-4 w-4 shrink-0 text-[#3f594a]" />
      <span>{label}</span>
    </div>
  );
}
