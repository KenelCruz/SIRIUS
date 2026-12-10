import type {
  AlcanceEnlaceCompartido,
  AnalisisSatelitalParcela,
  ClasificacionNdvi,
  DecisionClientePortal,
  EnlaceCompartido,
  EstadoEmpresaSnapshot,
  GeoPoint,
  RespuestaClientePortal,
  TipoRespuestaClientePortal,
} from '../types/domain';
import { formatSantoDomingoAST } from '../utils/geodesy';
import {
  ETIQUETA_ESTADO,
  calcularEstadoProyecto,
  calcularProgresoProyecto,
} from './estados';
import { agregarAnalisisAHistorialSatelital, calcularTendenciaNdvi } from './satelite';

export const MENSAJE_ENLACE_NO_DISPONIBLE = 'Este enlace ya no está disponible';

export interface VistaClienteEmpresaInfo {
  nombre: string;
  rnc: string;
  telefonoContacto?: string;
}

export interface VistaClienteParcelaMapa {
  id: string;
  codigoParcela: string;
  nombre: string;
  ubicacion: string;
  provincia: string;
  totalAreaM2: number;
  totalPerimeterM: number;
  centroid: GeoPoint;
  poligonos: GeoPoint[][];
}

export interface VistaClienteNdviLectura {
  parcelaId: string;
  parcelaCodigo?: string;
  parcelaNombre?: string;
  fechaImagen: string;
  fechaInicio: string;
  fechaFin: string;
  ndviPromedio: number;
  ndviMinimo: number;
  ndviMaximo: number;
  porcentajeNubes: number;
  clasificacion: ClasificacionNdvi;
  etiquetaClasificacion: string;
  miniaturaDataUrl?: string;
}

export interface VistaClienteNdviResumen {
  actual: VistaClienteNdviLectura;
  lecturasNdvi: VistaClienteNdviLectura[];
  tendenciaResumen: string;
  deltaNdvi: number | null;
}

export interface VistaClienteProyectoBase {
  alcance: AlcanceEnlaceCompartido;
  empresa: VistaClienteEmpresaInfo;
  proyecto: {
    nombre: string;
    codigoContrato: string;
    estadoCliente: string;
    condicionesPago?: string;
  };
  cliente: {
    nombre: string;
    rnc?: string;
  };
  parcelasMapa?: VistaClienteParcelaMapa[];
  ndviResumen?: VistaClienteNdviResumen;
  respuestaCliente?: RespuestaClientePortal;
  fechaEmision: string;
}

export interface VistaClienteCotizacion extends VistaClienteProyectoBase {
  alcance: 'cotizacion';
  servicios: Array<{
    nombre: string;
    cotizacionRD: number;
  }>;
  valorTotalRD: number;
}

export interface VistaClienteAvance extends Omit<VistaClienteProyectoBase, 'proyecto'> {
  alcance: 'avance';
  proyecto: {
    nombre: string;
    codigoContrato: string;
    estadoCliente: string;
  };
  servicios: Array<{
    nombre: string;
    estadoCliente: string;
    fechaRealInicio?: string;
    fechaRealFin?: string;
  }>;
  rutas: Array<{
    nombre: string;
    codigoParcela: string;
    fechaPrevista: string;
  }>;
  progresoPct: number;
}

export type VistaClienteProyecto = VistaClienteCotizacion | VistaClienteAvance;

export function generarIdUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Genera un token opaco con al menos 192 bits de entropía (>= 128 bits requeridos).
 * Usa codificación base64url segura para URLs y nunca incluye proyectoId ni datos del negocio.
 */
