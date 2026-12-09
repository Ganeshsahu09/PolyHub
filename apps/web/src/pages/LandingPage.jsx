import { ArrowRight, Box, CirclePlay, Database, Printer, Search, ShieldCheck, Truck, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { useLiveModels } from "../hooks/useCatalog";
import CatalogueBrowser from "../components/CatalogueBrowser";
import HomeWorkflow from "../components/home-workflow/HomeWorkflow";
import "./LandingPage.css";

const features = [
  { title: "Verified Printers", description: "Trusted and approved printer owners", icon: ShieldCheck },
  { title: "Transparent Pricing", description: "Clear manufacturing and delivery costs in INR", icon: Database },
  { title: "Order Tracking", description: "Track your print from start to delivery", icon: Truck },
];

const roles = [
  { id: "for-buyers", title: "For Buyers", description: "Find ready-to-print models, compare quotes and get your product made.", icon: Users },
  { id: "for-designers", title: "For Designers", description: "Upload your 3D models, set royalties and earn from your creations.", icon: Box },
  { id: "for-printers", title: "For Printer Owners", description: "List your 3D printers, set rates, receive jobs and grow your manufacturing business.", icon: Printer },
];

export default function LandingPage() {
  const catalogue = useLiveModels();
  const { user } = useAuth();

  return <div className="market-landing">
    {!user && <header className="market-header">
      <div className="market-shell market-header-inner">
        <Link to="/" className="market-brand inline-flex items-center gap-2.5 font-bold tracking-tight">
          <Box aria-hidden="true" /> PolyHub
        </Link>
        <nav aria-label="Public navigation" className="market-nav">
          <a href="#home" aria-current="page">Home</a>
          <a href="#products">Catalogue</a>
          <a href="#how-it-works">How It Works</a>
          <a href="#for-designers">For Designers</a>
          <a href="#for-printers">For Printers</a>
        </nav>
        <div className="market-header-actions flex items-center justify-end gap-2 sm:gap-3">
          <a href="#market-model-search" className="market-search" aria-label="Search catalogue"><Search aria-hidden="true" /></a>
          <Link to="/login" className="button-secondary market-secondary">Sign in</Link>
          <Link to="/register" className="button-primary market-primary">Create account</Link>
        </div>
      </div>
    </header>}

    <main id="home">
      <div className="market-shell">
        <section className="market-hero" aria-labelledby="market-headline">
          <div className="market-hero-copy">
            <p className="market-eyebrow">3D Printing Marketplace</p>
            <h1 id="market-headline" className="market-headline">From Digital Design to <span>Physical Reality.</span></h1>
            <p className="market-intro">Discover 3D models, get manufacturing quotes, connect with verified printers, and bring your ideas to life.</p>
            <div className="market-hero-actions flex flex-wrap gap-3 sm:gap-4">
              <a href="#products" className="button-primary market-primary"><Box size={21} aria-hidden="true" /> Explore Marketplace <ArrowRight size={19} aria-hidden="true" /></a>
              <a href="#how-it-works" className="button-secondary market-secondary"><CirclePlay size={22} aria-hidden="true" /> How It Works</a>
            </div>
          </div>

          <HomeWorkflow />
        </section>

        <ul className="market-features" aria-label="Marketplace features">
          {features.map(({ title, description, icon: Icon }) => <li key={title}>
            <Icon aria-hidden="true" />
            <div><h2>{title}</h2><p>{description}</p></div>
          </li>)}
        </ul>

        <section id="how-it-works" className="market-how" aria-labelledby="market-how-heading">
          <div className="text-center">
            <p className="market-eyebrow">How PolyHub Works</p>
            <h2 id="market-how-heading" className="market-how-heading">A Simple Flow for Everyone</h2>
          </div>
          <div className="market-roles grid gap-4 md:grid-cols-3">
            {roles.map(({ id, title, description, icon: Icon }) => <article key={id} id={id} className="market-role">
              <div className="market-role-icon"><Icon aria-hidden="true" /></div>
              <div><h3>{title}</h3><p>{description}</p></div>
            </article>)}
          </div>
        </section>
      </div>
      <CatalogueBrowser {...catalogue} searchId="market-model-search" />
    </main>

    <footer className="border-t border-teal-950 py-6 text-sm text-zinc-400">
      <div className="market-shell flex flex-wrap justify-between gap-2"><span>PolyHub</span><a href="#products" className="hover:text-teal-200">Return to catalogue</a></div>
    </footer>
  </div>;
}
