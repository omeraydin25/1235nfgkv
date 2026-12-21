// Manual refresh trigger: fetch the current real-world fixture feed on this commit.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const TZ = "Europe/Istanbul";
const OUTPUT = "public/data/match-feed.json";
const LEAGUES = [
  ["tur.1", "Türkiye Süper Lig"], ["tur.2", "Türkiye 1. Lig"],
  ["eng.1", "İngiltere Premier Lig"], ["eng.2", "İngiltere Championship"],
  ["esp.1", "İspanya La Liga"], ["esp.2", "İspanya Segunda División"],
  ["ger.1", "Almanya Bundesliga"], ["ger.2", "Almanya 2. Bundesliga"],
  ["ita.1", "İtalya Serie A"], ["ita.2", "İtalya Serie B"],
  ["fra.1", "Fransa Ligue 1"], ["fra.2", "Fransa Ligue 2"],
  ["ned.1", "Hollanda Eredivisie"], ["por.1", "Portekiz Primeira Liga"],
  ["bel.1", "Belçika Pro League"], ["sco.1", "İskoçya Premiership"],
  ["usa.1", "ABD MLS"], ["mex.1", "Meksika Liga MX"],
  ["bra.1", "Brezilya Serie A"], ["arg.1", "Arjantin Primera División"],
  ["aus.1", "Avustralya A-League"], ["jpn.1", "Japonya J1 League"],
  ["kor.1", "Güney Kore K League 1"], ["saudi.1", "Suudi Arabistan Pro League"],
  ["uefa.champions", "UEFA Şampiyonlar Ligi"], ["uefa.europa", "UEFA Avrupa Ligi"],
  ["uefa.europa.conf", "UEFA Konferans Ligi"],
  ["conmebol.libertadores", "Copa Libertadores"],
  ["conmebol.sudamericana", "Copa Sudamericana"],
];
const dateKey = (d) => new Intl.DateTimeFormat("en-CA", {timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
const now = new Date();
const today = dateKey(now);
const endDate = new Date(Date.now()+7*86400000);
const compact = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("en").replace(/[^a-z0-9]/g,"");
const read = (p,f) => {try{return JSON.parse(readFileSync(p,"utf8"))}catch{return f}};
const roster = read("data/leagues-2026.json",{});
const elo = new Map();
for (const team of Object.values(roster).flat()) {
  if (team?.club && Number.isFinite(team.elo)) elo.set(compact(team.club),team.elo);
}
function teamElo(name) {
  const key=compact(name);
  if(elo.has(key)) return elo.get(key);
  for(const [n,v] of elo) if(n.includes(key)||key.includes(n)) return v;
  return 1600;
}
function poisson(k,l){let p=Math.exp(-l);for(let i=1;i<=k;i++)p*=l/i;return p;}
function probabilities(home,away,ratio=1){
  const diff=(teamElo(home)-teamElo(away))/400;
  const lh=Math.max(.25,Math.min(3.5,(1.42+diff*1.15)*ratio));
  const la=Math.max(.25,Math.min(3.5,(1.18-diff*1.15)*ratio));
  let h=0,d=0,a=0;
  for(let x=0;x<=8;x++)for(let y=0;y<=8;y++){
    const p=poisson(x,lh)*poisson(y,la);
    if(x>y)h+=p;else if(x===y)d+=p;else a+=p;
  }
  const total=h+d+a;
  return {home:h/total,draw:d/total,away:a/total,xgHome:lh,xgAway:la};
}
async function fetchLeague(slug,label,startDay,endDay){
  const url=new URL(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard`);
  url.searchParams.set("dates",startDay.replaceAll("-","")+"-"+endDay.replaceAll("-",""));
  url.searchParams.set("limit","100");
  const response=await fetch(url,{headers:{"user-agent":"Mozilla/5.0 NEXCODE-MatchCenter/1.0"},signal:AbortSignal.timeout(20000)});
  if(!response.ok) throw new Error(`${slug}: HTTP ${response.status} ${ (await response.text()).slice(0,160) }`);
  const data=await response.json();
  return (data.events||[]).map(event=>{
    const comp=event.competitions?.[0];
    const home=comp?.competitors?.find(c=>c.homeAway==="home");
    const away=comp?.competitors?.find(c=>c.homeAway==="away");
    if(!home||!away||!event.date) return null;
    const status=event.status||comp.status||{};
    const type=status.type||{};
    const state=type.state||"pre";
    const date=new Date(event.date);
    const hs=home.score==null?null:Number(home.score), as=away.score==null?null:Number(away.score);
    const isLive=state==="in", finished=state==="post"||type.completed===true;
    const lines=home.linescores||[];
    const halfTimeHome=lines.length?Number(lines[0].value??lines[0].displayValue):null;
    const awayLines=away.linescores||[];
    const halfTimeAway=awayLines.length?Number(awayLines[0].value??awayLines[0].displayValue):null;
    const homeName=home.team?.displayName||home.team?.name||"Ev sahibi";
    const awayName=away.team?.displayName||away.team?.name||"Deplasman";
    const model=probabilities(homeName,awayName);
    return {
      id:`espn:${event.id}`,date:date.toISOString(),day:dateKey(date),
      league:label,status:type.name||"Scheduled",statusName:state==="in"?"Canlı":finished?"Maç tamamlandı":type.shortDetail||type.detail||"Başlamadı",
      live:isLive,finished,minute:isLive&&Number.isFinite(Number(status.displayClock?.split(":")[0]))?Number(status.displayClock.split(":")[0]):null,
      home:{name:homeName,logo:home.team?.logo||home.team?.logos?.[0]?.href||null},
      away:{name:awayName,logo:away.team?.logo||away.team?.logos?.[0]?.href||null},
      score:{home:hs,away:as},
      halfTime:{home:Number.isFinite(halfTimeHome)?halfTimeHome:null,away:Number.isFinite(halfTimeAway)?halfTimeAway:null},
      probabilities:model,events:(comp.details||[]).map(e=>({minute:e.clock?.displayValue?Number.parseInt(e.clock.displayValue,10):null,type:e.type?.text||e.type?.description||"Olay",player:e.athletesInvolved?.[0]?.displayName||null,team:e.team?.displayName||""})),
    };
  }).filter(Boolean);
}
const days=Array.from({length:31},(_,i)=>dateKey(new Date(Date.now()+i*86400000)));
const through=days[days.length-1];
const results=await Promise.allSettled(LEAGUES.map(([slug,label])=>fetchLeague(slug,label,days[0],through)));
const fixtures=results.flatMap(r=>r.status==="fulfilled"?r.value:[]);
const errors=results.filter(r=>r.status==="rejected").map(r=>String(r.reason?.message||r.reason));
const unique=new Map();
for(const f of fixtures) if(f.day>=today&&f.day<=through) unique.set(f.id,f);
// Hide stale scheduled entries retained by some scoreboards after kickoff.
const sorted=[...unique.values()]
  .filter((f) => f.day >= today)
  .filter((f) => f.live || f.finished || new Date(f.date).getTime() >= Date.now() - 15 * 60_000)
  .sort((a,b)=>a.date.localeCompare(b.date));
if(!sorted.length){
  const old=read(OUTPUT,null);
  if(old?.fixtures?.length) {
    const tomorrow=dateKey(new Date(Date.now()+86400000));
    const through=days[days.length-1];
    old.updatedAt=new Date().toISOString();
    old.dates={today,tomorrow,through};
    old.sourceErrors=errors;
    writeFileSync(OUTPUT,JSON.stringify(old,null,2)+"\n");
    console.warn("ESPN returned no fixtures; keeping the last known-good matches and refreshing the date labels.");
    process.exit(0);
  }
  if(errors.length) {
    console.error("ESPN is temporarily unavailable and no previous fixture feed exists: "+errors.join("; "));
    process.exit(0);
  }
}
mkdirSync("public/data",{recursive:true});
writeFileSync(OUTPUT,JSON.stringify({
  updatedAt:new Date().toISOString(),provider:"ESPN scoreboard",
  dates:{today,tomorrow:dateKey(new Date(Date.now()+86400000)),through},
  fixtures:sorted,sourceErrors:errors,
},null,2)+"\n");
console.log(`Saved ${sorted.length} real fixtures from ESPN across ${LEAGUES.length} competitions for 31 days. Source errors: ${errors.length}.`);
