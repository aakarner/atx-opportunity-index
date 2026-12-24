import {indexBurdens,assessBurden,burdenStyle,burdenFlagged,burdenColor,burdenLegend,burdenComponentLabels,burdenProfile,tractBurdenValue,tractBurdenLegend,tractBurdenProfile} from './combined-burdens.mjs?v=04d13e0767ce';
import {medianScore,scoreGroup,scoreGroups,thresholdFlags} from './score-comparison.mjs?v=a8f518d1e6f3';
import {columnRows,assessBenefits,aggregateTract,normalizedWeights,requiredDomains,combinedStyle,combinedProfile,tractCombinedProfile,statusLabels,statusColors,jobRule,benefitMeasures,componentAssessment,componentRule} from './combined-benefits.mjs?v=77fc4fbe3e5c';
import {finite, locate, indexHexEdges, flaggedEdges, candidates, escapeHTML as esc} from './logic.mjs?v=c59f45a06a6d';
import {profileLabels, modeLabels, records, basketColor, palette, differenceColors, benefitProfile, schoolAssignment} from './benefits.mjs?v=1a482a992898';
let benefitData, schools, benefitHex, benefitTracts, benefitSeries, refreshProfile;
let combinedData, combinedOrigins, tractWeights, tractCoverage, assessments=new Map(), tractAssessments=new Map();
const selection={profile:'families',mode:'walk_transit',measure:'combined',display:'score',weights:null};
let componentHex,componentTracts,originSchools;
const explorerMinutes={};
const DATA_VERSION='a7a6d6fd6008';
const $=id=>document.getElementById(id), fmt=(v,d=0)=>finite(v)?v.toLocaleString('en-US',{maximumFractionDigits:d}):'Unavailable';
const mapViews=['benefits','burdens','combined'];
let map, metadata, tracts, city, hexes, tractLayer, hexLayer, selected, controller, searchSequence=0;
let dimension=mapViews.includes(location.hash.slice(1))?location.hash.slice(1):'benefits';
let thresholdLayer,hexEdges;
let burdenMeasure='combined', burdenIndex, burdenAssessments=new Map();
const medians={benefit:null,burden:null}, customCuts={benefit:null,burden:null};
const breakpoint=axis=>medians[axis]===null?null:(customCuts[axis]??medians[axis]);
const benefitFor=id=>(tractCoverage.has(id)?tractAssessments:assessments).get(id)?.score;
const burdenFor=id=>tractCoverage.has(id)?burdenIndex.tracts.primary.get(id)?.combined_burden_score:burdenAssessments.get(id)?.score;
const groupFor=id=>scoreGroup(benefitFor(id),burdenFor(id),breakpoint('benefit'),breakpoint('burden'));
const flagsFor=id=>thresholdFlags(assessments.get(id),burdenAssessments.get(id));
const outlineRules={
 benefits:{color:statusColors.below,flagged:id=>(componentHex??assessments).get(id)?.status==='below'},
 burdens:{color:'#98422c',flagged:id=>burdenFlagged(burdenAssessments.get(id),burdenMeasure)},
 combined:{color:'#29222f',flagged:id=>flagsFor(id).flagged}
};
function refreshBurdenAssessments(){
 burdenAssessments=new Map([...burdenIndex.primary].map(([id,r])=>[id,assessBurden(r,burdenIndex.data.policy)]));
}
const geocoder='https://maps.austintexas.gov/arcgis/rest/services/Geocode/COA_Locator/GeocodeServer/findAddressCandidates';
const emptyProfile=$('profile').innerHTML;
const exploringDestinations=()=>dimension==='benefits' && selection.measure==='destinations' && selection.display!=='score';
const jobScenario=()=>selection.mode==='walk_transit'?'transit':'drive';
function refreshAssessments(){
 assessments=new Map();tractAssessments=new Map();
 if(combinedData.spec.presets[selection.profile]){
   for(const [id,row] of combinedOrigins)assessments.set(id,assessBenefits(row,selection.profile,jobScenario(),combinedData.spec,benefitData.spec,selection.weights));
 }
 if(!assessments.size)return;
 for(const [id,coverage] of tractCoverage)tractAssessments.set(id,aggregateTract(tractWeights.get(id),assessments,coverage));
}
function refreshComponent(){
 componentHex=null;componentTracts=null;
 if(dimension!=='benefits'||selection.measure==='combined'||exploringDestinations())return;
 componentHex=new Map();componentTracts=new Map();
 for(const [id,row] of combinedOrigins){
   componentHex.set(id,componentAssessment(selection.measure,assessments.get(id),row,combinedData.spec));
 }
 for(const [id,coverage] of tractCoverage){
   componentTracts.set(id,aggregateTract(tractWeights.get(id),componentHex,coverage));
 }
}

