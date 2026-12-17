# Environmental and safety burdens: current scope

The combined burden score requires five components. Heat contributes one third.
Industrial air, near-road traffic, fatal and serious-injury crashes, and
sidewalk gaps on major streets each contribute one sixth. A missing component withholds
the score. Crashes and sidewalk gaps use the same observation windows and are scored and
mapped individually.

Overall high burden requires **at least two high components**, independent
of the weighted score. The classification rule was adopted November 15, 2026.
Each primary component warning remains visible regardless of the average or
overall classification. At least two known high components plus missing data is
labeled high/incomplete. Fewer than two known high components plus missing data
is incomplete, not unflagged. Complete assessments with zero or one high component
are labeled below the overall high-burden threshold, not free of component warnings.
Secondary industrial review and limited heat observations remain separate badges
and do not count toward the two-component threshold.
The public map uses half-mile street windows and the 50% traffic flag.
The data export retains the quarter-mile and 25% alternatives for analysis.
Of the 1,029 half-mile windows, 874 have a complete score. Overall high burden applies to 185 hexagons, including one with an incomplete score. Another 690 have complete scores below the overall threshold, and 154 have incomplete assessments with fewer than two known high components. At least one component is high in 551 hexagons.

### Census tract estimates

Tracts use the same population weights as combined benefits. Each hexagon contributes its estimated residents multiplied by the share of its full area inside the city-clipped tract. Each component mean uses hexagons with that component observed. The combined mean uses hexagons with all five scores. The map reports the resident share covered by each mean and the tract area with known population weights. A zero denominator gives an unavailable estimate.

High-burden shares count residents in hexagons already classified as high and divide by all represented residents with known weights. A hexagon with two known high components counts as high even if its combined score is missing. The unknown classification share is reported separately. A tract with no classifiable resident weight has an unavailable high-burden share. Both street radii and both traffic-flag thresholds follow these rules.

The public JSON includes both radii under `tracts`. The pipeline also writes `tract_primary.csv` and `tract_sensitivity.csv` in `output/components/combined-burdens/`. Each row has the tract GEOID in `id`. Fields ending in `_pct` are percentages of represented residents. Area coverage fields are fractions of the clipped tract area.

Implementation: `R/combined_burdens.R`, `combined_burden_assets` target,
`site/assets/combined-burdens.json`, and `site/combined-burdens.mjs`. The browser
recomputes every assessment and checks its agreement with the R export before
drawing the map. Run `Rscript tests/test_combined_burdens.R` and
`node tests/test_combined_burdens.mjs`. Rebuild with
`Rscript scripts/run_pipeline.R combined_burden_assets`, or use
`Rscript scripts/build_combined_burdens.R` to rebuild just the combined export
from existing component analyses (their policies must match current configuration).
The version 5 export stores the five component scores and their weights directly. `overall_high` and `high_component_count`
describe the adopted classification, while `any_high` retains its individual-warning
meaning. `counts.high` counts overall high classifications; `counts.any_component_high`
counts cells with at least one warning. Both street radii and both traffic-flag
settings apply the same two-component rule. The quarter-mile setting identifies
163 overall high cells; the 25% traffic flag identifies 218 at half mile and 198
at quarter mile. Sensitivities change classification but not score weights.
The combined map count and profile badge use the overall rule.
Dashed orange outlines on the combined-score map also require at least two high
components, including known overall high burden with an incomplete score.
Individual component maps retain their own high-component outlines, and profiles
retain all individual warnings.

Tree canopy is protective context rather than
an additional independent heat burden. Noise has not been adopted separately.

## Crashes and sidewalk gaps on major streets

Both components use straight-line circles around each H3 center, clipped to Austin. The adopted radius is half a mile and the sensitivity radius is a quarter mile.

**Sidewalk gaps on major streets** measures the percentage of major-street length without a mapped sidewalk or parallel path, counting each side separately. Eligible streets include collectors, arterials and public service roads. A mile with a sidewalk along only one side has one of two frontage miles served and scores 50. Local residential streets are outside the denominator. The component is high at 50 or above. The map profile reports served and unserved percentages and the underlying frontage miles. The measure describes infrastructure along major roads. It does not estimate walking activity or the comfort of walking on a local street.

