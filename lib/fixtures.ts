// 2026-27 fixtures (API-Football) joined to our club records.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LEAGUES, leagueClubs, allClubs, slugify, type ClubRow, type League } from "./data";

interface RawFixture {
  id: number; date: string; round: string;
  venue: string | null; city: string | null;
  homeId: number; awayId: number; home: string; away: string;
}

export interface Fixture {
  id: number;
  slug: string;
  date: string;         // ISO kickoff
  round: string;
  venue: string | null;
  city: string | null;
  league: League;
  home: ClubRow;
  away: ClubRow;
}

let cache: Fixture[] | null = null;

interface FeedTeam { name: string; logo: string | null }
interface FeedFixture {
  id: string; date: string; day: string; league: string;
  home: FeedTeam; away: FeedTeam;
}
interface MatchFeed { fixtures?: FeedFixture[] }
interface ManualMatchFeed { fixtures?: FeedFixture[] }

function feedFixtures(): Fixture[] {
  let feed: MatchFeed;
  try {
    feed = JSON.parse(readFileSync(join(process.cwd(), "public", "data", "match-feed.json"), "utf8"));
  } catch {
    return [];
  }
  const manual = (() => { try { return JSON.parse(readFileSync(join(process.cwd(), "data", "manual-fixtures-2026.json"), "utf8")) as ManualMatchFeed; } catch { return { fixtures: [] }; } })();
  const clubs = allClubs();
  const compact = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const known = (name: string): ClubRow | undefined => {
    const key = compact(name);
    return clubs.find(c => compact(c.club) === key)
      ?? clubs.find(c => compact(c.club).includes(key) || key.includes(compact(c.club)));
  };
  const leagueFor = (name: string): League => {
    const n = name.toLowerCase();
    const existing = n.includes("premier") ? LEAGUES.find(l => l.slug === "premier-league")
      : n.includes("la liga") ? LEAGUES.find(l => l.slug === "la-liga")
      : n.includes("serie a") ? LEAGUES.find(l => l.slug === "serie-a")
      : n.includes("bundesliga") ? LEAGUES.find(l => l.slug === "bundesliga")
      : n.includes("ligue 1") ? LEAGUES.find(l => l.slug === "ligue-1") : undefined;
    return existing ?? { slug: "feed-" + slugify(name), name, country: "INT", flag: "⚽", flagCode: "un" };
  };
  const sourceFixtures = [...(feed.fixtures ?? []), ...(manual.fixtures ?? [])];
  return sourceFixtures.map((f) => {
    const home = known(f.home.name) ?? { club: f.home.name, country: "INT", elo: 1600, slug: slugify(f.home.name), logo: f.home.logo ?? undefined };
    const away = known(f.away.name) ?? { club: f.away.name, country: "INT", elo: 1600, slug: slugify(f.away.name), logo: f.away.logo ?? undefined };
    return {
      id: Number(f.id.replace(/\D/g, "").slice(-9)) || Math.abs(slugify(f.home.name + f.away.name).split("").reduce((a, x) => a * 31 + x.charCodeAt(0) | 0, 7)),
      slug: `${home.slug}-vs-${away.slug}-${f.date.slice(0, 10)}`,
      date: f.date, round: "Scheduled", venue: null, city: null,
      league: leagueFor(f.league), home, away,
    };
  });
}

export function allFixtures(): Fixture[] {
  if (cache) return cache;
  const raw: Record<string, RawFixture[]> = JSON.parse(
    readFileSync(join(process.cwd(), "data", "fixtures-2026.json"), "utf8"));
  const out: Fixture[] = [];
  for (const league of LEAGUES) {
    const byApi = new Map(leagueClubs(league).map((c) => [c.apiId, c]));
    for (const f of raw[league.slug] ?? []) {
      const home = byApi.get(f.homeId);
      const away = byApi.get(f.awayId);
      if (!home || !away) continue;
      out.push({
        id: f.id,
        slug: `${home.slug}-vs-${away.slug}-${f.date.slice(0, 10)}`,
        date: f.date,
        round: f.round,
        venue: f.venue,
        city: f.city,
        league, home, away,
      });
    }
  }
  const merged = [...out, ...feedFixtures()];
  const seen = new Set<string>();
  const combined = merged.filter(f => { const key = `${f.date.slice(0, 10)}|${f.home.slug}|${f.away.slug}`; if (seen.has(key)) return false; seen.add(key); return true; });
  combined.sort((a, b) => a.date.localeCompare(b.date));
  cache = combined;
  return combined;
}

export function fixtureBySlug(slug: string): Fixture | undefined {
  return allFixtures().find((f) => f.slug === slug);
}

export function upcomingFixtures(n = 20, leagueSlug?: string): Fixture[] {
  const now = Date.now();
  const fx = allFixtures().filter((f) =>
    (!leagueSlug || f.league.slug === leagueSlug) && new Date(f.date).getTime() >= now
  );
  return fx.slice(0, n);
}

export function seasonOpener(): Fixture {
  return allFixtures()[0];
}

// ── Match-centre helpers (browse by calendar date, all leagues) ──
const dateKey = (iso: string) => iso.slice(0, 10);

// Every distinct UTC date that has at least one fixture, ascending.
export function fixtureDates(): string[] {
  const set = new Set<string>();
  for (const f of allFixtures()) set.add(dateKey(f.date));
  return [...set].sort();
}

// All fixtures kicking off on a given YYYY-MM-DD (UTC), in kickoff order.
export function fixturesOn(date: string): Fixture[] {
  return allFixtures()
    .filter((f) => dateKey(f.date) === date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// The fixture date on/after today (for "today's matches" default), else the last date.
export function nextFixtureDate(): string {
  const today = new Date().toISOString().slice(0, 10);
  const dates = fixtureDates();
  return dates.find((d) => d >= today) ?? dates[dates.length - 1] ?? today;
}

// Fixtures for a club, in date order.
export function clubFixtures(clubSlug: string, n = 10): Fixture[] {
  return allFixtures().filter((f) => f.home.slug === clubSlug || f.away.slug === clubSlug).slice(0, n);
}
