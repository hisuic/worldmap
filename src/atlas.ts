import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'

export type City = {
  name: string
  coordinates: [longitude: number, latitude: number]
}

export type Country = {
  code: string
  name: string
  region: string
  flag: string
  language: string
  languageTag: string
  greeting: string
  capital: City
  capitalLabel?: string
  capitalNote?: string
  cities: City[]
}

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
