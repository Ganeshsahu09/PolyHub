import React, { lazy, Suspense } from "react";
import { Box, PanelsTopLeft } from "lucide-react";
import { Routes, Route, Navigate, Link, NavLink, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "./context/useAuth";
import ProtectedRoute from "./components/ProtectedRoute";
import { enabledWorkspaces, signInDestination, workspaceContains } from "./lib/workspaces";
import PreviewProvider from "./components/model-preview/PreviewProvider";

const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const DiscoverDesigners = lazy(() => import("./pages/DiscoverDesigners"));
const DesignerProfile = lazy(() => import("./pages/DesignerProfile"));
const BuyerHome = lazy(() => import("./components/BuyerHome"));
const SearchResults = lazy(() => import("./components/SearchResults"));
const PolyHubModelDetail = lazy(() => import("./components/PolyHubModelDetail"));
const DesignerRepo = lazy(() => import("./components/DesignerRepo"));
const PrinterDashboard = lazy(() => import("./components/PrinterDashboard"));
const BuyerOrders = lazy(() => import("./pages/BuyerOrders"));
const Checkout = lazy(() => import("./pages/Checkout"));
const Payment = lazy(() => import("./pages/Payment"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const WorkspaceSelection = lazy(() => import("./pages/WorkspaceSelection"));

function BuyerDiscovery() {
  const navigate = useNavigate();
  return <BuyerHome onSearchSubmit={(query) => navigate("/buyer/search?q=" + encodeURIComponent(query))} />;
}

function BuyerSearch() {
  const [params] = useSearchParams();
  const query = params.get("q") || "";
  return <SearchResults key={query} initialQuery={query} />;
}

function ModelPage({ mode = "public" }) {
  const { modelId } = useParams();
  return <PolyHubModelDetail key={mode + modelId} modelId={modelId} mode={mode} />;
}

function TopNav() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  if (!user) return null;
  const workspaces = enabledWorkspaces(user);
  const active = workspaces.find(workspace => workspaceContains(workspace, pathname)) ?? (workspaces.length === 1 ? workspaces[0] : null);
  const links = active ? [[active.label, active.path]] : [];
  if (active?.role === "BUYER") links.push(["My Orders", "/buyer/orders"]);
  links.push(["Catalogue", "/marketplace"], ["Discover Designers", "/discover"]);
  return <header className="site-header">
    <div className="site-width flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <Link to="/" className="flex shrink-0 items-center gap-2 font-semibold text-zinc-100">
        <Box size={18} className="text-teal-300" aria-hidden="true" /> PolyHub
      </Link>
      <div className="ml-auto flex flex-wrap items-center gap-2 sm:order-3">
        {user.isDemo && <span className="rounded border border-amber-300/30 px-2 py-1 text-xs text-amber-200">Demo account</span>}
        {!user.isDemo && !user.emailVerified && <Link to="/verify-email" className="button-secondary text-xs">Verify email</Link>}
        {!user.roles.includes("ADMIN") && (!user.isDemo || workspaces.length > 1) &&
          <Link to="/workspaces" className="button-secondary shrink-0 text-xs">
            <PanelsTopLeft size={15} aria-hidden="true" /> {workspaces.length > 1 ? "Switch Workspace" : "Workspaces"}
          </Link>}
        <button type="button" className="button-secondary text-xs" onClick={() => { logout(); window.location.replace("/"); }}>Log out</button>
      </div>
      <nav aria-label="PolyHub workspaces" className="order-3 flex w-full items-center gap-1 overflow-x-auto sm:order-2 sm:w-auto sm:flex-1">
        {links.map(([label, path]) => <NavLink key={path} to={path} end={path === "/buyer"}
          className={({isActive}) => "nav-link " + (isActive ? "nav-link-active" : "")}>{label}</NavLink>)}
      </nav>
    </div>
  </header>;
}

function RootRedirect() {
  const { user } = useAuth();
  if (!user) return <LandingPage />;
  return <Navigate to={signInDestination(user)} replace />;
}

function NotFound() {
  return <main className="site-width py-20 text-zinc-100">
    <h1 className="text-3xl font-semibold">This page is unavailable</h1>
    <Link to="/" className="button-primary mt-5 inline-flex">Return to PolyHub</Link>
  </main>;
}

function secure(role, page) {
  return <ProtectedRoute requireRole={role}>{page}</ProtectedRoute>;
}

export default function App() {
  const { user } = useAuth();
  return <PreviewProvider key={user?.id ?? "public"}><div className="min-h-screen">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <TopNav />
    <div id="main-content" tabIndex={-1}>
      <Suspense fallback={<p role="status" className="site-width py-12 text-sm text-zinc-300">Loading PolyHub…</p>}>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/marketplace" element={<LandingPage />} />
          <Route path="/models/:modelId" element={<ModelPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<ResetPassword />} />
          <Route path="/workspaces" element={secure(null, <WorkspaceSelection />)} />
          <Route path="/buyer" element={secure("BUYER", <BuyerDiscovery />)} />
          <Route path="/buyer/search" element={secure("BUYER", <BuyerSearch />)} />
          <Route path="/buyer/model/:modelId" element={secure(null, <ModelPage mode="buyer" />)} />
          <Route path="/buyer/checkout/:modelId" element={secure("BUYER", <Checkout />)} />
          <Route path="/buyer/payment/:orderId" element={secure("BUYER", <Payment />)} />
          <Route path="/buyer/orders" element={secure("BUYER", <BuyerOrders />)} />
          <Route path="/designer" element={secure("DESIGNER", <DesignerRepo />)} />
          <Route path="/designer/model/:modelId" element={secure("DESIGNER", <ModelPage mode="designer" />)} />
          <Route path="/printer" element={secure("PRINTER_OWNER", <PrinterDashboard />)} />
          <Route path="/discover" element={<DiscoverDesigners />} />
          <Route path="/designers/:id" element={<DesignerProfile />} />
          <Route path="/admin" element={secure("ADMIN", <AdminDashboard />)} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </div>
  </div></PreviewProvider>;
}
