// Data-backed recent-form adjustment. Only completed results strictly before kickoff are eligible.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Result = { date: string; league: string; home: string; away: string; hg: number; ag: number };
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
let cached: Result[] | null = null;

function results(): Result[] {
  if (cached) return cached;
  const path = join(process.cwd(), "data", "results-2026.json");
  if (!existsSync(path)) return cached = [];
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    return cached = Object.values(raw.results ?? {}).filter((r: any) =>
      r && typeof r.date === "string" && typeof r.league === "string" &&
      typeof r.home === "string" && typeof r.away === "string" &&
      Number.isInteger(r.hg) && r.hg >= 0 && Number.isInteger(r.ag) && r.ag >= 0
    ) as Result[];
  } catch { return cached = []; }
}

function teamForm(team: string, league: string, cutoff: number, venue: "home" | "away") {
  const key = norm(team);
  const played = results().filter(r => r.league === league && new Date(r.date).getTime() < cutoff &&
    (venue === "home" ? norm(r.home) === key : norm(r.away) === key))
    .sort((a,b) => b.date.localeCompare(a.date)).slice(0, 10);
  const sample = played.length >= 3 ? played : results().filter(r => r.league === league &&
    new Date(r.date).getTime() < cutoff && (norm(r.home) === key || norm(r.away) === key))
    .sort((a,b) => b.date.localeCompare(a.date)).slice(0, 10);
  if (!sample.length) return { adjustment: 0, played: 0, ppg: null as number | null, gf: null as number | null, ga: null as number | null };
  let points = 0, gf = 0, ga = 0;
  for (const r of sample) {
    const isHome = norm(r.home) === key;
    const scored = isHome ? r.hg : r.ag, conceded = isHome ? r.ag : r.hg;
    gf += scored; ga += conceded;
    points += scored > conceded ? 3 : scored === conceded ? 1 : 0;
  }
  const ppg = points / sample.length, goalDiff = (gf - ga) / sample.length;
  // Conservative form-to-Elo mapping, capped to avoid letting a short streak dominate.
  const adjustment = Math.max(-55, Math.min(55, (ppg - 1.35) * 22 + goalDiff * 7));
  return { adjustment, played: sample.length, ppg, gf: gf / sample.length, ga: ga / sample.length };
}

export function formAdjustedRatings(home: { club: string; elo: number }, away: { club: string; elo: number }, league: string, kickoff: string) {
  const cutoff = new Date(kickoff).getTime();
  if (!Number.isFinite(cutoff)) return { homeElo: home.elo, awayElo: away.elo, homeForm: teamForm(home.club, league, -Infinity, "home"), awayForm: teamForm(away.club, league, -Infinity, "away") };
  const homeForm = teamForm(home.club, league, cutoff, "home");
  const awayForm = teamForm(away.club, league, cutoff, "away");
  return { homeElo: home.elo + homeForm.adjustment, awayElo: away.elo + awayForm.adjustment, homeForm, awayForm };
}
