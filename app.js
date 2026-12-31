import {
  FIRST_YEAR, LAST_YEAR, normalizeSchool, normalizeConference, normalizeLocation,
  schoolYearIndex, selectedPrograms, meetsMinimumAttendance, powerGroupMemberIds, compareSchool, compareProvisionalYtd, conferenceTrendSeries, conferenceLineageNames,
  changeFormat, attendanceFormat, markerRadius, cfbdHomeGameDetails, buildNCAAAnnualChartData, buildCFBDGapAnnualChartData, buildEarlyAnnualChartData,
  arrowGeometry, isMapNeutral, MAP_NEUTRAL_PCT, sourceLabel, historicalConferenceSchoolSeries, aggregate2026Ytd, customGroupMembers, customGroupSeries,
  overlay2026OfficialGames, merge2026OfficialWeekly, conference2026Ytd,
  verifiedSelloutIndex, verifiedSelloutForGame, weeklyReportedGroupSeries, weeklyBenchmarkSchoolIds,
} from "./model.mjs?v=c66f5f7aef80";
import {teamPalette, conferenceColor, colorsTooSimilar} from "./palettes.mjs";
import {normalizeDisruption, disruptionsInSeason, disruptionsStarting, disruptionsForComparison} from "./disruptions.mjs";
import {suggestedComparisonsFor} from "./suggested-comparisons.mjs?v=d4db359838be";
import {qualified as editorialQualified,national as nationalTakeaway,historical as historicalTakeaway,season as seasonTakeaway,conferences as conferenceTakeaway,conferenceInsights,conferenceReportNames} from "./editorial.mjs?v=f1c68b98626d";

import {track} from "./analytics.mjs?v=ff37c3610746";

function schoolForAnalytics(id) {
  return cohort.find(school => Number(school.school_id) === Number(id));
}

function trackSchool(id, method) {
  const school = schoolForAnalytics(id);
  if (school) track("school_selected", {
    school: school.school_name, conference: school.conference_2026, selection_method: method,
  });
}

function trackConference(conference, method) {
  if (conference) track("conference_selected", {conference, selection_method: method});
}

function trackBenchmark(benchmark) {
  const school = schoolForAnalytics(state.schoolId);
  if (school) track("benchmark_added", {
    benchmark_type: benchmark.type, benchmark_name: benchmarkName(benchmark, school),
  });
}

const d3 = window.d3;
const topojson = window.topojson;
const PUBLIC_BUILD = window.__PUBLIC_ATTENDANCE_BUILD__ === true;

let historicalCapacity = new Map();
let conferenceReportComparison="",conferenceReportKey="";
let teamPerformance = new Map(), enteringPerformance = new Map(), performanceThrough="";
const recordFor=(id,year)=>teamPerformance.get(`${id}:${year}`);
const enteringFor=(id,date)=>enteringPerformance.get(`${id}:${date}`);
const recordLabel=r=>r?`${r.wins}–${r.losses}${r.ties?"–"+r.ties:""}`:"—";
const recordPct=r=>r&&(r.wins+r.losses+r.ties)>0?(r.wins+.5*r.ties)/(r.wins+r.losses+r.ties):null;
const capacityFor = (id,year) => historicalCapacity.get(`${id}:${year}`);
const percentCapacity = v => Number.isFinite(v) ? v.toFixed(1)+"%" : "—";
const ppCapacity = v => Number.isFinite(v) ? (v>0?"+":v<0?"−":"")+Math.abs(v).toFixed(1)+" percentage points" : "—";
function capacityPool(ids,year){
  const all=[...new Set(ids.map(String))], rows=all.map(id=>capacityFor(id,year)).filter(Boolean);
  const seats=rows.reduce((s,r)=>s+r.capacity,0),crowd=rows.reduce((s,r)=>s+r.attendance,0);
  return {value:seats?100*crowd/seats:null,covered:rows.length,eligible:all.length};
}
function conferenceCapacity(name,year,mode){
  const ids=membershipRows.filter(r=>Number(r.season)===year&&(mode==="historical"?r.historical_conference===name:r.conference_2026===name)).map(r=>r.school_id);
  return capacityPool(ids,year);
}
function capacityValue(id,year){const c=capacityFor(id,year);return c?100*c.utilization:null;}
function mapValueLabel(v){return state.mapCapacity==="level"?percentCapacity(v):state.mapCapacity==="change"?ppCapacity(v):state.metric==="attendance"?attendanceFormat(v):formattedChange(v,state.metric);}
function mapRadius(v){return state.mapCapacity==="level"?5.2+8*Math.sqrt(Math.max(0,v)/100):markerRadius(v,"attendance");}
const state = { mapCapacity:null, baseline: 2025, target: 2026, metric: "pct", conference: "All", mapFocus: "all", schoolId: null, minimumAttendance: 0, maximumAttendance: 120000,
  comparisonSchoolIds: [], selectedConference: "ACC",
  groupIds: [], moverType:"school", keyStatsMembership:"fixed",
  benchmarks:[{key:"historical",type:"historical"}] };

const PREVIEW_LOGOS=document.documentElement.dataset.privateLogoPreview==="true";
const LOGO_ROOT=PUBLIC_BUILD||PREVIEW_LOGOS?"./logos/":"./logos/";
function conferenceLogoKey(name,year=2026){
  if(name==="Pac-12")return year>=2026?"pac-12-2026":"pac-12-2011-2025";
  if(name==="Pac-10")return year===2010?"pac-10-2010":"pac-10-2001-2009";
  if(name==="Big East")return year>=2005?"big-east-2005-2012":"big-east-2001-2004";
  return ({"ACC":"acc","Big Ten":"big-ten","Big 12":"big-12","SEC":"sec","Conference USA":"conference-usa","Mid-American":"mid-american","Mountain West":"mountain-west","Sun Belt":"sun-belt","American Athletic":"american-athletic","Western Athletic":"western-athletic"})[name]||null;
}
function markLogoUrl(kind,id,year=2026){
  if(!LOGO_ROOT||id==null)return null;
  const key=kind==="school"?String(id):conferenceLogoKey(id,year);
  if(!key||!(/^[a-z0-9-]+$/).test(key))return null;
  return LOGO_ROOT+(kind==="school"?"schools/":"conferences/")+key+".png";
}
function markLogo(kind,id,year=2026,size=18){
  const url=markLogoUrl(kind,id,year);
  if(!url)return null;
  const img=document.createElement("img");
  img.className="identity-logo";img.alt="";img.setAttribute("aria-hidden","true");
  img.width=size;img.height=size;img.loading="lazy";img.decoding="async";
  img.addEventListener("error",()=>img.remove(),{once:true});
  img.src=url;
  return img;
}
function prependMark(element,kind,id,year=2026,size=18){
  const img=markLogo(kind,id,year,size);
  if(img)element.prepend(img);
}
function benchmarkMark(entry,school,year=2026){
  if(!entry||entry.type==="custom"||entry.type==="historical")return null;
  return entry.type==="fixed"?[school.conference_2026,2026]:[entry.conference,year];
}

const MAX_COMPARISON_SCHOOLS=3;
const $ = id => document.getElementById(id);
let trendTooltipPinned=false;
let weeklyTooltipPinned=false;
let trendTooltipPosition=null, weeklyTooltipPosition=null;
let conferenceTooltipPinned=false, conferenceTooltipPosition=null;
const defaultConferenceTrends=["ACC","Big Ten","Big 12","SEC"];
let selectedConferenceTrends=[...defaultConferenceTrends];
// Both charts use the selected vertical guide as their horizontal anchor.
function positionChartTooltip(tooltip,svg,guideX,viewWidth) {
  const frame=svg.parentElement.getBoundingClientRect();
  const chart=svg.getBoundingClientRect();
  const left=Math.max(0,frame.left), right=Math.min(window.innerWidth,frame.right);
  const inset=8, gap=12;
  tooltip.style.position="fixed";
  tooltip.style.right="auto";
  tooltip.style.maxWidth=Math.max(0,Math.min(265,right-left-2*inset))+"px";
  const anchor=chart.left+guideX*chart.width/viewWidth;
  const width=tooltip.offsetWidth, height=tooltip.offsetHeight;
  const preferred=anchor+gap+width<=right-inset?anchor+gap:anchor-gap-width;
  tooltip.style.left=Math.max(left+inset,Math.min(preferred,right-inset-width))+"px";
  // Stay with the chart on page scroll, not floating over unrelated sections.
  let top=frame.top+inset;
  if(frame.bottom>0&&frame.top<window.innerHeight)
    top=Math.max(inset,Math.min(top,window.innerHeight-height-inset));
  tooltip.style.top=top+"px";
}
function repositionPinnedChartTooltips() {
  if(trendTooltipPinned&&!$("trendTooltip").hidden)trendTooltipPosition?.();
  if(weeklyTooltipPinned&&!$("weeklyTooltip").hidden)weeklyTooltipPosition?.();
  if(conferenceTooltipPinned&&!$("conferenceTrendTooltip").hidden)conferenceTooltipPosition?.();
}
window.addEventListener("resize",repositionPinnedChartTooltips,{passive:true});
function dismissFloatingTooltips() {
  for (const id of ["trendTooltip","quickTrendTooltip","mapTooltip","weeklyTooltip","conferenceTrendTooltip"]) {
    if ((id==="trendTooltip" && trendTooltipPinned) ||
        (id==="weeklyTooltip" && weeklyTooltipPinned) ||
        (id==="conferenceTrendTooltip" && conferenceTooltipPinned)) continue;
    const tooltip=$(id);
    if (tooltip) tooltip.hidden=true;
  }
  if (!trendTooltipPinned) {
    const hover=document.querySelector("#trendChart .trend-hover");
    if (hover) hover.style.display="none";
  }
  if (!weeklyTooltipPinned) {
    const hover=document.querySelector("#weeklyAverageChart .weekly-hover");
    if (hover) hover.style.display="none";
  }
  if(!conferenceTooltipPinned){
    const hover=document.querySelector("#conferenceTrendChart .conference-trend-hover");
    if(hover)hover.style.display="none";
  }
  repositionPinnedChartTooltips();
}
// Touch scrolling on mobile does not reliably emit pointerleave on a chart.
document.addEventListener("scroll",dismissFloatingTooltips,{capture:true,passive:true});
document.addEventListener("touchmove",dismissFloatingTooltips,{passive:true});
// A click inside either plot changes its selection; clicking elsewhere dismisses it.
document.addEventListener("click",event=>{
  if (!event.target.closest("#trendChart, #trendTooltip")) {
    trendTooltipPinned=false;
    const tooltip=$("trendTooltip");if(tooltip)tooltip.hidden=true;
    const hover=document.querySelector("#trendChart .trend-hover");
    if(hover)hover.style.display="none";
  }
  if(!event.target.closest("#conferenceTrendChart, #conferenceTrendTooltip")){
    conferenceTooltipPinned=false;
    const tooltip=$("conferenceTrendTooltip");if(tooltip)tooltip.hidden=true;
    const hover=document.querySelector("#conferenceTrendChart .conference-trend-hover");
    if(hover)hover.style.display="none";
  }
  if (!event.target.closest("#weeklyAverageChart, #weeklyTooltip")) {
    weeklyTooltipPinned=false;
    const tooltip=$("weeklyTooltip");if(tooltip)tooltip.hidden=true;
    const hover=document.querySelector("#weeklyAverageChart .weekly-hover");
    if(hover)hover.style.display="none";
  }
});
const themeColor = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function formattedChange(value,metric) {
  // Preserve direction without displaying a misleading signed zero.
  if(metric==="pct"&&Number.isFinite(value)&&value!==0&&Math.abs(value)<0.05)return value>0?"+<0.1%":"−<0.1%";
  return changeFormat(value,metric);
}
function fansDelta(value) {
  return changeFormat(value,"absolute");
}
function mapGeometry(point) {
  return point.geometry ?? arrowGeometry(point.value, state.metric, point.comparison?.before);
}
// Enlarge change arrows on narrow screens while preserving their relative lengths,
// geographic anchors and inverse zoom scaling. Level-mode circles are unchanged.
const narrowMapQuery=window.matchMedia("(max-width:620px)");
function mapMarkerScale() {
  return state.metric!=="attendance" && narrowMapQuery.matches ? 1.4 : 1;
}
function mapMarkerTransform(point) {
  return `translate(${point.coordinates[0]},${point.coordinates[1]}) scale(${mapMarkerScale()/mapZoomScale})`;
}
function mapNeutral(point) {
  return state.metric !== "attendance" &&
    isMapNeutral(point.value, state.metric, point.comparison?.before);
}


let cohort = [];
let schools = [];
let conferenceRows = [];
let historicalConferenceRows = [];
let schoolIndex = new Map();
let candidateIndex = new Map();
let locations = new Map();
let verifiedCapacities = new Map();
let verifiedAnnualYears = new Set();
let membershipRows = [];
let ytdThrough = null;
function ytdDataThroughLabel() {
  if (!ytdThrough) return null;
  const date=new Date(ytdThrough);
  return Number.isNaN(date.getTime())?null:date.toLocaleDateString("en-US",{
    month:"short",day:"numeric",year:"numeric",timeZone:"America/Los_Angeles"
  });
}
let pilotGames = [];
let pilotWeekly = [];
let publicWeeklyThroughWeek = 0;
let publicOfficialGames = new Map();
let weeklySeriesSchoolId = null;
const hiddenWeeklySeries = new Set();
let disruptionRows = [];
let verifiedSellouts = new Map();
let availableYears = [];
let projection, viewport, zoom, stateMap;
let mapZoomScale = 1;
let hoveredPlotPoints = [];
let currentHoverSchoolId = null;
let currentPoints = [];
let mapPoints = [];
let mappedProgramCount = 0;
const gameSeasonCache = new Map();
let gameRequestId = 0;

function option(value, label) {
  const element = document.createElement("option");
  element.value = value;
  element.textContent = label;
  return element;
}

function renderGroupChips() {
  const container = $("groupChips");
  container.replaceChildren();
  for (const id of state.groupIds) {
    const school = cohort.find(s => Number(s.school_id) === id);
    if (!school) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "group-chip";
    button.textContent = `${school.school_name} ×`;
    button.setAttribute("aria-label", `Remove ${school.school_name} from custom group`);
    button.addEventListener("click", () => {
      state.groupIds = state.groupIds.filter(x => x !== id);
      track("custom_group_changed",{action:"remove",school_count:state.groupIds.length});renderGroupChips(); render();
    });
    container.append(button);
  }
  if (!state.groupIds.length) {
    const note = document.createElement("span"); note.textContent = "Add schools to compare their average across all reported home games.";
    note.className = "trend-coverage-note"; container.append(note);
  }
  const mapChips=$("mapGroupChips");
  if (mapChips) {
    mapChips.replaceChildren();
    for (const id of state.groupIds) {
      const school=cohort.find(s=>Number(s.school_id)===id);
      if(!school)continue;
      const chip=document.createElement("button");
      chip.type="button";chip.className="group-chip";
      chip.textContent=school.school_name+" ×";
      chip.setAttribute("aria-label","Remove "+school.school_name+" from map group");
      chip.onclick=()=>{state.groupIds=state.groupIds.filter(x=>x!==id);track("custom_group_changed",{action:"remove",school_count:state.groupIds.length});renderGroupChips();render();};
      mapChips.append(chip);
    }
    if (!state.groupIds.length)mapChips.append(document.createTextNode("No schools added"));
  }
}

function benchmarkColor(benchmark, school) {
  if (benchmark.type==="custom") return "#75618D";
  if (benchmark.type==="historical" || benchmark.type==="fixed")
    return conferenceColor(school.conference_2026);
  return conferenceColor(benchmark.conference);
}
function swatchGradient(colors) {
  const shades=[...new Set(colors.filter(Boolean))];
  if (!shades.length) return "#52636A";
  if (shades.length===1) return shades[0];
  return "linear-gradient(90deg,"+shades.map((color,i)=>
    color+" "+(i/shades.length*100)+"%, "+color+" "+((i+1)/shades.length*100)+"%").join(",")+")";
}
function seriesSwatch(item) {
  if (!item.benchmark)
    return item.color;
  if (item.type==="historical" || (item.type==="selected" && item.followLineage))
    return swatchGradient(item.data.filter(d=>d.average!==null && d.conference).map(d=>conferenceColor(d.conference)));
  return item.color;
}
function seriesPointColor(item, observation) {
  return item.benchmark && (item.type==="historical" ||
    (item.type==="selected" && item.followLineage)) && observation?.conference ?
    conferenceColor(observation.conference) : item.color;
}
function benchmarkName(benchmark, school) {
  if (benchmark.type==="historical") return "School's historical conference";
  if (benchmark.type==="fixed") return "2026 "+school.conference_2026+" schools";
  if (benchmark.type==="custom") return "Custom group";
  const lineage = benchmark.followLineage ? conferenceLineageNames(benchmark.conference) : null;
  return (lineage ? lineage.join(" → ") : benchmark.conference)+" historical members";
}
function benchmarkFromControls() {
  const type=$("conferenceMode").value;
  const conference=type==="selected"?$("comparisonConference").value:null;
  const followLineage=type==="selected" && $("conferenceLineage").checked;
  const key=type==="selected"?"selected:"+conference+":"+(followLineage?"lineage":"literal"):type;
  return {key,type,conference,followLineage};
}
function syncBenchmarkDraftControls() {
  const type=$("conferenceMode").value,isSelected=type==="selected";
  $("selectedConferenceField").hidden=!isSelected;
  $("lineageControl").hidden=!isSelected || !conferenceLineageNames($("comparisonConference").value);
  $("conferenceLineage").disabled=$("lineageControl").hidden;
  $("lineageHelp").textContent=isSelected?(conferenceLineageNames($("comparisonConference").value)||[]).join(" → "):"";
  $("customGroupControls").hidden=type!=="custom" && !state.benchmarks.some(b=>b.type==="custom");
  $("addBenchmark").disabled=state.benchmarks.length>=3;
  $("addBenchmark").title=state.benchmarks.length>=3?"Maximum of three benchmarks":"Add another benchmark";
  if(state.benchmarks.length>=3)$("additionalBenchmarkField").hidden=true;
  $("addBenchmark").setAttribute("aria-expanded",String(!$("additionalBenchmarkField").hidden));
}
function changePrimaryBenchmark() {
  const candidate=benchmarkFromControls();
  const extra=state.benchmarks.slice(1).filter(entry=>entry.key!==candidate.key);
  const added = candidate.type !== "none" && !state.benchmarks.some(item => item.key === candidate.key);
  state.benchmarks=candidate.type==="none"?[]:[candidate,...extra];
  if (added) trackBenchmark(candidate);
  hiddenWeeklySeries.clear();
  refreshSelectedSeriesCharts();
}
function addAnotherBenchmark(value) {
  if(!value || state.benchmarks.length>=3)return;
  const candidate=value.startsWith("selected:")?
    {key:value,type:"selected",conference:value.slice(9,-8),followLineage:false}:
    {key:value,type:value,conference:null,followLineage:false};
  if(!state.benchmarks.some(b=>b.key===candidate.key)){
    state.benchmarks.push(candidate);
    trackBenchmark(candidate);
  }
  syncPrimaryBenchmarkPicker();
  $("additionalBenchmarkField").hidden=true;
  $("addBenchmark").setAttribute("aria-expanded","false");
  $("additionalBenchmarkSelect").value="";
  hiddenWeeklySeries.clear();
  refreshSelectedSeriesCharts();
}
function syncPrimaryBenchmarkPicker() {
  const primary=state.benchmarks[0];
  $("conferenceMode").value=primary?.type||"none";
  if(primary?.type==="selected"){
    $("comparisonConference").value=primary.conference;
    $("conferenceLineage").checked=!!primary.followLineage;
  }
}
function renderBenchmarkChips(school) {
  const container=$("benchmarkChips");container.replaceChildren();
  container.hidden=!state.benchmarks.length;
  state.benchmarks.forEach((benchmark,i)=>{
    const element=document.createElement("button");
    element.type="button";
    element.setAttribute("aria-label","Remove "+benchmarkName(benchmark,school));
    element.className="benchmark-chip"+(i===0?" primary-benchmark":"");
    const swatch=document.createElement("i");
    swatch.style.background=benchmark.type==="historical" ?
      swatchGradient(membershipRows.filter(r=>Number(r.school_id)===state.schoolId)
        .map(r=>conferenceColor(r.historical_conference))) : benchmarkColor(benchmark,school);
    const label=document.createElement("span");
    label.textContent=benchmarkName(benchmark,school)+(i===0?" (primary) ×":" ×");
    element.append(swatch,label);
    const mark=benchmarkMark(benchmark,school,state.target);
    if(mark)prependMark(element,"conference",...mark,18);
    element.addEventListener("click",()=>{
      state.benchmarks=state.benchmarks.filter(item=>item.key!==benchmark.key);
      syncPrimaryBenchmarkPicker();
      hiddenWeeklySeries.clear();
      refreshSelectedSeriesCharts();
    });
    container.append(element);
  });
  syncBenchmarkDraftControls();
}

function realignmentPreset(key){
  const members=(name,year)=>membershipRows.filter(r=>Number(r.season)===year&&r.historical_conference===name).map(r=>Number(r.school_id));
  const pac=members("Pac-12",2023),remaining=new Set(members("Pac-12",2024));
  const ids=key==="pac-departed"?pac.filter(id=>!remaining.has(id)):key==="pac-2023"?pac:key==="big12-sec"?members("Big 12",2023).filter(id=>members("SEC",2024).includes(id)):[];
  return [...new Set(ids)].filter(id=>cohort.some(s=>Number(s.school_id)===id));
}
const realignmentLabels={"pac-departed":"Former Pac-12 (2023 departing ten)","pac-2023":"Pac-12 (all 2023 members)","big12-sec":"Big 12 → SEC (2024 departures)"};
function selectedRealignment(){
  if(state.mapFocus!=="custom"||!state.groupIds.length)return null;
  return Object.keys(realignmentLabels).find(key=>{const ids=realignmentPreset(key);return ids.length===state.groupIds.length&&ids.every(id=>state.groupIds.includes(id))})||null;
}
function activeFocusIds() {
  if (state.mapFocus === "all") return null;
  if (state.mapFocus === "school") return new Set(state.schoolId===null?[]:[state.schoolId]);
  if (state.mapFocus === "conference") return new Set(cohort.filter(s=>
    s.conference_2026===state.conference).map(s=>Number(s.school_id)));
  if (state.mapFocus === "custom") return new Set(state.groupIds);
  if (["bcs","p5","p4"].includes(state.mapFocus)) {
    return new Set(powerGroupMemberIds(membershipRows,cohort,state.mapFocus,
      state.baseline,state.target,state.metric==="attendance"));
  }
  return null;
}
function syncMapFocusControls() {
  // A P5 cohort has a meaningful historical anchor only in 2014–2023.
  const p5Anchor=state.metric==="attendance"?state.target:state.baseline;
  const bcsAvailable=p5Anchor>=FIRST_YEAR&&p5Anchor<=2013;
  const p5Available=p5Anchor>=2014&&p5Anchor<=2023;
  const p4Available=state.target>=2024;
  const bcsOption=$("mapFocusMode").querySelector('option[value="bcs"]');
  const p5Option=$("mapFocusMode").querySelector('option[value="p5"]');
  const p4Option=$("mapFocusMode").querySelector('option[value="p4"]');
  bcsOption.disabled=!bcsAvailable;
  p5Option.disabled=!p5Available;
  p4Option.disabled=!p4Available;
  if((state.mapFocus==="bcs"&&!bcsAvailable)||(state.mapFocus==="p5"&&!p5Available)||(state.mapFocus==="p4"&&!p4Available))
    state.mapFocus="all";
  $("mapFocusMode").value=selectedRealignment()||state.mapFocus;
  $("mapConferenceField").hidden=state.mapFocus!=="conference";
  $("mapSchoolField").hidden=false;
  $("mapCustomGroupControls").hidden=state.mapFocus!=="custom";
  $("conferenceFilter").value=state.conference;
  $("schoolFilter").value=state.schoolId===null?"":String(state.schoolId);
  $("clearMapSelection").hidden=(["all","school"].includes(state.mapFocus) && state.schoolId===null) || (state.mapFocus==="custom" && state.groupIds.length===0 && state.schoolId===null);
  const level=state.metric==="attendance";
  $("baselineYearField").hidden=level;
  $("comparisonDivider").hidden=level;
  $("targetYearLabel").textContent=level?"Season":"To";
  const note=$("mapFocusNote");
  if(note)note.textContent=state.mapFocus==="bcs"
    ? `BCS AQ: ACC, Big Ten, Big 12, ${p5Anchor<=2010?"Pac-10":"Pac-12"}, SEC and ${p5Anchor===2013?"American Athletic":"Big East"} membership in ${p5Anchor}; same schools tracked across selected years.`
    :state.mapFocus==="p5"
    ? `Historical P5: schools in ACC, Big Ten, Big 12, Pac-10/12 or SEC in ${p5Anchor}; same schools tracked across selected years.`
    :state.mapFocus==="p4"
      ? `P4: ACC, Big Ten, Big 12 and SEC membership in ${state.target}; same schools tracked across selected years. The 2026 Pac-12 is separate.`
      :state.mapFocus==="custom"
        ? `${selectedRealignment()?realignmentLabels[selectedRealignment()]+" · ":""}${state.groupIds.length} ${state.groupIds.length===1?"school":"schools"} tracked in both seasons.`
        :state.mapFocus==="conference"
          ? `Conference: ${state.conference} (2026 membership), tracked across selected years.`
          :state.mapFocus==="school"&&state.schoolId===null?"Choose a school to highlight its attendance.":"";
  if(note&&state.schoolId!==null&&attendanceRangeActive()&&!mapPoints.some(p=>p.school_id===state.schoolId))note.textContent="Selected school is outside the attendance range; its details remain available.";
  if(note)note.hidden=!note.textContent;
}

