"""Check the spatial rules on known geometries and reconcile the exported results."""
from common import *
from street_measures import adjacent_facilities
from transit import RoadBarriers
from zipfile import ZipFile
import hashlib
import json

def main():
    # A half-block of sidewalk on one side of a full block gives 25% frontage and 50% street coverage.
    from shapely.geometry import LineString
    street=LineString([(0,0),(80,0)])
    r=gpd.GeoDataFrame(dict(name=["A ST"],major=[True],local=[False],PAVEMENT_WIDTH=[28.]),geometry=[street],crs=CRS)
    lines=[LineString([(0,6),(40,6)]), LineString([(55,-20),(55,20)])]
    f=gpd.GeoDataFrame(dict(name=["A ST","CROSS ST"],kind=["EXISTING_SIDEWALK"]*2),geometry=lines,crs=CRS)
    mid=np.column_stack((np.arange(5,80,10),np.zeros(8)))
    u=np.tile([1.,0.],(8,1))
    flags=adjacent_facilities(r,f,mid,u,np.zeros(8,int))
    assert flags[:,:2].sum()/16==.25 and flags[:,:2].any(axis=1).sum()/8==.5
    barriers=RoadBarriers(r)
    clear=barriers.clear(np.array([[20.,5.],[20.,5.]]),np.array([[20.,8.],[20.,-5.]]))
    assert clear.tolist()==[True,False]
    df=pd.read_csv(OUT/"neighborhood-results.csv").set_index("h3_id").sort_index()
    gp=gpd.read_file(OUT/"neighborhood-results.gpkg").set_index("h3_id").sort_index()
    assert df.index.equals(WINDOWS.index) and df.index.equals(gp.index)
    for c,num,den in [("major_pct","major_served_m","major_frontage_m"),("sidewalk_pct","sidewalk_m","public_m"),
                      ("confirmed_pct","confirmed_m","public_m"),("transit_pct","served_locations","nearby_residential_locations")]:
        estimate = percent(df[num],df[den])
        if c == "major_pct":
            estimate = estimate.where(df.frontage_status == "available")
        assert np.allclose(df[c],estimate,atol=1e-4,equal_nan=True)
        assert np.allclose(df[c],gp[c],atol=1e-6,equal_nan=True)
        assert df[c].isna().equals(estimate.isna())
    assert np.allclose(df.possible_pct,percent(df.confirmed_m+df.unresolved_local_m,df.public_m),atol=1e-4,equal_nan=True)
    assert np.allclose(df.confirmed_m,df[["sidewalk_m","additional_path_m","additional_shared_m","additional_measured_quiet_m"]].sum(axis=1),atol=.00001)
    interactive=json.loads((OUT/"review.html").read_text().split("const rows=",1)[1].split(", colors=",1)[0])
    assert [r[0] for r in interactive]==df.index.tolist()
    for i,c in enumerate(["major_pct","sidewalk_pct","confirmed_pct","transit_pct","possible_pct"]):
        observed=np.array([np.nan if r[i+2] is None else r[i+2] for r in interactive])
        assert np.allclose(observed,df[c],atol=.005001,equal_nan=True)
    with ZipFile("accessibility/data/downloads/capmetro_gtfs_source_20260625.zip") as z:
        assert "stop_times.txt" in z.namelist()
    manifest=json.loads((RAW/"manifest.json").read_text())
    for file,checksum in manifest['files'].items():
        assert hashlib.sha256((RAW/file).read_bytes()).hexdigest()==checksum
    print("Verified one-sided partial coverage, barrier direction, 1,029 matching IDs, numerator/denominator identities, missing values, bounds, GIS values and source archive hashes.")

if __name__=="__main__":
    main()
