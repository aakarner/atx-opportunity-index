"""Shared local inputs and geometric conventions for the four alternatives."""
from pathlib import Path
import re
import geopandas as gpd
import numpy as np
import pandas as pd
import shapely as sh

RAW = Path("data/raw/pedestrian_alternatives/2026-11-23")
OUT = Path("output/components/pedestrian-alternatives")
CACHE = OUT / "work"
CACHE.mkdir(exist_ok=True, parents=True)
CRS = 26914
MILE = 1609.344
GPKG = "output/components/street-safety/street_safety.gpkg"
CITY = gpd.read_file("scripts/aadt/austin_city_limits.gpkg").to_crs(CRS).geometry.union_all()
WINDOWS = gpd.read_file(GPKG, layer="primary_windows").set_index("h3_id").sort_index()
# Share street and facility matching with the production indicator.
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import major_frontage as frontage
from major_frontage import normal, read_pages, segment_arrays


def streets():
    return frontage.streets(RAW, CITY)


def facilities():
    inventory = read_pages(Path("data/raw/austin_pedestrian_inventory/2026-11-09"), "page-*.geojson",
                           ["PEDESTRIAN_FACILITY_TYPE", "FULL_STREET_NAME"])
    return frontage.facilities(inventory, CITY)


def window_sums(points, weights):
    i,j = sh.STRtree(points).query(WINDOWS.geometry.to_numpy(), predicate="intersects")
    return pd.DataFrame({k:np.bincount(i,weights=v[j],minlength=len(WINDOWS))
                         for k,v in weights.items()}, index=WINDOWS.index)


def percent(x,y):
    return 100*x/y.where(y>0)
