import {isFullyComparable} from "./model.mjs?v=c66f5f7aef80";
// Deterministic editorial candidate selection; no DOM or network.
function finite(x){return typeof x==="number"&&Number.isFinite(x)}

function fmt(x){return Math.round(x).toLocaleString("en-US")}

function pct(x){return Math.abs(x).toFixed(1)+"%"}

function change(a,b){return finite(a)&&a>0&&finite(b)&&b>=0?100*(b-a)/a:null}

function direction(x){return x===0?"unchanged":Math.abs(x)<.05?"virtually unchanged":x>0?"rose":"fell"}

function movement(x){const dir=direction(x);return dir==="unchanged"||dir==="virtually unchanged"?"was "+dir:dir+" "+pct(x)}

function words(n){return ["zero","one","two","three","four","five","six","seven","eight","nine"][n]??String(n)}

function possessive(name){return name.endsWith("s")?name+"’":name+"’s"}
function listNames(names){return new Intl.ListFormat("en-US",{style:"long",type:"conjunction"}).format(names)}
function conferenceName(name){return name==="FBS Independents"?name:"the "+name}
function headlineName(name){return name.charAt(0).toUpperCase()+name.slice(1)}
function visibleChange(x){return Math.abs(x)<.05?0:x}
function comparisonMovement(delta,other){
  if(other.fromConference&&other.toConference&&other.fromConference!==other.toConference){
    const a=conferenceName(other.fromConference),b=conferenceName(other.toConference);
    const relationship=visibleChange(other.delta)===0?"was essentially equal to":`was ${pct(other.delta)} ${other.delta>0?"higher":"lower"} than`;
    return `while the ${other.toYear} ${b.replace(/^the /,"")} average ${relationship} the ${other.fromYear} ${a.replace(/^the /,"")} average`;
  }
  const a=visibleChange(delta),b=visibleChange(other.delta);
  if(a<0&&b<0)return `compared with a ${pct(b)} decline for ${other.name}`;
  if(a>0&&b>0)return `compared with a ${pct(b)} increase for ${other.name}`;
  return `while ${other.subject} ${movement(other.delta)}`;
}
function comparisonNames(items,total){
  if(items.length<=3)return listNames(items.map(o=>o.name));
  return `${words(items.length)} of the schools and benchmarks with data`;
}

function candidate(id,priority,text,metrics={}){return {id,priority,text,metrics}}

function pick(rows){return rows.filter(Boolean).sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))[0]??null}

function qualified(r){if(!r||!finite(r.average_reported_attendance)||!finite(r.total_reported_attendance))return false;return r.season===2026?r.reported_home_games>0&&r.missing_home_games===0&&r.covid_exception===0&&r.completed_home_games===r.reported_home_games&&!!r.attendance_source&&r.attendance_source!=="cfbd_2026_ytd":isFullyComparable(r)}

export function nationalDecomposition(rows){
  const a=rows.reduce((n,r)=>n+r.before.reported_home_games,0),b=rows.reduce((n,r)=>n+r.after.reported_home_games,0);if(!a||!b)return null;
  let within=0,mix=0;const contributors=[];for(const r of rows){const w0=r.before.reported_home_games/a,w1=r.after.reported_home_games/b,m0=r.before.total_reported_attendance/r.before.reported_home_games,m1=r.after.total_reported_attendance/r.after.reported_home_games;if(!finite(m0)||!finite(m1))return null;const effect=(w0+w1)/2*(m1-m0);within+=effect;mix+=(m0+m1)/2*(w1-w0);if(r.name)contributors.push({name:r.name,effect});}contributors.sort((a,b)=>a.effect-b.effect);return {within,mix,total:within+mix,largestDecrease:contributors[0]?.effect<0?contributors[0]:null,largestIncrease:contributors.at(-1)?.effect>0?contributors.at(-1):null};
}
function national({from,to,rows,level=false}){const eligible=rows.filter(r=>level?finite(r.after?.average_reported_attendance)&&finite(r.after?.total_reported_attendance)&&r.after.reported_home_games>0:qualified(r.before)&&qualified(r.after)&&r.before.average_reported_attendance>0);const pool=k=>{let games=eligible.reduce((s,r)=>s+r[k].reported_home_games,0);return games?eligible.reduce((s,r)=>s+r[k].total_reported_attendance,0)/games:null};if(!eligible.length)return null;const end=pool("after"),start=level?null:pool("before"),delta=change(start,end),n=eligible.length;const suffix="";if(level)return candidate("national.level",10,`Reporting FBS schools averaged a reported ${fmt(end)} per home game in ${to}${suffix}.`,{end,n});if(delta===null)return null;const up=eligible.filter(r=>r.after.average_reported_attendance>r.before.average_reported_attendance).length,down=eligible.filter(r=>r.after.average_reported_attendance<r.before.average_reported_attendance).length,flat=n-up-down;const detail=up>down?`${up} of ${n} comparable schools drawing larger crowds`:down>up?`${down} of ${n} comparable schools drawing smaller crowds`:up===0?`all ${n} comparable schools unchanged`:`${up} schools drawing larger crowds and ${down} drawing smaller crowds${flat?`, with ${flat} unchanged`:""}`;const contrast=(visibleChange(delta)>0&&down>up)||(visibleChange(delta)<0&&up>down);return candidate("national.change",10,`Average FBS home attendance ${movement(delta)} from ${from} to ${to}${suffix}, ${contrast?"despite ":"with "}${detail}.`,{start,end,delta,n,up,down,flat,decomposition:nationalDecomposition(eligible)})}

function endpoint(s,y){let p=s.data.find(v=>v.year===y);return p?.valid&&finite(p.average)?p.average:null}

