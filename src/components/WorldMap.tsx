import {
  geoAzimuthalEqualArea,
  geoCentroid,
  geoDistance,
  geoGraticule,
  geoNaturalEarth1,
  geoPath,
  type GeoProjection,
} from 'd3-geo'
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import type { FeatureCollection } from 'geojson'
import { Maximize, Minus, Plus } from 'lucide-react'
import type { AtlasGeography, Country } from '../atlas'
import './WorldMap.css'

type Point = [number, number]
type Size = { width: number; height: number }
type Viewport = { scale: number; x: number; y: number }

type WorldMapProps = {
  geography: AtlasGeography
  countries: readonly Country[]
  interactive?: boolean
  onSelectCountry: (code: string) => void
  incorrectCountryId?: string | null
  correctCountryId?: string | null
}

type MapTarget = {
  code: string
  name: string
  paths: string[]
  area: number
  anchor: Point
}

type PanGesture = {
  id: number
  origin: Point
  viewport: Viewport
  moved: boolean
}

const zoomLevels = [1, 1.8, 3.2, 5.6, 10, 16]
const initialViewport = { scale: 1, x: 0, y: 0 }
const smallCountryArea = 8
const overviewMarkerArea = 2.5
const markerHitRadius = 8
const worldGrid = geoGraticule().step([30, 30])()

// Use a regional detail view where distant islands would make the city map too small.
const cityRegionDegrees: Record<string, number> = { fj: 4.5, fr: 15, nl: 6, nz: 18 }

function useMapSize() {
  const container = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })

  useEffect(() => {
    const element = container.current
    if (!element) return

    const measure = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      setSize((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      )
    }

    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [])

  return { container, size }
}

function project(projection: GeoProjection, coordinates: readonly number[]) {
  return projection([coordinates[0], coordinates[1]])
}

function constrain(viewport: Viewport, { width, height }: Size): Viewport {
  return {
    scale: viewport.scale,
    x: Math.min(0, Math.max(width * (1 - viewport.scale), viewport.x)),
    y: Math.min(0, Math.max(height * (1 - viewport.scale), viewport.y)),
  }
}

function projectWorld(geography: AtlasGeography, countries: readonly Country[], size: Size) {
  if (size.width < 40 || size.height < 40 || !geography.features.length) return null

  const padding = size.width < 500 ? 7 : 18
  const projection = geoNaturalEarth1().precision(0.45).fitExtent(
    [[padding, padding], [size.width - padding, size.height - padding]],
    geography,
  )
  const path = geoPath(projection)
  const countriesByCode = new Map(countries.map((country) => [country.code, country]))
  const targetsByCode = new Map<string, MapTarget>()
  const background: string[] = []

  for (const feature of geography.features) {
    const shape = path(feature)
    if (!shape) continue

    const code = feature.properties?.code
    const country = code ? countriesByCode.get(code) : undefined
    if (!country) {
      background.push(shape)
      continue
    }

    const area = path.area(feature)
    const target = targetsByCode.get(country.code)
    if (target) {
      target.paths.push(shape)
      target.area += area
      continue
    }

    const anchor = project(projection, country.capital.coordinates) ?? path.centroid(feature)
    targetsByCode.set(country.code, {
      code: country.code,
      name: country.name,
      paths: [shape],
      area,
      anchor,
    })
  }

  return {
    grid: path(worldGrid) ?? undefined,
    background,
    // Small states are drawn last so their markers can sit over adjacent land.
    targets: [...targetsByCode.values()].sort((a, b) => b.area - a.area),
  }
}

const directions: Record<string, Point> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

function nearbyTarget(targets: MapTarget[], from: MapTarget, direction: Point) {
  let closest: MapTarget | undefined
  let bestDistance = Infinity

  for (const target of targets) {
    const deltaX = target.anchor[0] - from.anchor[0]
    const deltaY = target.anchor[1] - from.anchor[1]
    const forward = deltaX * direction[0] + deltaY * direction[1]
    if (forward <= 0) continue

    const sideways = deltaX * direction[1] - deltaY * direction[0]
    const distance = forward + Math.abs(sideways) * 3
    if (distance < bestDistance) {
      closest = target
      bestDistance = distance
    }
  }

  return closest
}

