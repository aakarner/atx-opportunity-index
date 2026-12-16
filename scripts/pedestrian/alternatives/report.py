"""Generate maps, summary tables, and a standalone HTML comparison from the derived inputs."""
import base64
import html
import json
from itertools import combinations
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import ListedColormap, BoundaryNorm
from matplotlib.patches import Patch
from common import *

LABELS = {"major_pct":"Major-street frontage","sidewalk_pct":"All-street sidewalks",
          "confirmed_pct":"Walking environment · confirmed","transit_pct":"Continuous walk to transit"}
CANDIDATES = list(LABELS)[:4]
COLORS = ["#fbedd4","#e8c692","#9ac8b4","#4a9d93","#155c68"]
MISSING="#dadde0"
INK="#203c44"
CMAP=ListedColormap(COLORS)
NORM=BoundaryNorm([0,20,40,60,80,100.000001],CMAP.N)
EXAMPLES=[
    ("Ullrich Ave at Arroyo Seco","ULLRICH AVE","ARROYO SECO"),
    ("Avenue G at E 53rd St","AVE G","E 53RD ST"),
    ("E Riverside Dr at S Pleasant Valley Rd","E RIVERSIDE DR","S PLEASANT VALLEY RD"),
    ("W Rundberg Ln at N Lamar Blvd","W RUNDBERG LN","N LAMAR BLVD"),
    ("W Oltorf St at S Lamar Blvd","W OLTORF ST","S LAMAR BLVD"),
]


def get_examples(hexes,roads):
    examples=[]
    for label,a,b in EXAMPLES:
        x,y=[roads.loc[roads.name==v].geometry.union_all() for v in (a,b)]
        points=sh.get_parts(x.intersection(y))
        points=[p for p in points if p.geom_type=="Point"]
        assert len(points),label
        where=points[0]
        idx=hexes.index[hexes.intersects(where)]
        assert len(idx)==1
        examples.append((label,idx[0],where))
    return examples


