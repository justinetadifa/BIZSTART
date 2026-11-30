# Official sources for Zoning & Land Values

Source review dated 30 November 2026. See the [import and publication workflow](zoning-land-values.md) for the app migration, upload, review and publication steps.

| Source | Verified or prepared | Still needed for public use |
| --- | --- | --- |
| BIR zonal valuation | The official RDO No. 3 workbook was downloaded and inspected. The [city-only import package](../data/official-sources/bir-rdo3-do-045-2019-san-fernando-la-union.json) contains 1,542 rate rows for 59 barangays. [BIR Zonal Values directory](https://www.bir.gov.ph/zonal-values?label=Zonal+Values&to=zonal-values&type=PAGE) · [Official RDO No. 3 ZIP](https://bir-cdn.bir.gov.ph/local/pdf/RDO%20No.%203%20-%20San%20Fernando%20City%20La%20Union_copy_copy_copy_copy_copy_copy.zip) | A city reviewer checks whether a certified schedule has superseded this source, previews the prepared package, and publishes it if applicable. Exact matches also require confirmation of parcel coverage, frontage or vicinity, and BIR valuation class where relevant. |
| CPDO zoning and use rules | The City’s disclosure folder has the signed Ordinance 2018-06 and City Resolution 17-196. Archive copies of parcel amendments 2020-21 and 2025-16 were also inspected. [City Full Disclosure Policy](https://www.sanfernandocity.gov.ph/full-disclosure-policy/) · [Ordinance 2018-06](https://drive.google.com/file/d/1Chn0R8_MaMiQPNM9UIKCePQJ8c8OmYcm/view) · [Resolution 17-196](https://drive.google.com/file/d/1TSZBq6bEdSQrP2735MFZLFSkAHIwvxPm/view) · [Ordinance 2020-21](https://archives.sanfernandocity.gov.ph/upload/20210531D6ACAFUWW6FMOJEIK85U142958PM.pdf) · [Ordinance 2025-16](https://archives.sanfernandocity.gov.ph/upload/20260305YLL3UF2JB63LJ5SNXUR7121425PM.pdf) | Request the operative ordinance with certified amendments and effectivity evidence, authenticated base zoning and overlay geometry with CRS metadata, and the official parcel crosswalk for parcel-specific amendments. [CPDO official documents service](https://cc.sanfernandocity.gov.ph/2024/05/23/provisiong-of-copies-of-official-documents/) · [CPDO zoning certification service](https://cc.sanfernandocity.gov.ph/2024/05/23/issuance-of-zoning-certifications-for-other-purposes/) |
| City Assessor Schedule of Market Values | The City Assessor’s official service directory and the national SMV certification and effectivity process were verified. [City Assessor Citizens’ Charter](https://cc.sanfernandocity.gov.ph/oca/) · [BLGF MC 001-2025, IRR sections 30–35](https://blgf.gov.ph/wp-content/uploads/2025/03/BLGF-MC-No.-001.2025-IRR-of-RA-No.-12001-or-the-RPVARA-Reform-Act-6-Jan-2025-Approved-3.pdf) | Obtain the city-specific certified SMV with rate tables and coverage rules, the certification, proof of publication and effectivity, and confirmation of each schedule it replaces. |

## BIR workbook extraction

In the directory, select Revenue Region 1, then RDO No. 3, San Fernando City, La Union, and Department Order 045-2019. The ZIP contains `RDO No. 3 - San Fernando City, La Union.xls`. The original order in the workbook is dated 12 June 2019. `NOTICE!C10` records the 3rd Revision for San Fernando City as effective 2 August 2019.

- ZIP SHA-256 `5d0ebd37edf9e352f1ed75917f8064d5db7d585132ac32f8490d6cf9658395e4`
- Workbook SHA-256 `bb6a3d75aba6c3f05bb132fd16c988b688fdb0721600f15af6334add67403fc4`

The exact worksheet name is `Sheet 8 (DO 045-19) `, including its trailing space. Rows 17149–19237 are the city section, with repeated La Union and San Fernando City headings. Only positive numeric values in column H, the 3rd Revision in pesos per square meter, enter the package. Barangay names preserve workbook spelling and spacing. The workbook name `BARANGAY III  POBLACION` also has a separate lookup alias, `Barangay III`. The original A/B cells remain in `street` and `vicinity`, and continuation context is recorded separately in `effectiveStreet` and `effectiveVicinity` for search and display. Classes preserve the original markers. A double asterisk can be searched using the underlying class code because the workbook uses it to indicate a new classification.

The package uses `possible_only` for all rows because the workbook gives descriptive coverage. Exact parcel-level matching needs the details and evidence specified by the schedule. For example, in Barangay I on National Road / Quezon Avenue, the Selwyn–Ma-Cho Temple segment has one value at `H17160` for class `**CR` (₱30,112/m²) and another at `H17161` for class `**RR` (₱26,207/m²). The worksheet’s guidelines begin at row 19239 and cover missing class values, predominant uses, condominium titles, priority development areas, and other valuation considerations. [Official workbook ZIP](https://bir-cdn.bir.gov.ph/local/pdf/RDO%20No.%203%20-%20San%20Fernando%20City%20La%20Union_copy_copy_copy_copy_copy_copy.zip)

- Eight deleted entries have blank final-rate cells at rows 17156–17158, 17174, 17190–17191, 17199 and 17216. The Pao Sur A2 row 18649 also has a blank final rate. All nine are excluded.
- Row 17252 has a numeric final rate but its class carries the deletion mark defined in the Barangay IV footnote at row 17260. It is excluded.
- In Dallangayan Oeste, row 18005 has a final rate and a single asterisk without a corresponding footnote in that section. Sevilla row 19095 has a literal backtick in the street cell. Both remain possible references with notes for BIR confirmation. Eight groups with similar coverage and class and differing rates also remain candidates with notes.

To reproduce the package, download and unzip the official workbook. Download the [SheetJS 0.20.3 standalone reader](https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js) for the offline extraction step. Its SHA-256 is `cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41`. The app runs without this reader.

```powershell
node scripts/extract-bir-rdo3-do-045-2019.cjs `
  'C:\path\RDO No. 3 - San Fernando City, La Union.xls' `
  'C:\path\bir-rdo3-do-045-2019-san-fernando-la-union.json' `
  'C:\path\xlsx.full.min.js'
```

The extractor checks the workbook hash, city headings, effective date, column H unit header and record counts. It prints `Extracted 1542 candidate rows across 59 barangays.` Upload the existing or reproduced JSON as a draft using the city workspace.

## City zoning source confirmation

The disclosure page labels its link 2023–2028. The linked Resolution 17-196, passed 12 July 2017, refers to the 2015–2025 plan. Ordinance 2018-06 was enacted 20 June 2018 and approved 29 June 2018, and page 2 refers to the 2015–2024 plan. The online Volume IV folder lists raster JPGs. The city’s Executive Order 41-2026 concerns continued work on updating the CLUP and ordinance. These records leave the current ordinance, amendment chain and authenticated machine-readable boundaries to be confirmed with CPDO before publication. [City Full Disclosure Policy](https://www.sanfernandocity.gov.ph/full-disclosure-policy/) · [Volume IV folder](https://drive.google.com/drive/mobile/folders/1vAJpcynbNU8lyST_DMEjRZAKx7ancp7U) · [City Executive Orders](https://www.sanfernandocity.gov.ph/executive-order/) · [CPDO Citizens’ Charter](https://cc.sanfernandocity.gov.ph/cpdo/)

## City Assessor source confirmation

The November 2026 provincial report describes training in preparation for SMV updates. Confirmation of the operative city schedule and applicable predecessors remains with the city Assessor. For a new SMV covered by RA 12001, record the Secretary of Finance certification, publication and effectivity evidence and which earlier city SMV or BIR schedule it replaces. [Provincial report](https://launion.gov.ph/pglu-capacitates-lu-assessors-for-stronger-rpvara-property-valuation-management/) · [Office of the City Assessor](https://cc.sanfernandocity.gov.ph/oca/) · [RA 12001, sections 16, 29 and 31](https://elibrary.judiciary.gov.ph/thebookshelf/showdocs/2/97502)
