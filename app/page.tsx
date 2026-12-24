"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Fixture = {
  id: string; date: string; league: string; status: string; statusName: string;
  live: boolean; finished: boolean; minute: number | null;
  home: { name: string; logo: string | null }; away: { name: string; logo: string | null };
  score: { home: number | null; away: number | null };
  halfTime: { home: number | null; away: number | null };
  probabilities: { home: number; draw: number; away: number; xgHome: number; xgAway: number } | null;
  events: { minute: number | null; type: string | null; player: string | null; team: string }[];
};
type Feed = { updatedAt: string; provider: string; dates: { today: string; tomorrow: string; through?: string }; fixtures: Fixture[] };

const leagueNames: Record<string,string> = {
  "Premier League":"İngiltere Premier Lig", "La Liga":"İspanya La Liga",
  "Serie A":"İtalya Serie A", "Bundesliga":"Almanya Bundesliga", "Ligue 1":"Fransa Ligue 1",
};
const dateLabel = (date: string) => new Intl.DateTimeFormat("tr-TR", { weekday:"long", day:"numeric", month:"long", timeZone:"Europe/Istanbul" }).format(new Date(date));
const timeLabel = (date: string) => new Intl.DateTimeFormat("tr-TR", { hour:"2-digit", minute:"2-digit", timeZone:"Europe/Istanbul" }).format(new Date(date));
const pct = (n: number) => (n*100).toFixed(1).replace(".",",")+"%";
const minutesToKickoff = (date: string) => Math.ceil((new Date(date).getTime()-Date.now())/60000);
const poisson = (k:number, l:number) => { let p=Math.exp(-l); for(let i=1;i<=k;i++) p*=l/i; return p; };
function halfPrediction(f: Fixture, half: "first"|"second") {
  if (!f.probabilities) return null;
  const ratio = half === "first" ? 0.44 : 0.56;
  const lh = Math.max(.08, f.probabilities.xgHome*ratio), la = Math.max(.08, f.probabilities.xgAway*ratio);
  let h=0,d=0,a=0;
  for(let x=0;x<=6;x++) for(let y=0;y<=6;y++) {
    const p=poisson(x,lh)*poisson(y,la);
    if(x>y)h+=p; else if(x===y)d+=p; else a+=p;
  }
  const sum=h+d+a;
  return [h/sum,d/sum,a/sum];
}
function ResultBars({ values, home, away }: { values:number[]; home:string; away:string }) {
  return <div className="live-probs">{[[home,values[0]],[ "Beraberlik",values[1] ],[away,values[2]]].map(([label,value]) => <div className="live-prob" key={String(label)}><span>{label}</span><b>{pct(Number(value))}</b><i><em style={{width:pct(Number(value))}} /></i></div>)}</div>;
}

