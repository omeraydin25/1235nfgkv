import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { poissonPmf } from "./model";
type PortalFixture = { startTime?: string; status?: { isFinished?: boolean }; league?: { name?: string }; participants?: { name?: string; role?: string }[]; score?: { halfTimeHome?: number | null; halfTimeAway?: number | null } };
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
let cache: PortalFixture[] | null = null;
function load(): PortalFixture[] {
 if (cache) return cache;
 try { const p=join(process.cwd(),"data","portal.json"); const j=JSON.parse(readFileSync(p,"utf8")); return cache=Array.isArray(j.fixtures)?j.fixtures:[]; }
 catch { return cache=[]; }
}
function avg(team:string, role:"home"|"away", cutoff:number) {
 const key=norm(team);
 const rows=load().filter(f=>f.status?.isFinished && Number.isFinite(f.score?.halfTimeHome) && Number.isFinite(f.score?.halfTimeAway) && new Date(f.startTime||0).getTime()<cutoff && (f.participants||[]).some(t=>t.role===role&&norm(t.name||"")===key)).sort((a,b)=>(b.startTime||"").localeCompare(a.startTime||"")).slice(0,10);
 if(rows.length<3) return null;
 const scored=rows.reduce((n,f)=>{const h=f.participants?.find(t=>t.role==="home");const home=norm(h?.name||"")===key;return n+(home?f.score!.halfTimeHome!:f.score!.halfTimeAway!);},0)/rows.length;
 const conceded=rows.reduce((n,f)=>{const h=f.participants?.find(t=>t.role==="home");const home=norm(h?.name||"")===key;return n+(home?f.score!.halfTimeAway!:f.score!.halfTimeHome!);},0)/rows.length;
 return {scored,conceded,n:rows.length};
}
export function halfTimeForecast(home:string,away:string,kickoff:string) {
 const cutoff=new Date(kickoff).getTime();
 const h=avg(home,"home",cutoff), a=avg(away,"away",cutoff);
 if(!h||!a) return null;
 const lh=Math.max(.15,Math.min(2.2,(h.scored+a.conceded)/2));
 const la=Math.max(.15,Math.min(2.2,(a.scored+h.conceded)/2));
 let homeWin=0,draw=0,awayWin=0,over05=0,over15=0;
 for(let x=0;x<=6;x++)for(let y=0;y<=6;y++){const q=poissonPmf(x,lh)*poissonPmf(y,la);if(x>y)homeWin+=q;else if(x===y)draw+=q;else awayWin+=q;if(x+y>=1)over05+=q;if(x+y>=2)over15+=q;}
 return {homeWin,draw,awayWin,over05,over15,xgHome:lh,xgAway:la,homeMatches:h.n,awayMatches:a.n};
}
