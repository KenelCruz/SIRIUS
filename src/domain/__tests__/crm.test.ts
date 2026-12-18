import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { LocalRepositorioOperacion } from '../../data/LocalRepositorioOperacion';
import type {
  ActividadComercial,
  Cliente,
  Contacto,
  EstadoEmpresaSnapshot,
  Oportunidad,
  Proyecto,
} from '../../types/domain';
import { parseProjectsFromExcelBuffer } from '../../utils/excelProjects';
import {
  ETAPAS_OPORTUNIDAD,
  ETIQUETAS_ETAPA_OPORTUNIDAD,
  TRANSICIONES_PERMITIDAS_OPORTUNIDAD,
  asegurarConfiguracionEmpresa,
  calcularAlertasComerciales,
  confirmarImportacionExcel,
  construirProyectoDesdeOportunidadGanada,
  crearClienteConContactos,
  enviarRecordatorioCorreo,
  esOportunidadEstancada,
  migrarContactoTextoAContacto,
  obtenerReglasComercialesVigentes,
  parsearFirmaOCorreo,
  previsualizarImportacionCsvContactos,
  previsualizarImportacionExcel,
  proyectarSnapshotParaRol,
  proyectarVistaCliente,
  puedeDeclararDesierta,
  puedeEditarConfiguracion,
  puedeGanarOportunidad,
  puedePerderOportunidad,
  puedeTransicionarEtapa,
  puedeVerSeccionConfiguracion,
  saltarVisitaTecnica,
  transicionarOportunidad,
  validarNuevaVigenciaComercial,
} from '../index';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
}

function makeOportunidadBase(overrides: Partial<Oportunidad> = {}): Oportunidad {
  return {
    id: 'op-test-1',
    empresaId: 'emp-aia',
    clienteId: 'cli-1',
    contactoId: 'cont-1',
    titulo: 'Levantamiento topográfico corredor sur',
    tipo: 'publica',
    esProcesoFormalPrivada: false,
    etapa: 'negociacion',
    valorEstimadoRD: 450000,
    servicioCodigo: 'rtk',
    responsableUsuarioId: 'usr-coord',
    proximaAccion: 'Revisar pliego y remitir oferta final',
    fechaProximaAccion: '2026-04-20',
    cotizacionAprobada: false,
    datosLicitacion: {
      entidadConvocante: 'MOPC',
      numeroProceso: 'MOPC-CCC-LPN-2026-0014',
      fechaLimiteOfertas: '2026-04-25',
      documentosRequeridos: [
        { nombre: 'RPE vigente (DGCP)', entregado: true },
        { nombre: 'Certificación TSS al día', entregado: false },
      ],
    },
    version: 1,
    updatedAt: '2026-04-10T12:00:00.000Z',
    syncStatus: 'synced',
    ...overrides,
  };
}

function buildExcelBuffer(rows: Array<Record<string, unknown>>): ArrayBuffer {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Proyectos');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer;
}

