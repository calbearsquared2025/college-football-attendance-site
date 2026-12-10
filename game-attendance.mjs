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
    const total=points.reduce((sum,p)=>sum+p[3],0);
    return points.map(([week,date,opponent,attendance,source])=>{
      const baseline=points.length>=5?(total-attendance)/(points.length-1):null;
      const delta=baseline>0?attendance-baseline:null;
      return {week,date,opponent,attendance,source,school:host.school_name,schoolId:String(s.school_id),conference:host.conference_2026,baseline,delta,relative:delta==null?null:delta/baseline};
    });
  });
}
export function summarize(games){
  const total=games.reduce((s,g)=>s+g.attendance,0);
  const relative=mean(games.filter(g=>g.relative!=null).map(g=>g.relative));
  return {count:games.length,total,average:games.length?total/games.length:null,relative};
}
export function rankGames(games,mode){
  const ranked=games.filter(g=>mode==="absolute"||g.relative!=null);
  const value=g=>mode==="absolute"?g.attendance:mode==="below"?-g.relative:g.relative;
  return ranked.sort((a,b)=>value(b)-value(a)||a.date.localeCompare(b.date)||a.school.localeCompare(b.school)||a.opponent.localeCompare(b.opponent));
}
export function rankVisitors(games){
  const groups=new Map();
  for(const g of games){
    if(g.delta==null||!g.opponent)continue;
    const key=g.opponent.trim().toLowerCase();
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(g);
  }
  return [...groups.values()].filter(a=>a.length>=4).map(a=>({name:a[0].opponent,count:a.length,delta:mean(a.map(g=>g.delta))})).sort((a,b)=>b.delta-a.delta||a.name.localeCompare(b.name));
}
function element(tag,text,className){const el=document.createElement(tag);if(text!=null)el.textContent=text;if(className)el.className=className;return el}
function sourceLink(g){try{const url=new URL(g.source);if(!["https:","http:"].includes(url.protocol))throw Error();const link=element("a",fmt.format(g.attendance));link.href=url.href;link.target="_blank";link.rel="noopener noreferrer";link.setAttribute("aria-label",fmt.format(g.attendance)+" reported attendance; original source");return link}catch{return element("span",fmt.format(g.attendance))}}
function color(n){return n>0?"game-positive":n<0?"game-negative":""}
function dateLabel(date){const parsed=new Date(date+"T12:00:00Z");return Number.isFinite(+parsed)?parsed.toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"}):date}
async function boot(){
  const $=id=>document.getElementById(id);
  const status=$("game-status"),dash=$("game-dashboard"),week=$("game-week"),conf=$("game-conference"),rank=$("game-rank");
  try{
    const response=await fetch("./data/summary.json");
    if(!response.ok)throw Error("Attendance data unavailable");
    const summary=await response.json(),games=prepareGames(summary);
    if(!games.length)throw Error("No game attendance available");
    const weeks=[...new Set(games.map(g=>g.week))].sort((a,b)=>a-b);
    const option=(value,label)=>new Option(label,value);
    week.replaceChildren(option("all","All weeks"),...weeks.map(w=>option(String(w),"Week "+w)));
    conf.replaceChildren(option("all","All FBS"),...[...new Set(games.map(g=>g.conference).filter(Boolean))].sort().map(c=>option(c,c)));
    const through=summary.freshness?.data_through?.slice(0,10);
    status.textContent="2026 figures provisional pending NCAA annual report"+(through?"; data through "+dateLabel(through)+", 2026.":".");
    dash.hidden=false;
    let metric="absolute",page=0;
    const size=10;
    const scoped=()=>games.filter(g=>conf.value==="all"||g.conference===conf.value);
    const scopeName=()=>conf.value==="all"?"All FBS":conf.value;
    const selected=()=>scoped().filter(g=>week.value==="all"||g.week===Number(week.value));
    function chart(){
      const root=$("weekly-chart");
      root.style.setProperty("--weeks",weeks.length);
      const data=weeks.map(w=>({w,...summarize(scoped().filter(g=>g.week===w))}));
      const max=Math.max(1e-9,...data.map(d=>Math.abs(metric==="relative"?(d.relative??0):(d.average??0))));
      root.replaceChildren(...data.map(d=>{
        const val=metric==="relative"?d.relative:d.average;
        const btn=element("button",null,"game-week");btn.type="button";
        btn.setAttribute("aria-pressed",String(week.value===String(d.w)));
        const detail=val==null?"No data":metric==="relative"?pct(val):fmt.format(val);
        btn.setAttribute("aria-label","Week "+d.w+": "+detail+"; "+d.count+" games");btn.title=btn.getAttribute("aria-label");
        const track=element("span",null,"game-week-track"+(metric==="relative"?" relative":""));
        if(val!=null){
          const bar=element("span",null,"game-week-bar"+(metric==="relative"?(val<0?" negative":" positive"):""));
          bar.style.height=(Math.abs(val)/max*(metric==="relative"?50:100))+"%";
          if(metric==="relative"&&val<0)bar.style.top="50%";else bar.style.bottom=metric==="relative"?"50%":"0";
          track.append(bar);
        }
        btn.append(element("span",val==null?"—":metric==="relative"?signed(val*100,0)+"%":(val/1000).toFixed(1)+"k","game-week-value"),track,element("span",String(d.w)));
        btn.addEventListener("click",()=>{week.value=week.value===String(d.w)?"all":String(d.w);page=0;render();root.querySelectorAll("button")[weeks.indexOf(d.w)]?.focus()});
        return btn;
      }));
      $("weekly-context").textContent=scopeName()+" · 2026";
      $("weekly-note").textContent=metric==="relative"?"Mean percentage difference from each host's other reported home games. Select a week to filter rankings.":"Average reported attendance per game. Select a week to filter rankings.";
    }
    function ranking(){
      const data=selected(),s=summarize(data);
      $("game-count").textContent=fmt.format(s.count);
      $("game-average").textContent=s.average==null?"—":fmt.format(s.average);
      $("game-total").textContent=fmt.format(s.total);
      const ranked=rankGames(data,rank.value);
      const pages=Math.max(1,Math.ceil(ranked.length/size));page=Math.min(page,pages-1);
      $("ranking-context").textContent=scopeName()+" · "+(week.value==="all"?"All weeks":"Week "+week.value)+" · "+ranked.length+" eligible games";
      const body=$("game-rows");
      body.replaceChildren(...ranked.slice(page*size,(page+1)*size).map(g=>{
        const row=element("tr"),match=element("td"),att=element("td"),rel=element("td",pct(g.relative),color(g.relative));
        match.append(element("span",g.school+" vs. "+g.opponent,"game-matchup"),element("span",dateLabel(g.date),"game-date"));
        att.append(sourceLink(g));row.append(match,att,rel);return row;
      }));
      if(!ranked.length){const tr=element("tr"),td=element("td","No eligible games.");td.colSpan=3;tr.append(td);body.append(tr)}
      $("game-page").textContent=ranked.length?(page*size+1)+"–"+Math.min((page+1)*size,ranked.length)+" of "+ranked.length:"0 games";
      $("game-prev").disabled=page===0;$("game-next").disabled=page>=pages-1;
    }
    function visitors(){
      const data=rankVisitors(scoped()),body=$("visitor-rows");
      $("visitor-context").textContent=scopeName()+" hosts · All weeks · Minimum four eligible visits";
      body.replaceChildren(...data.slice(0,10).map(g=>{const row=element("tr");row.append(element("td",g.name),element("td",String(g.count)),element("td",signed(g.delta,0),color(g.delta)));return row}));
      if(!data.length){const row=element("tr"),td=element("td","No visiting teams meet the minimum.");td.colSpan=3;row.append(td);body.append(row)}
    }
    function render(){chart();ranking();visitors()}
    week.addEventListener("change",()=>{page=0;render()});
    conf.addEventListener("change",()=>{page=0;render()});
    rank.addEventListener("change",()=>{page=0;ranking()});
    $("game-prev").addEventListener("click",()=>{page--;ranking()});
    $("game-next").addEventListener("click",()=>{page++;ranking()});
    document.querySelectorAll("[data-chart]").forEach(b=>b.addEventListener("click",()=>{metric=b.dataset.chart;document.querySelectorAll("[data-chart]").forEach(x=>{x.classList.toggle("active",x===b);x.setAttribute("aria-pressed",String(x===b))});chart()}));
    render();
  }catch(error){status.textContent="Game attendance is temporarily unavailable. Please reload or return to the Attendance Explorer.";dash.hidden=true;console.error(error)}
}
if(typeof document!=="undefined")boot();
