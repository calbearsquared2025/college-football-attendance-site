import {discoveries,pickDiscovery,crowdProfile,premiums,yearList} from "./editorial.mjs?v=976cb99e0e70";
// Only the requested historical view loads the independent game archive.
const CURRENT=2026;
const YEARS=[2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015, 2014, 2013, 2012, 2008];
let archive;
async function loadArchive(){
  return archive??=await fetch("./data/games.json?v=4357c0c6c353").then(r=>r.json());
}
let track=()=>{};
if(typeof document!=="undefined")import("./analytics.mjs?v=263dacc908df").then(m=>track=m.track).catch(()=>{});

export function prepareHistory(year,record){
  return record.schools.flatMap(([id,name,conference,points])=>{
    const total=points.reduce((s,p)=>s+p[3],0);
    return points.map(([week,date,opponent,attendance,ref,same,homeNo])=>{
      const restricted=year===2020||(year===2021&&id==="62");
      const baseline=!restricted&&points.length>=5?(total-attendance)/(points.length-1):null;
      const delta=baseline>0?attendance-baseline:null;
      const source=ref<0?record.sources[-ref-1]:"https://stats.ncaa.org/contests/"+ref+"/box_score";
      return {season:year,week,date,opponent,attendance,source,school:name,schoolId:id,conference,
        kind:same?"Same conference":"Other opponent",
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
export function prepareGames(summary){
  const schools=new Map((summary.cohort||[]).map(s=>[String(s.school_id),s]));
  const leagues=new Map([...schools.values()].map(s=>[s.school_name,s.conference_2026]));
  return (summary.games_2026?.schools||[]).flatMap(s=>{
    const host=schools.get(String(s.school_id));
    if(!host)return [];
    const points=(s.points||[]).filter(p=>Number.isInteger(p[0])&&p[0]>=0&&typeof p[1]==="string"&&Number.isFinite(p[3])&&p[3]>0);
    points.sort((a,b)=>a[1].localeCompare(b[1])||a[0]-b[0]);
    const total=points.reduce((sum,p)=>sum+p[3],0);
    return points.map(([week,date,opponent,attendance,source],i)=>{
      const baseline=points.length>=5?(total-attendance)/(points.length-1):null;
      const delta=baseline>0?attendance-baseline:null;
      return {season:CURRENT,kind:leagues.get(opponent)===host.conference_2026&&!host.conference_2026.includes("Independent")?"Same conference":"Other opponent",week,date,opponent,attendance,source,school:host.school_name,schoolId:String(s.school_id),conference:host.conference_2026,day:new Date(date+"T12:00:00Z").getUTCDay(),month:date.slice(5,7),homeNo:i+1,baseline,delta,relative:delta==null?null:delta/baseline};
    });
  });
}
export function summarize(games){
  const total=games.reduce((s,g)=>s+g.attendance,0);
  const relative=mean(games.filter(g=>g.relative!=null).map(g=>g.relative));
  return {comparable:games.filter(g=>g.relative!=null).length,count:games.length,total,average:games.length?total/games.length:null,relative};
}
export const FILTER_KEYS=["season","kind","week","conference","host","visitor","day","month","homeNo","min","max"];
export const EMPTY_FILTERS=Object.freeze(Object.fromEntries(FILTER_KEYS.map(k=>[k,["min","max"].includes(k)?"":"all"])));
export const GROUPS=["season","kind","week","day","conference","month","homeNo","distribution"];
export const RANKS=["absolute","lowest","above","below","extra","fewer","name","nameDesc"];
export function filterGames(games,filters={},omit=[]){
  const f={...EMPTY_FILTERS,...filters}, skip=new Set(omit);
  const matches=(key,value)=>skip.has(key)||f[key]==="all"||String(value)===String(f[key]);
  return games.filter(g=>matches("season",g.season)&&matches("kind",g.kind)&&matches("week",g.week)&&matches("conference",g.conference)&&matches("host",g.schoolId)&&matches("visitor",g.opponent)&&matches("day",g.day)&&matches("month",g.month)&&matches("homeNo",g.homeNo)&&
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
    const start=years.includes(+params.get("from"))?+params.get("from"):CURRENT;
    const end=years.includes(+params.get("to"))&&+params.get("to")>=start?+params.get("to"):start;
    const span=start===end?String(start):start===2008?(end===2012?"2008, 2012":"2008, 2012–"+end):start+"–"+end;
    const selected=years.filter(y=>y>=start&&y<=end);
    if(start!==CURRENT&&!archive){
      status.textContent="Loading historical games…";
      await loadArchive();
    }
    const raw=selected.flatMap(y=>y===CURRENT?prepareGames(summary):prepareHistory(y,archive[y]));
    const sample=params.has("sample");
    const games=sample?raw.filter(g=>g.relative!=null):raw;
    const expected=selected.reduce((n,y)=>n+(y===CURRENT?summary.games_2026.schools.reduce((sum,s)=>sum+s.points.length,0):archive[y].eligible),0);
    for(const [id,value] of [["game-start",start],["game-end",end]]){
      const input=$(id);
      input.replaceChildren(...years.map(y=>new Option(y,y)));
      input.value=String(value);
      input.onchange=()=>{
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
    const through=summary.freshness?.data_through?.slice(0,10);
    status.textContent=span+" · "+fmt.format(games.length)+(sample?" comparable":expected>games.length?" of "+fmt.format(expected):"")+" home games reported"+(end===CURRENT&&through?" · Through "+dateLabel(through):"")+(start<=2020&&end>=2020?" · 2020 crowds were restricted":"");
    let page=0,visitorPage=0,metric="absolute",visitorSort="delta",visitorDirection="desc",state={...EMPTY_FILTERS};
    const size=10,allowed=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.map(String)]));

    state=readSelection(params,allowed);
    group.value=GROUPS.includes(params.get("group"))?params.get("group"):"week";
    rank.value=RANKS.includes(params.get("rank"))?params.get("rank"):"absolute";
    metric=params.get("metric")==="relative"?"relative":"absolute";
    visitorSort=["name","count","delta","relative"].includes(params.get("visitorSort"))?params.get("visitorSort"):"delta";
    visitorDirection=params.get("visitorDirection")==="asc"?"asc":"desc";
    const filterLabel=(k,v)=>k==="host"?"Host: "+labels.host(v):k==="visitor"?"Visitor: "+v:k==="homeNo"?"Home game "+v:labels[k]?.(v)??v;
    const activeKeys=()=>FILTER_KEYS.filter(k=>state[k]!==EMPTY_FILTERS[k]);
    const rangeLabel=()=>state.min!==""&&state.max!==""?fmt.format(+state.min)+"–"+fmt.format(+state.max):state.min!==""?fmt.format(+state.min)+"+":state.max!==""?"Up to "+fmt.format(+state.max):"";
    function syncURL(){
      const url=new URL(location.href);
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
      const active=activeKeys(),extras=active.filter(k=>!["week","conference","host","visitor","season"].includes(k));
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
      const baseGames=filterGames(games,{season:state.season});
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
      $("ranking-context").textContent=describe()+" · "+fmt.format(ranked.length)+(ranked.length===1?" eligible game":" eligible games")+(ranked.length>1?" · Std. deviation "+fmt.format(spread(ranked)):"");
      const body=$("game-rows");
      body.replaceChildren(...ranked.slice(page*size,(page+1)*size).map(g=>{
        const row=element("tr"),match=element("td"),att=element("td"),rel=element("td",absoluteDelta?signed(g.delta,0):pct(g.relative),color(g.relative)),line=element("span",null,"game-matchup");
        line.append(teamButton(g.school,"host",g.schoolId),document.createTextNode(" vs. "),teamButton(g.opponent,"visitor",g.opponent));
        match.append(line,element("span",dateLabel(g.date),"game-date"));att.append(sourceLink(g));row.append(match,att,rel);return row;
      }));
      if(!ranked.length)emptyRow(body,data.length?"No host baseline for these games. Rank by crowd size.":state.host==="2229"&&start===2021&&end===2021?"FIU did not report usable home attendance in 2021.":"No reported games match. Try a different season or clear filters.",3);
      const relHeader=document.querySelector('[data-game-sort="relative"]');relHeader.textContent=absoluteDelta?"Δ fans":"vs. usual";
      sortIndicators();
    }
    function visitors(){
      const section=$("game-visitors"),single=$("visitor-single"),comparison=$("visitor-comparison");
      // A single host is already fully represented by the game rankings.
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
        single.hidden=false;comparison.hidden=true;
        const delta=mean(eligible.map(g=>g.delta)),relative=mean(eligible.map(g=>g.relative));
        single.replaceChildren(...[[signed(delta,0),"Spectators / game",delta],[pct(relative),"vs. hosts’ usual crowds",relative]].map(([value,label,n])=>{const cell=element("div");cell.append(element("strong",value,color(n)),element("span",label,"game-muted"));return cell}));
        return;
      }
      single.hidden=true;comparison.hidden=false;
      $("visitor-title").textContent="Visiting team drawing power";
      const pool=filterGames(games,state,["visitor"]),data=rankVisitors(pool,visitorSort,visitorDirection),body=$("visitor-rows");
      section.hidden=!data.length;
      section.parentElement.classList.toggle("game-columns-single",!data.length);
      if(!data.length)return;
      $("visitor-context").textContent=describe(["visitor"])+" · At least four eligible visits";
      visitorPage=pagination("visitor",data.length,visitorPage);
      body.replaceChildren(...data.slice(visitorPage*size,(visitorPage+1)*size).map(g=>{const row=element("tr"),name=element("td");name.append(teamButton(g.name,"visitor",g.name));row.append(name,element("td",String(g.count)),element("td",signed(g.delta,0),color(g.delta)),element("td",pct(g.relative),color(g.relative)));return row}));
      if(!data.length)emptyRow(body,"No visiting teams have four eligible games with these filters.",4);
      sortIndicators();
    }
    function render(){syncControls();chart();ranking();visitors()}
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
      ...Object.fromEntries(["host","visitor","conference"].filter(k=>state[k]!=="all").map(k=>[k,state[k]]))}),params);
    dash.hidden=false;
    render();
  }catch(error){status.textContent="Game attendance is temporarily unavailable. Please reload or return to the Attendance Explorer.";dash.hidden=true;console.error(error)}
}
  await show(new URLSearchParams(location.search));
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
    toggle.textContent="Discover a game stat";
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
    toggle.textContent="Close discovery";
    const body=element("div","Looking for a pattern…"),actions=element("div",null,"fact-actions");
    body.setAttribute("role","status");
    box.replaceChildren(body,actions);
    try{
      if(years.some(y=>y!==CURRENT))await loadArchive();
      if(ticket!==sequence)return;
      const games=years.flatMap(y=>y===CURRENT?prepareGames(summary):prepareHistory(y,archive[y]));
      const pool=discoveries(games,filters,CURRENT,summary.freshness?.data_through?.slice(0,10));
      const shared=restore&&pool.find(x=>x.category===params.get("fact"));
      if(!pool.length||restore&&!shared){
        body.textContent=restore?"This finding no longer qualifies. The games below reflect the latest data.":"No strong pattern for these teams and seasons. Try a wider selection.";
        if(!historyMode)actions.append(action("Search all completed seasons",()=>open(true)));
        return;
      }
      function display(item){
        const metrics={category:item.category,surface};
        const changed=restore&&params.get("rev")!==revision(item.text);
        body.textContent=(changed?"Updated since sharing. ":"")+item.text;
        const url=new URL("./game-attendance.html",location.href);
        url.search=discoveryQuery(item,from,to);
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
        if(!historyMode&&pool.length<3)actions.append(action("All completed seasons",()=>open(true)));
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
  toggle.onclick=()=>box.hidden?open():close();
  if(params?.has("fact")){
    const u=new URL(location.href);
    for(const k of ["fact","rev"])u.searchParams.set(k,params.get(k)||"");
    history.replaceState(null,"",u);
    open(false,true);
  }
  return close;
}
