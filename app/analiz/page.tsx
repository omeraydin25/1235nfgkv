"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Fixture = {
  id: string; date: string; league: string; live: boolean; finished: boolean;
  minute: number | null; statusName: string;
  home: { name: string; logo: string | null }; away: { name: string; logo: string | null };
  score: { home: number | null; away: number | null };
  halfTime: { home: number | null; away: number | null };
  probabilities: { home: number; draw: number; away: number; xgHome: number; xgAway: number } | null;
};
type Feed = { updatedAt: string; provider: string; dates: { today: string; tomorrow: string; through: string }; fixtures: Fixture[] };
type Result = { id: number; date: string; league: string; home: string; away: string; hg: number; ag: number };
type History = { updated?: string; results: Record<string, Result> };
type PredictionRow = { date: string; home: string; away: string; pick: "home" | "draw" | "away"; actual?: "home" | "draw" | "away"; correct?: boolean; hg?: number; ag?: number; lockedOn: string };
type PredictionArchive = { scored: number; pending: number; rows: PredictionRow[] };
type FormRow = { date: string; opponent: string; gf: number; ga: number; outcome: "G" | "B" | "M" };

const pct = (n: number) => (n * 100).toFixed(1).replace(".", ",") + "%";
const poisson = (k: number, l: number) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
function outcomes(lh: number, la: number) {
  let h = 0, d = 0, a = 0;
  for (let x = 0; x <= 8; x++) for (let y = 0; y <= 8; y++) {
    const p = poisson(x, lh) * poisson(y, la);
    if (x > y) h += p; else if (x === y) d += p; else a += p;
  }
  const total = h + d + a;
  return [h / total, d / total, a / total];
}
function recent(name: string, rows: Result[]): FormRow[] {
  const key = name.toLocaleLowerCase("tr-TR");
  return rows.filter(r => r.home.toLocaleLowerCase("tr-TR") === key || r.away.toLocaleLowerCase("tr-TR") === key)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map(r => {
      const isHome = r.home.toLocaleLowerCase("tr-TR") === key;
      const gf = isHome ? r.hg : r.ag, ga = isHome ? r.ag : r.hg;
      return { date: r.date, opponent: isHome ? r.away : r.home, gf, ga, outcome: gf > ga ? "G" : gf === ga ? "B" : "M" };
    });
}
function Form({ rows }: { rows: FormRow[] }) {
  if (!rows.length) return <span className="analysis-muted">Bu takım için geçmiş sonuç verisi bulunamadı.</span>;
  return <div className="analysis-form">{rows.map((r, i) => <span title={`${r.date.slice(0,10)} • ${r.opponent} • ${r.gf}-${r.ga}`} className={r.outcome === "G" ? "win" : r.outcome === "B" ? "draw" : "loss"} key={i}>{r.outcome}</span>)}</div>;
}
function halfProbs(f: Fixture, ratio: number) {
  if (!f.probabilities) return null;
  return outcomes(Math.max(.08, f.probabilities.xgHome * ratio), Math.max(.08, f.probabilities.xgAway * ratio));
}
function Percentages({ values, home, away }: { values: number[]; home: string; away: string }) {
  const items = [[home, values[0]], ["Beraberlik", values[1]], [away, values[2]]] as [string, number][];
  return <div className="analysis-probs">{items.map(([label, value]) => <div key={label}><div><span>{label}</span><b>{pct(value)}</b></div><i><em style={{ width: pct(value) }} /></i></div>)}</div>;
}

