import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Box,
  Compass,
  Download,
  Eye,
  Layers,
  LocateFixed,
  MapPin,
  Maximize2,
  Minus,
  Mountain,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { AreaUnit, GeoPoint, KmzFeature } from '../types/geodesy';
import { formatArea, formatPerimeter } from '../utils/geodesy';
import {
  buildD3PerspectiveScene,
  type ProjectedVertex3D,
  type ShadedMarker3D,
  type ShadedWallFace3D,
} from '../utils/d3KmzPerspective';
import { computeKmzRelativeElevation } from '../utils/elevacionRelativa';

interface KmzD3PerspectiveViewerProps {
  parcelCode: string;
  fileName: string;
  features: KmzFeature[];
  centroid: GeoPoint;
  totalAreaM2: number;
  totalPerimeterM: number;
  areaUnit: AreaUnit;
  selectedVertexIdx: number;
  onSelectVertex: (idx: number) => void;
  elevacionRelativa?: number | boolean;
  liveGpsPoint?: GeoPoint | null;
  onCaptureLiveGps?: () => void;
  isCapturingGps?: boolean;
  onExportCsvVertices?: () => void;
  compact?: boolean;
  onDropFile?: (file: File) => void;
}

type InspectedTarget =
  | { kind: 'feature'; featureId: string }
  | { kind: 'wall'; wallId: string }
  | { kind: 'vertex'; featureId: string; vertexIndex: number }
  | { kind: 'marker'; markerId: string };

interface HoverReadout {
  title: string;
  subtitle: string;
  sx: number;
  sy: number;
}

