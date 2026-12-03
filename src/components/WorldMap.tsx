import {
  geoAzimuthalEqualArea,
  geoCentroid,
  geoDistance,
  geoGraticule,
  geoMercator,
  geoPath,
  type GeoProjection,
} from 'd3-geo'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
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
type Bounds = [Point, Point]
type Size = { width: number; height: number }
type Viewport = { scale: number; x: number; y: number }

type WorldMapProps = {
  geography: AtlasGeography
  countries: readonly Country[]
  interactive?: boolean
  showHoverNames?: boolean
  onSelectCountry: (code: string) => void
  // A new object moves the view to the place. maxScale keeps its surroundings in view.
  countryFocus?: { code: string; maxScale?: number }
  solvedCountryCodes?: ReadonlySet<string>
  notedCountryCodes?: ReadonlySet<string>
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

type PinchGesture = { kind: 'pinch'; center: Point; distance: number }
type Gesture = PinchGesture | { kind: 'pan'; origin: Point; viewport: Viewport; moved: boolean }

const zoomLevels = [1, 1.8, 3.2, 5.6, 10, 16]
const maxZoom = zoomLevels[zoomLevels.length - 1]
const zoomEpsilon = 0.00001
// Zoom per wheel pixel, as a natural log. Trackpad pinches send small Ctrl+wheel deltas.
const pinchZoomRate = 0.01
const wheelZoomRate = 0.003
const wheelLinePixels = 40
// Coalesced or free-spinning wheel events zoom by at most a factor of two each.
const maxWheelZoomStep = Math.LN2
const initialViewport = { scale: 1, x: 0, y: 0 }
const smallCountryArea = 8
const overviewMarkerArea = 2.5
const markerHitRadius = 8
const highlightedMarkerRadius = 4
// Markers are dark in the light theme, so a ring rather than a color marks notes.
const noteRingGap = 2
const worldGrid = geoGraticule().step([30, 30])()
const englishList = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' })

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

function worldExtent({ width, height }: Size): Bounds {
  const padding = width < 500 ? 7 : 18
  const halfSize = Math.max(0, Math.min(width, height) / 2 - padding)
  return [
    [width / 2 - halfSize, height / 2 - halfSize],
    [width / 2 + halfSize, height / 2 + halfSize],
  ]
}

function constrainAxis(offset: number, screenSize: number, start: number, end: number, scale: number) {
  const min = screenSize - end * scale
  const max = -start * scale
  return min > max ? (min + max) / 2 : Math.min(max, Math.max(min, offset))
}

function constrain(viewport: Viewport, size: Size): Viewport {
  const [[left, top], [right, bottom]] = worldExtent(size)
  const { scale } = viewport
  return {
    scale,
    x: constrainAxis(viewport.x, size.width, left, right, scale),
    y: constrainAxis(viewport.y, size.height, top, bottom, scale),
  }
}

function constrainScale(scale: number) {
  return scale <= 1 + zoomEpsilon ? 1 : Math.min(maxZoom, scale)
}

function scaleAround(viewport: Viewport, from: Point, to: Point, scale: number): Viewport {
  const ratio = scale / viewport.scale
  return {
    scale,
    x: to[0] - (from[0] - viewport.x) * ratio,
    y: to[1] - (from[1] - viewport.y) * ratio,
  }
}

function pointerPoint(event: PointerEvent<SVGSVGElement>): Point {
  const { left, top } = event.currentTarget.getBoundingClientRect()
  return [event.clientX - left, event.clientY - top]
}

function pinchBetween(first: Point, second: Point): PinchGesture {
  return {
    kind: 'pinch',
    center: [(first[0] + second[0]) / 2, (first[1] + second[1]) / 2],
    distance: Math.max(1, Math.hypot(first[0] - second[0], first[1] - second[1])),
  }
}

function projectWorld(geography: AtlasGeography, countries: readonly Country[], size: Size) {
  if (size.width < 40 || size.height < 40 || !geography.features.length) return null

  // Fit D3's clipped Web Mercator world, including its equal north and south limits.
  const projection = geoMercator().precision(0.45).fitExtent(worldExtent(size), { type: 'Sphere' })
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

    const capitalPoint = country.capital && project(projection, country.capital.coordinates)
    const anchor = capitalPoint ?? path.centroid(feature)
    targetsByCode.set(country.code, {
      code: country.code,
      name: country.nameEn,
      paths: [shape],
      area,
      anchor,
    })
  }

  return {
    projection,
    grid: path(worldGrid) ?? undefined,
    background,
    // Small states are drawn last so their markers can sit over adjacent land.
    targets: [...targetsByCode.values()].sort((a, b) => b.area - a.area),
  }
}