| City-clipped radius | Scored | High sidewalk gap burden | No eligible major street | Coverage unknown |
|---|---:|---:|---:|---:|
| Half mile | 874 | 358 | 125 | 30 |
| Quarter mile | 731 | 297 | 271 | 27 |

Coverage is unknown when a window has eligible frontage, no pedestrian inventory linework and no matched facility. Where the inventory is present, zero matched frontage gives a score of 100. Raw served and eligible lengths are available at both radii. [Source and geometry methods](../scripts/pedestrian/README.md)

**Crash density** counts unique fatal or suspected serious-injury crashes across all road users in 2020–2024, per year per observed square mile. The score is `min(100, 100 × annual_KSI_density / 6.1118601065110614)`. The high flag starts at 4.2772765182635766. These are the frozen 95th and 90th percentiles across the original 1,029 half-mile origins (unweighted R type-7 quantiles). Both radii use the same anchors.

## Adopted heat scoring, November 10, 2026

Use the validated reconstructed **relative heat percentile** as the 0–100 burden
score and flag **score >=90**. Keep scores with **fewer than eight eligible dates**
and show a separate limited-observation flag. An eligible date observes at least
half the hex's land area. An origin with no eligible observations is unavailable.
Hot-pixel share remains context and carries no additional score weight. The
reference is pinned; filtering thin observations never reranks the remaining cells.

All 1,029 origins are scored; 103 are high heat and 257 have limited observations,
including 21 that have both flags. High-heat cells contain 14.70% of known estimated
residents and 15.73% of known estimated children. See [the heat workflow](heat.md)
for the validation, pinned inputs and reproducible scoring/report commands.
The report is `output/components/heat-burden/review.html`.

## Adopted industrial-air scoring, November 10, 2026

The user adopted the linear score capped at 100 at ToxConc **622.73023119285699**,
the high-burden flag at **351.10409694733289**, and a separate secondary review
band **100 <= ToxConc <351.10409694733289**. Exact anchors are frozen in
`config/burdens.yml`. The review band does not trigger the high-burden flag or add
score points. Missing data or incomplete grid coverage remain unavailable.

All 1,029 origins are scored. There are 103 high-burden hexes (3.87% of known
estimated residents), 231 secondary-review hexes (26.91%), and 695 below the review
band. The median score is 8.39. `industrial_air_burden_assets` builds per-origin
scores/flags, GIS exports and provenance. The report is
`output/components/industrial-air-burden/review.html`; see [the RSEI workflow](rsei.md)
for reproduction and tests.

## Adopted near-road traffic score, November 10, 2026

Score the percentage of full hex area within **300 m** of roads carrying
**more than 50,000 vehicles/day** directly from 0–100. The primary high-burden
flag is **overlap >=50%**; **>=25%** is a broader flag sensitivity, with no change
to the underlying score. Nearest-road distance remains context only and is
measured from the canonical hex center. An address-specific distance is not
inferred from it. Missing overlaps remain unavailable and measured zeros remain
zero; neither zero nor falling below a flag establishes clean air.

All 1,029 origins are scored, including 717 with no qualifying corridor overlap.
There are 123 primary flags (12.17% of known estimated residents) and 201 flags
under the sensitivity (21.97%), adding 78 origins. The source observation year
for individual AADT values is unspecified; the November 2026 extraction date
is not an observation year. These are proximity screening parameters, not health
standards or pollutant concentrations.

`traffic_burden_assets` successfully builds scores/flags, distance context,
GIS exports and metadata. The report is
`output/components/near-road-traffic/review.html`; see
[the traffic workflow](../scripts/aadt/README.md) for reproduction and tests.

## Historical overall weight comparison, November 10, 2026

The user requested a comparison of equal thirds by broad theme (heat 1/3, street
safety 1/3, industrial air 1/6, traffic 1/6) against equal quarters across the four
domains. The equal-theme preset was adopted. Both require every weighted domain;
missing data do not cause weights to be redistributed. Component high-burden
flags, industrial-air secondary review and heat observation flags remain fixed.

Reproduce with `Rscript scripts/air/compare_burden_weights.R`, then run
`Rscript tests/test_burden_weight_review.R`. Candidate weights are isolated in
`config/burden-weight-review.yml`. The report and all per-origin scores, rank
changes, contribution tables, maps and source hashes are under
`output/components/burden-weight-review/`.
