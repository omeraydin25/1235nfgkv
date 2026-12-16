import { upcomingFixtures } from "@/lib/fixtures";
import { matchProb } from "@/lib/model";

const LEAGUE_NAMES: Record<string, string> = {
  "premier-league": "İngiltere Premier Lig",
  "la-liga": "İspanya La Liga",
  "serie-a": "İtalya Serie A",
  bundesliga: "Almanya Bundesliga",
  "ligue-1": "Fransa Ligue 1",
};

const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  weekday: "long", day: "numeric", month: "long",
  timeZone: "Europe/Istanbul",
});
const timeFormat = new Intl.DateTimeFormat("tr-TR", {
  hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul",
});

function percent(value: number) {
  return (value * 100).toFixed(1).replace(".", ",") + "%";
}

export default function Home() {
  const matches = upcomingFixtures(60);
  const grouped = new Map<string, typeof matches>();
  for (const match of matches) {
    const key = match.date.slice(0, 10);
    grouped.set(key, [...(grouped.get(key) ?? []), match]);
  }

  return (
    <main className="matches-page">
      <header className="matches-heading">
        <div>
          <p className="matches-kicker">FUTBOL • İSTATİSTİKSEL TAHMİN</p>
          <h1>Maçlar</h1>
          <p className="matches-subtitle">Yaklaşan maçlar ve modelin sonuç olasılıkları.</p>
        </div>
        <span className="matches-count">{matches.length} maç</span>
      </header>

      {matches.length === 0 ? (
        <section className="empty-matches">Şu anda listelenecek yaklaşan maç bulunamadı.</section>
      ) : (
        <div className="match-days">
          {[...grouped.entries()].map(([date, dayMatches]) => (
            <section className="match-day" key={date}>
              <h2>{dateFormat.format(new Date(date + "T12:00:00Z"))}</h2>
              <div className="match-list">
                {dayMatches.map((match) => {
                  const p = matchProb(match.home.elo, match.away.elo);
                  const outcomes = [
                    { label: match.home.club, value: p.home, key: "home" },
                    { label: "Beraberlik", value: p.draw, key: "draw" },
                    { label: match.away.club, value: p.away, key: "away" },
                  ];
                  const pick = outcomes.reduce((best, item) => item.value > best.value ? item : best);
                  return (
                    <article className="match-card" key={match.id}>
                      <div className="match-meta">
                        <span>{LEAGUE_NAMES[match.league.slug] ?? match.league.name}</span>
                        <time dateTime={match.date}>{timeFormat.format(new Date(match.date))}</time>
                      </div>
                      <div className="match-teams">
                        <div className="match-team">
                          {match.home.logo && <img src={match.home.logo} alt="" width="34" height="34" />}
                          <strong>{match.home.club}</strong>
                        </div>
                        <span className="match-vs">VS</span>
                        <div className="match-team away">
                          {match.away.logo && <img src={match.away.logo} alt="" width="34" height="34" />}
                          <strong>{match.away.club}</strong>
                        </div>
                      </div>
                      <div className="probability-title">Maç sonucu olasılıkları</div>
                      <div className="probabilities">
                        {outcomes.map((item) => (
                          <div className={`probability ${item.key === pick.key ? "is-top" : ""}`} key={item.key}>
                            <span>{item.key === "home" ? "Ev sahibi" : item.key === "away" ? "Deplasman" : "Beraberlik"}</span>
                            <strong>{percent(item.value)}</strong>
                            <div className="probability-track"><i style={{ width: percent(item.value) }} /></div>
                          </div>
                        ))}
                      </div>
                      <p className="match-pick">Model tahmini: <strong>{pick.label}</strong> ({percent(pick.value)})</p>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
      <p className="matches-note">Olasılıklar istatistiksel model tahminidir; kesin sonuç garantisi değildir.</p>
    </main>
  );
}
