"use client";

import { useState } from "react";

type RoleChoice = {
  role: "customer" | "agent" | "admin";
  title: string;
  description: string;
};

const CHOICES: RoleChoice[] = [
  {
    role: "customer",
    title: "I'm a customer",
    description: "Ask questions about Stripe webhooks",
  },
  {
    role: "agent",
    title: "I'm a support agent",
    description: "Resolve escalated tickets and write team answers",
  },
  {
    role: "admin",
    title: "I'm a team admin",
    description: "Review deflection rate, knowledge gaps, and low-rated answers",
  },
];

export default function RolePicker() {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(role: RoleChoice["role"]) {
    setPending(role);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok || !data.redirect) {
        throw new Error(data.error ?? "Login failed");
      }
      window.location.href = data.redirect;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Login failed");
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {CHOICES.map((c) => {
        const busy = pending === c.role;
        return (
          <button
            key={c.role}
            type="button"
            onClick={() => pick(c.role)}
            disabled={pending !== null}
            className="group w-full text-left rounded-lg border border-slate-200 bg-white px-5 py-4 transition hover:border-indigo-600 hover:bg-indigo-50/40 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-base font-semibold text-slate-900">
                  {c.title}
                </div>
                <div className="text-sm text-slate-600 mt-0.5">
                  {c.description}
                </div>
              </div>
              <span className="text-indigo-600 text-sm font-medium opacity-0 group-hover:opacity-100 transition">
                {busy ? "Signing in…" : "Continue →"}
              </span>
            </div>
          </button>
        );
      })}
      {error && (
        <div className="text-sm text-red-600 mt-2" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