export function generarTokenEnlaceCompartido(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function esEnlaceCompartidoDisponible(
  enlace: Pick<EnlaceCompartido, 'revocado' | 'expiraEn'>,
  ahoraIso: string = new Date().toISOString()
): boolean {
  if (enlace.revocado) return false;
  if (!enlace.expiraEn) return true;

  const exp = enlace.expiraEn.trim();
  if (!exp) return true;

  if (/^\d{4}-\d{2}-\d{2}$/.test(exp)) {
    const hoyIso = ahoraIso.slice(0, 10);
    return hoyIso <= exp;
  }

  const expTs = Date.parse(exp);
  const nowTs = Date.parse(ahoraIso);
  if (Number.isNaN(expTs) || Number.isNaN(nowTs)) {
    return false;
  }
  return expTs > nowTs;
}

export function formatearAvisoSoloLecturaCliente(nombreEmpresa: string): string {
  return `Portal oficial del cliente · ${nombreEmpresa}.`;
}

function sanitizarLecturaNdvi(a: AnalisisSatelitalParcela): VistaClienteNdviLectura {
  return {
    parcelaId: a.parcelaId,
    ...(a.parcelaCodigo ? { parcelaCodigo: a.parcelaCodigo } : {}),
    ...(a.parcelaNombre ? { parcelaNombre: a.parcelaNombre } : {}),
    fechaImagen: a.fechaImagen,
    fechaInicio: a.fechaInicio,
    fechaFin: a.fechaFin,
    ndviPromedio: a.ndviPromedio,
    ndviMinimo: a.ndviMinimo,
    ndviMaximo: a.ndviMaximo,
    porcentajeNubes: a.porcentajeNubes,
    clasificacion: a.clasificacion,
    etiquetaClasificacion: a.etiquetaClasificacion,
    ...(a.miniaturaDataUrl ? { miniaturaDataUrl: a.miniaturaDataUrl } : {}),
  };
}

export interface InputRespuestaClientePortal {
  alcance: AlcanceEnlaceCompartido;
  decision: DecisionClientePortal;
  nombreFirmante: string;
  cargoORelacion?: string;
  comentario?: string;
  firmaDataUrl?: string;
  ahoraIso?: string;
}

export function validarRespuestaClientePortal(input: InputRespuestaClientePortal): {
  valido: boolean;
  error?: string;
  respuesta?: RespuestaClientePortal;
} {
  const nombreFirmante = (input.nombreFirmante || '').trim();
  if (nombreFirmante.length < 3) {
    return {
      valido: false,
      error: 'Ingresa el nombre completo de la persona que aprueba o comenta.',
    };
  }

  const comentario = (input.comentario || '').trim();
  if (input.decision === 'observaciones' && comentario.length < 5) {
    return {
      valido: false,
      error: 'Describe brevemente tus observaciones antes de enviarlas.',
    };
  }

  const firma = input.firmaDataUrl?.trim();
  if (input.decision === 'aprobado') {
    if (!firma || !firma.startsWith('data:image/')) {
      return {
        valido: false,
        error: 'Se requiere tu firma digital en pantalla para confirmar la aprobación.',
      };
    }
  }

  const ahoraIso = input.ahoraIso || new Date().toISOString();
  const tipo: TipoRespuestaClientePortal =
    input.decision === 'observaciones'
      ? 'observacion'
      : input.alcance === 'cotizacion'
      ? 'aprobacion_cotizacion'
      : 'acta_entrega';

  return {
    valido: true,
    respuesta: {
      tipo,
      decision: input.decision,
      nombreFirmante,
      ...(input.cargoORelacion?.trim() ? { cargoORelacion: input.cargoORelacion.trim() } : {}),
      ...(comentario ? { comentario } : {}),
      ...(firma && firma.startsWith('data:image/') ? { firmaDataUrl: firma } : {}),
      fechaIso: ahoraIso,
      fechaAST: formatSantoDomingoAST(ahoraIso),
    },
  };
}

/**
 * Proyecta estrictamente la vista pública del proyecto para el cliente sin sesión.
 * Omite cualquier dato financiero interno, costos, viáticos, personal, vehículos,
 * equipos, cuadrillas, bitácoras, historial y teléfonos personales o del cliente.
 */
export function proyectarVistaCliente(
  snapshot: EstadoEmpresaSnapshot,
  proyectoId: string,
  alcance: AlcanceEnlaceCompartido,
  fechaEmisionIso: string = new Date().toISOString().slice(0, 10),
  respuestaEnlace?: RespuestaClientePortal
): VistaClienteProyecto | null {
  const proyecto = snapshot.proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) return null;

  const cliente = snapshot.clientes.find((c) => c.id === proyecto.clienteId);
  const rutasActivas = snapshot.rutas.filter(
    (r) => r.proyectoId === proyecto.id && r.estado !== 'cancelada'
  );
  const rutaIdsSet = new Set(rutasActivas.map((r) => r.id));
  const serviciosProyecto = snapshot.servicios.filter((s) => rutaIdsSet.has(s.rutaId));
  const serviciosNoCancelados = serviciosProyecto.filter((s) => s.estado !== 'cancelado');

  const estadoProyecto = calcularEstadoProyecto(serviciosProyecto, proyecto.estado);
  const estadoCliente = ETIQUETA_ESTADO[estadoProyecto];

  const empresaInfo: VistaClienteEmpresaInfo = {
    nombre: snapshot.empresa.nombre,
    rnc: snapshot.empresa.rnc,
    ...(snapshot.empresa.telefono ? { telefonoContacto: snapshot.empresa.telefono } : {}),
  };

  const clienteInfo: { nombre: string; rnc?: string } = {
    nombre: cliente?.nombre || 'Cliente contratante',
    ...(cliente?.rnc ? { rnc: cliente.rnc } : {}),
  };

  const parcelasMapa: VistaClienteParcelaMapa[] = rutasActivas.map((r) => ({
    id: r.id,
    codigoParcela: r.codigoParcela,
    nombre: r.nombre,
    ubicacion: r.ubicacion,
    provincia: r.provincia,
    totalAreaM2: r.totalAreaM2,
    totalPerimeterM: r.totalPerimeterM,
    centroid: r.centroid,
    poligonos: r.features
      .filter((f) => f.geometryType === 'Polygon' && f.points.length >= 3)
      .map((f) => f.points),
  }));

  const historialCompleto = proyecto.analisisSatelital
    ? agregarAnalisisAHistorialSatelital(
        proyecto.historialSatelital,
        proyecto.analisisSatelital
      )
    : proyecto.historialSatelital ?? [];

  const tendencia = calcularTendenciaNdvi(historialCompleto);
  const ndviResumen: VistaClienteNdviResumen | undefined = tendencia.lecturaActual
    ? {
        actual: sanitizarLecturaNdvi(tendencia.lecturaActual),
        lecturasNdvi: tendencia.serie.map(sanitizarLecturaNdvi),
        tendenciaResumen: tendencia.resumen,
        deltaNdvi: tendencia.deltaNdvi,
      }
    : undefined;

  const respuestaVigente =
    respuestaEnlace ??
    (alcance === 'cotizacion'
      ? proyecto.aprobacionClienteCotizacion
      : proyecto.conformidadClienteEntrega);

  if (alcance === 'cotizacion') {
    const serviciosCotizados = serviciosNoCancelados.map((s) => ({
      nombre: s.nombre,
      cotizacionRD: Number((s.cotizacionRD || 0).toFixed(2)),
    }));
    const sumaServiciosRD = Number(
      serviciosCotizados.reduce((acc, s) => acc + s.cotizacionRD, 0).toFixed(2)
    );
    const valorTotalRD =
      serviciosCotizados.length > 0
        ? sumaServiciosRD
        : Number((proyecto.valorContratoRD || 0).toFixed(2));

    return {
      alcance: 'cotizacion',
      empresa: empresaInfo,
      proyecto: {
        nombre: proyecto.nombre,
        codigoContrato: proyecto.codigoContrato,
        estadoCliente,
        ...(proyecto.condicionesPago ? { condicionesPago: proyecto.condicionesPago } : {}),
      },
      cliente: clienteInfo,
      servicios: serviciosCotizados,
      valorTotalRD,
      ...(parcelasMapa.length > 0 ? { parcelasMapa } : {}),
      ...(ndviResumen ? { ndviResumen } : {}),
      ...(respuestaVigente ? { respuestaCliente: respuestaVigente } : {}),
      fechaEmision: fechaEmisionIso,
    };
  }

  const progresoPct = calcularProgresoProyecto(serviciosProyecto, proyecto);

  return {
    alcance: 'avance',
    empresa: empresaInfo,
    proyecto: {
      nombre: proyecto.nombre,
      codigoContrato: proyecto.codigoContrato,
      estadoCliente,
    },
    cliente: clienteInfo,
    servicios: serviciosNoCancelados.map((s) => ({
      nombre: s.nombre,
      estadoCliente: ETIQUETA_ESTADO[s.estado],
      ...(s.fechaRealInicio ? { fechaRealInicio: s.fechaRealInicio } : {}),
      ...(s.fechaRealFin ? { fechaRealFin: s.fechaRealFin } : {}),
    })),
    rutas: rutasActivas.map((r) => ({
      nombre: r.nombre,
      codigoParcela: r.codigoParcela,
      fechaPrevista: r.fechaPrevista,
    })),
    progresoPct,
    ...(parcelasMapa.length > 0 ? { parcelasMapa } : {}),
    ...(ndviResumen ? { ndviResumen } : {}),
    ...(respuestaVigente ? { respuestaCliente: respuestaVigente } : {}),
    fechaEmision: fechaEmisionIso,
  };
}

