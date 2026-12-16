# Pedestrian indicator comparison

From the repository root, use Python 3 with GeoPandas, Shapely 2, NumPy, pandas, SciPy, NetworkX and Matplotlib. The source fetch uses curl and the corridor study uses Poppler pdftotext.

```sh
python scripts/pedestrian/alternatives/fetch.py
python scripts/pedestrian/alternatives/street_measures.py
python scripts/pedestrian/alternatives/transit.py
python scripts/pedestrian/alternatives/report.py
python scripts/pedestrian/alternatives/verify.py
```

Open `output/components/pedestrian-alternatives/review.html`. The report embeds the maps and neighborhood explorer. Keep CSV and GeoPackage downloads alongside it to use the download links. The four review measures use the existing street-safety half-mile windows. The major-street coverage column is the complement of the production frontage burden score.

The build uses the November 9 project sidewalk snapshot, the street-safety GeoPackage, the pinned City boundary in `scripts/aadt/`, the July address and land-use inputs, and the June 25 CapMetro source archive for the July 13 service date. The additional public sources and checksums are in `data/raw/pedestrian_alternatives/2026-11-23/manifest.json`. The study-match CSV records successful and unsuccessful matches to both named cross streets.

The CSV and GeoPackage contain positive-direction percentages, raw numerators and denominators for all four options, local unknown length, bounds, transit routing sensitivities, and neighborhood status. Length fields ending in `_m` use meters. Address counts refer to unique mapped residential address locations. Each map hexagon displays the surrounding half-mile result. The maps and tables reflect all 1,029 hexagons, including those with unavailable estimates.

The `work/` directory holds derived inputs for this dated comparison. For changed source vintages, use a new snapshot and a fresh working directory to rebuild the cached geometric layers.
