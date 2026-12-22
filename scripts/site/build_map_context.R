# From the repository root: Rscript scripts/site/build_map_context.R
# These are display features only. Do not use them to compute exposure or scores.
suppressPackageStartupMessages(library(sf))
source_dir <- "scripts/aadt"
pages <- list.files(file.path(source_dir, "source"), "^roads_.*geojson$", full.names = TRUE)
roads <- do.call(rbind, lapply(pages, st_read, quiet = TRUE))
local <- st_transform(st_read(file.path(source_dir, "aadt_austin_only.gpkg"), quiet = TRUE), 4326)

# Use a single TxDOT through line per highway, including its tolled sections.
# The Austin extract also has Loop 360 and parts of 290 and 71 absent from
# the high-volume snapshot.
route <- function(id, data = roads) {
  st_geometry(data[data$RTE_NM %in% paste0(id, "-KG"), ])
}
west71 <- route("SH0071", local)
west71 <- west71[vapply(west71, function(line) st_bbox(line)["xmax"] < -97.86, logical(1))]
east71 <- route(c("SH0071", "TL0071"))
east71 <- east71[vapply(east71, function(line) st_bbox(line)["xmin"] > -97.8, logical(1))]
east290 <- route("TL0290")
east290 <- east290[vapply(east290, function(line) st_bbox(line)["xmin"] > -97.59, logical(1))]

# The municipal clip omits a kilometre of Loop 360. Follow the bend between
# the clipped endpoints using the Austin street network (2026-11-23,
# segments 2042893, 3501383 and 2040760), generalized for the overview.
crossing <- st_sfc(st_linestring(rbind(
  c(-97.82581, 30.30413), c(-97.82722, 30.30129), c(-97.82756, 30.30081),
  c(-97.82783, 30.29840), c(-97.82820, 30.29498)
)), crs = 4326)
lines <- list(
  "I-35" = route("IH0035"),
  "MoPac" = route("SL0001"),
  "US 183" = route(c("US0183", "TL0183", "TL0183A")),
  "US 290" = c(route("US0290"), route("TL0290", local), east290),
  "Loop 360" = c(route("SL0360", local), crossing),
  "SH 71" = c(west71, east71),
  "SH 130" = route("SH0130"),
  "SH 45" = route("SH0045")
)
water <- st_read(file.path(source_dir, "water.gpkg"), quiet = TRUE)
water <- water[water$fullname %in% c("Colorado Riv", "Lk Travis", "Lk Austin", "Walter E Long Lk"), ]

# Work in metres. Keep the river continuous and omit isolated slivers.
bounds <- st_as_sfc(st_bbox(c(xmin = -98.03, ymin = 30.04, xmax = -97.49, ymax = 30.56), crs = 4326))
clip <- function(x) st_intersection(st_transform(x, 26914), st_transform(bounds, 26914))
highways <- lapply(lines, function(x) {
  paths <- st_cast(st_line_merge(st_combine(clip(x))), "LINESTRING")
  st_combine(st_simplify(paths[as.numeric(st_length(paths)) > 700], dTolerance = 7))
})
lakes <- st_cast(st_union(clip(st_geometry(water))), "POLYGON")
lakes <- st_combine(st_simplify(lakes[as.numeric(st_area(lakes)) > 1e5], dTolerance = 14))

# Use the pipeline's statewide Census tracts before clipping to Austin.
# Include whole neighboring counties so borders continue across the zoomed-out map.
source("R/tract_sources.R")
spec <- yaml::read_yaml("config/pipeline.yml")$census
tract_files <- acquire_census_boundary("tracts", spec)
tracts <- st_read(tract_files[1], quiet = TRUE) |> st_transform(26914)
center <- st_centroid(st_transform(bounds, 26914))
nearby <- st_is_within_distance(center, tracts, dist = 100000)[[1]]
region <- tracts[tracts$COUNTYFP %in% tracts$COUNTYFP[nearby], ]
counties <- aggregate(region["COUNTYFP"], list(code = region$COUNTYFP), length)
travis <- st_simplify(st_geometry(counties[counties$code == "453", ]), dTolerance = 75)
# Merge shared edges before simplifying so each county line is drawn once.
borders <- st_boundary(st_geometry(counties)) |> st_union() |> st_line_merge() |>
  st_simplify(dTolerance = 75)

context <- st_sf(name = c(names(lines), "Water", "Travis", "County boundaries"),
                 kind = c(rep("road", length(lines)), "water", "county", "boundary"),
                 geometry = do.call(c, c(unname(highways), list(lakes, travis, borders))))
stopifnot(!any(st_is_empty(context)), all(st_is_valid(context)))
st_write(st_transform(context, 4326), "site/assets/map-context.geojson", delete_dsn = TRUE,
         layer_options = c("RFC7946=YES", "COORDINATE_PRECISION=5"), quiet = TRUE)
