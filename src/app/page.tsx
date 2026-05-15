import RolePicker from "./RolePicker";

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-semibold text-slate-900">
            Stripe Support Copilot
          </h1>
          <p className="text-sm text-slate-600 mt-2">
            Sign in to continue. Choose how you&apos;ll use the app today.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-6">
          <RolePicker />
        </div>

        <p className="text-xs text-slate-600 text-center mt-6">
          Prototype build — role selection is hardcoded, no real authentication.
        </p>
      </div>
    </main>
  );
}
