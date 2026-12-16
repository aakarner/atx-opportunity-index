"""Route residential address locations to active CapMetro boarding stops on pedestrian facilities."""
from zipfile import ZipFile
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from common import *

BUDGET = MILE / 4


def stops():
    feed = Path("accessibility/data/downloads/capmetro_gtfs_source_20260625.zip")
    with ZipFile(feed) as z:
        def read(table):
            return pd.read_csv(z.open(table+".txt"),dtype=str)
        dates=read("calendar_dates")
        ids=dates.loc[dates.date.eq("20260713") & dates.exception_type.eq("1"),"service_id"]
        trips=read("trips").loc[lambda t:t.service_id.isin(ids),"trip_id"]
        times=read("stop_times")
        board=times.trip_id.isin(trips) & ~times.pickup_type.fillna("0").isin(["1","2","3"])
        s=read("stops").loc[lambda f:f.stop_id.isin(times.loc[board,"stop_id"])]
    assert len(ids)==4 and len(trips)==4585
    return gpd.GeoDataFrame(s,geometry=gpd.points_from_xy(s.stop_lon,s.stop_lat),crs=4326).to_crs(CRS)


def homes():
    a=gpd.read_file("data/processed/address_reference/austin_public_address_points.gpkg").to_crs(CRS)
    a=a[a.intersects(CITY)].drop_duplicates(subset=["geometry"]).copy()
    land=read_pages(Path("data/raw/austin_open_data_land_use"),"land_use_inventory_page_*.geojson",["land_use"])
    res=land.land_use.astype(int).isin([100,113,150,160,210,220,230,240])
    i,_=sh.STRtree(land.loc[res].geometry.to_numpy()).query(a.geometry.to_numpy(),predicate="intersects")
    return a.iloc[np.unique(i)].copy()


class RoadBarriers:
    def __init__(self,roads):
        self.g=roads.geometry.to_numpy()
        self.tree=sh.STRtree(self.g)
        self.local=roads.local.to_numpy(bool)
        self.names=roads.name.to_numpy()

    def hits(self,a,b):
        return self.tree.query(sh.linestrings(np.stack([a,b],axis=1)),predicate="intersects")

    def clear(self,a,b):
        i,_=self.hits(a,b)
        out=np.ones(len(a),bool)
        out[i]=False
        return out


