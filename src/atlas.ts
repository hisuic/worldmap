import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'

export type City = {
  name: string
  nameEn: string
  nameLocal?: string
  coordinates: [longitude: number, latitude: number]
}

export type Country = {
  code: string
  exploreOnly?: boolean
  name: string
  nameEn: string
  region: string
  flag?: string
  flagLabel?: string
  language?: string
  languageEn?: string
  languageTag?: string
  greeting?: string
  capital?: City
  capitalLabel?: string
  capitalLabelEn?: string
  capitalNote?: string
  capitalNoteEn?: string
  cities: City[]
}

export type FlaggedCountry = Country & { flag: string }

export type AtlasGeography = FeatureCollection<
  Polygon | MultiPolygon,
  { code: string | null }
>

export type Atlas = {
  countries: Country[]
  geography: AtlasGeography
}

export function atlasUrl(path: string) {
  return `${import.meta.env.BASE_URL}${path}`
}

export function hasFlag(country: Country): country is FlaggedCountry {
  return Boolean(country.flag)
}

export function normalizeCountryName(name: string) {
  return name.normalize('NFKD').replace(/[\p{Mark}'’]/gu, '').toLowerCase()
}

// Countries whose English name starts with the query, in their given order.
export function searchCountries<T extends Country>(countries: readonly T[], query: string): T[] {
  const term = normalizeCountryName(query.trim())
  return countries.filter((country) => normalizeCountryName(country.nameEn).startsWith(term))
}

async function readAtlasFile<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(atlasUrl(path), { signal })
  if (!response.ok) throw new Error(`Atlas request failed: ${response.status}`)
  return response.json() as Promise<T>
}

export async function loadAtlas(signal: AbortSignal): Promise<Atlas> {
  const [countries, geography] = await Promise.all([
    readAtlasFile<Country[]>('atlas/countries.json', signal),
    readAtlasFile<AtlasGeography>('atlas/world.json', signal),
  ])
  return { countries, geography }
}
