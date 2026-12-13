import {discoveries,pickDiscovery,crowdProfile,premiums,yearList,discoveryPeriod} from "./editorial.mjs?v=26eba23ff8d6";
// Only the requested historical view loads the independent game archive.
const CURRENT=2026;
const YEARS=[2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015, 2014, 2013, 2012];
let archive;
async function loadArchive(){
  return archive??=await fetch("./data/games.json?v=9e84fc58fbd3").then(r=>r.json());
}
let track=()=>{};
if(typeof document!=="undefined")import("./analytics.mjs?v=263dacc908df").then(m=>track=m.track).catch(()=>{});

// The public build embeds reviewed classifications and independently sourced additions.
export function postseasonLabel(schoolId,date,context=CONTEXT){
  return context?.postseason?.labels?.[schoolId+"/"+date]||null;
}
function regularStats(points,date,attendance,id,restricted,context){
  const regular=points.filter(p=>!postseasonLabel(id,p[1],context));
  const baseline=regularBaseline(regular,date,attendance,id,restricted,context);
  const delta=baseline>0?attendance-baseline:null;
  return {baseline,delta,relative:delta==null?null:delta/baseline};
}
export function regularBaseline(points,date,attendance,schoolId,restricted=false,context=CONTEXT){
  if(restricted||alternateVenue(schoolId,date,context))return null;
  const other=points.filter(p=>p[1]!==date&&!alternateVenue(schoolId,p[1],context));
  return other.length>=4?mean(other.map(p=>p[3])):null;
}
function alternateVenue(id,date,context=CONTEXT){return context?.alternateHome?.venues?.[id+"/"+date]||null;}
export function prepareHistory(year,record,context=CONTEXT){
  const sources=[...(record.sources||[])],schools=record.schools.map(([id,name,conference,points])=>[id,name,conference,points.map(p=>[...p])]);
  for(const [id,name,conference,week,date,opponent,attendance,source,same] of [...(context?.postseason?.additions?.[year]||[]),...(context?.alternateHome?.additions?.[year]||[])]){
    let host=schools.find(s=>s[0]===id);
    if(!host){host=[id,name,conference,[]];schools.push(host)}
    let ref=sources.indexOf(source);if(ref<0){ref=sources.length;sources.push(source)}
    host[3].push([week,date,opponent,attendance,-1-ref,same,host[3].length+1]);
  }
  return schools.flatMap(([id,name,conference,points])=>{
    points.sort((a,b)=>a[1].localeCompare(b[1])||a[0]-b[0]);
    return points.map(([week,date,opponent,attendance,ref,same],index)=>{
      const homeNo=index+1;
      const restricted=year===2020||(year===2021&&id==="62");
      const baseline=regularBaseline(points,date,attendance,id,restricted,context);
      const delta=baseline>0?attendance-baseline:null;
      const source=ref<0?sources[-ref-1]:"https://stats.ncaa.org/contests/"+ref+"/box_score";
      return {regularStats:regularStats(points,date,attendance,id,restricted,context),season:year,week,date,opponent,attendance,source,school:name,schoolId:id,conference,
        postseason:postseasonLabel(id,date,context),alternateVenue:alternateVenue(id,date,context),kind:same?"Same conference":"Other opponent",
        day:new Date(date+"T12:00:00Z").getUTCDay(),month:date.slice(5,7),homeNo,baseline,delta,
        relative:delta==null?null:delta/baseline};
    });
  });
}
export function spread(games){
  if(games.length<2)return null;
  const avg=summarize(games).average;
  return Math.sqrt(mean(games.map(g=>(g.attendance-avg)**2)));
}
const fmt = new Intl.NumberFormat("en-US",{maximumFractionDigits:0});
const signed = (n,digits=1) => n == null ? "—" : (n>0?"+":n<0?"−":"")+Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits});
const pct = n => n == null?"—":signed(n*100)+"%";
const mean = a => a.length ? a.reduce((s,x)=>s+x,0)/a.length : null;
export function prepareGames(summary,context=CONTEXT){
  const schools=new Map((summary.cohort||[]).map(s=>[String(s.school_id),s]));
  const leagues=new Map([...schools.values()].map(s=>[s.school_name,s.conference_2026]));
  return (summary.games_2026?.schools||[]).flatMap(s=>{
    const host=schools.get(String(s.school_id));
    if(!host)return [];
    const points=(s.points||[]).filter(p=>Number.isInteger(p[0])&&p[0]>=0&&typeof p[1]==="string"&&Number.isFinite(p[3])&&p[3]>0);
    points.sort((a,b)=>a[1].localeCompare(b[1])||a[0]-b[0]);
    return points.map(([week,date,opponent,attendance,source],i)=>{
      const baseline=regularBaseline(points,date,attendance,String(s.school_id),false,context);
      const delta=baseline>0?attendance-baseline:null;
      return {regularStats:regularStats(points,date,attendance,String(s.school_id),false,context),season:CURRENT,postseason:postseasonLabel(String(s.school_id),date,context),kind:leagues.get(opponent)===host.conference_2026&&!host.conference_2026.includes("Independent")?"Same conference":"Other opponent",week,date,opponent,attendance,source,school:host.school_name,schoolId:String(s.school_id),conference:host.conference_2026,day:new Date(date+"T12:00:00Z").getUTCDay(),month:date.slice(5,7),homeNo:i+1,baseline,delta,relative:delta==null?null:delta/baseline};
    });
  });
}
export function summarize(games){
  const total=games.reduce((s,g)=>s+g.attendance,0);
  const relative=mean(games.filter(g=>g.relative!=null).map(g=>g.relative));
  return {comparable:games.filter(g=>g.relative!=null).length,count:games.length,total,average:games.length?total/games.length:null,relative};
}
export const FILTER_KEYS=["season","kind","week","conference","host","visitor","day","month","homeNo","min","max","postseason"];
export const EMPTY_FILTERS=Object.freeze(Object.fromEntries(FILTER_KEYS.map(k=>[k,["min","max"].includes(k)?"":"all"])));
export const GROUPS=["season","kind","week","day","conference","month","homeNo","distribution"];
export const RANKS=["absolute","lowest","above","below","extra","fewer","name","nameDesc"];
export function filterGames(games,filters={},omit=[]){
  const f={...EMPTY_FILTERS,...filters}, skip=new Set(omit);
  const matches=(key,value)=>skip.has(key)||f[key]==="all"||String(value)===String(f[key]);
  return games.map(g=>f.postseason==="regular"&&g.regularStats?{...g,...g.regularStats}:g).filter(g=>(skip.has("postseason")||f.postseason!=="regular"||!g.postseason)&&matches("season",g.season)&&matches("kind",g.kind)&&matches("week",g.week)&&matches("conference",g.conference)&&matches("host",g.schoolId)&&matches("visitor",g.opponent)&&matches("day",g.day)&&matches("month",g.month)&&matches("homeNo",g.homeNo)&&
    (skip.has("min")||f.min===""||g.attendance>=Number(f.min))&&(skip.has("max")||f.max===""||g.attendance<=Number(f.max)));
}
export function attendanceBuckets(games,step=10000){
  const limit=Math.max(0,...games.map(g=>g.attendance));
  const last=Math.floor(limit/step)*step;
  return Array.from({length:last/step+1},(_,i)=>({min:i*step,max:(i+1)*step-1,count:games.filter(g=>g.attendance>=i*step&&g.attendance<(i+1)*step).length}));
}
// Round the domain up to a readable, zero-based scale; relative mode is symmetric.
export function chartScale(values,relative=false){
  const max=Math.max(0,...values.filter(Number.isFinite).map(Math.abs));
  const target=(max|| (relative?.1:4))/ (relative?2:4);
  const magnitude=10**Math.floor(Math.log10(target));
  const step=([1,2,2.5,5,10].find(n=>n*magnitude>=target)||10)*magnitude;
  const top=Math.ceil((max||step)/step-1e-10)*step;
  const n=Math.round(top/step);
  const ticks=Array.from({length:relative?2*n+1:n+1},(_,i)=>Number(((relative?i-n:i)*step).toPrecision(12)));
  return {max:top,min:relative?-top:0,ticks};
}
export function rankGames(games,mode){
  const name=mode==="name"||mode==="nameDesc";
  const rel=["above","below","extra","fewer"].includes(mode);
  const ranked=games.filter(g=>!rel||g.relative!=null);
  const value=g=>mode==="lowest"?-g.attendance:mode==="absolute"?g.attendance:mode==="below"?-g.relative:mode==="extra"?g.delta:mode==="fewer"?-g.delta:g.relative;
  return ranked.sort((a,b)=>(name?(mode==="name"?1:-1)*a.school.localeCompare(b.school):value(b)-value(a))||a.date.localeCompare(b.date)||a.school.localeCompare(b.school)||a.opponent.localeCompare(b.opponent));
}
export function rankVisitors(games,key="delta",direction="desc"){
  const groups=new Map();
  for(const g of games){
    if(g.delta==null||!g.opponent)continue;
    const k=g.opponent.trim().toLowerCase();
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(g);
  }
  return [...groups.values()].filter(a=>a.length>=4).map(a=>({name:a[0].opponent,count:a.length,delta:mean(a.map(g=>g.delta)),relative:mean(a.map(g=>g.relative))}))
    .sort((a,b)=>(direction==="asc"?1:-1)*(key==="name"?a.name.localeCompare(b.name):a[key]-b[key])||a.name.localeCompare(b.name));
}
export function readSelection(params,allowed){
  const state={...EMPTY_FILTERS};
  for(const key of FILTER_KEYS){
    const v=params.get(key);
    if(v==null)continue;
    if(key==="min"||key==="max"){if(/^\d{1,6}$/.test(v))state[key]=String(Number(v))}
    else if(key==="postseason"&&v==="regular")state[key]=v;
    else if(allowed[key]?.includes(v))state[key]=v;
  }
  if(state.min!==""&&state.max!==""&&Number(state.min)>Number(state.max)){state.min="";state.max=""}
  return state;
}
function element(tag,text,className){const el=document.createElement(tag);if(text!=null)el.textContent=text;if(className)el.className=className;return el}
function sourceLink(g){try{const url=new URL(g.source);if(!["https:","http:"].includes(url.protocol))throw Error();const link=element("a",fmt.format(g.attendance));link.href=url.href;link.target="_blank";link.rel="noopener noreferrer";link.setAttribute("aria-label",fmt.format(g.attendance)+" reported attendance; original source");return link}catch{return element("span",fmt.format(g.attendance))}}
function color(n){return n>0?"game-positive":n<0?"game-negative":""}
function dateLabel(date){const parsed=new Date(date+"T12:00:00Z");return Number.isFinite(+parsed)?parsed.toLocaleDateString("en-US",{year:"numeric",month:"short",day:"numeric",timeZone:"UTC"}):date}
const DAY_NAMES=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const CONFERENCE_SHORT={"American Athletic":"American","American":"American","Conference USA":"CUSA","Mid-American":"MAC","Mountain West":"MW","Sun Belt":"Sun Belt","FBS Independents":"Ind.","Independent":"Ind."};
const GROUP_NAMES={season:"season",kind:"opponent conference",week:"week",day:"day of week",conference:"conference",month:"month",homeNo:"home-game number",distribution:"crowd size"};
async function boot(){
  const summary=await fetch("./data/summary.json").then(r=>r.json());
  const template=document.getElementById("game-dashboard").cloneNode(true);
  async function show(params){
  const $=id=>document.getElementById(id);
  const status=$("game-status"),dash=$("game-dashboard"),rank=$("game-rank"),group=$("game-group");
  try{
    const years=[CURRENT,...YEARS];
    const legacy=+params.get("from")===2008;
    const start=legacy?2012:years.includes(+params.get("from"))?+params.get("from"):CURRENT;
    const end=years.includes(+params.get("to"))&&+params.get("to")>=start?+params.get("to"):start;
    const span=start===end?String(start):start+"–"+end;
    const selected=years.filter(y=>y>=start&&y<=end);
    if((start!==CURRENT||params.has("compare")&&+new URLSearchParams(params.get("compare")).get("from")<CURRENT)&&!archive){
      status.textContent="Loading historical games…";
      await loadArchive();
    }
    const raw=selected.flatMap(y=>y===CURRENT?prepareGames(summary):prepareHistory(y,archive[y]));
    const sample=params.has("sample");
    const games=sample?filterGames(raw,{postseason:params.get("postseason")}).filter(g=>g.relative!=null):raw;
    const expected=selected.reduce((n,y)=>n+(y===CURRENT?summary.games_2026.schools.reduce((sum,s)=>sum+s.points.length,0):archive[y].eligible+(CONTEXT?.postseason?.additions?.[y]?.length||0)+(CONTEXT?.alternateHome?.additions?.[y]?.length||0)),0);
    for(const [id,value] of [["game-start",start],["game-end",end]]){
      const input=$(id);
      input.replaceChildren(...years.map(y=>new Option(y,y)));
      input.value=String(value);
      input.onchange=()=>{
        closeFact();
        const q=new URLSearchParams(location.search),y=Number(input.value);
        const a=id==="game-start"?y:Math.min(start,y);
        const b=id==="game-start"?(start===end?y:Math.max(y,end)):Math.max(start,y);
        q.delete("fact");q.delete("rev");q.delete("sample");q.delete("season");q.delete("from");q.delete("to");
        if(a!==CURRENT)q.set("from",a);
        if(b!==a)q.set("to",b);
        if(a!==b&&start===end&&group.value==="week")q.set("group","season");
        if(a===b&&group.value==="season")q.delete("group");
        dash.replaceWith(template.cloneNode(true));
        show(q).then(()=>$(id)?.focus({preventScroll:true}));
      };
    }
    if(sample&&!games.length){params.delete("sample");params.delete("fact");history.replaceState(null,"","?"+params);return show(params)}
    if(!games.length)throw Error("No game attendance available");
    const distinct=(key,sort=(a,b)=>String(a).localeCompare(String(b)))=>[...new Set(games.map(g=>g[key]).filter(v=>v!=null&&v!==""))].sort(sort);
    const numeric=(a,b)=>Number(a)-Number(b);
    const hosts=new Map(games.map(g=>[g.schoolId,g.school]));
    // FIU hosted six games with no usable attendance in 2021. Preserve the
    // school filter instead of silently switching an FIU query to all FBS.
    if(selected.includes(2021))hosts.set("2229","Florida International");
    const requestedHost=params.get("host");
    const absent=summary.cohort.find(s=>String(s.school_id)===requestedHost);
    if(absent&&!hosts.has(requestedHost))hosts.set(requestedHost,absent.school_name);
    const values={season:distinct("season",numeric),kind:distinct("kind"),week:distinct("week",numeric),conference:distinct("conference"),host:[...hosts.keys()].sort((a,b)=>hosts.get(a).localeCompare(hosts.get(b))),visitor:distinct("opponent"),day:distinct("day",(a,b)=>(a+6)%7-(b+6)%7),month:distinct("month"),homeNo:distinct("homeNo",numeric)};
    const requestedVisitor=params.get("visitor");
    if(requestedVisitor&&!values.visitor.includes(requestedVisitor)&&summary.cohort.some(s=>s.school_name===requestedVisitor))
      values.visitor.push(requestedVisitor);
    const labels={season:String,kind:String,week:v=>"Week "+v,conference:v=>v,host:v=>hosts.get(v),visitor:v=>v,day:v=>DAY_NAMES[v],month:v=>new Date("2000-"+v+"-15T12:00:00Z").toLocaleDateString("en-US",{month:"long",timeZone:"UTC"}),homeNo:v=>"Home game "+v};
    const ids={kind:"game-kind",week:"game-week",conference:"game-conference",host:"game-host",visitor:"game-visitor",day:"game-day",month:"game-month",homeNo:"game-homeNo",min:"game-min",max:"game-max"};
    const allLabels={kind:"All opponents",week:"All weeks",conference:"All FBS",host:"All hosts",visitor:"All visitors",day:"All days",month:"All months",homeNo:"Any game"};
    for(const key of Object.keys(values).filter(k=>ids[k])){
      $(ids[key]).replaceChildren(new Option(allLabels[key],"all"),...values[key].map(v=>new Option(labels[key](v),String(v))));
    }
    const through=summary.freshness?.data_through;
    function renderCoverage(){
      const eligible=filterGames(games,{postseason:state.postseason});
      status.textContent=span+" · "+fmt.format(eligible.length)+(sample?" comparable":state.postseason!=="regular"&&expected>eligible.length?" of "+fmt.format(expected):"")+" "+(state.postseason==="regular"?"regular-season ":"")+"home games reported across "+fmt.format(new Set(eligible.map(g=>g.schoolId)).size)+" host schools"+(end===CURRENT&&through?" · Through "+new Date(through).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"America/Los_Angeles"}):"")+(start<=2020&&end>=2020?" · 2020 crowds were restricted":"");
      if(legacy)status.textContent+=" · Archive begins in 2012.";
    }
    let page=0,visitorPage=0,metric="absolute",visitorSort="delta",visitorDirection="desc",state={...EMPTY_FILTERS};
    const size=10,allowed=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.map(String)]));

    state=readSelection(params,allowed);
    // Move the existing controls, rather than duplicate inputs or change filters.
    const narrow=matchMedia("(max-width:620px)"),moreFields=$("game-extra-fields"),controls=$("game-start").closest("section");
    const secondary=[ids.conference,ids.week].map(id=>$(id).closest("label"));
    function positionSecondary(){if(narrow.matches){for(const field of [...secondary].reverse())moreFields.prepend(field)}else{for(const field of secondary)controls.insertBefore(field,$("game-reset").parentElement)}}
    positionSecondary();
    group.value=GROUPS.includes(params.get("group"))?params.get("group"):"week";
    rank.value=RANKS.includes(params.get("rank"))?params.get("rank"):"absolute";
    metric=params.get("metric")==="relative"?"relative":"absolute";
    visitorSort=["name","count","delta","relative"].includes(params.get("visitorSort"))?params.get("visitorSort"):"delta";
    visitorDirection=params.get("visitorDirection")==="asc"?"asc":"desc";
    const filterLabel=(k,v)=>k==="postseason"?"Regular season only":k==="host"?"Host: "+labels.host(v):k==="visitor"?"Visitor: "+v:k==="homeNo"?"Home game "+v:labels[k]?.(v)??v;
    const activeKeys=()=>FILTER_KEYS.filter(k=>state[k]!==EMPTY_FILTERS[k]);
    const rangeLabel=()=>state.min!==""&&state.max!==""?fmt.format(+state.min)+"–"+fmt.format(+state.max):state.min!==""?fmt.format(+state.min)+"+":state.max!==""?"Up to "+fmt.format(+state.max):"";
    function syncURL(){
      const url=new URL(location.href);
      url.searchParams.delete("compare");
      if(pin)url.searchParams.set("compare",pin);
      url.searchParams.delete("from");url.searchParams.delete("to");
      if(start!==CURRENT)url.searchParams.set("from",start);
      if(end!==start)url.searchParams.set("to",end);
      for(const k of FILTER_KEYS){url.searchParams.delete(k);if(state[k]!==EMPTY_FILTERS[k])url.searchParams.set(k,state[k])}
      for(const [k,v,def] of [["group",group.value,"week"],["rank",rank.value,"absolute"],["metric",metric,"absolute"],["visitorSort",visitorSort,"delta"],["visitorDirection",visitorDirection,"desc"]]){url.searchParams.delete(k);if(v!==def)url.searchParams.set(k,v)}
      history.replaceState(null,"",url);
    }
    function setFilters(patch){
      closeFact();
      state={...state,...patch};
      if(state.min!==""&&state.max!==""&&Number(state.min)>Number(state.max)){state.min="";state.max=""}
      page=0;visitorPage=0;render();
    }
    function teamButton(name,key,value){
      const button=element("button",name,"game-team-link");button.type="button";button.dataset.filterKey=key;button.dataset.filterValue=value;button.setAttribute("aria-label","Filter "+(key==="host"?"home team ":"visiting team ")+name);button.setAttribute("aria-pressed",String(state[key]===value));
      button.addEventListener("click",()=>{setFilters({[key]:state[key]===value?"all":value});$("game-chips").querySelector("button")?.focus()});return button;
    }
    function syncControls(){
      for(const k of FILTER_KEYS)if(ids[k])$(ids[k]).value=state[k];
      $("game-postseason").checked=state.postseason!=="regular";
      const active=activeKeys(),extras=active.filter(k=>!(narrow.matches?["host","visitor","season"]:["week","conference","host","visitor","season"]).includes(k));
      $("game-more-count").textContent=extras.length?"("+extras.length+")":"";
      $("game-reset").disabled=!active.length&&!sample;
      const chips=$("game-chips");chips.hidden=!active.length&&!sample;chips.replaceChildren();
      if(sample){
        const b=element("button","Comparable games only ×","game-chip");
        b.onclick=()=>removeSample(false);chips.append(b);
      }
      for(const k of active.filter(k=>k!=="min"&&k!=="max")){
        const b=element("button",filterLabel(k,state[k])+" ×","game-chip");b.type="button";b.setAttribute("aria-label","Remove "+filterLabel(k,state[k]));b.addEventListener("click",()=>setFilters({[k]:EMPTY_FILTERS[k]}));chips.append(b);
      }
      if(rangeLabel()){const b=element("button",rangeLabel()+" ×","game-chip");b.type="button";b.setAttribute("aria-label","Remove attendance range");b.addEventListener("click",()=>setFilters({min:"",max:""}));chips.append(b)}
      $("game-range-error").hidden=true;
      document.querySelectorAll("[data-chart]").forEach(b=>{b.classList.toggle("active",b.dataset.chart===metric);b.setAttribute("aria-pressed",String(b.dataset.chart===metric))});
      syncURL();
    }
    const describe=(omit=[])=>{
      const bits=activeKeys().filter(k=>!omit.includes(k)&&k!=="min"&&k!=="max").map(k=>filterLabel(k,state[k]));
      if(!omit.includes("min")&&!omit.includes("max")&&rangeLabel())bits.push(rangeLabel());
      return bits.length?bits.join(" · "):"All FBS";
    };
    function chart(){
      const root=$("weekly-chart"),key=group.value,distribution=key==="distribution";
      const omit=distribution?["min","max"]:[key],pool=filterGames(games,state,omit);
      const buckets=distribution?attendanceBuckets(games):[];
      const data=distribution?buckets.map(b=>({key:String(b.min),label:(b.min/1000)+"k",full:fmt.format(b.min)+"–"+fmt.format(b.max),range:b,...summarize(pool.filter(g=>g.attendance>=b.min&&g.attendance<=b.max))})):
        values[key].map(v=>({key:String(v),label:key==="season"?(values.season.length>8?String(v).slice(-2):String(v)):key==="kind"?(v.startsWith("Same")?"Same league":"Other") :key==="week"||key==="homeNo"?String(v):key==="conference"?(CONFERENCE_SHORT[v]||v):labels[key](v).slice(0,3),full:labels[key](v),...summarize(pool.filter(g=>String(g[key])===String(v)))}));
      const schoolSelected=state.host!=="all"||state.visitor!=="all";
      const actual=!distribution&&schoolSelected&&data.some(d=>d.count>0)&&data.every(d=>d.count<=1);
      const relative=!distribution&&metric==="relative",getVal=d=>distribution?d.count:relative?d.relative:d.average;
      const team=state.host!=="all"?hosts.get(state.host):state.visitor!=="all"?state.visitor:null;
      const teamRole=state.host!=="all"?"home":"away";
      const baseGames=filterGames(games,{season:state.season,postseason:state.postseason});
      const seasonPool=state.host!=="all"?baseGames.filter(g=>g.schoolId===state.host):state.visitor!=="all"?baseGames.filter(g=>g.opponent===state.visitor):[];
      const reference=pool.length&&!relative&&!distribution&&schoolSelected?summarize(seasonPool).average:null;
      $("weekly-title").textContent=distribution?"Attendance distribution":actual?team+" — "+teamRole+" attendance":"Attendance by "+GROUP_NAMES[key];
      $("game-chart-metric").hidden=distribution;
      document.querySelector('[data-chart="absolute"]').textContent=actual?"Game attendance":"Average attendance";
      root.style.setProperty("--weeks",data.length);
      root.classList.toggle("game-chart-wide",key==="conference");
      const scale=chartScale([...data.map(getVal),reference],relative);
      const max=scale.max;
      const pos=v=>(scale.max-v)/(scale.max-scale.min)*100;
      const axis=$("game-axis");axis.replaceChildren();
      const formatTick=v=>relative?Math.round(v*100)+"%":distribution?fmt.format(v):v===0?"0":(v/1000).toLocaleString("en-US",{maximumFractionDigits:2})+"k";
      for(const tick of scale.ticks){const el=element("span",formatTick(tick),"game-axis-tick");el.style.top=pos(tick)+"%";axis.append(el)}
      axis.setAttribute("aria-label",distribution?"Number of games":relative?"Percentage change from usual attendance":"Attendance (spectators)");
      const refKey=$("game-reference-key");
      refKey.hidden=reference==null;
      refKey.textContent=reference==null?"":(teamRole==="home"?"Home average: ":"Away average (reported FBS hosts): ")+fmt.format(reference);
      const chosen=d=>distribution?state.min===String(d.range.min)&&state.max===String(d.range.max):state[key]===d.key;
      root.replaceChildren(...data.map(d=>{
        const val=getVal(d),btn=element("button",null,"game-week");btn.type="button";
        btn.dataset.groupValue=d.key;
        btn.setAttribute("aria-pressed",String(chosen(d)));
        const count=relative?d.comparable:d.count;
        const detail=val==null?"No eligible games":(relative?pct(val):fmt.format(val))+
          (distribution?(count===1?" game":" games"):" · "+fmt.format(count)+(count===1?" game":" games"));
        const message=d.full+" · "+detail;
        btn.setAttribute("aria-label",message);
        btn.addEventListener("pointerenter",()=>{$("weekly-note").textContent=message});
        btn.addEventListener("focus",()=>{$("weekly-note").textContent=message});
        btn.addEventListener("pointerleave",()=>{$("weekly-note").textContent=root.dataset.note});
        btn.addEventListener("blur",()=>{$("weekly-note").textContent=root.dataset.note});
        const track=element("span",null,"game-week-track"+(relative?" relative":""));
        for(const tick of scale.ticks){const line=element("span",null,"game-gridline"+(tick===0?" zero":""));line.style.top=pos(tick)+"%";track.append(line)}
        if(val!=null&&val!==0){const bar=element("span",null,"game-week-bar"+(relative?(val<0?" negative":" positive"):""));bar.style.height=(Math.abs(val)/max*(relative?50:100))+"%";if(relative&&val<0)bar.style.top="50%";else bar.style.bottom=relative?"50%":"0";track.append(bar)}
        if(reference!=null){const line=element("span",null,"game-reference-line");line.style.top=pos(reference)+"%";track.append(line)}
        btn.append(element("span",val==null?"—":distribution?fmt.format(val):relative?signed(val*100,0)+"%":(val/1000).toFixed(1)+"k","game-week-value"),track,element("span",d.label,"game-week-label"));
        btn.addEventListener("click",()=>{const was=chosen(d);setFilters(distribution?{min:was?"":String(d.range.min),max:was?"":String(d.range.max)}:{[key]:was?"all":d.key});[...root.querySelectorAll("button")].find(b=>b.dataset.groupValue===d.key)?.focus()});return btn;
      }));
      $("weekly-context").textContent=describe(omit)+" · "+span;
      const hit=data.find(chosen);
      const eligible=relative?pool.filter(g=>g.relative!=null).length:pool.length;
      root.dataset.note=!pool.length?"No games match these filters.":!eligible?"No comparable crowds. Try the attendance view.":(distribution?"Number of games by 10,000-person attendance band.":relative?(actual?"Game attendance relative to the host’s other home games.":"Mean percentage difference from hosts’ other home games."):(actual?"Reported attendance at each game.":"Average reported attendance per game."))+(hit?" Selected: "+hit.full+" · "+(relative?hit.comparable:hit.count)+" games"+(!distribution&&getVal(hit)!=null?" · "+(relative?pct(getVal(hit)):fmt.format(getVal(hit))):"")+".":" Select a bar to filter games.");
      $("weekly-note").textContent=root.dataset.note;
    }
    function sortIndicators(){
      const groupMap={absolute:["attendance","descending"],lowest:["attendance","ascending"],above:["relative","descending"],below:["relative","ascending"],name:["name","ascending"],nameDesc:["name","descending"]};
      document.querySelectorAll("[data-game-th]").forEach(th=>th.setAttribute("aria-sort",groupMap[rank.value]?.[0]===th.dataset.gameTh?groupMap[rank.value][1]:"none"));
      document.querySelectorAll("[data-visitor-th]").forEach(th=>th.setAttribute("aria-sort",visitorSort===th.dataset.visitorTh?(visitorDirection==="asc"?"ascending":"descending"):"none"));
    }
    function pagination(prefix,total,current){
      const pages=Math.max(1,Math.ceil(total/size));current=Math.min(current,pages-1);
      $(prefix+"-page").textContent=total?(current*size+1)+"–"+Math.min((current+1)*size,total)+" of "+total:"0 results";
      $(prefix+"-prev").disabled=current===0;$(prefix+"-next").disabled=current>=pages-1;return current;
    }
    function emptyRow(body,message,span){const tr=element("tr"),td=element("td",message);td.colSpan=span;tr.append(td);body.append(tr)}
    function ranking(){
      const data=filterGames(games,state),s=summarize(data);
      $("game-count").textContent=fmt.format(s.count);$("game-average").textContent=s.average==null?"—":fmt.format(s.average);$("game-total").textContent=fmt.format(s.total);
      if(!data.length)$("game-total").textContent="—";
      const ranked=rankGames(data,rank.value),absoluteDelta=["extra","fewer"].includes(rank.value);
      page=pagination("game",ranked.length,page);
      $("ranking-context").textContent=describe()+" · "+fmt.format(new Set(data.map(g=>g.schoolId)).size)+" reporting host schools"+" · "+fmt.format(ranked.length)+(ranked.length===1?" eligible game":" eligible games")+(ranked.length>1?" · Std. deviation "+fmt.format(spread(ranked)):"");
      const body=$("game-rows");
      body.replaceChildren(...ranked.slice(page*size,(page+1)*size).map(g=>{
        const row=element("tr"),match=element("td"),att=element("td"),rel=element("td",absoluteDelta?signed(g.delta,0):pct(g.relative),color(g.relative)),line=element("span",null,"game-matchup");
        line.append(teamButton(g.school,"host",g.schoolId),document.createTextNode(" vs. "),teamButton(g.opponent,"visitor",g.opponent));
        match.append(line);if(g.postseason)match.append(element("div",g.postseason,"game-postseason-label"));if(g.alternateVenue)match.append(element("div","Alternate home venue · "+g.alternateVenue,"game-muted"));match.append(crowdHistory(summary,g,state.postseason));att.append(sourceLink(g));row.append(match,att,rel);return row;
      }));
      if(!ranked.length)emptyRow(body,data.length?"No host baseline for these games. Rank by crowd size.":state.host==="2229"&&start===2021&&end===2021?"FIU did not report usable home attendance in 2021.":"No reported games match. Try a different season or clear filters.",3);
      const relHeader=document.querySelector('[data-game-sort="relative"]');relHeader.textContent=absoluteDelta?"Δ fans":"vs. usual";
      sortIndicators();
    }
    function visitors(){
      const section=$("game-visitors"),single=$("visitor-single"),comparison=$("visitor-comparison");
      // A single host is already fully represented by the game rankings.
      $("visitor-trend").replaceChildren();
      const singleHost=state.host!=="all";
      section.hidden=singleHost;
      section.parentElement.classList.toggle("game-columns-single",singleHost);
      if(singleHost)return;
      if(state.visitor!=="all"){
        const eligible=filterGames(games,state).filter(g=>g.delta!=null);
        section.hidden=!eligible.length;
        section.parentElement.classList.toggle("game-columns-single",!eligible.length);
        if(!eligible.length)return;
        $("visitor-title").textContent=state.visitor+" — Away crowds";
        $("visitor-context").textContent=describe()+" · "+eligible.length+" eligible "+(eligible.length===1?"game":"games");
        const v=premiums(eligible)[0];
        const limited=eligible.filter(g=>[2,3].includes(profileOf(g)[0])).length;
        if(limited)$("visitor-context").textContent+=" · "+limited+" visits to likely constrained or sold-out host seasons";
        $("visitor-context").textContent+=" · "+v.hosts+(v.hosts===1?" host":" hosts")+" · "+v.above+" above usual";
        if(selected.length>1){
          const trend=element("button","Chart annual crowd comparisons","text-button");
          trend.onclick=()=>{
            group.value="season";metric="relative";
            if(state.season!=="all")setFilters({season:"all"});
            else{syncControls();chart()}
            track("game_analysis",{view:"visitor_trend"});
            $("game-group").focus();
            $("weekly-title").scrollIntoView({block:"center"});
          };
          $("visitor-trend").append(trend);
        }
        single.hidden=false;comparison.hidden=true;
        const delta=mean(eligible.map(g=>g.delta)),relative=mean(eligible.map(g=>g.relative));
        single.replaceChildren(...[[signed(delta,0),"Spectators / game",delta],[pct(relative),"vs. hosts’ usual crowds",relative]].map(([value,label,n])=>{const cell=element("div");cell.append(element("strong",value,color(n)),element("span",label,"game-muted"));return cell}));
        return;
      }
      single.hidden=true;comparison.hidden=false;
      $("visitor-title").textContent="Crowds by visiting team";
      const pool=filterGames(games,state,["visitor"]),data=rankVisitors(pool,visitorSort,visitorDirection),body=$("visitor-rows");
      section.hidden=!data.length;
      section.parentElement.classList.toggle("game-columns-single",!data.length);
      if(!data.length)return;
      $("visitor-context").textContent=describe(["visitor"])+" · At least four eligible visits. Results depend on the schedule and host mix, not just the visiting team.";
      visitorPage=pagination("visitor",data.length,visitorPage);
      body.replaceChildren(...data.slice(visitorPage*size,(visitorPage+1)*size).map(g=>{const row=element("tr"),name=element("td");name.append(teamButton(g.name,"visitor",g.name));row.append(name,element("td",String(g.count)),element("td",signed(g.delta,0),color(g.delta)),element("td",pct(g.relative),color(g.relative)));return row}));
      if(!data.length)emptyRow(body,"No visiting teams have four eligible games with these filters.",4);
      sortIndicators();
    }
    // The pin is a serialized filter set. Recompute both sides from this release.
    let pin=params.get("compare");
    function pinView(){
      const root=$("pinned"),button=$("game-pin"),current=filterGames(games,state);
      root.replaceChildren();
      button.disabled=!pin&&!current.length;
      button.textContent=pin?"Remove comparison":"Pin games to compare";
      button.onclick=()=>{
        const q=new URLSearchParams({from:start,to:end});
        for(const k of activeKeys())q.set(k,state[k]);
        if(sample)q.set("sample","1");
        pin=pin?null:q.toString();
        track("game_comparison",{action:pin?"pin":"remove"});
        syncURL();pinView();
      };
      if(!pin)return;
      const q=new URLSearchParams(pin),a=+q.get("from"),b=+q.get("to");
      const seasons=years.filter(y=>y>=a&&y<=b);
      if(!seasons.includes(a)||!seasons.includes(b)){root.textContent="Comparison season unavailable.";return}
      const pool=seasons.flatMap(y=>y===CURRENT?prepareGames(summary):prepareHistory(y,archive[y]));
      const f=Object.fromEntries(FILTER_KEYS.filter(k=>q.has(k)).map(k=>[k,q.get(k)]));
      const pinned=filterGames(pool,f).filter(g=>!q.has("sample")||g.relative!=null);
      if(!pinned.length){root.textContent="The pinned games are unavailable.";return}
      const labelsA=Object.entries(f).map(([k,v])=>k==="host"?"Host: "+pinned[0].school:k==="min"?"Minimum "+v:k==="max"?"Maximum "+v:filterLabel(k,v));
      if(q.has("sample"))labelsA.push("Comparable games only");
      function line(title,rows,keys){
        const s=summarize(rows);
        const subset=keys.some(k=>!["host","conference","season"].includes(k));
        return element("div",title+" · "+fmt.format(rows.length)+" games"+(rows.length?" · Avg. "+fmt.format(s.average):"")+
          (subset&&s.comparable>=4?" · "+pct(s.relative)+" vs. usual ("+s.comparable+")":""));
      }
      root.append(line(["Pinned",yearList(pinned),...labelsA].join(" · "),pinned,Object.keys(f)),
        line("Current · "+describe(),current,activeKeys()),element("div","Change filters or seasons to compare. Samples may overlap. Each game counts equally.","game-muted"));
    }
    function analyze(){
      const data=filterGames(games,state),profile=$("crowd-profile"),list=$("matchups");
      profile.replaceChildren();list.replaceChildren();
      if(state.host!=="all"&&data.length>=5){
        const p=crowdProfile(data);
        const repeats=Math.max(...[...new Set(data.map(g=>g.attendance))].map(v=>data.filter(g=>g.attendance===v).length));
        profile.textContent=`Median ${fmt.format(p.median)} · Average without the top two ${fmt.format(p.trim)}`+
          (p.cv==null?"":` · Top two share ${p.share.toFixed(1)}% · Standard deviation ${p.cv.toFixed(1)}% of mean`)+
          (repeats>=3?` · One figure reported ${repeats} times`:"");
      }
      if(state.host!=="all"&&data.length&&yearList(data)===String(data[0].season)){
        profile.append(element("span",(profile.textContent?" · ":"")+"Season context for "+data[0].school+" · "),contextLink(data[0],false));
      }
      const pairs=premiums(data,true).filter(x=>x.years>=4);
      const detail=$("recurring");
      detail.hidden=!pairs.length;
      if(!pairs.length)return;
      const sorted=pairs.sort((a,b)=>Math.abs(b.relative)-Math.abs(a.relative)||b.n-a.n);
      const one=state.host!=="all"&&state.visitor!=="all";
      detail.open=one||detail.open;
      detail.querySelector("summary").textContent=one?"Matchup vs. usual crowds":"Recurring matchups ("+pairs.length+")";
      let shown=0;
      function more(){
        list.querySelector(".show-pairs")?.remove();
        for(const x of sorted.slice(shown,shown+8)){
          const g=x.first,row=element("div",null,"pair-line");
          const text=g.opponent+" at "+g.school;
          const select=element(one?"span":"button",text,"game-team-link");
          if(!one)select.onclick=()=>{
            track("game_analysis",{view:"matchup"});
            group.value="season";metric="relative";
            setFilters({host:g.schoolId,visitor:g.opponent});
            $("weekly-title").scrollIntoView({block:"center"});
            $("recurring").querySelector("summary").focus({preventScroll:true});
          };
          row.append(select,element("span",pct(x.relative)+" · "+signed(x.delta,0)+" per game · "+x.above+" of "+x.n+" above usual"));
          const other=visitorId(g);
          if(other&&other!==g.schoolId&&CONTEXT?.names[other]){const pair=element("a","Compare both hosts","text-button");pair.href="./game-attendance.html?"+new URLSearchParams({view:"rivalries",pair:g.schoolId+"-"+other,since:start,until:end});row.append(pair)}
          list.append(row);
        }
        shown+=8;
        if(shown<sorted.length){
          const next=element("button","More matchups","text-button show-pairs");
          next.onclick=more;list.append(next);
        }
      }
      more();
    }
    $("recurring").ontoggle=()=>{if($("recurring").open)track("game_analysis",{view:"recurring"})};
    function render(){syncControls();renderCoverage();chart();ranking();visitors();analyze();pinView()}
    const resizeFilters=()=>{if(!controls.isConnected){narrow.removeEventListener("change",resizeFilters);return}positionSecondary();syncControls()};
    narrow.addEventListener("change",resizeFilters);
    for(const key of Object.keys(values).filter(k=>ids[k]))$(ids[key]).addEventListener("change",e=>setFilters({[key]:e.target.value}));
    for(const key of ["min","max"])$(ids[key]).addEventListener("change",()=>{
      const a=$("game-min").value,b=$("game-max").value;
      if((a!==""&&(!/^\d{1,6}$/.test(a)))||(b!==""&&(!/^\d{1,6}$/.test(b)))||(a!==""&&b!==""&&Number(a)>Number(b))){$("game-range-error").hidden=false;return}
      setFilters({min:a===""?"":String(Number(a)),max:b===""?"":String(Number(b))});
    });
    function removeSample(clear){
      const q=new URLSearchParams(location.search);
      for(const key of ["sample","fact","rev",...(clear?FILTER_KEYS:[])])q.delete(key);
      location.search=q;
    }
    $("game-postseason").addEventListener("change",e=>setFilters({postseason:e.target.checked?"all":"regular"}));
    $("game-reset").addEventListener("click",()=>sample?removeSample(true):setFilters({...EMPTY_FILTERS}));
    $("game-share").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(location.href);$("game-share-status").textContent="Link copied";$("game-share").textContent="Copied";setTimeout(()=>$("game-share").textContent="Copy link",1600)}catch{$("game-share-status").textContent="Copy the address from your browser to share these filters.";window.prompt("Copy this link",location.href)}});
    group.addEventListener("change",()=>{chart();syncURL()});
    rank.addEventListener("change",()=>{page=0;ranking();syncURL()});
    $("game-prev").addEventListener("click",()=>{page--;ranking()});$("game-next").addEventListener("click",()=>{page++;ranking()});
    $("visitor-prev").addEventListener("click",()=>{visitorPage--;visitors()});$("visitor-next").addEventListener("click",()=>{visitorPage++;visitors()});
    document.querySelectorAll("[data-chart]").forEach(b=>b.addEventListener("click",()=>{metric=b.dataset.chart;syncControls();chart()}));
    document.querySelectorAll("[data-game-sort]").forEach(b=>b.addEventListener("click",()=>{const pair={name:["name","nameDesc"],attendance:["absolute","lowest"],relative:["above","below"]}[b.dataset.gameSort];rank.value=rank.value===pair[0]?pair[1]:pair[0];page=0;ranking();syncURL()}));
    document.querySelectorAll("[data-visitor-sort]").forEach(b=>b.addEventListener("click",()=>{const k=b.dataset.visitorSort;visitorDirection=visitorSort===k?(visitorDirection==="asc"?"desc":"asc"):k==="name"?"asc":"desc";visitorSort=k;visitorPage=0;visitors();syncURL()}));
    const closeFact=mountDiscovery(summary,()=>({from:+state.season||start,to:+state.season||end,
      ...Object.fromEntries(["host","visitor","conference","postseason"].filter(k=>state[k]!=="all").map(k=>[k,state[k]]))}),params);
    dash.hidden=false;
    render();
  }catch(error){status.textContent="Game attendance is temporarily unavailable. Please reload or return to the Attendance Explorer.";dash.hidden=true;console.error(error)}
}
  const initial=new URLSearchParams(location.search);
  if(CONTEXT&&(initial.get("view")==="rivalries"||initial.has("pair")))document.getElementById("game-content").classList.add("rivalry-view");
  await show(initial);
  if(CONTEXT)mountRivalry(summary);
}
if(typeof document!=="undefined"&&document.getElementById("game-dashboard"))boot().catch(()=>{document.getElementById("game-status").textContent="Could not load attendance. Please reload."});