function nearestMarker(targets: MapTarget[], point: DOMPoint, scale: number, fallback: MapTarget) {
  let closest = fallback
  let bestDistance = markerHitRadius / scale

  for (const target of targets) {
    if (target.area * scale ** 2 >= smallCountryArea) continue

    const distance = Math.hypot(target.anchor[0] - point.x, target.anchor[1] - point.y)
    if (distance < bestDistance) {
      closest = target
      bestDistance = distance
    }
  }

  return closest
}

export function WorldMap({
  geography,
  countries,
  interactive = false,
  onSelectCountry,
  incorrectCountryId,
  correctCountryId,
}: WorldMapProps) {
  const { container, size } = useMapSize()
  const [viewport, setViewport] = useState(initialViewport)
  const [focusedCode, setFocusedCode] = useState<string>()
  const [panning, setPanning] = useState(false)
  const gesture = useRef<PanGesture | null>(null)
  const suppressClick = useRef(false)
  const targetElements = useRef(new Map<string, SVGGElement>())
  const titleId = useId()
  const instructionId = useId()

  const map = useMemo(() => projectWorld(geography, countries, size), [geography, countries, size])
  const camera = constrain(viewport, size)
  const isZoomed = camera.scale > 1
  const zoomLevel = zoomLevels.indexOf(camera.scale)
  const defaultTarget = map?.targets.find(({ code }) => code === 'eg') ?? map?.targets[0]

  function zoomTo(level: number) {
    const scale = zoomLevels[level]
    if (!scale) return

    const ratio = scale / camera.scale
    setViewport(constrain({
      scale,
      x: size.width / 2 - (size.width / 2 - camera.x) * ratio,
      y: size.height / 2 - (size.height / 2 - camera.y) * ratio,
    }, size))
  }

  function startPan(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || !event.isPrimary) return
    suppressClick.current = false
    if (!isZoomed) return

    gesture.current = {
      id: event.pointerId,
      origin: [event.clientX, event.clientY],
      viewport: camera,
      moved: false,
    }
  }

  function movePan(event: PointerEvent<SVGSVGElement>) {
    const drag = gesture.current
    if (!drag || event.pointerId !== drag.id) return

    const deltaX = event.clientX - drag.origin[0]
    const deltaY = event.clientY - drag.origin[1]
    if (!drag.moved) {
      if (Math.hypot(deltaX, deltaY) < 5) return
      drag.moved = true
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setPanning(true)
    }

    setViewport(constrain({
      scale: drag.viewport.scale,
      x: drag.viewport.x + deltaX,
      y: drag.viewport.y + deltaY,
    }, size))
  }

  function endPan(event: PointerEvent<SVGSVGElement>) {
    if (gesture.current?.id !== event.pointerId) return
    gesture.current = null
    setPanning(false)
  }

  function handleTargetKey(event: KeyboardEvent<SVGGElement>, target: MapTarget) {
    if (!interactive || !map) return

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelectCountry(target.code)
      return
    }

    const direction = directions[event.key]
    if (!direction) return

    event.preventDefault()
    const next = nearbyTarget(map.targets, target, direction)
    if (next) targetElements.current.get(next.code)?.focus({ preventScroll: true })
  }

  function handleTargetFocus(event: FocusEvent<SVGGElement>, target: MapTarget) {
    setFocusedCode(target.code)
    if (!isZoomed || !event.currentTarget.matches(':focus-visible')) return

    const [x, y] = target.anchor
    const projectedX = x * camera.scale + camera.x
    const projectedY = y * camera.scale + camera.y
    const margin = 22
    if (
      projectedX < margin || projectedX > size.width - margin ||
      projectedY < margin || projectedY > size.height - margin
    ) {
      setViewport(constrain({
        scale: camera.scale,
        x: size.width / 2 - x * camera.scale,
        y: size.height / 2 - y * camera.scale,
      }, size))
    }
  }

  function handleTargetClick(event: MouseEvent<SVGGElement>, target: MapTarget) {
    if (event.detail === 0) {
      onSelectCountry(target.code)
      return
    }
    if (suppressClick.current || !map) return

    // Hit areas can overlap in small regions, so select the visible marker nearest the pointer.
    const matrix = event.target instanceof SVGCircleElement ? event.currentTarget.getScreenCTM() : null
    const selected = matrix
      ? nearestMarker(
        map.targets,
        new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()),
        camera.scale,
        target,
      )
      : target
    onSelectCountry(selected.code)
  }

  return (
    <div className="world-map" ref={container}>
      {map && (
        <svg
          className={`world-map__drawing${isZoomed ? ' is-zoomed' : ''}${panning ? ' is-panning' : ''}`}
          viewBox={`0 0 ${size.width} ${size.height}`}
          role={interactive ? 'group' : 'img'}
          aria-labelledby={titleId}
          aria-describedby={interactive ? instructionId : undefined}
          onPointerDown={startPan}
          onPointerMove={movePan}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onPointerLeave={(event) => {
            if (!gesture.current?.moved) endPan(event)
          }}
          onLostPointerCapture={endPan}
        >
          <title id={titleId}>世界地図</title>
          {interactive && (
            <desc id={instructionId}>矢印キーで国を切り替え、Enterキーで選択できます。</desc>
          )}
          <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>
            <path className="world-map__grid" d={map.grid} aria-hidden="true" />
            <g aria-hidden="true">
              {map.background.map((shape, index) => (
                <path className="world-map__land world-map__land--background" key={index} d={shape} />
              ))}
            </g>
            {map.targets.map((target) => {
              const status = target.code === correctCountryId
                ? ' is-correct'
                : target.code === incorrectCountryId ? ' is-incorrect' : ''
              const emphasized = interactive || status !== ''
              const showMarker = target.area * camera.scale ** 2 < (emphasized ? smallCountryArea : overviewMarkerArea)

              return (
                <g
                  className={`world-map__target${interactive ? ' is-selectable' : ''}${status}`}
                  key={target.code}
                  ref={(element) => {
                    if (element) targetElements.current.set(target.code, element)
                    else targetElements.current.delete(target.code)
                  }}
                  data-country-code={target.code}
                  role={interactive ? 'button' : undefined}
                  tabIndex={interactive ? (target.code === (focusedCode ?? defaultTarget?.code) ? 0 : -1) : undefined}
                  aria-label={interactive ? target.name : undefined}
                  onFocus={interactive ? (event) => handleTargetFocus(event, target) : undefined}
                  onKeyDown={interactive ? (event) => handleTargetKey(event, target) : undefined}
                  onClick={interactive ? (event) => handleTargetClick(event, target) : undefined}
                >
                  {target.paths.map((shape, index) => (
                    <path className="world-map__land" key={index} d={shape} />
                  ))}
                  {showMarker && (
                    <g transform={`translate(${target.anchor[0]} ${target.anchor[1]})`} aria-hidden="true">
                      <circle className="world-map__marker" r={(emphasized ? 2.3 : 1.55) / camera.scale} />
                      {interactive && <circle className="world-map__hit-area" r={markerHitRadius / camera.scale} />}
                    </g>
                  )}
                </g>
              )
            })}
          </g>
        </svg>
      )}
      <div className="world-map__controls" role="group" aria-label="地図の表示操作">
        <button
          type="button"
          aria-label="地図を拡大"
          title="拡大"
          disabled={!map || zoomLevel === zoomLevels.length - 1}
          onClick={() => zoomTo(zoomLevel + 1)}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="地図を縮小"
          title="縮小"
          disabled={!isZoomed}
          onClick={() => zoomTo(zoomLevel - 1)}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="世界地図全体を表示"
          title="全体を表示"
          disabled={!isZoomed}
          onClick={() => setViewport(initialViewport)}
        >
          <Maximize size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

type LabeledPoint = { name: string; point: Point; capital: boolean }
type TextBox = { x: number; y: number; width: number; height: number }

function boxesOverlap(a: TextBox, b: TextBox) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y
}