def maps(df,highway):
    panels=[("major_pct","Major streets","Percent of frontage with a sidewalk or parallel path,\ncounting each side separately."),
            ("sidewalk_pct","All streets","Percent of street length with a sidewalk\non at least one side."),
            ("transit_pct","Continuous walk to transit","Eligible residential locations\nwith a modeled route")]
    supporting=[("confirmed_pct","Documented walking environment","Eligible street length with a documented facility or quiet traffic"),
                ("unknown_pct","Unresolved local streets","Percentage of street length that could still qualify"),
                ("transit_offer_pct","Homes near transit","Residential locations within ¼ mile straight-line"),
                ("transit_pct","Homes with a continuous walk","Among nearby homes · suitable-crossing scenario")]
    for name,heading,subtitle,info in [
        ("three-indicators",None,None,panels),
        ("context","What changes the interpretation?","Documented and unresolved local conditions, and the two stages of transit access",supporting)]:
        family = "Arial" if heading is None else plt.rcParams["font.family"]
        if heading is None:
            fig,axes=plt.subplots(1,len(info),figsize=(12.8,5.25))
            fig.subplots_adjust(left=.02,right=.98,bottom=.115,top=.855,wspace=.06)
        else:
            fig,axes=plt.subplots(2,2,figsize=(10,10.8))
            fig.subplots_adjust(left=.045,right=.97,bottom=.075,top=.838,hspace=.24,wspace=.03)
            fig.text(.055,.965,heading,fontsize=23,weight="bold",color=INK,va="top")
            fig.text(.055,.927,subtitle,fontsize=10,color="#445b61",va="top")
        bounds=df.total_bounds
        for ax,(col,title,desc) in zip(axes.flat,info):
            vals=df[col].to_numpy()
            color=[MISSING if not np.isfinite(v) else COLORS[min(int(max(v,0)//20),4)] for v in vals]
            df.plot(ax=ax,color=color,linewidth=.06,edgecolor="#ffffff")
            highway.plot(ax=ax,color="#344f55",linewidth=.45,alpha=.75)
            ax.set_xlim(bounds[0]-700,bounds[2]+700);ax.set_ylim(bounds[1]-500,bounds[3]+500)
            ax.set_axis_off()
            ax.set_title(title,fontsize=14,loc="left",fontweight="bold",fontfamily=family,color=INK,pad=30 if heading is None else 18)
            ax.text(0,1.012,desc,fontsize=9,fontfamily=family,transform=ax.transAxes,color="#425c62")
        legend=[Patch(facecolor=c,label=l) for c,l in zip(COLORS+ [MISSING],
                 ["0–<20%","20–<40%","40–<60%","60–<80%","80–100%","No estimate"])]
        legend_y = .009 if heading is None else .029
        fig.legend(handles=legend,loc="lower center",bbox_to_anchor=(.5,legend_y),ncol=6,frameon=False,prop={"family":family,"size":9})
        if heading is not None:
            fig.text(.5,.014,"North is up  ·  thin line shows I-35  ·  each hexagon displays its surrounding City-clipped neighborhood",ha="center",fontsize=8.5,color="#54696c")
        fig.savefig(OUT/(name+".png"),dpi=165,facecolor="white")
        plt.close(fig)


def write_csv(df,name):
    df.to_csv(OUT/(name+".csv"),index=False,float_format="%.6f")


def fmt(x,d=1):
    return "—" if pd.isna(x) else f"{x:,.{d}f}"


def tab(cols,rows):
    esc=lambda x:html.escape(str(x))
    return '<div class="scroll"><table><thead><tr>'+''.join('<th>'+esc(x)+'</th>' for x in cols)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+esc(x)+'</td>' for x in row)+'</tr>' for row in rows)+'</tbody></table></div>'


def figure(name):
    return "data:image/png;base64,"+base64.b64encode((OUT/(name+".png")).read_bytes()).decode()


def main():
    raw=gpd.read_file(GPKG,layer="primary_hex").set_index("h3_id").sort_index()
    baseline=raw[["geometry","total_population","major_coverage_pct","observed_area_share","inventory_observed","frontage_status"]]
    df=baseline.join(pd.read_csv(CACHE/"street-results.csv").set_index("h3_id"),validate="one_to_one")
    df=df.join(pd.read_csv(CACHE/"transit-results.csv").set_index("h3_id"),validate="one_to_one")
    df["major_pct"]=df.major_coverage_pct
    df["unknown_pct"]=df.possible_pct-df.confirmed_pct
    df["transit_offer_pct"]=percent(df.nearby_residential_locations,df.residential_locations)
    df["inventory_absent"]=~df.inventory_observed.astype(bool)
    df["transit_status"]=np.select([df.residential_locations==0,df.nearby_residential_locations==0,
                                  df.nearby_residential_locations<10],
                        ["No residential address locations","No nearby residential locations","Fewer than 10 nearby locations"],default="Available")
    df["major_status"]=df.frontage_status
    for col in list(LABELS)+["possible_pct","unknown_pct","transit_offer_pct","transit_all_marked_pct","transit_short_connector_pct"]:
        assert df[col].dropna().between(-1e-7,100+1e-7).all()
    assert len(df)==1029 and df.index.is_unique
    assert (df.confirmed_m+1e-5>=df.sidewalk_m).all()
    assert (df.confirmed_m+df.unresolved_local_m<=df.public_m+1e-5).all()
    assert (df.nearby_residential_locations<=df.residential_locations).all()
    assert (df.served_locations<=df.attached_locations).all()
    assert (df.served_short_connector<=df.served_locations).all() and (df.served_locations<=df.served_all_marked).all()
    city=pd.read_csv(OUT/"city-street-totals.csv").iloc[0]
    rt=json.loads((OUT/"transit-diagnostics.json").read_text())
    audited=pd.read_csv(OUT/"traffic-study-matches.csv")
    pooled=[100*city.major_served_m/city.major_frontage_m,100*city.sidewalk_m/city.public_m,100*city.confirmed_m/city.public_m,
            100*rt["served_locations"]/rt["nearby_residential_locations"]]
    common=df[list(LABELS)].dropna()
    summary=[]
    for (col,label),pool in zip(LABELS.items(),pooled):
        vals=df[col].dropna()
        summary.append(dict(metric=label,key=col,windows=len(vals),missing=len(df)-len(vals),
            q25=vals.quantile(.25),median=vals.median(),q75=vals.quantile(.75),common_median=common[col].median(),
            known_population_represented_pct=100*df.loc[vals.index,"total_population"].sum()/df.total_population.sum(),
            unduplicated_city_pct=pool))
    summary=pd.DataFrame(summary)
    comp=[]
    for a,b in combinations(LABELS,2):
        v=df[[a,b]].dropna()
        low=v.le(v.quantile(.25))
        comp.append(dict(a=a,b=b,n=len(v),spearman=v[a].corr(v[b],method="spearman"),
            common_n=len(common),common_spearman=common[a].corr(common[b],method="spearman"),
            low_a=int(low[a].sum()),low_b=int(low[b].sum()),low_both=int(low.all(axis=1).sum())))
    comp=pd.DataFrame(comp)
    write_csv(summary,"indicator-summary");write_csv(comp,"indicator-comparisons")
    write_csv(pd.DataFrame(df.drop(columns="geometry")).reset_index(),"neighborhood-results")
    df.reset_index().to_file(OUT/"neighborhood-results.gpkg",layer="walkability",driver="GPKG")
    roads=streets()
    examples=get_examples(df,roads)
    example=df.loc[[i for _,i,_ in examples]].drop(columns="geometry").reset_index()
    example.insert(0,"intersection",[x[0] for x in examples])
    write_csv(example,"example-neighborhoods")
    highway=roads[roads.name.str.fullmatch("[NS] IH 35 [NS]B")]
    maps(df,highway)
    summary_html=tab(["Measure","Scored / 1,029","25th–75th percentile","Median","Median on common sample","Citywide pooled"],
        [[r.metric,f"{r.windows:,}",f"{fmt(r.q25)}–{fmt(r.q75)}%",fmt(r.median)+"%",fmt(r.common_median)+"%",(fmt(r.unduplicated_city_pct)+"%" if pd.notna(r.unduplicated_city_pct) else "—")] for r in summary.itertuples()])
    matrix=[]
    for a in LABELS:
        row=[LABELS[a]]
        for b in LABELS:
            t=comp[((comp.a==a)&(comp.b==b))|((comp.b==a)&(comp.a==b))]
            row.append("—" if a==b else f"{t.spearman.iloc[0]:.3f} ({int(t.n.iloc[0])})")
        matrix.append(row)
    cor_html=tab(["Measure","Major streets","All streets","Environment¹","Transit"],matrix)
    ex_html=tab(["Intersection","Major frontage","All streets","Environment range","Walk to transit"],
        [[r.intersection,fmt(r.major_pct)+"%",fmt(r.sidewalk_pct)+"%",fmt(r.confirmed_pct)+"–"+fmt(r.possible_pct)+"%",
          f"{fmt(r.transit_pct)}% ({int(r.served_locations)}/{int(r.nearby_residential_locations)})" if r.nearby_residential_locations else "No nearby locations"] for r in example.itertuples()])
    decomposition=tab(["Street length across Austin","Miles","Share of eligible street miles"],
        [[name,fmt(city[k]/MILE),fmt(100*city[k]/city.public_m)+"%"] for k,name in [
            ("sidewalk_m","Sidewalk on at least one side"),("additional_path_m","Parallel path only"),
            ("additional_shared_m","Completed shared street only"),("additional_measured_quiet_m","Additional street qualifying from measured traffic"),
            ("unresolved_local_m","Local street with unresolved traffic conditions")]]+
        [["Remainder with no qualifying facility or traffic evidence of a quiet street",fmt((city.public_m-city.unresolved_local_m-city.confirmed_m)/MILE),fmt(100*(city.public_m-city.unresolved_local_m-city.confirmed_m)/city.public_m)+"%"]])
    sens=tab(["Transit routing scenario","Served residential locations","% of nearby locations","Neighborhood median"],
        [[name,f"{rt[k]:,}",fmt(100*rt[k]/rt["nearby_residential_locations"])+"%",fmt(df[c].median())+"%"] for name,k,c in [
        ("Shorter home connector (30 m)","served_short_connector","transit_short_connector_pct"),
        ("Primary (60 m, suitable-crossing proxy)","served_locations","transit_pct"),
        ("Also allow other active marked crossings","served_all_marked","transit_all_marked_pct")]])
    # Local SVG geometry and values make the report usable offline and portable by email.
    xmin,ymin,xmax,ymax=df.total_bounds
    def coords(point):
        return [round((point[0]-xmin)/100,2),round((ymax-point[1])/100,2)]
    features=[]
    for i,row in df.iterrows():
        fields=["major_pct","sidewalk_pct","confirmed_pct","transit_pct","possible_pct","unknown_pct","transit_offer_pct",
                "major_frontage_m","public_m","served_locations","nearby_residential_locations","residential_locations"]
        poly=np.array(row.geometry.exterior.coords)
        features.append([i," ".join(",".join(map(str,coords(p))) for p in poly),*[None if pd.isna(row[k]) else round(row[k],2) for k in fields]])
    js_data=json.dumps(features,separators=(',',':'))
    geography=f"0 0 {(xmax-xmin)/100:.2f} {(ymax-ymin)/100:.2f}"
    def rho(a,b):
        return comp.loc[(comp.a==a)&(comp.b==b),"spearman"].iloc[0]
    keys=list(LABELS)+["possible_pct","unknown_pct","transit_offer_pct"]
    labels=list(LABELS.values())+["Walking environment · possible","Unresolved local streets","Residential locations near transit"]
    options="".join(f'<option value="{i+2}">{html.escape(s)}</option>' for i,s in enumerate(labels))
    selects="".join(f'<option value="{i}">{html.escape(name)}</option>' for name,i,_ in examples)
    no_homes=int(df.residential_locations.eq(0).sum())
    no_transit=int((df.nearby_residential_locations.eq(0)&df.residential_locations.gt(0)).sum())
    few=int(df.nearby_residential_locations.between(1,9).sum())
    city_upper=100*(city.confirmed_m+city.unresolved_local_m)/city.public_m
    template=(Path(__file__).with_name("report-template.html")).read_text()
    replacements=dict(
        summary=summary_html,matrix=cor_html,examples=ex_html,components=decomposition,sensitivity=sens,
        primary_img=figure("three-indicators"),context_img=figure("context"),features=js_data,
        geography=geography,options=options,selects=selects,colors=json.dumps(COLORS),missing=MISSING,
        common=str(len(common)),rho23=fmt(rho("sidewalk_pct","confirmed_pct"),3),
        rho24=fmt(rho("sidewalk_pct","transit_pct"),3),rho12=fmt(rho("major_pct","sidewalk_pct"),3),
        rho14=fmt(rho("major_pct","transit_pct"),3),
        lower=fmt(pooled[2]),upper=fmt(city_upper),unknown=fmt(100*city.unresolved_local_m/city.public_m),
        width=fmt(df.unknown_pct.median()),study_miles=fmt(city.studied_local_m/MILE),
        local_miles=fmt(city.local_m/MILE),studies=str(len(audited)),matched=str(int((audited.matched_segments>0).sum())),
        homes=f'{rt["residential_locations"]:,}',nearby=f'{rt["nearby_residential_locations"]:,}',served=f'{rt["served_locations"]:,}',
        attached=f'{rt["attached_locations"]:,}',transit_pool=fmt(pooled[3]),stops=f'{rt["active_stops_study_area"]:,}',
        nomajor=str(int(df.major_frontage_m.eq(0).sum())),noroads=str(int(df.sidewalk_pct.isna().sum())),
        nohomes=str(no_homes),nostop=str(no_transit),small=str(few),
        noinv=str(int((df.inventory_absent&df.public_m.gt(0)).sum())),
        city1=fmt(pooled[0]),city2=fmt(pooled[1]),frontage=fmt(city.major_frontage_m/MILE,0),
        servedfrontage=fmt(city.major_served_m/MILE,0),sidemiles=fmt(city.sidewalk_m/MILE,0),roadmiles=fmt(city.public_m/MILE,0))
    for k,val in replacements.items():
        template=template.replace("{{"+k+"}}",val)
    assert "{{" not in template
    (OUT/"review.html").write_text(template)
    print(summary.to_string(index=False));print(comp.to_string(index=False));print(example[["intersection",*CANDIDATES,"possible_pct","nearby_residential_locations"]].to_string(index=False))


if __name__=="__main__":
    main()