export function revision(text){
  let hash=2166136261;
  for(const c of text)hash=Math.imul(hash^c.codePointAt(0),16777619);
  return (hash>>>0).toString(36);
}
export function discoveryQuery(item,from,to){
  const q=new URLSearchParams({from,to,...item.filters,group:item.group,sample:1,
    fact:item.category,rev:revision(item.text)});
  if(item.relative)q.set("metric","relative");
  return q;
}
export function mapDiscovery(summary,scope){
  return mountDiscovery(summary,scope,null);
}
function mountDiscovery(summary,scope,params){
  const toggle=document.getElementById("discover"),box=document.getElementById("discovery");
  const surface=params?"games":"trends";
  let sequence=0;
  const previous=[];
  function close(){
    sequence++;
    box.hidden=true;
    toggle.setAttribute("aria-expanded","false");
    toggle.hidden=false;
    toggle.textContent="Discover a finding";
    const u=new URL(location.href);
    if(params&&u.searchParams.has("fact")){
      u.searchParams.delete("fact");u.searchParams.delete("rev");
      history.replaceState(null,"",u);
    }
  }
  function action(title,fn){
    const b=element("button",title,"text-button");b.type="button";b.onclick=fn;
    return b;
  }
  async function open(historyMode=false,restore=false){
    const ticket=++sequence;
    const s=scope(),filters={};
    for(const key of ["host","visitor","conference"])if(s[key])filters[key]=s[key];
    const years=[...YEARS,CURRENT].filter(y=>y!==2020&&
      (historyMode?y<CURRENT:y>=Math.min(s.from,s.to)&&y<=Math.max(s.from,s.to)&&(y<CURRENT||+s.from===CURRENT)));
    const from=Math.min(...years),to=Math.max(...years);
    box.hidden=false;
    toggle.setAttribute("aria-expanded","true");
    toggle.hidden=true;
    const body=element("div","Looking for a pattern…","fact-body"),actions=element("div",null,"fact-actions");
    const closeButton=action("×",()=>{close();toggle.focus()});
    closeButton.className="fact-close";
    closeButton.setAttribute("aria-label","Close discovery");
    const meta=element("div",null,"fact-meta");
    const footer=element("div",null,"fact-footer");
    const periodSelect=element("select");
    periodSelect.setAttribute("aria-label","Discovery period");
    periodSelect.add(new Option("Selected period","selected"));
    periodSelect.add(new Option("All completed seasons","history"));
    periodSelect.value=historyMode?"history":"selected";
    periodSelect.onchange=()=>open(periodSelect.value==="history");
    if(surface==="games")footer.append(periodSelect);
    const note=element("small","", "fact-note");
    note.hidden=true;
    footer.append(note);
    body.setAttribute("role","status");
    box.replaceChildren(closeButton,body,meta,actions,footer);
    if(document.activeElement===toggle)closeButton.focus({preventScroll:true});
    try{
      if(years.some(y=>y!==CURRENT))await loadArchive();
      if(ticket!==sequence)return;
      const games=filterGames(years.flatMap(y=>y===CURRENT?prepareGames(summary):prepareHistory(y,archive[y])),{postseason:s.postseason});
      for(const g of games)g.capacityClass=profileOf(g)[0];
      const pool=discoveries(games,filters,CURRENT,summary.freshness?.data_through?.slice(0,10),summary.disruptions||[]);
      if(CONTEXT&&!filters.conference&&to<CURRENT){
        for(const [name,a,b] of CONTEXT.presets){
          if(filters.host&&![a,b].includes(filters.host)||filters.visitor&&![a,b].includes(CONTEXT.aliases[filters.visitor]))continue;
          const result=twoWay(games,a,b),story=pairStory(result,name,a,b);
          if(story){
            const body=story.slice(name.length+2),split=body.indexOf(". ");
            const headline=name+": "+(split<0?body:body.slice(0,split+1));
            const detail=split<0?"":body.slice(split+2);
            pool.push({category:"rivalry",context:CONTEXT.names[a]+" vs. "+CONTEXT.names[b],subject:a,filters:{visitor:CONTEXT.names[b]},pair:a+"-"+b,group:"season",headline,detail,period:discoveryPeriod(result.valid),text:story,score:12});
          }
        }
      }
      const shared=restore&&(pool.find(x=>x.category===params.get("fact")&&revision(x.text)===params.get("rev"))||pool.find(x=>x.category===params.get("fact")));
      if(!pool.length||restore&&!shared){
        body.textContent=restore?"This finding no longer qualifies. The games below reflect the latest data.":"No strong pattern for these teams and seasons. Try a wider selection.";
        if(!historyMode&&surface==="trends")actions.append(action("All completed seasons",()=>open(true)));
        return;
      }
      function display(item){
        const metrics={category:item.category,surface};
        const changed=restore&&params.get("rev")!==revision(item.text);
        body.replaceChildren(element("div",item.headline||item.text,"fact-headline"));
        if(item.detail)body.append(element("div",item.detail,"fact-detail"));
        meta.textContent=[item.period,item.context,changed?"Updated since sharing":""].filter(Boolean).join(" · ");
        const url=new URL("./game-attendance.html",location.href);
        url.search=item.pair?new URLSearchParams({pair:item.pair,since:from,until:to,story:revision(item.text)}):discoveryQuery(item,from,to);
        if(s.postseason==="regular")url.searchParams.set("postseason","regular");
        previous.push(item);
        if(previous.length>pool.length)previous.shift();
        track("discovery_impression",metrics);
        const explore=element("a","Explore","text-button");explore.href=url.href;
        explore.onclick=()=>track("discovery_explore",metrics);
        const share=action("Share",async()=>{
          track("discovery_share",metrics);
          const text=item.text+"\n"+url.href;
          try{await navigator.clipboard.writeText(text);share.textContent="Copied"}
          catch{window.prompt("Copy finding and link",text)}
        });
        actions.replaceChildren();
        if(pool.length>1)actions.append(action("Another finding",()=>{
          track("discovery_next",metrics);
          restore=false;
          display(pickDiscovery(pool,previous));
          actions.firstChild.focus({preventScroll:true});
        }));
        actions.append(explore,share);

        if(restore){
          track("discovery_filters",{...metrics,scope:filters.host&&filters.visitor?"matchup":Object.keys(filters).join("_")||"national"});
          explore.href="#weekly-title";
        }
      }
      display(shared||pickDiscovery(pool,previous));
    }catch(error){
      body.textContent="Could not load game discoveries. Close and retry.";
      console.error(error);
    }
  }
  close();
  toggle.onclick=()=>box.hidden?open(surface==="trends"):close();
  if(params?.has("fact")){
    const u=new URL(location.href);
    for(const k of ["fact","rev"])u.searchParams.set(k,params.get(k)||"");
    history.replaceState(null,"",u);
    open(false,true);
  }
  close.open=open;
  return close;
}