function labelCities(points: LabeledPoint[], size: Size) {
  const placements: TextBox[] = []
  const markers = points.map(({ point: [x, y] }) => ({ x: x - 5, y: y - 5, width: 10, height: 10 }))

  return points.map((city) => {
    const [x, y] = city.point
    const width = Array.from(city.name).reduce((total, char) => total + (char.charCodeAt(0) > 255 ? 12 : 7), 0)
    const height = 15
    const candidates = [9, 20, 34, 50].flatMap((gap) => [
      { x: x + gap, y: y - height / 2 },
      { x: x - gap - width, y: y - height / 2 },
      { x: x - width / 2, y: y - gap - height },
      { x: x - width / 2, y: y + gap },
      { x: x + gap, y: y - gap - height },
      { x: x - gap - width, y: y + gap },
    ])
    const label = candidates.map((candidate) => ({ ...candidate, width, height })).find((candidate) =>
      candidate.x >= 4 && candidate.x + width <= size.width - 4 &&
      candidate.y >= 4 && candidate.y + height <= size.height - 4 &&
      !markers.some((marker) => boxesOverlap(candidate, marker)) &&
      !placements.some((placement) => boxesOverlap(candidate, placement)),
    )

    if (!label) return { ...city, label: undefined, leader: undefined }

    placements.push(label)
    const edgeX = Math.max(label.x, Math.min(x, label.x + label.width))
    const edgeY = Math.max(label.y, Math.min(y, label.y + label.height))
    const leader: Point | undefined = Math.hypot(edgeX - x, edgeY - y) > 16 ? [edgeX, edgeY] : undefined
    return { ...city, label, leader }
  })
}

