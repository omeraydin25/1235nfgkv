import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { poissonPmf } from "../lib/model";
const file=join(process.cwd(),"data","results-2026.json");
const raw=JSON.parse(readFileSync(file,"utf8"));
const rows=Object.values(raw.results||{}).filter((r:any)=>r&&Number.isFinite(Date.parse(r.date))&&Number.isInteger(r.hg)&&Number.isInteger(r.ag)).sort((a:any,b:any)=>a.date.localeCompare(b.date));
const form=new Map<string,any[]>();
const norm=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const scores=(lh:number,la:number)=>{let p=[0,0,0];let total=0;for(let h=0;h<=8;h++)for(let a=0;a<=8;a++){const q=poissonPmf(h,lh)*poissonPmf(a,la);total+=q;if(h>a)p[0]+=q;else if(h===a)p[1]+=q;else p[2]+=q;}return p.map(x=>x/total);};
let n=0,brier=0,logloss=0;
for(const r of rows as any[]){const date=Date.parse(r.date);if(date>Date.now())continue;const h=form.get(norm(r.home))||[],a=form.get(norm(r.away))||[];if(h.length<3||a.length<3){for(const [t,gf,ga] of [[r.home,r.hg,r.ag],[r.away,r.ag,r.hg]]){const k=norm(t as string),v=form.get(k)||[];v.push({gf,ga,date});form.set(k,v);}continue;}
 const recent=(v:any[])=>v.slice(-10);const hs=recent(h),as=recent(a);
 const avg=(v:any[],k:string)=>v.reduce((s,x)=>s+x[k],0)/v.length;
 const lh=Math.max(.25,Math.min(3,(avg(hs,"gf")+avg(as,"ga"))/2));
 const la=Math.max(.25,Math.min(3,(avg(as,"gf")+avg(hs,"ga"))/2));
 const p=scores(lh,la),actual=r.hg>r.ag?0:r.hg===r.ag?1:2;
 brier+=p.reduce((s,x,i)=>s+(x-(i===actual?1:0))**2,0);
 logloss-=Math.log(Math.max(1e-9,p[actual]));n++;
 for(const [t,gf,ga] of [[r.home,r.hg,r.ag],[r.away,r.ag,r.hg]]){const k=norm(t as string),v=form.get(k)||[];v.push({gf,ga,date});form.set(k,v);}
}
const report={generatedAt:new Date().toISOString(),method:"walk-forward rolling goals-for/against Poisson baseline; only earlier completed results",matches:n,brierScore:n?brier/n:null,logLoss:n?logloss/n:null,excludedFutureResults:rows.filter((r:any)=>Date.parse(r.date)>Date.now()).length,note:"This is a baseline diagnostic, not a validation of the Elo + Dixon-Coles model."};
mkdirSync(join(process.cwd(),"public","data"),{recursive:true});
writeFileSync(join(process.cwd(),"public","data","backtest-report.json"),JSON.stringify(report,null,2)+"\n");
console.log(report);