function status(text,error=false,routine=false){
 const message=$('status');
 message.textContent=text;
 message.classList.toggle('routine',routine);
 message.classList.toggle('error',error);
}
function clearSelection(){refreshProfile=null;selected?.clearLayers();$('profile').innerHTML=emptyProfile;}
function cancelSearch(){searchSequence++;controller?.abort();controller=null;$('search').disabled=false;$('results').replaceChildren();}
function profileFrame(title,subtitle,body){$('profile').innerHTML=`<button class="close-profile" aria-label="Close location profile">×</button><span class="eyebrow">${esc(subtitle)}</span><h2>${esc(title)}</h2>${body}`;$('profile').querySelector('.close-profile').addEventListener('click',clearSelection);}
function schoolDiffers(school,origin){
 return school && origin && (school.campus_id!==origin.campus_id || school.status!==origin.status);
}
function missedMinimumText(key,domain){
 const spec=combinedData.spec;
 if(key==='education')return `Growth at the mapped school is ${fmt(domain.value)}. The minimum is ${fmt(spec.education.minimum_growth)}.`;
 if(key==='jobs'){
   const rule=jobRule(jobScenario(),spec);
   return `${domain.detail}. The minimum is ${fmt(rule.full_credit_jobs*spec.jobs.minimum_fraction)}.`;
 }
 return `${domain.detail}. ${domain.minimum} required.`;
}
function thresholdProfile(id){
 const {missedMinimums,highBurdens}=flagsFor(id);
 const benefit=assessments.get(id),burden=burdenAssessments.get(id);
 const reasons=missedMinimums.map(key=>
   `<li><strong>${benefitMeasures[key]} below minimum</strong><br>${esc(missedMinimumText(key,benefit.domains[key]))}</li>`);
 if(highBurdens.length){
   const names=highBurdens.map(k=>burdenComponentLabels[k]).join(' · ');
   reasons.push(`<li><strong>${highBurdens.length} high burden indicators</strong><br>${esc(names)}</li>`);
 }
 const incomplete=benefit.missing.length || burden.missing.length;
 return `<section class="review-summary"><h4 class="eyebrow">Review flags</h4>
   ${reasons.length?`<ul class="threshold-reasons">${reasons.join('')}</ul>`:'No confirmed review flags.'}
   ${burden.high.length===1?`<p class="small">One high indicator (${esc(burdenComponentLabels[burden.high[0]])}). A burden flag requires at least two.</p>`:''}
   ${incomplete?'<p class="small">Some measures are missing. Only confirmed flags are shown.</p>':''}</section>`;
}
function comparisonProfile(id){
 const tract=tractCoverage.has(id),group=scoreGroups[groupFor(id)];
 function scoreRow(label,value,cut){
   let note='';
   if(finite(value)&&finite(cut)){
     note=value!==cut && fmt(value,2)===fmt(cut,2)
       ? (value<cut?'Low · just below cutoff':'High · just above cutoff')
       : `${value>=cut?'High':'Low'} · cutoff ${fmt(cut,2)}`;
   }
   return `<div><dt>${label}</dt><dd>${fmt(value,2)}</dd><dd>${note}</dd></div>`;
 }
 return `<div class="eyebrow">Map color · ${tract?'Tract mean':'Hexagon'}</div>
   <h3 class="comparison-result"><svg width="20" height="22" viewBox="0 0 24 26" aria-hidden="true"><path d="M12 1L22 7V19L12 25L2 19V7Z" fill="${group.color}"/></svg>${group.label}</h3>
   <dl class="score-lines">${scoreRow('Benefits',benefitFor(id),breakpoint('benefit'))}
   ${scoreRow('Burdens',burdenFor(id),breakpoint('burden'))}</dl>
   ${tract?'<p class="small">Review flags apply to individual hexagons.</p>':thresholdProfile(id)}`;
}
function componentProfile(id,isHex,school){
 const {measure,mode}=selection;
 const result=(isHex?componentHex:componentTracts).get(id);
 const title=benefitMeasures[measure];
 const score=finite(result?.score)?`${fmt(result.score,1)} <small>/ 100</small>`:'Unavailable';
 const header=`<div class="metric-label">${title} · ${isHex?'Hexagon score':'Tract mean'}</div><div class="metric-value">${score}</div>`;
 if(!isHex)return `<section class="combined-score">${header}
   <p class="small">Resident-weighted mean for this component. ${finite(result?.completeShare)?fmt(result.completeShare,1)+'% of represented residents have a score.':'No known residents with a score.'}</p>
   ${finite(result?.meets)?`<p class="small">${fmt(result.meets,1)}% of represented residents meet this minimum.</p>`:''}</section>`;
 if(!result)return `<section class="combined-score">${header}</section>`;
 const {domain,status}=result;
 const label={meets:'Meets minimum',below:'Below minimum',incomplete:'Incomplete'}[status];
 const time=measure==='destinations'?` · ${selection.minutes} minutes`:'';
 let detail=`<p>${esc(domain.detail)}</p><p class="small">${modeLabels[mode]}${time} · ${esc(domain.minimum)}</p>`;
 if(measure==='education'){
   const origin=originSchools.get(id);
   const changed=schoolDiffers(school,origin);
   detail=`<p><strong>${esc(origin.campus_name||origin.status)}</strong>${origin.district_name?' · '+esc(origin.district_name):''}</p>
     <p class="small">${finite(domain.value)?'Growth for economically disadvantaged students was '+fmt(domain.value):esc(origin.campus_name?origin.status:'Growth unavailable')}.</p>
     <p class="small">${esc(domain.minimum)}</p>
     ${domain.smallSample?'<p class="notice">Small sample at the mapped school. The score is retained.</p>':''}
     ${origin.boundary_year_basis?.includes('approximate')?'<p class="notice">Approximate attendance boundary. Confirm assignments with Lake Travis ISD.</p>':''}
     ${changed?`<p class="notice">Selected point · <strong>${esc(school.campus_name||school.status)}</strong>${finite(school.subgroup_growth)?' · growth '+fmt(school.subgroup_growth):''}<br>The family profile uses this assignment. The map uses the school at the hexagon’s routing origin.</p>`:''}`;
 }
 return `<section class="combined-score">${header}<span class="minimum-status ${status}">${label}</span>${detail}</section>`;
}
function values(row,isHex,point=null,comparisonId=row?.id){
 const scores=(isHex?benefitHex:benefitTracts).get(row?.id);
 const access=benefitProfile(scores,selection,benefitData.spec,isHex,schools,point,benefitSeries,row);
 const canScore=!!combinedData.spec.presets[selection.profile];
 const school=point&&(selection.profile==='families'||(componentHex&&selection.measure==='education'))?schoolAssignment(schools,point):null;
 const assessment=canScore&&isHex?assessBenefits(combinedOrigins.get(row?.id),selection.profile,jobScenario(),combinedData.spec,benefitData.spec,selection.weights,school):null;
 const score=canScore?(isHex?combinedProfile(assessment,selection.profile,jobScenario(),!!selection.weights):tractCombinedProfile(tractAssessments.get(row?.id))):'';
 const burden=isHex?burdenProfile(burdenIndex.primary.get(row?.id),burdenAssessments.get(row?.id)):tractBurdenProfile(burdenIndex.tracts.primary.get(row.id));
 const combinedDetail=`<details><summary>Combined benefit score · ${profileLabels[selection.profile]} · ${modeLabels[selection.mode]}</summary>${score}</details>`;
 const accessDetail=`<details><summary>${selection.profile==='families'?'Destinations, jobs and school details':'Destination and job details'}</summary>${access}</details>`;
 const benefits=componentHex?componentProfile(row?.id,isHex,school)+combinedDetail+accessDetail:
   exploringDestinations()?access+combinedDetail:score+accessDetail;
 let body;
 if(dimension==='combined' && comparisonId){
   const comparison=`<section class="metric-block" id="score-comparison" data-id="${esc(comparisonId)}">${comparisonProfile(comparisonId)}</section>`;
   const origin=originSchools.get(row?.id);
   const changed=schoolDiffers(school,origin);
   const schoolNote=changed?`<p class="notice">The hexagon uses ${esc(origin.campus_name||origin.status)}. The selected point uses ${esc(school.campus_name||school.status)}. See the benefit details for this point.</p>`:'';
   const label=isHex?'at the selected point':'for this tract';
   body=`${comparison}${schoolNote}<details><summary>Benefit details ${label}</summary>${benefits}</details><details><summary>Burden details ${isHex?'for this hexagon':'for this tract'}</summary>${burden}</details>`;
 }else if(dimension==='burdens'){
   body=burden+'<details><summary>Benefits at this location</summary>'+benefits+'</details>';
 }else body=benefits+burden;
 return `${body}
 <details><summary>Additional source context</summary><dl class="components"><div><dt>Cancer-weighted concentration</dt><dd>${fmt(row?.rsei_cancer,1)}</dd></div><div><dt>Noncancer-weighted concentration</dt><dd>${fmt(row?.rsei_noncancer,1)}</dd></div><div><dt>RSEI model coverage</dt><dd>${finite(row?.rsei_coverage)?fmt(row.rsei_coverage*100,1)+'%':'Unavailable'}</dd></div></dl><p>Cancer and noncancer measures are separate diagnostics; do not add them to the total. No health or safety determination is made.</p><p>Access method: ${esc(row?.access_method||'Unavailable')}. RSEI: area-weighted ${isHex?'full hexagon':'city-clipped tract'} mean from the native EPA grid.</p><p>2023 jobs · June 2026 routing/transit snapshot · July 13 morning departures · 2022 RSEI v2.3.12. Values are rounded for display; flags use full precision.</p></details><button class="print">Print location profile</button>`;
}
function enablePrint(){ $('profile').querySelector('.print')?.addEventListener('click',()=>window.print());}
// Print the full assessment, then restore the reader's expanded sections.
window.addEventListener('beforeprint',()=>{
 for(const section of document.querySelectorAll('.is-combined #profile details:not([open])')){
   section.dataset.printOnly='';
   section.open=true;
 }
});
window.addEventListener('afterprint',()=>{
 for(const section of document.querySelectorAll('#profile details[data-print-only]')){
   section.open=false;
   delete section.dataset.printOnly;
 }
});
function showHex(lon,lat,label,zoom=true,matchType=''){
 clearSelection();document.querySelector('.examples').open=false;document.querySelector('.explorer').scrollTop=0;const result=locate(lon,lat,city,tracts,hexes,h3);
 const boundary=h3.cellToBoundary(result.id);L.polygon(boundary,{pane:'selection',className:'selected-hex',color:'#243f50',weight:3,fillOpacity:.08,dashArray:result.row?null:'6 5',interactive:false}).addTo(selected);
 L.marker([lat,lon],{icon:L.divIcon({className:'',html:'<div class="selected-pin"></div>',iconSize:[14,14],iconAnchor:[7,7]}),interactive:false,keyboard:false}).addTo(selected);
 let note=!result.inCity?'Outside the Austin study boundary. No project flags are assigned.':!result.row?'No access origin is available for this hexagon. Component values and flags are unavailable.':null;
 refreshProfile=()=>{
   const comparisonId=($('hex-mode').checked?result.row?.id:result.tract?.id)??null;
   const coords=`<p class="small">${lat.toFixed(6)}, ${lon.toFixed(6)}${matchType?' · Locator match: '+esc(matchType):''}</p><p class="small">${result.tract?'Tract '+esc(result.tract.id)+' · approximate boundary lookup':result.inCity?'Tract context unavailable near boundary':'Outside study area'}</p>`;
   profileFrame(label,'Hexagon profile',`<p class="id">H8 · ${esc(result.id)}</p>${dimension==='combined'?'':coords}${note?`<p class="notice">${note}</p>`:''}${values(result.row,true,result.inCity?[lon,lat]:null,comparisonId)}${dimension==='combined'?coords:''}<p class="small">Access describes the containing hexagon. Elementary assignment uses the selected point; map scores use each hexagon’s origin, so school-boundary locations may differ. Selected cell is outlined in dark blue.</p>`);
   enablePrint();
 };
 refreshProfile();$('profile').scrollTop=0;status(note||'Hexagon selected. The profile shows its component values and flags.',!!note,!note);
 if(zoom)map.setView([lat,lon],15,{animate:false});
 if(window.innerWidth<=1000)$('profile').scrollIntoView({behavior:'smooth',block:'start'});
}
function showTract(feature,latlng){
 clearSelection();cancelSearch();status('Tract selected. Search an address for its hexagon profile.',false,true);const p=feature.properties;L.geoJSON(feature,{pane:'selection',style:{color:'#243f50',weight:3,fillOpacity:.04},interactive:false}).addTo(selected);
 profileFrame('Tract '+p.id,'Tract profile',`${values(p,false)}${p.access_method.includes('fallback')?'<p class="notice">Access uses a fallback aggregation method for this tract. See component detail.</p>':''}<p class="small">Values can vary within the city-clipped tract.</p><button id="inspect-point">Inspect hexagon at this point</button>`);
 refreshProfile=()=>showTract(feature,latlng);
 $('inspect-point').addEventListener('click',()=>showHex(latlng.lng,latlng.lat,'Selected map location',false));enablePrint();
 if(window.innerWidth<=1000)$('profile').scrollIntoView({behavior:'smooth',block:'start'});
}
function style(row){
 if(dimension==='combined')return {fillColor:scoreGroups[groupFor(row.id)].color,color:'#fff',weight:.6};
 if(dimension==='benefits' && !exploringDestinations()){
   const tract=tractCoverage.has(row.id);
   const results=tract?(componentTracts??tractAssessments):(componentHex??assessments);
   return combinedStyle(results.get(row.id),!componentHex && $('show-minimums').checked?'minimums':'combined',tract);
 }

 if(dimension==='burdens'){
   if(tractCoverage.has(row.id))return {fillColor:burdenColor(tractBurdenValue(burdenIndex.tracts.primary.get(row.id),burdenMeasure)),color:'#607b80',weight:.7};
   return burdenStyle(burdenAssessments.get(row.id),burdenMeasure);
 }
 if(dimension==='benefits'){
   const score=benefitTracts.get(row.id)||benefitHex.get(row.id);
   return {fillColor:basketColor(score,selection,benefitData.spec),color:'#fff',weight:.7};
 }

}
function renderComparison(){
 const isHex=$('hex-mode').checked,units=isHex?'hexagons':'tracts',geography=isHex?hexes:tractCoverage;
 medians.benefit=medianScore(isHex?assessments:tractAssessments);
 medians.burden=isHex?medianScore(burdenAssessments):medianScore(burdenIndex.tracts.primary,r=>r.combined_burden_score);
 for(const axis of ['benefit','burden']){
   const slider=$(axis+'-cut'), value=breakpoint(axis);
   const description=finite(medians[axis])?`${fmt(value,2)} · ${customCuts[axis]===null?'median':'custom'}`:'Unavailable';
   slider.disabled=!finite(medians[axis]);
   slider.value=value??0;
   slider.setAttribute('aria-valuetext',description);
   $(axis+'-cut-value').value=description;
 }
 const counts=Object.fromEntries(Object.keys(scoreGroups).map(key=>[key,0]));
 for(const id of geography.keys())counts[groupFor(id)]++;
 function cell(key){
   return `<td><span class="swatch" style="background:${scoreGroups[key].color}"></span>${fmt(counts[key])}</td>`;
 }
 $('comparison-legend').innerHTML=`<table aria-label="${isHex?'Hexagons':'Tracts'} by benefit and burden score"><thead><tr><td></td><th scope="col">Low benefits</th><th scope="col">High benefits</th></tr></thead>
   <tbody><tr><th scope="row">High burdens</th>${cell('lowHigh')}${cell('highHigh')}</tr>
   <tr><th scope="row">Low burdens</th>${cell('lowLow')}${cell('highLow')}</tr></tbody></table>
   <div class="legend-row"><span class="swatch" style="background:${scoreGroups.incomplete.color}"></span>${fmt(counts.incomplete)} ${units} missing one or both scores</div>`;
 const bothMedians=customCuts.benefit===null && customCuts.burden===null;
 $('legend-rule').textContent=medians.benefit===null?'Enter at least one positive weight to see scores.':
   `High starts at ${fmt(breakpoint('benefit'),2)} for benefits and ${fmt(breakpoint('burden'),2)} for burdens.${bothMedians?' Both cutoffs are medians.':''}`;
 $('map-count').textContent=`${fmt(geography.size-counts.incomplete)} of ${fmt(geography.size)} ${units} have both scores.`+
   (isHex?'':' Tract scores are resident-weighted averages. Switch to hexagons to see review flags.');
}
function applyBreakpoints(){
 renderComparison();
 const layerGroup=$('hex-mode').checked?hexLayer:tractLayer;
 layerGroup.eachLayer(layer=>{
   const id=layer.feature.properties.id;
   const color=scoreGroups[groupFor(id)].color;
   if(layer.options.fillColor!==color)layer.setStyle({fillColor:color});
 });
 const profile=$('score-comparison');
 if(profile)profile.innerHTML=comparisonProfile(profile.dataset.id);
}
const scoringTimes=()=>`${benefitData.spec.defaults[selection.mode]} minutes for destinations and jobs`;
function renderBenefitControls(){
 const {mode}=selection,exploring=exploringDestinations(),budget=$('time-budget');
 const measure=dimension==='benefits'?selection.measure:'combined';
 $('benefit-controls').hidden=dimension!=='benefits';
 $('minimums-control').hidden=measure!=='combined';
 $('benefit-settings').hidden=dimension==='burdens'||measure==='education';
 $('basket-control').hidden=measure==='jobs';
 $('group-note').hidden=measure==='jobs';
 $('weights-section').hidden=measure!=='combined'||!combinedData.spec.presets[selection.profile];
 $('destination-options').hidden=measure!=='destinations';
 $('time-budget-label').hidden=!exploring;
 selection.minutes=exploring?explorerMinutes[mode]:benefitData.spec.defaults[mode];
 budget.value=selection.minutes;
 budget.disabled=!exploring;
 $('budget-note').textContent=exploring?'Changing the budget leaves scores and minimums unchanged.':
   measure==='jobs'?`Jobs reachable in ${selection.minutes} minutes. All housing profiles use the same job score.`:
   measure==='destinations'?`The score uses ${selection.minutes} minutes. Choose “Types reached” to explore other travel times.`:
   `Scores and minimums use ${scoringTimes()}.`;
}
const gradient=percent=>`<div class="score-gradient" aria-label="Continuous scale from 0 to 100"></div><div class="gradient-labels"><span>0${percent?'%':''}</span><span>50${percent?'%':''}</span><span>100${percent?'%':''}</span></div>`;
function renderComponentLegend(isHex){
 const {measure,profile,mode}=selection;
 const results=[...(isHex?componentHex:componentTracts).values()];
 const available=results.filter(a=>finite(a.score)).length;
 const context=measure==='education'?'':(measure==='destinations'?profileLabels[profile]+' · ':'')+modeLabels[mode]+' · ';
 $('legend-title').textContent=(isHex?'':'Tract mean · ')+benefitMeasures[measure];
 $('legend-rule').textContent=context+componentRule(selection,combinedData.spec,benefitData.spec);
 const note=isHex?'Orange dashes mark hexagons below this minimum.':'Tracts show the resident-weighted mean of available scores.';
 $('legend').innerHTML=gradient(false)+`<p class="small">Component points before weighting. ${note} Gray means unavailable.</p>`+
   (measure==='education'?'<p class="small">Each hexagon uses the school at its routing origin. Only Families with children includes this score.</p>':'');
 $('map-count').textContent=isHex?
   `${fmt(available)} of ${fmt(results.length)} hexagons scored · ${fmt(results.filter(a=>a.status==='below').length)} below minimum`:
   `${available} of ${results.length} tracts have a score for this component.`;
}
function renderOutlines(isHex){
 if(!isHex || exploringDestinations()){
   thresholdLayer.remove();
   return;
 }
 const {color,flagged}=outlineRules[dimension];
 const flaggedIds=new Set([...hexes.keys()].filter(flagged));
 if(dimension==='combined'){
   $('flag-total').textContent=`(${fmt(flaggedIds.size)} hexagons)`;
   if(!$('threshold-flags').checked){
     thresholdLayer.remove();
     return;
   }
 }
 thresholdLayer.setLatLngs(flaggedEdges(hexEdges,flaggedIds)).setStyle({color}).addTo(map);
}
function renderMap(){
 const benefit=dimension==='benefits',burden=dimension==='burdens',compare=dimension==='combined';
 renderBenefitControls();
 refreshComponent();
 $('burden-controls').hidden=!burden;
 document.querySelector('main').classList.toggle('is-combined',compare);
 $('comparison-controls').hidden=!compare;
 $('comparison-legend').hidden=!compare;
 const isHex=$('hex-mode').checked;
 $('threshold-control').hidden=!isHex;
 $('map-help').textContent=isHex?'Click a hexagon for its assessment. Turn off hexagons to inspect tract population summaries.':'Click a tract for its population summary. Address searches show the containing hexagon.';
 for(const view of mapViews)$(view).setAttribute('aria-pressed',String(dimension===view));
 if(compare){
   $('legend-title').textContent='Map colors';
   $('legend').replaceChildren();
   renderComparison();
 }else if(burden){
   const legend=isHex?burdenLegend(burdenMeasure):tractBurdenLegend(burdenMeasure);
   $('legend-title').textContent=legend.title;$('legend-rule').textContent=legend.rule;
   $('legend').innerHTML=legend.entries.map(([c,l])=>`<div class="legend-row"><span class="swatch" style="background:${c}"></span>${esc(l)}</div>`).join('')+`<p class="small">${esc(legend.note)}</p>`;
   const results=[...burdenAssessments.values()];
   if(!isHex){
    const rows=[...burdenIndex.tracts.primary.values()];
    const available=rows.filter(r=>finite(tractBurdenValue(r,burdenMeasure))).length;
    $('map-count').textContent=`${available} of ${rows.length} tracts have an estimate for this measure.`;
   }else if(burdenMeasure!=='combined'){
    const available=results.filter(a=>finite(a.domains[burdenMeasure])).length;
    const high=results.filter(a=>a.flags[burdenMeasure]===true).length;
    $('map-count').textContent=`${available} of ${results.length} hexagons scored · ${high} high · ${results.length-available} unavailable`;
   }else {
    const scored=results.filter(a=>finite(a.score)).length,high=results.filter(a=>a.overallHigh===true).length;
    $('map-count').textContent=`${scored} of ${results.length} complete combined scores · ${high} classified overall high burden (2+ high components) · ${results.length-scored} incomplete scores`;
   }
 }else if(componentHex){
   renderComponentLegend(isHex);
 }else if(benefit && !exploringDestinations()){
   const minimums=$('show-minimums').checked;
   $('legend-title').textContent=minimums?(isHex?'Minimum status':'Residents meeting all minimums'):(isHex?'':'Tract mean · ')+benefitMeasures.combined;
   $('legend-rule').textContent=profileLabels[selection.profile]+' · '+modeLabels[selection.mode]+' · '+scoringTimes();
   $('legend').innerHTML=minimums&&isHex?Object.entries(statusLabels).map(([key,label])=>`<div class="legend-row"><span class="swatch" style="background:${statusColors[key]}"></span>${label}</div>`).join(''):
     gradient(minimums)+
     (isHex?'<p class="small">Orange dashed outline: below a minimum. Gray: incomplete. Color shows the score; it does not establish that minimums are met.</p>':'<p class="small">Tract means use complete locations only. Inspect a tract for complete, below-minimum and missing-data shares.</p>');
   const results=[...assessments.values()],counts={meets:0,below:0,incomplete:0};
   for(const a of results)counts[a.status]++;
   $('map-count').textContent=isHex?`${counts.meets} meet all minimums · ${counts.below} below · ${counts.incomplete} incomplete hexagons`:'Population summaries over covered areas; no minimum is applied to a tract average.';
 }else if(benefit){
   const diff=selection.display==='difference', n=benefitData.spec.profiles[selection.profile].length;
   $('legend-title').textContent=diff?'Profile compared with all destination types':profileLabels[selection.profile];
   $('legend-rule').textContent=modeLabels[selection.mode]+' · '+selection.minutes+' minutes';
   const entries=diff?differenceColors.map((color,i)=>[color,['Smaller share reached','Same share reached','Larger share reached'][i]]):
     palette.map((color,i)=>[color,i===4?'All '+n+' types':`${i*n/4} to <${(i+1)*n/4} types`]);
   entries.push(['#a8b4be','Unavailable']);
   $('legend').innerHTML=entries.map(([c,l])=>`<div class="legend-row"><span class="swatch" style="background:${c}"></span>${esc(l)}</div>`).join('');
   $('map-count').textContent=$('hex-mode').checked?'H8 routing origins':'Resident-weighted tract averages · covered area';
 }
 renderOutlines(isHex);
 $('map').classList.toggle('show-hexes',isHex);
 tractLayer.setStyle(f=>style(f.properties));hexLayer.setStyle(f=>style(f.properties));
 if(isHex){if(!map.hasLayer(hexLayer))hexLayer.addTo(map);}
 else if(map.hasLayer(hexLayer))map.removeLayer(hexLayer);
 selected.bringToFront();
}
async function runSearch(e){
 e.preventDefault();const query=$('address').value.trim();if(!query)return;
 cancelSearch();clearSelection();const sequence=searchSequence;controller=new AbortController();const ownController=controller;
 $('search').disabled=true;status('Searching the City of Austin address locator…');let timedOut=false;
 const timeout=setTimeout(()=>{timedOut=true;ownController.abort();},15000);
 try{
  const params=new URLSearchParams({f:'json',SingleLine:query,outSR:'4326',outFields:'Match_addr,Addr_type',maxLocations:'5'});
  const response=await fetch(`${geocoder}?${params}`,{signal:ownController.signal,credentials:'omit'});if(!response.ok)throw Error('Locator unavailable');
  const data=await response.json();if(data.error)throw Error('Locator error');if(sequence!==searchSequence)return;
  const matches=candidates(data);status(matches.length?'Choose a matching address below.':'No matching address found. Try a full street address with Austin and ZIP code.',!matches.length);
  for(const c of matches){const li=document.createElement('li'),button=document.createElement('button');button.textContent=c.address;button.addEventListener('click',()=>{$('results').replaceChildren();showHex(c.location.x,c.location.y,c.address,true,c.attributes?.Addr_type||'');});li.append(button);$('results').append(li);}
 }catch(error){if(sequence===searchSequence && (error.name!=='AbortError'||timedOut))status('Address search is unavailable. Try again, select an example, or inspect a hexagon on the map.',true);}
 finally{clearTimeout(timeout);if(sequence===searchSequence){$('search').disabled=false;controller=null;}}
}
// Switch at a half step so Leaflet's first detail tiles are from level 14.
const streetZoom=13.5;
function updateMapScale(){
 // Preserve citywide patterns and reveal more street detail at neighborhood zooms.
 const zoom=map.getZoom(),opacity=Math.max(.4,Math.min(.66,.66-.055*(zoom-11)));
 document.documentElement.style.setProperty('--area-opacity',String(opacity));
 $('map').classList.toggle('overview',zoom<streetZoom);
 $('map').classList.toggle('show-routes',zoom>=9 && zoom<streetZoom);
 $('map').classList.toggle('regional',zoom<9.75);
 $('map').classList.toggle('compact-routes',zoom<10.25);
 $('map').classList.toggle('closer-routes',zoom>=11.75);
}
function addOverview(context){
 const features=kind=>context.features.filter(f=>f.properties.kind===kind);
 // County context sits behind the scores so it cannot obscure a hex or tract.
 const region={pane:'region',interactive:false};
 L.geoJSON(features('county'),{...region,style:{stroke:false,fillColor:'#f9fbfc',fillOpacity:1}}).addTo(map);
 L.geoJSON(features('boundary'),{...region,style:{className:'county-boundary',color:'#859aa5',weight:1.35,dashArray:'6 4'}}).addTo(map);
 // A separate, noninteractive pane keeps roads above both geographies,
 // including when the user removes and re-adds the hex layer.
 const reference={pane:'reference',interactive:false,smoothFactor:.5};
 const water=features('water'),roads=features('road');
 L.geoJSON(water,{...reference,style:{className:'major-water',color:'#81afe0',weight:.9,fillColor:'#abcdf1',fillOpacity:.77}}).addTo(map);
 L.geoJSON(roads,{...reference,style:{className:'road-casing',color:'#fff',weight:2.8,opacity:.88}}).addTo(map);
 L.geoJSON(roads,{...reference,style:{className:'major-road',color:'#405969',weight:1.15,opacity:.93}}).addTo(map);

 // TxDOT centerline vertices from scripts/aadt.
 const labels=[
   ['I-35',30.39660,-97.67220],['I-35',30.20618,-97.75781,'secondary'],
   ['MoPac',30.33989,-97.75401],['Loop 360',30.30413,-97.82581,'secondary'],
   ['US 183',30.44487,-97.78765,'secondary'],['US 183',30.25280,-97.68011,'secondary'],
   ['US 290',30.23534,-97.85263],['US 290',30.33034,-97.62968],
   ['SH 45',30.47808,-97.73106,'secondary'],['SH 71',30.20252,-97.63881,'secondary'],
   ['SH 130',30.27928,-97.58402],
   ['I-35',30.31020,-97.70990,'closer'],['MoPac',30.27160,-97.77336,'closer'],
   ['US 183',30.34266,-97.70365,'closer'],['US 290',30.22895,-97.78607,'closer'],
   ['SH 71',30.21386,-97.72508,'closer']
 ];
 function label(name,lat,lon,className,pane='routes'){
   const icon=L.divIcon({className,html:`<span>${name}</span>`,iconSize:[0,0]});
   L.marker([lat,lon],{icon,pane,keyboard:false,interactive:false}).addTo(map);
 }
 for(const [name,lat,lon,level=''] of labels)label(name,lat,lon,'route-label '+level);
 // Match the reference points in scripts/map_benefit_burden_scores.R.
 label('Downtown',30.2672,-97.7431,'place-label');
 label('AUS Airport',30.1975,-97.6664,'place-label below');
 // Put county names in open areas on their side of the line.
 const counties=[
   ['Williamson',30.521,-97.515],['Travis',30.396,-97.52],
   ['Hays',30.105,-97.91],['Bastrop',30.105,-97.535]
 ];
 for(const [name,lat,lon] of counties)label(name+' County',lat,lon,'county-label','region');
 // Census 2024 Texas place internal points, rounded for the overview.
 const neighbors=[
   ['Cedar Park',30.5102,-97.8186],['Round Rock',30.5261,-97.6635,'east'],
   ['Pflugerville',30.4478,-97.6021,'west'],['Manor',30.3542,-97.5583],
   ['Bee Cave',30.3077,-97.9626,'east'],['Buda',30.0804,-97.8557]
 ];
 for(const [name,lat,lon,offset=''] of neighbors)label(name,lat,lon,'neighbor-label '+offset);
}
function addBasemap({provider,url,attribution}){
 const carto=provider==='CARTO Positron' && url.includes('/light_all/');
 const options={minZoom:streetZoom,maxZoom:19,attribution};
 document.body.classList.toggle('osm-basemap',!carto);
 if(!carto){
   L.tileLayer(url,options).addTo(map);
   return;
 }
 // Both layers use the same configured CARTO host and key.
 const tiles=style=>url.replace('/light_all/','/'+style+'/').replace('{y}.png','{y}{r}.png');
 L.tileLayer(tiles('dark_nolabels'),{...options,className:'road-base'}).addTo(map);
 L.tileLayer(tiles('light_only_labels'),{minZoom:streetZoom,maxZoom:19,pane:'roadLabels'}).addTo(map);
}
async function init(){
 for(const b of document.querySelectorAll('.explorer button,.explorer input'))b.disabled=true;
 try{
  const data=await Promise.all(['metadata.json','hexagons.json','tracts.geojson','city.geojson','benefits.json','school-zones.geojson','combined-benefits.json','combined-burdens.json','map-context.geojson'].map(async f=>{const r=await fetch('assets/'+f+'?v='+DATA_VERSION);if(!r.ok)throw Error('Could not load '+f);return r.json();}));
  [metadata,,tracts,city]=data;hexes=new Map(data[1].map(r=>[r.id,r]));
  benefitData=data[4];schools=data[5];combinedData=data[6];
  const campuses=new Map(schools.features.map(({properties:p})=>[p.campus_id,p]));
  originSchools=new Map(columnRows(benefitData.education_origins).map(r=>[r.site_id,
    {...(r.campus_id?campuses.get(r.campus_id):null),status:r.status}]));
  burdenIndex=indexBurdens(data[7],[...hexes.keys()],tracts.features.map(f=>f.properties.id));refreshBurdenAssessments();
  combinedOrigins=new Map(columnRows(combinedData.origins).map(r=>[r.id,r]));
  if(combinedData.schema_version!==1||combinedOrigins.size!==hexes.size||[...hexes.keys()].some(id=>!combinedOrigins.has(id)))throw Error('Combined benefit geography mismatch');
  tractCoverage=new Map(columnRows(combinedData.tracts).map(r=>[r.id,r]));tractWeights=new Map();
  for(const r of columnRows(combinedData.tract_weights)){if(!tractWeights.has(r.tract_id))tractWeights.set(r.tract_id,[]);tractWeights.get(r.tract_id).push(r);}
  refreshAssessments();
  benefitHex=new Map(records(benefitData.hex));benefitTracts=new Map(records(benefitData.tract));
  benefitSeries=benefitData.series.field.map((key,i)=>Object.fromEntries(Object.entries(benefitData.series).map(([name,col])=>[name,col[i]])));
  if([...hexes.keys()].some(id=>!benefitHex.has(id))||tracts.features.some(f=>!benefitTracts.has(f.properties.id)))throw Error('Benefit geography mismatch');
  if(metadata.schema_version!==2||typeof L==='undefined'||typeof h3==='undefined')throw Error('Map library or data version unavailable');
  map=L.map('map',{zoomControl:true,minZoom:8,maxZoom:19,zoomSnap:.25});
  for(const [name,z] of [['region',350],['reference',450],['thresholdFlags',465],['roadLabels',466],['routes',467],['selection',470]]){const pane=map.createPane(name);pane.style.zIndex=z;pane.style.pointerEvents='none';}
  let basemap={url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'};
  try{const r=await fetch('assets/basemap.json');if(r.ok){const configured=await r.json();if(configured.provider==='CARTO Positron' && configured.url.startsWith('https://basemaps.cartocdn.com/'))basemap=configured;}}catch{/* Source-only previews can use OpenStreetMap. */}
  addBasemap(basemap);
  addOverview(data[8]);
  tractLayer=L.geoJSON(tracts,{className:'map-tract',style:f=>style(f.properties),onEachFeature:(f,l)=>{l.bindTooltip(()=>`Tract ${esc(f.properties.id)}`,{sticky:true});l.on('click',e=>{$('hex-mode').checked?showHex(e.latlng.lng,e.latlng.lat,'Selected map location',false):showTract(f,e.latlng);});}}).addTo(map);
  L.geoJSON(city,{className:'city-boundary',style:{color:'#71868f',weight:1.4,fill:false,dashArray:'4 4'},interactive:false}).addTo(map);
  const hexFeatures=[...hexes.values()].map(row=>({type:'Feature',properties:row,geometry:{type:'Polygon',coordinates:[h3.cellToBoundary(row.id,true)]}}));
  hexLayer=L.geoJSON(hexFeatures,{className:'map-hex',onEachFeature:(f,l)=>l.on('click',e=>showHex(e.latlng.lng,e.latlng.lat,'Selected map location',false))});
  hexEdges=indexHexEdges(hexes.keys(),h3);
  thresholdLayer=L.polyline([],{pane:'thresholdFlags',interactive:false,className:'threshold-outline',
    lineCap:'butt',weight:1.8,dashArray:'4 3',dashOffset:'2'});
  selected=L.featureGroup().addTo(map);
  const reset=()=>{
    // Reserve room for the outer labels between the two floating panels.
    const desktop=window.innerWidth>1000;
    const left=desktop?document.querySelector('.explorer').getBoundingClientRect().right:0;
    const right=desktop?window.innerWidth-document.querySelector('.profile-column').getBoundingClientRect().left:0;
    map.fitBounds(tractLayer.getBounds(),{paddingTopLeft:[left+40,32],paddingBottomRight:[right+50,24]});
  };
  map.on('zoomend',updateMapScale);
  reset();$('reset-view').addEventListener('click',reset);
  map.on('click',e=>{if($('hex-mode').checked)showHex(e.latlng.lng,e.latlng.lat,'Selected map location',false);});
  for(const view of mapViews)$(view).addEventListener('click',()=>{dimension=view;renderMap();refreshProfile?.();$('profile').scrollTop=0;});
  for(const axis of ['benefit','burden'])$(axis+'-cut').addEventListener('input',e=>{
    customCuts[axis]=e.target.valueAsNumber;
    applyBreakpoints();
  });
  $('reset-cuts').addEventListener('click',()=>{customCuts.benefit=null;customCuts.burden=null;applyBreakpoints();});
  $('threshold-flags').addEventListener('change',()=>renderOutlines($('hex-mode').checked));
  $('burden-measure').addEventListener('change',e=>{burdenMeasure=e.target.value;renderMap();});
  $('hex-mode').addEventListener('change',()=>{clearSelection();renderMap();status($('map-help').textContent,false,true);});
  $('search-form').addEventListener('submit',runSearch);$('address').addEventListener('input',()=>{cancelSearch();clearSelection();status('Enter an Austin address, then select a match.');});
  $('clear').addEventListener('click',()=>{cancelSearch();clearSelection();$('address').value='';status('Selection cleared. Search an address or explore the map.',false,true);});
  const examples=[[-97.883274,30.179630,'Southwest Austin example'],[-97.780280,30.167870,'South Austin example'],[-97.666740,30.310930,'East Austin example'],[-97.662190,30.249080,'Dog’s Head example']];
  document.querySelectorAll('[data-example]').forEach(b=>b.addEventListener('click',()=>{cancelSearch();$('address').value='';showHex(...examples[Number(b.dataset.example)]);}));
  $('traffic-source-note').textContent=`TxDOT extraction ${[].concat(metadata.traffic.extract_dates||[]).join(', ')}. The source does not specify the observation year of each traffic count.`;
  $('boundary-note').textContent=`City of Austin GIS · ${metadata.boundary.snapshot} · full- and limited-purpose limits`;
  $('hex-coverage').textContent=fmt(metadata.boundary.hex_coverage_share*100,1)+'%';
  setupBenefitControls();
  renderMap();
  $('benefit-settings').disabled=false;
  $('benefit-measure').disabled=false;
  for(const b of document.querySelectorAll('.explorer button,.explorer input'))b.disabled=false;
  status('Search an address, try an example, or click a hexagon.',false,true);
 }catch(error){status('The map data could not be loaded. Reload the page to try again.',true);profileFrame('Map unavailable','Loading error',`<p>${esc(error.message)}</p><p>Serve this site over HTTP or use its GitHub Pages URL.</p>`);console.error(error);}
}
function setupBenefitControls(){
 const spec=benefitData.spec;
 for(const [key,label] of Object.entries(profileLabels))$('basket').add(new Option(key==='supportive'?'Adult PSH—provisional':label,key));
 $('basket').value=selection.profile;
 $('travel-mode').value=selection.mode;
 $('benefit-measure').value=selection.measure;
 $('destination-display').value=selection.display;
 Object.assign(explorerMinutes,spec.defaults);
 function setBudgetOptions(){
   $('time-budget').replaceChildren(...spec.budgets[selection.mode].map(v=>new Option(v+' min',v)));
 }
 function weightsUI(){
   const preset=combinedData.spec.presets[selection.profile],raw=selection.weights||preset;
   if(!preset)return;
   const normalized=normalizedWeights(selection.profile,raw,combinedData.spec);
   for(const k of ['destinations','jobs','education']){
     const input=$('weight-'+k);input.value=raw[k]||0;input.disabled=!requiredDomains(selection.profile).includes(k);
     $('effective-'+k).textContent=normalized&&k in normalized?fmt(100*normalized[k],1)+'%':'0%';
   }
   $('weights-label').textContent=selection.weights?'Custom weights':'Preset weights';
   $('weight-error').hidden=!!normalized;
 }
 function note(){
   const names=spec.profiles[selection.profile].map(key=>spec.destinations[key]);
   $('group-note').textContent=names.join(' · ')+(selection.profile==='supportive'?'. Partial service inventory.':'')+
     (selection.mode==='walk_transit'?' · Morning transit coverage.':'');
 }
 function update(){
   note();weightsUI();refreshAssessments();renderMap();if(refreshProfile)refreshProfile();
 }
 $('basket').addEventListener('change',e=>{
   selection.profile=e.target.value;selection.weights=null;
   const difference=$('destination-display').querySelector('option[value="difference"]');
   difference.disabled=selection.profile==='general';
   if(difference.disabled && selection.display==='difference'){
     selection.display='count';$('destination-display').value='count';
   }
   update();
 });
 $('travel-mode').addEventListener('change',e=>{selection.mode=e.target.value;setBudgetOptions();update();});
 $('time-budget').addEventListener('change',e=>{
   if(exploringDestinations())explorerMinutes[selection.mode]=Number(e.target.value);
   update();
 });
 $('benefit-measure').addEventListener('change',e=>{
   selection.measure=e.target.value;
   renderMap();refreshProfile?.();$('profile').scrollTop=0;
 });
 $('show-minimums').addEventListener('change',renderMap);
 $('destination-display').addEventListener('change',e=>{selection.display=e.target.value;update();});
 for(const k of ['destinations','jobs','education'])$('weight-'+k).addEventListener('change',()=>{
   selection.weights=Object.fromEntries(['destinations','jobs','education'].map(n=>{
     const value=Number($('weight-'+n).value);return [n,Number.isFinite(value)?Math.max(0,Math.min(100,value)):0];
   }));update();
 });
 $('reset-weights').addEventListener('click',()=>{selection.weights=null;update();});
 setBudgetOptions();weightsUI();note();
}
$('about-open').addEventListener('click',()=>$('about').showModal());$('about-close').addEventListener('click',()=>$('about').close());
init();
