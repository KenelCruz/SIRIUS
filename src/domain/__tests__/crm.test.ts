import { beforeEach, describe, expect, it } from 'vitest';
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
  previsualizarImportacionExcel,
  proyectarSnapshotParaRol,
  proyectarVistaCliente,
  puedeDeclararDesierta,
  puedeEditarConfiguracion,
  puedeGanarOportunidad,
  puedePerderOportunidad,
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
    expect(proyectoInput.codigoContrato).toBe('AIA-2026-C001');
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
      // Fila 4: Error (cliente nuevo sin medio de contacto)
      {
        'Código Contrato': 'AIA-2026-703',
        Nombre: 'Mensura Sin Contacto',
        Cliente: 'Empresa Sin Medios SRL',
        RNC: '130-11122-3',
        'Contacto Principal': 'Juan Pérez',
        'Valor Contrato (RD$)': 95000,
      },
      // Fila 5: Omitida (código de contrato ya existente)
      {
        'Código Contrato': 'AIA-2026-001',
        Nombre: 'Repetido Ya Existente',
        Cliente: 'Desarrollos Este SRL',
        RNC: '130-77889-1',
      },
      // Fila 6: Segundo proyecto válido para probar omisión manual parcial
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

    expect(preview.clientesNuevos).toHaveLength(1);
    expect(preview.clientesNuevos[0].nombre).toBe('Desarrollos Este SRL');
    expect(preview.clientesCoincidentes).toHaveLength(1);
    expect(preview.clientesCoincidentes[0].clienteExistente.id).toBe('cli-exist-1');
    expect(preview.clientesCoincidentes[0].motivoCoincidencia).toBe('rnc');
    expect(preview.filasConError).toHaveLength(1);
    expect(preview.filasConError[0].motivo).toContain('medio de contacto');
    expect(preview.filasOmitidas).toHaveLength(1);
    expect(preview.filasOmitidas[0].codigoContrato).toBe('AIA-2026-001');
    expect(preview.filasValidas).toHaveLength(3);

    // Confirmación parcial: el usuario desmarca la fila 6 (rowNumber = 6)
    const confirmado = confirmarImportacionExcel({
      preview,
      empresaId: 'emp-aia',
      filasOmitidasManualIds: new Set([6]),
      ahoraIso: '2026-04-15T15:00:00.000Z',
    });

    expect(confirmado.clientesCreados).toHaveLength(1);
    expect(confirmado.contactosCreados).toHaveLength(1);
    expect(confirmado.proyectosACrear).toHaveLength(2);
    expect(confirmado.proyectosACrear.map((p) => p.proyectoInput.codigoContrato)).toEqual([
      'AIA-2026-701',
      'AIA-2026-702',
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
});
