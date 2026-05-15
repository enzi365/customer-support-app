import Link from "next/link";
import type { Role, User } from "@/lib/db";

const ROLE_LABEL: Record<Role, string> = {
  customer: "Customer",
  agent: "Support agent",
  admin: "Team admin",
};

export default function AppHeader({ user }: { user: User }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="max-w-5xl mx-auto px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-base font-semibold text-slate-900">
            Stripe Support Copilot
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-slate-600">{user.name}</span>
          <span className="inline-flex items-center rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-medium text-white">
            {ROLE_LABEL[user.role]}
          </span>
          <Link
            href="/"
            className="text-sm text-slate-600 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600 rounded"
          >
            Switch role
          </Link>
        </div>
      </div>
    </header>
  );
}