export default function Home() {
  const [feed,setFeed]=useState<Feed|null>(null);
  const [day,setDay]=useState<"today"|"tomorrow"|"next">("today");
  const [query,setQuery]=useState("");
  const [markets,setMarkets]=useState<Record<string,"match"|"first"|"second">>({});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [lastChecked,setLastChecked]=useState<Date|null>(null);
  const refresh=useCallback(async()=>{
    try {
      let response=await fetch("https://raw.githubusercontent.com/omeraydin25/1235nfgkv/main/public/data/match-feed.json?t="+Date.now(),{cache:"no-store"});
      if(!response.ok) response=await fetch("./data/match-feed.json?t="+Date.now(),{cache:"no-store"});
      if(!response.ok) throw new Error("Maç verisi henüz yayınlanmadı. İlk otomatik veri yenilemesi bekleniyor.");
      const data=await response.json() as Feed;
      setFeed(data); setError(""); setLastChecked(new Date());
    } catch(e) { setError(e instanceof Error?e.message:"Veri alınamadı."); }
    finally { setLoading(false); }
  },[]);
  useEffect(()=>{ void refresh(); const timer=window.setInterval(()=>void refresh(),30000); return ()=>window.clearInterval(timer); },[refresh]);

  // Bugün ve yarın fikstür yoksa boş ekran bırakma; ilk maç bulunan dönemi aç.
  useEffect(()=>{
    if(!feed) return;
    const dayKey=(date:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(date));
    const hasToday=feed.fixtures.some(f=>dayKey(f.date)===feed.dates.today);
    const hasTomorrow=feed.fixtures.some(f=>dayKey(f.date)===feed.dates.tomorrow);
    if(hasToday) setDay("today");
    else if(hasTomorrow) setDay("tomorrow");
    else setDay("next");
  },[feed]);

  const matches=useMemo(()=>{
    if(!feed) return [];
    return feed.fixtures.filter(f=>{
      const fixtureDay=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(f.date));
      const dateMatches=day==="next"?fixtureDay>(feed.dates.tomorrow??feed.dates.today):fixtureDay===feed.dates[day];
      const q=query.trim().toLocaleLowerCase("tr-TR");
      return dateMatches && (!q || [f.home.name,f.away.name,f.league].some(v=>v.toLocaleLowerCase("tr-TR").includes(q)));
    });
  },[feed,day,query]);

  const sourceLabel=feed?.provider==="ESPN scoreboard"?"ESPN gerçek maç verisi":"Son kayıtlı veri";
  const updated=feed?.updatedAt?new Intl.DateTimeFormat("tr-TR",{hour:"2-digit",minute:"2-digit",day:"2-digit",month:"short",timeZone:"Europe/Istanbul"}).format(new Date(feed.updatedAt)):"—";

  return <main className="pro-page">
    <header className="pro-top"><div><div className="pro-brand"><span>⚽</span> MAÇ MERKEZİ <small>LIVE • ANALİZ</small></div><h1>Futbol maçları</h1><p>Gerçek fikstür, skor ve istatistiksel tahmin merkezi.</p></div><div className="pro-live-status"><i/> {sourceLabel}<small>Veri: {updated}</small></div></header>
    <div style={{margin:"0 0 14px"}}><Link href="/analiz/" style={{display:"inline-block",padding:"10px 15px",borderRadius:10,background:"#7657ff",color:"white",fontWeight:700,textDecoration:"none"}}>✦ Profesyonel detaylı analiz →</Link></div>
    <section className="pro-toolbar">
      <div className="pro-tabs"><button className={day==="today"?"active":""} onClick={()=>setDay("today")}>Bugün{feed?.dates.today?` • ${dateLabel(feed.dates.today+"T12:00:00")}`:""}{feed&&<small> ({feed.fixtures.filter(f=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(f.date))===feed.dates.today).length})</small>}</button><button className={day==="tomorrow"?"active":""} onClick={()=>setDay("tomorrow")}>Yarın{feed?.dates.tomorrow?` • ${dateLabel(feed.dates.tomorrow+"T12:00:00")}`:""}{feed&&<small> ({feed.fixtures.filter(f=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(f.date))===feed.dates.tomorrow).length})</small>}</button><button className={day==="next"?"active":""} onClick={()=>setDay("next")}>Sonraki günler{feed&&<small> ({feed.fixtures.filter(f=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(f.date))>feed.dates.tomorrow).length})</small>}</button></div>
      <label className="pro-search"><span>⌕</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Takım veya lig ara..."/></label>
      <button className="pro-refresh" onClick={()=>void refresh()}>↻ Yenile</button>
    </section>
    <div className="pro-feed-meta"><span>{matches.length} maç bulundu</span><span>Son kontrol: {lastChecked?lastChecked.toLocaleTimeString("tr-TR"):"—"} • 30 sn'de kontrol</span></div>
    {error&&<p className="pro-error">{error}</p>}
    {loading?<div className="pro-empty">Gerçek maç verileri yükleniyor…</div>:matches.length===0?<div className="pro-empty">{query?"Aramana uygun maç bulunamadı.":"Bu aralıkta gelecek maç bulunamadı. Gerçek fikstür verisi yenilenince maçlar otomatik eklenecek."}</div>:<div className="pro-list">{matches.map(f=>{
      const market=markets[f.id]??"match";
      const half=market==="first"?halfPrediction(f,"first"):market==="second"?halfPrediction(f,"second"):null;
      const values=market==="match"?(f.probabilities?[f.probabilities.home,f.probabilities.draw,f.probabilities.away]:null):half;
      const mins=minutesToKickoff(f.date);
      const kickoffSoon=!f.live&&!f.finished&&mins>=0&&mins<=60;
      const isScore=f.score.home!==null&&f.score.away!==null;
      const isHT=f.halfTime.home!==null&&f.halfTime.away!==null;
      return <article className="pro-card" key={f.id}>
        <div className="pro-card-head"><span>{leagueNames[f.league]||f.league} · {dateLabel(f.date)}</span><span className={f.live?"live-tag":f.finished?"finished-tag":kickoffSoon?"live-tag":"time-tag"}>{f.live?"● CANLI":f.finished?"TAMAMLANDI":kickoffSoon?`BAŞLAMASINA ${mins} DK`:timeLabel(f.date)} {f.live&&f.minute!==null?f.minute+"’":""}</span></div>
        <div className="pro-card-market"><div><button className={market==="match"?"active":""} onClick={()=>setMarkets(current=>({...current,[f.id]:"match"}))}>Maç sonucu</button><button className={market==="first"?"active":""} onClick={()=>setMarkets(current=>({...current,[f.id]:"first"}))}>İlk yarı</button><button className={market==="second"?"active":""} onClick={()=>setMarkets(current=>({...current,[f.id]:"second"}))}>İkinci yarı</button></div></div>
        <div className="pro-teams"><div className="pro-team">{f.home.logo&&<img src={f.home.logo} alt="" loading="lazy"/>}<b>{f.home.name}</b></div><div className="pro-score"><strong>{isScore?f.score.home+" - "+f.score.away:"VS"}</strong>{isHT&&<small>İY {f.halfTime.home} - {f.halfTime.away}</small>}</div><div className="pro-team away">{f.away.logo&&<img src={f.away.logo} alt="" loading="lazy"/>}<b>{f.away.name}</b></div></div>
        <div className="pro-status">{f.statusName}{f.live?" • Anlık skor kaynağı":f.finished?" • Gerçekleşen sonuç":""}</div>
        <div className="pro-pred-head"><b>{market==="match"?"Maç sonucu tahmini":market==="first"?"İlk yarı tahmini":"İkinci yarı tahmini"}</b>{!values&&<span>Model verisi yok</span>}</div>
        {values&&<ResultBars values={values} home={f.home.name} away={f.away.name}/>}
        {f.events.length>0&&<div className="pro-events">{f.events.map((e,i)=><span key={i}>{e.minute??"—"}’ {e.team}: {e.type||"Olay"} {e.player||""}</span>)}</div>}
      </article>;
    })}</div>}
    <footer className="pro-footer">Skorlar veri sağlayıcısından alınır. İlk yarı ve ikinci yarı yüzdeleri model hesaplamasıdır; kesin sonuç değildir. Gerçek fikstür ve skorlar ESPN Scoreboard verisinden alınır. Maç sonucu, ilk yarı ve ikinci yarı olasılıkları takım güçlerine dayalı istatistiksel model tahminidir; kesin sonuç değildir. Sayfa veriyi 30 saniyede bir kontrol eder.</footer>
  </main>;
}