const ATTENDANCE_RANGE_MAX=120000;
function attendanceRangeActive(){return state.minimumAttendance>0||state.maximumAttendance<ATTENDANCE_RANGE_MAX;}
function syncMinimumAttendanceControls() {
  const season=state.target===2026?"2026":String(state.target);
  $("minimumAttendanceLabel").textContent=season+" attendance range";
  for(const [key,value] of [["minimum",state.minimumAttendance],["maximum",state.maximumAttendance]]){
    $(key+"AttendanceRange").value=String(value);
    $(key+"AttendanceNumber").value=String(value);
    $(key+"AttendanceRange").setAttribute("aria-valuetext",key==="maximum"&&value===ATTENDANCE_RANGE_MAX?"No upper limit":attendanceFormat(value)+" reported attendance per home game");
  }
  const track=$("attendanceRangeTrack");
  track.style.setProperty("--range-low",100*state.minimumAttendance/ATTENDANCE_RANGE_MAX+"%");
  track.style.setProperty("--range-high",100*state.maximumAttendance/ATTENDANCE_RANGE_MAX+"%");
  // When both handles meet at the upper end, keep the lower handle reachable.
  track.classList.toggle("lower-on-top",state.minimumAttendance===state.maximumAttendance&&state.maximumAttendance===ATTENDANCE_RANGE_MAX);
  $("resetMinimumAttendance").disabled=!attendanceRangeActive();
  const active=attendanceRangeActive();
  $("attendanceFilterLabel").textContent=active?"Filtered":"Filter";
  $("attendanceFilterToggle").classList.toggle("filter-active",active);
  $("attendanceFilterToggle").setAttribute("aria-label",active?"Filter attendance, range active":"Filter attendance");
  $("attendanceFilterToggle").title=active?"Attendance: "+attendanceFormat(state.minimumAttendance)+"–"+(state.maximumAttendance===ATTENDANCE_RANGE_MAX?"no max":attendanceFormat(state.maximumAttendance))+" / game":"Filter attendance";
  $("attendanceFilterToggle").setAttribute("aria-expanded",String(!$("attendanceFilterPanel").hidden));
}
function setAttendanceBounds(low,high){
  if(low===state.minimumAttendance&&high===state.maximumAttendance){syncMinimumAttendanceControls();return;}
  state.minimumAttendance=low;state.maximumAttendance=high;
  hideTooltip();render();
}
function setAttendanceBound(which,value){
  const n=Math.max(0,Math.min(ATTENDANCE_RANGE_MAX,Math.round(Number(value)||0)));
  if(which==="minimum")setAttendanceBounds(Math.min(n,state.maximumAttendance),state.maximumAttendance);
  else setAttendanceBounds(state.minimumAttendance,Math.max(n,state.minimumAttendance));
}

function restoreShareState() {
  const p=new URLSearchParams(location.search);
  const years=new Set(availableYears),ids=new Set(cohort.map(s=>Number(s.school_id)));
  const number=(key,fallback,min,max)=>p.has(key)&&Number.isFinite(Number(p.get(key)))?Math.max(min,Math.min(max,Math.round(Number(p.get(key))))):fallback;
  const list=(key)=>[...new Set((p.get(key)||"").split(",").filter(Boolean).map(Number).filter(id=>ids.has(id)))];
  const target=Number(p.get("to")),baseline=Number(p.get("from"));
  if(years.has(target))state.target=target;
  if(years.has(baseline)&&baseline<state.target)state.baseline=baseline;
  if(state.baseline>=state.target)state.baseline=availableYears.filter(y=>y<state.target).at(-1)??state.target;
  if(["pct","absolute","attendance"].includes(p.get("metric")))state.metric=p.get("metric");
  if(historicalCapacity.size&&["level","change"].includes(p.get("capacity"))){state.mapCapacity=p.get("capacity");state.metric=state.mapCapacity==="level"?"attendance":"pct";}
  if(state.target<=state.baseline){state.metric="attendance";if(state.mapCapacity)state.mapCapacity="level";}
  const focus=p.get("focus");
  if(["all","school","conference","bcs","p5","p4","custom"].includes(focus))state.mapFocus=focus;
  const school=Number(p.get("school"));
  if(ids.has(school)){state.schoolId=school;state.mapFocus="school";}
  else if(state.mapFocus==="school")state.mapFocus="all";
  state.comparisonSchoolIds=list("compare").filter(id=>id!==state.schoolId).slice(0,MAX_COMPARISON_SCHOOLS);
  if(state.schoolId===null)state.comparisonSchoolIds=[];
  state.groupIds=list("group");
  if([...$("conferenceFilter").options].some(o=>o.value===p.get("conference")&&o.value!=="All"))state.conference=p.get("conference");
  state.minimumAttendance=number("min",0,0,ATTENDANCE_RANGE_MAX);
  state.maximumAttendance=number("max",ATTENDANCE_RANGE_MAX,state.minimumAttendance,ATTENDANCE_RANGE_MAX);
  $("attendanceFilterPanel").hidden=!attendanceRangeActive();
  if(p.has("bench")){
    const historical=new Set([...$("comparisonConference").options].map(o=>o.value));
    const seen=new Set();
    state.benchmarks=(p.get("bench")||"").split(",").map(key=>{
      if(["historical","fixed","custom"].includes(key))return {key,type:key};
      const m=/^selected:(.+):(literal|lineage)$/.exec(key);
      if(m&&historical.has(m[1]))return {key,type:"selected",conference:m[1],followLineage:m[2]==="lineage"};
      return null;
    }).filter(x=>x&&!seen.has(x.key)&&seen.add(x.key)).slice(0,3);
  }
  if(p.has("conferences")){
    const valid=new Set([...cohort.map(s=>s.conference_2026),...membershipRows.map(s=>s.historical_conference)]);
    const names=[...new Set(p.get("conferences").split(",").filter(n=>valid.has(n)))];
    if(names.length)selectedConferenceTrends=names;
  }
  if(["fixed","historical"].includes(p.get("membership")))$("conferenceTrendMembership").value=p.get("membership");
  conferenceReportComparison=p.get("conferenceCompare")||"";
  synchronizeYears();syncPrimaryBenchmarkPicker();renderGroupChips();
}
function syncShareUrl(){
  if(!PUBLIC_BUILD&&!PREVIEW_LOGOS)return;
  const url=new URL(location.href),p=url.searchParams;
  function put(key,value,defaultValue){if(value===defaultValue||value===null||value===undefined)p.delete(key);else p.set(key,String(value));}
  put("from",state.baseline,2025);put("to",state.target,2026);put("metric",state.metric,"pct");put("capacity",state.mapCapacity,null);
  put("focus",state.mapFocus,"all");put("school",state.schoolId,null);
  put("compare",state.comparisonSchoolIds.join(","),"");put("group",state.groupIds.join(","),"");
  put("conference",state.mapFocus==="conference"?state.conference:null,null);
  put("conferenceCompare",state.mapFocus==="conference"?conferenceReportComparison:"","");
  put("min",state.minimumAttendance,0);put("max",state.maximumAttendance,ATTENDANCE_RANGE_MAX);
  put("bench",state.benchmarks.map(b=>b.key).join(","),"historical");
  put("conferences",selectedConferenceTrends.join(","),defaultConferenceTrends.join(","));
  put("membership",$("conferenceTrendMembership").value,"historical");
  if(url.href!==location.href)history.replaceState(null,"",url.href);
}

function setupControls() {
  availableYears = [...verifiedAnnualYears].filter(y => y !== 2020).sort((a,b) => a-b);
  for (const year of availableYears) {
    const label = year === 2026 ? "2026" : String(year);
    if (year !== 2026) $("baselineYear").append(option(year,label));
    $("targetYear").append(option(year,label));
  }
  synchronizeYears();
  const conferences = [...new Set(cohort.map(r => r.conference_2026))].sort();
  for (const name of conferences) $("conferenceFilter").append(option(name,name));
  state.conference=conferences.includes("ACC")?"ACC":conferences[0];
  $("conferenceFilter").value=state.conference;
  const historical = [...new Set(membershipRows.map(r => r.historical_conference).filter(Boolean))].sort();
  for (const name of historical) {
    $("comparisonConference").append(option(name,name));
    $("additionalBenchmarkSelect").append(option("selected:"+name+":literal",name+" (actual members each year)"));
  }
  for(const [key,label] of [["historical","Selected school's actual conference by season"],
    ["fixed","2026 conference cohort (tracked backward)"],["custom","Custom group (tracked backward)"]])
    $("additionalBenchmarkSelect").append(option(key,label));
  $("comparisonConference").value = historical.includes(state.selectedConference) ? state.selectedConference : historical[0];
  state.selectedConference = $("comparisonConference").value;
  for (const school of [...cohort].sort((a,b) => a.school_name.localeCompare(b.school_name))) {
    $("schoolFilter").append(option(school.school_id,school.school_name));
    $("schoolBFilter").append(option(school.school_id,school.school_name));
    $("groupSchoolFilter").append(option(school.school_id,school.school_name));
    $("mapGroupSchoolFilter").append(option(school.school_id,school.school_name));
  }
  $("schoolFilter").value = "";
  $("schoolBFilter").value = "";
  syncPrimaryBenchmarkPicker();
  let trackedMinimum;
  function trackMinimum() {
    if (state.minimumAttendance === trackedMinimum) return;
    trackedMinimum = state.minimumAttendance;
    track("attendance_filter_changed", {minimum_attendance: trackedMinimum});
  }
  function changeAttendanceBound(which, value) {
    setAttendanceBound(which, value);
    if (which === "minimum") trackMinimum();
  }
  for(const which of ["minimum","maximum"]){
    $(which+"AttendanceRange").addEventListener("input",event=>setAttendanceBound(which,event.target.value));
    $(which+"AttendanceRange").addEventListener("change",event=>changeAttendanceBound(which,event.target.value));
    $(which+"AttendanceNumber").addEventListener("change",event=>changeAttendanceBound(which,event.target.value));
    $(which+"AttendanceNumber").addEventListener("keydown",event=>{
      if(event.key==="Enter"){event.preventDefault();changeAttendanceBound(which,event.target.value);}
    });
  }
  $("attendanceRangeTrack").addEventListener("pointerdown",event=>{
    if(event.target!==$("attendanceRangeTrack")&&!event.target.classList.contains("attendance-range-fill"))return;
    const r=event.currentTarget.getBoundingClientRect();
    const value=Math.round(ATTENDANCE_RANGE_MAX*Math.max(0,Math.min(1,(event.clientX-r.left)/r.width)));
    const which=Math.abs(value-state.minimumAttendance)<Math.abs(value-state.maximumAttendance)?"minimum":"maximum";
    changeAttendanceBound(which,value);$(which+"AttendanceRange").focus();
  });
  $("attendanceFilterToggle").addEventListener("click",()=>{
    $("attendanceFilterPanel").hidden=!$("attendanceFilterPanel").hidden;
    $("attendanceFilterToggle").setAttribute("aria-expanded",String(!$("attendanceFilterPanel").hidden));
  });
  $("resetMinimumAttendance").addEventListener("click",()=>{setAttendanceBounds(0,ATTENDANCE_RANGE_MAX);trackMinimum();$("attendanceFilterPanel").hidden=true;$("attendanceFilterToggle").setAttribute("aria-expanded","false");$("attendanceFilterToggle").focus();});
  function trackYears() {
    track("year_comparison_changed", {baseline_year: String(state.baseline), target_year: String(state.target)});
  }
  $("baselineYear").addEventListener("change", () => {
    state.baseline = Number($("baselineYear").value);
    if (state.baseline >= state.target) {
      state.target = availableYears.find(y => y > state.baseline) ?? 2026;
      if (state.target <= state.baseline) state.baseline = availableYears.filter(y => y < state.target).at(-1) ?? FIRST_YEAR;
    }
    synchronizeYears(); render(); trackYears();
  });
  $("targetYear").addEventListener("change", () => {
    state.target = Number($("targetYear").value);
    if (state.target <= state.baseline) {
      state.baseline = availableYears.filter(y => y < state.target).at(-1) ?? FIRST_YEAR;
    }
    synchronizeYears(); render(); trackYears();
  });
  $("mapFocusMode").addEventListener("change",()=>{
    const focus = $("mapFocusMode").value;
    if(Object.hasOwn(realignmentLabels,focus)){
      state.groupIds=realignmentPreset(focus);state.mapFocus="custom";state.schoolId=null;state.comparisonSchoolIds=[];state.baseline=2023;state.target=LAST_YEAR;state.metric="pct";state.mapCapacity=null;state.minimumAttendance=0;state.maximumAttendance=ATTENDANCE_RANGE_MAX;synchronizeYears();renderGroupChips();render();return;
    }
    if (focus === "conference" && state.mapFocus !== focus) trackConference(state.conference, "focus_mode");
    state.mapFocus=focus;
    state.schoolId=null;state.comparisonSchoolIds=[];$("schoolBFilter").value="";
    render();
  });
  $("conferenceFilter").addEventListener("change",()=>{
    state.conference=$("conferenceFilter").value;
    state.mapFocus="conference";state.comparisonSchoolIds=[];render();
    trackConference(state.conference, "dropdown");
  });
  $("schoolFilter").addEventListener("change",()=>{
    state.schoolId=$("schoolFilter").value?Number($("schoolFilter").value):null;
    state.mapFocus=state.schoolId===null?"all":"school";
    state.comparisonSchoolIds=state.schoolId===null?[]:
      state.comparisonSchoolIds.filter(id=>id!==state.schoolId);
    render();
    showSelectedMapTooltip();
    if (state.schoolId !== null) trackSchool(state.schoolId, "dropdown");
  });
  $("clearMapSelection").addEventListener("click",clearMapSelection);
  $("mapAddGroupSchool").addEventListener("click",()=>{
    const id=Number($("mapGroupSchoolFilter").value);
    if(id&&!state.groupIds.includes(id)){state.groupIds.push(id);track("custom_group_changed",{action:"add",school_count:state.groupIds.length});}
    renderGroupChips();render();
  });
  $("selectedConference").addEventListener("click",()=>{
    if(state.schoolId===null)return;
    const school=cohort.find(s=>Number(s.school_id)===state.schoolId);
    if(!school)return;
    state.conference=school.conference_2026;state.mapFocus="conference";
    state.schoolId=null;state.comparisonSchoolIds=[];render();
    trackConference(state.conference, "school_detail");
  });
  $("schoolBFilter").addEventListener("change", () => {
    selectComparisonSchool($("schoolBFilter").value ? Number($("schoolBFilter").value) : null);
  });
  $("conferenceMode").addEventListener("change",changePrimaryBenchmark);
  $("comparisonConference").addEventListener("change",()=>{if($("conferenceMode").value==="selected")changePrimaryBenchmark();});
  $("conferenceLineage").addEventListener("change",changePrimaryBenchmark);
  $("addBenchmark").addEventListener("click",()=>{
    $("additionalBenchmarkField").hidden=!$("additionalBenchmarkField").hidden;
    $("addBenchmark").setAttribute("aria-expanded",String(!$("additionalBenchmarkField").hidden));
    if(!$("additionalBenchmarkField").hidden)$("additionalBenchmarkSelect").focus();
  });
  $("additionalBenchmarkSelect").addEventListener("change",()=>addAnotherBenchmark($("additionalBenchmarkSelect").value));
  $("addGroupSchool").addEventListener("click", () => {
    const id = Number($("groupSchoolFilter").value);
    if (id && !state.groupIds.includes(id)){state.groupIds.push(id);track("custom_group_changed",{action:"add",school_count:state.groupIds.length});}
    renderGroupChips(); render();
  });
  restoreShareState();
  trackedMinimum = state.minimumAttendance;
  syncBenchmarkDraftControls();
  $("fullRankings").addEventListener("toggle",renderFullRankings);
  $("fullRankings").querySelector("summary").addEventListener("click", () => {
    if (!$("fullRankings").open) track("rankings_opened", {ranking_type: state.moverType});
  });
  $("rankingsSearch").addEventListener("input",renderFullRankings);
  $("clearRankingsSearch").addEventListener("click",()=>{$("rankingsSearch").value="";renderFullRankings();$("rankingsSearch").focus();});
  for(const button of document.querySelectorAll("[data-ranking-sort]"))button.addEventListener("click",()=>{
    const key=button.dataset.rankingSort;
    rankingSort={key,desc:rankingSort.key===key?!rankingSort.desc:key!=="name"};renderFullRankings();
  });
  $("keyStatsMembership").addEventListener("change",()=>{
    state.keyStatsMembership=$("keyStatsMembership").value;
    renderMovers();
    track("conference_membership_changed", {membership_mode: state.keyStatsMembership});
  });
  $("conferenceTrendMembership").addEventListener("change",()=>{
    renderConferenceComparison();renderConferenceTrend();renderConferenceInsights();syncShareUrl();
    track("conference_membership_changed", {membership_mode: $("conferenceTrendMembership").value});
  });
  $("conferenceTrendAdd").addEventListener("change",event=>{
    if(event.target.value)addConferenceTrend(event.target.value);
  });
  $("conferenceCapacityMetric").addEventListener("change",renderConferenceTrend);
  $("conferenceTrendReset").addEventListener("click",()=>{
    selectedConferenceTrends=[...defaultConferenceTrends];renderConferenceTrend();
  });
  renderConferenceTrend();
  for (const button of document.querySelectorAll(".mover-type-button")) {
    button.addEventListener("click", () => {
      state.moverType=button.dataset.moverType;
      renderMovers();
    });
  }
  for (const button of document.querySelectorAll(".metric-button")) {
    button.addEventListener("click", () => {
      const requested=button.dataset.metric, capacity=requested==="capacityLevel"?"level":requested==="capacityChange"?"change":null;
      if (state.target <= state.baseline && !["attendance","capacityLevel"].includes(requested)) return;
      const underlying=capacity==="level"?"attendance":capacity==="change"?"pct":requested;
      if (state.metric===underlying && state.mapCapacity===capacity) return;
      state.metric=underlying;state.mapCapacity=capacity;render();
      track("metric_changed",{attendance_metric:requested});
    });
  }
  $("zoomIn").addEventListener("click",()=>d3.select("#atlasMap").transition().duration(160).call(zoom.scaleBy,1.35));
  $("zoomOut").addEventListener("click",()=>d3.select("#atlasMap").transition().duration(160).call(zoom.scaleBy,1/1.35));
  $("zoomReset").addEventListener("click",()=>d3.select("#atlasMap").transition().duration(160).call(zoom.transform,d3.zoomIdentity));
}

function selectComparisonSchool(next) {
  $("schoolBFilter").value="";
  if(next===null)return;
  if(state.schoolId===null){selectSchool(next, "comparison_dropdown");return;}
  if(next===state.schoolId || state.comparisonSchoolIds.includes(next) ||
    state.comparisonSchoolIds.length>=MAX_COMPARISON_SCHOOLS)return;
  state.comparisonSchoolIds.push(next);
  const primary = schoolForAnalytics(state.schoolId);
  const comparison = schoolForAnalytics(next);
  if (primary && comparison) track("comparison_school_added", {
    primary_school: primary.school_name, comparison_school: comparison.school_name,
  });
  refreshSelectedSeriesCharts();
}

function removeComparisonSchool(id) {
  state.comparisonSchoolIds=state.comparisonSchoolIds.filter(selected=>selected!==id);
  hiddenWeeklySeries.delete("school:"+id);
  refreshSelectedSeriesCharts();
}

function refreshSelectedSeriesCharts() {
  void renderProgramInsights();
  renderTrendChart();
  if (PUBLIC_BUILD && state.schoolId!==null && !$('weeklyTrendWrap').hidden)
    renderPilotWeeklyChart(state.schoolId,2026);
  syncShareUrl();
}

function renderSuggestedComparisons() {
  const container=$("suggestedComparisons");
  container.replaceChildren();
  const suggestions=suggestedComparisonsFor(state.schoolId,cohort)
    .filter(school=>!state.comparisonSchoolIds.includes(Number(school.school_id)));
  container.hidden=suggestions.length===0;
  if(!suggestions.length)return;
  const caption=document.createElement("span");
  caption.className="suggested-comparisons-label";
  caption.textContent="Suggested:";
  container.append(caption);
  const full=state.comparisonSchoolIds.length>=MAX_COMPARISON_SCHOOLS;
  for(const school of suggestions){
    const button=document.createElement("button");
    button.type="button";
    button.className="suggested-school-chip";
    button.textContent=school.school_name;
    prependMark(button,"school",school.school_id,2026,18);
    button.setAttribute("aria-label","Compare with "+school.school_name);
    button.disabled=full;
    button.addEventListener("click",()=>selectComparisonSchool(Number(school.school_id)));
    container.append(button);
  }
}

function renderSelectedComparisonSchools() {
  const container=$("selectedComparisonSchools");
  container.replaceChildren();
  container.hidden=state.comparisonSchoolIds.length===0;
  const picker=$("schoolBFilter");
  picker.value="";
  picker.disabled=state.comparisonSchoolIds.length>=MAX_COMPARISON_SCHOOLS;
  const excluded=new Set([state.schoolId,...state.comparisonSchoolIds]);
  for(const option of picker.options)if(option.value)option.disabled=excluded.has(Number(option.value));
  if(container.hidden)return;
  const label=document.createElement("span");
  label.textContent="Comparing:";
  container.append(label);
  for(const id of state.comparisonSchoolIds){
    const school=cohort.find(item=>Number(item.school_id)===id);
    if(!school)continue;
    const button=document.createElement("button");
    button.type="button";button.className="selected-comparison-chip";
    button.setAttribute("aria-label","Remove "+school.school_name+" from comparison");
    const name=document.createElement("span");name.textContent=school.school_name;
    const close=document.createElement("span");close.className="remove-mark";
    close.textContent="×";close.setAttribute("aria-hidden","true");
    button.append(name,close);
    prependMark(button,"school",id,2026,18);
    button.addEventListener("click",()=>removeComparisonSchool(id));
    container.append(button);
  }
  if(picker.disabled){
    const note=document.createElement("span");
    note.textContent="3-school comparison limit";
    container.append(note);
  }
}

function synchronizeYears() {
  $("baselineYear").value = state.baseline;
  $("targetYear").value = state.target;
  $("baselineYear").disabled = false;
  $("baselineYear").title="Choose an earlier season";
}

