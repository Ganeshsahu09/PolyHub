# PolyHub web app

The React/Vite frontend runs at `http://localhost:5174` by default. Start it from the workspace root with `npm run dev:web`. `VITE_API_URL` is optional and defaults to `http://localhost:4000`. Vite exposes public build-time variables to the browser. Keep credentials in the API environment.

## Public catalogue and previews

- `src/pages/LandingPage.jsx` and `src/pages/LandingPage.css` implement the approved black-and-teal landing page. Both `/` for guests and `/marketplace` use this page. Design, Manufacture and Deliver import three local WebP assets. The [asset notes](src/assets/landing/SOURCES.md) record their provenance and reuse terms.
- Explore Marketplace, How It Works, the role navigation and catalogue search link to real targets. The catalogue uses live API records. The design-price filter refers to the listing price. See checkout for the manufacturing quotation.
- Product detail routes and catalogue-card previews lazily mount `ModelViewer3D`. STL, GLB and OBJ are supported preview formats. A published catalogue preview uses a signed RustFS URL, while an owner’s draft preview requires authorization. The landing hero has no 3D renderer. An existing Vite size warning applies to the lazily loaded 3D dependency.

## Role routes and testing

Buyer `/buyer`, Designer `/designer`, Printer Owner `/printer` and Admin `/admin` are authenticated workspaces. The API validates permission even when someone navigates directly to a route. Use the [project walkthrough](../../README.md#demo-walkthrough) to rehearse one order across all four roles. Check both the original receipt and effective order total when a replacement quote is accepted.

Run `npm run lint --workspace apps/web` and `npm run build --workspace apps/web` from the root. For browser regression checks, verify the landing at mobile and desktop widths, search/focus, navigation, a product preview and the role workspaces. If Vite reports a missing image import, check that your working copy contains all three files in `src/assets/landing` and that their names match the imports exactly.