function distanceFromBounds([x, y]: Point, [[left, top], [right, bottom]]: Bounds) {
  return Math.hypot(Math.max(left - x, x - right, 0), Math.max(top - y, y - bottom, 0))
}

function fitCountry(
  geography: AtlasGeography,
  target: MapTarget,
  projection: GeoProjection,
  size: Size,
  maxScale = maxZoom,
): Viewport {
  const path = geoPath(projection)
  const east = project(projection, [180, 0])?.[0] ?? size.width
  const west = project(projection, [-180, 0])?.[0] ?? 0
  const seamWidth = (east - west) * 0.7
  const parts = geography.features
    .filter((feature) => feature.properties?.code === target.code)
    .flatMap(({ geometry }) => geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates])
    .flatMap((coordinates) => {
      const bounds = path.bounds({ type: 'Polygon', coordinates })
      const [[left, top], [right, bottom]] = bounds
      // Antarctica's mainland spans the clipped southern edge. Other seam-spanning
      // polygons can include distant fragments on both sides of the map.
      const crossesSeam = target.code !== 'aq' && right - left >= seamWidth
      if (!Number.isFinite(left + top + right + bottom) || crossesSeam) return []
      return [{ bounds, distance: distanceFromBounds(target.anchor, bounds), area: (right - left) * (bottom - top) }]
    })
    .sort((a, b) => a.distance - b.distance || b.area - a.area)

  const [anchorX, anchorY] = target.anchor
  const [[homeLeft, homeTop], [homeRight, homeBottom]] = parts[0]?.bounds ?? [target.anchor, target.anchor]
  let left = Math.min(homeLeft, anchorX)
  let top = Math.min(homeTop, anchorY)
  let right = Math.max(homeRight, anchorX)
  let bottom = Math.max(homeBottom, anchorY)
  const nearbyRadius = Math.max(projection.scale() * 0.24, Math.max(right - left, bottom - top) * 0.65)

  for (const { bounds: [[partLeft, partTop], [partRight, partBottom]] } of parts.slice(1)) {
    const centerX = (partLeft + partRight) / 2
    const centerY = (partTop + partBottom) / 2
    if (Math.hypot(centerX - anchorX, centerY - anchorY) > nearbyRadius) continue

    left = Math.min(left, partLeft)
    top = Math.min(top, partTop)
    right = Math.max(right, partRight)
    bottom = Math.max(bottom, partBottom)
  }

  const scale = constrainScale(Math.min(
    maxScale,
    size.width * 0.65 / Math.max(1, right - left),
    size.height * 0.68 / Math.max(1, bottom - top),
  ))
  return {
    scale,
    x: size.width / 2 - (left + right) * scale / 2,
    y: size.height / 2 - (top + bottom) * scale / 2,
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

function showsCountryMarker(target: MapTarget, scale: number, areaLimit: number, highlightedCode?: string) {
  return target.area * scale ** 2 < areaLimit ||
    (target.code === highlightedCode && target.area < overviewMarkerArea)
}

function nearestMapTarget(
  targets: MapTarget[],
  point: DOMPoint,
  scale: number,
  fallback: MapTarget,
  landCode: string | null | undefined,
  highlightedCode?: string,
) {
  let closest = fallback
  let bestDistance = markerHitRadius / scale

  for (const target of targets) {
    if (target.code !== landCode && !showsCountryMarker(target, scale, smallCountryArea, highlightedCode)) continue

    const distance = Math.hypot(target.anchor[0] - point.x, target.anchor[1] - point.y)
    if (distance < bestDistance) {
      closest = target
      bestDistance = distance
    }
  }

  // Touch coordinates can round two markers less than a pixel apart to the same point.
  const highlighted = highlightedCode ? targets.find((target) => target.code === highlightedCode) : undefined
  if (highlighted && closest !== highlighted && showsCountryMarker(highlighted, scale, smallCountryArea, highlightedCode)) {
    const [x, y] = highlighted.anchor
    const markersOverlap = Math.hypot(x - closest.anchor[0], y - closest.anchor[1]) * scale < 1
    const hitHighlighted = Math.hypot(x - point.x, y - point.y) * scale <= highlightedMarkerRadius
    if (markersOverlap && hitHighlighted) return highlighted
  }

  return closest
}

export function WorldMap({
  geography,
  countries,
  interactive = false,
  showHoverNames = false,
  onSelectCountry,
  countryFocus,
  solvedCountryCodes,
  notedCountryCodes,
  incorrectCountryId,
  correctCountryId,
}: WorldMapProps) {
  const { container, size } = useMapSize()
  const [viewport, setViewport] = useState(initialViewport)
  const drawing = useRef<SVGSVGElement>(null)
  const latestViewport = useRef(initialViewport)
  const landedCountryFocus = useRef<WorldMapProps['countryFocus']>(undefined)
  const [focusedCode, setFocusedCode] = useState<string>()
  const [panning, setPanning] = useState(false)
  const contacts = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const suppressClick = useRef(false)
  const touchTap = useRef<{ pointerId: number; point: Point } | null>(null)
  const targetElements = useRef(new Map<string, SVGGElement>())
  const instructionId = useId()

  const map = useMemo(() => projectWorld(geography, countries, size), [geography, countries, size])
  const highlightedCode = countryFocus?.code
  const drawTargets = useMemo(() => {
    if (!map) return []
    const highlighted = map.targets.find((target) => target.code === highlightedCode)
    // Keep the highlighted marker visible where it overlaps a neighboring shape.
    return highlighted ? [...map.targets.filter((target) => target !== highlighted), highlighted] : map.targets
  }, [map, highlightedCode])
  const camera = constrain(viewport, size)
  const isZoomed = camera.scale > 1
  const zoomIn = zoomLevels.find((level) => level > camera.scale + zoomEpsilon)
  const zoomOut = zoomLevels.filter((level) => level < camera.scale - zoomEpsilon).at(-1) ?? 1
  const defaultTarget = map?.targets.find(({ code }) => code === 'eg') ?? map?.targets[0]

  const updateViewport = useCallback((next: Viewport) => {
    const bounded = constrain(next, size)
    latestViewport.current = bounded
    setViewport(bounded)
  }, [size])

  useLayoutEffect(() => {
    if (!map || !countryFocus) return
    const target = map.targets.find(({ code }) => code === countryFocus.code)
    if (!target) return

    updateViewport(fitCountry(geography, target, map.projection, size, countryFocus.maxScale))
    setFocusedCode(target.code)
  }, [countryFocus, geography, map, size, updateViewport])

  useEffect(() => {
    const element = drawing.current
    if (!map || !element) return

    const zoomFromWheel = (event: WheelEvent) => {
      // Firefox reports lines unless deltaY is read before deltaMode.
      const deltaY = event.deltaY
      if (!event.cancelable || deltaY === 0) return

      event.preventDefault()
      const { left, top } = element.getBoundingClientRect()
      const anchor: Point = [event.clientX - left, event.clientY - top]
      const deltaMode = event.deltaMode
      const unit = deltaMode === WheelEvent.DOM_DELTA_LINE
        ? wheelLinePixels
        : deltaMode === WheelEvent.DOM_DELTA_PAGE ? size.height : 1
      const rate = event.ctrlKey ? pinchZoomRate : wheelZoomRate
      const step = Math.max(-maxWheelZoomStep, Math.min(maxWheelZoomStep, -deltaY * unit * rate))
      const previous = constrain(latestViewport.current, size)
      const scale = constrainScale(previous.scale * Math.exp(step))
      updateViewport(scaleAround(previous, anchor, anchor, scale))
    }

    element.addEventListener('wheel', zoomFromWheel, { passive: false })
    return () => element.removeEventListener('wheel', zoomFromWheel)
  }, [map, size, updateViewport])

  function zoomTo(scale: number) {
    const center: Point = [size.width / 2, size.height / 2]
    updateViewport(scaleAround(camera, center, center, scale))
  }

  function startGesture(event: PointerEvent<SVGSVGElement>) {
    const points = contacts.current
    if (event.button !== 0 || points.size >= 2 || (points.size && event.pointerType !== 'touch')) return

    const position = pointerPoint(event)
    points.set(event.pointerId, position)
    if (points.size === 1) {
      suppressClick.current = false
      touchTap.current = null
      gesture.current = { kind: 'pan', origin: position, viewport: constrain(latestViewport.current, size), moved: false }
      return
    }

    const [first, second] = points.values()
    gesture.current = pinchBetween(first, second)
    suppressClick.current = true
    for (const id of points.keys()) event.currentTarget.setPointerCapture(id)
    setPanning(true)
  }

  function moveGesture(event: PointerEvent<SVGSVGElement>) {
    const points = contacts.current
    const active = gesture.current
    if (!active || !points.has(event.pointerId)) return

    const position = pointerPoint(event)
    points.set(event.pointerId, position)
    if (active.kind === 'pinch') {
      const [first, second] = points.values()
      const next = pinchBetween(first, second)
      const previous = constrain(latestViewport.current, size)
      const scale = constrainScale(previous.scale * next.distance / active.distance)
      updateViewport(scaleAround(previous, active.center, next.center, scale))
      gesture.current = next
      return
    }

    const deltaX = position[0] - active.origin[0]
    const deltaY = position[1] - active.origin[1]
    if (!active.moved) {
      if (Math.hypot(deltaX, deltaY) < 5) return
      active.moved = true
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setPanning(active.viewport.scale > 1)
    }
    if (active.viewport.scale === 1) return

    updateViewport({
      scale: active.viewport.scale,
      x: active.viewport.x + deltaX,
      y: active.viewport.y + deltaY,
    })
  }

  function endGesture(event: PointerEvent<SVGSVGElement>) {
    const points = contacts.current
    if (!points.delete(event.pointerId)) return

    const [remaining] = points.values()
    if (remaining) {
      const previous = constrain(latestViewport.current, size)
      gesture.current = { kind: 'pan', origin: remaining, viewport: previous, moved: true }
      setPanning(previous.scale > 1)
      return
    }

    if (event.type === 'pointerup' && event.pointerType === 'touch' && !suppressClick.current) {
      touchTap.current = { pointerId: event.pointerId, point: [event.clientX, event.clientY] }
    }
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
    // The picker moves keyboard focus on selection. The country fit positions that first landing.
    if (target.code === countryFocus?.code && landedCountryFocus.current !== countryFocus) {
      landedCountryFocus.current = countryFocus
      return
    }
    const current = constrain(latestViewport.current, size)
    if (current.scale <= 1 || !event.currentTarget.matches(':focus-visible')) return

    const [x, y] = target.anchor
    const projectedX = x * current.scale + current.x
    const projectedY = y * current.scale + current.y
    const margin = 22
    if (
      projectedX < margin || projectedX > size.width - margin ||
      projectedY < margin || projectedY > size.height - margin
    ) {
      updateViewport({
        scale: current.scale,
        x: size.width / 2 - x * current.scale,
        y: size.height / 2 - y * current.scale,
      })
    }
  }

  function handleTargetClick(event: MouseEvent<SVGGElement>, target: MapTarget) {
    if (event.detail === 0) {
      onSelectCountry(target.code)
      return
    }
    if (suppressClick.current || !map) return

    const tap = touchTap.current
    touchTap.current = null
    const nativeEvent = event.nativeEvent
    // Touch browsers may move the synthesized click toward the visible marker.
    const [x, y] = tap && nativeEvent instanceof window.PointerEvent && nativeEvent.pointerId === tap.pointerId
      ? tap.point
      : [event.clientX, event.clientY]
    const matrix = event.target instanceof SVGCircleElement ? event.currentTarget.getScreenCTM() : null
    // A marker's transparent hit area can cover its neighbors' land or markers.
    const land = matrix && document.elementsFromPoint(x, y)
      .find((element) => element.matches('.world-map__target > .world-map__land'))
    const selected = matrix
      ? nearestMapTarget(
        map.targets,
        new DOMPoint(x, y).matrixTransform(matrix.inverse()),
        camera.scale,
        target,
        land ? land.parentElement?.getAttribute('data-country-code') : undefined,
        countryFocus?.code,
      )
      : target
    onSelectCountry(selected.code)
  }

  return (
    <div className="world-map" ref={container}>
      {map && (
        <svg
          ref={drawing}
          className={`world-map__drawing${isZoomed ? ' is-zoomed' : ''}${panning ? ' is-panning' : ''}${notedCountryCodes ? ' shows-notes' : ''}`}
          viewBox={`0 0 ${size.width} ${size.height}`}
          role={interactive ? 'group' : 'img'}
          aria-label="World map"
          aria-describedby={interactive ? instructionId : undefined}
          onPointerDown={startGesture}
          onPointerMove={moveGesture}
          onPointerUp={endGesture}
          onPointerCancel={endGesture}
          onPointerLeave={(event) => {
            if (event.pointerType !== 'touch' && !event.currentTarget.hasPointerCapture(event.pointerId)) endGesture(event)
          }}
          onLostPointerCapture={(event) => {
            // A contact may transfer implicit capture from a country to the SVG.
            if (event.target === event.currentTarget) endGesture(event)
          }}
        >
          {!showHoverNames && <title>World map</title>}
          {interactive && (
            <desc id={instructionId}>Use the arrow keys to move between places. Press Enter to select.</desc>
          )}
          <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>
            <path className="world-map__grid" d={map.grid} aria-hidden="true" />
            <g aria-hidden="true">
              {map.background.map((shape, index) => (
                <path className="world-map__land world-map__land--background" key={index} d={shape} />
              ))}
            </g>
            {drawTargets.map((target) => {
              const highlighted = target.code === highlightedCode
              const solved = solvedCountryCodes?.has(target.code) ?? false
              const noted = notedCountryCodes?.has(target.code) ?? false
              const status = target.code === correctCountryId
                ? ' is-correct'
                : target.code === incorrectCountryId ? ' is-incorrect' : ''
              const emphasized = interactive || highlighted || solved || noted || status !== ''
              const showMarker = showsCountryMarker(
                target,
                camera.scale,
                emphasized ? smallCountryArea : overviewMarkerArea,
                countryFocus?.code,
              )
              const markerRadius = highlighted ? highlightedMarkerRadius : emphasized ? 2.3 : 1.55

              return (
                <g
                  className={`world-map__target${interactive ? ' is-selectable' : ''}${highlighted ? ' is-highlighted' : ''}${solved ? ' is-solved' : ''}${noted ? ' is-noted' : ''}${status}`}
                  key={target.code}
                  ref={(element) => {
                    if (element) targetElements.current.set(target.code, element)
                    else targetElements.current.delete(target.code)
                  }}
                  data-country-code={target.code}
                  role={interactive ? 'button' : undefined}
                  tabIndex={interactive ? (target.code === (focusedCode ?? defaultTarget?.code) ? 0 : -1) : undefined}
                  aria-label={interactive ? target.name : undefined}
                  aria-current={highlighted ? 'location' : undefined}
                  aria-description={!interactive ? undefined : solved ? 'Solved' : noted ? 'Has notes' : undefined}
                  onFocus={interactive ? (event) => handleTargetFocus(event, target) : undefined}
                  onKeyDown={interactive ? (event) => handleTargetKey(event, target) : undefined}
                  onClick={interactive ? (event) => handleTargetClick(event, target) : undefined}
                >
                  {showHoverNames && <title>{target.name}</title>}
                  {target.paths.map((shape, index) => (
                    <path className="world-map__land" key={index} d={shape} />
                  ))}
                  {showMarker && (
                    <g transform={`translate(${target.anchor[0]} ${target.anchor[1]})`} aria-hidden="true">
                      <circle className="world-map__marker" r={markerRadius / camera.scale} />
                      {noted && <circle className="world-map__note-ring" r={(markerRadius + noteRingGap) / camera.scale} />}
                      {interactive && <circle className="world-map__hit-area" r={markerHitRadius / camera.scale} />}
                    </g>
                  )}
                </g>
              )
            })}
          </g>
        </svg>
      )}
      <div className="world-map__controls" role="group" aria-label="Map controls">
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={!map || zoomIn === undefined}
          onClick={() => zoomIn !== undefined && zoomTo(zoomIn)}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={!isZoomed}
          onClick={() => zoomTo(zoomOut)}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Reset map view"
          title="Reset map view"
          disabled={!isZoomed}
          onClick={() => updateViewport(initialViewport)}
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

  const { capital } = country
  const cities = capital ? [capital, ...country.cities] : country.cities
  const capitalCoordinates = capital?.coordinates
  const focusDegrees = cityRegionDegrees[country.code]
  const focusRadius = capitalCoordinates && focusDegrees ? Math.max(
    focusDegrees * Math.PI / 180,
    ...cities.map((city) => geoDistance(capitalCoordinates, city.coordinates)),
  ) : 0
  const collection: AtlasGeography = {
    type: 'FeatureCollection',
    features: geography.features.filter(({ properties }) => properties?.code === country.code),
  }
  if (!collection.features.length) return null

  if (capitalCoordinates && focusRadius) {
    collection.features = collection.features.map((feature) => {
      if (feature.geometry.type !== 'MultiPolygon') return feature

      const coordinates = feature.geometry.coordinates.filter((polygon) =>
        geoDistance(capitalCoordinates, geoCentroid({ type: 'Polygon', coordinates: polygon })) < focusRadius,
      )

      return coordinates.length
        ? { ...feature, geometry: { type: 'MultiPolygon', coordinates } }
        : feature
    })
  }

  const extent: FeatureCollection = cities.length ? {
    type: 'FeatureCollection',
    features: [...collection.features, {
      type: 'Feature',
      properties: null,
      geometry: { type: 'MultiPoint', coordinates: cities.map((city) => city.coordinates) },
    }],
  } : collection
  const [longitude, latitude] = geoCentroid(collection)
  const projection = geoAzimuthalEqualArea().rotate([-longitude, -latitude]).fitExtent(
    [[24, 20], [size.width - 24, size.height - 20]],
    extent,
  )
  const path = geoPath(projection)
  const points: LabeledPoint[] = []

  for (const city of cities) {
    const point = project(projection, city.coordinates)
    if (point) points.push({ name: city.nameEn, point, capital: city === capital })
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
  const { capital } = country
  const capitalRole = (country.capitalLabelEn ?? 'Capital').toLowerCase()
  const cityNames = englishList.format(country.cities.map(({ nameEn }) => nameEn))
  const description = [
    map?.regional && 'Showing the region around the featured cities.',
    capital && `${capital.nameEn} is the ${capitalRole}.`,
    cityNames && `${capital ? 'Other cities' : 'Places'} on the map include ${cityNames}.`,
  ].filter(Boolean).join(' ')

  return (
    <div ref={container} className="country-map">
      {map && (
        <svg
          viewBox={`0 0 ${size.width} ${size.height}`}
          role="img"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
        >
          <title id={titleId}>{country.nameEn} map</title>
          {description && <desc id={descriptionId}>{description}</desc>}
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
            <text className="country-map__area" x={10} y={size.height - 9}>Featured city area</text>
          )}
        </svg>
      )}
    </div>
  )
}