function historical({series,from,to,level=false,nationalChange=null}){
  const focus=series[0];if(!focus)return null;
  const end=endpoint(focus,to),start=endpoint(focus,from),delta=change(start,end);
  if(end===null)return null;
  const others=series.slice(1).map(s=>({...s,subject:s.subject||possessive(s.name)+" attendance",
    end:endpoint(s,to),delta:change(endpoint(s,from),endpoint(s,to)),fromYear:from,toYear:to}))
    .filter(s=>level?s.end!==null:s.delta!==null);
  const c=[];
  if(level){
    if(others.length===1){
      const o=others[0],v=end-o.end;
      return candidate("history.level.pair",80,
        Math.round(end)===Math.round(o.end)||Math.round(Math.abs(v))===0
        ? `${focus.name} and ${o.name} drew essentially equal average crowds in ${to}.`
        : `${focus.name} averaged ${fmt(Math.abs(v))} ${v>0?"more":"fewer"} in reported attendance per home game than ${o.name} in ${to}.`,{v});
    }
    if(others.length>1){
      const above=others.filter(o=>Math.round(end)>Math.round(o.end)),tied=others.filter(o=>Math.round(end)===Math.round(o.end)),below=others.filter(o=>Math.round(end)<Math.round(o.end));
      const relation=above.length===others.length?`more than ${comparisonNames(above,others.length)}`:below.length===others.length?`fewer than ${comparisonNames(below,others.length)}`:tied.length===others.length?`roughly the same as ${comparisonNames(tied,others.length)}`:
        [above.length?`more than ${comparisonNames(above,others.length)}`:null,below.length?`fewer than ${comparisonNames(below,others.length)}`:null,tied.length?`roughly the same as ${comparisonNames(tied,others.length)}`:null].filter(Boolean).join(" but ");
      return candidate("history.level.multi",80,`${focus.name} averaged a reported ${fmt(end)} per home game in ${to}, ${relation}.`,{above:above.length,tied:tied.length});
    }
    return candidate("history.level",10,`${focus.name} averaged a reported ${fmt(end)} per home game in ${to}.`,{end});
  }
  if(delta===null)return null;
  if(others.length===1){
    const o=others[0],diff=delta-o.delta;
    if(Math.abs(diff)>=.1||o.fromConference&&o.toConference&&o.fromConference!==o.toConference){
      c.push(candidate("history.pair",90,`${possessive(focus.name)} average home attendance ${movement(delta)} from ${from} to ${to}, ${comparisonMovement(delta,o)}.`,{delta,benchmark:o.delta,diff}));
    }else c.push(candidate("history.pair.tie",90,`${possessive(focus.name)} average home attendance ${movement(delta)} from ${from} to ${to}, nearly matching the change for ${o.name}.`,{delta,benchmark:o.delta}));
  }
  if(others.length>1){
    const above=others.filter(o=>delta-o.delta>=.1),tied=others.filter(o=>Math.abs(delta-o.delta)<.1),below=others.filter(o=>o.delta-delta>=.1);
    const relation=above.length===others.length?`outpacing ${comparisonNames(above,others.length)}`:
      below.length===others.length?`trailing ${comparisonNames(below,others.length)}`:
      tied.length===others.length?`roughly matching ${comparisonNames(tied,others.length)}`:
      [above.length?`outpacing ${comparisonNames(above,others.length)}`:null,below.length?`trailing ${comparisonNames(below,others.length)}`:null,tied.length?`roughly matching ${comparisonNames(tied,others.length)}`:null].filter(Boolean).join(" but ");
    c.push(candidate("history.multi",90,`${possessive(focus.name)} attendance ${movement(delta)} from ${from} to ${to}, ${relation}.`,{above:above.length,tied:tied.length,delta}));
  }
  const prior=focus.data.filter(p=>p.year<=from&&p.valid&&finite(p.average));
  if(prior.length>=5&&delta<=-20){const hi=Math.max(...prior.map(p=>p.average)),lo=Math.min(...prior.map(p=>p.average));if(end>lo*1.05){const peak=start>=hi*.98?`${from} was near its recorded high and `:"";c.push(candidate("history.peak_base",95,`${possessive(focus.name)} average home attendance ${movement(delta)} from ${from} to ${to}, but ${peak}${fmt(end)} remains above its earlier low of ${fmt(lo)}.`,{delta,hi,lo}));}}
  const previous=focus.data.filter(p=>p.year>=to-10&&p.year<to&&p.valid&&finite(p.average));
  if(previous.length>=8){
    const hi=Math.max(...previous.map(p=>p.average)),lo=Math.min(...previous.map(p=>p.average)),first=Math.min(...previous.map(p=>p.year));
    if(end>hi&&end-hi>=500)c.push(candidate("history.high",70,`${focus.name} averaged a reported ${fmt(end)} per home game in ${to}, its highest figure in the available data since ${first}.`,{end,hi,coverage:previous.length}));
    if(end<lo&&lo-end>=500)c.push(candidate("history.low",70,`${focus.name} averaged a reported ${fmt(end)} per home game in ${to}, its lowest figure in the available data since ${first}.`,{end,lo,coverage:previous.length}));
  }
  if(finite(nationalChange)&&Math.sign(delta)!==Math.sign(nationalChange)&&Math.abs(delta)>=1&&Math.abs(nationalChange)>=1)
    c.push(candidate("history.divergence",50,`${possessive(focus.name)} attendance ${movement(delta)} from ${from} to ${to}, while the comparable FBS average ${movement(nationalChange)}.`,{delta,nationalChange}));
  c.push(candidate("history.change",10,`${possessive(focus.name)} average home attendance ${movement(delta)} from ${from} to ${to}.`,{delta}));
  return pick(c);
}

function season({name,year,games,expected,benchmark=null}){if(!Array.isArray(games)||games.length<5||games.length!==expected||games.some(g=>!finite(g.attendance)||g.attendance<0)||new Set(games.map(g=>g.date+"|"+g.opponent)).size!==games.length)return null;let ordered=[...games].sort((a,b)=>a.date.localeCompare(b.date)),sorted=[...ordered].sort((a,b)=>b.attendance-a.attendance),n=games.length,avg=a=>a.reduce((s,g)=>s+g.attendance,0)/a.length,mean=avg(games),top=avg(sorted.slice(0,2)),rest=avg(sorted.slice(2)),half=Math.floor(n/2),first=avg(ordered.slice(0,half)),last=avg(ordered.slice(-half)),c=[];if(rest>0&&top/rest>=1.35){let [a,b]=sorted,shared=a.attendance===b.attendance;const label=shared?`${fmt(a.attendance)} in reported attendance against both ${a.opponent} and ${b.opponent}`:`an average of ${fmt(top)} in reported attendance against ${a.opponent} and ${b.opponent}`;c.push(candidate("season.concentration",90,`${name} drew ${label}, compared with ${fmt(rest)} per game across its other ${["zero","one","two","three","four","five","six","seven","eight"][n-2]??(n-2)} reported home games.`,{top,rest,n,mean}));}if(first>0&&Math.abs(last/first-1)>=.15)c.push(candidate("season.trajectory",80,`${possessive(name)} last ${words(half)} reported home games averaged ${pct(100*(last/first-1))} ${last<first?"fewer":"more"} in reported attendance than its first ${words(half)}.`,{first,last,half}));let high=sorted[0],low=sorted.at(-1);if(low.attendance>0&&high.attendance/low.attendance>=2)c.push(candidate("season.range",70,`${possessive(name)} reported home crowds ranged from ${fmt(low.attendance)} against ${low.opponent} to ${fmt(high.attendance)} against ${high.opponent}.`,{high:high.attendance,low:low.attendance}));if(mean>0){let out=[high,low].sort((a,b)=>Math.abs(b.attendance-mean)-Math.abs(a.attendance-mean))[0];if(Math.abs(out.attendance/mean-1)>=.3)c.push(candidate("season.outlier",60,`${possessive(name)} crowd of ${fmt(out.attendance)} against ${out.opponent} was ${pct(100*(out.attendance/mean-1))} ${out.attendance>mean?"above":"below"} its reported home-game average.`,{mean,attendance:out.attendance}));if(n>=6&&games.every(g=>Math.abs(g.attendance/mean-1)<=.03))c.push(candidate("season.consistency",40,`${possessive(name)} reported home crowds were consistent in ${year}, all within 3% of its ${fmt(mean)} season average.`,{mean,n}));}if(benchmark&&finite(benchmark.first)&&finite(benchmark.last)&&benchmark.first>0&&first>0){let a=change(first,last),b=change(benchmark.first,benchmark.last);if(Math.sign(a)!==Math.sign(b)&&Math.abs(a)>=15&&Math.abs(b)>=15)c.push(candidate("season.benchmark",85,`${possessive(name)} average crowd ${movement(a)} between the first and last ${half} reported home games, while the matched-period benchmark ${movement(b)}.`,{a,b}));}return pick(c)}

