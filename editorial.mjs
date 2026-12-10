import {isFullyComparable} from "./model.mjs";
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

function national({from,to,rows,level=false}){const eligible=rows.filter(r=>level?finite(r.after?.average_reported_attendance)&&finite(r.after?.total_reported_attendance)&&r.after.reported_home_games>0:qualified(r.before)&&qualified(r.after)&&r.before.average_reported_attendance>0);const pool=k=>{let games=eligible.reduce((s,r)=>s+r[k].reported_home_games,0);return games?eligible.reduce((s,r)=>s+r[k].total_reported_attendance,0)/games:null};if(!eligible.length)return null;const end=pool("after"),start=level?null:pool("before"),delta=change(start,end),n=eligible.length;const suffix="";if(level)return candidate("national.level",10,`Reporting FBS schools averaged ${fmt(end)} spectators per home game in ${to}${suffix}.`,{end,n});if(delta===null)return null;const up=eligible.filter(r=>r.after.average_reported_attendance>r.before.average_reported_attendance).length,down=eligible.filter(r=>r.after.average_reported_attendance<r.before.average_reported_attendance).length,flat=n-up-down;const detail=up>down?`${up} of ${n} comparable schools drawing larger crowds`:down>up?`${down} of ${n} comparable schools drawing smaller crowds`:up===0?`all ${n} comparable schools unchanged`:`${up} schools drawing larger crowds and ${down} drawing smaller crowds${flat?`, with ${flat} unchanged`:""}`;const contrast=(visibleChange(delta)>0&&down>up)||(visibleChange(delta)<0&&up>down);return candidate("national.change",10,`Average FBS home attendance ${movement(delta)} from ${from} to ${to}${suffix}, ${contrast?"despite ":"with "}${detail}.`,{start,end,delta,n,up,down,flat})}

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
        : `${focus.name} averaged ${fmt(Math.abs(v))} ${v>0?"more":"fewer"} spectators per home game than ${o.name} in ${to}.`,{v});
    }
    if(others.length>1){
      const above=others.filter(o=>Math.round(end)>Math.round(o.end)),tied=others.filter(o=>Math.round(end)===Math.round(o.end)),below=others.filter(o=>Math.round(end)<Math.round(o.end));
      const relation=above.length===others.length?`more than ${comparisonNames(above,others.length)}`:below.length===others.length?`fewer than ${comparisonNames(below,others.length)}`:tied.length===others.length?`roughly the same as ${comparisonNames(tied,others.length)}`:
        [above.length?`more than ${comparisonNames(above,others.length)}`:null,below.length?`fewer than ${comparisonNames(below,others.length)}`:null,tied.length?`roughly the same as ${comparisonNames(tied,others.length)}`:null].filter(Boolean).join(" but ");
      return candidate("history.level.multi",80,`${focus.name} averaged ${fmt(end)} spectators per home game in ${to}, ${relation}.`,{above:above.length,tied:tied.length});
    }
    return candidate("history.level",10,`${focus.name} averaged ${fmt(end)} spectators per home game in ${to}.`,{end});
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
  const previous=focus.data.filter(p=>p.year>=to-10&&p.year<to&&p.valid&&finite(p.average));
  if(previous.length>=8){
    const hi=Math.max(...previous.map(p=>p.average)),lo=Math.min(...previous.map(p=>p.average)),first=Math.min(...previous.map(p=>p.year));
    if(end>hi&&end-hi>=500)c.push(candidate("history.high",70,`${focus.name} averaged ${fmt(end)} spectators per home game in ${to}, its highest figure in the available data since ${first}.`,{end,hi,coverage:previous.length}));
    if(end<lo&&lo-end>=500)c.push(candidate("history.low",70,`${focus.name} averaged ${fmt(end)} spectators per home game in ${to}, its lowest figure in the available data since ${first}.`,{end,lo,coverage:previous.length}));
  }
  if(finite(nationalChange)&&Math.sign(delta)!==Math.sign(nationalChange)&&Math.abs(delta)>=1&&Math.abs(nationalChange)>=1)
    c.push(candidate("history.divergence",50,`${possessive(focus.name)} attendance ${movement(delta)} from ${from} to ${to}, while the comparable FBS average ${movement(nationalChange)}.`,{delta,nationalChange}));
  c.push(candidate("history.change",10,`${possessive(focus.name)} average home attendance ${movement(delta)} from ${from} to ${to}.`,{delta}));
  return pick(c);
}