function escapeXmlPortal(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generarGeoJsonParcelas(
  parcelas: VistaClienteParcelaMapa[],
  codigoContrato: string
): string {
  const features = parcelas.flatMap((p) =>
    p.poligonos.map((ring, idx) => {
      const coords = ring.map((pt) => [pt.lon, pt.lat]);
      if (coords.length > 0) {
        const first = coords[0];
        const last = coords[coords.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          coords.push([first[0], first[1]]);
        }
      }
      return {
        type: 'Feature',
        properties: {
          contrato: codigoContrato,
          codigoParcela: p.codigoParcela,
          nombre: p.nombre,
          provincia: p.provincia,
          ubicacion: p.ubicacion,
          areaM2: Math.round(p.totalAreaM2),
          perimetroM: Math.round(p.totalPerimeterM),
          poligono: idx + 1,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [coords],
        },
      };
    })
  );

  return JSON.stringify(
    {
      type: 'FeatureCollection',
      features,
    },
    null,
    2
  );
}

export function generarKmlParcelas(
  parcelas: VistaClienteParcelaMapa[],
  codigoContrato: string
): string {
  const placemarks = parcelas
    .map((p) => {
      const polygonsXml = p.poligonos
        .map((ring) => {
          const closed =
            ring.length > 0 &&
            (ring[0].lat !== ring[ring.length - 1].lat ||
              ring[0].lon !== ring[ring.length - 1].lon)
              ? [...ring, ring[0]]
              : ring;
          const coordText = closed
            .map((pt) => `${pt.lon},${pt.lat},${Math.round(pt.elev || 0)}`)
            .join(' ');
          return `<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${coordText}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
        })
        .join('');
      return `    <Placemark>
      <name>${escapeXmlPortal(`${p.codigoParcela} — ${p.nombre}`)}</name>
      <description>${escapeXmlPortal(`${p.provincia} · ${p.ubicacion} · ${Math.round(p.totalAreaM2)} m²`)}</description>
      <MultiGeometry>${polygonsXml}</MultiGeometry>
    </Placemark>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXmlPortal(`Parcelas ${codigoContrato}`)}</name>
${placemarks}
  </Document>
</kml>`;
}