function conferences({series,from,to,level=false,mode="historical"}){
  const valid=series.map(s=>({name:s.name,end:endpoint(s,to),delta:change(endpoint(s,from),endpoint(s,to))})).filter(s=>s.end!==null);
  const rank=[...valid].sort((a,b)=>b.end-a.end||a.name.localeCompare(b.name));
  if(!rank.length)return null;
  const leader=rank[0],ties=rank.filter(r=>Math.round(r.end)===Math.round(leader.end));
  const changes=valid.filter(r=>r.delta!==null).sort((a,b)=>b.delta-a.delta||a.name.localeCompare(b.name));
  const comparable=changes.length,top=changes[0];
  const defaultNames=["ACC","Big Ten","Big 12","SEC"];
  const isDefault=series.length===4&&defaultNames.every(n=>series.some(s=>s.name===n));
  const independent=series.some(s=>s.name==="FBS Independents"),noun=independent?"groups":"conferences";
  const scope=(count,kind)=>count!==series.length?`the ${words(count)} ${noun} with ${kind==="growth"?"data for both years":"attendance data"}`:
    isDefault?(mode==="fixed"||from<2024||to<2024?"today’s Power Four":"the Power Four"):`the ${noun} shown`;
  const membership=mode==="fixed"?" using 2026 membership":"";
  const label=n=>headlineName(conferenceName(n));
  if(valid.length===1){
    if(!level&&top&&Math.abs(visibleChange(top.delta))>0)
      return candidate("conference.single.change",30,`${label(top.name)} average home attendance ${movement(top.delta)} from ${from} to ${to}, reaching ${fmt(top.end)} in reported attendance per game${membership}.`,{leader,top,comparable});
    return candidate("conference.level",20,`${label(leader.name)} averaged a reported ${fmt(leader.end)} per home game in ${to}${membership}.`,{leader});
  }
  if(!level&&comparable>=2&&Math.abs(top.delta-changes[1].delta)>=.1){
    const other=changes.filter(r=>r.name!==top.name);
    if(visibleChange(top.delta)>0&&other.every(r=>visibleChange(r.delta)<0)){
      return candidate("conference.divergence",90,`${label(top.name)} ${top.name==="FBS Independents"?"were":"was"} the only ${independent?"group":"conference"} among ${scope(comparable,"growth")} to draw larger crowds from ${from} to ${to}, with attendance rising ${pct(top.delta)}${membership}.`,{top,comparable});
    }
    const growth=visibleChange(top.delta)>0?`largest increase (${pct(top.delta)})`:visibleChange(top.delta)<0?`smallest decline (${pct(top.delta)})`:"smallest decline (essentially unchanged)";
    if(ties.length===1&&top.name===leader.name&&valid.length===comparable)
      return candidate("conference.doubleLeader",80,`${label(leader.name)} led ${scope(valid.length,"growth")} in ${to} at ${fmt(leader.end)} in reported attendance per game and had the ${growth} since ${from}${membership}.`,{leader,top,comparable});
    return candidate("conference.growth",70,`${label(top.name)} had the ${growth} among ${scope(comparable,"growth")} from ${from} to ${to}${membership}.`,{top,comparable});
  }
  if(ties.length>1)return candidate("conference.level.tie",30,`${headlineName(listNames(ties.map(r=>conferenceName(r.name))))} drew essentially equal crowds, leading ${scope(valid.length,"level")} in ${to} at ${fmt(leader.end)} in reported attendance per game${membership}.`,{ties:ties.map(r=>r.name)});
  return candidate("conference.level",20,`${label(leader.name)} led ${scope(valid.length,"level")} with ${fmt(leader.end)} in reported attendance per home game in ${to}${membership}.`,{leader});
}

export {qualified,national,historical,season,conferences};

