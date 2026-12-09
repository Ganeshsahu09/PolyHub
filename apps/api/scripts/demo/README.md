# PolyHub Phase 7 demonstration data

The local dataset includes 10 Buyer logins, 5 Designer logins, 5 Printer Owner logins, and a service identity with no sign-in access for import audit records. It adds 28 original STL designs, 28 geometry-rendered PNG thumbnails, 28 test orders, and six verification requests. Sample people, businesses, addresses, courier references, inspections, and transactions are fictional. Demonstration accounts can order demonstration listings with demonstration printers through simulated payment.

## Model provenance

The PolyHub procedural demonstration collection is created by [generate_geometry.py](generate_geometry.py). The output manifest lists the creator, source, CC0 1.0 dedication, dimensions, closed-shell count and SHA-256 hashes for each STL and PNG. Attribution is optional. The generated designs and thumbnails can be reused under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). The manifest and this note apply to the generated design files. The sample designer royalty is part of the simulated marketplace quote.

The collection spans desk accessories, engineering prototypes, home decor, toys, electronics and education. The generator exports millimetre-scale STL, reloads the result, checks watertightness, consistent winding, positive volume and matching bounds, and renders each thumbnail from the mesh. Jointed toy parts require assembly and a fit check. Parts intended to attach to real hardware require a physical fit and load check.

## Printer profiles

The configured materials represent the demo operator's offered services. The specifications come from manufacturer documentation. Each sample service point represents a neighbourhood and is explicitly labelled as a demonstration location.

| Printer | FDM build volume in mm | Offered materials | Sample area | Specification |
| --- | --- | --- | --- | --- |
| Bambu Lab P1S | 256 × 256 × 256 | PLA, PETG, ABS, TPU | Lower Parel | [Bambu Lab P1S guide](https://cdn1.bambulab.com/documentation/quick-start-59b0cefdc0fc4/P1S/English%20version-Quick%20Start%20Guide%20for%20P1S.pdf#page=13) |
| Original Prusa MK4S | 250 × 210 × 220 | PLA, PETG, TPU | Chembur | [Prusa MK4S specifications](https://www.prusa3d.com/product/original-prusa-mk4s-kit/) and [Prusa TPU guide](https://help.prusa3d.com/article/prusament-tpu-95a-material-guide_899653?product=mk4) |
| Bambu Lab A1 | 256 × 256 × 256 | PLA, PETG, TPU | Thane West | [Bambu Lab A1 guide](https://cdn1.bambulab.com/documentation/quick-start-a75adcb1d5d5e/Quick%20Start%20Guide%20for%20A1.pdf#page=22) |
| Creality Ender-3 V3 KE | 220 × 220 × 240 | PLA, PETG, TPU | Vashi | [Creality equipment manual](https://cdn.creality.com/ow/official/8b3ce46c-754d-4a8c-b5c2-8003b9f5e374.pdf#page=24) |
| Bambu Lab A1 mini | 180 × 180 × 180 | PLA, PETG, TPU | Andheri West | [Bambu Lab A1 mini guide](https://cdn1.bambulab.com/documentation/quick-start-f507128172bdf/Quick%20start%20guide%20-%20A1%20mini-EN.pdf#page=14) |

The three eligible demo printers have documented rate cards and estimates. The Vashi request is pending, the Andheri profile has a revoked request, and the Chembur profile shows both a prior rejection and an approval. Demo decisions describe the scenario and available specifications. They convey no real business or equipment verification.

## Estimate and pricing assumptions

- Geometry estimates use the exported part dimensions and cross-sections at 0.20 mm layers, 20% infill, and 100% scale. The algorithm estimates two perimeter paths at a 0.42 mm line width, dense skins, and sparse support from overhangs beyond a 45-degree planning slope. It estimates duration using a 4.6 mm³/s reference throughput plus warm-up, travel and layer allowances. PLA, PETG, ABS and TPU use assumed densities of 1.24, 1.27, 1.04 and 1.21 g/cm³.
- Material prices are ₹950–₹990/kg for PLA, ₹1,100–₹1,140/kg for PETG, ₹1,050/kg for ABS, and ₹2,050–₹2,090/kg for TPU. The rates include a small workshop inventory allowance. Waste is 4.5% for PLA, PETG and TPU, and 7% for ABS. Indicative retail references include [PLA spools](https://robu.in/product-category/numakers-pla-filaments/), [PETG spools](https://robu.in/product-category/creality-petg-filaments/), and [ABS spools](https://robu.in/product-category/pro-range-abs/). Flexible TPU uses an illustrative premium rate.
- Electricity is a blended planning assumption of ₹10.20/kWh with average load estimates of 80–135 W. Billing varies by provider and tariff class. [MERC Mumbai tariff context](https://merc.gov.in/wp-content/uploads/2025/03/Press-Note_MYT-Order_BEST_English.pdf#page=1)
- Machine usage costs ₹42–₹62/hr and covers depreciation, maintenance and machine overhead. Active labour costs ₹185–₹240/hr and covers setup, post-processing, and inspection. Per-order delivery is ₹75–₹100. Model royalties are ₹15–₹69 per unit. These are sample operating assumptions.
- The importer preserves the configured commission. If the database has no policy, the importer initializes a 12% commission and records the change under its local service identity. The existing server-side quote engine applies the commission and stores the accepted breakdown. Simulated payments have zero actual payout and platform allocations.

Geometry estimates are unverified. Alternate layer heights, infill or scale require their own matching measurements. The files still require slicer review and physical qualification for commercial production.

## Local operation and credentials

Use the verified backup folder shown in the Phase 7 report. The CLI checks the backup checksum, restricts itself to the local PolyHub services and guarded restore database, and refuses production. The directory for credentials must already be restricted to your Windows account. It holds separate rehearsal and live login files outside the repository. Use an existing Admin account for Admin access.

Generate the files with the pinned Python dependencies from [requirements.txt](requirements.txt):

```powershell
python apps/api/scripts/demo/generate_geometry.py D:\polyhub\PolyHub-backups\phase-7-20261206\assets
```

From the PolyHub project root, after applying the verified migration:

```powershell
node apps/api/scripts/demo/import.cjs import --backup D:\polyhub\PolyHub-backups\phase-7-20261206
node apps/api/scripts/demo/import.cjs verify --backup D:\polyhub\PolyHub-backups\phase-7-20261206
```

A repeat import reuses the seed keys and existing credentials. Manual changes to the seed cohort may make inventory verification fail. The importer preserves existing credentials and recorded business data. Add `--rehearsal` to use the verified restore and a temporary RustFS bucket.

Cleanup removes the original demonstration cohort and its dependent rows and files. It requires explicit confirmation. If an additional order or mixed commercial relationship references seed records, cleanup refuses so that history is preserved.

```powershell
node apps/api/scripts/demo/import.cjs cleanup --backup D:\polyhub\PolyHub-backups\phase-7-20261206 --confirm phase7
```
