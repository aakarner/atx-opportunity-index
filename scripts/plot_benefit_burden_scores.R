# Current published scores; run from the repository root.
suppressPackageStartupMessages({library(jsonlite); library(ggplot2); library(dplyr)})
out <- 'output/benefit-burden-scores'
dir.create(out, recursive=TRUE, showWarnings=FALSE)
benefits <- fromJSON('site/assets/combined-benefits.json')
burdens <- fromJSON('site/assets/combined-burdens.json')
b <- as.data.frame(benefits$reference)
z <- as.data.frame(burdens$primary)
stopifnot(!anyDuplicated(z$id), !anyDuplicated(b[c('id','profile','scenario')]))
b <- b[b$scenario %in% c('drive','transit'), ]
stopifnot(all(b$id %in% z$id))
d <- left_join(b, z[c('id','combined_burden_score','overall_high','any_high','high_component_count','burden_status')], by='id')
names(d)[names(d)=='score'] <- 'benefit_score'
d$complete <- is.finite(d$benefit_score) & is.finite(d$combined_burden_score)
# Reference medians use all available scores on each axis, before pairwise omission.
burden_cut <- median(z$combined_burden_score, na.rm=TRUE)
cuts <- d |> group_by(profile, scenario) |> summarise(
  benefit_cut=median(benefit_score, na.rm=TRUE), burden_cut=burden_cut,
  total=n(), plotted=sum(complete), omitted=sum(!complete), .groups='drop')
d <- left_join(d, cuts, by=c('profile','scenario'))
d$quadrant <- ifelse(!d$complete, NA_character_, paste0(
  ifelse(d$benefit_score >= d$benefit_cut, 'High', 'Low'), ' benefit / ',
  ifelse(d$combined_burden_score >= d$burden_cut, 'high', 'low'), ' burden'))
d$flag <- ifelse(d$status=='incomplete' | is.na(d$overall_high), 'Incomplete',
  ifelse(d$status=='below' & d$overall_high, 'Both flags',
  ifelse(d$status=='below', 'Benefit minimum failed',
  ifelse(d$overall_high, 'Overall burden limit reached', 'Neither flag'))))
flag_levels <- c('Neither flag','Benefit minimum failed','Overall burden limit reached','Both flags')
d$flag <- factor(d$flag, levels=c(flag_levels,'Incomplete'))
profiles <- c(families='Families', older='Older adults', single='Single adults', supportive='Adult supportive housing', general='All destinations')
modes <- c(drive='Driving: 15 minutes', transit='Walking + transit: 45 minutes')
d$profile_label <- factor(profiles[d$profile], levels=profiles)
d$mode_label <- factor(modes[d$scenario], levels=modes)
cuts$profile_label <- factor(profiles[cuts$profile], levels=profiles)
cuts$mode_label <- factor(modes[cuts$scenario], levels=modes)
quad_levels <- c('Low benefit / high burden','High benefit / high burden',
                 'Low benefit / low burden','High benefit / low burden')
palette <- setNames(c('#B44949','#9968A4','#B68B36','#21847B'), quad_levels)
labels <- bind_rows(lapply(seq_len(nrow(cuts)), function(i) {
  c <- cuts[i,]; s <- d[d$profile==c$profile & d$scenario==c$scenario & d$complete,]
  data.frame(c, quadrant=quad_levels, x=c(2,98,2,98), y=c(98,98,2,2),
    hjust=c(0,1,0,1), vjust=c(1,1,0,0),
    label=paste0(c('LOW / HIGH','HIGH / HIGH','LOW / LOW','HIGH / LOW'), '\nn = ',
      vapply(quad_levels,function(q)sum(s$quadrant==q),integer(1))))
}))
counts <- d |> filter(complete) |> count(profile, scenario, quadrant, flag, .drop=TRUE)
write.csv(d, file.path(out,'scores_and_flags.csv'), row.names=FALSE, na='')
write.csv(cuts, file.path(out,'panel_thresholds.csv'), row.names=FALSE)
write.csv(counts, file.path(out,'scenario_counts.csv'), row.names=FALSE)
caption <- paste(
  'Dashed lines: unweighted medians of available scores (separate benefit median per panel; common burden median). Equality = high.',
  'Symbols retain current component rules: benefit flag = any required minimum failed; overall burden flag = at least two high components.',
  'High/low quadrants are relative comparisons, not eligibility thresholds. One high burden component remains in the accompanying CSV.',
  'Missing score pairs are omitted. Source: current site/assets/combined-benefits.json and combined-burdens.json.', sep='\n')
