import { existsSync, readFileSync, writeFileSync } from "node:fs";

const TZ = "Europe/Istanbul";
const portalPath = "data/portal.json";
const schedulePath = "public/data/fixtures-2026-27.json";
const outputPath = "public/data/match-feed.json";
const dateKey = (value) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const today = dateKey(new Date());
const tomorrowDate = new Date(Date.now() + 86400000);
const tomorrow = dateKey(tomorrowDate);
const safeRead = (path, fallback) => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return fallback; } };
const portal = safeRead(portalPath, { fixtures: [], updatedAt: null });
const schedule = safeRead(schedulePath, { rows: [] });
const rows = Array.isArray(schedule.rows) ? schedule.rows : [];
const findPrediction = (fixture) => rows.find((row) =>
  row.home?.toLowerCase() === fixture.participants?.[0]?.name?.toLowerCase()
  && row.away?.toLowerCase() === fixture.participants?.[1]?.name?.toLowerCase()
  && dateKey(row.date) === dateKey(fixture.startTime)
);
const fixtures = (Array.isArray(portal.fixtures) ? portal.fixtures : [])
  .filter((f) => [today, tomorrow].includes(dateKey(f.startTime)))
  .map((f) => {
    const home = f.participants?.find((p) => p.role === "home") || f.participants?.[0] || {};
    const away = f.participants?.find((p) => p.role === "away") || f.participants?.[1] || {};
    const pred = findPrediction({ ...f, participants: [home, away] });
    return {
      id: f.id, date: f.startTime, league: f.league?.name || "Futbol",
      status: f.status?.shortName || "NS", statusName: f.status?.name || "Başlamadı",
      live: Boolean(f.status?.isLive), finished: Boolean(f.status?.isFinished),
      home: { name: home.name || "Ev sahibi", logo: home.imageUrl || null },
      away: { name: away.name || "Deplasman", logo: away.imageUrl || null },
      score: { home: f.score?.home ?? null, away: f.score?.away ?? null },
      halfTime: { home: f.score?.halfTimeHome ?? null, away: f.score?.halfTimeAway ?? null },
      minute: f.status?.minute ?? null,
      probabilities: pred ? { home: pred.pHome, draw: pred.pDraw, away: pred.pAway, xgHome: pred.xgHome, xgAway: pred.xgAway } : null,
      events: (f.events || []).slice(-8).map(e => ({ minute: e.minute, type: e.typeName, player: e.playerName, team: e.participantId === home.id ? home.name : away.name })),
    };
  })
  .sort((a,b) => a.date.localeCompare(b.date));
writeFileSync(outputPath, JSON.stringify({ updatedAt: portal.updatedAt || new Date().toISOString(), provider: portal.provider || "unknown", timezone: TZ, dates: { today, tomorrow }, fixtures }, null, 2));
console.log(`Wrote ${fixtures.length} fixtures for ${today} and ${tomorrow}.`);