export default function AnalysisPage() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [history, setHistory] = useState<Result[]>([]);
  const [archive, setArchive] = useState<PredictionArchive | null>(null);
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState<"today" | "tomorrow" | "30">("today");
  const [busy, setBusy] = useState(true);
  const [updated, setUpdated] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const [f, h, p] = await Promise.all([
        fetch("../data/match-feed.json?t=" + Date.now(), { cache: "no-store" }),
        fetch("../data/results-2026.json?t=" + Date.now(), { cache: "no-store" }),
        fetch("../data/predictions.json?t=" + Date.now(), { cache: "no-store" })
      ]);
      if (!f.ok) throw new Error("Gerçek maç verisi şu anda alınamıyor.");
      const fd = await f.json() as Feed;
      setFeed(fd);
      if (h.ok) {
        const hd = await h.json() as History;
        setHistory(Object.values(hd.results || {}));
      }
      if (p.ok) setArchive(await p.json() as PredictionArchive);
      setUpdated(new Date().toLocaleTimeString("tr-TR"));
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Veri yüklenemedi."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); const timer = window.setInterval(() => void load(), 30000); return () => window.clearInterval(timer); }, []);

  const fixtures = useMemo(() => {
    if (!feed) return [];
    const now = new Date();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    const tomorrowDate = new Date(now.getTime() + 86400000);
    const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(tomorrowDate);
    const q = query.trim().toLocaleLowerCase("tr-TR");
    return feed.fixtures.filter(f => {
      const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(f.date));
      const dateOK = period === "today" ? day === today : period === "tomorrow" ? day === tomorrow : day >= today && day <= feed.dates.through;
      return dateOK && (!q || [f.home.name, f.away.name, f.league].some(x => x.toLocaleLowerCase("tr-TR").includes(q)));
    }).sort((a,b) => a.date.localeCompare(b.date));
  }, [feed, period, query]);

  return <main className="analysis-page">
    <style jsx global>{`
      .analysis-page{max-width:1120px;margin:0 auto;padding:28px 18px 60px;color:#eef2ff}
      .analysis-head{display:flex;justify-content:space-between;gap:18px;align-items:flex-start;flex-wrap:wrap;margin-bottom:22px}
      .analysis-head h1{font-size:clamp(27px,4vw,40px);margin:8px 0}.analysis-head p,.analysis-muted{color:#9ca9c2}
      .analysis-back{color:#b9a6ff;text-decoration:none}.analysis-status{font-size:12px;color:#9ca9c2}
      .analysis-tools{display:flex;gap:10px;flex-wrap:wrap;margin:20px 0}
      .analysis-tools button,.analysis-tools input{background:#151d31;border:1px solid #2c3852;color:#eef2ff;border-radius:10px;padding:11px 14px}
      .analysis-tools button.active{background:#7657ff;border-color:#7657ff}.analysis-tools input{flex:1;min-width:210px}
      .analysis-card{background:#111a2c;border:1px solid #27344d;border-radius:16px;padding:17px;margin:12px 0}
      .analysis-meta{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;color:#9ca9c2;font-size:12px}
      .analysis-teams{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;margin:18px 0}
      .analysis-team{display:flex;align-items:center;gap:9px;font-weight:700}.analysis-team.away{justify-content:flex-end;text-align:right}
      .analysis-team img{width:30px;height:30px;object-fit:contain}.analysis-vs{font-size:13px;color:#9ca9c2;text-align:center}
      .analysis-section{border-top:1px solid #27344d;padding-top:14px;margin-top:14px}.analysis-section h3{font-size:14px;margin:0 0 10px}
      .analysis-probs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
      .analysis-probs>div>div{display:flex;justify-content:space-between;gap:6px;font-size:12px;margin-bottom:7px}
      .analysis-probs i{display:block;height:7px;background:#26334c;border-radius:8px;overflow:hidden}.analysis-probs em{display:block;height:100%;background:#8b73ff;border-radius:8px}
      .analysis-form{display:flex;gap:6px;flex-wrap:wrap}.analysis-form span{width:25px;height:25px;display:grid;place-items:center;border-radius:7px;font-size:11px;font-weight:800}
      .analysis-form .win{background:#145c45;color:#b5f5d7}.analysis-form .draw{background:#72551c;color:#ffe2a2}.analysis-form .loss{background:#713044;color:#ffc3d1}
      .analysis-note{font-size:12px;line-height:1.6;color:#9ca9c2;margin-top:24px}.analysis-error{padding:14px;background:#492536;border-radius:10px}
      @media(max-width:600px){.analysis-probs{grid-template-columns:1fr}.analysis-card{padding:14px}.analysis-team{font-size:13px}.analysis-team img{width:24px;height:24px}}
    `}</style>
    <div className="analysis-head"><div><Link className="analysis-back" href="/">← Maç merkezine dön</Link><h1>Profesyonel maç analizi</h1><p>Gerçek fikstür, takım formu ve olasılık tabanlı tahminler.</p></div><div className="analysis-status">Veri: {feed?.provider || "—"}<br/>Son kontrol: {updated || "—"}</div></div>
    <div className="analysis-tools">
      <button className={period === "today" ? "active" : ""} onClick={() => setPeriod("today")}>Bugün</button>
      <button className={period === "tomorrow" ? "active" : ""} onClick={() => setPeriod("tomorrow")}>Yarın</button>
      <button className={period === "30" ? "active" : ""} onClick={() => setPeriod("30")}>30 gün</button>
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Takım veya lig ara..." />
      <button onClick={() => void load()}>↻ Yenile</button>
    </div>
    {error && <p className="analysis-error">{error}</p>}
    {archive && <section className="analysis-card"><div className="analysis-meta"><span>Geçmiş tahmin performansı</span><span>Önceden kaydedilmiş tahmin arşivi</span></div><div style={{display:"flex",gap:24,flexWrap:"wrap",margin:"12px 0"}}><div><b style={{fontSize:26}}>{archive.scored ? Math.round(archive.rows.filter(r=>r.actual && r.correct).length / archive.scored * 1000) / 10 : 0}%</b><div className="analysis-muted">Doğru 1X2 seçimi</div></div><div><b style={{fontSize:26}}>{archive.scored}</b><div className="analysis-muted">Sonuçlanan maç</div></div><div><b style={{fontSize:26}}>{archive.pending}</b><div className="analysis-muted">Bekleyen tahmin</div></div></div><div className="analysis-section"><h3>Son kayıtlı tahminler</h3>{archive.rows.filter(r=>r.actual).slice(-8).reverse().map((r,i)=><div key={i} className="analysis-meta" style={{padding:"7px 0",borderBottom:"1px solid #27344d"}}><span>{r.home} – {r.away} · {r.lockedOn}</span><b style={{color:r.correct?"#79e2b2":"#ff9bab"}}>{r.correct?"DOĞRU":"YANLIŞ"} · {r.hg}-{r.ag}</b></div>)}</div><p className="analysis-muted">Yalnızca maç öncesi kilitlenmiş ve sonucu bulunan tahminler sayılır.</p></section>}
    {busy ? <p className="analysis-muted">Gerçek maçlar yükleniyor…</p> : <p className="analysis-muted">{fixtures.length} gerçek maç • {feed?.dates.through ? "Veri aralığı: " + feed.dates.through : ""}</p>}
    {fixtures.map(f => {
      const homeForm = recent(f.home.name, history), awayForm = recent(f.away.name, history);
      const first = halfProbs(f, .44), second = halfProbs(f, .56);
      const top = f.probabilities ? ([["Ev sahibi", f.probabilities.home], ["Beraberlik", f.probabilities.draw], ["Deplasman", f.probabilities.away]] as [string,number][]).sort((a,b)=>b[1]-a[1])[0] : null;
      const isScore = f.score.home !== null && f.score.away !== null;
      return <article className="analysis-card" key={f.id}>
        <div className="analysis-meta"><span>{f.league}</span><span>{new Date(f.date).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",weekday:"short",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})} • {f.live ? "CANLI" : f.finished ? "BİTTİ" : f.statusName}</span></div>
        <div className="analysis-teams"><div className="analysis-team">{f.home.logo && <img src={f.home.logo} alt="" />}{f.home.name}</div><div className="analysis-vs">{isScore ? `${f.score.home} - ${f.score.away}` : "VS"}</div><div className="analysis-team away">{f.away.name}{f.away.logo && <img src={f.away.logo} alt="" />}</div></div>
        <div className="analysis-section"><h3>Maç sonucu olasılığı</h3>{f.probabilities ? <Percentages values={[f.probabilities.home,f.probabilities.draw,f.probabilities.away]} home={f.home.name} away={f.away.name}/> : <span className="analysis-muted">Bu maç için model verisi yok.</span>}<p className="analysis-muted">Modelin en yüksek olasılığı: {top ? top[0] + " (" + pct(top[1]) + ")" : "hesaplanamadı"} • xG: {f.probabilities ? f.probabilities.xgHome.toFixed(2) + " – " + f.probabilities.xgAway.toFixed(2) : "—"}</p></div>
        <div className="analysis-section"><h3>İlk yarı tahmini</h3>{first ? <Percentages values={first} home={f.home.name} away={f.away.name}/> : <span className="analysis-muted">Model verisi yok.</span>}</div>
        <div className="analysis-section"><h3>İkinci yarı tahmini</h3>{second ? <Percentages values={second} home={f.home.name} away={f.away.name}/> : <span className="analysis-muted">Model verisi yok.</span>}</div>
        <div className="analysis-section"><h3>Son 10 maç formu</h3><p className="analysis-muted">{f.home.name}</p><Form rows={homeForm}/><p className="analysis-muted" style={{marginTop:10}}>{f.away.name}</p><Form rows={awayForm}/><p className="analysis-muted">G: Galibiyet • B: Beraberlik • M: Mağlubiyet. Mevcut geçmiş sonuç dosyasında bulunan maçlar gösterilir.</p></div>
      </article>;
    })}
    {!busy && fixtures.length === 0 && !error && <p className="analysis-muted">Bu filtrede gerçek maç bulunamadı.</p>}
    <p className="analysis-note">Veri kaynakları: ESPN gerçek fikstür/skor akışı ve depodaki geçmiş sonuç arşivi. Son 10 maç formu yalnızca arşivde bulunan tamamlanmış karşılaşmalardan hesaplanır. İlk ve ikinci yarı yüzdeleri, tam maç xG değerinin zaman dilimine bölünmesiyle elde edilen yaklaşık Poisson modelidir; gerçek devre istatistikleri değildir. Olasılıklar garanti veya kesin sonuç değildir. Modelin geçmiş doğruluğu, ayrı bir arşivlenmiş tahmin kaydı olmadan başarı yüzdesi olarak sunulmaz.</p>
  </main>;
}