make_plot <- function(profile_set) {
  dat <- d[d$profile %in% profile_set & d$complete,]
  cc <- cuts[cuts$profile %in% profile_set,]
  ll <- labels[labels$profile %in% profile_set,]
  # Draw unflagged observations first so flagged points remain visible.
  dat <- dat[order(dat$flag),]
  ggplot(dat, aes(benefit_score, combined_burden_score)) +
    geom_vline(data=cc, aes(xintercept=benefit_cut), linetype='dashed', colour='#74818B', linewidth=.4) +
    geom_hline(yintercept=burden_cut, linetype='dashed', colour='#74818B', linewidth=.4) +
    geom_point(aes(colour=quadrant, shape=flag), size=1.8, alpha=.65, stroke=.7) +
    geom_label(data=ll, aes(x=x,y=y,label=label,hjust=hjust,vjust=vjust),
      inherit.aes=FALSE, size=3, lineheight=1.05, fill='white', colour='#344651', linewidth=0) +
    facet_grid(profile_label ~ mode_label) +
    scale_colour_manual(values=palette, guide='none') +
    scale_shape_manual(values=setNames(c(16,4,2,8),flag_levels), limits=flag_levels, drop=FALSE, name=NULL) +
    scale_x_continuous(limits=c(0,100), breaks=seq(0,100,25), expand=expansion(mult=.025)) +
    scale_y_continuous(limits=c(0,100), breaks=seq(0,100,25), expand=expansion(mult=.025)) +
    labs(title='Benefit and burden scores',
      subtitle='Four relative scenarios; symbols flag component minimums and overall burden limits',
      x='Benefit score (0–100; higher = more benefit)',
      y='Burden score (0–100; higher = more burden)',
      caption=paste0(paste(sprintf('%s, %s: %s plotted / %s omitted.',
        profiles[cc$profile],ifelse(cc$scenario=='drive','drive','transit'),cc$plotted,cc$omitted),collapse='  '), '\n',caption)) +
    guides(shape=guide_legend(nrow=1, override.aes=list(alpha=1,size=3,colour='#344651'))) +
    theme_minimal(base_size=12) + theme(
      plot.title=element_text(size=23,face='bold',colour='#213A46'),
      plot.subtitle=element_text(margin=margin(b=16)),
      panel.grid.minor=element_blank(), panel.grid.major=element_line(colour='#E9EDEF'),
      strip.text=element_text(face='bold'), legend.position='bottom',
      plot.caption=element_text(hjust=0,size=8.5,lineheight=1.3,margin=margin(t=10)),
      plot.margin=margin(18,20,18,20), panel.spacing=grid::unit(1,'lines'))
}
for(profile in names(profiles)) {
  p <- make_plot(profile)
  for(ext in c('png','svg')) ggsave(file.path(out,paste0(profile,'.',ext)),p,width=13,height=7.5,dpi=180,bg='white')
}
# Keep the overview caption compact; full omission counts are in the CSV and individual figures.
p <- make_plot(names(profiles)) + labs(caption=caption)
ggsave(file.path(out,'all_profiles.png'),p,width=13,height=4*length(profiles),dpi=180,bg='white')
ggsave(file.path(out,'all_profiles.svg'),p,width=13,height=4*length(profiles),bg='white')
stopifnot(sum(counts$n)==sum(d$complete), all(d$benefit_score[d$complete]>=0 & d$benefit_score[d$complete]<=100),
  all(d$combined_burden_score[d$complete]>=0 & d$combined_burden_score[d$complete]<=100))
write_json(list(inputs=lapply(c('site/assets/combined-benefits.json','site/assets/combined-burdens.json'),
  function(path) list(path=path,sha256=digest::digest(file=path,algo='sha256'))),
  quadrant_rule='Available-score unweighted medians; equality is high; not policy thresholds',
  burden_policy=burdens$policy), file.path(out,'provenance.json'), pretty=TRUE,auto_unbox=TRUE)
print(cuts)
cat('Figures and source tables written to',out,'\n')