def prepare_network(roads,barriers):
    f=facilities()
    urban=read_pages(RAW,"trails_*.geojson")
    quiet=gpd.read_file(CACHE/"observed_quiet.gpkg")
    base=np.concatenate([f.geometry.to_numpy(),sh.get_parts(urban.geometry.to_numpy()),quiet.geometry.to_numpy()])
    base=base[~sh.is_empty(base)&~sh.is_missing(base)]
    # Vertices of different lines meet only at equal rounded coordinates or via an explicit connector.
    a,b,_,_=segment_arrays(base,5)
    coords,inv=np.unique(np.rint(np.vstack([a,b])*10).astype(np.int32),axis=0,return_inverse=True)
    xy=coords/10
    u,v=inv[:len(a)],inv[len(a):]
    good=u!=v
    # Unique geometry edges also prevent double-counting overlaps as connections.
    edges=np.unique(np.sort(np.column_stack((u[good],v[good])),axis=1),axis=0)
    degree=np.bincount(edges.ravel(),minlength=len(xy))
    ends=np.flatnonzero(degree==1)
    tree=cKDTree(xy)
    endtree=cKDTree(xy[ends])
    e_i,e_j=endtree.query_pairs(22,output_type="ndarray").T
    ei,ej=ends[e_i],ends[e_j]
    d=np.linalg.norm(xy[ei]-xy[ej],axis=1)
    # Small drafting gaps may meet a point inside a line as well as at its end.
    repair=endtree.sparse_distance_matrix(tree,2.5,output_type="coo_matrix")
    ra,rb=ends[repair.row],repair.col
    close=(ra!=rb)
    ra,rb=ra[close],rb[close]
    valid=barriers.clear(xy[ra],xy[rb])
    repair_edges=np.column_stack([ra[valid],rb[valid]])
    signals=read_pages(RAW,"signals_*.geojson")
    signal=signals.loc[signals.SIGNAL_STATUS.eq("TURNED_ON")]
    signal_tree=cKDTree(sh.get_coordinates(signal.geometry))
    # Local-street crossing inference only near a street junction and across one named local road.
    road_ends=sh.get_coordinates(sh.get_point(roads.geometry.to_numpy(),0))
    road_ends=np.vstack([road_ends,sh.get_coordinates(sh.get_point(roads.geometry.to_numpy(),-1))])
    junction,counts=np.unique(np.round(road_ends,0),axis=0,return_counts=True)
    jun_tree=cKDTree(junction[counts>=3])
    mid=(xy[ei]+xy[ej])/2
    qi=np.flatnonzero((d>2.5)&(jun_tree.query(mid)[0]<=25))
    hits,roadidx=barriers.hits(xy[ei[qi]],xy[ej[qi]])
    hitname=pd.DataFrame({"i":hits,"name":barriers.names[roadidx]})
    n_names=hitname.drop_duplicates().groupby("i").size()
    ok=np.zeros(len(qi),bool)
    ok[n_names.index[n_names==1]]=True
    ok[hits[~barriers.local[roadidx]]]=False
    local_edges=np.column_stack([ei[qi[ok]],ej[qi[ok]]])
    # Explicit marked crossings keep real endpoints and length. Crossings of larger roads require an active signal.
    x=read_pages(RAW,"crossings_*.geojson")
    x=x[x.LOCATION_STATUS.eq("ACTIVE")].explode(index_parts=False)
    lines=x.geometry.to_numpy()
    xa=sh.get_coordinates(sh.get_point(lines,0))
    xb=sh.get_coordinates(sh.get_point(lines,-1))
    ii,ri=barriers.tree.query(lines,predicate="intersects")
    localonly=np.zeros(len(x),bool)
    localonly[ii]=True
    localonly[ii[~barriers.local[ri]]]=False
    sig=signal_tree.query((xa+xb)/2)[0]<=35
    eligible=sig|localonly
    # Attach each curb end on its own side. A centerline crossing during the snap rejects the connection.
    def attach(xy0):
        near,nodes=tree.query(xy0,k=12,distance_upper_bound=10)
        i,k=np.where(np.isfinite(near))
        ok=barriers.clear(xy0[i],xy[nodes[i,k]])
        i,k=i[ok],k[ok]
        keep=np.r_[True,np.diff(i)!=0] if len(i) else np.array([],bool)
        selected=np.full(len(xy0),-1,int)
        selected[i[keep]]=nodes[i[keep],k[keep]]
        return selected
    na,nb=attach(xa),attach(xb)
    loc=(na>=0)&(nb>=0)&(na!=nb)
    # No connection that jumps past the same curb or crosses a different nearby street.
    cost=sh.length(lines)+np.linalg.norm(xy[na]-xa,axis=1)+np.linalg.norm(xy[nb]-xb,axis=1)
    explicit=np.column_stack([na,nb,cost])
    # An inventoried line can itself span a road. Apply the same crossing rule to those
    # spans, preserving grade-separated trail structures. The sensitivity restores
    # edges coincident with other active marked crossings.
    major_geoms=roads.loc[~roads.local & ~roads.BIKE_MAP_GRADE.isin(["Below Grade","Above Grade"])].geometry.to_numpy()
    major_tree=sh.STRtree(major_geoms)
    structures=urban.loc[urban.TRAIL_STRUCTURES.isin(["BRIDGE","UNDERPASS","TUNNEL"])].geometry.to_numpy()
    structure_tree=sh.STRtree(structures)
    marked_tree=sh.STRtree(lines)
    permitted=np.ones(len(edges),bool)
    marked_extra=[]
    for start in range(0,len(edges),50000):
        sub=edges[start:start+50000]
        geom=sh.linestrings(xy[sub])
        idx,_=major_tree.query(geom,predicate="intersects")
        idx=np.unique(idx)
        if not len(idx):
            continue
        midpoint=xy[sub[idx]].mean(axis=1)
        on_signal=signal_tree.query(midpoint)[0]<=35
        on_structure=np.zeros(len(idx),bool)
        if len(structures):
            h,_=structure_tree.query(sh.points(midpoint),predicate="dwithin",distance=2)
            on_structure[h]=True
        denied=idx[~(on_signal|on_structure)]
        permitted[start+denied]=False
        if len(denied):
            h,_=marked_tree.query(sh.points(xy[sub[denied]].mean(axis=1)),predicate="dwithin",distance=4)
            marked_extra.extend((start+denied[np.unique(h)]).tolist())
    restore=edges[np.asarray(marked_extra,int)]
    relaxed_restore=np.column_stack([restore,np.linalg.norm(xy[restore[:,0]]-xy[restore[:,1]],axis=1)])
    static=np.concatenate([edges[permitted],repair_edges,local_edges])
    lengths=np.linalg.norm(xy[static[:,0]]-xy[static[:,1]],axis=1)
    fixed=np.column_stack([static,lengths])
    diagnostics={"graph_nodes":len(xy),"facility_edges":len(edges),"repair_edges":len(repair_edges),
                 "inferred_local_crossings":len(local_edges),"marked_crossings_found":len(x),
                 "marked_crossings_connected_primary":int((eligible&loc).sum()),
                 "additional_marked_crossings_sensitivity":int((~eligible&loc).sum()),
                 "base_edges_cut_at_unverified_road_crossings":int((~permitted).sum()),
                 "base_edges_restored_at_other_markings":len(marked_extra)}
    return xy,tree,fixed,explicit[eligible&loc],np.concatenate([explicit[~eligible&loc],relaxed_restore]),diagnostics