// Game discoveries use the same formatting as annual takeaways, but never annual totals.
function groups(rows,key){
  const result=new Map();
  for(const row of rows){
    const k=key(row);
    if(!result.has(k))result.set(k,[]);
    result.get(k).push(row);
  }
  return [...result.values()];
}
const average=(rows,key="attendance")=>rows.reduce((s,g)=>s+g[key],0)/rows.length;
export function crowdProfile(rows){
  if(!rows.length)return null;
  const a=rows.map(g=>g.attendance).sort((a,b)=>a-b), n=a.length, mid=Math.floor(n/2);
  const avg=average(rows),total=a.reduce((s,v)=>s+v,0),top=a.at(-1)+(a.at(-2)??0);
  return {avg,median:(a[mid]+a[Math.floor((n-1)/2)])/2,
    cv:avg?100*Math.sqrt(a.reduce((s,v)=>s+(v-avg)**2,0)/n)/avg:null,
    share:total?100*top/total:null,trim:n>2?(total-top)/(n-2):null};
}
export function premiums(rows,matchup=false){
  const valid=rows.filter(g=>finite(g.relative)&&g.opponent);
  return groups(valid,g=>JSON.stringify([matchup?g.schoolId:null,g.opponent])).map(a=>{
    const relative=average(a,"relative"),above=a.filter(g=>g.delta>0).length;
    const same=relative>0?above:a.filter(g=>g.delta<0).length;
    return {sample:a,first:a[0],n:a.length,hosts:new Set(a.map(g=>g.schoolId)).size,
      years:new Set(a.map(g=>g.season)).size,delta:average(a,"delta"),relative,above,same};
  });
}
export function yearList(rows){
  const years=[...new Set(rows.map(g=>g.season))].sort((a,b)=>a-b),runs=[];
  for(const y of years){
    if(runs.at(-1)?.[1]===y-1)runs.at(-1)[1]=y;
    else runs.push([y,y]);
  }
  return runs.map(([a,b])=>a===b?a:a+"–"+b).join(", ");
}
export function discoveryPeriod(rows){
  const years=rows.map(g=>g.season).filter(Number.isFinite);
  if(!years.length)return "";
  const first=Math.min(...years),last=Math.max(...years);
  return first===last?String(first):first+"–"+last;
}
export function discoveries(games,scope={},current=2026,through="",disruptions=[]){
  games=games.filter(g=>g.season>=2012&&g.season!==2020);
  const {host,visitor,conference}=scope;
  const rows=games.filter(g=>finite(g.relative)&&(!host||g.schoolId===host)&&
    (!visitor||g.opponent===visitor)&&(!conference||g.conference===conference));
  if(!rows.length)return [];
  const result=[];
  function add(category,filters,group,headline,detail,magnitude,n,consistency=1,relative=false,sample=rows){
    const period=discoveryPeriod(sample),currentSample=sample.some(g=>g.season===current);
    const subject=filters.host||filters.visitor||conference||"FBS";
    const context=conference&&category!=="league"?conference+" hosts":"";
    result.push({category,subject,filters:{...scope,...filters},group,relative,headline,detail,period,context,currentSample,
      text:[headline,detail,period+(currentSample&&through?" (provisional through "+through+")":""),context].filter(Boolean).join(" "),
      score:Math.log2(n+1)*consistency*(1+Math.min(2,Math.abs(magnitude)/20))});
  }
  for(const pair of [true,false]){
    if(!pair&&host)continue;
    for(const {sample,first:g,n,hosts,years,relative,same} of premiums(rows,pair)){
      const d=100*relative;
      if(pair?(years<4||Math.abs(d)<10):(n<5||hosts<5||Math.abs(d)<15))continue;
      if(same/n<.75)continue;
      const place=pair?g.opponent+" at "+g.school:g.opponent+" away games";
      const dir=d>0?"above":"below";
      add(pair?"matchup":"visitor",{...(pair?{host:g.schoolId}:{}),visitor:g.opponent},"season",
        `${place}: crowds averaged ${pct(d)} ${dir} usual.`,
        `${same} of ${n} visits drew crowds ${dir} the host’s usual attendance${pair?"":" across "+hosts+" hosts"}.`,
        d,n,same/n,true,sample);
    }
  }
  if(visitor)return result;
  if(!host){
    const national=games.filter(g=>finite(g.relative));
    const endpoints=[Math.min(...rows.map(g=>g.season)),Math.max(...rows.map(g=>g.season))];
    const [y,z]=endpoints;
    if(y<z&&z<current){
      const compare=pool=>{
        const matched=groups(pool,g=>g.schoolId).filter(a=>endpoints.every(t=>a.some(g=>g.season===t))).flat();
        const sets=endpoints.map(t=>matched.filter(g=>g.season===t));
        return {n:new Set(matched.map(g=>g.schoolId)).size,d:change(...sets.map(s=>average(s)))};
      };
      const base=compare(national);
      for(const league of groups(rows,g=>g.conference)){
        const {n,d}=compare(league),name=league[0].conference;
        if(n>=6&&base.n>=80&&Math.abs(d-base.d)>=8&&Math.abs(d)>=4)
          add("league",{conference:name},"season",`${name} home attendance ${movement(d)} from ${y} to ${z}.`,
            `Across ${n} schools in the conference in both seasons. National attendance ${movement(base.d)} across ${base.n} returning hosts.`,d-base.d,n,1,false,league);
      }
    }
  }
  // Benchmark extreme attendance patterns against comparable schedules, not against
  // their own mechanically lower trimmed average. Require complete eligible samples.
  const affected=(id,year)=>disruptions.some(d=>String(d.school_id)===String(id)&&
    ["temporary_venue","venue_transition","capacity_change","attendance_restriction"].includes(d.kind)&&year>=Number(d.from_year)&&year<=Number(d.to_year));
  const peerProfiles=new Map();
  for(const sample of groups(games,g=>g.schoolId+"/"+g.season)){
    const n=sample.length,g=sample[0];
    if(n<6||n>9||affected(g.schoolId,g.season)||sample.some(x=>!finite(x.relative)||!finite(x.attendance)||x.attendance<=0))continue;
    const sorted=[...sample].sort((a,b)=>b.attendance-a.attendance),top=average(sorted.slice(0,2)),rest=average(sorted.slice(2)),other=average(sorted.slice(1));
    const key=g.season+"/"+n;
    if(!peerProfiles.has(key))peerProfiles.set(key,[]);
    peerProfiles.get(key).push({id:g.schoolId,top,rest,other,sorted,concentration:top/rest,peak:sorted[0].attendance/other,spread:sorted[0].attendance/sorted.at(-1).attendance});
  }
  const rankText=(rank,total,n)=>`This ratio ranked No. ${rank} of ${total} eligible FBS hosts with ${words(n)} reported home games that season.`;
  for(const a of groups(rows,g=>g.schoolId)){
    const g=a[0],name=g.school,f={host:g.schoolId},n=a.length;
    const venueContext=disruptions.some(d=>String(d.school_id)===String(g.schoolId)&&["temporary_venue","venue_transition","capacity_change"].includes(d.kind)&&a.some(x=>x.season>=Number(d.from_year)&&x.season<=Number(d.to_year)));
    const schoolFact=(category,filters,group,headline,detail,magnitude,count,consistency=1,sample=a)=>{
      if(venueContext&&["concentration","dependence","capacity","consistency","spread","peak"].includes(category))return;
      add(category,filters,group,headline,detail+(venueContext?" This period includes documented stadium or capacity changes.":""),magnitude,count,consistency,false,sample);
    };
    const seasons=groups(a,g=>g.season).sort((a,b)=>a[0].season-b[0].season);
    const p=crowdProfile(a),lo=Math.min(...a.map(g=>g.attendance)),hi=Math.max(...a.map(g=>g.attendance));
    // Require the whole available host season, not a filtered subset. Capacity claims do not use estimated seating.
    if(seasons.length===1&&n>=5&&lo>0&&[0,1,2,3].includes(g.capacityClass)&&a.length===games.filter(x=>x.schoolId===g.schoolId&&x.season===g.season).length){
      if(g.capacityClass===3)schoolFact("capacity",f,"week",`${name} sold out every reported home game.`,`The school confirmed sellouts across ${n} games, averaging ${fmt(p.avg)} in reported attendance.`,30,n);
      else if((hi-lo)/lo<.01)schoolFact("consistency",f,"week",`${name} reported remarkably consistent home crowds.`,`Attendance varied by less than 1% across ${n} games, averaging ${fmt(p.avg)}. That may suggest capacity crowds, but can also reflect reporting conventions; it is not proof of sellouts.`,20,n);
    }
    // One variability story per eligible host-season, only when notably extreme
    // relative to other FBS hosts playing the same number of reported games.
    if(seasons.length===1&&!venueContext){
      const peers=peerProfiles.get(g.season+"/"+n)||[],sample=peers.find(x=>x.id===g.schoolId);
      if(sample&&peers.length>=20){
        const rank=key=>1+peers.filter(x=>x[key]>sample[key]+1e-9).length;
        const extreme=key=>rank(key)<=Math.floor(peers.length*.15);
        const [best,second]=sample.sorted,worst=sample.sorted.at(-1);
        if(sample.concentration>=1.5&&extreme("concentration")){
          schoolFact("concentration",f,"week",`${name} averaged ${pct(100*(sample.concentration-1))} larger crowds against ${best.opponent} and ${second.opponent} than at its other home games.`,
            `Those two games averaged ${fmt(sample.top)} (${fmt(best.attendance)} and ${fmt(second.attendance)}), compared with ${fmt(sample.rest)} across the other ${words(n-2)} home games. ${rankText(rank("concentration"),peers.length,n)}`,100*(sample.concentration-1),n);
        }else if(sample.peak>=1.5&&best.attendance>=1.1*second.attendance&&extreme("peak")){
          schoolFact("peak",f,"season",`${name} drew ${pct(100*(sample.peak-1))} more against ${best.opponent} than at its other home games.`,
            `The ${fmt(best.attendance)} crowd compared with ${fmt(sample.other)} per game at the other ${words(n-1)} reported home games. ${rankText(rank("peak"),peers.length,n)}`,100*(sample.peak-1),n);
        }else if(sample.spread>=2&&p.cv>=25&&extreme("spread")){
          schoolFact("spread",f,"distribution",`${name} had one of the widest home-crowd ranges in ${g.season}.`,
            `The crowd against ${best.opponent} (${fmt(best.attendance)}) was ${sample.spread.toFixed(1)} times the crowd against ${worst.opponent} (${fmt(worst.attendance)}). ${rankText(rank("spread"),peers.length,n)}`,p.cv,n);
        }
      }
    }
    for(const [cat,group,test,left,right] of [
      ["calendar","day",x=>x.day>0&&x.day<6,"on weekdays","on weekends"],
      ["opponents","kind",x=>x.kind==="Same conference","against conference members","against other opponents"],
      ["timing","month",x=>x.month<="09","through September","from October onward"]]){
      const yes=a.filter(test),no=a.filter(x=>!test(x));
      if(Math.min(yes.length,no.length)<5)continue;
      const d=change(average(no),average(yes));
      if(!finite(d)||Math.abs(d)<10)continue;
      const both=seasons.filter(s=>s.some(test)&&s.some(x=>!test(x)));
      const agree=both.filter(s=>(average(s.filter(test))-average(s.filter(x=>!test(x))))*d>0);
      if(both.length>=3&&agree.length>=.75*both.length)
        schoolFact(cat,f,group,`${name} drew larger crowds ${d>0?left:right}.`,
          `Average crowds were ${fmt(average(yes))} ${left} and ${fmt(average(no))} ${right}. The pattern held in ${agree.length} of ${both.length} comparable seasons.`,d,n,agree.length/both.length);
    }
    if(seasons.length<2||seasons.at(-1)[0].season===current)continue;
    const first=seasons[0],last=seasons.at(-1),y=first[0].season,z=last[0].season;
    if(seasons.length>=6){
      const drop=s=>{const p=crowdProfile(s);return 100*(1-p.trim/p.avg)};
      const early=seasons.slice(0,3),late=seasons.slice(-3);
      const matched=[...early,...late].every(s=>s.length===first.length&&s.length>=6);
      const reduction=s=>s.map(drop).reduce((x,y)=>x+y,0)/s.length;
      if(matched&&Math.min(...late.map(drop))>Math.max(...early.map(drop))&&reduction(late)-reduction(early)>=7)
        schoolFact("dependence",f,"season",`The attendance gap between ${name}’s two biggest games and its other home games widened.`,
          `The difference between the season average and the average of the other games grew from ${pct(reduction(early))} in the first three seasons to ${pct(reduction(late))} in the last three, after excluding the two best-attended games each year.`,reduction(late),6,1,[...early.flat(),...late.flat()]);
    }
    const d=change(average(first),average(last));
    if(Math.abs(d)>=15&&Math.min(first.length,last.length)>=6)
      schoolFact("change",f,"season",`${name}’s home attendance ${movement(d)} from ${y} to ${z}.`,
        `Among the first and last qualifying seasons in the selected historical window, average crowds went from ${fmt(average(first))} to ${fmt(average(last))}. Intermediate seasons may vary.`,d,first.length+last.length,1,[...first,...last]);
    // Scheduling composition is useful context, but not itself an attendance discovery.
    const pre=a.filter(x=>x.season>=2017&&x.season<=2019),post=a.filter(x=>x.season>=2021&&x.season<=2023);
    if(pre.length>=15&&post.length>=15&&new Set([...pre,...post].map(x=>x.season)).size===6){
      const diff=change(average(pre),average(post));
      if(Math.abs(diff)>=12)schoolFact("eras",f,"season",`${name}’s crowds were ${pct(diff)} ${diff>0?"larger":"smaller"} after 2020.`,
        `Home crowds averaged ${fmt(average(post))} in 2021–23, compared with ${fmt(average(pre))} in 2017–19.`,diff,pre.length+post.length,1,[...pre,...post]);
    }
  }
  return result;
}