function season({name,year,games,expected,benchmark=null}){if(!Array.isArray(games)||games.length<5||games.length!==expected||games.some(g=>!finite(g.attendance)||g.attendance<0)||new Set(games.map(g=>g.date+"|"+g.opponent)).size!==games.length)return null;let ordered=[...games].sort((a,b)=>a.date.localeCompare(b.date)),sorted=[...ordered].sort((a,b)=>b.attendance-a.attendance),n=games.length,avg=a=>a.reduce((s,g)=>s+g.attendance,0)/a.length,mean=avg(games),top=avg(sorted.slice(0,2)),rest=avg(sorted.slice(2)),half=Math.floor(n/2),first=avg(ordered.slice(0,half)),last=avg(ordered.slice(-half)),c=[];if(rest>0&&top/rest>=1.35){let [a,b]=sorted,shared=a.attendance===b.attendance;const label=shared?`${fmt(a.attendance)} spectators against both ${a.opponent} and ${b.opponent}`:`an average of ${fmt(top)} spectators against ${a.opponent} and ${b.opponent}`;c.push(candidate("season.concentration",90,`${name} drew ${label}, compared with ${fmt(rest)} per game across its other ${["zero","one","two","three","four","five","six","seven","eight"][n-2]??(n-2)} reported home games.`,{top,rest,n,mean}));}if(first>0&&Math.abs(last/first-1)>=.15)c.push(candidate("season.trajectory",80,`${possessive(name)} last ${words(half)} reported home games averaged ${pct(100*(last/first-1))} ${last<first?"fewer":"more"} spectators than its first ${words(half)}.`,{first,last,half}));let high=sorted[0],low=sorted.at(-1);if(low.attendance>0&&high.attendance/low.attendance>=2)c.push(candidate("season.range",70,`${possessive(name)} reported home crowds ranged from ${fmt(low.attendance)} against ${low.opponent} to ${fmt(high.attendance)} against ${high.opponent}.`,{high:high.attendance,low:low.attendance}));if(mean>0){let out=[high,low].sort((a,b)=>Math.abs(b.attendance-mean)-Math.abs(a.attendance-mean))[0];if(Math.abs(out.attendance/mean-1)>=.3)c.push(candidate("season.outlier",60,`${possessive(name)} crowd of ${fmt(out.attendance)} against ${out.opponent} was ${pct(100*(out.attendance/mean-1))} ${out.attendance>mean?"above":"below"} its reported home-game average.`,{mean,attendance:out.attendance}));if(n>=6&&games.every(g=>Math.abs(g.attendance/mean-1)<=.03))c.push(candidate("season.consistency",40,`${possessive(name)} reported home crowds were consistent in ${year}, all within 3% of its ${fmt(mean)} season average.`,{mean,n}));}if(benchmark&&finite(benchmark.first)&&finite(benchmark.last)&&benchmark.first>0&&first>0){let a=change(first,last),b=change(benchmark.first,benchmark.last);if(Math.sign(a)!==Math.sign(b)&&Math.abs(a)>=15&&Math.abs(b)>=15)c.push(candidate("season.benchmark",85,`${possessive(name)} average crowd ${movement(a)} between the first and last ${half} reported home games, while the matched-period benchmark ${movement(b)}.`,{a,b}));}return pick(c)}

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
      return candidate("conference.single.change",30,`${label(top.name)} average home attendance ${movement(top.delta)} from ${from} to ${to}, reaching ${fmt(top.end)} spectators per game${membership}.`,{leader,top,comparable});
    return candidate("conference.level",20,`${label(leader.name)} averaged ${fmt(leader.end)} spectators per home game in ${to}${membership}.`,{leader});
  }
  if(!level&&comparable>=2&&Math.abs(top.delta-changes[1].delta)>=.1){
    const other=changes.filter(r=>r.name!==top.name);
    if(visibleChange(top.delta)>0&&other.every(r=>visibleChange(r.delta)<0)){
      return candidate("conference.divergence",90,`${label(top.name)} ${top.name==="FBS Independents"?"were":"was"} the only ${independent?"group":"conference"} among ${scope(comparable,"growth")} to draw larger crowds from ${from} to ${to}, with attendance rising ${pct(top.delta)}${membership}.`,{top,comparable});
    }
    const growth=visibleChange(top.delta)>0?`largest increase (${pct(top.delta)})`:visibleChange(top.delta)<0?`smallest decline (${pct(top.delta)})`:"smallest decline (essentially unchanged)";
    if(ties.length===1&&top.name===leader.name&&valid.length===comparable)
      return candidate("conference.doubleLeader",80,`${label(leader.name)} led ${scope(valid.length,"growth")} in ${to} at ${fmt(leader.end)} spectators per game and had the ${growth} since ${from}${membership}.`,{leader,top,comparable});
    return candidate("conference.growth",70,`${label(top.name)} had the ${growth} among ${scope(comparable,"growth")} from ${from} to ${to}${membership}.`,{top,comparable});
  }
  if(ties.length>1)return candidate("conference.level.tie",30,`${headlineName(listNames(ties.map(r=>conferenceName(r.name))))} drew essentially equal crowds, leading ${scope(valid.length,"level")} in ${to} at ${fmt(leader.end)} spectators per game${membership}.`,{ties:ties.map(r=>r.name)});
  return candidate("conference.level",20,`${label(leader.name)} led ${scope(valid.length,"level")} with ${fmt(leader.end)} spectators per home game in ${to}${membership}.`,{leader});
}

export {qualified,national,historical,season,conferences};
