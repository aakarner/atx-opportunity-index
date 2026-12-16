#!/usr/bin/env bash
# Publish only the static artifact to gh-pages; source stays on its review branch.
set -euo pipefail
repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$repo_root"
branch="$(git branch --show-current)"
target=.
if [[ "$branch" == codex/final-updates ]]; then
  target=final-updates
fi
if [[ -n "$(git status --porcelain -- site/)" ]]; then
  echo 'Commit the site changes before publishing so deployment.json identifies the deployed source.' >&2
  exit 1
fi
node_bin="${NODE_BIN:-node}"
"$node_bin" tests/test_web_mockup.mjs
"$node_bin" tests/test_combined_benefits.mjs
"$node_bin" tests/test_flood_eligibility.mjs
"$node_bin" tests/test_combined_burdens.mjs
"$node_bin" tests/test_score_comparison.mjs
if [[ ! -f site/assets/basemap.json ]]; then
  echo 'Configure the CARTO browser basemap first: Rscript scripts/site/configure_basemap.R [environment-file]' >&2
  exit 1
fi
publish_remote="$(git remote get-url origin)"
source_commit="$(git rev-parse HEAD)"
pages_dir="$(mktemp -d "${TMPDIR:-/tmp}/opportunity-pages.XXXXXX")"
trap 'rm -rf "$pages_dir"' EXIT
remote_branch="$(git ls-remote --heads "$publish_remote" gh-pages)"
if [[ -n "$remote_branch" ]]; then
  git clone --quiet --depth 1 --branch gh-pages "$publish_remote" "$pages_dir"
else
  git init --quiet --initial-branch=gh-pages "$pages_dir"
  git -C "$pages_dir" remote add origin "$publish_remote"
fi
publish_dir="$pages_dir/$target"
mkdir -p "$publish_dir"
# Refresh only the selected map. Root publications must retain the working copy.
rsync -a --delete --exclude=.git --exclude=/final-updates/ site/ "$publish_dir/"
# Content versions keep the stylesheet and module imports in sync for returning visitors.
"$node_bin" --input-type=module - "$publish_dir" <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const directory=process.argv[2];
const hash=file=>createHash('sha256').update(readFileSync(directory+'/'+file)).digest('hex').slice(0,12);
const dataVersion=createHash('sha256').update(['metadata.json','hexagons.json','tracts.geojson','city.geojson','benefits.json','school-zones.geojson','combined-benefits.json','flood-eligibility.json','flood-geometry.geojson','combined-burdens.json'].map(f=>hash('assets/'+f)).join('')).digest('hex').slice(0,12);
const versionImports=code=>code.replace(/from '\.\/([\w-]+\.mjs)'/g,(_,file)=>`from './${file}?v=${hash(file)}'`);
for(const file of ['benefits.mjs','combined-benefits.mjs','flood-eligibility.mjs','combined-burdens.mjs','score-comparison.mjs']){
  writeFileSync(directory+'/'+file,versionImports(readFileSync(directory+'/'+file,'utf8')));
}
const app=readFileSync(directory+'/app.mjs','utf8').replace("const DATA_VERSION='local'",`const DATA_VERSION='${dataVersion}'`);
writeFileSync(directory+'/app.mjs',versionImports(app));
const html=readFileSync(directory+'/index.html','utf8')
  .replace('href="style.css"',`href="style.css?v=${hash('style.css')}"`)
  .replace('src="app.mjs"',`src="app.mjs?v=${hash('app.mjs')}"`);
writeFileSync(directory+'/index.html',html);
JS
printf '{"source_commit":"%s"}\n' "$source_commit" > "$publish_dir/deployment.json"
git -C "$pages_dir" add --all -- "$target"
if git -C "$pages_dir" diff --cached --quiet; then
  echo 'Published artifact is already current.'
  exit 0
fi
git -C "$pages_dir" commit -m "Publish opportunity map at $target from $source_commit"
git -C "$pages_dir" push origin gh-pages