function initializeMap(geo) {
  const svg = d3.select("#atlasMap");
  viewport = svg.append("g").attr("class","map-viewport");
  stateMap = viewport.append("g").attr("class","states");
  viewport.append("g").attr("class","map-points");
  projection = d3.geoAlbersUsa().scale(1180).translate([480,285]);
  if (geo && topojson && geo.objects?.states) {
    const states = topojson.feature(geo,geo.objects.states);
    projection.fitExtent([[35,45],[925,540]],states);
    stateMap.selectAll("path").data(states.features).join("path")
      .attr("class","state-shape").attr("d",d3.geoPath(projection));
  }
  zoom = d3.zoom().scaleExtent([1,5]).translateExtent([[-50,-50],[1010,645]])
    .extent([[0,0],[960,585]]).on("zoom",event=>{
      mapZoomScale=event.transform.k;
      viewport.attr("transform",event.transform);
      if (!$("mapSchoolChooser").hidden) closeSchoolChooser();
      // Keep symbols and their hit areas constant in screen pixels while zoom separates stadiums.
      viewport.select(".map-points").selectAll("g.map-marker")
        .attr("transform",mapMarkerTransform);
    });
  svg.call(zoom);
  svg.on("dblclick.zoom",null).on("wheel.zoom",null);
  svg.on("click.clearSelection",event=>{
    // D3 suppresses the click after a drag; marker clicks select a school.
    if(event.defaultPrevented || event.target.closest(".map-marker")) return;
    if(state.mapFocus!=="all" || state.schoolId!==null) clearMapSelection();
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape") closeSchoolChooser();
  });
  document.addEventListener("pointerdown",event=>{
    const chooser=$("mapSchoolChooser");
    if(!chooser.hidden && !chooser.contains(event.target) &&
        !event.target.closest(".map-marker")) closeSchoolChooser();
  });
}

function attendanceContext(schoolId) {
  return state.metric==="attendance"||state.target<=state.baseline ?
    disruptionsInSeason(disruptionRows,schoolId,state.target) :
    disruptionsForComparison(disruptionRows,schoolId,state.baseline,state.target);
}
function contextSummary(items) {
  return items.map(d=>d.title).join("; ");
}

// Rank the actual visible strokes, in screen-equivalent marker coordinates.
// The hit shapes are 12px wide, and SVG zoom keeps their rendered width constant.
function distanceToSegment(x,y,[x1,y1,x2,y2]) {
  const vx=x2-x1,vy=y2-y1;
  const lengthSquared=vx*vx+vy*vy;
  const t=lengthSquared ? Math.max(0,Math.min(1,((x-x1)*vx+(y-y1)*vy)/lengthSquared)) : 0;
  return Math.hypot(x-(x1+t*vx),y-(y1+t*vy));
}

function mapPointerCandidates(event, fallback) {
  if (event.type==="focus" || !Number.isFinite(event.clientX) || !viewport)
    return [{point:fallback,distance:0,centerDistance:0}];
  const [x,y]=d3.pointer(event,viewport.node());
  const candidates=[];
  const hitRadius=event.pointerType==="touch"||window.matchMedia("(pointer:coarse)").matches?12:9;
  for(const point of hoveredPlotPoints) {
    const dx=(x-point.coordinates[0])*mapZoomScale/mapMarkerScale();
    const dy=(y-point.coordinates[1])*mapZoomScale/mapMarkerScale();
    const centerDistance=Math.hypot(dx,dy);
    const geometry=point.geometry;
    const distance=geometry?.hitSegments?.length ?
      Math.min(...geometry.hitSegments.map(segment=>distanceToSegment(dx,dy,segment))) :
      Math.max(0,centerDistance-(state.metric==="attendance" && point.value!=null ?
        mapRadius(point.value) : 3.1));
    if(distance<=hitRadius/mapMarkerScale()) candidates.push({point,distance,centerDistance});
  }
  candidates.sort((a,b)=>a.distance-b.distance || a.centerDistance-b.centerDistance ||
    a.point.school_id-b.point.school_id);
  return candidates.length?candidates:[{point:fallback,distance:0,centerDistance:0}];
}

function closeSchoolChooser() {
  const chooser=$("mapSchoolChooser");
  if (!chooser) return;
  chooser.hidden=true;
  chooser.replaceChildren();
}

function showSchoolChooser(event,candidates) {
  hideTooltip();
  const chooser=$("mapSchoolChooser");
  chooser.replaceChildren();
  const head=document.createElement("div");head.className="map-chooser-head";
  const label=document.createElement("strong");label.textContent="Select school";
  const close=document.createElement("button");close.type="button";
  close.className="map-chooser-close";close.setAttribute("aria-label","Close school choices");
  close.textContent="×";close.addEventListener("click",closeSchoolChooser);
  head.append(label,close);chooser.append(head);
  for(const {point} of candidates) {
    const button=document.createElement("button");button.type="button";
    button.className="map-chooser-option";
    const name=document.createElement("span");name.textContent=point.school_name;
    const value=document.createElement("small");
    value.textContent=point.value==null?"Unavailable":
      mapValueLabel(point.value);
    button.append(name,value);
    button.addEventListener("click",()=>{closeSchoolChooser();selectSchool(point.school_id, "map_chooser");});
    chooser.append(button);
  }
  chooser.hidden=false;
  const rect=document.querySelector(".map-stage").getBoundingClientRect();
  const x=Number.isFinite(event.clientX)?event.clientX-rect.left+12:12;
  const y=Number.isFinite(event.clientY)?event.clientY-rect.top+12:12;
  chooser.style.left=Math.max(6,Math.min(x,rect.width-chooser.offsetWidth-6))+"px";
  chooser.style.top=Math.max(6,Math.min(y,rect.height-chooser.offsetHeight-6))+"px";
}

function activateMapMarker(event,fallback) {
  event.stopPropagation();
  const candidates=mapPointerCandidates(event,fallback);
  const nearest=candidates[0];
  const ambiguous=candidates.filter(candidate=>candidate.distance<=5.5/mapMarkerScale() &&
    candidate.distance<=nearest.distance+2.5/mapMarkerScale());
  if (ambiguous.length>1) {
    showSchoolChooser(event,ambiguous);
    return;
  }
  closeSchoolChooser();
  selectSchool(nearest.point.school_id, "map");
}

function focusMapMarker(point) {
  if (!point.coordinates || currentHoverSchoolId===point.school_id) return;
  const markers=viewport.select(".map-points").selectAll("g.map-marker");
  // Highlight only the arrow under the cursor; do not visually change neighbors.
  markers.classed("hovered",d=>d.school_id===point.school_id);
  markers.filter(d=>d.school_id===point.school_id).raise();
  currentHoverSchoolId=point.school_id;
}

function showTooltip(event, point) {
  if (!$("mapSchoolChooser").hidden) return;
  point=mapPointerCandidates(event,point)[0].point;
  if(!event.selection)focusMapMarker(point);
  const tip=$("mapTooltip"), row=point.target;
  const level=state.metric==="attendance";
  const metric=state.mapCapacity ? (point.value==null?"No eligible capacity data":mapValueLabel(point.value)+(state.mapCapacity==="level"?" of listed capacity":" change in capacity filled")) : level ? `${attendanceFormat(point.value)} reported attendance / game` :
    point.comparison ? `${formattedChange(point.value,state.metric)} change` : "No comparable values";
  tip.replaceChildren();
  const name=document.createElement("b");name.textContent=point.school_name;
  const years=document.createElement("small");
  years.textContent=level ? `${state.target}${state.target===2026?" (provisional)":""}` :
    state.target===2026 ? `${state.baseline} → 2026 (provisional)` :
      `${state.baseline} → ${state.target}`;
  const value=document.createElement("span");value.textContent=metric;
  const averages=document.createElement("small");
  averages.className="map-tooltip-averages";
  const smallDelta=point.comparison?.difference!==0 && Number.isFinite(point.comparison?.difference) &&
    Math.abs(point.comparison.difference)<1.5;
  const averageLabel=v=>smallDelta&&Number.isFinite(v)?
    v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}):attendanceFormat(v);
  averages.textContent=level ? "" :
      `${state.baseline}: ${averageLabel(point.baseline?.average_reported_attendance)} per game\n${state.target}: ${averageLabel(row?.average_reported_attendance)} per game`;
  if(state.mapCapacity){
    const before=capacityValue(point.school_id,state.baseline),after=capacityValue(point.school_id,state.target);
    const c=capacityFor(point.school_id,state.target);
    averages.textContent=(state.mapCapacity==="change"?state.baseline+": "+percentCapacity(before)+" → ":"")+state.target+": "+percentCapacity(after)+(c?" · "+c.games+" reviewed home games":"");
  }
  averages.hidden=level&&!state.mapCapacity;
  tip.append(name,years,value,averages);
  if (!level && mapNeutral(point)) {
    const note=document.createElement("small");
    note.className="map-tooltip-neutral";
    note.textContent=state.mapCapacity?`Near-flat arrow (under ${MAP_NEUTRAL_PCT} percentage point); displayed change is rounded.`:`Near-flat arrow (under ${MAP_NEUTRAL_PCT}% of baseline); displayed change is rounded.`;
    tip.append(note);
  }
  const context=attendanceContext(point.school_id);
  if(context.length){
    const flag=document.createElement("small");
    flag.className="disruption-tooltip-note";
    flag.textContent="Attendance context: "+contextSummary(context);
    tip.append(flag);
  }
  tip.hidden=false;
  const rect=document.querySelector(".map-stage").getBoundingClientRect();
  // Anchor to the actual marker, including keyboard focus. Favor its empty
  // side and otherwise place the tooltip above/below it, not over the arrow.
  const marker=viewport.select(".map-points").selectAll("g.map-marker")
    .filter(d=>d.school_id===point.school_id).node();
  const bounds=marker?.getBoundingClientRect();
  const x=bounds?(bounds.left+bounds.right)/2-rect.left :
    Number.isFinite(event.clientX)?event.clientX-rect.left:rect.width/2;
  const y=bounds?(bounds.top+bounds.bottom)/2-rect.top :
    Number.isFinite(event.clientY)?event.clientY-rect.top:rect.height/2;
  const width=tip.offsetWidth,height=tip.offsetHeight,gap=10,padding=6;
  const clamp=(v,max)=>Math.max(padding,Math.min(v,max-padding));
  let left,top;
  if(rect.width-x-gap>=width+padding) {
    left=x+gap;top=clamp(y-height/2,rect.height-height);
  } else if(x-gap>=width+padding) {
    left=x-width-gap;top=clamp(y-height/2,rect.height-height);
  } else {
    left=clamp(x-width/2,rect.width-width);
    top=clamp(y<rect.height/2?y+gap:y-height-gap,rect.height-height);
  }
  tip.style.left=`${left}px`;
  tip.style.top=`${top}px`;
}

function hideTooltip() {
  currentHoverSchoolId=null;
  $("mapTooltip").hidden = true;
  viewport?.select(".map-points").selectAll("g.map-marker")
    .classed("hovered",false);
}

function clearMapSelection() {
  hideTooltip();
  closeSchoolChooser();
  state.mapFocus="all";
  state.schoolId=null;
  state.comparisonSchoolIds=[];
  $("schoolBFilter").value="";
  render();
}

function selectSchool(schoolId, method) {
  if (state.mapFocus !== "school" || state.schoolId !== schoolId) trackSchool(schoolId, method);
  closeSchoolChooser();
  state.mapFocus="school";
  state.schoolId = schoolId;
  state.comparisonSchoolIds=state.comparisonSchoolIds.filter(id=>id!==schoolId);
  $("schoolFilter").value = schoolId;
  render();
  showSelectedMapTooltip();
}

function showSelectedMapTooltip() {
  const point=hoveredPlotPoints.find(p=>p.school_id===state.schoolId);
  if(point)showTooltip({type:"focus",selection:true},point);
}

function renderMagnitudeKey() {
  const key=$("mapLengthKey"), samples=$("mapLengthSamples");
  key.hidden=state.metric === "attendance";
  if (key.hidden) return;
  samples.replaceChildren();
  const examples=state.mapCapacity==="change"?[{value:5,label:"5 points"},{value:25,label:"25 points"},{value:75,label:"75 points"}]:state.metric==="pct" ?
    [{value:5,label:"5%"},{value:25,label:"25%"},{value:75,label:"75%"}] :
    [{value:2500,label:"2,500"},{value:12500,label:"12,500"},{value:37500,label:"37,500"}];
  const ns="http://www.w3.org/2000/svg";
  for (const example of examples) {
    const geometry=arrowGeometry(example.value,state.metric);
    const item=document.createElement("span");item.className="map-length-item";
    const svg=document.createElementNS(ns,"svg");
    svg.setAttribute("viewBox","-20 -17 40 34");svg.setAttribute("aria-hidden","true");
    for (const [shape,width] of [[geometry.path,geometry.strokeWidth],[geometry.tipPath,1.65]]) {
      const path=document.createElementNS(ns,"path");
      path.setAttribute("d",shape);path.setAttribute("fill","none");
      path.setAttribute("stroke",themeColor("--rise"));path.setAttribute("stroke-width",String(width));
      path.setAttribute("stroke-linecap","round");path.setAttribute("stroke-linejoin","round");
      svg.append(path);
    }
    const label=document.createElement("span");label.textContent=example.label;
    item.append(svg,label);samples.append(item);
  }
  key.removeAttribute("data-loading");
}

function renderMap() {
  closeSchoolChooser();
  const svg = d3.select("#atlasMap");
  const focusIds=activeFocusIds();
  const inFocus=d=>focusIds===null||focusIds.has(d.school_id);
  const displayPoints=mapPoints.map(p=>{
    if(!state.mapCapacity)return p;
    const before=capacityValue(p.school_id,state.baseline),after=capacityValue(p.school_id,state.target);
    const value=state.mapCapacity==="level"?after:before==null||after==null?null:after-before;
    return {...p,value,comparison:value==null||state.mapCapacity==="level"?null:{before,after,difference:value,value}};
  });
  const plotting = displayPoints.map(p => ({...p,coordinates:p.mappable ?
    projection([p.geo.longitude,p.geo.latitude]) : null,
    geometry:state.metric==="attendance" ? null :
      arrowGeometry(p.value,state.metric,p.comparison?.before)})).filter(p => p.coordinates);
  hoveredPlotPoints=plotting;
  currentHoverSchoolId=null;
  const selection = viewport.select(".map-points").selectAll("g.map-marker")
    .data(plotting,d => d.school_id).join(
      enter => {
        const g = enter.append("g").attr("class","map-marker").attr("role","button").attr("tabindex",0);
        g.append("circle").attr("class","marker-ring");
        g.append("path").attr("class","marker-arrow");
        g.append("path").attr("class","marker-tip");
        g.append("circle").attr("class","marker-hit-circle");
        g.append("path").attr("class","marker-hit-shaft");
        g.append("path").attr("class","marker-hit-tip");
        g.append("title");
        return g;
      }, update => update, exit => exit.remove()
    )
    .attr("transform",mapMarkerTransform)
    .classed("hovered",false)
    .classed("active",d => d.school_id === state.schoolId)
    .classed("muted",d => !inFocus(d))
    .classed("unavailable",d => d.value === null)
    .attr("aria-label",d => `${d.school_name}: ${d.value == null ? "unavailable" :
      mapValueLabel(d.value)+(state.mapCapacity==="level"?" of listed capacity":state.mapCapacity==="change"?" change in capacity filled":state.metric==="attendance"?" reported average":"")+(mapNeutral(d)?" (near-flat before rounding)":"")}`+
      (attendanceContext(d.school_id).length?"; documented attendance context":""))
    .on("mouseenter",showTooltip).on("mousemove",showTooltip).on("mouseleave",hideTooltip)
    .on("focus",showTooltip).on("blur",hideTooltip)
    .on("click",activateMapMarker)
    .on("keydown",(event,d) => {if(event.key==="Enter"||event.key===" "){event.preventDefault();selectSchool(d.school_id, "map_keyboard");}});
  // Draw quiet context markers first so the highlighted conference remains legible.
  selection.sort((a,b) => Number(inFocus(a)) - Number(inFocus(b)) ||
    Number(a.school_id === state.schoolId) - Number(b.school_id === state.schoolId));
  selection.select(".marker-ring")
    .attr("r",d => state.metric === "attendance" && d.value !== null ? mapRadius(d.value) :
      d.value === null ? 3.8 : 0)
    .attr("fill",d => d.value === null ? themeColor("--paper") : !inFocus(d) ? themeColor("--map-muted") : themeColor("--gold"))
    .attr("stroke",d => d.value === null ? themeColor("--neutral") : !inFocus(d) ? themeColor("--map-muted") : themeColor("--paper"))
    .attr("stroke-dasharray",null);
  selection.select(".marker-arrow")
    .attr("d",d => state.metric === "attendance" ? null : mapGeometry(d)?.path ?? null)
    .attr("stroke",d => !inFocus(d) ? themeColor("--map-muted") : mapNeutral(d) ? themeColor("--neutral") : d.value > 0 ? themeColor("--rise") : themeColor("--fall"))
    .attr("stroke-width",d => {
      const g=state.metric==="attendance"?null:mapGeometry(d);
      return (g?.strokeWidth??0) + (d.school_id===state.schoolId?0.4:0);
    });
  selection.select(".marker-tip")
    .attr("d",d => state.metric === "attendance" ? null : mapGeometry(d)?.tipPath ?? null)
    .attr("stroke",d => !inFocus(d) ? themeColor("--map-muted") : mapNeutral(d) ? themeColor("--neutral") : d.value > 0 ? themeColor("--rise") : themeColor("--fall"))
    .attr("stroke-width",d => d.school_id === state.schoolId ? 1.95 : 1.65);
  // Stroke-only transparent targets follow the exact arrow instead of masking neighbors.
  selection.select(".marker-hit-circle")
    .attr("r",d=>state.metric==="attendance" && d.value!==null ?
      mapRadius(d.value)+5 : d.value===null ? 10 : 0)
    .style("pointer-events",d=>state.metric==="attendance"||d.value===null?"all":"none");
  selection.select(".marker-hit-shaft")
    .attr("d",d=>state.metric==="attendance"?null:d.geometry?.path??null);
  selection.select(".marker-hit-tip")
    .attr("d",d=>state.metric==="attendance"?null:d.geometry?.tipPath??null);
  selection.select("title").text(d => `${d.school_name}: ${d.value == null ? "no reported value" :
    mapValueLabel(d.value)}`);
  const focusPoints = plotting.filter(inFocus);
  $("mapStatus").textContent=attendanceRangeActive()
    ? `${plotting.length} of ${mappedProgramCount} mapped schools meet attendance range`+
      (focusIds===null?"":` · ${focusPoints.length} highlighted`)
    : focusIds===null
      ? `${focusPoints.filter(p=>p.value!==null).length} of ${plotting.length} mapped schools with values`
      : `${focusPoints.length} of ${plotting.length} mapped schools highlighted`;
  $("mapTitle").textContent = state.mapCapacity==="level"?"Stadium capacity filled (%)":state.mapCapacity==="change"?"Change in capacity filled (percentage points)":state.metric === "attendance" ? "Average reported attendance" : "Change in home attendance";
  $("mapRange").textContent = state.metric === "attendance" ?
    `${state.target} season` : `${state.baseline} → ${state.target}`;
  const riseLegend = $("riseLegendItem");
  riseLegend.lastElementChild.textContent = state.mapCapacity==="level"?"Capacity filled":state.metric === "attendance" ? "Reported level" : "Increase";
  $("flatLegendItem").lastElementChild.textContent=state.mapCapacity==="change"?"Stable (under 1 percentage point)":"Stable (<1%)";
  riseLegend.querySelector("i").classList.toggle("rise",state.metric!=="attendance");
  riseLegend.querySelector("i").style.backgroundColor = state.metric === "attendance" ? "#a78c50" : "";
  $("fallLegendItem").hidden = state.metric === "attendance";
  $("unavailableLegendItem").lastElementChild.textContent = state.mapCapacity?"Unavailable":state.metric === "attendance" ? "Not reported" : "Not comparable";
  $("flatLegendItem").hidden = state.metric === "attendance";
  $("markerScaleLegend").hidden=state.metric!=="attendance";
  $("markerScaleLegend").textContent=state.metric==="attendance"
    ? (state.mapCapacity==="level"?"Circle size = percent of listed capacity.":"Circle size = reported attendance per game.") : "";
  renderMagnitudeKey();
  svg.attr("aria-label",state.mapCapacity?$("mapTitle").textContent+" · "+$("mapRange").textContent:state.metric === "attendance"
    ? `Stadium locations (2026) showing ${state.target} reported attendance level`
    : `Stadium locations (2026) showing changes from ${state.baseline} to ${state.target}`);
}

function renderSchoolCard() {
  const panel=$("selectedSchoolCard");
  const item=cohort.find(s=>Number(s.school_id)===state.schoolId);
  const selected=state.schoolId!==null&&!!item;
  panel.hidden=!selected;
  if(!selected)return;
  const schoolGames=$("schoolGamesLink"),schoolRival=$("schoolRivalryLink");
  schoolGames.href="./game-attendance.html?"+new URLSearchParams({host:String(state.schoolId),from:"2012",to:"2026",group:"season"});
  schoolRival.href="./game-attendance.html?"+new URLSearchParams({view:"rivalries",team:String(state.schoolId)});
  const palette=teamPalette(state.schoolId);
  panel.style.setProperty("--school-primary",palette.primary);
  panel.style.setProperty("--school-secondary",palette.secondary);
  const before = schoolIndex.get(`${state.schoolId}:${state.baseline}`);
  const after = schoolIndex.get(`${state.schoolId}:${state.target}`);
  const change = state.target===2026 ?
    compareProvisionalYtd(before,after,"pct") : compareSchool(before,after,"pct");
  $("selectedName").textContent = item.school_name;
  $("selectedName").title=item.school_name;
  for(const id of ["selectedBefore","selectedNow","selectedAbsolute","selectedDifference"])$(id).title=item.school_name+" · reported home attendance";
  prependMark($("selectedName"),"school",state.schoolId,2026,22);
  $("selectedConference").textContent = `${item.conference_2026} (2026)`;
  prependMark($("selectedConference"),"conference",item.conference_2026,2026,18);
  const level=state.metric==="attendance";
  $("selectedBefore").textContent=level?(after?.reported_home_games>0?after.reported_home_games.toLocaleString("en-US"):"—"):attendanceFormat(before?.average_reported_attendance);
  $("selectedNow").textContent=attendanceFormat(after?.average_reported_attendance);
  $("selectedAbsolute").textContent=level?(after?.reported_home_games>0?compactSpectatorCount(after.total_reported_attendance):"—"):change?fansDelta(change.difference):"—";
  const displayedChange=change?.value??null;
  $("selectedDifference").textContent=displayedChange===null?"—":formattedChange(displayedChange,"pct");
  const changeColor=themeColor(displayedChange===null?"--soft":displayedChange>=0?"--rise":"--fall");
  $("selectedAbsolute").style.color=level?themeColor("--ink"):changeColor;
  $("selectedDifference").style.color=changeColor;
  const candidate = candidateIndex.get(`${state.schoolId}:${state.target}`);
  const coverageText=(row,year)=>{
    if(!row) return `${year}: No qualified annual attendance`;
    const label=sourceLabel(row.attendance_source);
    const ncaa=row.attendance_source?.startsWith("ncaa_");
    const games=ncaa
      ? `${row.reported_home_games} credited home games`
      : `${row.reported_home_games} of ${row.completed_home_games} games reported`;
    return `${year}: ${label}, ${games}` +
      (row.missing_home_games ? ` (${row.missing_home_games} missing)` : "") +
      (row.data_through ? `, updated ${new Date(row.data_through).toLocaleDateString("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",year:"numeric"})}` : "");
  };
  $("selectedCoverage").textContent = after ? coverageText(after,state.target)
    : candidate ? `${state.target}: CFBD ${candidate.verification_status.replaceAll("_"," ")}; not qualified for annual trends`
    : `${state.target}: No qualified annual attendance`;
  const baselineYear=state.baseline;
  $("baselineSourceRow").hidden=level;
  $("baselineCoverage").textContent=coverageText(before,baselineYear);
  const baselineLink=$("baselineReportSource");
  baselineLink.hidden=level||!before?.source_url;
  if(before?.source_url) {
    baselineLink.href=before.source_url;
    baselineLink.textContent=String(baselineYear);baselineLink.title=$("baselineCoverage").textContent;baselineLink.setAttribute("aria-label",`View ${baselineYear} source`);
  }
  const special = $("annualSpecialNote");
  const exception = item.school_name === "LSU" && state.target === 2015 && after
    ? "2015 home-credit exception"
    : item.school_name === "UL Monroe" && (state.baseline===2006||state.target===2006)
    ? "2006 printed-average exception" : "";
  special.replaceChildren();
  special.hidden = !exception;
  if (exception) {
    const link = document.createElement("a");
    link.href = "./methodology.html#adjustments";
    link.textContent = "Details in methodology";
    special.append(exception+". ",link);
  }
  const link = $("annualReportSource");
  link.hidden = !after?.source_url && !(state.target===2026 && after?.reported_home_games>0);
  if(!link.hidden) {
    if(state.target===2026) {
      link.href="#gameDetailTitle";
      link.removeAttribute("target");
      link.textContent="2026 sources";link.title=$("selectedCoverage").textContent;link.setAttribute("aria-label","View 2026 game sources");
    } else {
      link.href=after.source_url;
      link.target="_blank";
      link.textContent=String(state.target);link.title=$("selectedCoverage").textContent;link.setAttribute("aria-label",`View ${state.target} source`);
    }
  }
  $("selectedStadium").textContent = locations.get(state.schoolId)?.stadium || "2026 stadium location unavailable";
  const cap = capacityFor(state.schoolId,state.target), capNote=$("capacitySchoolSummary");
  capNote.hidden=!cap;
  capNote.textContent=cap ? `${state.target} · ${(100*cap.utilization).toFixed(1)}% of listed capacity · ${attendanceFormat(cap.average_capacity)} seats/game · ${cap.near_capacity_games}/${cap.games} games at 98%+ (reviewed archive)${cap.annual_totals_match===false?" · Annual and reviewed game totals differ; see methodology.":""}` : "";
  const targetRecord=recordFor(state.schoolId,state.target), baselineRecord=recordFor(state.schoolId,state.baseline);
  const performanceNote=$("performanceSchoolSummary");
  const showBaseline=state.metric!=="attendance"&&state.baseline!==state.target&&baselineRecord;
  performanceNote.hidden=!targetRecord&&!showBaseline;
  performanceNote.textContent=(showBaseline?`${state.baseline}: ${recordLabel(baselineRecord)}${targetRecord?" · ":""}`:"")+
    (targetRecord?`${state.target}: ${recordLabel(targetRecord)}${state.target===2026?" to date":""}`:"")+
    " · Overall record";
  performanceNote.title="All completed games, including away, neutral and postseason games.";
  const context=attendanceContext(state.schoolId), notice=$("disruptionNotice");
  notice.replaceChildren();notice.hidden=!context.length;
  if(context.length) {
    const lead=document.createElement("strong");lead.textContent="Attendance context: ";
    notice.append(lead,document.createTextNode(contextSummary(context)+". "));
    const detail=document.createElement("a");
    detail.href="./methodology.html#disruptions";detail.textContent="Why this is flagged";
    notice.append(detail);
  }
}