export function crowdRanks(rows,g){
  const host=rows.filter(x=>x.schoolId===g.schoolId),meetings=host.filter(x=>x.opponent===g.opponent);
  const rank=a=>1+a.filter(x=>x.attendance>g.attendance).length;
  return {host:rank(host),n:host.length,pair:rank(meetings),meetings:meetings.length,span:yearList(host)};
}
function crowdHistory(summary,g,postseason){
  const detail=element("details",null,"game-date"),body=element("div");
  detail.append(element("summary",dateLabel(g.date)+" · History"),body);
  detail.ontoggle=async()=>{
    if(!detail.open||body.textContent)return;
    track("game_analysis",{view:"crowd_rank"});
    body.textContent="Loading…";
    try{
      await loadArchive();
      const all=[...prepareGames(summary),...YEARS.flatMap(y=>prepareHistory(y,archive[y]))];
      const r=crowdRanks(filterGames(all,{postseason}),g);
      body.textContent=`${r.span} · No. ${r.host} of ${r.n} reported home crowds, No. ${r.pair} of ${r.meetings} against ${g.opponent}. Ties share rank.`;
    }catch{body.textContent="History unavailable."}
  };
  return detail;
}

// Only the public build injects approved display fields.
const CONTEXT={"names":{"103":"Boston College","12":"Arizona","120":"Maryland","127":"Michigan State","130":"Michigan","135":"Minnesota","142":"Missouri","145":"Ole Miss","150":"Duke","151":"East Carolina","152":"NC State","153":"North Carolina","154":"Wake Forest","158":"Nebraska","164":"Rutgers","166":"New Mexico State","167":"New Mexico","183":"Syracuse","189":"Bowling Green","193":"Miami (OH)","194":"Ohio State","195":"Ohio","197":"Oklahoma State","2":"Auburn","2005":"Air Force","2006":"Akron","201":"Oklahoma","202":"Tulsa","2032":"Arkansas State","204":"Oregon State","2050":"Ball State","2084":"Buffalo","21":"San Diego State","2116":"UCF","2117":"Central Michigan","213":"Penn State","2132":"Cincinnati","218":"Temple","2199":"Eastern Michigan","221":"Pittsburgh","2226":"Florida Atlantic","2229":"Florida International","228":"Clemson","2294":"Iowa","23":"San Jos\u00e9 State","2305":"Kansas","2306":"Kansas State","2309":"Kent State","2348":"Louisiana Tech","235":"Memphis","238":"Vanderbilt","239":"Baylor","2390":"Miami","2393":"Middle Tennessee","24":"Stanford","242":"Rice","2426":"Navy","2433":"UL Monroe","2439":"UNLV","2440":"Nevada","245":"Texas A&M","2459":"Northern Illinois","248":"Houston","2483":"Oregon","249":"North Texas","25":"California","2509":"Purdue","251":"Texas","252":"BYU","254":"Utah","2567":"SMU","2572":"Southern Miss","2579":"South Carolina","258":"Virginia","259":"Virginia Tech","26":"UCLA","2628":"TCU","2633":"Tennessee","2638":"UTEP","264":"Washington","2641":"Texas Tech","2649":"Toledo","265":"Washington State","2653":"Troy","2655":"Tulane","2711":"Western Michigan","275":"Wisconsin","2751":"Wyoming","276":"Marshall","277":"West Virginia","278":"Fresno State","30":"USC","309":"Louisiana","328":"Utah State","333":"Alabama","344":"Mississippi State","349":"Army","356":"Illinois","36":"Colorado State","38":"Colorado","41":"UConn","5":"UAB","52":"Florida State","57":"Florida","58":"South Florida","59":"Georgia Tech","61":"Georgia","62":"Hawai'i","66":"Iowa State","68":"Boise State","70":"Idaho","77":"Northwestern","8":"Arkansas","84":"Indiana","87":"Notre Dame","9":"Arizona State","96":"Kentucky","97":"Louisville","98":"Western Kentucky","99":"LSU","113":"Massachusetts","2636":"UTSA","326":"Texas State","6":"South Alabama","2247":"Georgia State","2026":"App State","290":"Georgia Southern","295":"Old Dominion","2429":"Charlotte","324":"Coastal Carolina","2335":"Liberty","256":"James Madison","2534":"Sam Houston","55":"Jacksonville State","338":"Kennesaw State","2623":"Missouri State","48":"Delaware","16":"Sacramento State","2449":"North Dakota State"},"aliases":{"Georgia Tech":"59","UCF":"2116","Virginia Tech":"259","Clemson":"228","Notre Dame":"87","Maryland":"120","Idaho":"70","Toledo":"2649","Washington":"264","California":"25","USC":"30","Oregon State":"204","Arizona State":"9","Delaware":"48","Eastern Michigan":"2199","Wake Forest":"154","NC State":"152","North Carolina":"153","Florida State":"52","Florida Atlantic":"2226","Iowa":"2294","Ohio State":"194","Wisconsin":"275","Purdue":"2509","Utah":"254","Miami (OH)":"193","Illinois":"356","Michigan State":"127","Northwestern":"77","Northern Illinois":"2459","Indiana":"84","Michigan":"130","Nevada":"2440","Buffalo":"2084","Oklahoma State":"197","Colorado":"38","Kansas State":"2306","Memphis":"235","Vanderbilt":"238","South Carolina":"2579","Auburn":"2","UL Monroe":"2433","Mississippi State":"344","James Madison":"256","Navy":"2426","Virginia":"258","Miami":"2390","West Virginia":"277","Houston":"248","Marshall":"276","UTEP":"2638","East Carolina":"151","South Florida":"58","Boston College":"103","UConn":"41","Ole Miss":"145","Duke":"150","Western Michigan":"2711","San Jos\u00e9 State":"23","New Mexico State":"166","Missouri":"142","Baylor":"239","Kansas":"2305","Fresno State":"278","Syracuse":"183","Army":"349","Louisville":"97","New Mexico":"167","Boise State":"68","Hawai'i":"62","Louisiana Tech":"2348","TCU":"2628","Texas A&M":"245","Arizona":"12","Wyoming":"2751","San Diego State":"21","Akron":"2006","Penn State":"213","Pittsburgh":"221","Minnesota":"135","Kent State":"2309","Temple":"218","Ball State":"2050","Ohio":"195","Troy":"2653","Central Michigan":"2117","Bowling Green":"189","Missouri State":"2623","Iowa State":"66","Oklahoma":"201","Southern Miss":"2572","LSU":"99","Tennessee":"2633","Arkansas":"8","Georgia":"61","Colorado State":"36","BYU":"252","Cincinnati":"2132","Nebraska":"158","Texas Tech":"2641","Rice":"242","Tulane":"2655","Middle Tennessee":"2393","Washington State":"265","Oregon":"2483","Air Force":"2005","UNLV":"2439","SMU":"2567","UAB":"5","Coastal Carolina":"324","Rutgers":"164","North Texas":"249","Louisiana":"309","Florida International":"2229","Arkansas State":"2032","Western Kentucky":"98","Utah State":"328","Sam Houston":"2534","Texas":"251","Florida":"57","Tulsa":"202","UCLA":"26","Stanford":"24","Texas State":"326","Alabama":"333","Kentucky":"96","Massachusetts":"113","North Dakota State":"2449","Sacramento State":"16","Jacksonville State":"55","Georgia Southern":"290","App State":"2026","South Alabama":"6","Liberty":"2335","UTSA":"2636","Georgia State":"2247","Old Dominion":"295","Charlotte":"2429","Kennesaw State":"338"},"exceptions":{},"profiles":{"130/2012":[2,109901,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"152/2012":[1],"158/2012":[1],"194/2012":[1],"197/2012":[1],"201/2012":[1],"2294/2012":[1],"2306/2012":[1],"245/2012":[1],"2483/2012":[1],"251/2012":[1],"254/2012":[1],"259/2012":[2,65632,"https://hokiesports.com/lane-stadium-records"],"275/2012":[1],"333/2012":[2,101821,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"344/2012":[1],"61/2012":[1],"66/2012":[1],"87/2012":[1],"99/2012":[1],"127/2013":[1],"130/2013":[2,109901,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"158/2013":[1],"194/2013":[1],"197/2013":[1],"2/2013":[1],"201/2013":[1],"228/2013":[1],"2294/2013":[1],"2306/2013":[1],"24/2013":[1],"245/2013":[1],"2483/2013":[1],"251/2013":[1],"254/2013":[1],"2579/2013":[1],"259/2013":[1,65632,"https://hokiesports.com/lane-stadium-records"],"275/2013":[1],"333/2013":[2,101821,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"344/2013":[1],"61/2013":[1],"66/2013":[1],"70/2013":[1],"87/2013":[1],"99/2013":[1],"127/2014":[1],"130/2014":[0,109901,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"145/2014":[1],"158/2014":[1],"194/2014":[1],"2/2014":[1],"201/2014":[1],"228/2014":[1],"2294/2014":[1],"2306/2014":[1],"239/2014":[1],"245/2014":[1],"2483/2014":[1],"251/2014":[1],"254/2014":[1],"2579/2014":[1],"259/2014":[0,65632,"https://hokiesports.com/lane-stadium-records"],"264/2014":[1],"275/2014":[1],"295/2014":[1],"333/2014":[2,101821,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"344/2014":[1],"52/2014":[1],"61/2014":[1],"87/2014":[1],"99/2014":[1],"127/2015":[1],"130/2015":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"145/2015":[1],"152/2015":[1],"158/2015":[1],"194/2015":[1],"197/2015":[1],"2/2015":[1],"201/2015":[1],"228/2015":[1],"2306/2015":[1],"245/2015":[1],"2483/2015":[1],"254/2015":[1],"259/2015":[0,65632,"https://hokiesports.com/lane-stadium-records"],"2633/2015":[1],"295/2015":[1],"333/2015":[2,101821,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"344/2015":[1],"57/2015":[1],"61/2015":[1],"87/2015":[1],"127/2016":[1],"130/2016":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"145/2016":[0,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2016":[1],"158/2016":[1],"194/2016":[1],"2/2016":[1],"201/2016":[1],"228/2016":[1],"2294/2016":[1],"2306/2016":[1],"245/2016":[1],"251/2016":[1],"254/2016":[1],"259/2016":[1,65632,"https://hokiesports.com/lane-stadium-records"],"2633/2016":[1],"275/2016":[1],"295/2016":[1],"333/2016":[2,101821,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"344/2016":[1],"52/2016":[1],"57/2016":[1],"61/2016":[1],"87/2016":[1],"97/2016":[1],"99/2016":[1],"127/2017":[1],"130/2017":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"145/2017":[0,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2017":[1],"158/2017":[1],"194/2017":[1],"197/2017":[1],"2/2017":[1],"201/2017":[1],"213/2017":[1],"228/2017":[1],"2306/2017":[1],"245/2017":[1],"254/2017":[1],"259/2017":[0,65632,"https://hokiesports.com/lane-stadium-records"],"264/2017":[1],"275/2017":[1],"290/2017":[4],"295/2017":[1],"333/2017":[2,101821,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"57/2017":[1],"61/2017":[1],"87/2017":[1],"99/2017":[1],"130/2018":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"145/2018":[0,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2018":[1],"158/2018":[1],"2/2018":[1],"201/2018":[1],"228/2018":[1],"2294/2018":[1],"2306/2018":[1],"254/2018":[1],"259/2018":[0,65632,"https://hokiesports.com/lane-stadium-records"],"264/2018":[1],"30/2018":[0,78467,"https://usctrojans.com/facilities/united-airlines-field-at-los-angeles-memorial-coliseum/2"],"333/2018":[2,101821,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"61/2018":[1],"87/2018":[1],"99/2018":[1],"130/2019":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"145/2019":[0,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2019":[1],"153/2019":[1],"158/2019":[1],"194/2019":[1],"197/2019":[1],"2/2019":[1],"201/2019":[1],"228/2019":[1],"2390/2019":[1],"251/2019":[1],"254/2019":[1],"259/2019":[0,65632,"https://hokiesports.com/lane-stadium-records"],"264/2019":[1],"30/2019":[0,77500,"https://usctrojans.com/facilities/united-airlines-field-at-los-angeles-memorial-coliseum/2"],"333/2019":[2,101821,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"61/2019":[1],"66/2019":[1],"87/2019":[1],"99/2019":[1],"103/2020":[4],"12/2020":[4],"120/2020":[4],"127/2020":[4],"130/2020":[4,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"135/2020":[4],"142/2020":[4],"145/2020":[4,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"150/2020":[4],"151/2020":[4],"152/2020":[4],"153/2020":[4],"154/2020":[4],"158/2020":[4],"164/2020":[4],"167/2020":[4],"183/2020":[4],"189/2020":[4],"193/2020":[4],"194/2020":[4],"195/2020":[4],"197/2020":[4],"2/2020":[4],"2005/2020":[4],"2006/2020":[4],"201/2020":[4],"202/2020":[4],"2026/2020":[4],"2032/2020":[4],"204/2020":[4],"2050/2020":[4],"2084/2020":[4],"21/2020":[4],"2116/2020":[4],"2117/2020":[4],"213/2020":[4],"2132/2020":[4],"218/2020":[4],"2199/2020":[4],"221/2020":[4],"2226/2020":[4],"2229/2020":[4],"2247/2020":[4],"228/2020":[4],"2294/2020":[4],"23/2020":[4],"2305/2020":[4],"2306/2020":[4],"2309/2020":[4],"2335/2020":[4],"2348/2020":[4],"235/2020":[4],"238/2020":[4],"239/2020":[4],"2390/2020":[4],"2393/2020":[4],"24/2020":[4],"242/2020":[4],"2426/2020":[4],"2429/2020":[4],"2433/2020":[4],"2439/2020":[4],"2440/2020":[4],"245/2020":[4],"2459/2020":[4],"248/2020":[4],"2483/2020":[4],"249/2020":[4],"25/2020":[4],"2509/2020":[4],"251/2020":[4],"252/2020":[4],"254/2020":[4],"2567/2020":[4],"2579/2020":[4],"258/2020":[4],"259/2020":[4,65632,"https://hokiesports.com/lane-stadium-records"],"26/2020":[4],"2628/2020":[4],"2633/2020":[4],"2636/2020":[4],"2638/2020":[4],"264/2020":[4],"2641/2020":[4],"2649/2020":[4],"265/2020":[4],"2653/2020":[4],"2655/2020":[4],"2711/2020":[4],"275/2020":[4],"2751/2020":[4],"276/2020":[4],"277/2020":[4],"278/2020":[4],"290/2020":[4],"309/2020":[4],"324/2020":[4],"326/2020":[4],"328/2020":[4],"333/2020":[4,100077,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"344/2020":[4],"349/2020":[4],"356/2020":[4],"36/2020":[4],"38/2020":[4],"5/2020":[4],"52/2020":[4],"57/2020":[4],"58/2020":[4],"59/2020":[4],"6/2020":[4],"61/2020":[4],"62/2020":[4],"66/2020":[4],"68/2020":[4],"77/2020":[4],"8/2020":[4],"84/2020":[4],"87/2020":[4],"9/2020":[4],"96/2020":[4],"97/2020":[4],"98/2020":[4],"99/2020":[4],"130/2021":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"142/2021":[1],"145/2021":[0,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"158/2021":[1],"2/2021":[1],"213/2021":[1],"228/2021":[1],"254/2021":[1],"259/2021":[0,65632,"https://hokiesports.com/lane-stadium-records"],"30/2021":[0,77500,"https://usctrojans.com/facilities/united-airlines-field-at-los-angeles-memorial-coliseum/2"],"333/2021":[1,100077,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"61/2021":[1],"62/2021":[4],"66/2021":[1],"99/2021":[1],"130/2022":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"145/2022":[0,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2022":[1],"158/2022":[1],"194/2022":[1],"197/2022":[1],"2/2022":[1],"201/2022":[1],"204/2022":[1],"213/2022":[1],"2132/2022":[1],"228/2022":[1],"2294/2022":[1],"2306/2022":[1],"2426/2022":[1],"254/2022":[1],"259/2022":[1,65632,"https://hokiesports.com/lane-stadium-records"],"275/2022":[1],"30/2022":[0,77500,"https://usctrojans.com/facilities/united-airlines-field-at-los-angeles-memorial-coliseum/2"],"333/2022":[2,100077,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"61/2022":[1],"62/2022":[1],"8/2022":[1],"87/2022":[1],"96/2022":[1],"99/2022":[1],"130/2023":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"145/2023":[0,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2023":[1],"153/2023":[1],"158/2023":[1],"194/2023":[1],"197/2023":[1],"2/2023":[1],"201/2023":[1],"204/2023":[1],"2116/2023":[1],"213/2023":[1],"2132/2023":[1],"228/2023":[1],"2294/2023":[1],"2306/2023":[1],"251/2023":[1],"252/2023":[1],"254/2023":[1],"2579/2023":[1],"259/2023":[0,65632,"https://hokiesports.com/lane-stadium-records"],"2633/2023":[1],"275/2023":[1],"278/2023":[1],"30/2023":[0,77500,"https://usctrojans.com/facilities/united-airlines-field-at-los-angeles-memorial-coliseum/2"],"333/2023":[2,100077,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"38/2023":[1],"52/2023":[1],"57/2023":[1],"61/2023":[1],"66/2023":[1],"87/2023":[1],"96/2023":[1],"99/2023":[1],"130/2024":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"142/2024":[1],"145/2024":[2,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2024":[1],"158/2024":[1],"194/2024":[1],"197/2024":[1],"2/2024":[1],"201/2024":[1],"2026/2024":[1],"213/2024":[1],"228/2024":[1],"2294/2024":[1],"2306/2024":[1],"2483/2024":[1],"2509/2024":[1],"251/2024":[1],"252/2024":[1],"254/2024":[1],"2579/2024":[1],"259/2024":[2,65632,"https://hokiesports.com/lane-stadium-records"],"2633/2024":[1],"275/2024":[1],"278/2024":[1],"30/2024":[0,77500,"https://usctrojans.com/facilities/united-airlines-field-at-los-angeles-memorial-coliseum/2"],"333/2024":[2,100077,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"344/2024":[1],"57/2024":[1],"61/2024":[1],"68/2024":[1],"87/2024":[1],"99/2024":[1],"130/2025":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"142/2025":[1],"145/2025":[2,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2025":[1],"153/2025":[1],"158/2025":[1],"194/2025":[1],"2/2025":[1],"201/2025":[1],"2116/2025":[1],"213/2025":[1],"228/2025":[1],"2294/2025":[1],"2306/2025":[1],"238/2025":[1],"245/2025":[1],"2483/2025":[1],"251/2025":[1],"252/2025":[1],"254/2025":[1],"2579/2025":[1],"259/2025":[0,65632,"https://hokiesports.com/lane-stadium-records"],"2633/2025":[1],"2641/2025":[1],"30/2025":[0,77500,"https://usctrojans.com/facilities/united-airlines-field-at-los-angeles-memorial-coliseum/2"],"333/2025":[2,100077,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"52/2025":[1],"57/2025":[1],"61/2025":[1],"66/2025":[1],"87/2025":[1],"9/2025":[1],"97/2025":[1],"99/2025":[1],"12/2026":[0,50800,"https://arizonawildcats.com/sports/2026/7/14/Casino-Del-Sol-Stadium"],"130/2026":[2,107601,"https://mgoblue.com/sports/2017/6/16/facilities-michigan-stadium-html?id=157"],"142/2026":[2,63609,"https://mutigers.com/news/2026/09/03/no-25-football-cruises-past-arkansas-pine-bluff-54-14"],"145/2026":[2,64038,"https://olemisssports.com/facilities/vaught-hemingway-stadium-hollingsworth-field/3"],"152/2026":[1],"158/2026":[3],"164/2026":[0,52454,"https://scarletknights.com/sports/2017/6/11/facilities-football-html"],"194/2026":[1],"197/2026":[1],"2/2026":[3,88043,"https://auburntigers.com/jordan-hare-stadium"],"201/2026":[2,80126,"https://soonersports.com/facilities/gaylord-family-oklahoma-memorial-stadium/21"],"204/2026":[0,35548,"https://osubeavers.com/news/2026/11/2/football-beavers-return-home-for-first-ever-meeting-with-texas-state"],"21/2026":[0,35000,"https://goaztecs.com/snapdragon-stadium"],"228/2026":[1,81500,"https://old.clemsontigers.com/2026springguide/"],"2294/2026":[3,69250,"https://hawkeyesports.com/news/2026/09/7/notes-iowa-corn-cy-hawk-series-vs-iowa-state090726"],"2305/2026":[1],"2306/2026":[1],"235/2026":[0,45632,"https://gotigersgo.com/news/2026/9/2/football-tigers-set-to-host-arkansas-state-in-home-opener-at-newly-renovated-simmons-bank-liberty-stadium"],"238/2026":[3],"2390/2026":[1],"24/2026":[0,50424,"https://gostanford.com/facilities/stanford-stadium"],"2439/2026":[0,65000,"https://unlvrebels.com/sports/2025/4/28/facilities-unlv-FB-Allegiant-Stadium-html"],"245/2026":[2,102733,"https://12thman.com/news/2026/09/7/football-game-notes-arizona-state"],"2483/2026":[2,54000,"https://goducks.com/documents/download/2025/8/30/4_-_Autzen_Stadium_Section.pdf"],"251/2026":[2,100219,"https://texaslonghorns.com/documents/download/2026/4/21/2026-27_University_of_Texas_Sponsorship_Portfolio.pdf"],"252/2026":[2,62073,"https://byucougars.com/news/2024/08/29/les-stadium-upgrades-ready-for-2024-season-opener"],"254/2026":[2,51444,"https://utahutes.com/facilities/detail/3"],"2567/2026":[0,33200,"https://smumustangs.com/facilities/gerald-j.-ford-stadium/2"],"2579/2026":[1],"259/2026":[3,65632,"https://hokiesports.com/lane-stadium-records"],"2633/2026":[2,101915,"https://utsports.com/facilities/neylandstadium/54"],"2641/2026":[1],"30/2026":[0,77500,"https://usctrojans.com/facilities/united-airlines-field-at-los-angeles-memorial-coliseum/2"],"333/2026":[2,100077,"https://rolltide.com/sports/2016/6/10/facilities-bryant-denny-html"],"38/2026":[0,50183,"https://cubuffs.com/sports/2005/4/21/117805"],"5/2026":[0,42354,"https://uabsports.com/documents/download/2024/8/28/2024_Media_Guide.pdf"],"57/2026":[2,88548,"https://floridagators.com/sports/2020/4/4/ben-hill-griffin-stadium"],"61/2026":[2,93033,"https://georgiadogs.com/news/2026/9/8/football-georgia-hosts-western-kentucky-for-unleashed-white-out-game"],"66/2026":[1],"68/2026":[2,32796,"https://broncosports.com/documents/download/2026/3/23/2026_Boise_State_Football_Spring_Prospectus.pdf"],"8/2026":[0,76000,"https://arkansasrazorbacks.com/pdf/mediaguide/football/2025/Razorback_Football.pdf"],"84/2026":[1],"87/2026":[2,77622,"https://fightingirish.com/news/2026/09/11/irish-host-owls-in-home-opener"],"9/2026":[0,53599,"https://thesundevils.com/news/2013/08/22/2025-sun-devil-football-parking-central"],"96/2026":[2,57800,"https://ukathletics.com/facilities/kroger-field/"],"99/2026":[2,102321,"https://lsusports.net/facilities/tiger-stadium"]},"events":{"25/2022-11-19":"https://calbears.com/sports/football/roster/coaches/justin-wilcox/5866","25/2024-11-23":"https://calbears.com/news/2024/11/24/football-california-postgame-notes-vs-stanford-127th-big-game-11-16-2024","265/2025-09-20":"https://wsucougars.com/news/2025/09/21/postgame-notes-apple-cup","158/2026-09-05":"https://huskers.com/news/2026/11/21/huskers-upset-no-16-buckeyes","158/2026-09-12":"https://huskers.com/news/2026/11/21/huskers-upset-no-16-buckeyes","158/2026-09-19":"https://huskers.com/news/2026/11/21/huskers-upset-no-16-buckeyes","158/2026-10-03":"https://huskers.com/news/2026/11/21/huskers-upset-no-16-buckeyes","158/2026-10-10":"https://huskers.com/news/2026/11/21/huskers-upset-no-16-buckeyes","158/2026-10-31":"https://huskers.com/news/2026/11/21/huskers-upset-no-16-buckeyes","158/2026-11-21":"https://huskers.com/news/2026/11/21/huskers-upset-no-16-buckeyes","2/2026-09-12":"https://auburntigers.com/news/2026/11/21/auburn-sets-passing-record-in-59-17-win-over-samford","2/2026-09-19":"https://auburntigers.com/news/2026/11/21/auburn-sets-passing-record-in-59-17-win-over-samford","2/2026-09-26":"https://auburntigers.com/news/2026/11/21/auburn-sets-passing-record-in-59-17-win-over-samford","2/2026-10-24":"https://auburntigers.com/news/2026/11/21/auburn-sets-passing-record-in-59-17-win-over-samford","2/2026-11-07":"https://auburntigers.com/news/2026/11/21/auburn-sets-passing-record-in-59-17-win-over-samford","2/2026-11-21":"https://auburntigers.com/news/2026/11/21/auburn-sets-passing-record-in-59-17-win-over-samford","2294/2026-09-05":"https://hawkeyesports.com/news/2026/11/23/fridays-football-game-sold-out-26","2294/2026-09-12":"https://hawkeyesports.com/news/2026/11/23/fridays-football-game-sold-out-26","2294/2026-09-19":"https://hawkeyesports.com/news/2026/11/23/fridays-football-game-sold-out-26","2294/2026-10-03":"https://hawkeyesports.com/news/2026/11/23/fridays-football-game-sold-out-26","2294/2026-10-31":"https://hawkeyesports.com/news/2026/11/23/fridays-football-game-sold-out-26","2294/2026-11-14":"https://hawkeyesports.com/news/2026/11/23/fridays-football-game-sold-out-26","2294/2026-11-27":"https://hawkeyesports.com/news/2026/11/23/fridays-football-game-sold-out-26","238/2026-09-05":"https://vucommodores.com/news/2026/11/25/home-finale-sold-out","238/2026-09-12":"https://vucommodores.com/news/2026/11/25/home-finale-sold-out","238/2026-09-19":"https://vucommodores.com/news/2026/11/25/home-finale-sold-out","238/2026-10-10":"https://vucommodores.com/news/2026/11/25/home-finale-sold-out","238/2026-10-17":"https://vucommodores.com/news/2026/11/25/home-finale-sold-out","238/2026-11-14":"https://vucommodores.com/news/2026/11/25/home-finale-sold-out","238/2026-11-28":"https://vucommodores.com/news/2026/11/25/home-finale-sold-out","25/2026-09-05":"https://calbears.com/news/2026/9/6/football-postgame-notes-ucla-45-california-24","259/2026-09-05":"https://hokiesports.com/news/2026/10/22/virginia-tech-vs-virginia-sold-out","259/2026-09-12":"https://hokiesports.com/news/2026/10/22/virginia-tech-vs-virginia-sold-out","259/2026-10-02":"https://hokiesports.com/news/2026/10/22/virginia-tech-vs-virginia-sold-out","259/2026-10-17":"https://hokiesports.com/news/2026/10/22/virginia-tech-vs-virginia-sold-out","259/2026-11-14":"https://hokiesports.com/news/2026/10/22/virginia-tech-vs-virginia-sold-out","259/2026-11-28":"https://hokiesports.com/news/2026/10/22/virginia-tech-vs-virginia-sold-out","26/2026-11-28":"https://uclabruins.com/news/2026/11/28/no-10-football-falls-to-no-15-usc-in-regular-season-finale"},"neutral":[["251","201","2013-10-12",92500,"690797",""],["57","61","2013-11-02",84693,"691717",""],["2426","349","2013-12-14",65612,"692596","Lincoln Financial Field"],["201","251","2014-10-11",92100,"512871","Cotton Bowl"],["61","57","2014-11-01",83004,"513787","EverBank Stadium"],["349","2426","2014-12-13",70935,"514688","M&T Bank Stadium"],["251","201","2015-10-10",91546,"229623","Cotton Bowl"],["57","61","2015-10-31",84628,"230565","EverBank Stadium"],["2426","349","2015-12-12",69722,"231522","Lincoln Financial Field"],["201","251","2016-10-08",92100,"198801","Cotton Bowl"],["61","57","2016-10-29",84681,"199743","EverBank Stadium"],["349","2426","2016-12-10",71600,"200694","M&T Bank Stadium"],["251","201","2017-10-14",93552,"62294","Cotton Bowl"],["57","61","2017-10-28",84107,"62910","EverBank Stadium"],["2426","349","2017-12-09",68625,"63859","Lincoln Financial Field"],["201","251","2018-10-06",92300,"1521582","Cotton Bowl"],["61","57","2018-10-27",84463,"1522510","EverBank Stadium"],["201","251","2018-12-01",83114,"1640723","AT&T Stadium"],["349","2426","2018-12-08",66729,"1523468","Lincoln Financial Field"],["251","201","2019-10-12",92100,"1736834","Cotton Bowl"],["57","61","2019-11-02",84789,"1738024","EverBank Stadium"],["2426","349","2019-12-14",68705,"1738897","Lincoln Financial Field"],["201","251","2020-10-10",24000,"1974232","Cotton Bowl"],["61","57","2020-11-07",19210,"1974370","EverBank Stadium"],["57","61","2021-10-30",76141,"2084472","EverBank Stadium"],["349","2426","2021-12-11",82282,"2085320","MetLife Stadium"],["201","251","2022-10-08",92100,"2278078","Cotton Bowl"],["61","57","2022-10-29",75868,"2279207","EverBank Stadium"],["349","2426","2022-12-10",69117,"2280044","Lincoln Financial Field"],["57","61","2023-10-28",76251,"3153486","EverBank Stadium"],["349","2426","2023-12-09",65878,"3154297","Gillette Stadium"],["264","265","2024-09-14",57567,"5362038","Lumen Field"],["201","251","2024-10-12",92100,"5362042","Cotton Bowl"],["61","57","2024-11-02",76307,"5361430","EverBank Stadium"],["349","2426","2024-12-14",60726,"5362496","Northwest Stadium"],["251","201","2025-10-11",92100,"6413611","Cotton Bowl"],["57","61","2025-11-01",76131,"6386348","EverBank Stadium"],["2426","349","2025-12-13",70936,"6390369","M&T Bank Stadium"]],"presets":[["Big Game","25","24"],["Iron Bowl","333","2"],["The Game","130","194"],["Apple Cup","264","265"],["Egg Bowl","145","344"],["Cy-Hawk","2294","66"],["USC\u2013UCLA","30","26"],["Paul Bunyan\u2019s Axe","135","275"],["Oregon\u2013Oregon State","2483","204"],["Palmetto Bowl","228","2579"],["Red River Rivalry","251","201"],["Georgia\u2013Florida","61","57"],["Army\u2013Navy","349","2426"]],"postseason":{"labels":{"24/2012-11-30":"Pac-12 Championship","202/2012-12-01":"Conference USA Championship","242/2013-12-07":"Conference USA Championship","9/2013-12-07":"Pac-12 Championship","278/2013-12-07":"Mountain West Championship","276/2014-12-06":"Conference USA Championship","68/2014-12-06":"Mountain West Championship","248/2015-12-05":"American Athletic Championship","98/2015-12-05":"Conference USA Championship","21/2015-12-05":"Mountain West Championship","2426/2016-12-03":"American Athletic Championship","98/2016-12-03":"Conference USA Championship","2751/2016-12-03":"Mountain West Championship","2116/2017-12-02":"American Athletic Championship","2226/2017-12-02":"Conference USA Championship","68/2017-12-02":"Mountain West Championship","2026/2018-12-01":"Sun Belt Championship","2393/2018-12-01":"Conference USA Championship","2116/2018-12-01":"American Athletic Championship","68/2018-12-01":"Mountain West Championship","2026/2019-12-07":"Sun Belt Championship","2226/2019-12-07":"Conference USA Championship","235/2019-12-07":"American Athletic Championship","68/2019-12-07":"Mountain West Championship","276/2020-12-18":"Conference USA Championship","2132/2020-12-19":"American Athletic Championship","2636/2021-12-03":"Conference USA Championship","21/2021-12-04":"Mountain West Championship","309/2021-12-04":"Sun Belt Championship","2132/2021-12-04":"American Athletic Championship","2636/2022-12-02":"Conference USA Championship","2653/2022-12-03":"Sun Belt Championship","68/2022-12-03":"Mountain West Championship","2655/2022-12-03":"American Athletic Championship","2335/2023-12-01":"Conference USA Championship","2439/2023-12-02":"Mountain West Championship","2653/2023-12-02":"Sun Belt Championship","2655/2023-12-02":"American Athletic Championship","55/2024-12-06":"Conference USA Championship","68/2024-12-06":"Mountain West Championship","349/2024-12-06":"American Athletic Championship","309/2024-12-07":"Sun Belt Championship","55/2025-12-05":"Conference USA Championship","256/2025-12-05":"Sun Belt Championship","68/2025-12-05":"Mountain West Championship","2655/2025-12-05":"American Athletic Championship","2335/2026-12-04":"Conference USA Championship","290/2026-12-04":"Sun Belt Championship","68/2026-12-04":"Pac-12 Championship","167/2026-12-04":"Mountain West Championship","2636/2026-12-05":"American Athletic Championship","21/2014-12-23":"Poinsettia Bowl","167/2015-12-19":"New Mexico Bowl","2426/2015-12-28":"Military Bowl","167/2016-12-17":"New Mexico Bowl","62/2016-12-24":"Hawai\u2018i Bowl","2226/2017-12-19":"Boca Raton Bowl","2426/2017-12-28":"Military Bowl","235/2017-12-30":"Liberty Bowl","2390/2017-12-30":"Orange Bowl","62/2018-12-22":"Hawai\u2018i Bowl","2226/2019-12-21":"Boca Raton Bowl","62/2019-12-24":"Hawai\u2018i Bowl","87/2024-12-20":"CFP First Round","213/2024-12-21":"CFP First Round","251/2024-12-21":"CFP First Round","194/2024-12-21":"CFP First Round","201/2025-12-19":"CFP First Round","245/2025-12-20":"CFP First Round","145/2025-12-20":"CFP First Round","2483/2025-12-20":"CFP First Round","62/2025-12-24":"Hawai\u2018i Bowl"},"additions":{"2014":[["21","San Diego State","Mountain West",19,"2014-12-23","Navy",33077,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0]],"2015":[["167","New Mexico","Mountain West",19,"2015-12-19","Arizona",30289,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0],["2426","Navy","American Athletic",19,"2015-12-28","Pittsburgh",36352,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0]],"2016":[["167","New Mexico","Mountain West",19,"2016-12-17","UTSA",29688,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0],["62","Hawai'i","Mountain West",19,"2016-12-24","Middle Tennessee",23175,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0]],"2017":[["2226","Florida Atlantic","Conference USA",19,"2017-12-19","Akron",25912,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0],["2426","Navy","American Athletic",19,"2017-12-28","Virginia",35921,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0],["235","Memphis","American Athletic",19,"2017-12-30","Iowa State",57266,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0],["2390","Miami","ACC",19,"2017-12-30","Wisconsin",65032,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0]],"2018":[["62","Hawai'i","Mountain West",19,"2018-12-22","Louisiana Tech",30911,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0]],"2019":[["2226","Florida Atlantic","Conference USA",19,"2019-12-21","SMU",23187,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0],["62","Hawai'i","Mountain West",19,"2019-12-24","BYU",21582,"https://fs.ncaa.org.s3.amazonaws.com/Docs/stats/football_records/Bowls.pdf",0]],"2024":[["87","Notre Dame","FBS Independents",18,"2024-12-20","Indiana",77622,"https://collegefootballplayoff.com/sports/2021/9/7/attendance-history",0],["213","Penn State","Big Ten",18,"2024-12-21","SMU",106013,"https://collegefootballplayoff.com/sports/2021/9/7/attendance-history",0],["251","Texas","SEC",18,"2024-12-21","Clemson",101150,"https://collegefootballplayoff.com/sports/2021/9/7/attendance-history",0],["194","Ohio State","Big Ten",18,"2024-12-21","Tennessee",102819,"https://collegefootballplayoff.com/sports/2021/9/7/attendance-history",0]],"2025":[["201","Oklahoma","SEC",18,"2025-12-19","Alabama",83550,"https://collegefootballplayoff.com/sports/2021/9/7/attendance-history",1],["245","Texas A&M","SEC",18,"2025-12-20","Miami",104122,"https://collegefootballplayoff.com/sports/2021/9/7/attendance-history",0],["145","Ole Miss","SEC",18,"2025-12-20","Tulane",68251,"https://collegefootballplayoff.com/sports/2021/9/7/attendance-history",0],["2483","Oregon","Big Ten",18,"2025-12-20","James Madison",55124,"https://collegefootballplayoff.com/sports/2021/9/7/attendance-history",0],["62","Hawai'i","Mountain West",19,"2025-12-24","California",15194,"https://www.thehawaiibowl.com/news/2025-sheraton-hawaii-bowl-postgame-notes/",0]]}},"alternateHome":{"venues":{"59/2021-09-25":"Mercedes-Benz Stadium","59/2022-09-05":"Mercedes-Benz Stadium","204/2022-09-17":"Providence Park","59/2023-09-01":"Mercedes-Benz Stadium","2534/2023-09-09":"NRG Stadium","59/2024-10-19":"Mercedes-Benz Stadium","59/2025-11-28":"Mercedes-Benz Stadium","127/2025-11-29":"Ford Field","2459/2012-09-01":"Soldier Field","120/2015-10-24":"M&T Bank Stadium","356/2015-11-28":"Soldier Field","309/2019-08-31":"Caesars Superdome","242/2019-09-14":"NRG Stadium","193/2022-09-17":"Paul Brown Stadium","8/2025-09-06":"War Memorial Stadium (AR)"},"additions":{"2021":[["59","Georgia Tech","ACC",4,"2021-09-25","North Carolina",37450,"https://goheels.com/sports/football/stats/2021/georgia-tech/boxscore/21837",1]],"2022":[["59","Georgia Tech","ACC",1,"2022-09-05","Clemson",47712,"https://theacc.com/stats.aspx?conf=true&path=football&year=2022",1],["204","Oregon State","Pac-12",3,"2022-09-17","Montana State",25218,"https://osubeavers.com/sports/football/stats/2022/montana-state/boxscore/18327",0],["193","Miami (OH)","Mid-American",3,"2022-09-17","Cincinnati",30109,"https://miamiredhawks.com/sports/football/stats/2022/cincinnati/boxscore/17944",0]],"2023":[["59","Georgia Tech","ACC",1,"2023-09-01","Louisville",36101,"https://gocards.com/sports/football/stats/2023/georgia-tech/boxscore/24318",1],["2534","Sam Houston","Conference USA",2,"2023-09-09","Air Force",25121,"https://goairforcefalcons.com/sports/football/stats/2023/sam-houston/boxscore/15279",0]],"2024":[["59","Georgia Tech","ACC",8,"2024-10-19","Notre Dame",59021,"https://theacc.com/boxscore.aspx?id=JcLFfL9RUu0H5ystoOMbjQ7A58QMysWHEEqi7hufVoQXO5nVxbctjHh%2F6ifARsoKUNz2Cn1GpJx0eQgL%2FI8uNugW6%2F65ooJ9xE6%2BliOEFRnzsQ9bFkKPA8gUfOXC8MHL1%2FopW28NUHIjqlyp1uGdyqth3YK3swjcU3UpW5%2BPcc8q9PmbAzSGH932z%2FbkJyYo&path=football",0]],"2025":[["59","Georgia Tech","ACC",14,"2025-11-28","Georgia",73728,"https://georgiadogs.com/sports/football/stats/2025/georgia-tech/boxscore/25567",0],["127","Michigan State","Big Ten",14,"2025-11-29","Maryland",30317,"https://msuspartans.com/sports/football/stats/2025/maryland/boxscore/19636",1],["8","Arkansas","SEC",2,"2025-09-06","Arkansas State",54224,"https://astateredwolves.com/sports/football/stats/2025/arkansas/boxscore/8289",0]],"2012":[["2459","Northern Illinois","Mid-American",1,"2012-09-01","Iowa",52117,"https://niuhuskies.com/news/2012/9/1/Huskies_Edged_By_Hawkeyes_at_Soldier_Field.aspx",0]],"2015":[["120","Maryland","Big Ten",8,"2015-10-24","Penn State",68948,"https://umterps.com/sports/football/stats/2015/penn-state/boxscore/9707",1],["356","Illinois","Big Ten",13,"2015-11-28","Northwestern",33514,"https://fightingillini.com/sports/football/stats/2015/northwestern/boxscore/3058",1]],"2019":[["309","Louisiana","Sun Belt",1,"2019-08-31","Mississippi State",22440,"https://ragincajuns.com/sports/football/stats/2019",0],["242","Rice","Conference USA",3,"2019-09-14","Texas",42417,"https://texaslonghorns.com/sports/football/stats/2019/rice/boxscore/12603",0]]}}};
const profileOf=g=>CONTEXT?.profiles[g.schoolId+"/"+g.season]??[0];
const eventKey=g=>g.schoolId+"/"+g.date;
const visitorId=g=>CONTEXT?.exceptions[eventKey(g)]??CONTEXT?.aliases[g.opponent]??g.visitorId;
function contextLink(g,event=true){
  const [code,capacity,url]=profileOf(g);
  const sold=event&&CONTEXT.events[eventKey(g)];
  const text=sold?"Confirmed sellout":["Variable reported crowds","Consistent reported crowds","Likely capacity constrained","Confirmed sellouts","Limited comparison"][code];
  const href=sold||(!event&&code===3?CONTEXT.events[eventKey(g)]:url);
  const label=element(href?"a":"span",text+(!sold&&capacity?" · "+fmt.format(capacity)+" nominal":""));
  if(href){label.href=href;label.target="_blank";label.rel="noopener"}
  return label;
}
export function twoWay(rows,a,b){
  const meetings=[],trends=[];
  for(const host of [a,b]){
    const home=rows.filter(g=>g.schoolId===host),other=host===a?b:a;
    for(const year of new Set(home.map(g=>g.season))){
      const season=home.filter(g=>g.season===year);
      const rest=season.filter(g=>visitorId(g)!==other&&!g.alternateVenue);
      const baseline=rest.length>=4&&year!==2020&&!(year===2021&&host==="62")&&profileOf(season[0])[0]!==4?mean(rest.map(g=>g.attendance)):null;
      trends.push({host,year,baseline,n:rest.length});
      for(const g of season.filter(g=>visitorId(g)===other)){
        const usable=g.alternateVenue?null:baseline;
        const delta=usable>0?g.attendance-usable:null;
        meetings.push({...g,baseline:usable,n:rest.length,delta,relative:delta==null?null:delta/usable});
      }
    }
  }
  meetings.sort((x,y)=>x.date.localeCompare(y.date));
  return {meetings,trends,valid:meetings.filter(g=>g.relative!=null)};
}
function pairStory({valid},name,a,b){
  const x=valid.filter(g=>g.schoolId===a),y=valid.filter(g=>g.schoolId===b);
  if(Math.min(x.length,y.length)<3)return "";
  const avg=s=>mean(s.map(g=>g.relative)),gap=avg(x)-avg(y);
  const prefix=name+": ";
  const sold=valid.filter(g=>profileOf(g)[0]===3).length;
  if(sold>=valid.length*.75&&Math.abs(avg(valid))<.05)
    return prefix+`Little difference from other home games. In ${sold} of ${valid.length} meetings, the host confirmed sellouts across its season. A small difference does not imply weak interest.`;
  const stable=valid.filter(g=>[1,2,3].includes(profileOf(g)[0])).length;
  if(stable>=valid.length*.75&&Math.abs(avg(valid))<.04)
    return prefix+`Crowds were similar to other home games. In ${stable} of ${valid.length} meetings the host reported consistent crowds or confirmed sellouts that season.`;
  const early=valid.slice(0,4),late=valid.slice(-4);
  // Lead with the crowd contrast when a changing baseline explains the premium.
  for(const host of [x,y]){const first=host[0],last=host.at(-1);if(last.season-first.season>=8&&Math.abs(last.attendance/first.attendance-1)<=.08&&last.baseline<=first.baseline*.55)
    return prefix+`${first.school} drew ${fmt.format(first.attendance)} in ${first.season} and ${fmt.format(last.attendance)} in ${last.season}. Its other home games averaged ${fmt.format(first.baseline)} and ${fmt.format(last.baseline)}, respectively.`;}
  if(valid.length>=8&&Math.abs(avg(late)-avg(early))>.10&&[early,late].every(s=>s.filter(g=>g.schoolId===a).length===2))
    return prefix+`Crowds compared with other home games changed from ${pct(avg(early))} in the first four comparable meetings to ${pct(avg(late))} in the last four. Each team hosted twice in each period.`;
  if(Math.abs(gap)<.10&&Math.abs(avg(valid))<.10)return "";
  return prefix+`Crowds averaged ${pct(avg(x))} versus usual at ${CONTEXT.names[a]} (${x.length} games) and ${pct(avg(y))} at ${CONTEXT.names[b]} (${y.length}).`;
}
function mountRivalry(summary){
  const id=k=>document.getElementById(k),panel=id("rivalry"),root=id("pair-result");
  const [left,right,preset,start,end,copy]=["side-a","side-b","preset","since","until","pair-share"].map(id);
  const {names,presets,neutral}=CONTEXT,years=[...YEARS,CURRENT].sort((a,b)=>a-b);
  const initial=new URLSearchParams(location.search),pair=initial.get("pair")?.split("-");
  const postseason=id("pair-postseason");postseason.checked=initial.get("postseason")!=="regular";
  for(const select of [left,right])for(const [key,name] of Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1])))select.add(new Option(name,key));
  preset.add(new Option("Rivalry not listed? Choose your own",""));
  for(const select of [left,right])select.add(new Option("Choose a team…",""),0);
  for(const [name,a,b] of presets)preset.add(new Option(name,a+"-"+b));
  for(const select of [start,end])for(const y of years)select.add(new Option(y,y));
  const initialTeam=initial.get("team");
  [left.value,right.value]=pair?.length===2&&pair.every(k=>Object.hasOwn(names,k))?pair:[Object.hasOwn(names,initialTeam)?initialTeam:"",""];
  start.value=+initial.get("since")===2008?"2012":years.includes(+initial.get("since"))?initial.get("since"):"2013";
  end.value=years.includes(+initial.get("until"))?initial.get("until"):Math.max(...YEARS);
  let ticket=0,story=initial.get("story"),link;
  const main=id("game-content"),gameNav=id("game-nav"),rivalryNav=id("rivalry-nav");
  function view(rivalry){
    main.classList.toggle("rivalry-view",rivalry);
    id("game-page-title").textContent=rivalry?"Rivalries":"Game Attendance";
    id("game-deck").textContent=rivalry?"Compare rivalry crowds across both hosts, seasons and venues.":"Explore individual games, compare crowds with usual home attendance, or filter by team and season.";
    document.title=(rivalry?"Rivalries":"Game Attendance")+" | The United States of College Football";
    for(const [nav,active] of [[gameNav,!rivalry],[rivalryNav,rivalry]]){if(active)nav.setAttribute("aria-current","page");else nav.removeAttribute("aria-current")}
    const u=new URL(location.href);for(const k of ["pair","since","until","story","view","team"])u.searchParams.delete(k);
    gameNav.href=u.href;
  }
  function sync(){
    const u=new URL(location.href);
    for(const key of ["pair","since","until","story","view","team"])u.searchParams.delete(key);
    if(panel.open){if(postseason.checked)u.searchParams.delete("postseason");else u.searchParams.set("postseason","regular")}
    if(panel.open){u.searchParams.set("view","rivalries");if(link)for(const [k,v] of link.searchParams)u.searchParams.set(k,v);else if(left.value)u.searchParams.set("team",left.value)}
    history.replaceState(null,"",u);
  }
  function table(headers,rows){
    const wrap=element("div",null,"game-table-wrap"),t=element("table",null,"game-table");
    const head=t.createTHead().insertRow(),body=t.createTBody();
    for(const h of headers)head.append(element("th",h));
    for(const row of rows){
      const tr=body.insertRow();
      for(const value of row)tr.insertCell().append(value??"—");
    }
    wrap.append(t);return wrap;
  }
  async function draw(){
    const token=++ticket,a=left.value,b=right.value,from=+start.value,to=+end.value;
    const named=presets.find(p=>p.includes(a)&&p.includes(b)&&a!==b);
    preset.value=named?named.slice(1).join("-"):"";
    link=null;copy.disabled=true;copy.textContent="Copy matchup link";
    if(!a||!b){root.replaceChildren(element("p","Choose two teams to compare their home crowds."));
      if(!a&&!b){const example=element("a","Try the Big Game: California vs. Stanford","text-button");example.href="./game-attendance.html?view=rivalries&pair=25-24&since=2013&until=2025";root.append(example)}
      sync();return}
    if(a===b||from>to){root.textContent="Choose two different teams and a valid season range.";sync();return}
    root.textContent="Loading meetings…";
    try{
      if(from<CURRENT)await loadArchive();
      if(token!==ticket||!panel.open)return;
      const span=years.filter(y=>y>=from&&y<=to);
      const rows=span.flatMap(y=>y===CURRENT?prepareGames(summary):prepareHistory(y,archive[y])).filter(g=>postseason.checked||!g.postseason);
      const result=twoWay(rows,a,b),{meetings,trends,valid}=result;
      const words=to===CURRENT&&from!==to?"":pairStory(result,named?.[0]||names[a]+" vs. "+names[b],a,b);
      link=new URL(location.pathname,location.origin);
      link.search=new URLSearchParams({view:"rivalries",pair:a+"-"+b,since:from,until:to});
      if(!postseason.checked)link.searchParams.set("postseason","regular");
      if(story)link.searchParams.set("story",story);
      sync();copy.disabled=false;
      track("game_analysis",{view:"head_to_head",preset:named?.[0]||"custom"});
      if(story)track("discovery_filters",{category:"rivalry",surface:"games",scope:"pair"});
      root.replaceChildren();
      const title=element("h2",names[a]+" vs. "+names[b]);
      for(const side of [a,b]){
        if(!summary.cohort.some(s=>String(s.school_id)===side))continue;
        const logo=element("img");logo.alt="";logo.src="./logos/schools/"+side+".png";logo.width=26;logo.height=26;logo.onerror=()=>logo.remove();
        title.append(logo);
      }
      root.append(title,element("div",discoveryPeriod(rows)+(to===CURRENT?" · Through "+new Date(summary.freshness.data_through).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"America/Los_Angeles"}):""),"game-muted"));

      if(story&&story!==revision(words))root.append(element("p","The shared finding has changed. Current results appear below."));
      if(words)root.append(element("p",words,"pair-story"));
      if(valid.length){
        const summaries=[a,b,null].map(side=>{
          const s=valid.filter(g=>!side||g.schoolId===side);
          return [side?names[side]:"Combined",s.length?pct(mean(s.map(g=>g.relative))):"—",s.length?signed(mean(s.map(g=>g.delta)),0):"—",s.length?s.filter(g=>g.delta>0).length+" of "+s.length:"—"];
        });
        root.append(table(["Host","Avg. lift","Fans/game","Above usual"],summaries));
      }
      if(meetings.length){
        root.append(element("p","Each meeting counts equally. Usual is the host’s mean without this opponent (four other games required). A small lift can reflect limited space.","game-muted"));
        const scale=Math.max(.01,...valid.map(g=>Math.abs(g.relative)));
        const history=meetings.slice().reverse().map(g=>{
          const detail=element("details");
          detail.append(element("summary",g.date.slice(0,4)+" · "+g.school+(g.postseason?" · "+g.postseason:"")),element("div",dateLabel(g.date)+(g.season===2020?" · COVID-restricted season":"")+(g.alternateVenue?" · Alternate home venue: "+g.alternateVenue:"")+" · "+g.n+" other games · "+signed(g.delta,0)+" fans · "),contextLink(g));
          const lift=element("span",pct(g.relative),color(g.relative)+" pair-lift");
          if(g.relative!=null){
            const bar=element("i");
            bar.style.width=(50*Math.abs(g.relative)/scale)+"%";
            bar.style[g.relative<0?"right":"left"]="50%";
            lift.append(bar);
          }
          return [detail,sourceLink(g),g.baseline?fmt.format(g.baseline):"—",lift];
        });
        root.append(table(["Year · Host","Crowd","Usual","Lift"],history));
      }
      const sites=neutral.filter(([x,y,date])=>(postseason.checked||date!=="2018-12-01")&&[a,b].includes(x)&&[a,b].includes(y)&&+date.slice(0,4)>=from&&+date.slice(0,4)<=to).reverse();
      if(sites.length){
        root.append(element("h3","Neutral sites · matched games only"),element("div","Separate from home averages. Coverage is partial from 2013 through 2025; venues and competition types may differ.","game-muted"),
          table(["Date","Venue","Crowd"],sites.map(([, ,day,attendance,cid,venue])=>[dateLabel(day)+(day==="2018-12-01"?" · Big 12 Championship":""),venue||"—",sourceLink({attendance,source:"https://stats.ncaa.org/contests/"+cid+"/box_score"})])));
      }else if(!meetings.length)root.append(element("p","No reported meetings in this range. Try earlier or later seasons, or choose another opponent."));
      if(!meetings.length)return;
      const base=element("details");
      base.append(element("summary","Home averages excluding each other"),table(["Season",names[a],names[b]],span.slice().reverse().map(y=>[y,...[a,b].map(side=>{
        const t=trends.find(x=>x.host===side&&x.year===y);
        return t?.baseline?fmt.format(t.baseline)+" ("+t.n+")":"—";
      })])));
      root.append(base);
    }catch(e){root.textContent="Matchup unavailable. Close and retry.";console.error(e)}
  }
  panel.ontoggle=()=>{view(panel.open);if(panel.open)draw();else{ticket++;sync()}};
  for(const input of [preset,left,right,start,end,postseason])input.onchange=()=>{
    if(input===preset&&!preset.value){
      left.value=right.value="";
      left.focus();
      track("game_analysis",{view:"custom_pair"});
    }
    if(input===preset&&preset.value)[left.value,right.value]=preset.value.split("-");
    if(input===start&&+start.value>+end.value)end.value=start.value;
    if(input===end&&+end.value<+start.value)start.value=end.value;
    story=null;draw();
  };
  copy.onclick=async()=>{
    track("game_analysis",{view:"share_matchup"});
    try{await navigator.clipboard.writeText(link.href);copy.textContent="Copied"}catch{window.prompt("Copy link",link.href)}
  };
  if(pair||initial.get("view")==="rivalries"){view(true);panel.open=true}else view(false);
}