export const KmzD3PerspectiveViewer: React.FC<KmzD3PerspectiveViewerProps> = ({
  parcelCode,
  fileName,
  features,
  centroid,
  totalAreaM2,
  totalPerimeterM,
  areaUnit,
  selectedVertexIdx,
  onSelectVertex,
  elevacionRelativa = 1,
  liveGpsPoint,
  onCaptureLiveGps,
  isCapturingGps = false,
  onExportCsvVertices,
  compact = false,
  onDropFile,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 680,
    height: compact ? 290 : 410,
  });
  const [yawDeg, setYawDeg] = useState<number>(-34);
  const [pitchDeg, setPitchDeg] = useState<number>(46);
  const [zoom, setZoom] = useState<number>(1.04);
  const [extrusionScale, setExtrusionScale] = useState<number>(1.35);
  const [showDropShadow, setShowDropShadow] = useState<boolean>(true);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [pinnedTarget, setPinnedTarget] = useState<InspectedTarget>(() => ({
    kind: 'feature',
    featureId: features[0]?.id ?? '',
  }));
  const [hoveredTarget, setHoveredTarget] = useState<InspectedTarget | null>(null);
  const [hoverReadout, setHoverReadout] = useState<HoverReadout | null>(null);

  // Keep refs for D3 drag/hover handlers so SVG listeners stay responsive without re-binding stale closures
  const onSelectVertexRef = useRef(onSelectVertex);
  onSelectVertexRef.current = onSelectVertex;

  // Reset pinned target cleanly when a different KMZ/feature set is loaded
  useEffect(() => {
    setPinnedTarget({
      kind: 'feature',
      featureId: features[0]?.id ?? '',
    });
    setHoveredTarget(null);
    setHoverReadout(null);
  }, [features]);

  // Responsive ResizeObserver for crisp SVG sizing
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let rafId = 0;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        setStageSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    updateSize();
    const ro = new ResizeObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateSize();
      });
    });
    ro.observe(el);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Compute true 3D perspective & Lambertian shading via D3 projection engine
  const scene = useMemo(
    () =>
      buildD3PerspectiveScene(
        features,
        centroid,
        {
          width: stageSize.width,
          height: stageSize.height,
          yawDeg,
          pitchDeg,
          zoom,
          extrusionScale,
        },
        liveGpsPoint
      ),
    [features, centroid, stageSize.width, stageSize.height, yawDeg, pitchDeg, zoom, extrusionScale, liveGpsPoint]
  );

  const relElevMap = useMemo(
    () => computeKmzRelativeElevation(features, centroid, elevacionRelativa, 22),
    [features, centroid, elevacionRelativa]
  );

  // Non-passive wheel zoom listener so scrolling inside the 3D stage zooms smoothly without scrolling the page
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      setZoom((z) => Math.max(0.55, Math.min(2.6, Number((z + delta).toFixed(2)))));
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Attach D3 drag-to-orbit behavior to the SVG stage
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svgSel = d3.select(svgEl);

    const dragBehavior = d3
      .drag<SVGSVGElement, unknown>()
      .filter((event: MouseEvent) => event.button === 0)
      .on('drag', (event) => {
        setYawDeg((prev) => prev + event.dx * 0.48);
        setPitchDeg((prev) => Math.max(16, Math.min(84, prev - event.dy * 0.36)));
        setHoverReadout(null);
      });

    svgSel.call(dragBehavior);

    return () => {
      svgSel.on('.drag', null);
    };
  }, []);

  // Render D3 perspective layers declaratively & bind interactive D3 hover/click inspection
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    const activeTarget = pinnedTarget;
    const lineGen = d3.line<[number, number]>().x((d) => d[0]).y((d) => d[1]);
    const closedPolyPath = (pts: Array<[number, number]>) =>
      pts.length >= 2 ? `${lineGen(pts) ?? ''} Z` : '';

    // Clear dynamic scene group cleanly before redraw
    const root = svg.select<SVGGElement>('g.d3-scene-root');
    root.selectAll('*').remove();

    // 1. Perspective Reference Datum Grid
    const gridGroup = root.append('g').attr('class', 'd3-grid-layer');
    gridGroup
      .selectAll('line')
      .data(scene.gridLines)
      .enter()
      .append('line')
      .attr('x1', (d) => d.x1)
      .attr('y1', (d) => d.y1)
      .attr('x2', (d) => d.x2)
      .attr('y2', (d) => d.y2)
      .attr('stroke', (d) => (d.isMajor ? '#CBD5E1' : '#E2E8F0'))
      .attr('stroke-width', (d) => (d.isMajor ? 1.15 : 0.75))
      .attr('stroke-dasharray', (d) => (d.isMajor ? 'none' : '2 3'));

    // Projected North Compass Vector
    const compassGroup = root.append('g').attr('class', 'd3-compass');
    compassGroup
      .append('line')
      .attr('x1', scene.compassNorth.origin[0])
      .attr('y1', scene.compassNorth.origin[1])
      .attr('x2', scene.compassNorth.tip[0])
      .attr('y2', scene.compassNorth.tip[1])
      .attr('stroke', '#0F2942')
      .attr('stroke-width', 1.8)
      .attr('marker-end', 'url(#d3-north-arrow)');
    compassGroup
      .append('text')
      .attr('x', scene.compassNorth.tip[0])
      .attr('y', scene.compassNorth.tip[1] - 7)
      .attr('text-anchor', 'middle')
      .attr('fill', '#0F2942')
      .attr('font-size', '10px')
      .attr('font-weight', '700')
      .attr('font-family', 'JetBrains Mono, monospace')
      .text('N');

    // 2. Ground Cast Drop Shadows (adds floating depth separation)
    if (showDropShadow) {
      const shadowGroup = root
        .append('g')
        .attr('class', 'd3-shadow-layer')
        .attr('filter', 'url(#d3-ground-shadow)');

      shadowGroup
        .selectAll('path.poly-shadow')
        .data(scene.polygons)
        .enter()
        .append('path')
        .attr('class', 'poly-shadow')
        .attr('d', (d) => closedPolyPath(d.shadowPoints2D))
        .attr('fill', '#0F2942')
        .attr('fill-opacity', 0.22);

      shadowGroup
        .selectAll('path.line-shadow')
        .data(scene.lines)
        .enter()
        .append('path')
        .attr('class', 'line-shadow')
        .attr('d', (d) => lineGen(d.shadowPoints2D) ?? '')
        .attr('fill', 'none')
        .attr('stroke', '#0F2942')
        .attr('stroke-width', 5)
        .attr('stroke-opacity', 0.18)
        .attr('stroke-linecap', 'round');

      shadowGroup
        .selectAll('ellipse.marker-shadow')
        .data(scene.markers)
        .enter()
        .append('ellipse')
        .attr('cx', (d) => d.shadow2D[0])
        .attr('cy', (d) => d.shadow2D[1])
        .attr('rx', (d) => 6 * d.scale)
        .attr('ry', (d) => 3.5 * d.scale)
        .attr('fill', '#0F2942')
        .attr('fill-opacity', 0.24);
    }

    // 3. Base Foundation Footprint Outlines
    const baseGroup = root.append('g').attr('class', 'd3-base-footprint');
    baseGroup
      .selectAll('path')
      .data(scene.polygons)
      .enter()
      .append('path')
      .attr('d', (d) => closedPolyPath(d.basePoints2D))
      .attr('fill', '#CBD5E1')
      .attr('fill-opacity', 0.24)
      .attr('stroke', '#94A3B8')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '3 3');

    // 4. Shaded 3D Extruded Wall Faces (Painter's Order: farthest -> closest)
    const wallGroup = root.append('g').attr('class', 'd3-walls-layer');
    wallGroup
      .selectAll<SVGPathElement, ShadedWallFace3D>('path.d3-wall-face')
      .data(scene.walls, (d) => d.id)
      .enter()
      .append('path')
      .attr('class', 'd3-wall-face')
      .attr('d', (d) => closedPolyPath(d.points2D))
      .attr('fill', (d) => {
        const isSel = activeTarget.kind === 'wall' && activeTarget.wallId === d.id;
        return isSel ? '#F59E0B' : d.fillColor;
      })
      .attr('fill-opacity', (d) => {
        const isSel = activeTarget.kind === 'wall' && activeTarget.wallId === d.id;
        return isSel ? 0.88 : 0.86;
      })
      .attr('stroke', (d) => {
        const isSel = activeTarget.kind === 'wall' && activeTarget.wallId === d.id;
        return isSel ? '#0F2942' : d.strokeColor;
      })
      .attr('stroke-width', (d) =>
        activeTarget.kind === 'wall' && activeTarget.wallId === d.id ? 1.8 : 0.9
      )
      .attr('stroke-linejoin', 'round')
      .style('cursor', 'pointer')
      .on('mouseenter', function (event: MouseEvent, d) {
        d3.select(this)
          .attr('fill', '#F59E0B')
          .attr('stroke', '#0F2942')
          .attr('stroke-width', 1.8);
        const rect = svgEl.getBoundingClientRect();
        setHoveredTarget({ kind: 'wall', wallId: d.id });
        setHoverReadout({
          title: `Lindero ${d.fromLabel} → ${d.toLabel}`,
          subtitle: `${d.horizontalDistM.toFixed(1)} m · Az ${d.azimuthDeg.toFixed(1)}° · ΔZ ${
            d.deltaElevM >= 0 ? '+' : ''
          }${d.deltaElevM.toFixed(2)} m`,
          sx: event.clientX - rect.left,
          sy: event.clientY - rect.top,
        });
      })
      .on('mousemove', function (event: MouseEvent, d) {
        const rect = svgEl.getBoundingClientRect();
        setHoverReadout({
          title: `Lindero ${d.fromLabel} → ${d.toLabel}`,
          subtitle: `${d.horizontalDistM.toFixed(1)} m · Az ${d.azimuthDeg.toFixed(1)}° · ΔZ ${
            d.deltaElevM >= 0 ? '+' : ''
          }${d.deltaElevM.toFixed(2)} m`,
          sx: event.clientX - rect.left,
          sy: event.clientY - rect.top,
        });
      })
      .on('mouseleave', function (_event: MouseEvent, d) {
        const isSel = activeTarget.kind === 'wall' && activeTarget.wallId === d.id;
        d3.select(this)
          .attr('fill', isSel ? '#F59E0B' : d.fillColor)
          .attr('stroke', isSel ? '#0F2942' : d.strokeColor)
          .attr('stroke-width', isSel ? 1.8 : 0.9);
        setHoveredTarget(null);
        setHoverReadout(null);
      })
      .on('click', (event: MouseEvent, d) => {
        event.stopPropagation();
        setPinnedTarget({ kind: 'wall', wallId: d.id });
        onSelectVertexRef.current(d.fromVertexIndex);
      });

    // 5. Shaded 3D Polygon Top Surfaces (with directional SVG gradient aligned to yaw)
    const defs = svg.select<SVGDefsElement>('defs');
    defs.selectAll('linearGradient.poly-top-grad').remove();
    scene.polygons.forEach((poly, idx) => {
      const grad = defs
        .append('linearGradient')
        .attr('class', 'poly-top-grad')
        .attr('id', `d3-poly-grad-${idx}`)
        .attr('gradientTransform', `rotate(${poly.lightAngleDeg}, 0.5, 0.5)`);
      grad.append('stop').attr('offset', '0%').attr('stop-color', poly.fillStart).attr('stop-opacity', 0.88);
      grad.append('stop').attr('offset', '100%').attr('stop-color', poly.fillEnd).attr('stop-opacity', 0.94);
    });

    const topGroup = root.append('g').attr('class', 'd3-top-surfaces');
    // Order polygons from lowest to highest relative elevation so higher terrain sits atop
    const sortedPolygons = [...scene.polygons].sort((a, b) => {
      const ra = relElevMap.byFeatureId[a.id]?.elevacionRelativa ?? 0;
      const rb = relElevMap.byFeatureId[b.id]?.elevacionRelativa ?? 0;
      return ra - rb;
    });

    sortedPolygons.forEach((poly, idx) => {
      const isFeatureSel =
        activeTarget.kind === 'feature' && activeTarget.featureId === poly.id;
      const featRel = relElevMap.byFeatureId[poly.id];

      topGroup
        .append('path')
        .datum(poly)
        .attr('d', closedPolyPath(poly.topPoints2D))
        .attr('data-elevacion-relativa', featRel ? featRel.elevacionRelativa.toFixed(3) : '0')
        .style('transform', featRel ? featRel.cssTransform : 'translate3d(0px, 0px, 0px)')
        .style('transition', 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)')
        .attr('fill', `url(#d3-poly-grad-${idx})`)
        .attr('stroke', isFeatureSel ? '#F59E0B' : '#BAE6FD')
        .attr('stroke-width', isFeatureSel ? 2.4 : 1.6)
        .attr('stroke-linejoin', 'round')
        .style('cursor', 'pointer')
        .on('mouseenter', (event: MouseEvent) => {
          const rect = svgEl.getBoundingClientRect();
          setHoveredTarget({ kind: 'feature', featureId: poly.id });
          setHoverReadout({
            title: poly.feature.name,
            subtitle: `${formatArea(poly.feature.areaM2, areaUnit)} · Elev. rel. +${(
              featRel?.elevacionRelativaM ?? 0
            ).toFixed(1)} m (${featRel?.offsetYPx ?? 0} px)`,
            sx: event.clientX - rect.left,
            sy: event.clientY - rect.top,
          });
        })
        .on('mousemove', (event: MouseEvent) => {
          const rect = svgEl.getBoundingClientRect();
          setHoverReadout({
            title: poly.feature.name,
            subtitle: `${formatArea(poly.feature.areaM2, areaUnit)} · Elev. rel. +${(
              featRel?.elevacionRelativaM ?? 0
            ).toFixed(1)} m (${featRel?.offsetYPx ?? 0} px)`,
            sx: event.clientX - rect.left,
            sy: event.clientY - rect.top,
          });
        })
        .on('mouseleave', () => {
          setHoveredTarget(null);
          setHoverReadout(null);
        })
        .on('click', (event: MouseEvent) => {
          event.stopPropagation();
          setPinnedTarget({ kind: 'feature', featureId: poly.id });
        });

      // Subtle inner topographic contour ring echoed inside the top surface
      if (poly.topPoints2D.length >= 3) {
        const cx = d3.mean(poly.topPoints2D, (p) => p[0]) ?? 0;
        const cy = d3.mean(poly.topPoints2D, (p) => p[1]) ?? 0;
        const innerRing = poly.topPoints2D.map(([px, py]): [number, number] => [
          cx + (px - cx) * 0.72,
          cy + (py - cy) * 0.72,
        ]);
        topGroup
          .append('path')
          .attr('d', closedPolyPath(innerRing))
          .style('transform', featRel ? featRel.cssTransform : 'translate3d(0px, 0px, 0px)')
          .style('transition', 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)')
          .attr('fill', 'none')
          .attr('stroke', '#E0F2FE')
          .attr('stroke-opacity', 0.38)
          .attr('stroke-width', 0.9)
          .attr('stroke-dasharray', '4 3')
          .style('pointer-events', 'none');
      }
    });

    // 6. 3D LineString Elevation Curtains & Routes
    const lineGroup = root.append('g').attr('class', 'd3-lines-layer');
    scene.lines.forEach((line) => {
      const isLineSel = activeTarget.kind === 'feature' && activeTarget.featureId === line.id;
      const lineRel = relElevMap.byFeatureId[line.id];

      line.curtainQuads.forEach((q) => {
        lineGroup
          .append('path')
          .attr('d', closedPolyPath(q.points2D))
          .attr('fill', q.fillColor)
          .attr('fill-opacity', isLineSel ? 0.56 : 0.42)
          .attr('stroke', '#F59E0B')
          .attr('stroke-opacity', 0.35)
          .attr('stroke-width', 0.7)
          .style('cursor', 'pointer')
          .on('click', (event: MouseEvent) => {
            event.stopPropagation();
            setPinnedTarget({ kind: 'feature', featureId: line.id });
          });
      });

      lineGroup
        .append('path')
        .attr('d', lineGen(line.topPoints2D) ?? '')
        .attr('data-elevacion-relativa', lineRel ? lineRel.elevacionRelativa.toFixed(3) : '0')
        .style('transform', lineRel ? lineRel.cssTransform : 'translate3d(0px, 0px, 0px)')
        .style('transition', 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)')
        .attr('fill', 'none')
        .attr('stroke', isLineSel ? '#F59E0B' : '#D97706')
        .attr('stroke-width', isLineSel ? 3.5 : 2.6)
        .attr('stroke-linecap', 'round')
        .attr('stroke-linejoin', 'round')
        .style('cursor', 'pointer')
        .on('mouseenter', (event: MouseEvent) => {
          const rect = svgEl.getBoundingClientRect();
          setHoveredTarget({ kind: 'feature', featureId: line.id });
          setHoverReadout({
            title: line.feature.name,
            subtitle: `Trazo Lineal · ${formatPerimeter(line.feature.perimeterM)} · ΔZ +${(
              lineRel?.elevacionRelativaM ?? 0
            ).toFixed(1)} m`,
            sx: event.clientX - rect.left,
            sy: event.clientY - rect.top,
          });
        })
        .on('mouseleave', () => {
          setHoveredTarget(null);
          setHoverReadout(null);
        })
        .on('click', (event: MouseEvent) => {
          event.stopPropagation();
          setPinnedTarget({ kind: 'feature', featureId: line.id });
        });
    });

    // 7. Interactive Vertex Monuments (V1..Vn) sorted by elevacionRelativa with CSS Y-axis offset
    const vertexGroup = root.append('g').attr('class', 'd3-vertices-layer');
    const allProjectedVertices: ProjectedVertex3D[] = [
      ...scene.polygons.flatMap((p) => p.vertices),
      ...scene.lines.flatMap((l) => l.vertices),
    ].sort((a, b) => a.point.elev - b.point.elev);

    allProjectedVertices.forEach((v) => {
      const isSelected =
        v.vertexIndex === selectedVertexIdx ||
        (activeTarget.kind === 'vertex' &&
          activeTarget.featureId === v.featureId &&
          activeTarget.vertexIndex === v.vertexIndex);
      const vRel = relElevMap.getVertexElevation(v.point);

      const g = vertexGroup
        .append('g')
        .attr('data-elevacion-relativa', vRel.elevacionRelativa.toFixed(3))
        .style('transform', vRel.cssTransform)
        .style('transition', 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)')
        .style('cursor', 'pointer')
        .on('mouseenter', (event: MouseEvent) => {
          const rect = svgEl.getBoundingClientRect();
          setHoveredTarget({
            kind: 'vertex',
            featureId: v.featureId,
            vertexIndex: v.vertexIndex,
          });
          setHoverReadout({
            title: `Vértice V${v.vertexIndex + 1} · ${v.featureName}`,
            subtitle: `Z ${v.point.elev.toFixed(2)} m (+${vRel.elevacionRelativaM.toFixed(
              1
            )} m rel · ${vRel.offsetYPx} px)`,
            sx: event.clientX - rect.left,
            sy: event.clientY - rect.top,
          });
        })
        .on('mouseleave', () => {
          setHoveredTarget(null);
          setHoverReadout(null);
        })
        .on('click', (event: MouseEvent) => {
          event.stopPropagation();
          setPinnedTarget({
            kind: 'vertex',
            featureId: v.featureId,
            vertexIndex: v.vertexIndex,
          });
          onSelectVertexRef.current(v.vertexIndex);
        });

      const radius = (isSelected ? 6.2 : 4.2) * Math.max(0.75, Math.min(1.25, v.scale));

      if (isSelected) {
        g.append('circle')
          .attr('cx', v.x)
          .attr('cy', v.y)
          .attr('r', radius + 4.5)
          .attr('fill', '#F59E0B')
          .attr('fill-opacity', 0.25)
          .attr('stroke', '#F59E0B')
          .attr('stroke-width', 1.2);
      }

      g.append('circle')
        .attr('cx', v.x)
        .attr('cy', v.y)
        .attr('r', radius)
        .attr('fill', isSelected ? '#F59E0B' : '#FFFFFF')
        .attr('stroke', '#0F2942')
        .attr('stroke-width', 1.8);

      // Generous invisible touch target (Fitts's law)
      g.append('circle')
        .attr('cx', v.x)
        .attr('cy', v.y)
        .attr('r', 13)
        .attr('fill', 'transparent');

      if (!compact || isSelected || allProjectedVertices.length <= 10) {
        g.append('text')
          .attr('x', v.x)
          .attr('y', v.y - radius - 5)
          .attr('text-anchor', 'middle')
          .attr('fill', isSelected ? '#B45309' : '#0F2942')
          .attr('font-size', isSelected ? '10.5px' : '9.5px')
          .attr('font-weight', '700')
          .attr('font-family', 'JetBrains Mono, monospace')
          .text(`V${v.vertexIndex + 1}`);
      }
    });

    // 8. Extruded 3D Point Placemarks & Live GPS Beacon with CSS Y-axis relative elevation offset
    const markerGroup = root.append('g').attr('class', 'd3-markers-layer');
    scene.markers.forEach((m: ShadedMarker3D) => {
      const isSel = activeTarget.kind === 'marker' && activeTarget.markerId === m.id;
      const mRel = relElevMap.getVertexElevation(m.point);
      const g = markerGroup
        .append('g')
        .attr('data-elevacion-relativa', mRel.elevacionRelativa.toFixed(3))
        .style('transform', mRel.cssTransform)
        .style('transition', 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)')
        .style('cursor', 'pointer')
        .on('mouseenter', (event: MouseEvent) => {
          const rect = svgEl.getBoundingClientRect();
          setHoveredTarget({ kind: 'marker', markerId: m.id });
          setHoverReadout({
            title: m.name,
            subtitle: `Z ${m.point.elev.toFixed(1)} m (+${mRel.elevacionRelativaM.toFixed(1)} m rel · ${mRel.offsetYPx} px)`,
            sx: event.clientX - rect.left,
            sy: event.clientY - rect.top,
          });
        })
        .on('mouseleave', () => {
          setHoveredTarget(null);
          setHoverReadout(null);
        })
        .on('click', (event: MouseEvent) => {
          event.stopPropagation();
          setPinnedTarget({ kind: 'marker', markerId: m.id });
        });

      // Ground anchor + vertical stem
      g.append('circle')
        .attr('cx', m.base2D[0])
        .attr('cy', m.base2D[1])
        .attr('r', 3)
        .attr('fill', m.isLiveGps ? '#15803D' : '#0284C7');

      g.append('line')
        .attr('x1', m.base2D[0])
        .attr('y1', m.base2D[1])
        .attr('x2', m.top2D[0])
        .attr('y2', m.top2D[1])
        .attr('stroke', m.isLiveGps ? '#15803D' : '#0F2942')
        .attr('stroke-width', 2);

      g.append('circle')
        .attr('cx', m.top2D[0])
        .attr('cy', m.top2D[1])
        .attr('r', (isSel ? 7.5 : 5.8) * Math.max(0.8, Math.min(1.25, m.scale)))
        .attr('fill', m.isLiveGps ? '#16A34A' : isSel ? '#F59E0B' : '#0284C7')
        .attr('stroke', '#FFFFFF')
        .attr('stroke-width', 2);

      g.append('text')
        .attr('x', m.top2D[0])
        .attr('y', m.top2D[1] - 11)
        .attr('text-anchor', 'middle')
        .attr('fill', m.isLiveGps ? '#15803D' : '#0F2942')
        .attr('font-size', '10px')
        .attr('font-weight', '700')
        .text(m.isLiveGps ? 'GPS CAMPO' : m.name.slice(0, 18));
    });
  }, [scene, relElevMap, pinnedTarget, selectedVertexIdx, showDropShadow, areaUnit, compact]);

  // Resolve inspected details dynamically from whatever element the user is hovering or clicked
  const activeInspect = hoveredTarget ?? pinnedTarget;
  const inspectedDetails = useMemo(() => {
    if (activeInspect.kind === 'wall') {
      const wall = scene.walls.find((w) => w.id === activeInspect.wallId);
      const feat = features.find((f) => f.id === wall?.featureId) ?? features[0];
      if (wall) {
        return {
          kindLabel: 'Lindero / Cara 3D',
          title: `${wall.fromLabel} → ${wall.toLabel} (${wall.featureName})`,
          description: feat?.description,
          attributes: feat?.attributes,
          metrics: [
            { label: 'Distancia Hor.', value: `${wall.horizontalDistM.toFixed(2)} m` },
            { label: 'Azimut / Rumbo', value: `${wall.azimuthDeg.toFixed(1)}°` },
            {
              label: 'Desnivel ΔZ',
              value: `${wall.deltaElevM >= 0 ? '+' : ''}${wall.deltaElevM.toFixed(2)} m`,
            },
            { label: 'Pendiente Tramo', value: `${wall.slopePct.toFixed(1)}%` },
          ],
          coordsSummary: `Inicio: ${wall.fromPoint.easting.toFixed(2)}E, ${wall.fromPoint.northing.toFixed(
            2
          )}N · Fin: ${wall.toPoint.easting.toFixed(2)}E, ${wall.toPoint.northing.toFixed(2)}N`,
        };
      }
    }

    if (activeInspect.kind === 'vertex') {
      const feat = features.find((f) => f.id === activeInspect.featureId) ?? features[0];
      const pt = feat?.points[activeInspect.vertexIndex] ?? centroid;
      const vRel = relElevMap.getVertexElevation(pt);
      return {
        kindLabel: `Vértice Geodésico · ${feat?.name ?? parcelCode}`,
        title: `Vértice V${activeInspect.vertexIndex + 1}`,
        description: feat?.description,
        attributes: feat?.attributes,
        metrics: [
          { label: 'Este (X · 19N)', value: `${pt.easting.toFixed(2)} m` },
          { label: 'Norte (Y · 19N)', value: `${pt.northing.toFixed(2)} m` },
          { label: 'Elevación (Z)', value: `${pt.elev.toFixed(2)} msnm` },
          {
            label: 'Elev. Relativa',
            value: `+${vRel.elevacionRelativaM.toFixed(1)} m (${vRel.offsetYPx} px)`,
          },
        ],
        coordsSummary: `WGS84: ${pt.lat.toFixed(6)}, ${pt.lon.toFixed(6)}`,
      };
    }

    if (activeInspect.kind === 'marker') {
      const marker = scene.markers.find((m) => m.id === activeInspect.markerId);
      const feat = features.find((f) => f.id === marker?.featureId);
      if (marker) {
        const mRel = relElevMap.getVertexElevation(marker.point);
        return {
          kindLabel: marker.isLiveGps ? 'Telemetría GPS Campo' : 'Punto de Control KML',
          title: marker.name,
          description: marker.description ?? feat?.description,
          attributes: marker.attributes ?? feat?.attributes,
          metrics: [
            { label: 'Este (X · 19N)', value: `${marker.point.easting.toFixed(2)} m` },
            { label: 'Norte (Y · 19N)', value: `${marker.point.northing.toFixed(2)} m` },
            { label: 'Elevación (Z)', value: `${marker.point.elev.toFixed(2)} msnm` },
            {
              label: 'Elev. Relativa',
              value: `+${mRel.elevacionRelativaM.toFixed(1)} m (${mRel.offsetYPx} px)`,
            },
          ],
          coordsSummary: `WGS84: ${marker.point.lat.toFixed(6)}, ${marker.point.lon.toFixed(6)}`,
        };
      }
    }

    const feat =
      features.find(
        (f) => activeInspect.kind === 'feature' && f.id === activeInspect.featureId
      ) ?? features[0];
    const featRel = feat ? relElevMap.byFeatureId[feat.id] : undefined;

    const polyMin = feat?.points.length ? Math.min(...feat.points.map((p) => p.elev)) : centroid.elev;
    const polyMax = feat?.points.length ? Math.max(...feat.points.map((p) => p.elev)) : centroid.elev;

    return {
      kindLabel: feat
        ? `${feat.geometryType === 'Polygon' ? 'Polígono' : feat.geometryType === 'LineString' ? 'Polilínea' : 'Punto'} KMZ`
        : 'Resumen del Archivo',
      title: feat?.name ?? parcelCode,
      description: feat?.description,
      attributes: feat?.attributes,
      metrics: [
        {
          label: 'Superficie',
          value: feat && feat.areaM2 > 0 ? formatArea(feat.areaM2, areaUnit) : formatArea(totalAreaM2, areaUnit),
        },
        {
          label: 'Perímetro / Long.',
          value: feat && feat.perimeterM > 0 ? formatPerimeter(feat.perimeterM) : formatPerimeter(totalPerimeterM),
        },
        {
          label: 'Cotas (Mín–Máx)',
          value: `${polyMin.toFixed(1)}–${polyMax.toFixed(1)} m`,
        },
        {
          label: 'Elev. Relativa',
          value: featRel
            ? `+${featRel.elevacionRelativaM.toFixed(1)} m (${featRel.offsetYPx} px)`
            : '0.0 m (0 px)',
        },
      ],
      coordsSummary: `Archivo: ${fileName || parcelCode} · Centroide ${centroid.lat.toFixed(
        5
      )}, ${centroid.lon.toFixed(5)}`,
    };
  }, [activeInspect, scene.walls, scene.markers, features, centroid, parcelCode, fileName, areaUnit, totalAreaM2, totalPerimeterM, relElevMap]);

  const handleResetView = () => {
    setYawDeg(-34);
    setPitchDeg(46);
    setZoom(1.04);
    setExtrusionScale(1.35);
    setPinnedTarget({ kind: 'feature', featureId: features[0]?.id ?? '' });
  };

  return (
    <div
      className="bg-[#F8FAFC]"
      onDragOver={(e) => {
        if (!onDropFile) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        if (!onDropFile) return;
        e.preventDefault();
        setIsDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onDropFile(f);
      }}
    >
      <div
        className={
          compact
            ? 'space-y-2.5 p-3'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-3.5 p-3.5 items-stretch'
        }
      >
        {/* D3 3D Perspective & Directional Shading Stage */}
        <div
          ref={stageRef}
          className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-[#F4F8FC] select-none ${
            compact ? 'h-[275px] sm:h-[310px]' : 'lg:col-span-8 h-[330px] sm:h-[430px]'
          }`}
        >
          <svg
            ref={svgRef}
            width={stageSize.width}
            height={stageSize.height}
            viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
            className="block w-full h-full cursor-grab active:cursor-grabbing"
            aria-label="Visor de perspectiva y sombreado 3D en D3"
            onClick={() => {
              setPinnedTarget({ kind: 'feature', featureId: features[0]?.id ?? '' });
            }}
          >
            <defs>
              <filter id="d3-ground-shadow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur in="SourceGraphic" stdDeviation="6.5" />
              </filter>
              <marker
                id="d3-north-arrow"
                viewBox="0 0 10 10"
                refX="6"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#0F2942" />
              </marker>
            </defs>
            <g className="d3-scene-root" />
          </svg>

          {/* Drag-and-drop overlay */}
          {isDragOver && onDropFile && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#0F2942]/80 border-2 border-dashed border-[#38BDF8] m-2 rounded-2xl">
              <div className="rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0F2942] shadow-lg">
                Suelta aquí tu archivo .KMZ, .KML o .GeoJSON para proyectar en D3
              </div>
            </div>
          )}

          {/* Top-left Scientific Telemetry Corner (Perspective Angle & Elevation Delta) */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-xl bg-white/95 border border-slate-200 px-3 py-2 shadow-sm">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#0F2942]">
              <Compass className="h-3.5 w-3.5 text-[#0284C7] shrink-0" />
              <span>Perspectiva D3 · {parcelCode}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[10.5px] font-mono text-[#475569] tabular-nums">
              <span>Yaw {Math.round(yawDeg)}°</span>
              <span>·</span>
              <span>Pitch {Math.round(pitchDeg)}°</span>
              <span>·</span>
              <span>ΔZ {scene.elevationRange.desnivelM.toFixed(1)} m</span>
            </div>
          </div>

          {/* Top-right Perspective Camera & Shadow Controls */}
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowDropShadow((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                showDropShadow
                  ? 'border-[#0284C7] bg-[#0F2942] text-white'
                  : 'border-slate-200 bg-white text-[#475569] hover:text-[#0F2942]'
              }`}
              title="Activar/desactivar sombra proyectada 3D"
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sombreado</span>
            </button>
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
                className="flex h-8 w-8 items-center justify-center text-[#0F2942] hover:bg-slate-100"
                title="Alejar zoom"
                aria-label="Alejar zoom"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.15).toFixed(2))))}
                className="flex h-8 w-8 items-center justify-center border-l border-slate-200 text-[#0F2942] hover:bg-slate-100"
                title="Acercar zoom"
                aria-label="Acercar zoom"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleResetView}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#0F2942] hover:bg-slate-50"
              title="Restablecer perspectiva 3D"
              aria-label="Restablecer perspectiva 3D"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Floating Interactive Hover Tooltip near Cursor */}
          {hoverReadout && (
            <div
              className="pointer-events-none absolute z-20 max-w-[240px] rounded-xl border border-[#0284C7]/40 bg-[#0F2942] px-2.5 py-1.5 text-white shadow-lg"
              style={{
                left: `${Math.min(stageSize.width - 250, Math.max(12, hoverReadout.sx + 14))}px`,
                top: `${Math.min(stageSize.height - 64, Math.max(52, hoverReadout.sy - 28))}px`,
              }}
            >
              <div className="text-[11px] font-bold text-[#FBBF24] truncate">{hoverReadout.title}</div>
              <div className="font-mono text-[10px] text-slate-200 tabular-nums">
                {hoverReadout.subtitle}
              </div>
            </div>
          )}

          {/* Bottom Perspective Presets & Z Extrusion Depth Slider */}
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2">
            <div className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              <button
                type="button"
                onClick={() => {
                  setYawDeg(-34);
                  setPitchDeg(46);
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#0F2942] hover:bg-[#F1F5F9]"
              >
                <Box className="h-3 w-3 text-[#0284C7]" />
                Isométrica
              </button>
              <button
                type="button"
                onClick={() => {
                  setYawDeg(-16);
                  setPitchDeg(24);
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#0F2942] hover:bg-[#F1F5F9]"
              >
                <Eye className="h-3 w-3 text-[#0284C7]" />
                Perspectiva
              </button>
              <button
                type="button"
                onClick={() => {
                  setYawDeg(0);
                  setPitchDeg(82);
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#0F2942] hover:bg-[#F1F5F9]"
              >
                <Maximize2 className="h-3 w-3 text-[#0284C7]" />
                Planta
              </button>
            </div>

            <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm">
              <Mountain className="h-3.5 w-3.5 text-[#0284C7]" />
              <label htmlFor="d3-extrusion-range" className="text-[10.5px] font-semibold text-[#475569] whitespace-nowrap">
                Profundidad Z
              </label>
              <input
                id="d3-extrusion-range"
                type="range"
                min={0.5}
                max={2.8}
                step={0.1}
                value={extrusionScale}
                onChange={(e) => setExtrusionScale(Number(e.target.value))}
                className="w-20 accent-[#0284C7] cursor-pointer"
              />
              <span className="font-mono text-[10.5px] font-bold text-[#0F2942] tabular-nums w-8 text-right">
                {extrusionScale.toFixed(1)}x
              </span>
            </div>
          </div>
        </div>

        {/* Contextual KMZ File & Element Details Inspector Panel */}
        <div
          className={
            compact
              ? 'rounded-2xl border border-slate-200 bg-white p-3 space-y-2'
              : 'lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3'
          }
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#0284C7]">
                  {inspectedDetails.kindLabel}
                </div>
                <h4 className="mt-0.5 text-sm font-bold text-[#0F2942] truncate">
                  {inspectedDetails.title}
                </h4>
                <p className="mt-0.5 font-mono text-[10.5px] text-[#475569] truncate tabular-nums">
                  {inspectedDetails.coordsSummary}
                </p>
              </div>
              {pinnedTarget.kind !== 'feature' && (
                <button
                  type="button"
                  onClick={() =>
                    setPinnedTarget({ kind: 'feature', featureId: features[0]?.id ?? '' })
                  }
                  className="text-[11px] font-semibold text-[#0284C7] hover:underline whitespace-nowrap shrink-0"
                >
                  Ver archivo
                </button>
              )}
            </div>

            {/* Contextual 2x2 Metrics Grid */}
            <div className={`grid ${compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'} gap-2`}>
              {inspectedDetails.metrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-2.5 py-2"
                >
                  <div className="text-[10.5px] font-medium text-[#475569]">{m.label}</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-[#0F2942] tabular-nums truncate">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Parsed KML Description & ExtendedData Attributes */}
            {inspectedDetails.description && (
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#334155]">
                <div className="font-semibold text-[#0F2942] mb-0.5">Descripción KML</div>
                <p className="leading-relaxed line-clamp-3">{inspectedDetails.description}</p>
              </div>
            )}

            {inspectedDetails.attributes && Object.keys(inspectedDetails.attributes).length > 0 && (
              <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
                <div className="bg-[#F8FAFC] border-b border-slate-200/80 px-3 py-1.5 text-[11px] font-bold text-[#0F2942]">
                  Atributos del Archivo ({Object.keys(inspectedDetails.attributes).length})
                </div>
                <div className="max-h-[112px] overflow-y-auto divide-y divide-slate-100">
                  {Object.entries(inspectedDetails.attributes).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px]"
                    >
                      <span className="font-medium text-[#475569] truncate">{k}</span>
                      <span className="font-mono font-semibold text-[#0F2942] text-right truncate">
                        {v}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Feature Selector across all Elements in KMZ */}
            {!compact && features.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#0F2942]">
                  <span>Elementos en {fileName || 'KMZ'}</span>
                  <span className="font-mono text-[#475569] tabular-nums">
                    {features.length} elem.
                  </span>
                </div>
                <div className="max-h-[104px] overflow-y-auto space-y-1 pr-0.5">
                  {features.map((f) => {
                    const isSel =
                      activeInspect.kind === 'feature' && activeInspect.featureId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPinnedTarget({ kind: 'feature', featureId: f.id })}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                          isSel
                            ? 'border-[#0284C7] bg-[#0F2942] text-white'
                            : 'border-slate-200/80 bg-[#F8FAFC] text-[#0F2942] hover:bg-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0 font-semibold truncate">
                          <MapPin
                            className={`h-3 w-3 shrink-0 ${
                              isSel ? 'text-[#38BDF8]' : 'text-[#0284C7]'
                            }`}
                          />
                          <span className="truncate">{f.name}</span>
                        </span>
                        <span
                          className={`font-mono text-[10px] shrink-0 ${
                            isSel ? 'text-sky-200' : 'text-[#475569]'
                          }`}
                        >
                          {f.geometryType}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {!compact && (onExportCsvVertices || onCaptureLiveGps) && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              {onCaptureLiveGps && (
                <button
                  type="button"
                  onClick={onCaptureLiveGps}
                  disabled={isCapturingGps}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 disabled:opacity-60 min-h-[38px]"
                >
                  <LocateFixed className="h-3.5 w-3.5 text-[#0284C7]" />
                  {isCapturingGps ? 'Fijando GPS...' : 'Fijar GPS'}
                </button>
              )}
              {onExportCsvVertices && (
                <button
                  type="button"
                  onClick={onExportCsvVertices}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F2942] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[38px]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exportar CSV
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
