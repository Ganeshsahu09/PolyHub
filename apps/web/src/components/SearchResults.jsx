import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { useLiveModels } from "../hooks/useCatalog";
import CatalogueBrowser from "./CatalogueBrowser";

export default function SearchResults({ initialQuery = "" }) {
  const catalogue = useLiveModels();
  return <main>
    <div className="site-width pt-6">
      <Link to="/buyer" className="button-secondary"><ArrowLeft size={16} aria-hidden="true" /> Back to Buyer</Link>
    </div>
    <CatalogueBrowser {...catalogue} buyer allowLayouts initialQuery={initialQuery} />
  </main>;
}