def connectors(points,tree,xy,barriers,limit):
    """Evaluate same-side straight approaches. Keep candidates within 5 m of the nearest usable approach."""
    all_i=[]; all_j=[]; all_d=[]
    for start in range(0,len(points),2500):
        point=points[start:start+2500]
        # Candidate nodes from several facilities and both sides. Only permitted same-side links survive.
        ds,ns=tree.query(point,k=32,distance_upper_bound=limit)
        i,k=np.where(np.isfinite(ds))
        ok=barriers.clear(point[i],xy[ns[i,k]])
        i,k=i[ok],k[ok]
        lengths=ds[i,k]
        best=np.full(len(point),np.inf)
        np.minimum.at(best,i,lengths)
        near=lengths<=best[i]+5
        all_i.append(i[near]+start);all_j.append(ns[i[near],k[near]]);all_d.append(lengths[near])
    return tuple(map(np.concatenate,[all_i,all_j,all_d]))


def shortest(xy,edges,stop_links):
    # Duplicate candidate edges can occur between the same nodes. Preserve the shortest cost.
    ext=len(xy)
    _,target,length=stop_links
    source=np.column_stack([np.full(len(target),ext),target,length])
    full=np.concatenate([edges,source])
    a,b=np.sort(full[:,:2].astype(np.int32),axis=1).T
    cost=full[:,2]
    order=np.lexsort((cost,b,a))
    a,b,cost=a[order],b[order],cost[order]
    keep=np.r_[True,(np.diff(a)!=0)|(np.diff(b)!=0)]
    graph=coo_matrix((cost[keep],(a[keep],b[keep])),shape=(ext+1,ext+1)).tocsr()
    return dijkstra(graph,directed=False,indices=ext,limit=BUDGET)[:-1]


def main():
    import json
    roads=streets()
    barriers=RoadBarriers(roads)
    stop=stops()
    stop=stop.loc[stop.intersects(CITY.buffer(BUDGET+20))]
    stop_xy=sh.get_coordinates(stop.geometry)
    homes_all=homes()
    air=cKDTree(stop_xy).query(sh.get_coordinates(homes_all.geometry))[0]
    addr=homes_all.iloc[np.flatnonzero(air<=BUDGET)]
    home_xy=sh.get_coordinates(addr.geometry)
    print("Residential locations",len(homes_all),"near active stops",len(addr),flush=True)
    xy,tree,fixed,marked,extra,diag=prepare_network(roads,barriers)
    print("Graph assembled",diag,flush=True)
    sl=connectors(stop_xy,tree,xy,barriers,20)
    hi,hj,hd=connectors(home_xy,tree,xy,barriers,60)
    good=np.unique(hi)
    flags={}
    for label,edges in [("primary",np.concatenate([fixed,marked])),("all_marked",np.concatenate([fixed,marked,extra]))]:
        distance=shortest(xy,edges,sl)
        final=np.full(len(addr),np.inf)
        np.minimum.at(final,hi,hd+distance[hj])
        flags[label]=final<=BUDGET+.00001
        # A valid path plus connectors must be at least the Euclidean distance, up to vertex rounding.
        assert not np.any(final+1<air[air<=BUDGET])
        if label=="primary":
            short=np.full(len(addr),np.inf)
            close=hd<=30
            np.minimum.at(short,hi[close],(hd+distance[hj])[close])
            flags["short_connector"]=short<=BUDGET+.00001
    linked=np.zeros(len(addr),bool);linked[good]=True
    weights=dict(nearby_residential_locations=np.ones(len(addr)),served_locations=flags["primary"],
                 served_all_marked=flags["all_marked"],served_short_connector=flags["short_connector"],
                 attached_locations=linked)
    df=window_sums(addr.geometry.to_numpy(),weights)
    df["residential_locations"]=window_sums(homes_all.geometry.to_numpy(),{"n":np.ones(len(homes_all))}).n
    for col,name in [("served_locations","transit_pct"),("served_all_marked","transit_all_marked_pct"),
                     ("served_short_connector","transit_short_connector_pct")]:
        df[name]=percent(df[col],df.nearby_residential_locations)
    df.to_csv(CACHE/"transit-results.csv")
    diag.update({k:int(v.sum()) for k,v in weights.items()})
    diag.update(dict(residential_locations=len(homes_all),active_stops_study_area=len(stop),
                     connected_stops=len(np.unique(sl[0]))))
    (OUT/"transit-diagnostics.json").write_text(json.dumps(diag,indent=2))
    print(diag,flush=True)

if __name__=="__main__":
    main()
