import type { Metadata } from "next";
import Link from "next/link";
import { apiGetSafe } from "@/lib/api";

export const metadata: Metadata = { title: "Jobs map", description: "Explore verified vacancies by city on a map." };
export const dynamic = "force-dynamic";

const CITIES: Record<string, { lat: number; lng: number; country: string }> = {
  Lagos: { lat: 6.5244, lng: 3.3792, country: "NG" }, Abuja: { lat: 9.0765, lng: 7.3986, country: "NG" },
  "Port Harcourt": { lat: 4.8156, lng: 7.0498, country: "NG" }, Kano: { lat: 12.0022, lng: 8.592, country: "NG" },
  Accra: { lat: 5.6037, lng: -0.187, country: "GH" }, Nairobi: { lat: -1.2921, lng: 36.8219, country: "KE" },
  Johannesburg: { lat: -26.2041, lng: 28.0473, country: "ZA" }, "Cape Town": { lat: -33.9249, lng: 18.4241, country: "ZA" },
  London: { lat: 51.5074, lng: -0.1278, country: "GB" }, Manchester: { lat: 53.4808, lng: -2.2426, country: "GB" },
  "New York": { lat: 40.7128, lng: -74.006, country: "US" }, "San Francisco": { lat: 37.7749, lng: -122.4194, country: "US" },
  Berlin: { lat: 52.52, lng: 13.405, country: "DE" }, Paris: { lat: 48.8566, lng: 2.3522, country: "FR" },
  Dubai: { lat: 25.2048, lng: 55.2708, country: "AE" }, Toronto: { lat: 43.6532, lng: -79.3832, country: "CA" },
};

export default async function JobsMapPage({ searchParams }: { searchParams: Promise<{ nearCity?: string; radiusKm?: string }> }) {
  const params = await searchParams;
  const nearCity = params.nearCity && CITIES[params.nearCity] ? params.nearCity : "Lagos";
  const radiusKm = Math.min(Math.max(Number(params.radiusKm) || 50, 5), 500);
  const coords = CITIES[nearCity]!;
  const query = new URLSearchParams({ nearCity, radiusKm: String(radiusKm), limit: "30" });
  const data = await apiGetSafe<{ jobs: any[] }>("/search/jobs?" + query.toString(), { jobs: [] });
  const bbox = [coords.lng - 0.5, coords.lat - 0.35, coords.lng + 0.5, coords.lat + 0.35].join(",");
  const src = "https://www.openstreetmap.org/export/embed.html?bbox=" + bbox + "&layer=mapnik&marker=" + coords.lat + "," + coords.lng;

  return (
    <div className="container-page py-8">
      <p className="eyebrow">Explore</p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: "var(--text-primary)" }}>Jobs map</h1>
      <form className="card mt-4 flex flex-wrap items-end gap-3 p-4">
        <label className="text-sm" style={{ color: "var(--text-secondary)" }}>City
          <select name="nearCity" defaultValue={nearCity} className="input mt-1 block">
            {Object.keys(CITIES).map((city) => <option key={city} value={city}>{city}</option>)}
          </select>
        </label>
        <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Radius (km)
          <input name="radiusKm" type="number" min={5} max={500} defaultValue={radiusKm} className="input mt-1 block w-28" />
        </label>
        <button className="btn btn-primary btn-sm" type="submit">Update map</button>
        <Link className="btn btn-secondary btn-sm" href={"/jobs?country=" + coords.country}>List view</Link>
      </form>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <iframe title={"Map of jobs near " + nearCity} src={src} className="h-[420px] w-full border-0" loading="lazy" />
          <a className="block p-2 text-xs link" href={"https://www.openstreetmap.org/#map=12/" + coords.lat + "/" + coords.lng} target="_blank" rel="noreferrer">Open larger map</a>
        </div>
        <div className="space-y-2">
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>{data.jobs.length} vacancies within {radiusKm} km of {nearCity}</p>
          {data.jobs.slice(0, 12).map((job) => (
            <Link key={job.id} href={"/jobs/" + job.id} className="card block p-3">
              <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{job.title}</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>{job.company?.name ?? "Verified employer"} · {job.location?.city ?? nearCity}</p>
            </Link>
          ))}
          {data.jobs.length === 0 ? <p className="card p-4 text-sm" style={{ color: "var(--text-muted)" }}>No vacancies in this radius yet.</p> : null}
        </div>
      </div>
    </div>
  );
}