function projectCountry(geography: AtlasGeography, country: Country, size: Size) {
  if (size.width < 48 || size.height < 48) return null

  const cities = [country.capital, ...country.cities]
  const focusDegrees = cityRegionDegrees[country.code]
  const focusRadius = focusDegrees ? Math.max(
    focusDegrees * Math.PI / 180,
    ...cities.map((city) => geoDistance(country.capital.coordinates, city.coordinates)),
  ) : 0
  const collection: AtlasGeography = {
    type: 'FeatureCollection',
    features: geography.features.filter(({ properties }) => properties?.code === country.code),
  }
  if (!collection.features.length) return null

  if (focusRadius) {
    collection.features = collection.features.map((feature) => {
      if (feature.geometry.type !== 'MultiPolygon') return feature

      const coordinates = feature.geometry.coordinates.filter((polygon) =>
        geoDistance(country.capital.coordinates, geoCentroid({ type: 'Polygon', coordinates: polygon })) < focusRadius,
      )

      return coordinates.length
        ? { ...feature, geometry: { type: 'MultiPolygon', coordinates } }
        : feature
    })
  }

  const extent: FeatureCollection = {
    type: 'FeatureCollection',
    features: [...collection.features, {
      type: 'Feature',
      properties: null,
      geometry: { type: 'MultiPoint', coordinates: cities.map((city) => city.coordinates) },
    }],
  }
  const [longitude, latitude] = geoCentroid(collection)
  const projection = geoAzimuthalEqualArea().rotate([-longitude, -latitude]).fitExtent(
    [[24, 20], [size.width - 24, size.height - 20]],
    extent,
  )
  const path = geoPath(projection)
  const points: LabeledPoint[] = []

  for (const [index, city] of cities.entries()) {
    const point = project(projection, city.coordinates)
    if (point) points.push({ name: city.name, point, capital: index === 0 })
  }

  return {
    shape: path(collection) ?? undefined,
    cities: labelCities(points, focusRadius ? { ...size, height: size.height - 16 } : size),
    regional: Boolean(focusRadius),
  }
}

export function CountryMap({ country, geography }: { country: Country; geography: AtlasGeography }) {
  const { container, size } = useMapSize()
  const titleId = useId()
  const descriptionId = useId()
  const map = useMemo(() => projectCountry(geography, country, size), [geography, country, size])

  return (
    <div ref={container} className="country-map">
      {map && (
        <svg
          viewBox={`0 0 ${size.width} ${size.height}`}
          role="img"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
        >
          <title id={titleId}>{country.name}の地図</title>
          <desc id={descriptionId}>
            {map.regional && '主要都市周辺を表示。'}
            {country.capitalLabel ?? '首都'}は{country.capital.name}。
            {country.cities.length > 0 && `主要都市は${country.cities.map(({ name }) => name).join('、')}。`}
          </desc>
          <path className="country-map__land" d={map.shape} />
          {map.cities.map(({ name, point: [x, y], capital, label, leader }) => (
            <g className={capital ? 'country-map__capital' : 'country-map__city'} key={name}>
              <title>{name}</title>
              {leader && <line x1={x} y1={y} x2={leader[0]} y2={leader[1]} />}
              <circle cx={x} cy={y} r={capital ? 4.4 : 3.2} />
              {label && (
                <text x={label.x} y={label.y + label.height / 2} dominantBaseline="central">
                  {name}
                </text>
              )}
            </g>
          ))}
          {map.regional && (
            <text className="country-map__area" x={10} y={size.height - 9}>主要都市周辺</text>
          )}
        </svg>
      )}
    </div>
  )
}
