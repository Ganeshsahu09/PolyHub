import { ArrowLeft, Box } from "lucide-react";
import { Link } from "react-router-dom";

export default function AccountSecurityCard({ icon: Icon, title, description, children }) {
  return <main className="min-h-[80vh] bg-[radial-gradient(ellipse_at_top,#123735,transparent_65%)] px-4 py-10 sm:py-16">
    <div className="mx-auto max-w-md">
      <Link to="/" className="mb-5 inline-flex items-center gap-2 font-semibold"><Box className="text-teal-300" size={22} /> PolyHub</Link>
      <section className="space-y-5 rounded-2xl border border-teal-950 bg-zinc-950/90 p-6 shadow-xl sm:p-8">
        <div className="inline-flex rounded-xl bg-teal-950/75 p-3 text-teal-300"><Icon size={26} aria-hidden="true" /></div>
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          <p className="text-sm leading-relaxed text-zinc-300">{description}</p>
        </header>
        {children}
        <Link to="/login" className="inline-flex items-center gap-2 text-sm font-medium text-teal-300 hover:underline"><ArrowLeft size={16} /> Sign in</Link>
      </section>
    </div>
  </main>;
}
