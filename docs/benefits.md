# Destination benefits for affordable housing siting

The [December 16, 2026 DAM snapshot](https://github.com/mdh-rahman/destination-accessibility-measure/blob/68a9278053b6e2779c39722327f96dc5ef651030/docs/december-2026-handover.md) supplies 73 morning accessibility series for 13,189 H3 resolution 8 origins. The input target verifies SHA-256 hashes against the team manifest and checks its source commit, units, status, record keys and completeness. Of the 1,029 origins in the opportunity map, 887 have the DAM full-purpose Austin flag. All 1,029 match the metro results. The opportunity map uses its pinned full- and limited-purpose boundary and exact H8 IDs.

## Rebuild and review

Set `DAM_DATA_DIR` to the synced dated snapshot. From the repository root run:

```sh
Rscript scripts/run_pipeline.R review_report web_mockup_data
python3 -m http.server 8765 --bind 127.0.0.1 --directory site
```

Open the local map at http://127.0.0.1:8765 and the review in `output/components/benefits/review.html`. That directory contains a two-layer GeoPackage, the source measure dictionary, scores at three example addresses, population comparisons and sensitivity tables. See `config/benefits.yml` for trial settings. Use the team snapshot and review derived fields before a public release. The web assets contain results and school zones. Facility inventories and household-level locations are excluded.

## Measures and geography

Each selected type contributes one point if the modeled nearest destination is reachable within the budget, inclusive. A modeled non-reach contributes zero under the 60-minute driving and 90-minute transit model limits. An unknown input makes the corresponding score unknown. A modeled zero-minute trip can occur within the origin cell. The release retains the November 3 eight-type mean and threshold counts. The pipeline checks those historical values against the original component times at every included H8 and scores the current profiles from the revised series. The sum describes separate trips. A secondary mean gives the average of the nearest trip times within a profile only when every selected type has a modeled time. Jobs, alternative destination choices, and park acres retain their units. Older adults and single adults share groceries, pharmacies and urgent care/clinics. Older adults also use senior centers, libraries and parks. Single adults use community/social/recreation centers. The general comparison includes all nine types. The permanent supportive housing basket is partial. Services in the building itself require a project-specific assessment.

For city-clipped tracts, residents from the DAM H8 demographic estimates are apportioned by tract overlap as a fraction of full H8 area. Each score is averaged over the positive, known resident weight in the overlap. This assumes uniform distribution within each H8 cell. Zero-population and unknown-population cells still receive site scores. The tract layer reports the represented resident weight, geometric coverage and area with known weights. Zero represented residents leaves the score unavailable. Per-type tract values are resident-weighted shares meeting the budget. DAM job counts use the existing H8 resident-worker weights with overlap-area fallback where the worker denominator is zero. The earlier 45-minute transit job benchmark retains its original fallback rules.

A map address uses the containing H8. Family school profiles query the current published neighborhood elementary assignment at the point itself, across Austin, Round Rock, Pflugerville, Del Valle, Manor, Eanes, Leander, Hays and Lake Travis ISDs. Middle and high school assignments are excluded. Campus scores and exclusion reasons come from the existing assigned-school growth pipeline. Overlaps and areas outside available zones are flagged. A tract has no single assigned campus. Travel time to the assigned campus is unmeasured.

The GeoPackage H8 layer retains the source series values named in the dictionary. Columns such as `walk_transit_30_families` count reachable types at H8 and give their resident-weighted mean at tract level. `walk_transit_30_grocery` is a 0/1 at H8 and a 0–1 share at tract level. Nearest-destination status columns preserve the distinction between modeled, unreachable and missing. In the sensitivity table, zero and full count H8 origins. Population-context percentages use the covered full cells, with separate weights for persons, households or families. These are descriptive comparisons for the prototype footprint rather than city population totals.

## December accessibility update

In **Benefits**, choose **Everyday destinations**, then set **Destination view** to **Types reached** or **Compare with all destinations**. Transit + walk offers 15, 30, 45 and 60 minutes. The 15-minute budget covers the whole modeled trip, including walking. The pipeline checks each of the nine indicators and their sum against the DAM output for every map hexagon. The combined score, minimums and transit job measure still use 45 minutes.

Hexagon and address details show the travel time to the third-nearest grocery store and urgent care/clinic for the selected mode. These are reference values only. The pipeline retains the historical urgent-care series in the raw export. Use the current 72-location clinic inventory for comparison with nearest access.

| Destination | Current DAM scenario |
| --- | --- |
| Grocery | `grocery_third_nearest` |
| Urgent care/clinics | `urgent_care_clinic_third_nearest` |

In the H8 layer and `site/assets/benefits.json`, read `<mode>__<scenario>__facility_count__3` for minutes and `<mode>__<scenario>__status` for availability. Modes are `drive` and `walk_transit`. A null time with `not_reached_within_model` indicates fewer than three locations reached within the routing limit. No third-nearest time is assigned to a whole tract.

## Transit coverage and trial standards

The local CapMetro source ZIP matches the upstream network configuration SHA-256 (9d0ef3a61f1a7aa7b675a0f6849803043f4fedafb89365df01c8a19c9585a3cb). Applying the weekday calendar and July 13, 2026 exceptions to trips gives 4 active service IDs, 4,585 trips and 67 routes for the full day. This checks the archived input calendar. The snapshot omits the actual routing cache, so matching feed ingestion for each run and July coverage of connecting agencies still need verification. The AM results represent the July 13 07:00 departure window of 120 minutes. Transit includes access, egress and walking, with a configured 20-minute walking limit.

CARTS operates interurban connections and Texas State publishes a GTFS feed. Review dated July feeds and transfers against the DAM network before using non-reach for a funding decision. [CARTS routes](https://www.ridecarts.com/routes-schedules/) · [Texas State GTFS](https://www.shuttle.txst.edu/about/gtfs.html).

The adopted defaults for both everyday destinations and jobs are 15 minutes driving and 45 minutes by transit and walking. Other destination budgets remain sensitivity controls. Establish local expectations by mode and trip purpose with resident and City input. The published regional survey reports observed durations and does not validate the trial cutoffs. [CAMPO household travel survey](https://ftp.txdot.gov/pub/txdot-info/tpp/survey/austin-2017-household.pdf).

## Comparing education and employment scoring choices

Run `Rscript scripts/run_pipeline.R scoring_comparison` with the same `DAM_DATA_DIR` to produce `output/components/benefit-scoring-review/review.html`. The settings are in `config/benefit-scoring-review.yml`. This analysis reads current 2026–27 school assignment zones directly and pairs them with 2025–26 growth. It compares overall and economically disadvantaged pooled growth at the assigned elementary school only, across Austin, Round Rock, Pflugerville, Del Valle, Manor, Eanes, Leander, Hays and Lake Travis. A score requires a recognized elementary assignment and available growth measure. The H8 summaries use routing origins, while the three example sites use their actual coordinates.

Rounded subgroup growth is compared with the published whole-point overall measure. Raw values and fixed elementary-campus percentile sensitivities are exported. The reference pools zoned elementary campuses across all nine districts with both measures available, one vote per campus. School sample sensitivity uses the minimum of the reading and math growth denominators at the assigned elementary school. It does not depend on achievement-test samples. The comparison reports coverage separately and requires both growth measures when comparing rankings. H8 origin counts are not population counts or independent campus observations.

Employment points follow `min(reachable_jobs / full_credit_target, 1)`. Full transit credit occurs at 50,000 total jobs in 45 minutes. Unlike the earlier binary map flag, the linear rule includes exactly 50,000. Driving full credit is 250,000 jobs within 15 minutes, with 1,000,000 jobs within 30 minutes retained as a sensitivity. Floors of 50%, 60% and 70% are sensitivity scenarios. Education now uses full credit at growth 70 and a raw-growth minimum of 50. The weighted score and fixed minimum status are displayed separately.

All destinations gives 50% to destinations and 50% to jobs. Household profile weights are equal thirds for families, 75% destinations and 25% jobs for older adults, and 40% destinations and 60% jobs for single adults. Adult PSH uses 75% destinations and 25% jobs; 50/50 is retained only as a sensitivity. Education applies only to Families with children. Adjustable weights should be normalized to 100% with a visible custom label and reset control. The applicable domains for minimum requirements should be defined by housing profile separately from their adjustable weights. Missing required education must leave the overall assessment incomplete.

Coverage exports now include total residents and children under 18, using the same ACS 2020–2024 block-group estimates and census-block-to-H8 weights. Reconstructed total population must match the existing DAM allocation before child counts are used. Both the `austin` and `metro` crosswalk partitions are required. Missing population is retained as unknown. Geographic assignment, usable overall growth, and subgroup sample thresholds have separate coverage numerators; these are origin-classified whole-hex estimates, not exact boundary-clipped counts. See `docs/schools.md` for current boundary source labels and preparation.

## Elementary education benchmark decision (November 9, 2026)

Economically disadvantaged growth is the selected education measure. Keep published scores with a flag when either reading or math has fewer than 20 evaluated tests; do not exclude these scores. Overall growth remains contextual information. The adopted full-credit growth benchmark is 70, with a raw-growth minimum of 50. Exactly 50 passes; small-sample flags do not remove or reduce published scores.

Run `Rscript scripts/compare_education_benchmarks.R` after `scoring_comparison` to produce `output/components/benefit-scoring-review/education-benchmarks/review.html`, a distribution figure (PNG/PDF), and CSV sensitivity tables. The primary school distribution counts each scored campus assigned to at least one prototype origin once, rather than all scored zoned campuses across the nine included districts. Resident and child distributions use known population weights at origins with usable scores; unscored locations are reported separately. Children means all residents under 18, not enrolled or economically disadvantaged students.

Compare full credit at growth 65, 70, and 75, independently of raw-growth minimums 50, 55, and 60. Points remain linear from zero to the benchmark and capped at 100. Exactly the minimum passes. These are local prototype scenarios; the selected 70 / 50 rule is not an external adequacy standard. A raw-growth minimum must be explicit: with full credit at 70, a generic 50% point floor corresponds to growth 35 and flags none of the currently observed schools. The user selected full credit 70 / minimum 50; minimum 55 remains a sensitivity.

## Driving benchmark review (November 9, 2026)

Run `Rscript scripts/compare_driving_benchmarks.R` after `scoring_comparison` for `output/components/benefit-scoring-review/driving-benchmarks/review.html`, a PNG/PDF benchmark curve, and origin, distribution, and sensitivity CSVs. This review weights locations by total residents; the earlier table counts each H8 origin equally. Both remain available and their equal-origin threshold shares are reconciled. Unknown population weights are excluded, not filled with zero.

Median resident-weighted access is 226,810 total jobs in 15 minutes and 970,853 in 30 minutes. Full credit at 250,000 jobs in 15 minutes covers locations representing 45.1% of known residents; 1,000,000 jobs in 30 minutes covers 43.5%. Under linear points, the corresponding resident-weighted means are 69.8 and 85.9 points, so similar full-credit shares do not make the alternatives equivalent. The 15-minute measure emphasizes nearby employment, while 30 minutes represents a broader driving labor market. The user adopted 15 minutes / 250,000 jobs as the default and 30 minutes / 1,000,000 as the sensitivity. The adopted job-domain minimum is 50% of the relevant full-credit benchmark.

Job minimum sensitivity tables now compare 20%, 30%, 40%, and 50% of each mode/time-specific full-credit benchmark, using the same known-resident denominator. The user adopted 50%: 125,000 jobs within 15 minutes driving, 25,000 within 45 minutes transit, and 500,000 within 30 minutes in the driving sensitivity. A 40% floor is a less restrictive alternative. Equality passes. A failed minimum cannot be compensated by other domains; points remain linear and are not zeroed. The sensitivity is a separate assessment, not an override for the primary result. These floors are provisional policy choices, not evidence of adequate job availability or employment outcomes.

## Everyday destination minimum comparison

Job minimums are adopted: 125,000 jobs within 15 minutes driving; 25,000 jobs within 45 minutes transit; 500,000 jobs within 30 minutes in the driving sensitivity. Exactly the minimum passes.

Run `Rscript scripts/compare_destination_minimums.R` for `output/components/benefit-scoring-review/destination-minimums/review.html` and CSV comparisons. Every profile requires groceries.

**All destinations** (`general`) requires at least six of the nine types, including groceries. Each type counts equally. Six types earn 66⅔ destination points and all nine earn 100. The destination list includes groceries, childcare, pharmacies, urgent care/clinics, hospitals, parks, libraries, community/social/recreation centers and senior centers. The combined minimum also requires the job threshold for the selected mode. School assignments and third-nearest times do not affect this profile.

The four household profiles each allow one missing type. Families with children need at least four of five types. Single adults need three of four, older adults need five of six and the provisional adult PSH profile needs two of three.

The five family destinations are groceries, childcare, parks, libraries and urgent care/clinics. Each earns 20 destination points for reaching the nearest location within the time budget. The family profile uses the same `urgent_care_clinic_nearest` measure as the adult profiles. Four types including groceries earn 80 points and meet the destination minimum. Four without groceries still earn 80 points and fall below the minimum. Third-nearest times do not affect points or minimums.

Libraries and parks were added to the older-adult basket on November 10, 2026; its minimum increased to five of six, preserving the allowance of one missing type. Full destination credit now requires all six older-adult types. Time budgets are now aligned with jobs: 15 minutes driving and 45 minutes transit/walking. Population effects use all known residents, not profile-specific groups; unknowns remain unknown.

## Combined benefits prototype implementation

The public map defaults to hexagons and the family combined-benefits assessment. Driving and transit remain separate selections. All five profiles require destinations and jobs. Families with children also requires education. Custom nonnegative weights normalize over applicable domains. Zero weight does not waive a minimum or allow a missing required input. All-zero weights are invalid and withhold the score. Presets can be restored with Reset.

The three component layers show each origin’s 0–100 points before weighting. A missing score in a different domain leaves the component map unchanged. Each layer applies only its own minimum at the origin. Tract means average the component points after the score cap, using known resident weights in overlaps with available component scores. The share meeting a minimum uses all known resident weights in the covered overlaps, including those missing a score. The school layer always shows the origin assignment, even when the current profile excludes education. The location panel calls out any different school at the selected point.

A complete location receives the weighted 0–100 score plus either `meets` or `below` minimum status. Missing required input produces `incomplete` and no score, even where another known domain fails; known failures are still displayed. The score is not zeroed when a minimum fails. Small-school-sample flags do not change education points. Numeric classification uses unrounded values. The map offers a continuous score with orange outlines for below-minimum hexagons, plus a separate categorical minimum-status view. The Burdens tab reports its own score and high-burden classification.

`R/combined_benefits.R` exports `site/assets/combined-benefits.json`, including per-origin inputs, resident-overlap weights, and independent R results for all five presets and three travel scenarios. `site/combined-benefits.mjs` computes interactive scores and tract summaries. The public map scores jobs at 15 minutes driving or 45 minutes by transit and walking. Destination explorer controls leave those scores unchanged.

The analysis and validation tests retain the `drive30` scenario. It uses a 30-minute drive for jobs, with full credit at 1 million jobs and a minimum of 500,000. Destinations retain 15 minutes. The public map omits this scenario from its controls and location profiles.

Tract means average complete origin scores using known resident weights multiplied by within-tract hex overlap fractions. Their shares meeting, below, and incomplete use all known overlap-resident weights; missing weights and uncovered area are excluded and disclosed through coverage. A tract mean is never tested against component minimums. Zero known resident weight yields unavailable summaries. Map education uses the hex routing origin; a selected address or map point uses its exact assigned school, so the profile can differ from its hexagon near attendance boundaries.

Validation: browser scoring is compared to R for all 15,435 origin/profile/scenario combinations. Tests cover threshold equality, grocery requirements, zero weights, missing inputs, point school assignments, retained small samples, non-compensable minimums, and tract denominator accounting. Desktop/mobile interaction checks exercise all five presets, custom weights/reset, sensitivity, missingness, and tract summaries.
