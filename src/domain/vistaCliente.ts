import type {
  AlcanceEnlaceCompartido,
  EnlaceCompartido,
  EstadoEmpresaSnapshot,
} from '../types/domain';
import {
  ETIQUETA_ESTADO,
  calcularEstadoProyecto,
  calcularProgresoProyecto,
} from './estados';

export const MENSAJE_ENLACE_NO_DISPONIBLE = 'Este enlace ya no está disponible';

export interface VistaClienteEmpresaInfo {
  nombre: string;
  rnc: string;
  telefonoContacto?: string;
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
  return `Vista de solo lectura. Para dudas, comunícate con ${nombreEmpresa}.`;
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
  fechaEmisionIso: string = new Date().toISOString().slice(0, 10)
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
    fechaEmision: fechaEmisionIso,
  };
}