// Prefer uncommon categories and avoid recently shown teams even across categories.
export function pickDiscovery(pool,recent=[],random=Math.random){
  if(pool.length<=1)return pool[0];
  const unseen=pool.filter(x=>!recent.some(r=>r.text===x.text));
  const options=unseen.length?unseen:pool.filter(x=>x.text!==recent.at(-1)?.text);
  const variety=options.filter(x=>!recent.slice(-4).some(r=>r.subject===x.subject||r.filters.visitor&&r.filters.visitor===x.filters.visitor));
  const choices=variety.length?variety:options;
  const counts=new Map();
  for(const x of choices)counts.set(x.category,(counts.get(x.category)||0)+1);
  const editorialWeight={resilience:1.5,capacity_change:1.5,rivalry:2.2,matchup:1.6,eras:1.6,change:.45,calendar:1.3,concentration:1.3,spread:.7,peak:.5,consistency:.5,capacity:1.4};
  const weights=choices.map(x=>x.score/counts.get(x.category)*(editorialWeight[x.category]??1)*(recent.at(-1)?.category===x.category?.15:1));
  let point=random()*weights.reduce((s,w)=>s+w,0);
  return choices.find((_,i)=>(point-=weights[i])<=0)??choices.at(-1);
}

// Use the same discovery representation on the national and program surfaces.
// Model results have an explicit, precomputed sample window; never relabel a
// historical model as a result calculated on a narrow selected period.
function plainCapacity(value){
  return typeof value!=="string"?value:value.replace(/stadium utilization/g,"share of stadium capacity filled").replace(/expected utilization/g,"expected share of capacity filled").replace(/\bUtilization\b/g,"Capacity filled").replace(/\butilization\b/g,"share of capacity filled").replace(/\bpp\b/g,"percentage points");
}

export function advancedDiscoveries(summary,{from=2001,to=2025,host=null,visitor=null,conference=null,postseason=null,includeLonger=false}={}){
  if(conference||postseason==="postseason"||summary.advanced_insights?.version!==1)return [];
  return (summary.advanced_insights.findings||[]).filter(x=>{
    if(!includeLonger&&(x.from_year<from||x.to_year>to))return false;
    if(postseason==="regular"&&x.group==="annual")return false;
    if(host&&String(x.subject)!==String(host))return false;
    if(visitor&&x.filters.visitor!==visitor)return false;
    return true;
  }).map(x=>({...x,advanced:true,subject:x.subject??"FBS",
    headline:x.headline.replace(/\b([0-9.]+) points (higher|lower) stadium utilization/,"$1 percentage points $2 stadium utilization").replace("modeled utilization","expected stadium utilization"),
    detail:x.detail.replace(/\bpp\b/g,"percentage points").replace(/≥3/g,"at least 3"),
    period:x.from_year===x.to_year?String(x.from_year):x.from_year+"–"+x.to_year,
    text:x.headline+" "+x.detail+" "+x.from_year+"–"+x.to_year})).map(x=>tellStory(x,summary)).map(x=>({...x,headline:plainCapacity(x.headline),detail:plainCapacity(x.detail),evidence:Array.isArray(x.evidence)?x.evidence.map(row=>Array.isArray(row)?row.map(plainCapacity):row):x.evidence}));
}

function family(x){
  return ({capacity:"capacity",capacity_snapshot:"capacity",utilization:"capacity",capacity_change:"capacity",consistency:"capacity",
    spread:"variability",peak:"variability",concentration:"variability",dependence:"variability",
    historical_milestone:"history",change:"history",eras:"history",performance:"performance",program_performance:"performance",
    resilience:"performance",form:"performance",rivalry_model:"matchup",rivalry:"matchup",
    matchup:"matchup",visitor:"visitor",visitor_model:"visitor",expectation:"expectation"})[x.category]??x.category;
}

export function insightKey(x){
  // Keep revision-sensitive links stable across unrelated builds.
  let hash=2166136261;
  for(const c of x.text)hash=Math.imul(hash^c.codePointAt(0),16777619);
  return x.category+"-"+(hash>>>0).toString(36);
}

export function rankProgramInsights(items,ids,from,to){
  const seen=new Set(), result=[];
  const scope=x=>x.from_year!=null?x.from_year>=from&&x.to_year<=to:
    Number(x.period?.slice(0,4))>=from&&Number(x.period?.slice(-4))<=to;
  // Exclude redundant categories while favoring the selected period, high
  // evidence scores, and distinct comparison programs when present.
  const priority=x=>x.score-(x.descriptive?8:0)+(x.category.startsWith("comparison_")?40:0)-(["expectation","visitor_model"].includes(x.category)?12:0)+(scope(x)?7:0)+(x.advanced?2:0)+(x.category==="comparison"?8:0)+(x.category==="matchup"?4:0)-(["spread","peak"].includes(x.category)?6:0);
  const sorted=[...items].sort((a,b)=>priority(b)-priority(a)||insightKey(a).localeCompare(insightKey(b)));
  for(const x of sorted){
    const key=x.category==="comparison_near"?"comparison_fill":family(x);
    if(seen.has(key)||!x.headline||!x.detail)continue;
    seen.add(key);result.push(x);
  }
  // If several schools are active, prefer representation over a single
  // school's repeated stories, without inventing a comparison.
  if(ids.length>1&&result.length>2){
    const first=result.slice(0,3);
    for(const id of ids.slice(1,2)){
      if(first.some(x=>String(x.subject)===String(id)||x.category.startsWith("comparison")))continue;
      const other=result.findIndex((x,i)=>i>=3&&String(x.subject)===String(id));
      if(other>=3)[result[2],result[other]]=[result[other],result[2]];
    }
  }
  return result;
}