let rankingRows=[], rankingSort={key:"pct",desc:true}, rankingMetric=null, rankingEntity=null;
let lastRankingScrollKey=null;
function rankNumber(value){return Number.isFinite(value)?value:null;}
function selectRankEntity(row,conferences){
  if(conferences){
    if (state.mapFocus !== "conference" || state.conference !== row.conference) trackConference(row.conference, "rankings");
    state.conference=row.conference;state.mapFocus="conference";state.schoolId=null;state.comparisonSchoolIds=[];render();
  }else selectSchool(row.school.school_id, "rankings");
}
function rankingContext(row,conferences){
  return conferences?[]:disruptionsForComparison(disruptionRows,row.school.school_id,state.baseline,state.target);
}
function appendRankingName(element,row,conferences,size=18){
  const mark=markLogo(conferences?"conference":"school",conferences?row.conference:row.school.school_id,conferences&&state.keyStatsMembership==="fixed"?2026:state.target,size);
  if(mark)element.append(mark);
  const label=document.createElement("span");label.className="rank-entity-name";label.textContent=row.name;element.append(label);
  const context=rankingContext(row,conferences);
  if(context.length){
    const flag=document.createElement("span");flag.className="mover-context-marker";
    flag.textContent="(context)";flag.title=contextSummary(context);element.append(flag);
  }
  return context;
}
function renderFullRankings(){
  const conferences=state.moverType==="conference",level=state.metric==="attendance";
  const details=$("fullRankings"),query=$("rankingsSearch").value.trim().toLocaleLowerCase();
  const from=state.baseline,to=state.target===2026?"2026":String(state.target);
  $("rankingsTitle").textContent=(conferences?"Conference":"School")+" Attendance Rankings";
  $("rankingsCount").textContent=rankingRows.length+" "+(conferences?(rankingRows.length===1?"conference":"conferences"):(rankingRows.length===1?"school":"schools"));
  $("rankingsSearch").placeholder="Search "+(conferences?"conferences":"schools")+"…";
  $("rankingsSearch").setAttribute("aria-label",$("rankingsSearch").placeholder.replace("…",""));
  $("clearRankingsSearch").disabled=!query;
  $("rankingsScope").textContent=[level?to:from+" → "+to,$("moversSubtitle").textContent].filter(Boolean).join(" · ");
  const labels={name:conferences?"Conference":"School",before:String(from),average:to,difference:"Change / game",pct:"% change",utilization:"% of capacity",utilChange:"Capacity change (percentage points)"};
  for(const th of document.querySelectorAll("[data-ranking-column]")){
    const key=th.dataset.rankingColumn;th.hidden=["utilization","utilChange"].includes(key)?!state.mapCapacity||(key==="utilChange"&&level):level&&["before","difference","pct"].includes(key);
    th.querySelector("button > span").textContent=labels[key];
    th.querySelector(".ranking-sort-indicator").textContent=key===rankingSort.key?(rankingSort.desc?" ▼":" ▲"):"";
    if(key===rankingSort.key)th.setAttribute("aria-sort",rankingSort.desc?"descending":"ascending");else th.removeAttribute("aria-sort");
  }
  const capacitySort=["utilization","utilChange"].includes(rankingSort.key);
  const sorted=rankingRows.filter(row=>!capacitySort||Number.isFinite(row[rankingSort.key])).sort((a,b)=>{
    const x=a[rankingSort.key],y=b[rankingSort.key];
    if(x==null)return y==null?a.name.localeCompare(b.name):1;
    if(y==null)return -1;
    const cmp=typeof x==="string"?x.localeCompare(y):x-y;
    return cmp*(rankingSort.desc?-1:1)||a.name.localeCompare(b.name);
  });
  if(capacitySort)$("rankingsCount").textContent=sorted.length+" eligible "+(conferences?(sorted.length===1?"conference":"conferences"):(sorted.length===1?"school":"schools"));
  const selectedIndex=conferences||state.schoolId===null?-1:sorted.findIndex(row=>Number(row.school.school_id)===Number(state.schoolId));
  const selected=selectedIndex<0?null:sorted[selectedIndex];
  const rankLabel=$("selectedRankingPosition");
  const rankBasis={pct:"% growth",difference:"change / game",average:to+" avg.",before:from+" avg.",name:"A–Z",utilization:"% of capacity",utilChange:"capacity change (percentage points)"}[rankingSort.key]||"";
  rankLabel.textContent=selected?selected.name+" · #"+(selectedIndex+1)+" ("+rankBasis+(rankingSort.desc?"":" ↑")+")":"";
  rankLabel.hidden=!selected;
  if(!details.open){lastRankingScrollKey=null;return;}
  const visible=sorted.map((row,i)=>({row,position:i+1})).filter(({row})=>row.name.toLocaleLowerCase().includes(query));
  const body=$("rankingsRows"),scroll=body.closest(".rankings-scroll"),previousScroll=scroll.scrollTop;
  body.replaceChildren();
  let selectedRow=null;
  for(const {row,position} of visible){
    const tr=document.createElement("tr");
    const pos=document.createElement("td");pos.className="rank-position";pos.textContent=position;tr.append(pos);
    const name=document.createElement("th");name.scope="row";
    const button=document.createElement("button");button.type="button";button.className="rank-entity-button";
    const context=appendRankingName(button,row,conferences);
    button.title=(conferences?"Highlight ":"Select ")+row.name+(context.length?": "+contextSummary(context):"");
    if(!conferences&&state.schoolId!==null&&Number(state.schoolId)===Number(row.school.school_id)){
      button.setAttribute("aria-current","true");
      tr.classList.add("selected-ranking-row");
      selectedRow=tr;
    }
    button.onclick=()=>selectRankEntity(row,conferences);name.append(button);tr.append(name);
    for(const key of ["before","average","difference","pct","utilization","utilChange"]){
      const td=document.createElement("td");td.hidden=["utilization","utilChange"].includes(key)?!state.mapCapacity||(key==="utilChange"&&level):level&&key!=="average";
      const value=row[key];td.dataset.value=value==null?"":String(value);
      td.textContent=value==null?"—":key==="utilization"?percentCapacity(value):key==="utilChange"?ppCapacity(value):key==="pct"?formattedChange(value,"pct"):key==="difference"?fansDelta(value):attendanceFormat(value);
      if(key==="utilization"&&row.capacityCoverage)td.title=row.capacityCoverage;
      if(["difference","pct"].includes(key)&&value!=null)td.className=value>0?"conference-positive":value<0?"conference-negative":"";
      tr.append(td);
    }
    body.append(tr);
  }
  const scrollKey=selectedRow?String(state.schoolId):null;
  scroll.scrollTop=previousScroll;
  if(selectedRow&&lastRankingScrollKey!==null&&scrollKey!==lastRankingScrollKey){
    const bounds=scroll.getBoundingClientRect(),rowBounds=selectedRow.getBoundingClientRect();
    const headerHeight=body.closest("table").tHead.getBoundingClientRect().height;
    const visibleTop=bounds.top+headerHeight;
    if(rowBounds.top<visibleTop||rowBounds.bottom>bounds.bottom){
      scroll.scrollTop+=rowBounds.top-visibleTop-Math.max(0,(scroll.clientHeight-headerHeight-rowBounds.height)/2);
    }
  }
  lastRankingScrollKey=scrollKey;
  $("rankingsNote").textContent=(selected&&!selectedRow?"Selected school is outside the search results. ":"")+(query?visible.length+" of ":"")+sorted.length+" "+(conferences?(sorted.length===1?"conference":"conferences"):(sorted.length===1?"school":"schools"))+(capacitySort?" with eligible capacity data. ":" with reported ending-season attendance. ")+(level?"":"— means no qualifying value or comparison. ")+(conferences?"Conference figures use entire conference memberships, not just the highlighted subset of schools. ":"")+(state.mapCapacity?" Capacity columns use eligible reviewed games; conference values require all members.":"");
}
function renderMovers() {
  const section=$("moversSection");
  const level=state.metric==="attendance";
  const scopeConferences=new Set(currentPoints.map(s=>s.conference_2026).filter(Boolean));
  const canRankConferences=!attendanceRangeActive() && scopeConferences.size>1;
  document.querySelector(".mover-type-switch").hidden=!canRankConferences;
  if(!canRankConferences)state.moverType="school";
  const conferences=state.moverType==="conference";
  const attendanceYear=state.target===2026?"2026":String(state.target);
  for(const [id,kind] of [["highestAverage","Highest"],["lowestAverage","Lowest"]]){
    $(id).querySelector(".mover-label").textContent=`${kind} attendance (${attendanceYear})`;
  }
  $("moversTitle").textContent=(state.mapCapacity?"Attendance Stats: ":"Key Stats: ")+(level
    ? `${state.target}`
    : `${state.baseline} vs. ${state.target===2026?"2026":state.target}`);
  section.hidden=false;
  section.setAttribute("aria-busy","false");
  $("keyStatsMembershipField").hidden=!conferences;
  $("keyStatsMembership").value=state.keyStatsMembership;
  for(const button of document.querySelectorAll(".mover-type-button")){
    const active=button.dataset.moverType===state.moverType;
    button.classList.toggle("active",active);
    button.setAttribute("aria-pressed",String(active));
  }

  const names=conferences
    ? [...new Set(currentPoints.map(s=>s.conference_2026))].filter(Boolean).sort()
    : [];
  const comparisonRows=conferences ? names.map(name=>{
    const historical=state.keyStatsMembership==="historical";
    const series=conferenceTrendSeries(conferenceRows,historicalConferenceRows,name,
      historical?"historical":"fixed");
    const members=cohort.filter(s=>s.conference_2026===name);
    const yearValue=year=>year===2026
      ? conference2026Ytd(members,schoolIndex).average
      : series.find(d=>d.year===year)?.average;
    const first=yearValue(state.baseline),last=yearValue(state.target);
    if(!Number.isFinite(last)||last<=0)return null;
    const difference=Number.isFinite(first)&&first>0?last-first:null;
    const pct=difference===null?null:100*difference/first;
    return {name,conference:name,before:rankNumber(first),average:last,difference,pct,result:difference===null?null:{difference,value:pct}};
  }).filter(Boolean) : currentPoints.map(school=>{
    const average=school.target?.average_reported_attendance;
    if(!Number.isFinite(average)||school.target?.reported_home_games<=0)return null;
    const compare=state.target===2026?compareProvisionalYtd:compareSchool;
    const difference=compare(school.baseline,school.target,"absolute")?.difference??null;
    const pct=compare(school.baseline,school.target,"pct")?.value??null;
    return {name:school.school_name,school,before:school.baseline?.reported_home_games>0?rankNumber(school.baseline.average_reported_attendance):null,average,difference,pct,result:difference===null?null:{difference,value:pct}};
  }).filter(Boolean);

  const byAbsolute=state.metric==="absolute";
  const rank=row=>byAbsolute?row.difference:row.pct;
  const comparable=comparisonRows.filter(row=>rank(row)!==null&&Number.isFinite(rank(row)));
  const rises=comparable.filter(row=>rank(row)>0).sort((a,b)=>rank(a)-rank(b));
  const falls=comparable.filter(row=>rank(row)<0).sort((a,b)=>rank(a)-rank(b));
  const ranked=[...comparisonRows].sort((a,b)=>a.average-b.average);
  const entries={
    largestRise:level?null:rises.at(-1),
    largestFall:level?null:falls[0],
    highestAverage:ranked.at(-1),
    lowestAverage:ranked[0],
  };
  for(const id of ["largestRise","largestFall"]){
    $(id).hidden=level;
  }
  for(const [id,row] of Object.entries(entries)){
    const entry=$(id),button=entry.querySelector("button");
    button.disabled=!row;
    const name=entry.querySelector(".mover-school");
    name.replaceChildren();
    const context=row?appendRankingName(name,row,conferences,18):[];
    if(!row)name.textContent="No qualifying result";
    const value=entry.querySelector(".mover-value");value.replaceChildren();
    if(!row){value.textContent="—";button.title="No qualifying result";button.onclick=null;continue;}
    const aLevel=id==="highestAverage"||id==="lowestAverage";
    value.append(document.createTextNode(aLevel?attendanceFormat(row.average):byAbsolute?fansDelta(row.difference):formattedChange(row.pct,"pct")));
    const detail=document.createElement("small");
    detail.textContent=aLevel?"/ game":byAbsolute?(row.pct==null?"":formattedChange(row.pct,"pct")):fansDelta(row.difference)+" / game";
    if(detail.textContent)value.append(detail);
    value.classList.toggle("conference-positive",!aLevel&&row.difference>0);
    value.classList.toggle("conference-negative",!aLevel&&row.difference<0);
    button.title=(conferences?"Highlight ":"Select ")+row.name+(context.length?"; Attendance context: "+contextSummary(context):"");
    if(!conferences&&!aLevel){const h=schoolTrendSeries(row.school.school_id).filter(x=>x.year<=state.baseline&&!x.exception&&Number.isFinite(x.average));if(h.length>=5&&row.before!=null&&row.average!=null){const hi=Math.max(...h.map(x=>x.average)),lo=Math.min(...h.map(x=>x.average));if(row.difference<0&&row.before>=hi*.98&&row.average>lo){const contextNote=document.createElement("small");contextNote.className="mover-context";contextNote.textContent="From near a historical high";name.append(contextNote);button.title+=`; Starting season was near its recorded high; historical low ${attendanceFormat(lo)}.`;}}}
    if(!conferences&&Number(row.school.school_id)===2199&&state.target===2026&&!aLevel){const marker=document.createElement("small");marker.className="mover-context";marker.textContent="Reporting basis not reconciled";name.append(marker);}
    button.onclick=()=>selectRankEntity(row,conferences);
  }
  $("moverEntityHeading").textContent=conferences?"Conference":"School";
  rankingRows=comparisonRows.map(row=>{
    if(!conferences){const after=capacityValue(row.school.school_id,state.target),before=capacityValue(row.school.school_id,state.baseline);return {...row,utilization:after,utilChange:before==null||after==null?null:after-before};}
    const after=conferenceCapacity(row.conference,state.target,state.keyStatsMembership),before=conferenceCapacity(row.conference,state.baseline,state.keyStatsMembership);
    return {...row,utilization:after.covered===after.eligible?after.value:null,utilChange:after.covered===after.eligible&&before.covered===before.eligible&&after.value!=null&&before.value!=null?after.value-before.value:null,capacityCoverage:after.covered+"/"+after.eligible+" member schools with eligible data"};
  });
  const rankingMode=state.mapCapacity||state.metric;
  if(rankingMetric!==rankingMode||rankingEntity!==state.moverType){
    rankingMetric=rankingMode;rankingEntity=state.moverType;
    rankingSort={key:state.mapCapacity==="level"?"utilization":state.mapCapacity==="change"?"utilChange":level?"average":byAbsolute?"difference":"pct",desc:true};
  }
  const scope=conferences
    ? state.keyStatsMembership==="historical"
      ? "Members in each season · changes include membership changes"
      : "Same 2026 member schools across seasons"
    : state.mapFocus==="bcs"?"Historical BCS AQ cohort"
    : state.mapFocus==="p5"?"Historical P5 cohort"
    : state.mapFocus==="p4"?"P4 cohort"
    : state.mapFocus==="conference"?`${state.conference} (2026 members)`
    : state.mapFocus==="custom"?"Custom group":"";
  const minimumScope=attendanceRangeActive()
    ? (state.maximumAttendance===ATTENDANCE_RANGE_MAX?attendanceFormat(state.minimumAttendance)+"+":state.minimumAttendance===0?"Up to "+attendanceFormat(state.maximumAttendance):attendanceFormat(state.minimumAttendance)+"–"+attendanceFormat(state.maximumAttendance))+" per game in "+(state.target===2026?"2026":state.target)
    : "";
  const description=[scope,minimumScope].filter(Boolean).join(" · ");
  $("moversSubtitle").textContent=description;
  $("moversSubtitle").hidden=!description;
  renderFullRankings();
}

// Independent conference overview using the same validated aggregates as Key Stats.
// Historical names are literal: Pac-10/Pac-12 and Big East/American are not silently merged.
function renderConferenceComparison() {
  const basis=$("conferenceTrendMembership").value;
  const historical=basis==="historical";
  const level=state.metric==="attendance";
  const fromYear=state.baseline,toYear=state.target;
  const label=year=>year===2026?"2026":String(year);
  $("conferenceTableFromHeading").textContent=label(fromYear)+" / game";
  $("conferenceTableToHeading").textContent=label(toYear)+" / game";
  $("conferenceTableFromHeading").hidden=level;
  $("conferenceTableChangeHeading").hidden=level;
  $("conferenceTablePctHeading").hidden=level;

  const rows=$("conferenceTableRows");
  rows.replaceChildren();
  const names=historical
    ? [...new Set(historicalConferenceRows.filter(row=>
        Number(row.season)===fromYear || (toYear!==2026 && Number(row.season)===toYear)
      ).map(row=>row.conference).concat(toYear===2026?
        cohort.map(row=>row.conference_2026):[]))].filter(Boolean)
    : [...new Set(cohort.map(row=>row.conference_2026))].filter(Boolean);
  const values=names.map(name=>{
    const series=conferenceTrendSeries(conferenceRows,historicalConferenceRows,name,
      historical?"historical":"fixed");
    const members=cohort.filter(row=>row.conference_2026===name);
    const value=year=>year===2026
      ? conference2026Ytd(members,schoolIndex).average
      : series.find(point=>point.year===year)?.average;
    const from=value(fromYear),to=value(toYear);
    if ((!Number.isFinite(from)||from<=0) && (!Number.isFinite(to)||to<=0))return null;
    const difference=from>0&&to>0?to-from:null;
    const pct=difference!==null?100*difference/from:null;
    return {name,from:from>0?from:null,to:to>0?to:null,difference,pct};
  }).filter(Boolean).filter(item=>!level||item.to!==null);

  const rank=row=>level?row.to:state.metric==="absolute"?row.difference:row.pct;
  values.sort((a,b)=>{
    const x=rank(a),y=rank(b);
    if(x===null&&y!==null)return 1;
    if(x!==null&&y===null)return -1;
    return x===null?a.name.localeCompare(b.name):(y-x)||a.name.localeCompare(b.name);
  });
  for(const item of values){
    const tr=document.createElement("tr");
    const name=document.createElement("th");
    name.scope="row";
    const swatch=document.createElement("i");
    swatch.className="conference-table-swatch";
    swatch.style.backgroundColor=conferenceColor(item.name);
    swatch.setAttribute("aria-hidden","true");
    const select=document.createElement("button");
    select.type="button";select.className="conference-trend-table-link";
    select.title="Add "+item.name+" to conference trends";
    select.append(swatch,document.createTextNode(item.name));
    prependMark(select,"conference",item.name,!historical?2026:item.to!==null?toYear:fromYear,24);
    select.addEventListener("click",()=>addConferenceTrend(item.name));
    name.append(select);
    tr.append(name);
    const cells=[
      item.from===null?"—":attendanceFormat(item.from),
      item.to===null?"—":attendanceFormat(item.to)+(toYear===2026?"*":""),
      item.difference===null?"—":fansDelta(item.difference),
      item.pct===null?"—":formattedChange(item.pct,"pct"),
    ];
    cells.forEach((text,i)=>{
      const td=document.createElement("td");
      td.textContent=text;
      if(i===0||i>=2)td.hidden=level;
      if(i>=2 && item.difference!==null)td.className=item.difference>0?
        "conference-positive":item.difference<0?"conference-negative":"";
      tr.append(td);
    });
    rows.append(tr);
  }
  $("conferenceComparisonSubtitle").textContent=level
    ? label(toYear)+" (reported attendance/game)"
    : label(fromYear)+" → "+label(toYear)+" (reported attendance/game)";
  $("conferenceComparisonNote").textContent=
    (historical
      ? "Actual conference members each year (realignment included)."
      : "Fixed 2026 conference membership across seasons.")+
    " — means unavailable."+
    (toYear===2026?" *2026 is provisional.":"");
}


