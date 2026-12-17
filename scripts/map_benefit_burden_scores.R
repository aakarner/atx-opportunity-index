# Map exactly the scores, flags and median splits used by the scatterplots.
# Run scripts/plot_benefit_burden_scores.R first when public assets change.
suppressPackageStartupMessages({library(sf); library(ggplot2); library(dplyr); library(jsonlite)})
out <- 'output/benefit-burden-scores'
provenance <- fromJSON(file.path(out,'provenance.json'))
for(i in seq_len(nrow(provenance$inputs))) stopifnot(
  digest::digest(file=provenance$inputs$path[i],algo='sha256')==provenance$inputs$sha256[i])
d <- read.csv(file.path(out,'scores_and_flags.csv'),stringsAsFactors=FALSE)
h <- st_read('output/components/benefits/benefits.gpkg','h8',quiet=TRUE) |> select(id) |> st_transform(26914)
city <- st_read('site/assets/city.geojson',quiet=TRUE) |> st_transform(26914)
stopifnot(!anyDuplicated(h$id),setequal(h$id,unique(d$id)))
# Clip only the displayed geometry; scores continue to describe full source hexes.
h <- suppressWarnings(st_intersection(h,st_union(city)))
stopifnot(!anyDuplicated(h$id),setequal(h$id,unique(d$id)))
places <- data.frame(name=c('Downtown','Airport','N Austin','S Austin','W Austin'),
  lon=c(-97.7431,-97.6664,-97.708,-97.796,-97.850),
  lat=c(30.2672,30.1975,30.423,30.170,30.340)) |>
  st_as_sf(coords=c('lon','lat'),crs=4326) |> st_transform(26914)
profiles <- c(families='Families',older='Older adults',single='Single adults',supportive='Adult supportive housing',general='All destinations')
modes <- c(drive='Driving: 15 minutes',transit='Walking + transit: 45 minutes')
quadrants <- c('Low benefit / high burden','High benefit / high burden',
  'Low benefit / low burden','High benefit / low burden')
flags <- c('Neither flag','Benefit minimum failed','Overall burden limit reached','Both flags')
palette <- c(setNames(c('#B44949','#9968A4','#B68B36','#21847B'),quadrants),
  setNames(c('#DEE9E6','#E3A644','#6D86AD','#722F4E'),flags),'Incomplete'='#B9BEC3')
q <- d; q$panel <- 'Score scenarios'; q$category <- ifelse(q$complete,q$quadrant,'Incomplete')
f <- d; f$panel <- 'Threshold flags'; f$category <- ifelse(f$complete,f$flag,'Incomplete')
dat <- bind_rows(q,f)
dat$category <- factor(dat$category,levels=c(quadrants,flags,'Incomplete'))
dat$panel <- factor(dat$panel,levels=c('Score scenarios','Threshold flags'))
dat$mode_label <- factor(modes[dat$scenario],levels=modes)
dat$profile_label <- factor(profiles[dat$profile],levels=profiles)
mapped <- left_join(h,dat,by='id',relationship='one-to-many')
stopifnot(nrow(mapped)==nrow(dat),!anyNA(mapped$category))
caption <- paste(
  'Scenario colors use the same median score splits as the scatterplots; equality is high. These are relative comparisons, not eligibility thresholds.',
  'Benefit flag: any required component minimum failed. Overall burden flag: at least two high components.',
  'Gray = incomplete score pair; known partial flags are retained in the CSV. White within the city boundary = no source hex.',
  'Hexes are clipped to Austin for display; scores describe full source hexes. Place labels are geographic references.', sep='\n')
base_map <- function(x) {
  ggplot() + geom_sf(data=city,fill='white',colour=NA) +
    geom_sf(data=x,aes(fill=category),colour=NA) +
    geom_sf(data=city,fill=NA,colour='#52636D',linewidth=.22) +
    geom_sf(data=places,shape=21,size=1.7,fill='white',colour='#243D48',stroke=.5) +
    geom_sf_text(data=places,aes(label=name),nudge_y=1000,size=2.7,colour='#20353F',fontface='bold') +
    scale_fill_manual(values=palette,name=NULL,drop=TRUE) + coord_sf(datum=NA) +
    theme_void(base_size=12) + theme(
      plot.title=element_text(size=23,face='bold',colour='#213A46',margin=margin(b=6)),
      plot.subtitle=element_text(margin=margin(b=14)),
      strip.text=element_text(face='bold',size=11,margin=margin(7,7,7,7)),
      legend.position='bottom',legend.text=element_text(size=9),
      legend.key.size=grid::unit(.35,'cm'),
      panel.spacing=grid::unit(.7,'lines'),plot.margin=margin(18,20,18,20),
      plot.caption=element_text(hjust=0,size=8.5,lineheight=1.3,margin=margin(t=12))) +
    guides(fill=guide_legend(ncol=3,byrow=TRUE))
}
for(profile in names(profiles)) {
  x <- mapped[mapped$profile==profile,]
  counts <- d[d$profile==profile,] |> group_by(scenario) |>
    summarise(available=sum(complete),missing=sum(!complete),.groups='drop')
  p <- base_map(x) + facet_grid(panel~mode_label) +
    labs(title=paste0(profiles[profile],': benefits and burdens across Austin'),
      subtitle='Top: four score scenarios   |   Bottom: current component threshold flags',
      caption=paste0(paste(sprintf('%s: %s complete / %s incomplete.',counts$scenario,counts$available,counts$missing),collapse='  '),'\n',caption))
  for(ext in c('png','svg')) ggsave(file.path(out,paste0(profile,'_map.',ext)),p,width=12,height=13,dpi=180,bg='white')
}
p <- base_map(mapped[mapped$panel=='Score scenarios',]) + facet_grid(profile_label~mode_label) +
  labs(title='Benefit and burden scenarios across Austin',subtitle='Current scores split at the same medians as the scatterplots',caption=caption)
ggsave(file.path(out,'all_profiles_map.png'),p,width=12,height=5.25*length(profiles),dpi=150,bg='white')
cat('Maps written to',out,'\n')