describe('Dominio Comercial / CRM, Licitaciones y Migración de Contactos', () => {
  it('1. Permite ganar oportunidad con cotización aprobada (admin o coordinador) y genera proyecto con catálogo vigente', () => {
    const config = asegurarConfiguracionEmpresa('emp-aia');
    const op = makeOportunidadBase({
      etapa: 'cotizacion_enviada',
      cotizacionAprobada: true,
    });

    const checkCoord = puedeGanarOportunidad({
      oportunidad: op,
      rol: 'coordinador',
      configuracion: config,
      ahoraIso: '2026-04-15T14:00:00.000Z',
    });
    expect(checkCoord.permitido).toBe(true);
    expect(checkCoord.modo).toBe('cotizacion_aprobada');
    expect(checkCoord.requiereAuditoriaExcepcion).toBe(false);

    const trans = transicionarOportunidad({
      oportunidad: op,
      nuevaEtapa: 'ganada',
      rol: 'coordinador',
      configuracion: config,
      ahoraIso: '2026-04-15T14:00:00.000Z',
    });
    expect(trans.valido).toBe(true);
    expect(trans.requiereProyecto).toBe(true);
    expect(trans.oportunidadActualizada?.etapa).toBe('ganada');

    const { proyectoInput, servicioCatalogo } = construirProyectoDesdeOportunidadGanada({
      oportunidad: trans.oportunidadActualizada!,
      cliente: {
        id: 'cli-1',
        empresaId: 'emp-aia',
        nombre: 'Ministerio de Obras Públicas',
        rnc: '4-01-00732-2',
        contacto: '',
      },
      configuracion: config,
      proyectosExistentes: [],
      fechaHoy: '2026-04-15',
    });
    expect(servicioCatalogo.codigo).toBe('rtk');
    expect(proyectoInput.codigoContrato).toBe('PRY-2026-C001');
    expect(proyectoInput.valorContratoRD).toBe(450000);
    expect(proyectoInput.estado).toBe('aprobado');
  });

  it('2. Rechaza ganar oportunidad sin cotización aprobada ni contrato firmado completo', () => {
    const config = asegurarConfiguracionEmpresa('emp-aia');
    const opSinNada = makeOportunidadBase({
      etapa: 'negociacion',
      cotizacionAprobada: false,
      contratoFirmado: undefined,
    });

    const resSinNada = transicionarOportunidad({
      oportunidad: opSinNada,
      nuevaEtapa: 'ganada',
      rol: 'admin',
      configuracion: config,
    });
    expect(resSinNada.valido).toBe(false);
    expect(resSinNada.error).toContain('cotización aprobada o un contrato firmado');

    // Contrato sin documento adjunto tampoco es válido
    const opContratoIncompleto = makeOportunidadBase({
      etapa: 'negociacion',
      cotizacionAprobada: false,
      contratoFirmado: {
        fechaFirma: '2026-04-10',
        documentoAdjunto: '',
        plazoFormalizarCotizacionDias: 15,
      },
    });
    const resIncompleto = puedeGanarOportunidad({
      oportunidad: opContratoIncompleto,
      rol: 'admin',
      configuracion: config,
      motivoExcepcionAdmin: 'Urgencia en obra',
    });
    expect(resIncompleto.permitido).toBe(false);
  });

  it('3. Contrato firmado sin cotización es excepción exclusiva de admin con motivo obligatorio', () => {
    const config = asegurarConfiguracionEmpresa('emp-aia');
    const op = makeOportunidadBase({
      etapa: 'negociacion',
      cotizacionAprobada: false,
      contratoFirmado: {
        fechaFirma: '2026-04-10',
        documentoAdjunto: 'Contrato-MOPC-2026-0014.pdf',
        plazoFormalizarCotizacionDias: 15,
      },
    });

    // Coordinador rechazado
    const checkCoord = puedeGanarOportunidad({
      oportunidad: op,
      rol: 'coordinador',
      configuracion: config,
      motivoExcepcionAdmin: 'Inicio inmediato',
      ahoraIso: '2026-04-15T12:00:00.000Z',
    });
    expect(checkCoord.permitido).toBe(false);
    expect(checkCoord.error).toContain('exclusiva del rol Admin');

    // Admin sin motivo rechazado
    const checkAdminSinMotivo = puedeGanarOportunidad({
      oportunidad: op,
      rol: 'admin',
      configuracion: config,
      motivoExcepcionAdmin: '',
      ahoraIso: '2026-04-15T12:00:00.000Z',
    });
    expect(checkAdminSinMotivo.permitido).toBe(false);
    expect(checkAdminSinMotivo.error).toContain('motivo obligatorio');

    // Admin con motivo dentro de plazo permitido + marca auditoría
    const resAdmin = transicionarOportunidad({
      oportunidad: op,
      nuevaEtapa: 'ganada',
      rol: 'admin',
      configuracion: config,
      motivoExcepcionAdmin: 'Orden de inicio emitida antes del cierre administrativo de cotización',
      ahoraIso: '2026-04-15T12:00:00.000Z',
    });
    expect(resAdmin.valido).toBe(true);
    expect(resAdmin.requiereAuditoriaExcepcion).toBe(true);
    expect(resAdmin.alertaFormalizacionVencida).toBe(false);
    expect(resAdmin.fechaLimiteFormalizacion).toBe('2026-04-25');
    expect(resAdmin.oportunidadActualizada?.excepcionSinCotizacionMotivo).toContain('Orden de inicio');
  });

  it('4. Contrato firmado con plazo vencido sin formalizar cotización emite alerta en Hoy/Comercial', () => {
    const config = asegurarConfiguracionEmpresa('emp-aia');
    const opVencida = makeOportunidadBase({
      etapa: 'ganada',
      cotizacionAprobada: false,
      contratoFirmado: {
        fechaFirma: '2026-04-01',
        documentoAdjunto: 'Contrato-Firmado.pdf',
        plazoFormalizarCotizacionDias: 15,
      },
      proyectoId: 'proy-exc-1',
    });

    const alertas = calcularAlertasComerciales({
      empresaId: 'emp-aia',
      oportunidades: [opVencida],
      actividades: [],
      clientes: [
        {
          id: 'cli-1',
          empresaId: 'emp-aia',
          nombre: 'MOPC',
          rnc: '4-01-00732-2',
          contacto: '',
        },
      ],
      configuracion: config,
      hoyIso: '2026-04-20',
    });

    const alertaVencida = alertas.find((a) => a.tipo === 'formalizacion_contrato_vencida');
    expect(alertaVencida).toBeDefined();
    expect(alertaVencida?.severidad).toBe('critica');
    expect(alertaVencida?.detalle).toContain('2026-04-16');

    // Si ya se formalizó la cotización, la alerta desaparece
    const sinAlerta = calcularAlertasComerciales({
      empresaId: 'emp-aia',
      oportunidades: [{ ...opVencida, cotizacionFormalizadaEn: '2026-04-12' }],
      actividades: [],
      clientes: [],
      configuracion: config,
      hoyIso: '2026-04-20',
    });
    expect(sinAlerta.some((a) => a.tipo === 'formalizacion_contrato_vencida')).toBe(false);
  });

  it('5. Exige motivo obligatorio al marcar oportunidad como Perdida', () => {
    const op = makeOportunidadBase({ etapa: 'cotizacion_enviada' });

    const sinMotivo = puedePerderOportunidad({
      oportunidad: op,
      rol: 'coordinador',
      motivo: '  ',
    });
    expect(sinMotivo.permitido).toBe(false);

    const conMotivo = transicionarOportunidad({
      oportunidad: op,
      nuevaEtapa: 'perdida',
      rol: 'coordinador',
      motivoPerdida: 'Diferencia presupuestaria frente a otra oferta técnica',
    });
    expect(conMotivo.valido).toBe(true);
    expect(conMotivo.oportunidadActualizada?.etapa).toBe('perdida');
    expect(conMotivo.oportunidadActualizada?.motivoPerdida).toContain('Diferencia presupuestaria');
  });

  it('6. Rechaza etapa Desierta en oportunidad privada y la permite en licitación pública con motivo', () => {
    const opPrivada = makeOportunidadBase({
      tipo: 'privada',
      etapa: 'cotizacion_enviada',
    });
    const resPrivada = puedeDeclararDesierta({
      oportunidad: opPrivada,
      rol: 'admin',
      motivo: 'Proceso cancelado',
    });
    expect(resPrivada.permitido).toBe(false);
    expect(resPrivada.error).toContain('licitaciones públicas');

    const opPublica = makeOportunidadBase({
      tipo: 'publica',
      etapa: 'licitacion_en_curso',
    });
    const resPublicaSinMotivo = puedeDeclararDesierta({
      oportunidad: opPublica,
      rol: 'coordinador',
      motivo: '',
    });
    expect(resPublicaSinMotivo.permitido).toBe(false);

    const resPublicaOk = transicionarOportunidad({
      oportunidad: opPublica,
      nuevaEtapa: 'desierta',
      rol: 'coordinador',
      motivoPerdida: 'Ningún oferente cumplió el pliego según acta DGCP',
    });
    expect(resPublicaOk.valido).toBe(true);
    expect(resPublicaOk.oportunidadActualizada?.etapa).toBe('desierta');
  });

  it('7. Permite saltar Visita técnica sin dejar datos incompletos ni bloquear transiciones', () => {
    const op = makeOportunidadBase({
      tipo: 'privada',
      esProcesoFormalPrivada: false,
      etapa: 'contacto_inicial',
      datosLicitacion: undefined,
    });

    const saltada = saltarVisitaTecnica({
      oportunidad: op,
      ahoraIso: '2026-04-12T09:00:00.000Z',
    });
    expect(saltada.valido).toBe(true);
    expect(saltada.oportunidadActualizada?.etapa).toBe('cotizacion_enviada');
    expect(saltada.oportunidadActualizada?.visitaTecnicaSaltada).toBe(true);

    // Desde la etapa resultante puede avanzar normalmente a negociación
    const siguiente = transicionarOportunidad({
      oportunidad: saltada.oportunidadActualizada!,
      nuevaEtapa: 'negociacion',
      rol: 'coordinador',
    });
    expect(siguiente.valido).toBe(true);
    expect(siguiente.oportunidadActualizada?.etapa).toBe('negociacion');
  });

  it('8. Detecta alertas de licitación por vencer, documentos pendientes y oportunidad estancada', () => {
    const config = asegurarConfiguracionEmpresa('emp-aia');
    const reglas = obtenerReglasComercialesVigentes(config, '2026-04-20');
    expect(reglas.diasEstancamiento).toBe(10);
    expect(reglas.diasAntelacionRecordatorio).toBe(7);

    const opEstancada = makeOportunidadBase({
      id: 'op-alerta-1',
      etapa: 'licitacion_en_curso',
      updatedAt: '2026-04-01T10:00:00.000Z',
      datosLicitacion: {
        entidadConvocante: 'INAPA',
        numeroProceso: 'INAPA-CCC-CP-2026-009',
        fechaLimiteOfertas: '2026-04-23',
        documentosRequeridos: [
          { nombre: 'RPE vigente (DGCP)', entregado: false },
          { nombre: 'Certificación DGII al día', entregado: true },
        ],
      },
    });

    const actividadesViejas: ActividadComercial[] = [
      {
        id: 'act-1',
        empresaId: 'emp-aia',
        oportunidadId: 'op-alerta-1',
        tipo: 'llamada',
        fecha: '2026-04-05',
        resultado: 'Sin respuesta de comité de compras',
        autorUsuarioId: 'usr-coord',
      },
    ];

    expect(esOportunidadEstancada(opEstancada, actividadesViejas, reglas, '2026-04-20')).toBe(true);

    const alertas = calcularAlertasComerciales({
      empresaId: 'emp-aia',
      oportunidades: [opEstancada],
      actividades: actividadesViejas,
      clientes: [
        {
          id: 'cli-1',
          empresaId: 'emp-aia',
          nombre: 'INAPA',
          rnc: '4-01-03112-8',
          contacto: '',
        },
      ],
      configuracion: config,
      hoyIso: '2026-04-20',
    });

    expect(alertas.some((a) => a.tipo === 'licitacion_proxima')).toBe(true);
    expect(alertas.some((a) => a.tipo === 'documentos_pendientes')).toBe(true);
    expect(alertas.some((a) => a.tipo === 'oportunidad_estancada')).toBe(true);
  });

  it('9. Migración Opción A: migra texto de contacto, ignora vacíos y es idempotente', () => {
    const clientes: Cliente[] = [
      {
        id: 'cli-con-texto',
        empresaId: 'emp-aia',
        nombre: 'Agrícola Valle Nuevo',
        rnc: '1-30-55412-1',
        contacto: 'Ing. Roberto Gómez',
        telefono: '809-555-2211',
        email: 'rgomez@vallenuevo.do',
      },
      {
        id: 'cli-sin-texto',
        empresaId: 'emp-aia',
        nombre: 'Consorcio Sur',
        rnc: '1-31-90012-4',
        contacto: '   ',
      },
    ];

    const primera = migrarContactoTextoAContacto({
      clientes,
      contactosExistentes: [],
      ahoraIso: '2026-04-15T10:00:00.000Z',
    });
    expect(primera.migrados).toBe(1);
    expect(primera.contactos).toHaveLength(1);
    expect(primera.contactos[0]).toMatchObject({
      clienteId: 'cli-con-texto',
      nombre: 'Ing. Roberto Gómez',
      telefono: '809-555-2211',
      correo: 'rgomez@vallenuevo.do',
      esPrincipal: true,
    });
    expect(primera.contactos[0].id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );

    // Ejecutar una segunda vez no duplica
    const segunda = migrarContactoTextoAContacto({
      clientes,
      contactosExistentes: primera.contactos,
      ahoraIso: '2026-04-15T11:00:00.000Z',
    });
    expect(segunda.migrados).toBe(0);
    expect(segunda.contactos).toHaveLength(1);
  });

  it('10. Ajuste 1: crearClienteConContactos valida campos y produce la misma estructura en todos los puntos de alta', () => {
    const sinMedio = crearClienteConContactos({
      empresaId: 'emp-aia',
      nombre: 'Constructora Norte',
      rnc: '1-30-12345-6',
      contactos: [{ nombre: 'Laura Peña', esPrincipal: true }],
    });
    expect(sinMedio.valido).toBe(false);
    expect(sinMedio.error).toContain('medio de contacto');

    const payloadComun = {
      empresaId: 'emp-aia',
      nombre: 'Grupo Terra Caribe SRL',
      rnc: '1-31-44556-7',
      ahoraIso: '2026-04-15T12:00:00.000Z',
      contactos: [
        {
          nombre: 'Ing. Marcos Ureña',
          cargo: 'Gerente Técnico',
          telefono: '809-555-0192',
          correo: 'murena@terracaribe.do',
          preferenciaContacto: 'correo' as const,
          esPrincipal: true,
        },
      ],
    };

    const caminoProyectos = crearClienteConContactos(payloadComun);
    const caminoAltaRapida = crearClienteConContactos(payloadComun);
    const caminoExcel = crearClienteConContactos(payloadComun);

    for (const r of [caminoProyectos, caminoAltaRapida, caminoExcel]) {
      expect(r.valido).toBe(true);
      expect(r.cliente?.contacto).toBe('');
      expect(r.contactoPrincipal?.esPrincipal).toBe(true);
      expect(r.contactoPrincipal?.clienteId).toBe(r.cliente?.id);
    }
    expect({
      nombre: caminoProyectos.cliente?.nombre,
      rnc: caminoProyectos.cliente?.rnc,
      contactoLegacy: caminoProyectos.cliente?.contacto,
      principal: {
        nombre: caminoProyectos.contactoPrincipal?.nombre,
        cargo: caminoProyectos.contactoPrincipal?.cargo,
        preferencia: caminoProyectos.contactoPrincipal?.preferenciaContacto,
      },
    }).toEqual({
      nombre: caminoAltaRapida.cliente?.nombre,
      rnc: caminoAltaRapida.cliente?.rnc,
      contactoLegacy: caminoAltaRapida.cliente?.contacto,
      principal: {
        nombre: caminoAltaRapida.contactoPrincipal?.nombre,
        cargo: caminoAltaRapida.contactoPrincipal?.cargo,
        preferencia: caminoAltaRapida.contactoPrincipal?.preferenciaContacto,
      },
    });
    expect(caminoExcel.cliente?.nombre).toBe(caminoProyectos.cliente?.nombre);
  });

  it('11. Ajuste 2: previsualizarImportacionExcel clasifica nuevos, existentes, errores y omitidos con confirmación parcial', () => {
    const clienteExistente: Cliente = {
      id: 'cli-exist-1',
      empresaId: 'emp-aia',
      nombre: 'Constructora Cibao Norte SRL',
      rnc: '131-45892-1',
      contacto: '',
    };
    const proyectoExistente: Proyecto = {
      id: 'proy-exist-1',
      empresaId: 'emp-aia',
      clienteId: 'cli-exist-1',
      nombre: 'Proyecto Previo',
      codigoContrato: 'AIA-2026-001',
      valorContratoRD: 100000,
      presupuestoViaticosRD: 15000,
      estado: 'aprobado',
      progresoPct: 25,
      fechaCreacion: '2026-01-10',
      version: 1,
      updatedAt: '2026-01-10T10:00:00.000Z',
      syncStatus: 'synced',
    };

    const buffer = buildExcelBuffer([
      // Fila 2: Cliente nuevo válido
      {
        'Código Contrato': 'AIA-2026-701',
        Nombre: 'Parcela Nueva Este',
        Cliente: 'Desarrollos Este SRL',
        RNC: '130-77889-1',
        'Contacto Principal': 'Arq. Sofía Delgado',
        Teléfono: '809-555-0148',
        'Valor Contrato (RD$)': 320000,
        Estado: 'cotizado',
      },
      // Fila 3: Cliente coincidente por RNC (mismo cliente existente, NO se duplica)
      {
        'Código Contrato': 'AIA-2026-702',
        Nombre: 'Ampliación Cibao Norte',
        Cliente: 'Cibao Norte',
        RNC: '131458921',
        'Valor Contrato (RD$)': 210000,
        Estado: 'aprobado',
      },
      // Fila 4: Advertencia (cliente nuevo con nombre de contacto pero sin medio de contacto -> contactoPendiente)
      {
        'Código Contrato': 'AIA-2026-703',
        Nombre: 'Mensura Contacto Pendiente',
        Cliente: 'Empresa Pendiente SRL',
        RNC: '130-11122-3',
        'Contacto Principal': 'Juan Pérez',
        'Valor Contrato (RD$)': 95000,
      },
      // Fila 5: Error (cliente nuevo sin nombre de contacto)
      {
        'Código Contrato': 'AIA-2026-705',
        Nombre: 'Mensura Sin Nombre Contacto',
        Cliente: 'Empresa Sin Contacto SRL',
        RNC: '130-22233-4',
        'Valor Contrato (RD$)': 88000,
      },
      // Fila 6: Omitida (código de contrato ya existente)
      {
        'Código Contrato': 'AIA-2026-001',
        Nombre: 'Repetido Ya Existente',
        Cliente: 'Desarrollos Este SRL',
        RNC: '130-77889-1',
      },
      // Fila 7: Segundo proyecto válido para probar omisión manual parcial
      {
        'Código Contrato': 'AIA-2026-704',
        Nombre: 'Levantamiento Opcional',
        Cliente: 'Desarrollos Este SRL',
        RNC: '130-77889-1',
        'Valor Contrato (RD$)': 150000,
      },
    ]);

    const parsed = parseProjectsFromExcelBuffer(buffer);
    const preview = previsualizarImportacionExcel({
      rows: parsed.rows,
      clientesExistentes: [clienteExistente],
      proyectosExistentes: [proyectoExistente],
    });

    expect(preview.clientesNuevos).toHaveLength(2);
    expect(preview.clientesNuevos[0].nombre).toBe('Desarrollos Este SRL');
    expect(preview.clientesNuevos[1].nombre).toBe('Empresa Pendiente SRL');
    expect(preview.clientesNuevos[1].contactoPendiente).toBe(true);
    expect(preview.advertencias).toHaveLength(1);
    expect(preview.advertencias[0].clienteNombre).toBe('Empresa Pendiente SRL');
    expect(preview.clientesCoincidentes).toHaveLength(1);
    expect(preview.clientesCoincidentes[0].clienteExistente.id).toBe('cli-exist-1');
    expect(preview.clientesCoincidentes[0].motivoCoincidencia).toBe('rnc');
    expect(preview.filasConError).toHaveLength(1);
    expect(preview.filasConError[0].motivo).toContain('nombre completo');
    expect(preview.filasOmitidas).toHaveLength(1);
    expect(preview.filasOmitidas[0].codigoContrato).toBe('AIA-2026-001');
    expect(preview.filasValidas).toHaveLength(4);

    // Confirmación parcial: el usuario desmarca la fila 7 (rowNumber = 7)
    const confirmado = confirmarImportacionExcel({
      preview,
      empresaId: 'emp-aia',
      filasOmitidasManualIds: new Set([7]),
      ahoraIso: '2026-04-15T15:00:00.000Z',
    });

    expect(confirmado.clientesCreados).toHaveLength(2);
    expect(confirmado.contactosCreados).toHaveLength(2);
    expect(confirmado.contactosCreados[1].contactoPendiente).toBe(true);
    expect(confirmado.proyectosACrear).toHaveLength(3);
    expect(confirmado.proyectosACrear.map((p) => p.proyectoInput.codigoContrato)).toEqual([
      'AIA-2026-701',
      'AIA-2026-702',
      'AIA-2026-703',
    ]);
    expect(confirmado.proyectosACrear[1].clienteId).toBe('cli-exist-1');
    expect(confirmado.omitidasManualCount).toBe(1);
    expect(confirmado.erroresOmitidosCount).toBe(1);
  });

  it('12. Recordatorios por correo respetan interruptor y devuelven "Envío de correo no configurado"', () => {
    const contactoCorreo: Contacto = {
      id: 'c-1',
      clienteId: 'cli-1',
      nombre: 'Ana Martínez',
      cargo: 'Encargada de Compras',
      correo: 'amartinez@entidad.gob.do',
      preferenciaContacto: 'correo',
      esPrincipal: true,
      version: 1,
      updatedAt: '2026-04-15T10:00:00.000Z',
    };
    const op = makeOportunidadBase();

    const deshabilitado = enviarRecordatorioCorreo({
      contacto: contactoCorreo,
      oportunidad: op,
      asunto: 'Recordatorio cierre ofertas',
      cuerpo: 'Revisar documentos pendientes.',
      habilitado: false,
    });
    expect(deshabilitado.enviado).toBe(false);
    expect(deshabilitado.motivo).toContain('desactivados');

    const preferenciaTel = enviarRecordatorioCorreo({
      contacto: { ...contactoCorreo, preferenciaContacto: 'whatsapp' },
      oportunidad: op,
      asunto: 'Recordatorio',
      cuerpo: 'Mensaje',
      habilitado: true,
    });
    expect(preferenciaTel.enviado).toBe(false);
    expect(preferenciaTel.motivo).toContain('prefiere "whatsapp"');

    const sinServidor = enviarRecordatorioCorreo({
      contacto: contactoCorreo,
      oportunidad: op,
      asunto: 'Recordatorio cierre ofertas',
      cuerpo: 'Adjuntamos seguimiento formal.',
      habilitado: true,
    });
    expect(sinServidor).toEqual({
      enviado: false,
      motivo: 'Envío de correo no configurado',
    });
  });

  it('13. Aislamiento de roles: técnico y vista de cliente no ven datos comerciales ni configuración comercial', async () => {
    installMemoryLocalStorage();
    const repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    const snap: EstadoEmpresaSnapshot = await repo.cargarSnapshotEmpresa('emp-aia');

    // Técnico: sin oportunidades, sin contactos, sin actividades comerciales, sin config comercial
    const proyTec = proyectarSnapshotParaRol({
      snapshot: snap,
      rol: 'tecnico',
      usuarioId: 'usr-carlos',
    });
    expect(proyTec.rol).toBe('tecnico');
    if (proyTec.rol === 'tecnico') {
      const tecObj = proyTec.snapshot as unknown as Record<string, unknown>;
      expect(tecObj.oportunidades).toBeUndefined();
      expect(tecObj.contactos).toBeUndefined();
      expect(tecObj.actividadesComerciales).toBeUndefined();
      expect(tecObj.configuracion).toBeUndefined();
    }

    // Permisos de configuración comercial
    expect(puedeVerSeccionConfiguracion('admin', 'comercial')).toBe(true);
    expect(puedeEditarConfiguracion('admin')).toBe(true);
    expect(puedeVerSeccionConfiguracion('coordinador', 'comercial')).toBe(true);
    expect(puedeEditarConfiguracion('coordinador')).toBe(false);
    expect(puedeVerSeccionConfiguracion('tecnico', 'comercial')).toBe(false);

    // Vista de cliente solo lectura no expone campos CRM
    const proyId = snap.proyectos[0]?.id;
    expect(proyId).toBeTruthy();
    const vistaCliente = proyectarVistaCliente(snap, proyId!, 'avance', '2026-04-15');
    expect(vistaCliente).not.toBeNull();
    const vistaJson = JSON.stringify(vistaCliente);
    expect(vistaJson).not.toContain('oportunidades');
    expect(vistaJson).not.toContain('motivoPerdida');
    expect(vistaJson).not.toContain('contratoFirmado');
    expect(vistaJson).not.toContain('excepcionSinCotizacionMotivo');

    // Validar configuración comercial con nueva vigencia
    const configBase = asegurarConfiguracionEmpresa('emp-aia', snap.configuracion);
    const valConfig = validarNuevaVigenciaComercial(configBase.comercial ?? [], {
      vigenciaDesde: '2026-06-01',
      plazoFormalizarCotizacionPorTipo: { publica: 20, privada: 10 },
      documentosPorTipoLicitacion: {
        publica: ['RPE vigente (DGCP)', 'TSS al día'],
        privada: ['Propuesta económica'],
      },
      diasEstancamiento: 12,
      diasAntelacionRecordatorio: 5,
      recordatoriosCorreoHabilitados: false,
      prefijoContrato: 'PRY',
      porcentajeViaticosContrato: 15,
      minimoViaticosContratoRD: 5000,
      esEjemploPendienteConfirmar: true,
    });
    expect(valConfig.valido).toBe(true);
  });

  it('Extra: parsearFirmaOCorreo extrae nombre, cargo, teléfono/WhatsApp y correo + repo registra excepción Admin al ganar sin cotización', async () => {
    const parsed = parsearFirmaOCorreo(
      'Saludos,\nIng. Elena Cruz\nDirectora de Compras | Constructora Caribe\nTel: 809-555-3344\nWhatsApp: 829-555-7788\necruz@caribe.do'
    );
    expect(parsed.nombre).toBe('Ing. Elena Cruz');
    expect(parsed.correo).toBe('ecruz@caribe.do');
    expect(parsed.telefono).toBe('809-555-3344');
    expect(parsed.whatsapp).toBe('829-555-7788');

    // Flujo completo en LocalRepositorioOperacion: Admin gana con contrato firmado y genera proyecto + historial
    installMemoryLocalStorage();
    const repo = new LocalRepositorioOperacion();
    await repo.iniciarSesion('admin@aiaservices.do', 'demo123');
    const snapAntes = await repo.cargarSnapshotEmpresa('emp-aia');
    const opAbierta = snapAntes.oportunidades?.find(
      (o) => o.etapa !== 'ganada' && o.etapa !== 'perdida' && o.etapa !== 'desierta'
    );
    expect(opAbierta).toBeDefined();

    // Preparamos oportunidad en negociación con contrato firmado sin cotización aprobada
    const opNeg = await repo.actualizarOportunidad({
      empresaId: 'emp-aia',
      oportunidad: {
        ...opAbierta!,
        etapa: 'negociacion',
        cotizacionAprobada: false,
        contratoFirmado: {
          fechaFirma: '2026-04-12',
          documentoAdjunto: 'Contrato-Excepcion-2026.pdf',
          plazoFormalizarCotizacionDias: 15,
        },
      },
    });

    const resultadoWin = await repo.transicionarOportunidad({
      empresaId: 'emp-aia',
      oportunidadId: opNeg.id,
      nuevaEtapa: 'ganada',
      motivoExcepcionAdmin: 'Adjudicación directa de emergencia con contrato suscrito',
    });

    expect(resultadoWin.oportunidad.etapa).toBe('ganada');
    expect(resultadoWin.proyectoCreado?.id).toBeTruthy();
    expect(resultadoWin.oportunidad.proyectoId).toBe(resultadoWin.proyectoCreado?.id);

    const snapDespues = await repo.cargarSnapshotEmpresa('emp-aia');
    const evExcepcion = snapDespues.historial.find(
      (h) => h.entidadId === opNeg.id && h.metadata?.excepcionAdmin === true
    );
    expect(evExcepcion).toBeDefined();
    expect(evExcepcion?.accion).toContain('Excepción Admin');

    // Migración automática en carga inicial no duplica contactos al recargar snapshot
    const contactosAntes = snapDespues.contactos?.length ?? 0;
    const snapRecargado = await repo.cargarSnapshotEmpresa('emp-aia');
    expect(snapRecargado.contactos?.length ?? 0).toBe(contactosAntes);
  });

  it('14. Corrección 1: Licitación pública transiciona por adjudicada (con fechaAdjudicacion) hacia cotizacion_enviada y ganada', () => {
    expect(ETAPAS_OPORTUNIDAD).toContain('adjudicada');
    expect(ETIQUETAS_ETAPA_OPORTUNIDAD.adjudicada).toBe('Adjudicada');
    expect(TRANSICIONES_PERMITIDAS_OPORTUNIDAD.licitacion_en_curso).toContain('adjudicada');
    expect(TRANSICIONES_PERMITIDAS_OPORTUNIDAD.adjudicada).toEqual([
      'cotizacion_enviada',
      'ganada',
      'perdida',
    ]);

    const config = asegurarConfiguracionEmpresa('emp-test');
    const opPublica = makeOportunidadBase({
      empresaId: 'emp-test',
      tipo: 'publica',
      etapa: 'licitacion_en_curso',
      datosLicitacion: {
        entidadConvocante: 'MOPC',
        numeroProceso: 'MOPC-LPN-2026-088',
        fechaLimiteOfertas: '2026-04-20',
        fechaAdjudicacion: '2026-05-02',
        documentosRequeridos: [],
      },
    });

    const aAdjudicada = transicionarOportunidad({
      oportunidad: opPublica,
      nuevaEtapa: 'adjudicada',
      rol: 'coordinador',
      configuracion: config,
      ahoraIso: '2026-05-02T10:00:00.000Z',
    });
    expect(aAdjudicada.valido).toBe(true);
    expect(aAdjudicada.oportunidadActualizada?.etapa).toBe('adjudicada');

    // Desde adjudicada puede ir a cotizacion_enviada
    const aCotizacion = transicionarOportunidad({
      oportunidad: aAdjudicada.oportunidadActualizada!,
      nuevaEtapa: 'cotizacion_enviada',
      rol: 'coordinador',
      configuracion: config,
    });
    expect(aCotizacion.valido).toBe(true);
    expect(aCotizacion.oportunidadActualizada?.etapa).toBe('cotizacion_enviada');

    // Desde adjudicada con cotización aprobada puede ganar directamente
    const aGanada = transicionarOportunidad({
      oportunidad: { ...aAdjudicada.oportunidadActualizada!, cotizacionAprobada: true },
      nuevaEtapa: 'ganada',
      rol: 'coordinador',
      configuracion: config,
    });
    expect(aGanada.valido).toBe(true);
    expect(aGanada.oportunidadActualizada?.etapa).toBe('ganada');
  });

  it('15. Corrección 1: Privada no puede pasar a adjudicada y pública sin fechaAdjudicacion válida falla', () => {
    const config = asegurarConfiguracionEmpresa('emp-test');

    const opPrivada = makeOportunidadBase({
      empresaId: 'emp-test',
      tipo: 'privada',
      etapa: 'licitacion_en_curso',
      datosLicitacion: {
        entidadConvocante: 'Constructora Del Valle',
        numeroProceso: 'PRIV-2026-02',
        fechaLimiteOfertas: '2026-04-20',
        fechaAdjudicacion: '2026-05-01',
        documentosRequeridos: [],
      },
    });
    const resPrivada = puedeTransicionarEtapa(opPrivada, 'adjudicada');
    expect(resPrivada.permitido).toBe(false);
    expect(resPrivada.error).toContain('licitaciones públicas');

    const opSinFecha = makeOportunidadBase({
      empresaId: 'emp-test',
      tipo: 'publica',
      etapa: 'licitacion_en_curso',
      datosLicitacion: {
        entidadConvocante: 'INAPA',
        numeroProceso: 'INAPA-2026-10',
        fechaLimiteOfertas: '2026-04-20',
        documentosRequeridos: [],
      },
    });
    const resSinFecha = transicionarOportunidad({
      oportunidad: opSinFecha,
      nuevaEtapa: 'adjudicada',
      rol: 'admin',
      configuracion: config,
    });
    expect(resSinFecha.valido).toBe(false);
    expect(resSinFecha.error).toContain('fecha de adjudicación válida');

    const resFechaInvalida = transicionarOportunidad({
      oportunidad: {
        ...opSinFecha,
        datosLicitacion: {
          ...opSinFecha.datosLicitacion!,
          fechaAdjudicacion: '2026-99-99',
        },
      },
      nuevaEtapa: 'adjudicada',
      rol: 'admin',
      configuracion: config,
    });
    expect(resFechaInvalida.valido).toBe(false);
  });

  it('16. Corrección 1: Firma de contrato permite ganar desde contacto_inicial (excepción Admin con motivo), pero ganar desde licitacion_en_curso sin firma falla', () => {
    const config = asegurarConfiguracionEmpresa('emp-test');

    const opContactoInicialConFirma = makeOportunidadBase({
      empresaId: 'emp-test',
      tipo: 'privada',
      etapa: 'contacto_inicial',
      cotizacionAprobada: false,
      datosLicitacion: undefined,
      contratoFirmado: {
        fechaFirma: '2026-04-12',
        documentoAdjunto: 'Contrato-Urgente-001.pdf',
        plazoFormalizarCotizacionDias: 10,
      },
    });

    const winContactoInicial = transicionarOportunidad({
      oportunidad: opContactoInicialConFirma,
      nuevaEtapa: 'ganada',
      rol: 'admin',
      configuracion: config,
      motivoExcepcionAdmin: 'Cliente suscribió contrato marco desde el primer contacto',
      ahoraIso: '2026-04-15T10:00:00.000Z',
    });
    expect(winContactoInicial.valido).toBe(true);
    expect(winContactoInicial.requiereAuditoriaExcepcion).toBe(true);
    expect(winContactoInicial.oportunidadActualizada?.etapa).toBe('ganada');

    // Ganar desde licitacion_en_curso SIN contrato firmado falla incluso si cotizacionAprobada fuese true
    const opLicSinFirma = makeOportunidadBase({
      empresaId: 'emp-test',
      tipo: 'publica',
      etapa: 'licitacion_en_curso',
      cotizacionAprobada: true,
      contratoFirmado: undefined,
    });
    const winLicSinFirma = transicionarOportunidad({
      oportunidad: opLicSinFirma,
      nuevaEtapa: 'ganada',
      rol: 'admin',
      configuracion: config,
    });
    expect(winLicSinFirma.valido).toBe(false);
    expect(winLicSinFirma.error).toContain('contrato firmado');
  });

  it('17. Corrección 2: Plazo de formalización sale de configuración; el plazo del contrato sobrescribe al de configuración; sin números mágicos en crm.ts', () => {
    const base = asegurarConfiguracionEmpresa('emp-test');
    const configCustom = {
      ...base,
      comercial: [
        {
          ...base.comercial![0],
          version: 2,
          vigenciaDesde: '2026-04-01',
          plazoFormalizarCotizacionPorTipo: { publica: 25, privada: 12 },
        },
      ],
    };

    // Caso A: contrato con plazo 0 usa plazo de configuración (25d pública)
    const opUsaConfig = makeOportunidadBase({
      empresaId: 'emp-test',
      tipo: 'publica',
      etapa: 'negociacion',
      cotizacionAprobada: false,
      contratoFirmado: {
        fechaFirma: '2026-04-01',
        documentoAdjunto: 'Contrato-A.pdf',
        plazoFormalizarCotizacionDias: 0,
      },
    });
    const checkConfig = puedeGanarOportunidad({
      oportunidad: opUsaConfig,
      rol: 'admin',
      configuracion: configCustom,
      motivoExcepcionAdmin: 'Inicio directo',
      ahoraIso: '2026-04-20T10:00:00.000Z',
    });
    expect(checkConfig.permitido).toBe(true);
    expect(checkConfig.fechaLimiteFormalizacion).toBe('2026-04-26');
    expect(checkConfig.plazoFormalizacionVencido).toBe(false);

    // Caso B: plazo explícito en contrato (5 días) sobrescribe al de configuración (25 días)
    const opContratoOverride = makeOportunidadBase({
      empresaId: 'emp-test',
      tipo: 'publica',
      etapa: 'negociacion',
      cotizacionAprobada: false,
      contratoFirmado: {
        fechaFirma: '2026-04-01',
        documentoAdjunto: 'Contrato-B.pdf',
        plazoFormalizarCotizacionDias: 5,
      },
    });
    const checkOverride = puedeGanarOportunidad({
      oportunidad: opContratoOverride,
      rol: 'admin',
      configuracion: configCustom,
      motivoExcepcionAdmin: 'Inicio con plazo corto contractual',
      ahoraIso: '2026-04-10T10:00:00.000Z',
    });
    expect(checkOverride.permitido).toBe(true);
    expect(checkOverride.fechaLimiteFormalizacion).toBe('2026-04-06');
    expect(checkOverride.plazoFormalizacionVencido).toBe(true);

    // Verificación estática: cero literales mágicos de días, porcentajes, prefijos ni 'emp-aia' en src/domain/crm.ts
    const crmSource = readFileSync(resolve(process.cwd(), 'src/domain/crm.ts'), 'utf8');
    expect(crmSource).not.toContain('AIA-');
    expect(crmSource).not.toContain('emp-aia');
    expect(crmSource).not.toContain('0.15');
    expect(crmSource).not.toContain('5000');
    expect(crmSource).not.toMatch(/:\s*15\b|\?\?\s*15\b|\|\|\s*15\b/);
    expect(crmSource).not.toMatch(/:\s*30\b|\?\?\s*30\b|\|\|\s*30\b/);
  });

  it('18. Corrección 3 y Observación 1: Prefijo, porcentaje y mínimo de viáticos configurables se aplican a nuevas oportunidades sin cambiar proyectos existentes', () => {
    const base = asegurarConfiguracionEmpresa('emp-test');
    const cliente: Cliente = {
      id: 'cli-1',
      empresaId: 'emp-test',
      nombre: 'Constructora Antillana',
      rnc: '130-88990-1',
      contacto: '',
    };

    const opSmall = makeOportunidadBase({
      id: 'op-small',
      empresaId: 'emp-test',
      etapa: 'ganada',
      cotizacionAprobada: true,
      valorEstimadoRD: 20000,
    });
    const opLarge = makeOportunidadBase({
      id: 'op-large',
      empresaId: 'emp-test',
      etapa: 'ganada',
      cotizacionAprobada: true,
      valorEstimadoRD: 200000,
    });

    // Proyecto inicial con configuración por defecto (PRY, 15%, mín RD$ 5,000)
    const { proyectoInput: proy1Input } = construirProyectoDesdeOportunidadGanada({
      oportunidad: opLarge,
      cliente,
      configuracion: base,
      proyectosExistentes: [],
      fechaHoy: '2026-04-15',
    });
    expect(proy1Input.codigoContrato).toBe('PRY-2026-C001');
    expect(proy1Input.presupuestoViaticosRD).toBe(30000);

    const proyectoExistente: Proyecto = {
      id: 'proy-1',
      empresaId: 'emp-test',
      clienteId: cliente.id,
      nombre: proy1Input.nombre,
      codigoContrato: proy1Input.codigoContrato,
      valorContratoRD: proy1Input.valorContratoRD,
      presupuestoViaticosRD: proy1Input.presupuestoViaticosRD,
      estado: 'aprobado',
      progresoPct: 25,
      fechaCreacion: '2026-04-15',
      version: 1,
      updatedAt: '2026-04-15T10:00:00.000Z',
      syncStatus: 'synced',
    };

    // Se crea nueva vigencia comercial con prefijo OTRO, 20% y mínimo RD$ 8,000
    const configNueva = {
      ...base,
      comercial: [
        ...base.comercial!,
        {
          ...base.comercial![0],
          version: 2,
          vigenciaDesde: '2026-05-01',
          prefijoContrato: 'OTRO',
          porcentajeViaticosContrato: 20,
          minimoViaticosContratoRD: 8000,
        },
      ],
    };

    // Proyecto pequeño aplica el mínimo configurado (20% de 20,000 = 4,000 -> mínimo 8,000)
    const { proyectoInput: proy2Input } = construirProyectoDesdeOportunidadGanada({
      oportunidad: opSmall,
      cliente,
      configuracion: configNueva,
      proyectosExistentes: [proyectoExistente],
      fechaHoy: '2026-05-10',
    });
    expect(proy2Input.codigoContrato).toBe('OTRO-2026-C002');
    expect(proy2Input.presupuestoViaticosRD).toBe(8000);

    // Proyecto grande aplica el 20% configurado (20% de 200,000 = 40,000)
    const { proyectoInput: proy3Input } = construirProyectoDesdeOportunidadGanada({
      oportunidad: opLarge,
      cliente,
      configuracion: configNueva,
      proyectosExistentes: [proyectoExistente],
      fechaHoy: '2026-05-10',
    });
    expect(proy3Input.presupuestoViaticosRD).toBe(40000);

    // El proyecto ya creado mantiene intactos su código y presupuesto de viáticos
    expect(proyectoExistente.codigoContrato).toBe('PRY-2026-C001');
    expect(proyectoExistente.presupuestoViaticosRD).toBe(30000);
  });

  it('19. Corrección 4: accion_vencida se evalúa por oportunidad, ignora cerradas y calcularAlertasComerciales falla sin empresaId', () => {
    const config = asegurarConfiguracionEmpresa('emp-test');
    const cliente: Cliente = {
      id: 'cli-multi',
      empresaId: 'emp-test',
      nombre: 'Grupo Cibao SRL',
      rnc: '131-00011-2',
      contacto: '',
    };

    const opVencida = makeOportunidadBase({
      id: 'op-vencida',
      empresaId: 'emp-test',
      clienteId: cliente.id,
      etapa: 'negociacion',
      fechaProximaAccion: '2026-04-10',
      datosLicitacion: undefined,
      updatedAt: '2026-04-18T10:00:00.000Z',
    });
    const opAlDia = makeOportunidadBase({
      id: 'op-aldia',
      empresaId: 'emp-test',
      clienteId: cliente.id,
      etapa: 'cotizacion_enviada',
      fechaProximaAccion: '2026-04-28',
      datosLicitacion: undefined,
      updatedAt: '2026-04-19T10:00:00.000Z',
    });
    const opCerradaVencida = makeOportunidadBase({
      id: 'op-cerrada',
      empresaId: 'emp-test',
      clienteId: cliente.id,
      etapa: 'perdida',
      motivoPerdida: 'Presupuesto',
      fechaProximaAccion: '2026-04-05',
      datosLicitacion: undefined,
    });

    const actividadesRecientes: ActividadComercial[] = [
      {
        id: 'act-rec-1',
        empresaId: 'emp-test',
        oportunidadId: opAlDia.id,
        tipo: 'llamada',
        fecha: '2026-04-19',
        resultado: 'Conversación reciente en la otra oportunidad del mismo cliente',
        autorUsuarioId: 'usr-coord',
      },
    ];

    const alertas = calcularAlertasComerciales({
      empresaId: 'emp-test',
      oportunidades: [opVencida, opAlDia, opCerradaVencida],
      actividades: actividadesRecientes,
      clientes: [cliente],
      configuracion: config,
      hoyIso: '2026-04-20',
    });

    const accionesVencidas = alertas.filter((a) => a.tipo === 'accion_vencida');
    expect(accionesVencidas).toHaveLength(1);
    expect(accionesVencidas[0].oportunidadId).toBe('op-vencida');

    // Sin empresaId obligatorio debe lanzar error
    expect(() =>
      calcularAlertasComerciales({
        empresaId: '',
        oportunidades: [opVencida],
        actividades: [],
        clientes: [cliente],
        configuracion: config,
        hoyIso: '2026-04-20',
      })
    ).toThrow(/empresaId/i);
  });

  it('20. Corrección 5: Cliente sin teléfono ni correo pero con nombre se importa con contactoPendiente + advertencia y genera alerta informativa; sin nombre falla', () => {
    // Directo en crearClienteConContactos con modo contactoPendiente
    const sinNombre = crearClienteConContactos({
      empresaId: 'emp-test',
      nombre: 'Cliente Sin Nombre Contacto',
      rnc: '130-11223-4',
      contactoPendiente: true,
      contactos: [{ nombre: '  ', esPrincipal: true, contactoPendiente: true }],
    });
    expect(sinNombre.valido).toBe(false);

    const conPendiente = crearClienteConContactos({
      empresaId: 'emp-test',
      nombre: 'Constructora Este SRL',
      rnc: '130-55667-8',
      contactoPendiente: true,
      ahoraIso: '2026-04-15T10:00:00.000Z',
      contactos: [{ nombre: 'María López', esPrincipal: true, contactoPendiente: true }],
    });
    expect(conPendiente.valido).toBe(true);
    expect(conPendiente.contactoPrincipal?.contactoPendiente).toBe(true);

    // En Excel preview: sin medios va a advertencias + válido pendiente; sin nombre va a errores
    const buffer = buildExcelBuffer([
      {
        'Código Contrato': 'PRY-2026-801',
        Nombre: 'Proyecto Pendiente Contacto',
        Cliente: 'Constructora Este SRL',
        RNC: '130-55667-8',
        'Contacto Principal': 'María López',
        'Valor Contrato (RD$)': 125000,
      },
      {
        'Código Contrato': 'PRY-2026-802',
        Nombre: 'Proyecto Sin Nombre Contacto',
        Cliente: 'Constructora Oeste SRL',
        RNC: '130-99887-6',
        'Valor Contrato (RD$)': 125000,
      },
    ]);
    const parsed = parseProjectsFromExcelBuffer(buffer);
    const preview = previsualizarImportacionExcel({
      rows: parsed.rows,
      clientesExistentes: [],
      proyectosExistentes: [],
    });

    expect(preview.filasValidas).toHaveLength(1);
    expect(preview.advertencias).toHaveLength(1);
    expect(preview.clientesNuevos[0].contactoPendiente).toBe(true);
    expect(preview.filasConError).toHaveLength(1);
    expect(preview.filasConError[0].motivo).toContain('nombre completo');

    const alertas = calcularAlertasComerciales({
      empresaId: 'emp-test',
      oportunidades: [],
      actividades: [],
      clientes: [conPendiente.cliente!],
      contactos: conPendiente.contactos,
      hoyIso: '2026-04-20',
    });
    const alertaPendiente = alertas.find((a) => a.tipo === 'contacto_pendiente');
    expect(alertaPendiente).toBeDefined();
    expect(alertaPendiente?.severidad).toBe('informativa');
    expect(alertaPendiente?.titulo).toBe('Contacto pendiente de completar');
  });

  it('21. Corrección 6: previsualizarImportacionCsvContactos detecta duplicados dentro del archivo y contra contactos existentes, y no marca nada si no hay duplicados', () => {
    const clienteExistente: Cliente = {
      id: 'cli-csv-1',
      empresaId: 'emp-test',
      nombre: 'Constructora Caribe SRL',
      rnc: '131-55210-1',
      contacto: '',
    };
    const contactoExistente: Contacto = {
      id: 'cnt-csv-1',
      clienteId: 'cli-csv-1',
      nombre: 'Ing. Pedro Núñez',
      cargo: 'Gerente',
      telefono: '809-555-2211',
      preferenciaContacto: 'telefono',
      esPrincipal: true,
      version: 1,
      updatedAt: '2026-04-10T10:00:00.000Z',
    };

    // Caso 1: duplicado dentro del archivo (mismo cliente + nombre normalizado con acento/mayúsculas)
    const csvDupArchivo = [
      'Cliente,RNC,Contacto,Cargo,Telefono,Correo,Whatsapp,Preferencia',
      'Grupo Sur SRL,130-44556-7,Ana Gómez,Compras,809-555-1000,ana@sur.do,,correo',
      'Grupo Sur SRL,130-44556-7,  ana gomez ,Directora,809-555-1001,ana2@sur.do,,telefono',
    ].join('\n');
    const prevArchivo = previsualizarImportacionCsvContactos({
      csvText: csvDupArchivo,
      clientesExistentes: [clienteExistente],
      contactosExistentes: [contactoExistente],
    });
    expect(prevArchivo.validos).toHaveLength(1);
    expect(prevArchivo.duplicados).toHaveLength(1);
    expect(prevArchivo.duplicados[0].motivoDuplicado).toBe('archivo');
    expect(prevArchivo.duplicados[0].esDuplicado).toBe(true);

    // Caso 2: duplicado contra contacto existente
    const csvDupExistente = [
      'Cliente,RNC,Contacto,Cargo,Telefono,Correo,Whatsapp,Preferencia',
      'Constructora Caribe SRL,131552101,ing. pedro nunez,Gerente,809-555-2211,,,telefono',
    ].join('\n');
    const prevExistente = previsualizarImportacionCsvContactos({
      csvText: csvDupExistente,
      clientesExistentes: [clienteExistente],
      contactosExistentes: [contactoExistente],
    });
    expect(prevExistente.validos).toHaveLength(0);
    expect(prevExistente.duplicados).toHaveLength(1);
    expect(prevExistente.duplicados[0].motivoDuplicado).toBe('existente');

    // Caso 3: sin duplicados no marca nada
    const csvLimpio = [
      'Cliente,RNC,Contacto,Cargo,Telefono,Correo,Whatsapp,Preferencia',
      'Constructora Caribe SRL,131-55210-1,Ing. Laura Díaz,Ingeniería,809-555-4455,,,telefono',
      'Inversiones Este SRL,130-77889-0,Carlos Méndez,Director,809-555-6677,,,telefono',
    ].join('\n');
    const prevLimpio = previsualizarImportacionCsvContactos({
      csvText: csvLimpio,
      clientesExistentes: [clienteExistente],
      contactosExistentes: [contactoExistente],
    });
    expect(prevLimpio.validos).toHaveLength(2);
    expect(prevLimpio.duplicados).toHaveLength(0);
    expect(prevLimpio.errores).toHaveLength(0);
  });
});