// Conference reports use the released attendance, membership and results
// dimensions. No raw schedules or new data fetches required.
const conferenceIndexCache=new WeakMap();
function conferenceReportIndex(summary){
  if(conferenceIndexCache.has(summary))return conferenceIndexCache.get(summary);
  const key=(id,y)=>String(id)+"/"+Number(y),rows=new Map(),members=new Map(),caps=new Map(),records=new Map();
  const names=new Map((summary.cohort||[]).map(r=>[String(r.school_id),r.school_name]));
  names.set("70","Idaho");names.set("50","Florida A&M");
  for(const r of summary.schools||[])if(qualified(r)&&r.reported_home_games>0&&r.average_reported_attendance>0)rows.set(key(r.school_id,r.season),r);
  for(const r of summary.memberships||[]){
    const y=+r.season,id=String(r.school_id);
    for(const mode of ["historical","fixed"]){
      const name=mode==="historical"?r.historical_conference:r.conference_2026;
      if(!name)continue;
      const k=mode+"/"+y+"/"+name;
      if(!members.has(k))members.set(k,new Set());
      members.get(k).add(id);
    }
  }
  for(const r of summary.historical_capacity?.schools||[])if(r.games>0&&r.capacity>0&&r.attendance>=0)caps.set(key(r.school_id,r.season),r);
  for(const r of summary.performance?.schools||[]){
    const n=r.wins+r.losses+r.ties;
    if(n>0)records.set(key(r.school_id,r.season),(r.wins+.5*r.ties)/n);
  }
  const interrupted=(id,y)=>(summary.disruptions||[]).some(d=>String(d.school_id)===id&&["attendance_restriction","temporary_venue","venue_transition"].includes(d.kind)&&y>=+d.from_year&&y<=+d.to_year);
  const complete=(name,y,mode)=>{
    const ids=[...(members.get(mode+"/"+y+"/"+name)||[])],valid=ids.filter(id=>rows.has(key(id,y)));
    const games=valid.reduce((s,id)=>s+rows.get(key(id,y)).reported_home_games,0);
    const total=valid.reduce((s,id)=>s+rows.get(key(id,y)).total_reported_attendance,0);
    return {name,y,ids,valid,games,total,avg:games?total/games:null,complete:ids.length>0&&ids.length===valid.length};
  };
  const confNames=(y,mode)=>[...members.keys()].filter(k=>k.startsWith(mode+"/"+y+"/")).map(k=>k.slice((mode+"/"+y+"/").length));
  const index={key,rows,members,caps,records,names,interrupted,complete,confNames};conferenceIndexCache.set(summary,index);return index;
}
export function conferenceReportNames(summary,year,mode="historical"){
  return conferenceReportIndex(summary).confNames(year,mode).sort();
}
export function conferenceInsights(summary,name,from,to,mode="historical",other=null,level=false){
  if(!summary||!name||name==="All")return [];
  const ix=conferenceReportIndex(summary),{key,rows,caps,records,names,interrupted,complete,confNames}=ix;
  const nfmt=x=>Math.round(x).toLocaleString("en-US"),pf=x=>Math.abs(x).toFixed(1)+"%",signed=x=>(x>0?"+":x<0?"−":"")+nfmt(Math.abs(x)),pctChange=(a,b)=>100*(b/a-1);
  const label=["FBS Independents","Conference USA"].includes(name)?name:"The "+name;
  const basis=mode==="fixed"?"2026 membership tracked backward":"actual membership in each season";
  const before=complete(name,from,mode),after=complete(name,to,mode),out=[];
  const schoolName=id=>names.get(id)||rows.get(key(id,to))?.school_name||rows.get(key(id,from))?.school_name||"School "+id;
  const add=(category,headline,detail,evidence,year0,year1,score=10,quality="Descriptive")=>{
    const provisional=year0===2026||year1===2026;
    out.push({category,headline,detail:detail+(provisional?" 2026 figures are provisional.":""),evidence,period:year0===year1?String(year1):year0+"–"+year1,quality:quality+(provisional?" · provisional":""),score});
  };
  const pool=(ids,y)=>{
    const games=ids.reduce((s,id)=>s+rows.get(key(id,y)).reported_home_games,0);
    const total=ids.reduce((s,id)=>s+rows.get(key(id,y)).total_reported_attendance,0);
    return {games,total,avg:total/games};
  };
  const currentGroups=confNames(to,mode).map(n=>complete(n,to,mode)).filter(r=>r.complete&&r.avg>0).sort((a,b)=>b.avg-a.avg||a.name.localeCompare(b.name));
  const others=currentGroups.filter(r=>r.name!==name);
  if(after.complete&&after.avg>0){
    const rank=1+others.filter(r=>r.avg>after.avg).length;
    add("conference_level",label+" averaged "+nfmt(after.avg)+" per home game"+(currentGroups.length>=3?", ranking No. "+rank+" of "+currentGroups.length+" fully covered groups":"")+".",
      after.valid.length+" members and "+after.games+" reported home games; each reported game counts equally, "+basis+".",
      [["Conference / group","Schools","Home games","Avg. crowd"],...currentGroups.map(r=>[r.name,r.valid.length,r.games,nfmt(r.avg)])],to,to,12);
  }else if(after.valid.length){
    add("conference_level",label+" averaged "+nfmt(after.avg)+" among "+after.valid.length+" reporting members.",
      "Partial coverage ("+after.valid.length+" of "+after.ids.length+" qualifying members); not ranked against complete conferences. "+basis+".",
      [["Reporting member","Avg. crowd"],...after.valid.map(id=>[schoolName(id),nfmt(rows.get(key(id,to)).average_reported_attendance)])],to,to,12,"Partial coverage");
  }
  if(!level&&before.complete&&after.complete&&before.avg>0&&after.avg>0&&from<to){
    const delta=pctChange(before.avg,after.avg),shared=before.ids.filter(id=>after.ids.includes(id)&&rows.has(key(id,from))&&rows.has(key(id,to)));
    const comparable=confNames(to,mode).map(n=>[complete(n,from,mode),complete(n,to,mode)]).filter(([a,b])=>a.complete&&b.complete&&a.avg>0&&b.avg>0).map(([a,b])=>[a.name,a.avg,b.avg,pctChange(a.avg,b.avg)]).sort((a,b)=>b[3]-a[3]);
    const rank=1+comparable.filter(r=>r[3]>delta).length;
    add("conference_growth",possessive(label)+" average home attendance "+movement(delta)+" from "+from+" to "+to+".",
      nfmt(before.avg)+" to "+nfmt(after.avg)+" per game"+(comparable.length>=3?"; ranked No. "+rank+" of "+comparable.length+" groups by percentage change":"")+". Game-weighted, "+basis+". Membership and schedule mix can change.",
      [["Conference / group",String(from),String(to),"Change"],...comparable.map(([n,a,b,d])=>[n,nfmt(a),nfmt(b),(d>0?"+":d<0?"−":"")+pf(d)])],from,to,18);
    if(shared.length>=2){
      const a=pool(shared,from),b=pool(shared,to);
      let crowdEffect=0,mixEffect=0;
      const contributions=shared.map(id=>{
        const x=rows.get(key(id,from)),y=rows.get(key(id,to)),w0=x.reported_home_games/a.games,w1=y.reported_home_games/b.games;
        const effect=(w0+w1)/2*(y.average_reported_attendance-x.average_reported_attendance);
        const mix=(x.average_reported_attendance+y.average_reported_attendance)/2*(w1-w0);
        crowdEffect+=effect;mixEffect+=mix;
        return {id,x,y,effect,mix};
      }).sort((x,y)=>Math.abs(y.effect)-Math.abs(x.effect));
      const entering=after.ids.filter(id=>!before.ids.includes(id)),leaving=before.ids.filter(id=>!after.ids.includes(id));
      const memberEffect=(after.avg-before.avg)-(b.avg-a.avg);
      if(mode==="historical"&&(entering.length||leaving.length)){
        add("conference_composition",possessive(label)+" average crowd changed by "+signed(after.avg-before.avg)+" overall, versus "+signed(b.avg-a.avg)+" among continuing members.",
          shared.length+" continuing members, "+entering.length+" entering and "+leaving.length+" leaving. The difference ("+signed(memberEffect)+" per game) reflects membership composition relative to the continuing-member comparison, not a causal estimate of realignment.",
          [["Measure","Change per game"],["Full conference",signed(after.avg-before.avg)],["Continuing members",signed(b.avg-a.avg)],["Difference in composition",signed(memberEffect)],["Added",entering.map(schoolName).join(", ")||"None"],["Departed",leaving.map(schoolName).join(", ")||"None"]],from,to,20);
      }
      const best=contributions[0];
      if(Math.abs(best.effect)>=25){
        add("conference_contribution",schoolName(best.id)+"’s change in home crowds "+(best.effect>0?"added ":"subtracted ")+nfmt(Math.abs(best.effect))+" per game "+(best.effect>0?"to":"from")+" the continuing-member average—the largest contribution.",
          "Its change in average crowd accounted for "+signed(best.effect)+" of the change in the conference average, holding its share of home games at the average of the two seasons. Across all "+shared.length+" schools in both seasons, crowd changes accounted for "+signed(crowdEffect)+" and changes in the mix of home games accounted for "+signed(mixEffect)+" per game. These figures separate the two parts of the change; they do not explain why crowds changed.",
          [["Continuing member",String(from),String(to),"Crowd contribution","Game-weight contribution"],...contributions.map(({id,x,y,effect,mix})=>[schoolName(id),nfmt(x.average_reported_attendance),nfmt(y.average_reported_attendance),signed(effect),signed(mix)])],from,to,16);
      }
    }
  }
  if(after.valid.length>=3){
    const ordered=after.valid.map(id=>[id,rows.get(key(id,to)).average_reported_attendance]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
    const hi=ordered[0],lo=ordered.at(-1),sorted=ordered.map(x=>x[1]).reverse(),med=(sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2;
    add("conference_outliers",schoolName(hi[0])+" led "+(after.complete?"the conference":"reporting members")+" in average crowds ("+nfmt(hi[1])+").",
      schoolName(lo[0])+" averaged "+nfmt(lo[1])+"; the median among "+ordered.length+" qualifying members was "+nfmt(med)+". Rankings use per-game averages, not capacity.",
      [["Member","Avg. crowd"],...ordered.map(([id,v])=>[schoolName(id),nfmt(v)])],to,to,10);
  }
  function capacityGroup(g){
    const rs=g.ids.flatMap(id=>{const c=caps.get(key(id,g.y));return c&&!interrupted(id,g.y)?[c]:[]});
    const seats=rs.reduce((s,r)=>s+r.capacity,0),crowd=rs.reduce((s,r)=>s+r.attendance,0),games=rs.reduce((s,r)=>s+r.games,0),near=rs.reduce((s,r)=>s+r.near_capacity_games,0);
    return {rs,seats,crowd,games,near,util:seats?100*crowd/seats:null,full:rs.length===g.ids.length&&g.ids.length>0};
  }
  const cap=capacityGroup(after);
  if(cap.rs.length>=Math.min(3,after.ids.length)&&cap.rs.length>=Math.ceil(after.ids.length*.6)&&cap.seats>0){
    add("conference_capacity",label+" filled "+cap.util.toFixed(1)+"% of listed seats across "+cap.games+" reviewed home games.",
      "Coverage: "+cap.rs.length+" of "+after.ids.length+" member school-seasons; "+cap.near+" games reached at least 98% of nominal capacity. Near capacity does not establish a sellout; reviewed game archive scope can differ from annual credit.",
      [["Member","Reviewed games","Capacity filled","Near capacity"],...cap.rs.sort((a,b)=>b.utilization-a.utilization).map(r=>[schoolName(String(r.school_id)),r.games,(100*r.utilization).toFixed(1)+"%",r.near_capacity_games])],to,to,15,cap.full?"Descriptive":"Partial coverage");
  }
  // Within-school year-to-year changes: avoid interpreting cross-sectional
  // school size differences as an effect of winning. Use completed seasons only.
  function association(start,end){
    const sample=[];
    for(let y=Math.max(2013,start+1);y<=Math.min(2025,end);y++){
      if(y===2020||y===2021)continue;
      const a=complete(name,y-1,mode),b=complete(name,y,mode);
      for(const id of a.valid.filter(v=>b.valid.includes(v))){
        const p=records.get(key(id,y-1)),q=records.get(key(id,y));
        if(p==null||q==null||interrupted(id,y-1)||interrupted(id,y))continue;
        const x=rows.get(key(id,y-1)),z=rows.get(key(id,y));
        if(x.reported_home_games<4||z.reported_home_games<4)continue;
        sample.push({year:y,id,x:q-p,y:Math.log(z.average_reported_attendance/x.average_reported_attendance)});
      }
    }
    const corr=rs=>{if(rs.length<3)return null;const mx=rs.reduce((s,r)=>s+r.x,0)/rs.length,my=rs.reduce((s,r)=>s+r.y,0)/rs.length;let xy=0,xx=0,yy=0;for(const r of rs){xy+=(r.x-mx)*(r.y-my);xx+=(r.x-mx)**2;yy+=(r.y-my)**2}return xx>0&&yy>0?xy/Math.sqrt(xx*yy):null};
    return {sample,corr,r:corr(sample),years:[...new Set(sample.map(r=>r.year))].sort((a,b)=>a-b),schools:new Set(sample.map(r=>r.id)).size};
  }
  const eligible=a=>a.sample.length>=20&&a.schools>=4&&a.years.length>=4&&a.r!==null;
  let assoc=association(from,to),longer=false;
  if(!eligible(assoc)){assoc=association(2012,Math.min(to,2025));longer=true;}
  if(eligible(assoc)){
    const r=assoc.r,desc=Math.abs(r)<.25?"showed a weak relationship":r>0?"tended to move in the same direction":"tended to move in opposite directions";
    add("conference_performance","Changes in win percentage and attendance "+desc+" among "+name+" members.",
      "Correlation "+r.toFixed(2)+" across "+assoc.sample.length+" adjacent-season school comparisons ("+assoc.schools+" schools); compares changes in win percentage with log changes in average home attendance. Excludes restrictions and temporary/transition venues; no causal claim or significance test."+(longer?" Longer completed-season context.":""),
      [["Ending season","School comparisons","Correlation"],...assoc.years.map(y=>{const a=assoc.sample.filter(r=>r.year===y),v=assoc.corr(a);return [y,a.length,v===null?"—":v.toFixed(2)]}),["All eligible transitions",assoc.sample.length,r.toFixed(2)]],assoc.years[0]-1,assoc.years.at(-1),Math.abs(r)>=.25?14:7,"Exploratory");
  }
  if(other&&other!==name){
    const oa=complete(other,from,mode),ob=complete(other,to,mode);
    if(after.complete&&ob.complete&&after.avg>0&&ob.avg>0){
      const high=after.avg>=ob.avg?after:ob,low=high===after?ob:after;
      add("conference_compare_crowd",Math.round(high.avg)===Math.round(low.avg)?name+" and "+other+" drew nearly identical average crowds.":high.name+" drew larger average crowds than "+low.name+" ("+nfmt(high.avg)+" vs. "+nfmt(low.avg)+").",
        "Both conferences have complete qualifying member coverage; "+basis+". A larger crowd does not imply a larger share of stadium capacity filled.",
        [["Conference","Members","Games","Avg. crowd"],...[after,ob].map(g=>[g.name,g.ids.length,g.games,nfmt(g.avg)])],to,to,40);
    }
    if(!level&&from<to&&[before,after,oa,ob].every(g=>g.complete&&g.avg>0)){
      const a=pctChange(before.avg,after.avg),b=pctChange(oa.avg,ob.avg);
      const high=a>=b?name:other,low=high===name?other:name;
      add("conference_compare_growth",Math.abs(a-b)<.05?name+" and "+other+" experienced essentially the same growth.":high+" outpaced "+low+" by "+Math.abs(a-b).toFixed(1)+" percentage points in attendance growth.",
        name+" "+movement(a)+"; "+other+" "+movement(b)+". Game-weighted conference averages, "+basis+".",
        [["Conference",String(from),String(to),"Change"],[name,nfmt(before.avg),nfmt(after.avg),(a>0?"+":a<0?"−":"")+pf(a)],[other,nfmt(oa.avg),nfmt(ob.avg),(b>0?"+":b<0?"−":"")+pf(b)]],from,to,41);
    }
    const cb=capacityGroup(ob);
    if(cap.full&&cb.full&&cap.util!==null&&cb.util!==null){
      const high=cap.util>=cb.util?name:other,low=high===name?other:name;
      add("conference_compare_capacity",Math.abs(cap.util-cb.util)<.05?name+" and "+other+" filled essentially the same share of seats.":high+" filled "+Math.abs(cap.util-cb.util).toFixed(1)+" percentage points more nominal capacity than "+low+".",
        "Both groups have reviewed capacity coverage for every member. Capacity filled is total reported attendance divided by total listed seating capacity, not a sellout rate.",
        [["Conference","Reviewed games","Capacity filled"],[name,cap.games,cap.util.toFixed(1)+"%"],[other,cb.games,cb.util.toFixed(1)+"%"]],to,to,39);
    }
  }
  return out.sort((a,b)=>b.score-a.score||a.category.localeCompare(b.category));
}

// Preserve the original revision key for links to the same statistical sample.
function tellStory(x,summary){
  const n=v=>Math.round(v).toLocaleString("en-US");
  const story=(headline,detail,extra="",boost=0)=>({...x,headline,detail,score:x.score+boost,
    analysis:[extra,x.detail,"Discover highlights selected patterns across programs. Unusually large differences may be less pronounced in other seasons. These comparisons cannot establish cause."].filter(Boolean).join(" ")});
  const d=x.detail,h=x.headline;
  if(x.category==="program_performance"){
    const name=h.split("’s attendance")[0];
    const points=(x.evidence||[]).slice(1).map(([year,win,crowd])=>{
      const row=summary.schools?.find(r=>r.school_id==x.subject&&r.season==year);
      return {year:+year,w:parseFloat(win),a:row?.average_reported_attendance??Number(String(crowd).replaceAll(",",""))};
    });
    const avg=a=>a.reduce((t,r)=>t+r.a,0)/a.length;
    function compare(rows,min=3){
      const a=rows.filter(r=>r.w>50),b=rows.filter(r=>r.w<50);
      if(Math.min(a.length,b.length)<min)return null;
      return {win:avg(a),loss:avg(b),gap:100*(avg(a)/avg(b)-1),w:a.length,l:b.length};
    }
    const full=compare(points),last=points.at(-1)?.year;
    if(!full)return story(h,"Too few winning or losing seasons for a reliable comparison of the two groups. The table shows how crowds varied with each season’s final record.");
    const {win,loss,gap,w,l}=full;
    const label=g=>Math.abs(g)<.5?"about the same size":n(Math.abs(g))+"% "+(g>0?"larger":"smaller");
    const headline=name+"’s home crowds were "+label(gap)+" in winning seasons"+(Math.abs(gap)<.5?" and losing seasons.":".");
    let detail="From "+points[0].year+" to "+last+", "+name+" averaged "+n(win)+" fans per home game in "+w+" winning seasons and "+n(loss)+" in "+l+" losing seasons.";
    let extra="Each season counts equally. Seasons at .500 are excluded from the two averages. The full model includes them and uses final records, including games played after the home crowds were counted.";
    const recent=compare(points.filter(p=>p.year>=last-10));
    let best=null,single=null;
    for(const p of points){
      for(const size of [1,3,4,5]){
        const end=p.year+size-1,block=points.filter(q=>q.year>=p.year&&q.year<=end);
        if(block.length!==size||block.some(q=>q.w===50||Math.sign(q.w-50)!==Math.sign(p.w-50)))continue;
        const rest=compare(points.filter(q=>!block.includes(q)));
        if(!rest)continue;
        const shift=Math.abs(gap-rest.gap),test={start:p.year,end,shift,gap:rest.gap,block};
        if(size===1){if(!single||shift>single.shift)single=test;}
        else if(!best||shift>best.shift)best=test;
      }
    }
    const major=t=>t&&t.shift>=Math.max(5,.4*Math.abs(gap));
    let boost=0;
    if(major(single)){
      detail+=" Without "+single.start+", crowds in winning seasons were "+label(single.gap)+" compared with losing seasons.";
    }else if(major(best)){
      const records=best.block.map(p=>summary.performance?.schools?.find(r=>r.school_id==x.subject&&r.season===p.year));
      const same=records.every(r=>r&&!r.ties&&r.wins===records[0].wins&&r.losses===records[0].losses);
      detail+=" In the "+(best.block[0].w>50?"winning":"losing")+" seasons from "+best.start+" to "+best.end+", "+name+" averaged "+n(avg(best.block))+" per game"+(same?" while finishing "+records[0].wins+"–"+records[0].losses+" each year":"")+".";
      extra+=" Omitting "+best.start+"–"+best.end+", winning seasons drew crowds "+label(best.gap)+" compared with losing seasons.";
      boost=2;
    }
    if(recent&&Math.abs(recent.gap-gap)>=5){
      detail+=" Since "+(last-10)+", home crowds were "+label(recent.gap)+" in winning seasons than in losing seasons.";
      detail=detail.replace("about the same size in winning seasons than in losing seasons","about the same size in both groups");
      extra+=" Recent comparison covers "+recent.w+" winning and "+recent.l+" losing seasons.";
      boost=3;
    }
    const caps=(summary.historical_capacity?.schools||[]).filter(r=>r.school_id==x.subject&&r.annual_totals_match&&points.some(p=>p.year===r.season));
    if(caps.length>=5&&caps.filter(r=>r.utilization>=.95).length>=caps.length/2)
      detail+=" Crowds averaged at least 95% of capacity in "+caps.filter(r=>r.utilization>=.95).length+" of "+caps.length+" seasons with matching capacity data.";
    const lag=compare(points.map(p=>({...p,w:points.find(q=>q.year===p.year-1)?.w})));
    if(lag)extra+=" After "+lag.w+" winning seasons, crowds averaged "+n(lag.win)+", compared with "+n(lag.loss)+" after "+lag.l+" losing seasons. Only consecutive years are paired.";
    return story(headline,detail,extra,boost);
  }
  const amount=h.match(/([\d.]+)% (higher|lower)/);
  if(x.category==="performance"&&amount){
    const previous=h.startsWith("Previous");
    return story(previous?"How did crowds compare after a better season?":"How did crowds compare in better seasons?",
      "A winning percentage 10 points higher in "+(previous?"the previous season":"the same season")+" corresponded to "+amount[1]+"% "+amount[2]+" home attendance. "+(previous?"The comparison accounts for the current season’s record.":"Final records include games played after fans went to the stadium."));
  }
  const effect=h.match(/([\d.]+) percentage points (higher|lower)/);
  if(effect&&["form","rivalry_model"].includes(x.category)){
    const rivalry=x.category==="rivalry_model";
    return story(rivalry?"How much fuller were stadiums for rivalry games?":"Did the "+(h.startsWith("Host")?"home team’s":"visiting team’s")+" record matter on game day?",
      "Crowds filled "+effect[1]+" percentage points "+(effect[2]==="higher"?"more":"less")+" of stadium capacity "+(rivalry?"for listed rivalries than for other matchups.":"when the "+(h.startsWith("Host")?"home":"visiting")+" team entered with a winning percentage 10 points higher.")+" The model compares games at the same school in the same season.");
  }
  const m=d.match(/([\d.]+) percentage points (above|below).*?same direction in (\d+) of (\d+)/);
  if(m&&["visitor_model","expectation"].includes(x.category)){
    const visits=d.match(/Across (\d+) forward-tested visits to (\d+)/);
    if(!visits)return story(h,"The gap ran in the same direction in "+m[3]+" of "+m[4]+" seasons. The estimate accounts for past crowds, team records, rivalries and scheduling.");
    return story(h,(visits?"Across "+visits[1]+" visits to "+visits[2]+" schools, crowds filled ":"On average, crowds filled ")+m[1]+" percentage points "+(m[2]==="above"?"more":"less")+" of capacity than expected. That pattern held in "+m[3]+" of "+m[4]+" seasons.");
  }
  const seats=d.match(/^([\d.]+)% of nominal seats across (\d+).*?; (\d+) reached/);
  if(seats)return story(h.replace("nominal seating","stadium capacity"),"Crowds averaged "+seats[1]+"% of capacity across "+seats[2]+" regular-season games. "+(+seats[3]?"Attendance reached at least 98% of capacity in "+seats[3]+" of those games.":"No game reached 98% of capacity."));
  if(x.category==="resilience")return story(h,"The comparison starts after the home team has played three games. Games at .500 are excluded.");
  if(x.category==="capacity_change")return story(h,d.split("; utilization")[0].replace(/^(.*?) versus (.*?): /,"Between $1 and $2, ").replace("nominal seats per eligible regular home game","average capacity").replace("; reported crowds from", ". Average crowds changed from")+".");
  return story(h,d);
}
