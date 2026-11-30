# Zoning & Land Values

The Map Explorer opens the zoning panel with **Zoning & Land Values**. Search for a property, barangay, street or subdivision, or select the site on the map. Search suggestions for approximate addresses navigate the map. Select the site on the map or open a listing to check mapped zoning. Listing asking prices and rents appear alongside official reference rows. The valuation class, vicinity and frontage must come from the relevant land or valuation records.

Brokers open **Check zoning & land value** in the listing editor’s Location & Boundary step. **Attach for city review** saves the selected published row as part of the listing submission. City reviewers can inspect it under Listings. A newer schedule may replace the original, and the listing keeps the original source, rate and locator for review.

## Install or upgrade

Set up the existing application schema first. Run the migration with the deployment’s database configuration. Apply it on new installations that use `setup.sql` or `schema.sql` directly and on existing deployments that disable automatic migration.

```powershell
C:\xampp\php\php.exe database/migrate-zoning-land-values.php --dry-run
C:\xampp\php\php.exe database/migrate-zoning-land-values.php --apply
```

Local automatic migration also applies the schema. The migration creates empty tables, links listings to immutable reference rows and is safe to rerun. Use MariaDB or MySQL with GeoJSON spatial functions available. Run the feature checks on a development database account allowed to create and drop a disposable schema.

## Import and publish

1. Open **City overview → Zoning & Land Value Sources**. CICTO can stage and verify all types and publish. City Assessor accounts can stage and verify valuation packages.
2. For the included BIR workbook extraction, use **Create BIR draft and preview**. For another approved source, upload a UTF-8 JSON package. For zoning, you can upload the GeoJSON separately alongside the JSON metadata and rules. [Official files, evidence still needed and BIR extraction instructions](zoning-land-values-official-sources.md)
3. Review the preview, source links, coverage, conditions and validation findings. Compare the package against the issuing office’s records. Correct blocking errors in the package and upload the corrected version. Review warnings with the issuing office and leave unresolved valuation coverage as `possible_only`.
4. Confirm source review, then select **Verify source**. An authorized CICTO account can publish the verified version. The app records the identity and timestamp of each action. The applicable published version changes on its effective date in Manila. Existing listing attachments resolve to their original published source.

## Package fields

All packages carry `kind` (`bir`, `smv`, or `zoning`), `issuer`, `document`, `version`, `effectiveDate` (`YYYY-MM-DD`) and an HTTPS `sourceUrl`. Use `sourceChecksumSha256` and `sourceNotes` to preserve the original-file checksum and source interpretation. Set `replacesDatasetId` to the latest published version of the same type when replacing it. City staff can copy the ID from the source list.

| Package | Required source details |
| --- | --- |
| BIR or City Assessor `smv` | `rows` with `city`, `barangay`, `street`, `vicinity`, `classCode`, positive `rate`, original `unit`, `worksheet` or table identifier, and physical `row` number. Preserve blank source address cells. Use `effectiveStreet` and `effectiveVicinity` for documented continuation. Optional `matchBarangay`, `matchStreet`, `matchVicinity`, `matchClassCode`, and `matchFrontage` support verified normalized matching. |
| City Assessor `smv` | Include `certificationReference`, `replacesReference` and the supported effective date. Use `certificationUrl` and `sourceNotes` for certification and publication evidence. Use `replacesBirDatasetId` when the certified documents establish that this SMV replaces the applicable BIR schedule. |
| Zoning | Include `certificationReference`, original `sourceCrs`, and an approved `geojson` FeatureCollection of Polygon or MultiPolygon features. Each feature supplies `districtCode`, `districtName`, `category`, `ordinance`, `provision`, and `isOverlay` where applicable. Store the official category, such as `Commercial`, `Industrial`, or `Agricultural`. Set `overlayCoverageConfirmed` to `true` after CPDO confirms the operative overlays. |
| Zoning rules | Include `rules`, each with `districtCode`, `activityCode`, applicable `ordinance` and `provision`, `status` (`permitted`, `conditional`, or `prohibited`) and any `conditions` as a string array. Existing activity codes reuse the listing zoning catalog. Supply `activityLabel` for a new ordinance activity code. |

When the issuing office provides a shapefile, preserve the original `.prj` and related files. Reproject it to WGS 84 longitude/latitude with an explicit, documented source CRS, then map the attributed ordinance fields into the GeoJSON names above. For example, with the CRS read from the source `.prj`, run `ogr2ogr -f GeoJSON -t_srs EPSG:4326 -lco RFC7946=YES zoning.geojson approved-zoning.shp`. Record the original CRS in `sourceCrs`. Have the office confirm the geometry, overlay and district mapping before verification.

Each valuation row has a `coverageType` of `barangay`, `street`, `segment`, `frontage`, or `possible_only`. Use the matching fields only when the source supports that coverage. A lookup needs a barangay and valuation class plus the appropriate street, segment or frontage to return an exact match. Competing rows are possible references. The included workbook rows remain `possible_only` until exact coverage can be established. Use `unitCode` (`m2`, `ha`, `linear_m`, or `other`) to document ambiguous source abbreviations. Area rates support a per-hectare display at 10,000 m² per hectare. Linear rates retain their own units.

## Verification

```powershell
C:\xampp\php\php.exe tests/zoning-land-values.test.php
C:\xampp\php\php.exe tests/zoning-intake-logic.test.php
C:\xampp\php\php.exe tests/locus-v3-pipeline.test.php
node tests/property-map-navigation.test.cjs
node tests/cao-report-export.test.cjs
```

The feature integration test uses a randomly named local schema, checks the official workbook and exercises the publication, spatial lookup and broker attachment flows. It removes the test schema when finished.