// Conference-only chart is independent of school and map year selections.
function addConferenceTrend(name){
  if(!selectedConferenceTrends.includes(name)){
    selectedConferenceTrends.push(name);renderConferenceTrend();
    trackConference(name, "conference_trend");
  }
  $("conferenceTrendAdd").value="";
}
// Stable, color-independent styles for the most frequently compared conferences.
const conferenceDashes={"ACC":null,"Big Ten":"8 4","Big 12":"12 3 2 3","SEC":"2 4","Pac-10":"6 3 2 3","Pac-12":"10 4","Big East":"3 3 9 3","Conference USA":"5 4","American Athletic":"10 3 3 3","Sun Belt":"4 3","Mid-American":"7 3 2 3","Mountain West":"9 5","FBS Independents":"1 4","Western Athletic":"6 5"};
// Editorial paragraphs consume the same qualified inputs as the visualizations.
let nationalEditorialChange=null, conferenceEditorialSeries=[];
function setTakeaway(id,result){
  const node=$(id),text=result?.text||"";
  if(node.textContent!==text)node.textContent=text;
  node.hidden=!text;
}
function editorialLevel(){return state.metric==="attendance"||state.target<=state.baseline;}
function editorialSeries(series){
  return series.map(item=>{
    let name=item.name,subject,fromConference,toConference;
    if(item.benchmark){
      const before=item.data.find(p=>p.year===state.baseline),after=item.data.find(p=>p.year===state.target);
      const school=cohort.find(s=>Number(s.school_id)===state.schoolId);
      const targetConference=after?.conference||(item.type==="historical"&&state.target===2026?school?.conference_2026:null);
      if(item.type==="historical"||item.type==="selected"){
        const from=before?.conference,to=targetConference||item.conferenceMark;
        if(to&&(editorialLevel()||from===to)){name=to==="FBS Independents"?"FBS Independents":"the "+to;subject=name+" average";}
        else if(from&&to&&from!==to){fromConference=from;toConference=to;name=`the ${from} and ${to} averages`;subject="its conference average";}
        else {name=item.type==="historical"?"its conference average":item.name;subject=name;}
      }else if(item.type==="fixed"){name="the average for 2026 "+item.conferenceMark+" members";subject=name;}
      else if(item.type==="custom"){name="the custom group";subject=name+" average";}
    }
    return {name,subject,fromConference,toConference,data:item.data.map(point=>({
    year:point.year,average:point.average,
    valid:item.schoolId!=null
      ? editorialQualified(schoolIndex.get(item.schoolId+":"+point.year))
      : Number.isFinite(point.average)&&point.reported>0&&point.missing===0&&
        (point.year===2026?point.eligible>0&&point.verified===point.eligible:!point.exception&&point.verified===point.eligible)
    }))};
  });
}
function renderConferenceInsights(){
  const section=$("conferenceInsights"),picker=$("conferenceInsightCompare"),items=$("conferenceInsightsItems"),more=$("conferenceInsightsMore"),status=$("conferenceInsightsStatus");
  if(!programSummary||state.mapFocus!=="conference"||state.conference==="All"){
    section.hidden=true;conferenceReportKey="";return;
  }
  const mode=$("conferenceTrendMembership").value,name=state.conference,from=state.baseline,to=state.target,level=state.metric==="attendance";
  const options=conferenceReportNames(programSummary,to,mode).filter(n=>n!==name);
  if(!options.includes(conferenceReportComparison))conferenceReportComparison="";
  const key=[name,from,to,mode,level,conferenceReportComparison].join("|");
  if(key===conferenceReportKey)return;
  conferenceReportKey=key;
  section.hidden=false;$("conferenceInsightsTitle").textContent=name+" insights";
  picker.replaceChildren(option("","No comparison"),...options.map(n=>option(n,n)));
  picker.value=conferenceReportComparison;
  picker.onchange=()=>{conferenceReportComparison=picker.value;track("conference_insight_compare",{conference:name,comparison:conferenceReportComparison||"none"});renderConferenceInsights();syncShareUrl();};
  const findings=conferenceInsights(programSummary,name,from,to,mode,conferenceReportComparison||null,level);
  status.textContent=(level?String(to):from+"–"+to)+" · "+(mode==="fixed"?"2026 membership":"Historical membership")+(findings.length===0?" · No qualifying findings for this selection.":"");
  items.replaceChildren();more.hidden=findings.length<=3;
  track("conference_insights_loaded",{conference:name,comparison:!!conferenceReportComparison,finding_count:findings.length,membership_mode:mode});
  let limit=3;
  function paint(){
    items.replaceChildren();
    for(const item of findings.slice(0,limit)){
      const card=document.createElement("details");card.className="program-insight conference-insight";card.dataset.category=item.category;
      const summary=document.createElement("summary"),headline=document.createElement("span"),period=document.createElement("small");
      headline.textContent=item.headline;period.textContent=item.period+" · "+item.quality;summary.append(headline,period);card.append(summary);
      const body=document.createElement("p");body.textContent=item.detail;card.append(body);
        if(item.analysis){
          const notes=document.createElement("details"),title=document.createElement("summary"),copy=document.createElement("p");
          title.textContent="How we calculated this";copy.textContent=item.analysis;
          notes.append(title,copy);d.append(notes);
        }
      const metrics={conference:name,category:item.category,membership_mode:mode};
      card.addEventListener("toggle",()=>{if(card.open)track("conference_insight_open",metrics);});
      if(item.evidence?.length){
        const box=document.createElement("details"),heading=document.createElement("summary");box.className="insight-data";heading.textContent="View supporting data";box.append(heading);
        const table=document.createElement("table");
        for(const [i,row] of item.evidence.entries()){const tr=table.insertRow();for(const [j,value] of row.entries()){const cell=document.createElement(i&&j?"td":"th");cell.textContent=String(value);tr.append(cell);}}
        box.append(table);card.append(box);box.addEventListener("toggle",()=>{if(box.open)track("conference_insight_evidence",metrics);});
      }
      const controls=document.createElement("div");controls.className="program-insight-actions";
      const share=document.createElement("button");share.type="button";share.className="text-button";share.textContent="Share";
      share.onclick=async()=>{track("conference_insight_share",metrics);const url=new URL(location.href);url.hash="conferenceInsights";await shareFinding(item.headline+" "+item.detail+"\n\nVia CFB Crowds",url.href,share);};
      const method=document.createElement("a");method.href="./methodology.html#conference-insights-method";method.textContent="Methodology";controls.append(share,method);card.append(controls);items.append(card);
    }
    more.hidden=findings.length<=3;more.textContent=limit>=findings.length?"Fewer insights":"More insights";
  }
  more.onclick=()=>{limit=limit>=findings.length?3:findings.length;paint();track("conference_insights_more",{conference:name,expanded:limit>3});};
  paint();
}

function renderConferenceTakeaway(){
  const result=$("conferenceCapacityMetric").checked?null:conferenceTakeaway({series:conferenceEditorialSeries,from:state.baseline,to:state.target,level:editorialLevel(),mode:$("conferenceTrendMembership").value});
  // The existing membership note directly beneath this chart identifies the basis.
  setTakeaway("conferenceTakeaway",result);
}
function renderConferenceTrend(){
  conferenceTooltipPinned=false;conferenceTooltipPosition=null;
  const tooltip=$("conferenceTrendTooltip");tooltip.hidden=true;
  const mode=$("conferenceTrendMembership").value;
  $("conferenceCapacityControl").hidden=!historicalCapacity.size;
  const useCapacity=historicalCapacity.size>0&&$("conferenceCapacityMetric").checked;
  const names=[...new Set((mode==="historical"?historicalConferenceRows.map(r=>r.conference):
    cohort.map(r=>r.conference_2026)).filter(Boolean))].sort();
  selectedConferenceTrends=selectedConferenceTrends.filter(name=>names.includes(name));
  if(!selectedConferenceTrends.length)selectedConferenceTrends=defaultConferenceTrends.filter(name=>names.includes(name));
  const picker=$("conferenceTrendAdd");picker.replaceChildren(option("","Add conference…"));
  for(const name of names.filter(n=>!selectedConferenceTrends.includes(n)))picker.append(option(name,name));
  picker.disabled=picker.options.length<=1;
  syncShareUrl();
  const series=selectedConferenceTrends.map(name=>{
    const data=conferenceTrendSeries(conferenceRows,historicalConferenceRows,name,mode);
    const current=conference2026Ytd(cohort.filter(r=>r.conference_2026===name),schoolIndex);
    const points=useCapacity?Array.from({length:LAST_YEAR-FIRST_YEAR+1},(_,i)=>{const year=FIRST_YEAR+i,c=conferenceCapacity(name,year,mode);return {year,average:c.eligible>0&&c.covered===c.eligible?c.value:null,covered:c.covered,eligible:c.eligible};}):data.map(d=>d.year===2026?{...d,...current}:d);
    return {name,color:conferenceColor(name),dash:conferenceDashes[name]??null,data:points};
  });
  conferenceEditorialSeries=useCapacity?[]:editorialSeries(series);
  renderConferenceTakeaway();
  const legend=$("conferenceTrendLegend");legend.replaceChildren();
  for(const item of series){
    const button=document.createElement("button");button.type="button";
    button.className="conference-trend-chip";
    button.disabled=series.length===1;button.setAttribute("aria-label","Remove "+item.name);
    const swatch=document.createElementNS("http://www.w3.org/2000/svg","svg");
    swatch.setAttribute("class","conference-key-swatch");swatch.setAttribute("viewBox","0 0 36 8");swatch.setAttribute("aria-hidden","true");
    d3.select(swatch).append("line").attr("x1",1).attr("x2",35).attr("y1",4).attr("y2",4).attr("stroke",item.color).attr("stroke-width",2.5).attr("stroke-dasharray",item.dash);
    button.append(swatch,document.createTextNode(item.name+" ×"));
    const latest=item.data.filter(d=>d.average!==null&&Number.isFinite(d.average)).at(-1)?.year??2026;
    prependMark(button,"conference",item.name,mode==="fixed"?2026:latest,18);
    button.addEventListener("click",()=>{
      selectedConferenceTrends=selectedConferenceTrends.filter(n=>n!==item.name);renderConferenceTrend();
    });legend.append(button);
  }
  const svg=d3.select("#conferenceTrendChart");svg.selectAll("*").remove();
  const compact=narrowMapQuery.matches,w=compact?Math.max(300,svg.node().parentElement.clientWidth):1050,
    h=(compact?230:300)+Math.max(0,series.length-6)*18,margin=compact?{left:37,right:18,top:18,bottom:28}:{left:65,right:38,top:25,bottom:35};
  svg.attr("viewBox","0 0 "+w+" "+h);
  svg.append("text").attr("class","conference-axis-unit").attr("x",margin.left).attr("y",11).text(useCapacity?"% of listed capacity":"Average reported attendance / home game");
  const x=d3.scaleLinear().domain([FIRST_YEAR,LAST_YEAR]).range([margin.left,w-margin.right]);
  const max=d3.max(series.flatMap(s=>s.data.map(d=>d.average).filter(Number.isFinite)))||(useCapacity?100:100000);
  const y=d3.scaleLinear().domain([0,max*1.08]).nice().range([h-margin.bottom,margin.top]);
  svg.append("g").attr("class","chart-grid").attr("transform","translate("+margin.left+",0)")
    .call(d3.axisLeft(y).ticks(5).tickSize(-(w-margin.left-margin.right)).tickFormat(""));
  svg.append("g").attr("class","chart-axis").attr("transform","translate("+margin.left+",0)")
    .call(d3.axisLeft(y).ticks(5).tickFormat(d=>useCapacity?Math.round(d)+"%":Math.round(d/1000)+"k"));
  svg.append("g").attr("class","chart-axis").attr("transform","translate(0,"+(h-margin.bottom)+")")
    .call(d3.axisBottom(x).tickValues(compact?[FIRST_YEAR,2010,2020,LAST_YEAR]:[FIRST_YEAR,2005,2010,2015,2020,2025,LAST_YEAR])
      .tickFormat(d=>d===LAST_YEAR?"26*":String(d)).tickSizeOuter(0));
  const line=d3.line().defined(d=>Number.isFinite(d.average)).x(d=>x(d.year)).y(d=>y(d.average));
  for(const item of series){
    svg.append("path").datum(item.data).attr("class","chart-line conference-trend-series")
      .attr("data-conference",item.name).attr("stroke",item.color).attr("stroke-width",2.5).attr("stroke-dasharray",item.dash).attr("d",line);
    svg.append("g").selectAll("circle").data(item.data.filter(d=>Number.isFinite(d.average)))
      .join("circle").attr("cx",d=>x(d.year)).attr("cy",d=>y(d.average))
      .attr("r",d=>d.year===LAST_YEAR?3.5:2.2).attr("fill",item.color);
  }
  const hover=svg.append("g").attr("class","conference-trend-hover").attr("pointer-events","none").style("display","none");
  const rule=hover.append("line").attr("class","chart-hover-rule").attr("y1",margin.top).attr("y2",h-margin.bottom);
  const dots=hover.append("g");let year=2025;
  function position(){positionChartTooltip(tooltip,svg.node(),x(year),w);}
  conferenceTooltipPosition=position;
  function showYear(next){
    year=Math.max(FIRST_YEAR,Math.min(LAST_YEAR,next));
    rule.attr("x1",x(year)).attr("x2",x(year));hover.style("display",null);
    const points=series.map(item=>({item,d:item.data.find(d=>d.year===year)}));
    dots.selectAll("circle").data(points.filter(p=>Number.isFinite(p.d?.average)),p=>p.item.name)
      .join("circle").attr("class","chart-hover-point").attr("cx",x(year)).attr("cy",p=>y(p.d.average)).attr("r",5).attr("fill",p=>p.item.color);
    tooltip.replaceChildren();
    const head=document.createElement("strong");head.textContent=year+(useCapacity?" capacity filled":" attendance");tooltip.append(head);
    const metric=document.createElement("small");metric.className="tooltip-metric";
    metric.textContent=useCapacity?"Percent of listed capacity":"Average reported attendance per home game";tooltip.append(metric);
    const coverageNotes=[];
    for(const {item,d} of points){
      const row=document.createElement("div");row.className="tooltip-series";
      const label=document.createElement("span"),chip=document.createElement("i");chip.style.background=item.color;
      label.append(chip,document.createTextNode(item.name));
      prependMark(label,"conference",item.name,mode==="fixed"?2026:year,16);
      const value=document.createElement("b");value.textContent=Number.isFinite(d?.average)?useCapacity?percentCapacity(d.average):attendanceFormat(d.average):"—";
      row.append(label,value);tooltip.append(row);
      if(useCapacity&&d?.eligible){const coverage=document.createElement("small");coverage.textContent=item.name+": "+d.covered+" of "+d.eligible+" member schools eligible.";coverageNotes.push(coverage);}
      else if(year===LAST_YEAR&&d?.eligible){
        const coverage=document.createElement("small");
        coverage.textContent=item.name+": "+(d.reported===d.completed?d.reported:d.reported+" of "+d.completed)+
          " home games across "+(d.verified===d.eligible?d.verified:d.verified+" of "+d.eligible)+" schools.";
        coverageNotes.push(coverage);
      }
    }
    tooltip.append(...coverageNotes);
    const note=document.createElement("small");note.textContent=year===LAST_YEAR?
      "Provisional data through "+(ytdDataThroughLabel()||"date unavailable"):
      (mode==="historical"?"Actual members in "+year:"Fixed 2026 school cohorts");
    tooltip.append(note);tooltip.hidden=false;position();
  }
  function hide(){if(!conferenceTooltipPinned){hover.style("display","none");tooltip.hidden=true;}}
  svg.node().parentElement.onscroll=dismissFloatingTooltips;
  svg.on("pointermove",event=>{
    if(conferenceTooltipPinned||event.pointerType==="touch")return;
    const [px]=d3.pointer(event,svg.node());if(px>=margin.left&&px<=w-margin.right)showYear(Math.round(x.invert(px)));
  }).on("pointerleave",hide).on("click",event=>{
    const [px]=d3.pointer(event,svg.node());if(px>=margin.left&&px<=w-margin.right){
      conferenceTooltipPinned=true;showYear(Math.round(x.invert(px)));
    }
  }).on("keydown",event=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
    event.preventDefault();conferenceTooltipPinned=true;
    showYear(event.key==="Home"?FIRST_YEAR:event.key==="End"?LAST_YEAR:year+(event.key==="ArrowRight"?1:-1));
  }).on("focus",()=>{if(!conferenceTooltipPinned)showYear(year);}).on("blur",hide);
  $("conferenceTrendNote").textContent=(mode==="historical"?
    "Members in each season; changes can reflect schools joining or leaving, not just attendance changes.":"Same 2026 member schools tracked across seasons.")+
    (useCapacity?" Capacity ratios use summed crowds and nominal seats across all members; gaps mean incomplete eligible coverage.":" Gaps indicate unavailable attendance.")+" *2026 is provisional.";
}

function compactSpectatorCount(value) {
  if(!Number.isFinite(value))return "—";
  if(Math.abs(value)>=1000000)return (value/1000000).toFixed(2)+"M";
  return Math.round(value).toLocaleString("en-US");
}

// The national reference is intentionally independent of every map focus and range bound.
// Both populations use the same source-qualified games and the same season rules.
function pooledAttendance(points,levelMode){
  const rows=points.filter(p=>(levelMode||p.comparison)&&p.target?.reported_home_games>0&&Number.isFinite(p.target?.total_reported_attendance));
  const sum=(key,field)=>rows.reduce((n,p)=>n+(Number.isFinite(p[key]?.[field])?p[key][field]:0),0);
  const toTotal=sum("target","total_reported_attendance"),toGames=sum("target","reported_home_games");
  const fromTotal=sum("baseline","total_reported_attendance"),fromGames=sum("baseline","reported_home_games");
  const toAverage=toGames>0?toTotal/toGames:null,fromAverage=fromGames>0?fromTotal/fromGames:null;
  const comparable=!levelMode&&Number.isFinite(fromAverage)&&Number.isFinite(toAverage);
  const change=comparable?toAverage-fromAverage:null;
  return {count:rows.length,toTotal,toGames,fromGames,toAverage,fromAverage:comparable?fromAverage:null,change,changePct:comparable&&fromAverage>0?100*change/fromAverage:null};
}
function selectionScope(){
  if(state.mapFocus==="conference"&&state.conference!=="All")return state.conference;
  if(state.mapFocus==="bcs")return "BCS AQ";
  if(state.mapFocus==="p5")return "Historical P5";
  if(state.mapFocus==="p4")return "P4";
  if(state.mapFocus==="custom")return realignmentLabels[selectedRealignment()]||"Custom group";
  return "All FBS";
}
function renderAveragesSummary(levelMode,allPoints) {
  const national=pooledAttendance(allPoints,levelMode);
  const beforeYear=state.baseline,afterLabel=String(state.target);
  const schoolSelected=state.schoolId!==null&&cohort.some(s=>Number(s.school_id)===state.schoolId);
  const scope=selectionScope(),filtered=attendanceRangeActive();
  const groupSelected=!schoolSelected&&(scope!=="All FBS"||filtered);
  const selected=schoolSelected||groupSelected;
  for(const cell of document.querySelectorAll(".key-school-cell,.key-school-col"))cell.hidden=!selected;
  $("keyComparisonTable").classList.toggle("has-school",selected);
  $("keyOverallHeading").textContent="All FBS";
  $("keyOverallHeading").title=levelMode?"All reporting schools in the selected season":"Only schools with qualifying attendance in both selected seasons";
  $("keyPercentRow").hidden=levelMode;
  $("baselineAverageLabel").textContent=levelMode?"REPORTED HOME GAMES":beforeYear+" AVG / GAME";
  $("targetAverageLabel").textContent=afterLabel+" AVG / GAME";
  $("overallChangeLabel").textContent=levelMode?afterLabel+" TOTAL REPORTED ATTENDANCE":"CHANGE / GAME";
  const fmt=v=>Number.isFinite(v)?attendanceFormat(v):"—";
  function populate(ids,p){
    const [from,to,delta,pct]=ids.map($);
    from.textContent=levelMode?(p.toGames>0?fmt(p.toGames):"—"):fmt(p.fromAverage);
    to.textContent=levelMode||p.change!==null?fmt(p.toAverage):"—";
    delta.textContent=levelMode?(p.toGames>0?compactSpectatorCount(p.toTotal):"—"):p.change===null?"—":fansDelta(p.change);
    pct.textContent=p.changePct===null?"—":formattedChange(p.changePct,"pct");
    delta.style.color=themeColor(levelMode?"--ink":p.change===null?"--soft":p.change>=0?"--rise":"--fall");
    pct.style.color=themeColor(p.changePct===null?"--soft":p.changePct>=0?"--rise":"--fall");
    const detail="Each reported game counts equally across "+p.count+" "+(levelMode?"reporting":"comparable")+" schools.";
    from.title=detail+" "+(levelMode?p.toGames:p.fromGames)+" reported home games.";
    to.title=detail+" "+p.toGames+" reported home games.";
    delta.title=levelMode?"Total reported attendance.":"Change in pooled reported attendance per home game.";
    pct.title=state.target===2026?"2026 figures are provisional; compared with the selected earlier season.":"Percentage change in pooled reported attendance per home game.";
  }
  populate(["baselineAverage","targetAverage","overallChange","overallChangePercent"],national);
  if(groupSelected){
    const label=$("selectedName");
    label.textContent=scope==="All FBS"?"Filtered schools":scope+(filtered?" (filtered)":"");
    if(state.mapFocus==="conference")prependMark(label,"conference",state.conference,2026,20);
    label.title=(scope==="All FBS"?"Attendance range":scope)+(filtered?" · "+attendanceFormat(state.minimumAttendance)+"–"+(state.maximumAttendance===ATTENDANCE_RANGE_MAX?"no upper limit":attendanceFormat(state.maximumAttendance)):"");
    populate(["selectedBefore","selectedNow","selectedAbsolute","selectedDifference"],pooledAttendance(currentPoints,levelMode));
  }
  // Individual-school selection does not narrow school-distribution or ranking statistics.
  // An active attendance range still narrows that population.
  $("keyDistributionScope").textContent=(scope==="All FBS"&&filtered?"Filtered schools":scope+(filtered?" (filtered)":""));
  $("keyPopulationNote").hidden=false;
  $("keyPopulationNote").textContent=(levelMode?"Reporting schools":"Same schools in both seasons")+" · each reported game counts equally"+(state.mapFocus==="conference"&&groupSelected?" · 2026 conference membership":"")+(levelMode?"":" · Up/down counts include changes under 1%.");
  $("keyPopulationNote").title=levelMode?"All FBS reporting schools in the selected season, not a fixed cohort.":"Up/down counts use exact direction, not the map’s near-flat band.";
}
function renderStats(allPoints) {
  const levelMode = state.metric === "attendance" || state.target <= state.baseline;
  const comparable = currentPoints.map(p=>p.comparison).filter(Boolean);
  const changes = comparable.map(p=>p.value).sort((a,b)=>a-b);
  const levelRows = currentPoints.filter(p=>Number.isFinite(p.target?.average_reported_attendance) &&
    p.target.reported_home_games>0);
  const ordered = [...levelRows].sort((a,b)=>a.target.average_reported_attendance-b.target.average_reported_attendance);
  for (const [id,label] of Object.entries(levelMode ? {
    comparableLabel:"REPORTING SCHOOLS",medianStatLabel:"MEDIAN / GAME",
    gainStatLabel:"HIGHEST / GAME",lossStatLabel:"LOWEST / GAME"
  } : {
    comparableLabel:"SCHOOLS COMPARED",medianStatLabel:state.metric==="absolute"?"MEDIAN CHANGE / GAME":"MEDIAN % CHANGE",
    gainStatLabel:"UP",lossStatLabel:"DOWN"
  })) $(id).textContent=label;
  $("comparableLabel").title=levelMode ?
    "Schools with reported home attendance in the selected season." :
    state.target===2026 ?
      "Schools with a valid selected historical season average and complete reporting for qualifying 2026 home games." :
      `Schools with complete, eligible home-attendance averages in both ${state.baseline} and ${state.target}; missing, partial, and exception-flagged seasons are excluded.`;
  const distribution=$("medianChange").closest(".key-secondary-stats");
  distribution.dataset.mode=levelMode?"attendance":"change";
  const median=changes.length?d3.median(changes):null;
  distribution.dataset.medianSign=levelMode||!Number.isFinite(median)||median===0?"neutral":median>0?"up":"down";
  $("highSchoolName").hidden=!levelMode || !ordered.length;
  $("lowSchoolName").hidden=!levelMode || !ordered.length;
  if(levelMode) {
    $("comparableCount").textContent=`${levelRows.length}/${currentPoints.length}`;
    $("medianChange").textContent=attendanceFormat(ordered.length ?
      d3.median(ordered,p=>p.target.average_reported_attendance):null);
    $("gainCount").textContent=attendanceFormat(ordered.at(-1)?.target.average_reported_attendance);
    $("lossCount").textContent=attendanceFormat(ordered[0]?.target.average_reported_attendance);
    $("highSchoolName").textContent=ordered.at(-1)?.school_name ?? "";
    $("lowSchoolName").textContent=ordered[0]?.school_name ?? "";
    $("medianLabel").textContent=`Average reported attendance per home game (${state.target===2026?"2026, provisional":state.target})`;
  } else {
    $("comparableCount").textContent=comparable.length;
    $("gainCount").textContent=changes.filter(v=>v>0).length;
    $("lossCount").textContent=changes.filter(v=>v<0).length;
    $("medianChange").textContent=formattedChange(changes.length?d3.median(changes):null,state.metric);
    $("medianLabel").textContent=`Comparable programs (${state.baseline}–${state.target}${state.target===2026?", provisional":""})`;
  }
  const unchanged=levelMode?0:changes.filter(v=>v===0).length;
  $("unchangedSchools").hidden=!unchanged;
  $("unchangedSchools").textContent=unchanged?unchanged+" unchanged":"";
  $("schoolHistoryJump").hidden=state.schoolId===null;
  $("comparisonNotice").hidden=state.target!==2026;
  $("comparisonNotice").textContent=state.target===2026
    ? "Provisional through "+(ytdDataThroughLabel()?.replace(/, 2026$/,"")||"date unavailable")
    : "";
  for (const button of document.querySelectorAll(".metric-button")) {
    const requested=button.dataset.metric, isCapacity=requested.startsWith("capacity");
    const isChange = !["attendance","capacityLevel"].includes(requested);
    if(isCapacity)button.hidden=!historicalCapacity.size;
    button.disabled = state.target <= state.baseline && isChange;
    const active = state.mapCapacity?requested===(state.mapCapacity==="level"?"capacityLevel":"capacityChange"):requested===state.metric;
    button.classList.toggle("active",active);
    button.setAttribute("aria-pressed",String(active));
  }
  renderAveragesSummary(levelMode,allPoints);
  const capacityNote=$("capacityPopulationNote");capacityNote.hidden=!state.mapCapacity;
  if(state.mapCapacity){
    const ids=currentPoints.map(p=>p.school_id);
    const comparableIds=ids.filter(id=>capacityFor(id,state.target)&&(state.mapCapacity==="level"||capacityFor(id,state.baseline)));
    const after=capacityPool(comparableIds,state.target),before=capacityPool(comparableIds,state.baseline);
    capacityNote.textContent="% of capacity filled · "+percentCapacity(after.value)+(state.mapCapacity==="change"&&before.value!=null?" ("+ppCapacity(after.value-before.value)+")":"")+" · "+comparableIds.length+"/"+ids.length+" schools with eligible reviewed games"+(state.mapCapacity==="change"?" in both seasons":"")+". Attendance statistics above use their usual scope.";
  }
  const takeaway=nationalTakeaway({from:state.baseline,to:state.target,level:levelMode,
    rows:allPoints.filter(p=>levelMode||p.comparison).map(p=>({name:p.school_name,before:p.baseline,after:p.target}))});
  nationalEditorialChange=takeaway?.metrics.delta??null;
  const intro=$("nationalTakeaway");
  // Match the editorial headline’s one-decimal precision; level and unavailable views are neutral.
  intro.closest(".national-brief").dataset.direction=Number.isFinite(nationalEditorialChange)&&Math.abs(nationalEditorialChange)>=.05?(nationalEditorialChange>0?"rise":"fall"):"neutral";
  const introText=takeaway?takeaway.text.replace(/, with (\d+ of \d+ comparable schools) drawing /,". $1 drew ").replace(/, despite (\d+ of \d+ comparable schools) drawing /,". Despite that, $1 drew "):"Is your school drawing bigger or smaller crowds?";
  if(intro.textContent!==introText)intro.textContent=introText;
  $("comparableDefinition").hidden=levelMode||!takeaway;
  const d=takeaway?.metrics.decomposition;
  $("nationalDriversText").textContent=d?`Across ${takeaway.metrics.n} schools with qualifying data in both years: changes in each school’s average attendance contributed ${fansDelta(d.within)} per game; changes in the share of home games played by each school contributed ${fansDelta(d.mix)} per game. These add to ${fansDelta(d.total)} per game before rounding. This is an accounting breakdown, not a causal explanation.${d.largestDecrease?` Largest downward school-average contribution: ${d.largestDecrease.name} (${fansDelta(d.largestDecrease.effect)} per game).`:""}${d.largestIncrease?` Largest upward school-average contribution: ${d.largestIncrease.name} (${fansDelta(d.largestIncrease.effect)} per game).`:""}`:"Select two seasons with comparable school data to see the breakdown.";
  renderConferenceTakeaway();
  renderMovers();
}

