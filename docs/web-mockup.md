# Benefit and burden website

The static client in `site/` is designed for GitHub Pages at
https://aakarner.github.io/atx-opportunity-index/final-updates/ . It uses Leaflet 1.9.4,
H3-js 4.2.1, CARTO basemaps, and the public City of Austin address locator.
Vendored browser library licenses are in `site/vendor/`.

## Map views

The citywide view shows county boundaries behind the hexagons or tracts and
selected highways, the Colorado River and major lakes above them. Downtown,
AUS Airport and nearby towns help orient readers. The map hides town names
at smaller scales to keep the county names legible. Clicks and taps pass
through these features to the underlying area. Selecting an address or
example opens a closer view with street names.
Fill opacity decreases from 66% to 40% as you zoom in. The legend follows
the same change.

**Benefits** opens on families, using 45 minutes by transit and walking.
Under **Map layers**, use **Benefit measure** to choose a score.

| Measure | What the map shows |
| --- | --- |
| Combined benefit score | Weighted score for the current housing profile and travel mode. Check **Color by minimum status** to see which hexagons meet every minimum or what share of each tract’s represented residents do. |
| Everyday destinations | Percentage of the profile’s destination types within the travel budget. Families need four of five types, including groceries. |
| Job access | Points for jobs reachable within 45 minutes by transit and walking or 15 minutes driving. All profiles use the same targets. Select a hexagon to see the job count. |
| Elementary school growth | Points for academic growth among economically disadvantaged students at the school assigned to the hexagon’s routing origin. This layer is available for every profile. Only Families with children includes it in the combined score. |

Component maps show points from 0 to 100 before weighting. Orange dashes
mark a missed minimum for the selected measure. Gray indicates missing data.
A component can have a score even if the combined score is incomplete.
Each tract mean uses the residents with data for that component.

Select **All destinations** under **Housing profile** to give destinations
and jobs equal weight. The minimum requires six of nine types, including
groceries, plus the job minimum for the selected mode. Full destination
credit requires all nine. This profile works in Benefits and Combined,
on both hexagons and tracts.

Under **Everyday destinations**, change **Destination view** in Benefit settings
to **Types reached** for any profile or **Compare with all destinations** for a
household profile. Both views
offer 5, 10 or 15 minutes driving and 15, 30, 45 or 60 minutes by transit
and walking. They remember your last choice for each mode until you reload.

The combined benefit score, minimum status and **Combined** map use 15 minutes
driving or 45 minutes by transit and walking for both destinations and jobs.
Changing the destination budget leaves job access and scores unchanged.
Hexagon details
show third-nearest grocery and urgent care/clinic times for the selected mode.
These times are informational and leave scores and minimums unchanged.
The elementary school layer shows the origin school and flags a different
assignment at the selected point. Family location profiles still score the
school at that point. See [benefit methods](benefits.md).

