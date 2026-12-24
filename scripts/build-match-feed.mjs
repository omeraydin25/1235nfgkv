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
  ["egy.1", "Mısır Premier Lig"], ["aze.1", "Azerbaycan Premier Lig"],
  ["tha.1", "Tayland Premier Lig"], ["tun.1", "Tunus Ligue 1"],
  ["omn.1", "Umman Profesyonel Lig"], ["alg.1", "Cezayir Ligue 1"],
  ["wal.1", "Galler Cymru Premier"], ["eng.trophy", "İngiltere EFL Trophy"],
  ["ita.super_cup", "İtalya Süper Kupası"],
["ksa.1", "Suudi Arabistan Pro League"],
  ["rou.1", "Romanya Liga I"], ["idn.1", "Endonezya Liga 1"],
  ["ind.1", "Hindistan Super League"], ["cyp.1", "Kıbrıs 1. Lig"],
  ["eng.3", "İngiltere League One"], ["eng.4", "İngiltere League Two"],
  ["uefa.champions", "UEFA Şampiyonlar Ligi"], ["uefa.europa", "UEFA Avrupa Ligi"],
  ["uefa.europa.conf", "UEFA Konferans Ligi"],
  ["conmebol.libertadores", "Copa Libertadores"],
  ["conmebol.sudamericana", "Copa Sudamericana"],
  ["eng.fa", "İngiltere FA Cup"],
  ["eng.league_cup", "İngiltere EFL Cup"],
  ["esp.copa_del_rey", "İspanya Kral Kupası"],
  ["ita.coppa_italia", "İtalya Kupası"],
  ["ger.dfb_pokal", "Almanya DFB-Pokal"],
  ["fra.coupe_de_france", "Fransa Kupası"],
  // Additional competitions missing from the previous feed (holiday fixtures included).
  ["tur.cup", "Türkiye Kupası"],
  ["irn.1", "İran Pro Lig"], ["irq.1", "Irak Stars League"],
  ["jor.1", "Ürdün Pro Lig"], ["mar.1", "Fas Botola Pro"],
  ["uae.1", "BAE Pro Lig"], ["isr.1", "İsrail Ligleri"],
  ["alb.1", "Arnavutluk Superliga"], ["lby.1", "Libya Premier Lig"],
  ["vnm.1", "Vietnam V-League"], ["bfa.1", "Burkina Faso Premier Lig"],
  ["tan.1", "Tanzanya Premier Lig"], ["egy.2", "Mısır 2. Lig"],
];
const dateKey = (d) => new Intl.DateTimeFormat("en-CA", {timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
const now = new Date();
const today = dateKey(now);
const endDate = new Date(Date.now()+7*86400000);
const compact = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("en").replace(/[^a-z0-9]/g,"");
const read = (p,f) => {try{return JSON.parse(readFileSync(p,"utf8"))}catch{return f}};
const roster = read("data/leagues-2026.json",{});
const elo = new Map();
const aliases = {
  "Manchester City":"Man City", "Manchester United":"Man United",
  "Athletic Club":"Bilbao", "Atletico Madrid":"Atletico",
  "Real Betis":"Betis", "Real Sociedad":"Sociedad",
  "Paris Saint-Germain":"Paris SG", "Bayern Munich":"Bayern",
  "Borussia Dortmund":"Dortmund", "AC Milan":"Milan",
  "AS Roma":"Roma", "FC Porto":"Porto",
};
try {
  const csv = readFileSync("data/clubelo-latest.csv", "utf8").trim().split(/\r?\n/);
  for (const line of csv.slice(1)) {
    const fields = line.split(",");
    const club = fields[1];
    const rating = Number(fields[4]);
    if (club && Number.isFinite(rating)) elo.set(compact(club), rating);
  }
} catch { /* Keep roster-based ratings if the global ClubElo file is unavailable. */ }
for (const team of Object.values(roster).flat()) {
  if (team?.club && Number.isFinite(team.elo)) elo.set(compact(team.club),team.elo);
}
function teamElo(name) {
  const key=compact(aliases[name] || name);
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
async function fetchLeague(slug,label,day){
  const url=new URL(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard`);
  url.searchParams.set("dates",day.replaceAll("-",""));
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
// Fetch today's, tomorrow's and the following day's real fixtures.
const days=Array.from({length:3},(_,i)=>dateKey(new Date(Date.now()+i*86400000)));
const through=days[days.length-1];
const requests=LEAGUES.flatMap(([slug,label])=>days.map(day=>({slug,label,day})));
const results = new Array(requests.length);
let cursor = 0;
async function worker() {
  while (cursor < requests.length) {
    const index = cursor++;
    const {slug,label,day} = requests[index];
    try { results[index] = {status:"fulfilled", value:await fetchLeague(slug,label,day)}; }
    catch (reason) { results[index] = {status:"rejected", reason}; }
  }
}
await Promise.all(Array.from({length:8},()=>worker()));
const fixtures=results.flatMap(r=>r.status==="fulfilled"?r.value:[]);
const errors=results.filter(r=>r.status==="rejected").map(r=>String(r.reason?.message||r.reason));
const unique=new Map();
for(const f of fixtures) if(f.day>=today&&f.day<=through) unique.set(f.id,f);
// Hide stale scheduled entries retained by some scoreboards after kickoff.
const sorted=[...unique.values()]
  .filter((f) => f.day >= today)
  .filter((f) => !f.finished)
  .filter((f) => f.live || new Date(f.date).getTime() >= Date.now() - 15 * 60_000)
  .sort((a,b)=>a.date.localeCompare(b.date));
mkdirSync("public/data",{recursive:true});
writeFileSync(OUTPUT,JSON.stringify({
  updatedAt:new Date().toISOString(),provider:"ESPN scoreboard",
  dates:{today,tomorrow:dateKey(new Date(Date.now()+86400000)),through},
  fixtures:sorted,sourceErrors:errors,
},null,2)+"\n");
console.log(`Saved ${sorted.length} real fixtures from ESPN across ${LEAGUES.length} competitions for 3 days. Source errors: ${errors.length}.`);
