"""Estimate sidewalk frontage and street coverage, and bound the quiet-street alternative."""
import re
import subprocess
import networkx as nx
from scipy.spatial import cKDTree
from common import *
from major_frontage import adjacent_facilities, opposing


def match_studies(roads):
    txt = subprocess.check_output(["pdftotext","-layout",str(RAW/"speed_study.pdf"),"-"],text=True)
    section = txt.split("Street Width: 30 feet",1)[1].split("Speed as a Function",1)[0]
    rows = []
    for row in section.splitlines():
        parts = re.split(r"\s{2,}",row.strip())
        if len(parts)==7 and parts[3] in {"30","40","44"}:
            rows.append(parts)
    assert len(rows)>85
    speed = np.full(len(roads),np.nan)
    volume = speed.copy()
    groups = roads.groupby("name").indices
    aliases = {"MANCHACA RD":"MENCHACA RD","MT VERNON DR":"MOUNT VERNON DR",
               "CANNONLEAGUE DR":"CANNON LEAGUE DR","TUMBLEWWED DR":"TUMBLEWEED DR",
               "FIRST VIEW DR":"FIRSTVIEW DR","TEXAS OAKS":"TEXAS OAKS DR",
               "SHOAL CREEK":"SHOAL CREEK BLVD","IH 35 FRONTAGE RD":"N IH 35 SVRD SB",
               "STONEWAY":"STONEWAY DR","HANCOCK ST":"HANCOCK DR","W FRANCES":"W FRANCES PL",
               "PALACE PKWY DR":"PALACE PKWY","DEATON HILL":"DEATONHILL DR","COLONY LOOP":"COLONY LOOP DR",
               "FREIDRICH LN":"FREIDRICH LN","WEST FRANCES":"W FRANCES PL"}
    def lookup(name):
        name = normal(name)
        if name not in groups:
            name = aliases.get(name,name)
        if name in groups:
            return groups[name]
        return np.asarray([idx for direction in ('N ','S ','E ','W ') for idx in groups.get(direction+name,[])],dtype=int)
    audit=[]
    for street, start, end, width, adt, limit, pct in rows:
        ind, frm, to = map(lookup,(street,start,end))
        used=[]
        if len(ind) and len(frm) and len(to):
            graph = nx.Graph()
            for i in ind:
                g=roads.geometry[i]
                a,b=(tuple(np.round(g.coords[j],1)) for j in (0,-1))
                graph.add_edge(a,b,road=i,length=g.length)
            nodes=list(graph)
            pts=sh.points(np.asarray(nodes))
            def anchors(indices):
                dist=sh.distance(pts,sh.union_all(roads.geometry.to_numpy()[indices]))
                return [nodes[i] for i in np.flatnonzero(dist<=min(15,float(np.min(dist))+1))]
            candidates=[]
            for a in anchors(frm):
                for b in anchors(to):
                    if a!=b and nx.has_path(graph,a,b):
                        path=nx.shortest_path(graph,a,b,weight="length")
                        candidates.append((nx.path_weight(graph,path,"length"),path))
            if candidates:
                path=min(candidates,key=lambda pair:pair[0])[1]
                used=[graph[a][b]["road"] for a,b in zip(path,path[1:])]
                speed[used]=np.fmax(speed[used],float(pct))
                volume[used]=np.fmax(volume[used],float(adt))
        audit.append(dict(street=street,start=start,end=end,vehicles_per_day=adt,p85_mph=pct,matched_segments=len(used)))
    pd.DataFrame(audit).to_csv(OUT/"traffic-study-matches.csv",index=False)
    return speed,volume


def main():
    roads=streets()
    speed,vol=match_studies(roads)
    roads["speed85"]=speed;roads["vehicle_day"]=vol
    roads.loc[roads.local & (roads.speed85<=20) & (roads.vehicle_day<1000)].to_file(CACHE/"observed_quiet.gpkg",driver="GPKG")
    r=roads.loc[roads.public].reset_index(drop=True)
    f=facilities()
    trails=read_pages(RAW,"trails_*.geojson").explode(index_parts=False)
    trails["kind"]="SHARED_USE_PATH"
    trails["name"]=""
    f=pd.concat([f,trails[["name","kind","geometry"]]],ignore_index=True)
    a,b,weight,owner=segment_arrays(r.geometry.to_numpy(),8)
    mid=(a+b)/2
    u=(b-a)/weight[:,None]
    flags=adjacent_facilities(r,f,mid,u,owner)
    side=flags[:,:2]|flags[:,2:4]
    paths=side|flags[:,4:6]
    partner,median_left=opposing(r,mid,u,owner)
    pairs=partner>=0
    outer=median_left.astype(int)
    ix=np.arange(len(mid))
    # For a paired carriageway its outside frontage is the right side when the median is on the left.
    sidewalk=side.any(axis=1)
    haspath=paths.any(axis=1)
    shared=flags[:,6].copy()
    for values,sides in [(sidewalk,side),(haspath,paths)]:
        values[pairs]=sides[ix[pairs],outer[pairs]] | sides[partner[pairs],outer[partner[pairs]]]
    shared[pairs] |= shared[partner[pairs]]
    major=r.major.to_numpy()[owner]
    frontage=np.where(pairs,1,2)*weight*major
    served=np.where(pairs,paths[ix,outer].astype(int),paths.sum(axis=1))*weight*major
    weight=weight*np.where(pairs,.5,1)
    v=r.vehicle_day.to_numpy()[owner]
    s=r.speed85.to_numpy()[owner]
    local=r.local.to_numpy()[owner]
    quiet=local & (s<=20) & (v<1000)
    traffic_unknown=local & ~(s>20) & ~(v>=1000) & ~(quiet)
    only_path=~sidewalk & haspath
    only_shared=~haspath & shared
    only_quiet=~haspath & ~shared & quiet
    unresolved=~haspath & ~shared & traffic_unknown
    base=sidewalk|only_path|only_shared|only_quiet
    # Half-mile windows overlap. Compute the union totals independently for citywide context.
    weights=dict(public_m=weight,major_frontage_m=frontage,major_served_m=served,
        sidewalk_m=weight*sidewalk,additional_path_m=weight*only_path,
        additional_shared_m=weight*only_shared,additional_measured_quiet_m=weight*only_quiet,
        confirmed_m=weight*base,unresolved_local_m=weight*unresolved,
        studied_local_m=weight*(local & np.isfinite(v) & np.isfinite(s)),local_m=weight*local,
        paired_road_m=weight*pairs)
    pts=sh.points(mid)
    df=window_sums(pts,weights)
    inside=sh.contains_xy(CITY,mid[:,0],mid[:,1])
    pd.DataFrame([{k:val[inside].sum() for k,val in weights.items()}]).to_csv(OUT/"city-street-totals.csv",index=False)
    df["major_pct"]=percent(df.major_served_m,df.major_frontage_m)
    df["sidewalk_pct"]=percent(df.sidewalk_m,df.public_m)
    df["confirmed_pct"]=percent(df.confirmed_m,df.public_m)
    df["possible_pct"]=percent(df.confirmed_m+df.unresolved_local_m,df.public_m)
    df.to_csv(CACHE/"street-results.csv")
    print("Completed street windows",len(df),flush=True)


if __name__=="__main__":
    main()
