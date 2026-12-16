import { readFileSync, writeFileSync } from "node:fs";

const TZ = "Europe/Istanbul";
const portalPath = "data/portal.json";
const teamsPath = "data/leagues-2026.json";
const outputPath = "public/data/match-feed.json";
const dateKey = (value) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const safeRead = (path, fallback) => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return fallback; } };
const portal = safeRead(portalPath, { fixtures: [], updatedAt: null });
const rosters = safeRead(teamsPath, {});
const eloByTeamId = new Map(Object.values(rosters).flat().filter(t => Number.isFinite(t.apiId) && Number.isFinite(t.elo)).map(t => [Number(t.apiId), t.elo]));

function poisson(k, lambda) {
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p *= lambda / i;
  return p;
}
function dcTau(h, a, lambda, mu) {
  if (h === 0 && a === 0) return 1 - lambda * mu * -0.13;
  if (h === 0 && a === 1) return 1 + lambda * -0.13;
  if (h === 1 && a === 0) return 1 + mu * -0.13;
  if (h === 1 && a === 1) return 1 - -0.13;
  return 1;
}
function predict(homeId, awayId) {
  const homeElo = eloByTeamId.get(Number(homeId));
  const awayElo = eloByTeamId.get(Number(awayId));
  if (!Number.isFinite(homeElo) || !Number.isFinite(awayElo)) return null;
  const lambda = Math.max(.3, Math.min(3.5, 1.35 + (homeElo + 65 - awayElo) / 400));
  const mu = Math.max(.3, Math.min(3.5, 1.35 + (awayElo - 32.5 - homeElo) / 400));
  let home = 0, draw = 0, away = 0;
  for (let h = 0; h <= 8; h++) for (let a = 0; a <= 8; a++) {
    const p = poisson(h, lambda) * poisson(a, mu) * dcTau(h, a, lambda, mu);
    if (h > a) home += p; else if (h === a) draw += p; else away += p;
  }
  const total = home + draw + away;
  return { home: home / total, draw: draw / total, away: away / total, xgHome: lambda, xgAway: mu, model: "ClubElo + Dixon-Coles" };
}

const now = Date.now();
const today = dateKey(now);
const tomorrow = dateKey(now + 86400000);
const through = dateKey(now + 7 * 86400000);
const fixtures = (Array.isArray(portal.fixtures) ? portal.fixtures : [])
  .filter(f => {
    const kickoff = new Date(f.startTime).getTime();
    return Number.isFinite(kickoff) && kickoff > now && kickoff <= now + 7 * 86400000
      && !f.status?.isFinished && !f.status?.isLive;
  })
  .map(f => {
    const home = f.participants?.find(p => p.role === "home") || f.participants?.[0] || {};
    const away = f.participants?.find(p => p.role === "away") || f.participants?.[1] || {};
    return {
      id: f.id, date: f.startTime, day: dateKey(f.startTime), league: f.league?.name || "Futbol",
      status: f.status?.shortName || "NS", statusName: f.status?.name || "Başlamadı",
      live: false, finished: false,
      home: { id: home.id ?? null, name: home.name || "Ev sahibi", logo: home.imageUrl || null },
      away: { id: away.id ?? null, name: away.name || "Deplasman", logo: away.imageUrl || null },
      score: { home: null, away: null }, halfTime: { home: null, away: null }, minute: null,
      probabilities: predict(home.id, away.id), events: [],
    };
  })
  .sort((a,b) => a.date.localeCompare(b.date));

writeFileSync(outputPath, JSON.stringify({
  updatedAt: portal.updatedAt || new Date().toISOString(),
  provider: portal.provider || "unknown",
  timezone: TZ,
  dates: { today, tomorrow, through },
  fixtures,
}, null, 2));
console.log(`Wrote ${fixtures.length} upcoming fixtures for the next 7 days; ${fixtures.filter(f => f.probabilities).length} have model predictions.`);
