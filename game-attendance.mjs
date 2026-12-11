// Calculations use only the approved public display series; no additional data.
const fmt = new Intl.NumberFormat("en-US",{maximumFractionDigits:0});
const signed = (n,digits=1) => n == null ? "—" : (n>0?"+":n<0?"−":"")+Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits});
const pct = n => n == null?"—":signed(n*100)+"%";
const mean = a => a.length ? a.reduce((s,x)=>s+x,0)/a.length : null;
export function prepareGames(summary){
  const schools=new Map((summary.cohort||[]).map(s=>[String(s.school_id),s]));
  return (summary.games_2026?.schools||[]).flatMap(s=>{
    const host=schools.get(String(s.school_id));
    if(!host)return [];
    const points=(s.points||[]).filter(p=>Number.isInteger(p[0])&&p[0]>=0&&typeof p[1]==="string"&&Number.isFinite(p[3])&&p[3]>0);
    points.sort((a,b)=>a[1].localeCompare(b[1])||a[0]-b[0]);
    const total=points.reduce((sum,p)=>sum+p[3],0);
    return points.map(([week,date,opponent,attendance,source],i)=>{
      const baseline=points.length>=5?(total-attendance)/(points.length-1):null;
      const delta=baseline>0?attendance-baseline:null;
      return {week,date,opponent,attendance,source,school:host.school_name,schoolId:String(s.school_id),conference:host.conference_2026,day:new Date(date+"T12:00:00Z").getUTCDay(),month:date.slice(0,7),homeNo:i+1,baseline,delta,relative:delta==null?null:delta/baseline};
    });
  });
}
export function summarize(games){
  const total=games.reduce((s,g)=>s+g.attendance,0);
  const relative=mean(games.filter(g=>g.relative!=null).map(g=>g.relative));
  return {count:games.length,total,average:games.length?total/games.length:null,relative};
}
export const FILTER_KEYS=["week","conference","host","visitor","day","month","homeNo","min","max"];
export const EMPTY_FILTERS=Object.freeze(Object.fromEntries(FILTER_KEYS.map(k=>[k,["min","max"].includes(k)?"":"all"])));
export const GROUPS=["week","day","conference","month","homeNo","distribution"];
export const RANKS=["absolute","lowest","above","below","extra","fewer","name","nameDesc"];
export function filterGames(games,filters={},omit=[]){
  const f={...EMPTY_FILTERS,...filters}, skip=new Set(omit);
  const matches=(key,value)=>skip.has(key)||f[key]==="all"||String(value)===String(f[key]);
  return games.filter(g=>matches("week",g.week)&&matches("conference",g.conference)&&matches("host",g.schoolId)&&matches("visitor",g.opponent)&&matches("day",g.day)&&matches("month",g.month)&&matches("homeNo",g.homeNo)&&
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
function dateLabel(date){const parsed=new Date(date+"T12:00:00Z");return Number.isFinite(+parsed)?parsed.toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"}):date}
const DAY_NAMES=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const CONFERENCE_SHORT={"American Athletic":"American","American":"American","Conference USA":"CUSA","Mid-American":"MAC","Mountain West":"MW","Sun Belt":"Sun Belt","FBS Independents":"Ind.","Independent":"Ind."};
const GROUP_NAMES={week:"week",day:"day of week",conference:"conference",month:"month",homeNo:"home-game number",distribution:"crowd size"};
async function boot(){
  const $=id=>document.getElementById(id);
  const status=$("game-status"),dash=$("game-dashboard"),rank=$("game-rank"),group=$("game-group");
  try{
    const response=await fetch("./data/summary.json");
    if(!response.ok)throw Error("Attendance data unavailable");
    const summary=await response.json(),games=prepareGames(summary);
    if(!games.length)throw Error("No game attendance available");
    const distinct=(key,sort=(a,b)=>String(a).localeCompare(String(b)))=>[...new Set(games.map(g=>g[key]).filter(v=>v!=null&&v!==""))].sort(sort);
    const numeric=(a,b)=>Number(a)-Number(b);
    const hosts=new Map(games.map(g=>[g.schoolId,g.school]));
    const values={week:distinct("week",numeric),conference:distinct("conference"),host:[...hosts.keys()].sort((a,b)=>hosts.get(a).localeCompare(hosts.get(b))),visitor:distinct("opponent"),day:distinct("day",(a,b)=>(a+6)%7-(b+6)%7),month:distinct("month"),homeNo:distinct("homeNo",numeric)};
    const labels={week:v=>"Week "+v,conference:v=>v,host:v=>hosts.get(v),visitor:v=>v,day:v=>DAY_NAMES[v],month:v=>new Date(v+"-15T12:00:00Z").toLocaleDateString("en-US",{month:"long",timeZone:"UTC"}),homeNo:v=>"Home game "+v};
    const ids={week:"game-week",conference:"game-conference",host:"game-host",visitor:"game-visitor",day:"game-day",month:"game-month",homeNo:"game-homeNo",min:"game-min",max:"game-max"};
    const allLabels={week:"All weeks",conference:"All FBS",host:"All home teams",visitor:"All visiting teams",day:"All days",month:"All months",homeNo:"All home games"};
    for(const key of Object.keys(values)){
      $(ids[key]).replaceChildren(new Option(allLabels[key],"all"),...values[key].map(v=>new Option(labels[key](v),String(v))));
    }
    const through=summary.freshness?.data_through?.slice(0,10);
    status.textContent="2026 provisional"+(through?" · Data through "+dateLabel(through):"")+" · NCAA report pending";
    let page=0,visitorPage=0,metric="absolute",visitorSort="delta",visitorDirection="desc",state={...EMPTY_FILTERS};
    const size=10,allowed=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.map(String)]));
    const params=new URLSearchParams(location.search);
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
      for(const k of FILTER_KEYS){url.searchParams.delete(k);if(state[k]!==EMPTY_FILTERS[k])url.searchParams.set(k,state[k])}
      for(const [k,v,def] of [["group",group.value,"week"],["rank",rank.value,"absolute"],["metric",metric,"absolute"],["visitorSort",visitorSort,"delta"],["visitorDirection",visitorDirection,"desc"]]){url.searchParams.delete(k);if(v!==def)url.searchParams.set(k,v)}
      history.replaceState(null,"",url);
    }
    function setFilters(patch){
      state={...state,...patch};
      if(state.min!==""&&state.max!==""&&Number(state.min)>Number(state.max)){state.min="";state.max=""}
      page=0;visitorPage=0;render();
    }
    function teamButton(name,key,value){
      const button=element("button",name,"game-team-link");button.type="button";button.dataset.filterKey=key;button.dataset.filterValue=value;button.setAttribute("aria-label","Filter "+(key==="host"?"home team ":"visiting team ")+name);button.setAttribute("aria-pressed",String(state[key]===value));
      button.addEventListener("click",()=>{setFilters({[key]:state[key]===value?"all":value});$("game-chips").querySelector("button")?.focus()});return button;
    }
    function syncControls(){
      for(const k of FILTER_KEYS)$(ids[k]).value=state[k];
      const active=activeKeys(),extras=active.filter(k=>!["week","conference","host","visitor"].includes(k));
      $("game-more-count").textContent=extras.length?"("+extras.length+")":"";
      $("game-reset").disabled=!active.length;
      const chips=$("game-chips");chips.hidden=!active.length;chips.replaceChildren();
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
        values[key].map(v=>({key:String(v),label:key==="week"||key==="homeNo"?String(v):key==="conference"?(CONFERENCE_SHORT[v]||v):labels[key](v).slice(0,3),full:labels[key](v),...summarize(pool.filter(g=>String(g[key])===String(v)))}));
      const schoolSelected=state.host!=="all"||state.visitor!=="all";
      const actual=schoolSelected&&data.some(d=>d.count>0)&&data.every(d=>d.count<=1);
      const relative=!distribution&&metric==="relative",getVal=d=>distribution?d.count:relative?d.relative:d.average;
      const team=state.host!=="all"?hosts.get(state.host):state.visitor!=="all"?state.visitor:null;
      const teamRole=state.host!=="all"?"home":"away";
      const seasonPool=state.host!=="all"?games.filter(g=>g.schoolId===state.host):state.visitor!=="all"?games.filter(g=>g.opponent===state.visitor):[];
      const reference=!relative&&!distribution&&schoolSelected?summarize(seasonPool).average:null;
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
      refKey.textContent=reference==null?"":(teamRole==="home"?"Season home average: ":"Season away average (reported FBS hosts): ")+fmt.format(reference);
      const chosen=d=>distribution?state.min===String(d.range.min)&&state.max===String(d.range.max):state[key]===d.key;
      root.replaceChildren(...data.map(d=>{
        const val=getVal(d),btn=element("button",null,"game-week");btn.type="button";
        btn.dataset.groupValue=d.key;
        btn.setAttribute("aria-pressed",String(chosen(d)));
        const detail=val==null?"No data":relative?pct(val):fmt.format(val);
        btn.setAttribute("aria-label",d.full+": "+detail+(distribution?" games":"; "+d.count+" games"));btn.title=btn.getAttribute("aria-label");
        const track=element("span",null,"game-week-track"+(relative?" relative":""));
        for(const tick of scale.ticks){const line=element("span",null,"game-gridline"+(tick===0?" zero":""));line.style.top=pos(tick)+"%";track.append(line)}
        if(val!=null&&val!==0){const bar=element("span",null,"game-week-bar"+(relative?(val<0?" negative":" positive"):""));bar.style.height=(Math.abs(val)/max*(relative?50:100))+"%";if(relative&&val<0)bar.style.top="50%";else bar.style.bottom=relative?"50%":"0";track.append(bar)}
        if(reference!=null){const line=element("span",null,"game-reference-line");line.style.top=pos(reference)+"%";track.append(line)}
        btn.append(element("span",val==null?"—":distribution?fmt.format(val):relative?signed(val*100,0)+"%":(val/1000).toFixed(1)+"k","game-week-value"),track,element("span",d.label,"game-week-label"));
        btn.addEventListener("click",()=>{const was=chosen(d);setFilters(distribution?{min:was?"":String(d.range.min),max:was?"":String(d.range.max)}:{[key]:was?"all":d.key});[...root.querySelectorAll("button")].find(b=>b.dataset.groupValue===d.key)?.focus()});return btn;
      }));
      $("weekly-context").textContent=describe(omit)+" · 2026";
      const hit=data.find(chosen);
      $("weekly-note").textContent=(distribution?"Number of games by 10,000-person attendance band.":relative?(actual?"Game attendance relative to the host’s other home games.":"Mean percentage difference from hosts’ other home games."):(actual?"Reported attendance at each game.":"Average reported attendance per game."))+(hit?" Selected: "+hit.full+" · "+hit.count+" games"+(!distribution&&getVal(hit)!=null?" · "+(relative?pct(getVal(hit)):fmt.format(getVal(hit))):"")+".":" Select a bar to filter games.");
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
      const ranked=rankGames(data,rank.value),absoluteDelta=["extra","fewer"].includes(rank.value);
      page=pagination("game",ranked.length,page);
      $("ranking-context").textContent=describe()+" · "+ranked.length+" eligible games";
      const body=$("game-rows");
      body.replaceChildren(...ranked.slice(page*size,(page+1)*size).map(g=>{
        const row=element("tr"),match=element("td"),att=element("td"),rel=element("td",absoluteDelta?signed(g.delta,0):pct(g.relative),color(g.relative)),line=element("span",null,"game-matchup");
        line.append(teamButton(g.school,"host",g.schoolId),document.createTextNode(" vs. "),teamButton(g.opponent,"visitor",g.opponent));
        match.append(line,element("span",dateLabel(g.date),"game-date"));att.append(sourceLink(g));row.append(match,att,rel);return row;
      }));
      if(!ranked.length)emptyRow(body,"No eligible games. Try clearing a filter.",3);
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
        $("visitor-title").textContent=state.visitor+" — Away attendance impact";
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
      $("visitor-context").textContent=describe(["visitor"])+" · Minimum four eligible visits";
      visitorPage=pagination("visitor",data.length,visitorPage);
      body.replaceChildren(...data.slice(visitorPage*size,(visitorPage+1)*size).map(g=>{const row=element("tr"),name=element("td");name.append(teamButton(g.name,"visitor",g.name));row.append(name,element("td",String(g.count)),element("td",signed(g.delta,0),color(g.delta)),element("td",pct(g.relative),color(g.relative)));return row}));
      if(!data.length)emptyRow(body,"No visiting teams have four eligible games with these filters.",4);
      sortIndicators();
    }
    function render(){syncControls();chart();ranking();visitors()}
    for(const key of Object.keys(values))$(ids[key]).addEventListener("change",e=>setFilters({[key]:e.target.value}));
    for(const key of ["min","max"])$(ids[key]).addEventListener("change",()=>{
      const a=$("game-min").value,b=$("game-max").value;
      if((a!==""&&(!/^\d{1,6}$/.test(a)))||(b!==""&&(!/^\d{1,6}$/.test(b)))||(a!==""&&b!==""&&Number(a)>Number(b))){$("game-range-error").hidden=false;return}
      setFilters({min:a===""?"":String(Number(a)),max:b===""?"":String(Number(b))});
    });
    $("game-reset").addEventListener("click",()=>setFilters({...EMPTY_FILTERS}));
    $("game-share").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(location.href);$("game-share-status").textContent="Link copied";$("game-share").textContent="Copied";setTimeout(()=>$("game-share").textContent="Copy link",1600)}catch{$("game-share-status").textContent="Copy the address from your browser to share these filters.";window.prompt("Copy this link",location.href)}});
    group.addEventListener("change",()=>{chart();syncURL()});
    rank.addEventListener("change",()=>{page=0;ranking();syncURL()});
    $("game-prev").addEventListener("click",()=>{page--;ranking()});$("game-next").addEventListener("click",()=>{page++;ranking()});
    $("visitor-prev").addEventListener("click",()=>{visitorPage--;visitors()});$("visitor-next").addEventListener("click",()=>{visitorPage++;visitors()});
    document.querySelectorAll("[data-chart]").forEach(b=>b.addEventListener("click",()=>{metric=b.dataset.chart;syncControls();chart()}));
    document.querySelectorAll("[data-game-sort]").forEach(b=>b.addEventListener("click",()=>{const pair={name:["name","nameDesc"],attendance:["absolute","lowest"],relative:["above","below"]}[b.dataset.gameSort];rank.value=rank.value===pair[0]?pair[1]:pair[0];page=0;ranking();syncURL()}));
    document.querySelectorAll("[data-visitor-sort]").forEach(b=>b.addEventListener("click",()=>{const k=b.dataset.visitorSort;visitorDirection=visitorSort===k?(visitorDirection==="asc"?"desc":"asc"):k==="name"?"asc":"desc";visitorSort=k;visitorPage=0;visitors();syncURL()}));
    dash.hidden=false;
    render();
  }catch(error){status.textContent="Game attendance is temporarily unavailable. Please reload or return to the Attendance Explorer.";dash.hidden=true;console.error(error)}
}
if(typeof document!=="undefined")boot();
