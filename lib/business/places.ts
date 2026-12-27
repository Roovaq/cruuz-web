export type CompanyPlace = { id: string; title: string; subtitle: string; latitude: number; longitude: number };

type Request = <T>(path: string, options?: RequestInit) => Promise<T>;

export async function searchCompanyPlaces(request: Request, rawQuery: string, signal: AbortSignal): Promise<CompanyPlace[]> {
  const query = rawQuery.trim();
  if (query.length < 2 || query.length > 120 || signal.aborted) return [];
  const payload = await request<{ success?: boolean; places?: unknown }>(
    "/maps/search-places?" + new URLSearchParams({ q: query }).toString(),
    { signal }
  );
  if (signal.aborted) return [];
  if (payload?.success !== true || !Array.isArray(payload.places)) throw new Error("Location search unavailable.");
  return payload.places.filter((place): place is CompanyPlace =>
    !!place && typeof place.id === "string" && typeof place.title === "string" && !!place.title.trim() &&
    typeof place.subtitle === "string" && typeof place.latitude === "number" && Number.isFinite(place.latitude) &&
    Math.abs(place.latitude) <= 90 && typeof place.longitude === "number" &&
    Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180
  );
}