The [**Burdens** view](https://aakarner.github.io/atx-opportunity-index/final-updates/#burdens)
offers the combined score and five component scores. Heat contributes one third.
Industrial air, traffic exposure, crashes and sidewalk gaps on major streets
each contribute one sixth. Turn off **Show hexagons** to map resident-weighted
tract means. Location profiles retain the high-burden classification, limited
heat observation warnings and industrial-air review bands.

An unavailable component withholds the combined score. Two known high components
are sufficient to flag a hexagon, even when another observation is missing.
The map uses half-mile windows for crashes and sidewalk gaps and a 50% overlap
threshold for traffic. See [burden methods](burdens.md).

**Combined** opens directly at [the combined view](https://aakarner.github.io/atx-opportunity-index/final-updates/#combined). It compares the active housing
profile’s benefit and burden scores for the displayed hexagons or tracts.

**Map colors** shows the current cutoffs, counts in each of four groups
and the number of locations missing either score. Each cutoff starts at the
unweighted median of the available scores for that measure and geography.
Ties count as high. Open **Adjust color cutoffs** to move either slider on
the 0–100 scale. Custom cutoffs stay fixed across changes in settings until
you select **Reset to medians**. Moving a slider changes the color groups
without changing the scores or review flags.

**Review flags** counts hexagons that miss a required benefit minimum or have
at least two high burden indicators. Select **Show dashed outlines** to mark
them on the map. Outlines start off. The blue selection border moves inward
when outlines are on so the dashes remain visible. Tract averages have no
review flags.

Select a hexagon to see its map color, scores and reasons for any flags,
even if the outlines are hidden or another measure is missing. Expand the
benefit and burden details for individual measures. For families, the map
uses the school at the routing origin. The benefit details use the selected
point and the profile calls out any difference in school assignment.

Benefits, Burdens and Combined draw each warning edge once. When adjacent
hexagons are flagged, their shared border keeps the same dashed pattern as
the outer edges. The legend counts flagged hexagons.

## Rebuild and preview

From the repository root:

```sh
# Set DAM_DATA_DIR to the 2026-12-16 snapshot before rebuilding.
Rscript scripts/run_pipeline.R web_mockup_data
Rscript scripts/site/configure_basemap.R /path/to/.Renviron
for test in tests/*.mjs; do node "$test" || exit 1; done
Rscript tests/test_web_mockup.R
python3 scripts/site/preview.py
```

Open http://127.0.0.1:8765/ . The preview disables caching and gives scripts
separate local URLs so reloading picks up edits together. ES modules and data fetches require an HTTP
server, not a `file://` URL. There is no Node package install or frontend build.
The R export test uses the existing targets store; the Node checks operate on
the committed public snapshot and run in GitHub Actions on PRs and main pushes.

`web_mockup_data` builds all map assets, including benefits and combined burdens. Its geography export supplies the city boundary, hexagon
and tract source values, observation metadata, and coverage. The browser checks
the combined assessments against the exported component values and flags. Commit
regenerated snapshots with their corresponding method or configuration changes.

## Address lookup and geography

Searches go directly from the browser to the City of Austin locator, only on
submission. The user chooses among returned matches; geocoder text is escaped
before display. Requests time out, and stale responses/selections are discarded.
The site does not persist searches or use an analytics service.

`latLngToCell(latitude, longitude, 8)` identifies the actual containing hexagon.
The exact H3 ID joins the exported source rows. A point must also lie within the
pinned Austin municipal polygon (full- and limited-purpose limits, including
Dog’s Head; ETJ excluded). No nearest-hex or tract fallback fabricates an address
profile. Outside-city and uncovered cells show unavailable values and unknown
flags. City polygon holes and multipolygons are respected. Tract lookup uses
exported generalized Census geometry and is contextual, not a parcel assignment.

H8 access describes the routing origin; H8 RSEI is a full-cell area mean.
Tract access uses area-apportioned resident-worker weights (same weights for all
wage components), with area weighting or nearest-origin fallbacks identified in
the profile. Tract RSEI uses city-clipped area means. The profile keeps these
geographies separate. A tract click offers a separate hex profile at that point.
Selected source H8 outlines can extend beyond the study boundary.

Low/middle/high-wage access is a breakdown of total access. Cancer and noncancer
RSEI concentrations are diagnostics, not additive subcomponents of total ToxConc.
Benefits and burdens have separate flags; no net score is computed. See
`docs/rsei.md` and `accessibility/README.md` for provenance and interpretation.

## Overview and street detail

The overview uses `site/assets/map-context.geojson`. A subtle shift in the
background marks Travis County. Dashed lines trace county boundaries, and
thin white edges help highway lines stand out against the map colors. The
municipal boundary and the tract outlines under the hexagons appear only
at street level. The study boundary still applies to all location lookups.

Rebuild the display geometry from the repository root with
`Rscript scripts/site/build_map_context.R`. The script dissolves the pipeline's
statewide Census tracts by county before clipping to Austin. It reuses the
local Census snapshot or downloads it if missing. Other sources include
TxDOT centerlines in `scripts/aadt/source/` and `scripts/aadt/aadt_austin_only.gpkg`,
a short stretch of Loop 360 from Austin street data, and selected features
from `scripts/aadt/water.gpkg`. These simplified segments provide orientation
and do not enter traffic calculations. Downtown and AUS Airport use the
coordinates in `scripts/map_benefit_burden_scores.R`. Nearby cities use
internal points from the 2024 Census Texas places file.

### CARTO configuration

At Leaflet zoom 13.5 and above, detailed street tiles replace the overview
features. The client uses the configured CARTO URL for two layers. It inverts
the unlabeled Dark Matter tiles for a light background with distinct street
lines and draws Positron labels above the data. The overview requests no
street tiles.

`scripts/site/configure_basemap.R` reads `CARTO_BASEMAP_API_KEY` from the environment
or an explicitly supplied environment file. The companion displacement repository
uses the same browser-basemap setup. It writes Git-ignored
`site/assets/basemap.json`, included in the public Pages artifact. The key is
necessarily visible in browser tile requests; use a basemap-only key restricted
to `aakarner.github.io` (and localhost if previewing), not a private API token.
Do not commit the source environment file. The script never prints the key.
Without this generated file, a source-only preview falls back to OpenStreetMap
standard tiles. No tile prefetching or offline download is implemented.

## Publish

The [COA and TAG review map](https://aakarner.github.io/atx-opportunity-index/)
stays at the original URL. Publish the
[working map](https://aakarner.github.io/atx-opportunity-index/final-updates/)
from `codex/final-updates` after committing the intended source and configuring CARTO.

```sh
git switch codex/final-updates
bash scripts/site/publish.sh
```

Set `NODE_BIN` if Node is not on PATH. The script validates the snapshot, copies
only `site/` into a temporary checkout, and commits/pushes the `gh-pages` branch.
On `codex/final-updates` it updates only the `final-updates/` directory. Each
map has its own `deployment.json` with the source commit. Other branches target
the root. Avoid running older copies of the publisher during review because
they replace the entire site, including the working map.
Repository Pages settings must serve **gh-pages / (root)**.
GitHub's branch deployment builds after the push; source PRs do not auto-publish.
