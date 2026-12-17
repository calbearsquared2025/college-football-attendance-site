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
  for(const a of groups(rows,g=>g.schoolId)){
    const g=a[0],name=g.school,f={host:g.schoolId},n=a.length;
    const venueContext=disruptions.some(d=>String(d.school_id)===String(g.schoolId)&&["temporary_venue","venue_transition","capacity_change"].includes(d.kind)&&a.some(x=>x.season>=Number(d.from_year)&&x.season<=Number(d.to_year)));
    const schoolFact=(category,filters,group,headline,detail,magnitude,count,consistency=1,sample=a)=>{
      if(venueContext&&["concentration","dependence","capacity","consistency","spread"].includes(category))return;
      add(category,filters,group,headline,detail+(venueContext?" This period includes documented stadium or capacity changes.":""),magnitude,count,consistency,false,sample);
    };
    const seasons=groups(a,g=>g.season).sort((a,b)=>a[0].season-b[0].season);
    const p=crowdProfile(a),lo=Math.min(...a.map(g=>g.attendance)),hi=Math.max(...a.map(g=>g.attendance));
    // Require the whole available host season, not a filtered subset. Capacity claims do not use estimated seating.
    if(seasons.length===1&&n>=5&&lo>0&&[0,1,2,3].includes(g.capacityClass)&&a.length===games.filter(x=>x.schoolId===g.schoolId&&x.season===g.season).length){
      if(g.capacityClass===3)schoolFact("capacity",f,"week",`${name} sold out every reported home game.`,`The school confirmed sellouts across ${n} games, averaging ${fmt(p.avg)} spectators.`,30,n);
      else if((hi-lo)/lo<.01)schoolFact("consistency",f,"week",`${name} drew remarkably consistent home crowds.`,`Attendance varied by less than 1% across ${n} games, averaging ${fmt(p.avg)}. That may suggest capacity crowds.`,20,n);
    }
    if(n>=6&&p.cv!=null){
      if(p.cv>=25&&lo>0&&hi/lo>=2)schoolFact("spread",f,"distribution",
        `${name}’s largest home crowd was ${(hi/lo).toFixed(1)} times its smallest.`,
        `Crowds ranged from ${fmt(lo)} to ${fmt(hi)}, averaging ${fmt(p.avg)} across ${n} games.`,p.cv,n);
      if(n<=9&&seasons.length===1&&p.trim<.86*p.avg)schoolFact("concentration",f,"week",
        `${name}’s biggest games drove its home average.`,
        `Two games accounted for ${pct(p.share)} of total attendance. Without them, the average falls from ${fmt(p.avg)} to ${fmt(p.trim)}.`,100*(1-p.trim/p.avg),n);
    }
    if(n>=6){
      const sorted=[...a].sort((x,y)=>y.attendance-x.attendance),best=sorted[0];
      if(best.attendance>sorted[1].attendance*1.10&&best.attendance>1.25*p.avg)
        schoolFact("peak",f,"season",`${name} drew its biggest crowd against ${best.opponent}.`,
          `${fmt(best.attendance)} spectators in ${best.season}, ${pct(change(p.avg,best.attendance))} above the ${n}-game average.`,change(p.avg,best.attendance),n);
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
        schoolFact("dependence",f,"season",`${name}’s biggest games became more important to its attendance average.`,
          `Removing the two biggest games each year lowered the average by ${pct(reduction(early))} in the first three seasons and ${pct(reduction(late))} in the last three.`,reduction(late),6,1,[...early.flat(),...late.flat()]);
    }
    const d=change(average(first),average(last));
    if(Math.abs(d)>=15&&Math.min(first.length,last.length)>=6)
      schoolFact("change",f,"season",`${name}’s home attendance ${movement(d)} from ${y} to ${z}.`,
        `Average crowds went from ${fmt(average(first))} to ${fmt(average(last))}.`,d,first.length+last.length,1,[...first,...last]);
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
  const editorialWeight={rivalry:2.2,matchup:1.6,eras:1.6,change:1.5,calendar:1.3,concentration:1.3,spread:.7,peak:.5,consistency:.5,capacity:.7};
  const weights=choices.map(x=>x.score/counts.get(x.category)*(editorialWeight[x.category]??1)*(recent.at(-1)?.category===x.category?.15:1));
  let point=random()*weights.reduce((s,w)=>s+w,0);
  return choices.find((_,i)=>(point-=weights[i])<=0)??choices.at(-1);
}

// Use the same discovery representation on the national and program surfaces.
// Model results have an explicit, precomputed sample window; never relabel a
// historical model as a result calculated on a narrow selected period.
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
    text:x.headline+" "+x.detail+" "+x.from_year+"–"+x.to_year}));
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

