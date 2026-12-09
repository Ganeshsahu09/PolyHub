import { formatINR } from "./formatINR";
import legacyRenders from "../assets/catalog/manifest.json";

export const legacyCatalogAssets = legacyRenders;

const dimension = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
export function modelBounds(model) {
  const measured = [model.boundingBoxX, model.boundingBoxY, model.boundingBoxZ];
  if (measured.every(size => Number.isFinite(size) && size > 0)) {
    return { value: measured.map(size => dimension.format(size)).join(" × ") + " mm", label: "Model dimensions" };
  }
  const fallback = legacyRenders[model.id]?.bounds;
  if (fallback) {
    return { value: fallback.map(size => dimension.format(size)).join(" × ") + " units", label: "File bounds" };
  }
  return null;
}

export function listingPrice(model) {
  if (model.priceBase != null && Number(model.priceBase) === 0) return "Free design";
  return formatINR(model.priceBase);
}

const seedDescriptionNote = " Original model by PolyHub procedural demonstration collection. CC0 1.0 Universal. Geometry estimates are unverified, and all demonstration orders are simulated.";
export function modelLicenseLabel(model) {
  return model.demoKey || model.provenance?.license === "CC0-1.0" ? "CC0 1.0 Universal"
    : model.licenseType?.replaceAll("_", " ").toLowerCase() || "Unavailable";
}

export function listingDescription(model) {
  const description = model.description?.trim();
  if (!description) return "Description unavailable.";
  const procedural = model.demoKey || model.provenance?.source === "polyhub-phase7-procedural";
  return procedural && description.endsWith(seedDescriptionNote) ? description.slice(0, -seedDescriptionNote.length) : description;
}