function schoolTrendSeries(id) {
  return Array.from({length:LAST_YEAR-FIRST_YEAR+1},(_,i)=>{
    const year=FIRST_YEAR+i, row=schoolIndex.get(`${id}:${year}`);
    return {year,average:row?.reported_home_games>0 ? row.average_reported_attendance : null,
      source:row?.attendance_source ?? null, reported:row?.reported_home_games ?? 0,
      completed:row?.completed_home_games ?? 0, missing:row?.missing_home_games ?? 0,
      exception:!!(row?.covid_exception||row?.partial_season)};
  });
}

function renderQuickTrend() {
  const svg=d3.select("#quickTrendChart");
  svg.selectAll("*").remove();
  const tip=$("quickTrendTooltip");
  tip.hidden=true;
  const empty=$("quickTrendEmpty"),expand=$("quickTrendExpand");
  if (state.schoolId===null) {
    svg.attr("hidden",true);empty.hidden=false;expand.hidden=true;
    return;
  }
  const item=cohort.find(s=>Number(s.school_id)===state.schoolId);
  const points=schoolTrendSeries(state.schoolId);
  const observed=points.filter(d=>Number.isFinite(d.average));
  if (!item || !observed.length) {
    svg.attr("hidden",true);empty.hidden=false;expand.hidden=true;return;
  }
  svg.attr("hidden",null);empty.hidden=true;expand.hidden=false;
  const palette=teamPalette(state.schoolId);
  const w=390,h=145,m={left:42,right:11,top:10,bottom:23};
  const x=d3.scaleLinear().domain([2001,2026]).range([m.left,w-m.right]);
  const ymax=d3.max(observed,d=>d.average)||50000;
  const y=d3.scaleLinear().domain([0,Math.max(20000,ymax*1.12)]).nice()
    .range([h-m.bottom,m.top]);
  svg.append("g").attr("class","quick-trend-axis")
    .attr("transform",`translate(0,${h-m.bottom})`)
    .call(d3.axisBottom(x).tickValues([2001,2010,2020,2026]).tickFormat(d3.format("d")));
  svg.append("g").attr("class","quick-trend-axis")
    .attr("transform",`translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(3).tickFormat(v=>Math.round(v/1000)+"k"));
  const regular=points.filter(d=>d.year<2026);
  const line=d3.line().defined(d=>d.average!==null).x(d=>x(d.year)).y(d=>y(d.average));
  svg.append("path").datum(regular).attr("class","chart-line")
    .attr("d",line).attr("stroke",palette.primary).attr("stroke-width",2.5);
  const p25=points.find(d=>d.year===2025),p26=points.find(d=>d.year===2026);
  if (p25?.average!==null && p26?.average!==null && p25&&p26) {
    svg.append("path").attr("d",`M${x(2025)},${y(p25.average)}L${x(2026)},${y(p26.average)}`)
      .attr("stroke",palette.primary).attr("stroke-width",2).attr("stroke-dasharray","3 4").attr("fill","none");
  }
  svg.selectAll(".quick-dot").data(observed).join("circle")
    .attr("class","quick-dot").attr("cx",d=>x(d.year)).attr("cy",d=>y(d.average))
    .attr("r",d=>d.year===2026?3.7:2.2)
    .attr("fill",d=>d.year===2026?themeColor("--paper"):palette.primary)
    .attr("stroke",palette.primary).attr("stroke-width",1.3);
  const showTrendTip=(event,d)=>{
    const context=disruptionsInSeason(disruptionRows,state.schoolId,d.year);
    tip.textContent=`${d.year}${d.year===2026?" (provisional)":""}: ${attendanceFormat(d.average)} / game`+
      (recordFor(state.schoolId,d.year)?"; record "+recordLabel(recordFor(state.schoolId,d.year)):"")+
      (context.length?"; "+contextSummary(context):"");
    tip.hidden=false;
    svg.selectAll(".quick-dot").attr("r",p=>p.year===d.year?4.4:p.year===2026?3.7:2.2);
  };
  const hideTrendTip=()=>{
    tip.hidden=true;
    svg.selectAll(".quick-dot").attr("r",d=>d.year===2026?3.7:2.2);
  };
  svg.selectAll(".quick-dot-hit").data(observed).join("circle")
    .attr("class","quick-dot-hit")
    .attr("cx",d=>x(d.year)).attr("cy",d=>y(d.average))
    .attr("r",8).attr("fill","transparent").attr("tabindex",0)
    .attr("role","button")
    .attr("aria-label",d=>`${d.year}: ${attendanceFormat(d.average)} reported attendance per home game`)
    .on("mouseenter",showTrendTip).on("mousemove",showTrendTip)
    .on("mouseleave",hideTrendTip).on("focus",showTrendTip).on("blur",hideTrendTip);
  svg.selectAll(".quick-disruption").data(observed.filter(d=>
    disruptionsStarting(disruptionRows,state.schoolId,d.year).length)).join("circle")
    .attr("class","quick-disruption").attr("cx",d=>x(d.year)).attr("cy",d=>y(d.average))
    .attr("r",5.7).attr("fill","none").attr("stroke","#a46b37")
    .attr("stroke-width",1).attr("pointer-events","none");
  svg.attr("aria-label",`${item.school_name} reported annual home attendance, 2001 to 2026 provisional; missing years omitted`);
}

function benchmarkTrendSeries(benchmark, school) {
  let data, members;
  if (benchmark.type==="historical") {
    data=historicalConferenceSchoolSeries(state.schoolId,membershipRows,historicalConferenceRows);
    members=cohort.filter(s=>s.conference_2026===school.conference_2026);
  } else if (benchmark.type==="fixed") {
    data=conferenceTrendSeries(conferenceRows,historicalConferenceRows,school.conference_2026,"fixed");
    members=cohort.filter(s=>s.conference_2026===school.conference_2026);
  } else if (benchmark.type==="selected") {
    data=conferenceTrendSeries(conferenceRows,historicalConferenceRows,benchmark.conference,
      "historical",benchmark.followLineage);
    members=cohort.filter(s=>s.conference_2026===benchmark.conference);
  } else if (benchmark.type==="custom") {
    members=customGroupMembers(cohort,state.groupIds);
    data=customGroupSeries(members,schoolIndex);
  } else throw new Error("Unknown benchmark type");
  const provisional=conference2026Ytd(members,schoolIndex);
  return data.map(d=>d.year===2026?{...d,...provisional}:d);
}

function renderTrendStats(series) {
  const tbody=$("trendStatsRows");tbody.replaceChildren();
  const fmt=v=>v===null||!Number.isFinite(v)?"—":attendanceFormat(v);
  for (const item of series) {
    const observed=item.data.filter(d=>d.year<=2025 && d.year!==2020 && d.average!==null);
    const first=item.data.find(d=>d.year===2001)?.average ?? null;
    const last=item.data.find(d=>d.year===2025)?.average ?? null;
    const ytd=item.data.find(d=>d.year===2026)?.average ?? null;
    const low=observed.reduce((best,d)=>!best||d.average<best.average?d:best,null);
    const high=observed.reduce((best,d)=>!best||d.average>best.average?d:best,null);
    const totalGames=observed.reduce((sum,d)=>sum+(d.reported||0),0);
    const weighted=totalGames?observed.reduce((sum,d)=>sum+d.average*(d.reported||0),0)/totalGames:null;
    const delta=first!==null&&last!==null&&first!==0?last-first:null;
    const pct=delta!==null?delta/first*100:null;
    const tr=document.createElement("tr");
    tr.className=item.benchmark?"benchmark-series":"school-series";
    tr.style.setProperty("--series-color",item.color);
    const cells=[
      item.name,fmt(first),fmt(last),fmt(ytd),
      delta===null?"—":(delta>0?"+":delta<0?"−":"")+attendanceFormat(Math.abs(delta))+
        " ("+(pct>0?"+":"")+pct.toFixed(1)+"%)",
      low?fmt(low.average)+" ("+low.year+")":"—",
      high?fmt(high.average)+" ("+high.year+")":"—",
      fmt(weighted),String(observed.length),
    ];
    cells.forEach((value,i)=>{
      const cell=document.createElement("td");
      if(i===0){const swatch=document.createElement("i");
        swatch.className="series-swatch"+(item.benchmark?" benchmark-swatch":"");
        swatch.style.background=seriesSwatch(item);cell.append(swatch);}
      if(i===3)cell.className="provisional";
      cell.append(document.createTextNode(value));
      tr.append(cell);
    });
    tbody.append(tr);
  }
}

function comparisonSchoolVisuals() {
  const chosen=[state.schoolId,...state.comparisonSchoolIds]
    .map(id=>cohort.find(s=>Number(s.school_id)===id)).filter(Boolean);
  const colors=[];
  return chosen.map((school,i)=>{
    const palette=teamPalette(Number(school.school_id));
    const similar=colors.some(color=>colorsTooSimilar(color,palette.primary));
    colors.push(palette.primary);
    return {school,id:Number(school.school_id),palette,
      dash:similar?["7 3","3 3","10 3 2 3"][(i-1)%3]:null};
  });
}

function renderPerformanceTrend(schoolVisuals,w,margin){
  const control=$("performanceTrendControl"), toggle=$("performanceTrendToggle"), panel=$("performanceTrendPanel");
  const schools=schoolVisuals.map(({school,id,palette,dash})=>({school,id,palette,dash,points:
    Array.from({length:LAST_YEAR-FIRST_YEAR+1},(_,i)=>{
      const year=FIRST_YEAR+i;return {year,record:recordFor(id,year),value:recordPct(recordFor(id,year))};
    })}));
  control.hidden=!schools.some(s=>s.points.some(p=>p.value!==null));
  panel.hidden=control.hidden||!toggle.checked;
  toggle.onchange=()=>{track("performance_chart_toggle",{enabled:toggle.checked});renderTrendChart();};
  if(panel.hidden)return;
  const svg=d3.select("#performanceTrendChart"),h=142,m={...margin,top:12,bottom:28};
  svg.selectAll("*").remove();svg.attr("viewBox",`0 0 ${w} ${h}`);
  svg.attr("aria-label","Overall win percentage for "+schools.map(s=>s.school.school_name).join(", ")+". Exact season records are available in the attendance chart tooltip.");
  const x=d3.scaleLinear().domain([FIRST_YEAR,LAST_YEAR]).range([m.left,w-m.right]);
  const y=d3.scaleLinear().domain([0,1]).range([h-m.bottom,m.top]);
  svg.append("g").attr("class","quick-trend-axis").attr("transform",`translate(${m.left},0)`).call(d3.axisLeft(y).tickValues([0,.5,1]).tickFormat(d3.format(".0%")));
  svg.append("g").attr("class","quick-trend-axis").attr("transform",`translate(0,${h-m.bottom})`).call(d3.axisBottom(x).tickValues(w<500?[2001,2010,2020,2026]:[2001,2005,2010,2015,2020,2026]).tickFormat(d3.format("d")));
  svg.append("line").attr("class","performance-reference").attr("x1",m.left).attr("x2",w-m.right).attr("y1",y(.5)).attr("y2",y(.5));
  const line=d3.line().defined(p=>p.value!==null).x(p=>x(p.year)).y(p=>y(p.value));
  for(const s of schools){
    svg.append("path").datum(s.points.filter(p=>p.year<2026)).attr("class","chart-line").attr("stroke",s.palette.primary).attr("stroke-width",2.4).attr("stroke-dasharray",s.dash||null).attr("d",line);
    const last=s.points.slice(-2);
    svg.append("path").datum(last).attr("class","chart-line").attr("stroke",s.palette.primary).attr("stroke-width",2).attr("stroke-dasharray","3 4").attr("d",line);
    const dots=svg.selectAll(null).data(s.points.filter(p=>p.value!==null)).enter().append("circle").attr("class","performance-point")
      .attr("cx",p=>x(p.year)).attr("cy",p=>y(p.value)).attr("r",p=>p.year===2026?3.6:2.6).attr("fill",p=>p.year===2026?themeColor("--paper"):s.palette.primary).attr("stroke",s.palette.primary);
    dots.append("title").text(p=>`${s.school.school_name}, ${p.year}: ${recordLabel(p.record)} (${(p.value*100).toFixed(1)}%)`);
  }
  const insight=$("performanceTrendInsight");
  // Compare each prior season once, excluding 2020 restrictions and unfinished 2026.
  const matched=schools[0].points.filter(p=>p.year<2026&&p.year!==2020&&p.value!==null)
    .map(p=>({...p,average:schoolIndex.get(`${schools[0].id}:${p.year}`)?.average_reported_attendance}))
    .filter(p=>Number.isFinite(p.average)&&p.average>0);
  const winning=matched.filter(p=>p.value>.5),losing=matched.filter(p=>p.value<.5);
  insight.hidden=winning.length<3||losing.length<3;
  if(!insight.hidden)insight.textContent=`${schools[0].school.school_name} · Winning seasons: ${attendanceFormat(d3.mean(winning,p=>p.average))} avg/game (${winning.length} seasons); losing seasons: ${attendanceFormat(d3.mean(losing,p=>p.average))} (${losing.length}). Available 2001–2025 seasons, excluding 2020; each weighted equally.`;
  $("performanceTrendSource").textContent="All games, including postseason; 2026 through "+performanceThrough+". Attendance and results may have different update dates.";
}

function renderTrendChart() {
  trendTooltipPinned=false;
  trendTooltipPosition=null;
  const section=document.querySelector(".trends-section");
  const selected=cohort.find(s=>Number(s.school_id)===state.schoolId);
  if(!selected){section.hidden=true;setTakeaway("historicalTakeaway",null);return;}
  section.hidden=false;
  const schoolVisuals=comparisonSchoolVisuals();
  renderSelectedComparisonSchools();
  renderSuggestedComparisons();
  const comparisons=schoolVisuals.slice(1);
  $("trendTitle").textContent=selected.school_name+
    (comparisons.length===1?" vs. "+comparisons[0].school.school_name:
      comparisons.length>1?" + "+comparisons.length+" schools":"")+
    ": Historical Attendance";
  const primary=state.benchmarks[0];
  const membershipDescription=primary?.type==="historical" ?
    "Conference colors follow historical membership." :
    primary?.type==="fixed" ?
    "The 2026 school group is held constant across seasons." :
    primary?.type==="selected" ?
    (primary.followLineage?"Includes documented predecessor conferences.":
      "Conference membership follows each season.") :
    "Custom school group held constant across seasons.";
  $("trendMembershipNote").textContent=primary?membershipDescription:"";
  $("trendMembershipNote").hidden=!primary;
  $("customGroupControls").hidden=$("conferenceMode").value!=="custom" &&
    !state.benchmarks.some(item=>item.type==="custom");
  renderBenchmarkChips(selected);
  const series=[
    ...schoolVisuals.map(({school,id,palette,dash},i)=>({
      key:i===0?"school":"school:"+id,
      name:school.school_name,short:school.school_name,
      color:palette.primary,secondary:palette.secondary,dash,
      width:i===0?2.7:2.5,data:schoolTrendSeries(id),schoolId:id,benchmark:false,
    })),
    ...state.benchmarks.map(entry=>({
      key:entry.key,name:benchmarkName(entry,selected),
      short:entry.type==="historical"?"Conference avg.":entry.type==="fixed"?"Current cohort":
        entry.type==="custom"?"Custom group":entry.conference,
      color:benchmarkColor(entry,selected),dash:"5 4",width:2.1,
      data:benchmarkTrendSeries(entry,selected),benchmark:true,
      type:entry.type,followLineage:entry.followLineage,conferenceMark:entry.type==="fixed"?selected.conference_2026:entry.conference,
    })),
  ];
  setTakeaway("historicalTakeaway",historicalTakeaway({series:editorialSeries(series),
    from:state.baseline,to:state.target,level:editorialLevel(),nationalChange:nationalEditorialChange}));
  function annualMark(item,d){
    if(!item.benchmark)return ["school",item.schoolId,2026];
    if(item.type==="custom")return null;
    if(item.type==="fixed")return ["conference",item.conferenceMark,2026];
    const name=d?.conference||(item.type==="historical"&&d?.year===2026?selected.conference_2026:item.conferenceMark);
    return name?["conference",name,d?.year??2026]:null;
  }
  const key=$("trendSeriesKey");key.replaceChildren();
  series.forEach(item=>{
    const wrapper=document.createElement("span");
    const swatch=document.createElement("i");swatch.className="key-line";
    swatch.style.background=seriesSwatch(item);
    if(item.dash)swatch.classList.add("dashed");
    const label=document.createElement("span");label.textContent=item.name;
    wrapper.append(swatch,label);
    if(!item.benchmark)prependMark(wrapper,"school",item.schoolId,2026,18);
    else {const entry=state.benchmarks.find(b=>b.key===item.key),mark=benchmarkMark(entry,selected,state.target);if(mark)prependMark(wrapper,"conference",...mark,18);}
    key.append(wrapper);
  });
  const withheld=new Set(series.filter(s=>s.benchmark).flatMap(s=>s.data
    .filter(d=>d.year<2026 && d.eligible>0 && d.average===null).map(d=>d.year)));
  const annotated=series.some(s=>!s.benchmark && s.data.some(d=>d.average!==null &&
    disruptionsStarting(disruptionRows,s.schoolId,d.year).length));
  const coverageNote=(withheld.size ?
    [...withheld].sort().map(year=>year===2020?"2020 unavailable":year+" benchmark unavailable").join("; ")+"." : "")+
    (annotated?(withheld.size?" ":"")+"Amber rings mark documented attendance context.":"")+
    "";
  $("trendCoverageNote").textContent=coverageNote;
  $("trendCoverageNote").hidden=!coverageNote;
  const svg=d3.select("#trendChart");svg.selectAll("*").remove();
  svg.attr("aria-label","Annual home attendance for "+series.map(s=>s.name).join(", ")+
    ", 2001–2026. Use left and right arrows to inspect years.");
  const compact=narrowMapQuery.matches,w=compact?Math.max(300,svg.node().parentElement.clientWidth):1050,
    h=compact?255:330,
    margin=compact?{top:35,right:18,bottom:28,left:37}:{top:35,right:30,bottom:33,left:66};
  svg.attr("viewBox","0 0 "+w+" "+h);
  renderPerformanceTrend(schoolVisuals,w,margin);
  const x=d3.scaleLinear().domain([FIRST_YEAR,LAST_YEAR]).range([margin.left,w-margin.right]);
  const observed=series.flatMap(s=>s.data).filter(d=>d.average!==null);
  const capacityToggle=$("capacityOverlay"), capacityControl=$("capacityOverlayControl");
  const capacityPoints=Array.from({length:LAST_YEAR-FIRST_YEAR+1},(_,i)=>{const year=FIRST_YEAR+i, c=capacityFor(state.schoolId,year);return {year,average:c?.annual_totals_match?c.average_capacity:null}});
  capacityControl.hidden=!capacityPoints.some(d=>d.average!==null);
  capacityToggle.onchange=renderTrendChart;
  const showCapacity=!capacityControl.hidden&&capacityToggle.checked;
  if(showCapacity){const label=document.createElement("span");label.textContent="– – Average listed capacity (matched archive totals)";key.append(label);}
  const ymax=d3.max(showCapacity?[...observed,...capacityPoints.filter(d=>d.average!==null)]:observed,d=>d.average)||80000;
  const y=d3.scaleLinear().domain([0,Math.max(20000,ymax*1.12)]).nice()
    .range([h-margin.bottom,margin.top]);
  const plot=svg.append("g");
  const membershipByYear=new Map(membershipRows
    .filter(r=>Number(r.school_id)===state.schoolId)
    .map(r=>[Number(r.season),r.historical_conference]));
  const periods=[];
  let lastName=null,start=FIRST_YEAR;
  for(let year=FIRST_YEAR;year<=2026;year++){
    const name=year===2026?null:membershipByYear.get(year)||null;
    if(name!==lastName){
      if(lastName)periods.push({name:lastName,from:start,to:year-1});
      lastName=name;start=year;
    }
  }
  for(let i=0;i<periods.length;i++){
    const period=periods[i],left=Math.max(margin.left,x(period.from-.45));
    const right=Math.min(w-margin.right,x(period.to+.45));
    if(i%2===0)plot.append("rect").attr("class","conference-period-band")
      .attr("x",left).attr("y",margin.top).attr("width",Math.max(0,right-left))
      .attr("height",h-margin.top-margin.bottom);
    if(i>0)plot.append("line").attr("class","conference-period-boundary")
      .attr("x1",left).attr("x2",left).attr("y1",margin.top).attr("y2",h-margin.bottom);
    if(period.to-period.from>=1&&(!compact||right-left>=48))plot.append("text").attr("class","period-label")
      .attr("x",(left+right)/2).attr("y",17).attr("text-anchor","middle").text(period.name);
  }
  plot.append("g").attr("class","chart-grid").attr("transform","translate("+margin.left+",0)")
    .call(d3.axisLeft(y).ticks(4).tickSize(-(w-margin.left-margin.right)).tickFormat(""));
  plot.append("g").attr("class","chart-axis").attr("transform","translate(0,"+(h-margin.bottom)+")")
    .call(d3.axisBottom(x).tickValues(compact?[2001,2010,2020,2026]:[2001,2005,2010,2015,2020,2026]).tickFormat(d3.format("d")));
  plot.append("g").attr("class","chart-axis").attr("transform","translate("+margin.left+",0)")
    .call(d3.axisLeft(y).ticks(4).tickFormat(v=>Math.round(v/1000)+"k"));
  const line=d3.line().defined(d=>d.average!==null).x(d=>x(d.year)).y(d=>y(d.average));
  if(showCapacity){const capLine=d3.line().defined(d=>d.average!==null).x(d=>x(d.year)).y(d=>y(d.average)).curve(d3.curveStepAfter);plot.append("path").datum(capacityPoints).attr("class","chart-line").attr("stroke",themeColor("--ink")).attr("stroke-width",1.6).attr("stroke-dasharray","6 4").attr("d",capLine);plot.selectAll(".capacity-point").data(capacityPoints.filter(d=>d.average!==null)).join("circle").attr("class","capacity-point").attr("cx",d=>x(d.year)).attr("cy",d=>y(d.average)).attr("r",2).attr("fill",themeColor("--ink"));}
  for(const item of [...series.filter(s=>s.benchmark),...series.filter(s=>!s.benchmark)]){
    const historic=item.data.filter(d=>d.year<2026);
    if(item.benchmark && (item.type==="historical" ||
      (item.type==="selected" && item.followLineage))){
      const names=[...new Set(historic.map(d=>d.conference).filter(Boolean))];
      for(const name of names)plot.append("path")
        .datum(historic.map(d=>d.conference===name?d:{...d,average:null}))
        .attr("class","chart-line").attr("stroke",conferenceColor(name))
        .attr("stroke-width",item.width).attr("stroke-dasharray",item.dash)
        .attr("stroke-opacity",.9).attr("d",line);
      // Connect actual conference changes explicitly; retain the new era's color.
      for(let i=1;i<historic.length;i++) {
        const prior=historic[i-1],now=historic[i];
        if(prior.average===null || now.average===null ||
           !prior.conference || !now.conference || prior.conference===now.conference)continue;
        plot.append("path").attr("class","chart-line")
          .attr("d",`M${x(prior.year)},${y(prior.average)}L${x(now.year)},${y(now.average)}`)
          .attr("stroke",conferenceColor(now.conference))
          .attr("stroke-width",item.width).attr("stroke-dasharray",item.dash)
          .attr("stroke-opacity",.9);
      }
    }else{
      plot.append("path").datum(historic).attr("class","chart-line")
        .attr("stroke",item.color).attr("stroke-width",item.width)
        .attr("stroke-dasharray",item.dash||null)
        .attr("stroke-opacity",item.benchmark?.9:1).attr("d",line);
    }
    const point2025=item.data.find(d=>d.year===2025);
    const point2026=item.data.find(d=>d.year===2026);
    if(point2025?.average!==null && point2026?.average!==null &&
      point2025 && point2026 && Number.isFinite(point2026.average)){
      plot.append("path").attr("d","M"+x(2025)+","+y(point2025.average)+"L"+
        x(2026)+","+y(point2026.average))
        .attr("stroke",item.color).attr("stroke-width",1.8)
        .attr("stroke-dasharray",item.benchmark?"2 4":"4 4").attr("fill","none");
    }
    plot.selectAll(null).data(item.data.filter(d=>d.average!==null)).enter()
      .append("circle").attr("class","chart-dot")
      .attr("cx",d=>x(d.year)).attr("cy",d=>y(d.average))
      .attr("r",d=>d.year===2026?4.7:item.benchmark?2.3:3.2)
      .attr("fill",d=>d.year===2026||item.benchmark?themeColor("--paper"):item.color)
      .attr("stroke",d=>seriesPointColor(item,d))
      .attr("stroke-width",d=>d.year===2026?2.1:1.3);
    if(!item.benchmark){
      plot.selectAll(null).data(item.data.filter(d=>d.average!==null&&
        disruptionsStarting(disruptionRows,item.schoolId,d.year).length)).enter()
        .append("circle").attr("class","disruption-ring")
        .attr("cx",d=>x(d.year)).attr("cy",d=>y(d.average))
        .attr("r",6).attr("fill","none").attr("stroke","#a46b37")
        .attr("stroke-width",1.4).attr("pointer-events","none");
    }
  }
  plot.append("text").attr("x",margin.left).attr("y",27).attr("fill",themeColor("--soft"))
    .attr("font-size",10).text("REPORTED ATTENDANCE / HOME GAME");
  const hover=plot.append("g").attr("class","trend-hover")
    .attr("pointer-events","none").style("display","none");
  const rule=hover.append("line").attr("class","chart-hover-rule")
    .attr("y1",margin.top).attr("y2",h-margin.bottom);
  const dots=hover.append("g");
  let hoverYear=2025;
  function showYear(year){
    hoverYear=Math.max(FIRST_YEAR,Math.min(LAST_YEAR,year));
    rule.attr("x1",x(hoverYear)).attr("x2",x(hoverYear));
    hover.style("display",null);
    const points=series.map(item=>({item,d:item.data.find(d=>d.year===hoverYear)}))
      .filter(row=>row.d?.average!==null && row.d?.average!==undefined);
    dots.selectAll("circle").data(points,d=>d.item.key).join("circle")
      .attr("class","chart-hover-point").attr("cx",x(hoverYear))
      .attr("cy",d=>y(d.d.average)).attr("r",5)
      .attr("fill",d=>seriesPointColor(d.item,d.d));
    const tooltip=$("trendTooltip");tooltip.replaceChildren();
    const head=document.createElement("strong");
    head.textContent=hoverYear+" attendance";
    tooltip.append(head);
    const metric=document.createElement("small");metric.className="tooltip-metric";
    metric.textContent="Average reported attendance per home game";
    tooltip.append(metric);
    function displayName(item,d){
      if(!item.benchmark)return item.name;
      if(item.type==="historical")return d?.conference?d.conference+" average":"Historical conference average";
      if(item.type==="fixed")return item.name+" average";
      if(item.type==="custom")return "Custom group average";
      return (d?.conference||item.short)+" average";
    }
    const contextNotes=[];
    for(const item of series){
      const d=item.data.find(row=>row.year===hoverYear);
      const row=document.createElement("div");row.className="tooltip-series";
      const name=document.createElement("span");
      const chip=document.createElement("i");chip.style.background=seriesPointColor(item,d);
      name.append(chip,document.createTextNode(displayName(item,d)));
      const mark=annualMark(item,d||{year:hoverYear});
      if(mark)prependMark(name,...mark,16);
      const value=document.createElement("b");
      value.textContent=d?.average===null||!d?"—":attendanceFormat(d.average);
      row.append(name,value);tooltip.append(row);
      if(!item.benchmark){
        const record=recordFor(item.schoolId,hoverYear);
        if(record){const label=document.createElement("small");label.className="performance-tooltip";label.textContent=item.name+" · "+recordLabel(record)+(hoverYear===2026?" to date":"")+" overall";tooltip.append(label);}
        const events=disruptionsInSeason(disruptionRows,item.schoolId,hoverYear);
        if(events.length){
          const flag=document.createElement("small");flag.className="disruption-tooltip-note";
          flag.textContent=item.name+": "+contextSummary(events);
          contextNotes.push(flag);
        }
      }
    }
    tooltip.append(...contextNotes);
    const note=document.createElement("small");
    if(hoverYear===2026) {
      for(const item of series.filter(item=>item.benchmark)){
        const d=item.data.find(point=>point.year===2026);
        if(!d)continue;
        const coverage=document.createElement("small");
        const reported=d.reported||0, completed=d.completed||0;
        const verified=d.verified||0, eligible=d.eligible||0;
        const label=displayName(item,d).replace(/ average$/,"");
        coverage.textContent=label+": Based on "+
          (reported===completed?reported:reported+" of "+completed)+" home games across "+
          (verified===eligible?verified:verified+" of "+eligible)+" schools.";
        tooltip.append(coverage);
      }
      note.textContent="Provisional data through "+(ytdDataThroughLabel()||"date unavailable");
    } else {
      const sources=series.map(item=>{
        const d=item.data.find(point=>point.year===hoverYear);
        const source=d?.source||d?.attendanceSource;
        return d?.average!=null&&source?displayName(item,d)+": "+sourceLabel(source):null;
      }).filter(Boolean);
      note.textContent=sources.length?"Sources: "+sources.join("; "):
        "No source-qualified attendance reported for this season.";
    }
    tooltip.append(note);tooltip.hidden=false;
    positionTrendTooltip();
  }
  const chartViewport=svg.node().parentElement;
  function positionTrendTooltip(){
    positionChartTooltip($("trendTooltip"),svg.node(),x(hoverYear),w);
  }
  trendTooltipPosition=positionTrendTooltip;
  chartViewport.onscroll=dismissFloatingTooltips;
  svg.on("pointermove",event=>{
    if(trendTooltipPinned||event.pointerType==="touch")return;
    const [px]=d3.pointer(event,svg.node());
    if(px<margin.left||px>w-margin.right)return;
    showYear(Math.round(x.invert(px)));
  }).on("pointerleave",()=>{
    if (!trendTooltipPinned) {
      hover.style("display","none");$("trendTooltip").hidden=true;
    }
  }).on("click",event=>{
    const [px]=d3.pointer(event,svg.node());
    if(px>=margin.left && px<=w-margin.right){
      trendTooltipPinned=true;
      showYear(Math.round(x.invert(px)));
    }
  }).on("keydown",event=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
    event.preventDefault();
    trendTooltipPinned=true;
    showYear(event.key==="Home"?FIRST_YEAR:event.key==="End"?LAST_YEAR:
      hoverYear+(event.key==="ArrowRight"?1:-1));
  }).on("focus",()=>showYear(hoverYear)).on("blur",()=>{
    if(!trendTooltipPinned){
      hover.style("display","none");$("trendTooltip").hidden=true;
    }
  });
  $("trendTooltip").hidden=true;
  renderTrendStats(series);
}

/** Cumulative 2026 average after each completed CFBD week, from official pilot reports. */
function renderPilotWeeklyChart(schoolId,year) {
  const wrap=$("weeklyTrendWrap"),svg=d3.select("#weeklyAverageChart");
  setTakeaway("seasonTakeaway",null);
  weeklyTooltipPinned=false;
  weeklyTooltipPosition=null;
  svg.selectAll("*").remove();
  const tooltip=$("weeklyTooltip");
  if(tooltip)tooltip.hidden=true;
  const legend=$("weeklySeriesKey");legend.replaceChildren();
  const school=cohort.find(s=>Number(s.school_id)===schoolId);
  const palette=teamPalette(schoolId);
  if(weeklySeriesSchoolId!==schoolId){
    hiddenWeeklySeries.clear();weeklySeriesSchoolId=schoolId;
  }
  const weeklySchoolPoints=id=>year!==2026?[]:PUBLIC_BUILD
    ? weeklyReportedGroupSeries([id],publicOfficialGames,publicWeeklyThroughWeek)
    : pilotWeekly.filter(r=>Number(r.school_id)===id && Number(r.reported_home_games)>0)
      .map(r=>({week:Number(r.week),average:Number(r.average_reported_attendance),
        reportedGames:Number(r.reported_home_games),reportingSchools:1}))
      .filter(r=>Number.isFinite(r.average)).sort((a,b)=>a.week-b.week);
  const points=weeklySchoolPoints(schoolId);
  const official=PUBLIC_BUILD?(publicOfficialGames.get(schoolId)||[]):
    pilotGames.filter(row=>Number(row.school_id)===schoolId &&
      row.attendance!=="" && Number.isFinite(Number(row.attendance)))
      .map(row=>[Number(row.week),row.game_date,row.opponent,
        Number(row.attendance),row.source_url]);
  const actualGames=official.map(([week,date,opponent,attendance])=>({
    week:Number(week),date,opponent:String(opponent||"Home game"),
    attendance:Number(attendance)
  })).filter(g=>Number.isInteger(g.week)&&g.week>=0&&Number.isFinite(g.attendance))
    .sort((a,b)=>a.week-b.week||String(a.date).localeCompare(String(b.date)));
  // On private diagnostics, the weekly summary may outlive the per-game pilot.
  // In that case retain an accurate running-average chart without invented crowds.
  const games=actualGames.length?actualGames:
    points.filter((p,i)=>i===0||p.reportedGames!==points[i-1].reportedGames)
      .map(p=>({week:p.week,date:null,opponent:"W"+p.week,attendance:null}));
  wrap.hidden=!points.length||!games.length;
  if(wrap.hidden)return;
  const annual=schoolIndex.get(schoolId+":"+year);
  if(year===2026&&editorialQualified(annual)&&school){
    setTakeaway("seasonTakeaway",seasonTakeaway({name:school.school_name,year,
      games:actualGames,expected:annual.completed_home_games}));
  }
  const series=[
    ...comparisonSchoolVisuals().map(({school:entry,id,palette:colors,dash},i)=>({
      key:i===0?"school":"school:"+id,name:entry.school_name,schoolId:id,
      points:i===0?points:weeklySchoolPoints(id),color:colors.primary,
      width:i===0?2.7:2.5,dash,primary:i===0,
    })),
    ...(PUBLIC_BUILD?state.benchmarks.map(entry=>({
      key:"benchmark:"+entry.key,conferenceMark:entry.type==="historical"||entry.type==="fixed"?school.conference_2026:entry.type==="selected"?entry.conference:null,
      // In the 2026 view, "historical" resolves to today's conference cohort.
      name:entry.type==="historical"?school.conference_2026:
        benchmarkName(entry,school),
      points:weeklyReportedGroupSeries(weeklyBenchmarkSchoolIds(entry,school,cohort,state.groupIds),
        publicOfficialGames,publicWeeklyThroughWeek),
      color:benchmarkColor(entry,school),dash:"5 4",width:1.9,
    })):[]),
  ];
  const plotted=series.filter(item=>item.points.length>0);
  const compact=narrowMapQuery.matches,width=compact?Math.max(300,svg.node().parentElement.clientWidth):1050,
    height=(plotted.length<=2?178:230+Math.max(0,plotted.length-3)*28)+(compact?24:0);
  const margin=compact?{top:24,right:45,bottom:33,left:37}:{top:24,right:95,bottom:38,left:68};
  svg.attr("viewBox","0 0 "+width+" "+height);
  const visible=plotted.filter(item=>!hiddenWeeklySeries.has(item.key));
  const samples=item=>games.map((game,i)=>{
    const last=item.points.filter(p=>p.week<=game.week).at(-1);
    return last?{...last,gameIndex:i}:null;
  }).filter(Boolean);
  const values=[
    ...visible.flatMap(item=>samples(item).map(p=>p.average)),
    ...games.map(g=>g.attendance).filter(Number.isFinite),
  ];
  const min=d3.min(values)||0,max=d3.max(values)||80000;
  const pad=Math.max(1800,(max-min)*.12);
  const x=d3.scalePoint().domain(games.map((_,i)=>i))
    .range([margin.left,width-margin.right]).padding(.45);
  const y=d3.scaleLinear().domain([Math.max(0,min-pad),max+pad])
    .range([height-margin.bottom,margin.top]);
  const axisLabel=game=>game.opponent.length>15?
    game.opponent.slice(0,14)+"…":game.opponent;
  svg.append("g").attr("class","chart-axis").attr("transform",
    "translate(0,"+(height-margin.bottom)+")")
    .call(d3.axisBottom(x).tickSizeOuter(0).tickFormat(i=>compact?"W"+games[i].week:axisLabel(games[i])));
  svg.append("g").attr("class","chart-axis").attr("transform",
    "translate("+margin.left+",0)")
    .call(d3.axisLeft(y).ticks(height>178?4:3).tickFormat(d=>Math.round(d/1000)+"k"));
  const line=d3.line().x(d=>x(d.gameIndex)).y(d=>y(d.average));
  for(const item of visible){
    const data=samples(item);
    const layer=svg.append("g").datum(item).attr("class","weekly-series");
    layer.append("path").datum(data).attr("class","chart-line")
      .attr("fill","none").attr("stroke",item.color)
      .attr("stroke-width",item.width).attr("stroke-dasharray",item.dash||null)
      .attr("d",line);
    layer.selectAll("circle").data(data).join("circle")
      .attr("cx",d=>x(d.gameIndex)).attr("cy",d=>y(d.average))
      .attr("r",item.primary?3.8:2.6)
      .attr("fill",item.color).append("title")
      .text(d=>item.name+", W"+d.week+": "+attendanceFormat(d.average)+
        " reported / game (cumulative: "+d.reportedGames+" game"+
        (d.reportedGames===1?"":"s")+"; "+d.reportingSchools+" school"+
        (d.reportingSchools===1?"":"s")+" reporting)");
  }
  // Isolated dots preserve each actual home crowd without suggesting that game
  // attendance is itself a running-average line.
  svg.append("g").attr("class","weekly-actual-series")
    .selectAll("circle").data(games.map((game,i)=>({...game,index:i}))
      .filter(game=>Number.isFinite(game.attendance))).join("circle")
    .attr("class","weekly-actual-point")
    .attr("cx",d=>x(d.index)).attr("cy",d=>y(d.attendance))
    .attr("r",4.6).attr("fill",palette.secondary).attr("stroke",themeColor("--paper"))
    .attr("stroke-width",1.5)
    .append("title").text(d=>d.opponent+": "+attendanceFormat(d.attendance)+" reported");
  const primary=visible.find(item=>item.primary);
  if(primary){
    const last=samples(primary).at(-1);
    if(last)svg.append("text").attr("x",x(last.gameIndex)+9)
      .attr("y",y(last.average)+4).attr("fill",palette.primary)
      .attr("font-size",compact?10:12).attr("font-weight",600)
      .text(attendanceFormat(last.average));
  }
  for(const item of series){
    const available=item.points.length>0;
    const toggle=!item.primary&&available;
    const element=document.createElement(toggle?"button":"span");
    element.className="weekly-series-item"+
      (hiddenWeeklySeries.has(item.key)?" is-hidden":"");
    if(toggle){
      element.type="button";
      element.setAttribute("aria-pressed",String(!hiddenWeeklySeries.has(item.key)));
      element.setAttribute("aria-label",
        (hiddenWeeklySeries.has(item.key)?"Show ":"Hide ")+item.name+" on 2026 chart");
      element.addEventListener("click",()=>{
        if(hiddenWeeklySeries.has(item.key))hiddenWeeklySeries.delete(item.key);
        else hiddenWeeklySeries.add(item.key);
        renderPilotWeeklyChart(schoolId,year);
      });
      const focus=()=>svg.selectAll(".weekly-series")
        .style("opacity",d=>d.key===item.key?1:0.2);
      const reset=()=>svg.selectAll(".weekly-series").style("opacity",1);
      element.addEventListener("mouseenter",focus);
      element.addEventListener("mouseleave",reset);
      element.addEventListener("focus",focus);
      element.addEventListener("blur",reset);
    }
    const swatch=document.createElement("i");
    swatch.className="key-line"+(item.dash?" dashed":"");
    swatch.style.background=item.color;
    const label=document.createElement("span");
    label.textContent=item.name+(available?"":" (no 2026 reports)");
    element.append(swatch,label);
    if(item.schoolId)prependMark(element,"school",item.schoolId,2026,18);
    else if(item.conferenceMark)prependMark(element,"conference",item.conferenceMark,2026,18);
    legend.append(element);
  }
  if(actualGames.length){
    const dots=document.createElement("span");
    dots.className="weekly-series-item";
    const marker=document.createElement("i");
    marker.className="weekly-actual-key";
    marker.style.background=palette.secondary;
    dots.append(marker,document.createTextNode(school.school_name+" individual games"));
    legend.append(dots);
  }
  const hover=svg.append("g").attr("class","weekly-hover")
    .attr("pointer-events","none").style("display","none");
  const rule=hover.append("line").attr("class","chart-hover-rule")
    .attr("y1",margin.top).attr("y2",height-margin.bottom);
  const focusDots=hover.append("g");
  const chartViewport=svg.node().parentElement;
  let chosenIndex=0;
  function positionTooltip(index){
    positionChartTooltip($("weeklyTooltip"),svg.node(),x(index),width);
  }
  weeklyTooltipPosition=()=>positionTooltip(chosenIndex);
  function showGame(index){
    chosenIndex=Math.min(games.length-1,Math.max(0,index));
    const game=games[chosenIndex];
    rule.attr("x1",x(chosenIndex)).attr("x2",x(chosenIndex));
    hover.style("display",null);
    const atWeek=visible.map(item=>({item,
      point:item.points.filter(p=>p.week<=game.week).at(-1)}))
      .filter(row=>row.point);
    focusDots.selectAll("circle").data(atWeek,row=>row.item.key).join("circle")
      .attr("class","chart-hover-point").attr("cx",x(chosenIndex))
      .attr("cy",row=>y(row.point.average)).attr("r",5)
      .attr("fill",row=>row.item.color);
    const el=$("weeklyTooltip");el.replaceChildren();
    const head=document.createElement("strong");
    let dateLabel="";
    if(game.date){
      const date=new Date(String(game.date).slice(0,10)+"T00:00:00Z");
      if(!Number.isNaN(date.getTime()))
        dateLabel=date.toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});
    }
    head.textContent="W"+game.week+(dateLabel?" · "+dateLabel:"")+" · "+game.opponent;
    el.append(head);
    function addRow(label,value,color,mark=null){
      const row=document.createElement("div");row.className="tooltip-series";
      const name=document.createElement("span");
      const chip=document.createElement("i");chip.style.background=color;
      name.append(chip,document.createTextNode(label));
      if(mark)prependMark(name,...mark,16);
      const val=document.createElement("b");val.textContent=value;
      row.append(name,val);el.append(row);
    }
    if(Number.isFinite(game.attendance))
      addRow("Game attendance",attendanceFormat(game.attendance),palette.secondary);
    const entering=enteringFor(schoolId,game.date);
    if(entering)addRow("Record entering game",recordLabel(entering),palette.primary);
    for(const {item,point} of atWeek)
      addRow(item.name+" running avg",attendanceFormat(point.average),item.color,item.schoolId?["school",item.schoolId,2026]:item.conferenceMark?["conference",item.conferenceMark,2026]:null);
    const note=document.createElement("small");
    note.textContent="Provisional data through "+(ytdDataThroughLabel()||"date unavailable");
    el.append(note);el.hidden=false;positionTooltip(chosenIndex);
  }
  function nearestIndex(px){
    return games.reduce((best,_,i)=>Math.abs(x(i)-px)<Math.abs(x(best)-px)?i:best,0);
  }
  chartViewport.onscroll=()=>{
    if(weeklyTooltipPinned && !tooltip.hidden)positionTooltip(chosenIndex);
    else{hover.style("display","none");tooltip.hidden=true;}
  };
  svg.on("pointermove",event=>{
    if(weeklyTooltipPinned||event.pointerType==="touch")return;
    const [px]=d3.pointer(event,svg.node());
    if(px<margin.left||px>width-margin.right)return;
    showGame(nearestIndex(px));
  }).on("pointerleave",()=>{
    if(!weeklyTooltipPinned){hover.style("display","none");tooltip.hidden=true;}
  }).on("click",event=>{
    const [px]=d3.pointer(event,svg.node());
    if(px>=margin.left&&px<=width-margin.right){
      weeklyTooltipPinned=true;showGame(nearestIndex(px));track("weekly_chart_inspect",{season:2026,method:"pointer"});
    }
  }).on("keydown",event=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
    event.preventDefault();if(!weeklyTooltipPinned)track("weekly_chart_inspect",{season:2026,method:"keyboard"});weeklyTooltipPinned=true;
    showGame(event.key==="Home"?0:event.key==="End"?games.length-1:
      chosenIndex+(event.key==="ArrowRight"?1:-1));
  }).on("focus",()=>{if(!weeklyTooltipPinned)showGame(chosenIndex);})
    .on("blur",()=>{
      if(!weeklyTooltipPinned){hover.style("display","none");tooltip.hidden=true;}
    });
  svg.attr("aria-label","2026 home games for "+school.school_name+
    ": individual attendance dots and cumulative reported attendance lines. "+
    "Click or use arrow keys to inspect a game.");
  $("weeklyChartCaption").textContent=
    "Individual games and running averages";
}

/** Public 2026 chart values originate in separately verified official reports. */
function renderPublicOfficialGameBars(schoolId) {
  const rows=publicOfficialGames.get(schoolId)||[];
  const tbody=$("gameDetailRows");
  tbody.replaceChildren();
  const maxAttendance=Math.max(1,...rows.map(row=>row[3]));
  for (const [week,date,opponent,attendance,sourceUrl] of rows) {
    const tr=document.createElement("tr");
    const dateCell=document.createElement("td");
    dateCell.className="game-date-cell";
    const displayDate=new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US",{
      month:"short",day:"numeric",timeZone:"UTC"
    });
    dateCell.textContent=`W${week}: ${displayDate}`;
    dateCell.setAttribute("aria-label",`${date}, week ${week}`);
    const opponentCell=document.createElement("td");
    opponentCell.textContent=opponent;
    const entering=enteringFor(schoolId,date);
    if(entering){const label=document.createElement("small");label.className="game-entering-record";label.textContent="Entering "+recordLabel(entering);label.title="Overall record before kickoff";opponentCell.append(label);}
    const citation=document.createElement("a");
    citation.className="game-source-link";
    // Supplemental official box scores verified against the exact published attendance.
    const verifiedBox=Number(schoolId)===25&&attendance===54283
      ? {"2026-09-05":"https://calbears.com/sports/football/stats/2026/ucla/boxscore/38591","2026-11-21":"https://calbears.com/sports/football/stats/2026/stanford/boxscore/38601"}[date]:null;
    citation.href=verifiedBox||sourceUrl;
    citation.target="_blank";
    citation.rel="noopener noreferrer";
    const indexSource=/stats\.aspx|\/stats\/?(?:\?|$)/i.test(sourceUrl);
    const sourceName=verifiedBox?"Box score":indexSource?"Stats index":/boxscore|box-score/i.test(sourceUrl)?"Box score":"Source";
    citation.textContent=sourceName;
    citation.setAttribute("aria-label",sourceName+" for "+opponent+" on "+date+(sourceName==="Stats index"?" (conference season statistics)":""));
    opponentCell.append(citation);
    const attendanceCell=document.createElement("td");
    const content=document.createElement("div");
    content.className="game-attendance-cell";
    const number=document.createElement("span");
    number.className="game-attendance-number";
    number.textContent=attendanceFormat(attendance);
    const track=document.createElement("span");
    track.className="game-bar-track";
    const bar=document.createElement("span");
    bar.className="game-bar-fill";
    bar.style.width=(attendance/maxAttendance*100).toFixed(1)+"%";
    track.append(bar);content.append(number,track);attendanceCell.append(content);
    tr.append(dateCell,opponentCell,attendanceCell);tbody.append(tr);
  }
  return rows.length;
}

const HOME_GAME_TIMEZONES = {
  AL:"America/Chicago",AR:"America/Chicago",AZ:"America/Phoenix",
  CA:"America/Los_Angeles",CO:"America/Denver",CT:"America/New_York",
  DE:"America/New_York",FL:"America/New_York",GA:"America/New_York",
  HI:"Pacific/Honolulu",IA:"America/Chicago",ID:"America/Denver",
  IL:"America/Chicago",IN:"America/New_York",KS:"America/Chicago",
  KY:"America/New_York",LA:"America/Chicago",MA:"America/New_York",
  MD:"America/New_York",MI:"America/New_York",MN:"America/Chicago",
  MO:"America/Chicago",MS:"America/Chicago",MT:"America/Denver",
  NC:"America/New_York",ND:"America/Chicago",NE:"America/Chicago",
  NJ:"America/New_York",NM:"America/Denver",NV:"America/Los_Angeles",
  NY:"America/New_York",OH:"America/New_York",OK:"America/Chicago",
  OR:"America/Los_Angeles",PA:"America/New_York",RI:"America/New_York",
  SC:"America/New_York",SD:"America/Chicago",TN:"America/Chicago",
  TX:"America/Chicago",UT:"America/Denver",VA:"America/New_York",
  VT:"America/New_York",WA:"America/Los_Angeles",WI:"America/Chicago",
  WV:"America/New_York",WY:"America/Denver",DC:"America/New_York",
};
function localHomeGameDate(startDate, schoolId) {
  const loc=locations.get(schoolId),stateName=loc?.state,longitude=Number(loc?.longitude);
  let zone=HOME_GAME_TIMEZONES[stateName] || "America/New_York";
  if(stateName==="KY" && longitude < -86)zone="America/Chicago";
  if(stateName==="TN" && longitude > -86)zone="America/New_York";
  if(stateName==="TX" && longitude < -104)zone="America/Denver";
  try {
    const parts=new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",
      month:"2-digit",day:"2-digit"}).formatToParts(new Date(startDate));
    const part=type=>parts.find(p=>p.type===type)?.value;
    return part("year")+"-"+part("month")+"-"+part("day");
  } catch {return String(startDate||"").slice(0,10);}
}

/** A separate CFBD game-detail panel; never counted as an NCAA annual component. */
async function renderCfbdGameDetails() {
  const requestId=++gameRequestId;
  const section=document.querySelector(".game-details-section");
  setTakeaway("seasonTakeaway",null);
  if (state.schoolId===null) {section.hidden=true;return;}
  section.hidden=false;
  const year=state.target, schoolId=state.schoolId;
  const name=cohort.find(s=>Number(s.school_id)===schoolId)?.school_name || "School";
  const palette=teamPalette(schoolId);
  $("gameDetailTitle").textContent=PUBLIC_BUILD
    ? `${name}: 2026 Home Attendance` : `${name}: ${year} games`;
  $("gameDetailRows").replaceChildren();
  section.style.setProperty("--school-primary",palette.primary);
  $("weeklyTrendWrap").hidden=true;
  d3.select("#weeklyAverageChart").selectAll("*").remove();
  if (PUBLIC_BUILD) {
    // Always show 2026 verified game reports, independent of the map comparison years.
    $("gameDetailsSourceLink").href="./methodology.html#views";
    $("gameDetailsSourceLink").textContent="Methodology";
    $("gameSourceNote").hidden=state.target===2026;
    $("gameSourceNote").textContent="This panel shows 2026 only. Use Game Attendance for historical game records.";
    const count=renderPublicOfficialGameBars(schoolId);
    section.querySelector(".game-table-wrap").hidden=count===0;
    $("gameDetailStatus").textContent=(count
      ? `${count} home games reported`
      : "No home games reported yet")+
      "";
    renderPilotWeeklyChart(schoolId,2026);
    return;
  }
  $("gameSourceNote").hidden=false;
  if ([2004,2005,2009,2010,2011].includes(year)) {
    $("gameDetailStatus").textContent="CFBD game attendance quarantined for known false zeros; bars withheld.";
    return;
  }
  $("gameDetailStatus").textContent=`Loading ${year} CFBD game records…`;
  let games;
  try {
    if (!gameSeasonCache.has(year))
      gameSeasonCache.set(year,d3.csv(DATA.historyGames(year)));
    games=await gameSeasonCache.get(year);
  } catch (error) {
    gameSeasonCache.delete(year);
    if (requestId===gameRequestId) $("gameDetailStatus").textContent="CFBD game records unavailable; nothing estimated.";
    return;
  }
  if (requestId!==gameRequestId) return;
  const displayedGames=year===2026 ? overlay2026OfficialGames(games,pilotGames) : games;
  const rows=cfbdHomeGameDetails(displayedGames,schoolId,year);
  const known=rows.filter(r=>r.attendance!==null);
  const official=year===2026 ? pilotGames.filter(r=>Number(r.school_id)===schoolId) : [];
  const officialLink=$("gameDetailsSourceLink");
  const sourceNote=$("gameSourceNote");
  officialLink.href=official.length?official[0].source_url:"https://collegefootballdata.com/";
  officialLink.textContent=official.length?(official[0].source_type==="official_school_2026"?"University game results":"Conference game reports"):"CFBD game data";
  sourceNote.textContent=official.length ?
    "2026 provisional official game reports. CFBD schedule with credited home games; NCAA final annual may differ." :
    "CFBD game reports, separate from annual school totals.";
  renderPilotWeeklyChart(schoolId,year);
  const missing=rows.length-known.length;
  $("gameDetailStatus").textContent=rows.length ?
    rows.length+(year===2026?" completed regular-season home games":" completed home games")+"; "+known.length+" with reported attendance"+
      (missing?" ("+missing+" unavailable)":"") :
    "No completed non-neutral regular-season home games found.";
  if (!rows.length) return;
  const maxGame = d3.max(known,d=>d.attendance) || 1;
  const tbody=$("gameDetailRows");
  for (const game of rows) {
    const tr=document.createElement("tr");
    for (const label of [localHomeGameDate(game.startDate,schoolId),game.opponent]) {
      const td=document.createElement("td");td.textContent=label;tr.append(td);
    }
    const td=document.createElement("td");
    const cell=document.createElement("div");cell.className="game-attendance-cell";
    const value=document.createElement("span");
    value.className="game-attendance-number"+(game.attendance===null?" game-bar-unavailable":"");
    value.textContent=game.attendance===null?"Not reported":attendanceFormat(game.attendance);
    cell.append(value);
    if (game.attendance!==null) {
      const track=document.createElement("span");track.className="game-bar-track";
      const bar=document.createElement("span");bar.className="game-bar-fill";
      bar.style.width=(Math.max(0,game.attendance)/maxGame*100).toFixed(1)+"%";
      track.append(bar);cell.append(track);
    }
    td.append(cell);tr.append(td);tbody.append(tr);
  }
}

// A theme change redraws direct SVG colors without resetting filters or the selected school.
narrowMapQuery.addEventListener("change", () => {
  if(viewport && cohort.length && schoolIndex.size) renderMap();
});
window.addEventListener("attendance-theme-change", () => {
  if (viewport && cohort.length && schoolIndex.size) {render();renderConferenceTrend();}
});

let closeDiscovery;
let programSummary,programKey="",programRequest=0;
async function renderProgramInsights(){
  const section=$("programInsights"),items=$("programInsightsItems"),status=$("programInsightsStatus"),more=$("programInsightsMore");
  if(!programSummary||state.schoolId===null){
    if(programKey){const u=new URL(location.href);u.searchParams.delete("insight");history.replaceState(null,"",u);}
    section.hidden=true;programKey="";programRequest++;return;}
  const ids=[state.schoolId,...state.comparisonSchoolIds],from=state.metric==="attendance"?state.target:state.baseline,to=state.target;
  const key=[...ids,from,to].join("/");
  if(key===programKey)return;
  if(programKey){const u=new URL(location.href);if(u.searchParams.has("insight")){u.searchParams.delete("insight");history.replaceState(null,"",u);}}
  programKey=key;const ticket=++programRequest;
  section.hidden=false;items.replaceChildren();more.hidden=true;status.textContent="Finding relevant patterns…";
  try{
    const module=await import($("discover").dataset.module);
    const findings=await module.programInsights(programSummary,ids,from,to);
    if(ticket!==programRequest)return;
    if(!findings.length){status.textContent="No strong findings for these programs. Try a wider historical period.";return;}
    status.textContent="";
    track("program_insights_loaded",{school_count:ids.length,finding_count:findings.length});
    const wanted=new URL(location.href).searchParams.get("insight");
    if(wanted&&!findings.some(x=>module.programInsightKey(x)===wanted))status.textContent="This shared finding has changed. Current findings appear below.";
    if(wanted)track("program_insight_shared_open",{school_count:ids.length,found:findings.some(x=>module.programInsightKey(x)===wanted)});
    let limit=wanted?Math.max(3,findings.findIndex(x=>module.programInsightKey(x)===wanted)+1):3;
    function paint(){
      items.replaceChildren();
      for(const item of findings.slice(0,limit)){
        const d=document.createElement("details");d.className="program-insight";d.dataset.category=item.category;
        const h=document.createElement("summary"),headline=document.createElement("span"),period=document.createElement("small");
        headline.textContent=item.headline;period.textContent=[item.period,item.quality||(item.currentSample?"Provisional":"Descriptive")].filter(Boolean).join(" · ");
        h.append(headline,period);d.append(h);
        const body=document.createElement("p");body.textContent=item.detail;d.append(body);
        const metrics={category:item.category,school_count:ids.length};
        d.addEventListener("toggle",()=>{if(d.open)track("program_insight_open",metrics);});
        if(item.category==="program_performance"){
          d.addEventListener("toggle",()=>{
            if(!d.open||d.querySelector("figure"))return;
            // Use the exact season rows exported by the analytical model, not a second set of filters.
            const points=module.performanceEvidencePoints(item);
            if(points.length<10)return;
            const fig=document.createElement("figure");fig.className="program-scatter";
            const caption=document.createElement("figcaption");caption.textContent="Win percentage vs. average home crowd · "+points.length+" model-sample seasons";
            const svg=d3.select(fig).append("svg").attr("viewBox","0 0 320 158").attr("role","img").attr("aria-label","Each dot is one qualifying school-season; higher marks represent larger crowds.");
            const x=d3.scaleLinear().domain([0,1]).range([46,308]),y=d3.scaleLinear().domain([0,d3.max(points,p=>p.y)*1.06]).nice().range([127,10]);
            svg.append("g").attr("class","quick-trend-axis").attr("transform","translate(0,127)").call(d3.axisBottom(x).tickValues([0,.5,1]).tickFormat(d3.format(".0%")));
            svg.append("g").attr("class","quick-trend-axis").attr("transform","translate(46,0)").call(d3.axisLeft(y).ticks(3).tickFormat(d3.format("~s")));
            svg.selectAll("circle").data(points).join("circle").attr("cx",p=>x(p.x)).attr("cy",p=>y(p.y)).attr("r",3.3).attr("fill",themeColor("--rise")).attr("opacity",.8).append("title").text(p=>p.year+": "+Math.round(p.x*100)+"% wins; "+attendanceFormat(p.y)+" reported crowd");
            fig.prepend(caption);body.after(fig);
          });
        }

        const controls=document.createElement("div");controls.className="program-insight-actions";
        const link=document.createElement("a");link.textContent=item.advanced?"Explore context":"Explore games";link.href=module.programInsightLink(item,from,to);
        link.onclick=()=>{track("program_insight_explore",metrics);if(item.advanced&&item.group==="annual"){const toggle=$("performanceTrendToggle");if(item.category==="program_performance"&&!toggle.checked){toggle.checked=true;renderTrendChart();}}};
        const share=document.createElement("button");share.type="button";share.className="text-button";share.textContent="Share";
        share.onclick=async()=>{track("program_insight_share",metrics);const url=new URL(location.href);url.searchParams.set("insight",module.programInsightKey(item));url.hash="programInsights";await shareFinding(item.headline+" "+item.detail+"\n\nVia CFB Crowds",url.href,share);};
        if(item.evidence?.length){
          const box=document.createElement("details"),title=document.createElement("summary");
          title.textContent="View supporting data";box.className="insight-data";box.append(title);
          box.addEventListener("toggle",()=>{if(box.open)track("program_insight_evidence",metrics);});
          const table=document.createElement("table");
          for(const [i,row] of item.evidence.entries()){
            const tr=table.insertRow();
            for(const [j,value] of row.entries()){
              const cell=document.createElement(i&&j?"td":"th");cell.textContent=value;tr.append(cell);
            }
          }
          box.append(table);d.append(box);
        }
        if(!item.category.startsWith("comparison_")){
          if(item.advanced)link.textContent=item.group==="annual"?"View trends":"Related games";
          controls.append(link);
          if(item.advanced&&!item.descriptive){const note=document.createElement("small");note.className="trend-coverage-note";note.textContent="Related charts show context; supporting data reflects the finding’s sample.";d.append(note);}
        }
        controls.append(share);
        if(item.advanced){const method=document.createElement("a");method.href=item.descriptive?"./methodology.html#views":"./methodology.html#advanced-analysis";method.textContent="Methodology";controls.append(method);}
        d.append(controls);d.open=module.programInsightKey(item)===wanted;items.append(d);
      }
      more.hidden=findings.length<=3;more.textContent=limit>=findings.length?"Fewer insights":"More insights";
    }
    more.onclick=()=>{limit=limit>=findings.length?3:findings.length;track("program_insights_more",{expanded:limit>3,school_count:ids.length});paint();};paint();
  }catch(error){if(ticket===programRequest){status.textContent="Insights are temporarily unavailable. ";
    const retry=document.createElement("button");retry.type="button";retry.textContent="Retry";retry.onclick=()=>renderProgramInsights();status.append(retry);programKey="";}console.error(error);}
}

function render() {
  closeDiscovery?.();
  if(state.schoolId===null){hiddenWeeklySeries.clear();weeklySeriesSchoolId=null;}
  if(state.mapCapacity==="change"&&state.target<=state.baseline){state.mapCapacity="level";state.metric="attendance";}
  const allMapPoints=selectedPrograms(cohort,schoolIndex,locations,{...state,conference:"All"});
  mappedProgramCount=allMapPoints.filter(p=>p.mappable && projection([p.geo.longitude,p.geo.latitude])).length;
  mapPoints=allMapPoints.filter(point=>meetsMinimumAttendance(point,state.minimumAttendance,state.maximumAttendance===ATTENDANCE_RANGE_MAX?Infinity:state.maximumAttendance));
  const qualifyingIds=new Set(mapPoints.map(point=>point.school_id));
  // Filter map and ranking populations, not the independently selected school.
  if(state.schoolId!==null && !qualifyingIds.has(state.schoolId))hideTooltip();
  for(const option of $("schoolFilter").options){
    if(option.value)option.disabled=Number(option.value)!==state.schoolId&&!qualifyingIds.has(Number(option.value));
  }
  syncMapFocusControls();
  syncMinimumAttendanceControls();
  const ids=activeFocusIds();
  currentPoints=ids && state.mapFocus!=="school"
    ? mapPoints.filter(p=>ids.has(p.school_id)) : mapPoints;
  $("schoolAnalysisPanel").hidden=state.schoolId===null;
  $("markDisclaimer").hidden=!LOGO_ROOT;
  renderMap();renderSchoolCard();renderStats(allMapPoints);renderConferenceComparison();renderQuickTrend();renderTrendChart();
  void renderCfbdGameDetails();
  void renderProgramInsights();
  renderConferenceInsights();
  syncShareUrl();
}

async function bootPublic() {
  if (!d3) throw new Error("Visualization library did not load. Check the network.");
  const mapRequest=d3.json("https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json",{signal:AbortSignal.timeout(6000)}).catch(()=>null);
  const summaryRequest=()=>d3.json("./data/summary.json",{signal:AbortSignal.timeout(15000)});
  const data = await summaryRequest().catch(summaryRequest);
  if (data?.schema_version !== 1 || !Array.isArray(data.schools) ||
      data.schools.length < 2500 || !Array.isArray(data.memberships) ||
      !data.freshness?.data_through || data.freshness.status !== "provisional" ||
      data.weekly_2026?.season !== 2026 ||
      data.weekly_2026?.kind !== "cumulative_weekly_home_average" ||
      !Array.isArray(data.weekly_2026.schools) || !Array.isArray(data.weekly_2026.conferences) ||
      data.games_2026?.season !== 2026 || !Array.isArray(data.games_2026.schools))
    throw new Error("Validated public attendance summary is missing or incomplete");
  programSummary=data;
  historicalCapacity = new Map((data.historical_capacity?.schools||[]).map(r=>[`${r.school_id}:${r.season}`,r]));
  teamPerformance = new Map((data.performance?.schools||[]).map(r=>[`${r.school_id}:${r.season}`,r]));
  enteringPerformance = new Map((data.performance?.current_home||[]).map(r=>[`${r.school_id}:${r.date}`,r]));
  performanceThrough=data.performance?.through||"";
  const mapData = await mapRequest;
  const discover=$("discover");
  async function mountMapDiscovery(){
    if(closeDiscovery)return closeDiscovery;
    const module=await import(discover.dataset.module);
    closeDiscovery=module.mapDiscovery(data,()=>({
      from:state.metric==="attendance"?state.target:state.baseline,to:state.target,host:state.schoolId?String(state.schoolId):null,
      conference:state.mapFocus==="conference"?state.conference:null
    }));
    return closeDiscovery;
  }
  if(discover)discover.onclick=async()=>{
    discover.disabled=true;
    try{const controller=await mountMapDiscovery();await controller.open(true)}
    catch{discover.textContent="Try discovery again"}finally{discover.disabled=false}
  };
  const schoolDiscover=$("schoolDiscover");
  schoolDiscover.hidden=false;
  schoolDiscover.onclick=async()=>{
    schoolDiscover.disabled=true;
    try{const controller=await mountMapDiscovery();await controller.open(true);$("discovery").scrollIntoView({block:"center"});discover.focus({preventScroll:true})}
    catch{discover.textContent="Try discovery again"}finally{schoolDiscover.disabled=false}
  };
  membershipRows = data.memberships;
  cohort = data.cohort;
  schools = data.schools.map(normalizeSchool);
  conferenceRows = data.current_conferences.map(normalizeConference);
  historicalConferenceRows = data.historical_conferences.map(normalizeConference);
  verifiedAnnualYears = new Set(data.years);
  candidateIndex = new Map(data.withheld_candidates.map(r=>[`${r.school_id}:${r.season}`,r]));
  locations = new Map(data.locations.map(normalizeLocation).map(g=>[g.school_id,g]));
  verifiedCapacities = new Map(data.capacities.map(row=>[Number(row.school_id),row]));
  disruptionRows = data.disruptions.map(normalizeDisruption);
  ytdThrough = data.freshness.data_through;
  publicWeeklyThroughWeek = Math.max(0,...data.weekly_2026.schools.flatMap(row=>
    row.points.map(point=>Number(point[0]))));
  publicOfficialGames = new Map(data.games_2026.schools.map(r=>[Number(r.school_id),r.points]));
  schoolIndex = schoolYearIndex(schools);
  if (cohort.length < 130 || locations.size < 130 ||
      conferenceRows.length < 20 || historicalConferenceRows.length < 20 ||
      disruptionRows.length < 9 || !verifiedAnnualYears.has(2026))
    throw new Error("Required public attendance summary dimensions are missing");
  initializeMap(mapData);setupControls();render();
}



let responsiveTimer;
window.addEventListener("resize",()=>{
  clearTimeout(responsiveTimer);
  responsiveTimer=setTimeout(()=>{
    if(!schoolIndex||!cohort.length||!availableYears.length)return;
    renderConferenceTrend();
    if(state.schoolId!==null)refreshSelectedSeriesCharts();
  },160);
},{passive:true});
async function boot() {
  const finding=new URLSearchParams(location.search).get("finding");
  if(PUBLIC_BUILD&&finding){const q=new URLSearchParams(finding);if(q.has("fact")&&q.has("rev")||q.has("pair")){location.replace("./game-attendance.html?"+q);return;}}
  return PUBLIC_BUILD ? bootPublic() : bootPrivate();
}

window.addEventListener("pageshow",event=>{if(event.persisted)void renderProgramInsights()});
boot().catch(error=>{
  console.error("Attendance visualization initialization failed",error);
  $("mapStatus").textContent = "Could not load the validated attendance summaries.";
  const retry=document.createElement("button");retry.type="button";retry.textContent="Retry";
  retry.onclick=()=>location.reload();$("mapStatus").append(" ",retry);
  $("comparisonNotice").textContent = "Attendance data unavailable.";
  $("selectedCoverage").textContent = "Data unavailable; no estimates displayed.";
});

async function shareFinding(text,url,button){
  if(typeof navigator.share==="function"){
    try{await navigator.share({title:"CFB Crowds",text,url});return;}
    catch(error){if(error?.name==="AbortError")return;}
  }
  const message=text+"\n"+url;
  try{await navigator.clipboard.writeText(message);button.textContent="Copied";}
  catch{window.prompt("Copy finding and link",message);}
}
