const fmt = new Intl.NumberFormat("en-US");
const n = x => Number.isFinite(x) ? fmt.format(Math.round(x)) : "—";
const signed = x => Number.isFinite(x) ? (x>0?"+":x<0?"−":"")+Math.abs(x).toFixed(1)+"%" : "—";
const pct = x => Number.isFinite(x) ? Math.round(x*100)+"%" : "—";
const sum = a => a.reduce((s,g)=>s+(g.attendance||0),0);
const reported = a => a.filter(g=>g.completed && Number.isFinite(g.attendance));
const average = a => a.length ? sum(a)/a.length : null;
const validSource = u => typeof u === "string" && /^https:\/\//.test(u);
export function validateData(data) {
  if(data.schema_version!==1 || !Array.isArray(data.games) || !data.games.length) throw new Error("Invalid postseason dataset");
  const keys=new Set();
  for(const g of data.games){
    if(!g.key || keys.has(g.key) || !Number.isInteger(g.season) || !Array.isArray(g.teams) || g.teams.length!==2 || !g.bowl_id || !g.bowl || !/^\d{4}-\d{2}-\d{2}$/.test(g.date) || !validSource(g.source) || (g.attendance!==null && (!g.completed || !Number.isInteger(g.attendance) || g.attendance<0)) || (g.capacity!==null && (!(g.capacity>0)||!validSource(g.capacity_source)))) throw new Error("Invalid or duplicate postseason game: "+g.key);
    keys.add(g.key);
  }
  return data;
}
export function matchGame(game,baseline) {
  if(!game.completed || game.attendance===null || game.bowl_id==="cfp-first-round") return null;
  const candidates=baseline.filter(g=>g.bowl_id===game.bowl_id);
  if(candidates.length!==1 || !candidates[0].completed || candidates[0].attendance===null || candidates[0].stage!==game.stage || candidates[0].attendance<=0) return null;
  const previous=candidates[0];
  return {previous,delta:(game.attendance/previous.attendance-1)*100};
}
export function matchedSummary(current, baseline){
  const eligible=current.filter(g=>current.filter(h=>h.bowl_id===g.bowl_id).length===1);
  const pairs=eligible.map(g=>({g,m:matchGame(g,baseline)})).filter(x=>x.m);
  const prior=pairs.reduce((s,x)=>s+x.m.previous.attendance,0), total=pairs.reduce((s,x)=>s+x.g.attendance,0);
  return {count:pairs.length,prior,total,change:prior?(total/prior-1)*100:null};
}
export function filterGames(games,season,type,query=""){
  const q=query.toLowerCase().trim();
  return games.filter(g=>g.season===season && (type==="all" || (type==="cfp")===Boolean(g.stage)) && (!q || [g.bowl,g.bowl_id,g.venue,...g.teams].join(" ").toLowerCase().includes(q)));
}
function node(tag,cl,t){
  const el=document.createElement(tag); if(cl)el.className=cl;if(t!==undefined)el.textContent=t;return el;
}
function link(url,label){
  const a=node("a",null,label);if(validSource(url)){a.href=url;a.target="_blank";a.rel="noopener noreferrer"}return a;
}
function option(el,value,label){const o=node("option",null,label);o.value=value;el.append(o)}
function deltaClass(value){return value>0?"bowl-rise":value<0?"bowl-fall":""}
function metric(parent,label,value,note,cl=""){
  const card=node("div","bowl-metric");card.append(node("span",null,label),node("strong",cl,value),node("span",null,note));parent.append(card)
}
function clear(el){el.replaceChildren()}
export function mount(data){
  validateData(data);
  const games=data.games, seasons=[...new Set(games.map(g=>g.season))].sort((a,b)=>b-a);
  const byId=id=>document.getElementById(id);
  const season=byId("season"),baseline=byId("baseline"),type=byId("type"),search=byId("search"),sort=byId("sort"),bowl=byId("historyBowl");
  const params=new URLSearchParams(location.search);
  for(const y of seasons)option(season,String(y),String(y)+"–"+String(y+1).slice(-2));
  season.value=seasons.includes(Number(params.get("season")))?params.get("season"):String(seasons[0]);
  function setBaseline(preferred){
    clear(baseline);option(baseline,"none","No comparison");
    for(const y of seasons.filter(x=>x<Number(season.value)))option(baseline,String(y),String(y)+"–"+String(y+1).slice(-2));
    baseline.value=[...baseline.options].some(o=>o.value===preferred)?preferred:(baseline.options[1]?.value||"none");
  }
  setBaseline(params.get("compare"));
  if(["all","cfp","traditional"].includes(params.get("type")))type.value=params.get("type");
  if(params.get("q"))search.value=params.get("q");
  const names=new Map(); for(const g of [...games].sort((a,b)=>a.season-b.season))if(g.bowl_id!=="cfp-first-round")names.set(g.bowl_id,g.bowl);
  option(bowl,"all","All postseason by season");option(bowl,"cfp-first-round","CFP first round (combined)");
  for(const [id,label] of [...names].sort((a,b)=>a[1].localeCompare(b[1])))option(bowl,id,label);
  bowl.value=[...bowl.options].some(o=>o.value===params.get("bowl"))?params.get("bowl"):"all";
  function persist(){
    const p=new URLSearchParams();p.set("season",season.value);p.set("compare",baseline.value);
    if(type.value!=="all")p.set("type",type.value);if(search.value.trim())p.set("q",search.value.trim());if(bowl.value!=="all")p.set("bowl",bowl.value);
    history.replaceState(null,"","?"+p.toString());
  }
  function renderHistory(){
    const host=byId("history");clear(host);
    if(bowl.value==="all"||bowl.value==="cfp-first-round"){
      const tbl=node("table","bowl-table");tbl.style.minWidth="600px";const thead=node("thead"), tr=node("tr");
      for(const label of ["Season","Reported / scheduled","Average non-CFP bowl","Average CFP game","Total reported attendance"]){const th=node("th",null,label);th.scope="col";tr.append(th)}thead.append(tr);tbl.append(thead);
      const body=node("tbody");for(const y of seasons){let all=games.filter(g=>g.season===y&&(bowl.value==="all"||g.bowl_id==="cfp-first-round"));let actual=reported(all);const row=node("tr");for(const [i,val] of [String(y)+"–"+String(y+1).slice(-2)+(all.some(g=>!g.completed)?" · In progress":""),actual.length+" / "+all.length,n(average(actual.filter(g=>!g.stage))),n(average(actual.filter(g=>g.stage))),actual.length?n(sum(actual)):"—"].entries())row.append(node("td",i>0?"num":null,val));body.append(row)}tbl.append(body);
      const wrap=node("div","bowl-table-wrap");wrap.append(tbl);host.append(wrap,node("p","bowl-history-note","The current season is incomplete. Season totals and averages describe games played so far, not like-for-like full-season changes."));return;
    }
    const rows=games.filter(g=>g.bowl_id===bowl.value).sort((a,b)=>a.season-b.season||a.date.localeCompare(b.date));
    const max=Math.max(1,...rows.map(g=>g.attendance||0));
    for(const g of rows){
      const bar=node("div","bowl-history-row");bar.append(node("strong",null,String(g.season)));
      const info=node("div",null,g.teams.join(" vs. "));info.append(node("small",null,g.venue+(g.stage?" · CFP "+g.stage.toLowerCase():"")));bar.append(info);
      const track=node("div","bowl-track"),fill=node("div","bowl-fill");fill.style.width=(g.attendance===null?0:g.attendance/max*100)+"%";track.append(fill);track.setAttribute("aria-hidden","true");
      const val=node("div","bowl-history-value",g.attendance===null?(g.completed?"Unreported":"Pending"):n(g.attendance));if(g.capacity&&g.attendance!==null)val.append(node("small",null,pct(g.attendance/g.capacity)+" capacity"));bar.append(track,val);host.append(bar);
    }
    host.append(node("p","bowl-history-note","Bars show reported attendance. Any missing season had no matched edition in the published dataset. Venue changes and CFP role changes are shown alongside each game."));
  }
  function render(){
    const y=Number(season.value), prior=Number(baseline.value), base=games.filter(g=>g.season===prior);
    let rows=filterGames(games,y,type.value,search.value);const complete=reported(rows), allSeason=games.filter(g=>g.season===y);const completedSeason=allSeason.filter(g=>g.completed);const matches=matchedSummary(complete,base);
    const metrics=byId("metrics");clear(metrics);metric(metrics,"Reported attendance",complete.length?n(sum(complete)):"—",complete.length+(complete.length===1?" game with reported attendance":" games with reported attendance"));metric(metrics,"Average crowd",n(average(complete)),rows.filter(g=>g.completed).length+" completed of "+rows.length+" shown");
    const withCap=complete.filter(g=>g.capacity>0);const capSum=withCap.reduce((s,g)=>s+g.capacity,0);
    metric(metrics,"Nominal capacity filled",capSum?pct(sum(withCap)/capSum):"—",withCap.length+" of "+complete.length+" crowds with capacity");
    metric(metrics,"Matched-bowl change",signed(matches.change),matches.count+(matches.count===1?" comparable bowl":" comparable bowls")+(base.length?" vs. "+prior:""),deltaClass(matches.change));
    byId("coverage").textContent=y===seasons[0]?("Current season: "+reported(allSeason).length+" of "+completedSeason.length+" completed games reported; "+allSeason.length+" scheduled. Results checked through "+data.data_through+"."):(reported(allSeason).length+" of "+completedSeason.length+" completed games with reported crowds.");
    byId("baselineHeading").textContent=base.length?String(prior)+" attendance":"Comparison";
    const value=g=>sort.value==="change"?matchGame(g,base)?.delta:sort.value==="occupancy"?(g.attendance!==null&&g.capacity?g.attendance/g.capacity:null):g.attendance;
    rows.sort((a,b)=>sort.value==="date"?a.date.localeCompare(b.date):sort.value==="name"?a.bowl.localeCompare(b.bowl)||a.date.localeCompare(b.date):(Number.isFinite(value(b))?value(b):-Infinity)-(Number.isFinite(value(a))?value(a):-Infinity)||a.date.localeCompare(b.date));
    byId("tableSummary").textContent=rows.length+(rows.length===1?" game · ":" games · ")+complete.length+" with reported attendance"+(rows.length===complete.length?"": " · pending or unreported shown separately");
    const tb=byId("gameRows");clear(tb);
    for(const g of rows){
      const tr=node("tr"),name=node("td"),btn=node("button","bowl-name",g.bowl);btn.type="button";btn.addEventListener("click",()=>{bowl.value=g.bowl_id;renderHistory();persist();byId("historyTitle").scrollIntoView({block:"start",behavior:"smooth"})});name.append(btn);if(g.stage)name.append(node("small","bowl-stage","CFP "+g.stage.toLowerCase()));name.append(node("small","bowl-team",g.teams.join(" vs. ")));tr.append(name);
      const venue=node("td",null,g.date);venue.append(node("small","bowl-venue",g.venue));tr.append(venue);
      tr.append(node("td","num"+(g.attendance===null?" pending":""),g.attendance===null?(g.completed?"Unreported":"Pending"):n(g.attendance)));
      const m=matchGame(g,base);
      const before=node("td","num",m?n(m.previous.attendance):"—");if(m&&m.previous.venue!==g.venue){const small=node("small","bowl-venue","Venue changed");before.append(small)}tr.append(before,node("td","num "+deltaClass(m?.delta),m?signed(m.delta):"—"));
      const cap=node("td","num",g.capacity&&g.attendance!==null?pct(g.attendance/g.capacity):"—");if(g.capacity&&g.attendance!==null){const sm=node("small","bowl-venue");sm.append(link(g.capacity_source,n(g.capacity)+" seats"));cap.append(sm)}tr.append(cap);
      const source=node("td");source.append(link(g.source,g.completed?(g.season<2026&&g.source.includes("collegefootballdata")?"CFBD":"Report"):"Schedule"));if(g.note)source.append(node("small","bowl-footnote",g.note));tr.append(source);tb.append(tr);
    }
    if(!rows.length){const tr=node("tr"),td=node("td",null,"No games match these filters.");td.colSpan=7;tr.append(td);tb.append(tr)}
    renderHistory();persist();
  }
  season.addEventListener("change",()=>{setBaseline(String(Number(season.value)-1));render()});
  for(const x of [baseline,type,sort,bowl])x.addEventListener("change",render);
  search.addEventListener("input",render);
  render();byId("loadStatus").hidden=true;byId("bowlContent").hidden=false;
}
if(typeof document!=="undefined"){
 fetch("./data/bowls.json",{cache:"no-cache"}).then(r=>{if(!r.ok)throw new Error("Could not load bowl data");return r.json()}).then(mount).catch(err=>{console.error(err);document.getElementById("loadStatus").textContent="Bowl attendance data could not be loaded. Please refresh the page."});
}
