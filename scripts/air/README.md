# Industrial air pollution on the shared Austin H8 grid

The Austin Opportunity Index uses EPA's **Risk-Screening Environmental Indicators
(RSEI)** model to compare industrial air pollution across housing locations.
We use the air concentration field `ToxConc` to calculate the industrial air
burden score for each H3 resolution 8 hexagon (H8). EPA also supplies a field
called `Score`. It measures something different and plays no part in this calculation.

The [interactive map](https://aakarner.github.io/atx-opportunity-index/)
shows the results without running R. The [RSEI technical note](../../docs/rsei.md)
covers the grid construction, validation and earlier scoring alternatives.
For traffic pollution, see the separate [near-road traffic README](../aadt/README.md).

## Source data

We used the **2022 reporting year** from EPA's RSEI version **2.3.12**
[aggregated grid cell geographic microdata](https://gaftp.epa.gov/rsei/Current_Version/V2312_RY2022/Aggregated_Grid_Cell/).
We retrieved `aggmicro2022_2022.csv.gz` on October 14, 2026. The retrieval
date does not change the year the emissions represent.

Facilities report chemical releases to EPA's Toxics Release Inventory (TRI).
EPA [models how airborne releases disperse](https://www.epa.gov/rsei/risk-screening-environmental-indicators-rsei-methodology-0)
and estimates annual average concentrations at locations around the sources.
Each row summarizes the modeled concentrations in one **810 m × 810 m square**.
The coordinates locate the square. Facilities outside Austin can contribute
to the concentration in a square inside the city.

The [EPA data dictionary](https://www.epa.gov/rsei/rsei-data-dictionary-aggregated-grid-cell-geographic-microdata)
defines the fields in the national file.

| EPA field | Meaning and use |
| --- | --- |
| `GridCode`, `X`, `Y` | Grid and cell indices. We use grid 14 for the contiguous US and join the three values as `rsei_cell_id`. |
| `ToxConc` | EPA weights each chemical's modeled air concentration by its relative inhalation toxicity, then sums the contributions in the square. This is the input to the Austin score. |
| `Score`, `Pop` | EPA's risk-related score incorporates estimated dose, toxicity and population. We retain it and the population estimate for reference. |
| `CTConc`, `NCTConc` | Separate cancer and noncancer weightings. Adding them does not reproduce `ToxConc`. |
| `NumFacs`, `NumReleases`, `NumChems` | Counts of contributing facilities, releases and chemicals. The aggregate file does not identify them. |

Using `ToxConc` lets us identify a high burden even where few people
currently live. [EPA's interpretation guide](https://www.epa.gov/rsei/understanding-rsei-results)
explains why this measure excludes population. It supports relative comparisons.
It cannot establish personal exposure, total air pollution, health risk or
which nearby facility accounts for a high value.

## Spatial method

[R/rsei.R](../../R/rsei.R) constructs the EPA grid in NAD83 / Conus Albers
(EPSG:5070). We retain squares that intersect the [Austin boundary](../../docs/municipal-boundary.md)
or any full H8 hexagon. Changing the reporting geography preserves the original
810 m resolution.

- **Hexagons.** We average `ToxConc` across overlapping EPA squares, weighting
  each by its area inside the full hexagon, including portions outside the city.
  The result is `rsei_tox_conc`. We apply the score and flags to this mean.
- **Addresses.** The opportunity map shows the containing hexagon's score.
  The separate `site_profiles.csv` lookup returns the concentration of the
  EPA square containing the point. This can differ from the hexagon mean.
- **Tracts.** In `tract_components.csv`, we average EPA concentrations by area
  within the city portion of each tract. In the [combined burden results](../../docs/burdens.md#census-tract-estimates),
  we average hexagon **scores** using estimated residents in each tract overlap.
  Applying the scoring formula to the tract concentration will not generally
  reproduce the map's tract score.

[EPA omits squares with no modeled contribution](https://www.epa.gov/system/files/documents/2024-08/rsei-documentation-geographic-microdata-august-2024.pdf#page=12)
from the national file. Only after validating and scanning the entire file do
we treat an absent record as zero modeled contribution. An invalid concentration
in an existing record stops processing. Incomplete grid coverage leaves the
score unavailable. A zero value does not establish clean air.

## Adopted burden score, November 10, 2026

The [industrial air settings](../../config/burdens.yml) fix the high flag and
score cap at the 90th and 95th percentiles of the 1,029 original Austin hexagon
means. Each hexagon counted equally. These local screening thresholds remain
fixed across runs and carry no health-standard interpretation.

[R/industrial_air_burden.R](../../R/industrial_air_burden.R) calculates
`industrial_air_score = min(100, 100 × rsei_tox_conc / 622.73023119285699)`.
The flags use the **concentration** before the conversion to points.

| Concentration (`rsei_tox_conc`) | Status | Hexagons |
| --- | --- | ---: |
| Below 100 | Below review band | 695 |
| 100 to below 351.10409694733289 | Secondary review | 231 |
| 351.10409694733289 or higher | High burden | 103 |

For example, a concentration of 100 gives **16.06 points** and triggers
secondary review. The earlier map used 100 as its high cutoff. The current
`industrial_air_review_or_high` field preserves that broader screen.
Use `industrial_air_high` for the high flag and `industrial_air_review_band`
for secondary review alone.

Industrial air contributes one sixth of the [combined burden score](../../R/combined_burdens.R).
Only the high flag counts toward the two high components required for overall
high burden. Secondary review adds no points or high flags.

## Rebuild and outputs

Run from the repository root after [pipeline setup](../../PIPELINE.md).
Set `DAM_DATA_DIR` to the snapshot in [config/benefits.yml](../../config/benefits.yml)
for population summaries. [config/pipeline.yml](../../config/pipeline.yml)
specifies the EPA download and cache. The first run needs network access.

```sh
Rscript scripts/run_pipeline.R rsei_files industrial_air_burden_assets
Rscript scripts/air/report_industrial_burden.R
```

The pipeline writes local files under `output/components/`. Git excludes this
directory. The [map data](../../site/assets/combined-burdens.json) include
the concentration, score and flags under `primary`. Corresponding entries
in the `id` array identify the hexagons.

- `rsei_native_grid.csv`, `h8_components.csv` and `rsei_and_h8.gpkg` contain
  the EPA squares and hexagon measurements. Use `h3_id` to join hexagon files.
- In `industrial-air-burden/`, `scores.csv` and `industrial_air_burden.gpkg`
  contain the scores and flags. `metadata.json` records the source, checksum
  and scoring rules.
- `industrial-air-burden/review.html` shows the maps and counts. The report
  script also writes `industrial_air_map.png`, `industrial_air_map.pdf` and
  `summary.csv`. [compare_industrial.R](compare_industrial.R) reproduces the
  earlier policy comparison separately.

## Provenance and checks

The cached archive and its JSON sidecar live under `data/raw/epa_rsei/v2312/`.
The 2022 run scanned 10,144,122 national records and matched all 1,801 local
EPA squares. All 1,029 hexagons had complete coverage. The median score was
8.39 and 52 hexagons reached the 100-point cap.

```sh
Rscript tests/test_rsei.R
Rscript tests/test_industrial_air_burden.R
Rscript tests/test_industrial_air_burden_snapshot.R
```

The first two tests check the grid, area weights, missing values and exact
cutoffs. The snapshot test also requires the earlier comparison output.
If absent, run `Rscript scripts/air/compare_industrial.R` after building the
industrial air targets.
