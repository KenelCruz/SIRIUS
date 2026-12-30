import type { GoogleGenAI } from '@google/genai';
import {
  esAccionPermitidaParaRol,
  GUIA_CONOCIMIENTO_SIRIUS,
  MAX_LONGITUD_TEXTO_CHAT,
  sanitizarCategoriaViatico,
  sanitizarTipoOportunidad,
  type AccionAsistentePropuesta,
  type ContextoAppAsistente,
  type TipoAccionAsistente,
} from '../domain/asistenteSirius';
import type { RolEmpresa } from '../types/domain';

const ASSISTANT_MODELS = ['gemini-helium', 'gemini-4-hydrogen'] as const;
const MAX_TURNS_TO_SEND = 16;

interface IncomingChatMessage {
  rol: 'user' | 'assistant';
  texto: string;
}

const ASSISTANT_TOOLS = [
  {
    type: 'function' as const,
    name: 'navegar_modulo',
    description:
      'Navega al usuario a un módulo o sección de la app (ej. hoy, comercial, proyectos, presupuestos, agenda, carta_ruta, rutas, map, viaticos, catalogos, auditoria, configuracion; para técnico: hoy, rutas_tecnico, agenda_tecnico, viaticos_tecnico).',
    parameters: {
      type: 'object',
      properties: {
        modulo: {
          type: 'string',
          description: 'Identificador exacto de la pestaña destino.',
        },
        etiqueta: {
          type: 'string',
          description: 'Nombre legible en español del módulo destino.',
        },
      },
      required: ['modulo'],
    },
  },
  {
    type: 'function' as const,
    name: 'abrir_licitaciones_por_vencer',
    description:
      'Abre Comercial > Licitaciones filtrado por vencimientos próximos o una oportunidad específica.',
    parameters: {
      type: 'object',
      properties: {
        oportunidadId: {
          type: 'string',
          description: 'Opcional: ID exacto de la oportunidad o licitación.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'abrir_modal_viatico',
    description:
      'Abre el formulario/cámara para registrar un nuevo viático o escanear una factura con OCR.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'abrir_modal_proyecto',
    description:
      'Abre el asistente para crear un nuevo proyecto topográfico o agronómico (Admin/Coordinador).',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'abrir_modal_kmz',
    description:
      'Abre el modal para importar un archivo KMZ o KML de parcelas (Admin/Coordinador).',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'abrir_asistente_onboarding',
    description: 'Abre el asistente de puesta en marcha inicial (solo Admin).',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'cambiar_tema',
    description: 'Cambia el tema visual de la aplicación entre modo claro y oscuro.',
    parameters: {
      type: 'object',
      properties: {
        tema: {
          type: 'string',
          enum: ['light', 'dark', 'toggle'],
          description: 'Tema deseado: light (claro), dark (oscuro) o toggle (alternar).',
        },
      },
      required: ['tema'],
    },
  },
  {
    type: 'function' as const,
    name: 'marcar_alertas_leidas',
    description: 'Propone marcar todas las notificaciones activas del usuario como leídas.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'posponer_vencimiento',
    description:
      'Propone posponer un aviso de vencimiento de licitación o contrato por N días (1 a 14).',
    parameters: {
      type: 'object',
      properties: {
        claveDedupe: {
          type: 'string',
          description: 'Clave exacta del vencimiento obtenida del contexto en vivo.',
        },
        titulo: {
          type: 'string',
          description: 'Nombre legible de la licitación o contrato.',
        },
        dias: {
          type: 'number',
          description: 'Cantidad de días a posponer (entero entre 1 y 14).',
        },
      },
      required: ['claveDedupe', 'dias'],
    },
  },
  {
    type: 'function' as const,
    name: 'registrar_viatico_rapido',
    description:
      'Propone registrar un viático pendiente con monto, categoría, comercio y notas. Requiere confirmación del usuario antes de guardarse.',
    parameters: {
      type: 'object',
      properties: {
        comercio: {
          type: 'string',
          description: 'Nombre del establecimiento, estación o proveedor.',
        },
        categoria: {
          type: 'string',
          enum: ['Combustible', 'Dieta', 'Hospedaje', 'Peaje', 'Materiales', 'Otro'],
          description: 'Categoría del gasto.',
        },
        montoRD: {
          type: 'number',
          description: 'Monto total en pesos dominicanos (RD$).',
        },
        ncf: {
          type: 'string',
          description: 'Número de Comprobante Fiscal si el usuario lo indicó.',
        },
        notas: {
          type: 'string',
          description: 'Notas o descripción breve del gasto.',
        },
      },
      required: ['categoria', 'montoRD'],
    },
  },
  {
    type: 'function' as const,
    name: 'crear_cliente_rapido',
    description:
      'Propone crear un nuevo cliente y su contacto principal en Comercial (Admin/Coordinador). Requiere confirmación del usuario.',
    parameters: {
      type: 'object',
      properties: {
        nombreCliente: {
          type: 'string',
          description: 'Razón social o nombre comercial del cliente.',
        },
        rnc: {
          type: 'string',
          description: 'RNC o cédula opcional.',
        },
        nombreContacto: {
          type: 'string',
          description: 'Nombre completo del contacto principal.',
        },
        telefono: {
          type: 'string',
          description: 'Teléfono del contacto principal (opcional).',
        },
        correo: {
          type: 'string',
          description: 'Correo del contacto principal (opcional).',
        },
      },
      required: ['nombreCliente', 'nombreContacto'],
    },
  },
  {
    type: 'function' as const,
    name: 'crear_oportunidad_rapida',
    description:
      'Propone crear una nueva oportunidad o licitación en el pipeline comercial (Admin/Coordinador). Requiere confirmación del usuario.',
    parameters: {
      type: 'object',
      properties: {
        titulo: {
          type: 'string',
          description: 'Título de la oportunidad o proceso.',
        },
        nombreCliente: {
          type: 'string',
          description: 'Nombre del cliente existente o nuevo.',
        },
        tipo: {
          type: 'string',
          enum: ['publica', 'privada'],
          description: 'Tipo de proceso: publica o privada.',
        },
        valorEstimadoRD: {
          type: 'number',
          description: 'Valor estimado en pesos dominicanos (RD$).',
        },
        numeroProceso: {
          type: 'string',
          description: 'Código de licitación si aplica (ej. MOPC-CCC-LPN-2026-0099).',
        },
        fechaLimiteOfertas: {
          type: 'string',
          description: 'Fecha límite en formato YYYY-MM-DD si el usuario la mencionó.',
        },
        proximaAccion: {
          type: 'string',
          description: 'Próxima acción sugerida.',
        },
      },
      required: ['titulo', 'valorEstimadoRD'],
    },
  },
  {
    type: 'function' as const,
    name: 'simular_push_campo',
    description:
      'Simula una notificación push de inicio o cierre de ruta de campo (Admin/Coordinador).',
    parameters: {
      type: 'object',
      properties: {
        tipo: {
          type: 'string',
          enum: ['inicio_campo', 'cierre_campo'],
          description: 'Tipo de evento simulado.',
        },
      },
      required: ['tipo'],
    },
  },
];

function limpiarTexto(valor: unknown, maxLen: number): string {
  if (typeof valor !== 'string') return '';
  return valor.trim().slice(0, maxLen);
}

function esRolValido(valor: unknown): valor is RolEmpresa {
  return valor === 'admin' || valor === 'coordinador' || valor === 'tecnico';
}

function normalizarMensajes(raw: unknown): IncomingChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: IncomingChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rol = obj.rol === 'assistant' ? 'assistant' : obj.rol === 'user' ? 'user' : null;
    const texto = limpiarTexto(obj.texto, MAX_LONGITUD_TEXTO_CHAT);
    if (!rol || !texto) continue;
    out.push({ rol, texto });
  }
  return out.slice(-MAX_TURNS_TO_SEND);
}

function normalizarContexto(raw: unknown): ContextoAppAsistente | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rol: RolEmpresa = esRolValido(obj.rol) ? obj.rol : 'tecnico';
  const r = (obj.resumenOperativo && typeof obj.resumenOperativo === 'object'
    ? obj.resumenOperativo
    : {}) as Record<string, unknown>;
  const num = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? v : 0;

  const vencimientosRaw = Array.isArray(obj.vencimientosProximos)
    ? obj.vencimientosProximos.slice(0, 12)
    : [];
  const vencimientosProximos = vencimientosRaw
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object')
    .map((v) => ({
      claveDedupe: limpiarTexto(v.claveDedupe, 160),
      categoria: (v.categoria === 'licitacion' ||
      v.categoria === 'contrato_formalizacion' ||
      v.categoria === 'contrato_renta'
        ? v.categoria
        : 'licitacion') as 'licitacion' | 'contrato_formalizacion' | 'contrato_renta',
      urgencia: (v.urgencia === 'vencido' ||
      v.urgencia === 'critico' ||
      v.urgencia === 'proximo'
        ? v.urgencia
        : 'proximo') as 'vencido' | 'critico' | 'proximo',
      titulo: limpiarTexto(v.titulo, 160),
      referenciaCodigo: limpiarTexto(v.referenciaCodigo, 80),
      etiquetaPlazo: limpiarTexto(v.etiquetaPlazo, 60),
      fechaLimiteIso: limpiarTexto(v.fechaLimiteIso, 16),
      oportunidadId: limpiarTexto(v.oportunidadId, 80) || undefined,
    }))
    .filter((v) => v.titulo && v.claveDedupe);

  return {
    empresaNombre: limpiarTexto(obj.empresaNombre, 120) || 'Empresa',
    rol,
    usuarioNombre: limpiarTexto(obj.usuarioNombre, 120) || 'Usuario',
    moneda: limpiarTexto(obj.moneda, 10) || 'RD$',
    hoyIso: limpiarTexto(obj.hoyIso, 16) || new Date().toISOString().slice(0, 10),
    moduloActual: limpiarTexto(obj.moduloActual, 40) || 'hoy',
    resumenOperativo: {
      proyectosTotal: num(r.proyectosTotal),
      rutasTotal: num(r.rutasTotal),
      serviciosEnCampo: num(r.serviciosEnCampo),
      viaticosPendientes: num(r.viaticosPendientes),
      viaticosAprobadosTotalRD: num(r.viaticosAprobadosTotalRD),
      misionesEnCurso: num(r.misionesEnCurso),
      misionesPorAprobar: num(r.misionesPorAprobar),
      rentasActivas: num(r.rentasActivas),
      rentasVencidas: num(r.rentasVencidas),
      alertasNoLeidas: num(r.alertasNoLeidas),
      oportunidadesAbiertas: num(r.oportunidadesAbiertas),
      clientesTotal: num(r.clientesTotal),
    },
    vencimientosProximos,
  };
}

function construirSystemInstruction(ctx: ContextoAppAsistente): string {
  const rolLabel =
    ctx.rol === 'admin'
      ? 'Administrador'
      : ctx.rol === 'coordinador'
      ? 'Coordinador'
      : 'Técnico / Chofer';

  const vencTxt =
    ctx.vencimientosProximos.length > 0
      ? ctx.vencimientosProximos
          .map(
            (v) =>
              `- [${v.urgencia.toUpperCase()}] ${v.etiquetaPlazo}: ${v.titulo} (ref: ${v.referenciaCodigo}, límite: ${v.fechaLimiteIso}, claveDedupe: "${v.claveDedupe}"${v.oportunidadId ? `, oportunidadId: "${v.oportunidadId}"` : ''})`
          )
          .join('\n')
      : 'Sin vencimientos próximos registrados.';

  return `Eres el Asistente Operativo IA de SIRIUS (${ctx.empresaNombre}) en República Dominicana.
Responde SIEMPRE en español claro, directo, práctico y bien estructurado (listas cortas o pasos numerados cuando expliques cómo hacer un proceso).

Contexto en vivo del usuario:
- Usuario: ${ctx.usuarioNombre}
- Rol activo: ${rolLabel} (${ctx.rol})
- Fecha de hoy (AST): ${ctx.hoyIso}
- Módulo actual: ${ctx.moduloActual}
- Resumen operativo actual:
  - Proyectos: ${ctx.resumenOperativo.proyectosTotal} · Rutas: ${ctx.resumenOperativo.rutasTotal} · Servicios en campo: ${ctx.resumenOperativo.serviciosEnCampo}
  - Cartas de ruta en curso: ${ctx.resumenOperativo.misionesEnCurso} · Por aprobar: ${ctx.resumenOperativo.misionesPorAprobar}
  - Viáticos pendientes: ${ctx.resumenOperativo.viaticosPendientes} · Viáticos aprobados: ${ctx.moneda} ${ctx.resumenOperativo.viaticosAprobadosTotalRD.toLocaleString('es-DO')}
  - Rentas activas: ${ctx.resumenOperativo.rentasActivas} · Rentas vencidas: ${ctx.resumenOperativo.rentasVencidas}
  - Clientes: ${ctx.resumenOperativo.clientesTotal} · Oportunidades abiertas: ${ctx.resumenOperativo.oportunidadesAbiertas}
  - Alertas sin leer: ${ctx.resumenOperativo.alertasNoLeidas}

Vencimientos próximos de licitaciones y contratos:
${vencTxt}

${GUIA_CONOCIMIENTO_SIRIUS}

Reglas para usar herramientas (acciones):
1. Si el usuario pregunta "cómo hacer" algo, explícale los pasos claros y ofrece/llama la herramienta de navegación o apertura de modal si ayuda.
2. Si el usuario pide ejecutar un proceso (navegar, abrir modal, cambiar tema, registrar un viático, crear cliente, crear oportunidad/licitación, posponer vencimiento, marcar alertas leídas, simular push), LLAMA a la herramienta correspondiente.
3. Para acciones que crean o modifican registros (viáticos, clientes, oportunidades, posponer, marcar leídas), el sistema le mostrará al usuario una tarjeta de confirmación para aprobar antes de guardar. Explica brevemente que dejaste lista la propuesta para que la confirme.
4. Respeta estrictamente los permisos del rol "${ctx.rol}". Si el usuario pide algo fuera de su rol, indícalo con amabilidad.
5. No inventes datos que no estén en el contexto. Si no sabes un dato específico, dilo claramente.`.trim();
}

function construirAccionDesdeToolCall(
  callName: string,
  rawArgs: Record<string, unknown>,
  rol: RolEmpresa
): { accion?: AccionAsistentePropuesta; feedback: Record<string, unknown> } {
  const tipo = callName as TipoAccionAsistente;
  const check = esAccionPermitidaParaRol(tipo, rol, rawArgs);
  if (!check.permitida) {
    return {
      feedback: {
        status: 'denegada',
        motivo: check.motivo || 'Acción no permitida para el rol actual.',
      },
    };
  }

  const id = `act-${tipo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  switch (tipo) {
    case 'navegar_modulo': {
      const modulo = limpiarTexto(rawArgs.modulo, 40);
      const etiqueta = limpiarTexto(rawArgs.etiqueta, 60) || modulo;
      return {
        accion: {
          id,
          tipo,
          titulo: `Ir a ${etiqueta}`,
          resumen: `Abrir la sección "${etiqueta}".`,
          requiereConfirmacion: false,
          parametros: { modulo, etiqueta },
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista', modulo, etiqueta },
      };
    }

    case 'abrir_licitaciones_por_vencer': {
      const oportunidadId = limpiarTexto(rawArgs.oportunidadId, 80);
      return {
        accion: {
          id,
          tipo,
          titulo: oportunidadId ? 'Abrir licitación seleccionada' : 'Ver licitaciones por vencer',
          resumen: oportunidadId
            ? 'Abre el detalle de la licitación en Comercial.'
            : 'Abre Comercial > Licitaciones filtrado por vencimientos.',
          requiereConfirmacion: false,
          parametros: oportunidadId ? { oportunidadId } : {},
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista', oportunidadId },
      };
    }

    case 'abrir_modal_viatico':
      return {
        accion: {
          id,
          tipo,
          titulo: 'Abrir registro de viático',
          resumen: 'Abre la captura móvil/OCR de comprobantes.',
          requiereConfirmacion: false,
          parametros: {},
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista' },
      };

    case 'abrir_modal_proyecto':
      return {
        accion: {
          id,
          tipo,
          titulo: 'Abrir nuevo proyecto',
          resumen: 'Inicia el formulario para crear un proyecto.',
          requiereConfirmacion: false,
          parametros: {},
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista' },
      };

    case 'abrir_modal_kmz':
      return {
        accion: {
          id,
          tipo,
          titulo: 'Importar archivo KMZ / KML',
          resumen: 'Abre el importador de parcelas georreferenciadas.',
          requiereConfirmacion: false,
          parametros: {},
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista' },
      };

    case 'abrir_asistente_onboarding':
      return {
        accion: {
          id,
          tipo,
          titulo: 'Abrir asistente de configuración',
          resumen: 'Abre el asistente paso a paso de puesta en marcha.',
          requiereConfirmacion: false,
          parametros: {},
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista' },
      };

    case 'cambiar_tema': {
      const tema =
        rawArgs.tema === 'dark' || rawArgs.tema === 'light' ? rawArgs.tema : 'toggle';
      const label =
        tema === 'dark'
          ? 'Activar modo oscuro'
          : tema === 'light'
          ? 'Activar modo claro'
          : 'Alternar tema claro/oscuro';
      return {
        accion: {
          id,
          tipo,
          titulo: label,
          resumen: 'Actualiza el aspecto visual de la aplicación.',
          requiereConfirmacion: false,
          parametros: { tema },
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista', tema },
      };
    }

    case 'marcar_alertas_leidas':
      return {
        accion: {
          id,
          tipo,
          titulo: 'Marcar alertas como leídas',
          resumen: 'Marca todas las notificaciones operativas activas como leídas.',
          requiereConfirmacion: true,
          parametros: {},
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista_requiere_confirmacion' },
      };

    case 'posponer_vencimiento': {
      const claveDedupe = limpiarTexto(rawArgs.claveDedupe, 160);
      const titulo = limpiarTexto(rawArgs.titulo, 120) || 'Vencimiento';
      const diasNum = Math.max(1, Math.min(14, Math.round(Number(rawArgs.dias) || 1)));
      if (!claveDedupe) {
        return {
          feedback: { status: 'invalida', motivo: 'Falta claveDedupe del vencimiento.' },
        };
      }
      return {
        accion: {
          id,
          tipo,
          titulo: `Posponer aviso ${diasNum} día(s)`,
          resumen: `"${titulo}" se ocultará durante ${diasNum} día(s) y volverá a avisar automáticamente.`,
          requiereConfirmacion: true,
          parametros: { claveDedupe, titulo, dias: diasNum },
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista_requiere_confirmacion', claveDedupe, dias: diasNum },
      };
    }

    case 'registrar_viatico_rapido': {
      const categoria = sanitizarCategoriaViatico(rawArgs.categoria);
      const montoRD = Math.max(0, Number(rawArgs.montoRD) || 0);
      const comercio = limpiarTexto(rawArgs.comercio, 120) || `${categoria} (registro rápido)`;
      const ncf = limpiarTexto(rawArgs.ncf, 30);
      const notas = limpiarTexto(rawArgs.notas, 260) || 'Registrado mediante asistente IA.';
      if (montoRD <= 0 || montoRD > 5_000_000) {
        return {
          feedback: { status: 'invalida', motivo: 'El montoRD debe ser mayor a 0 y razonable.' },
        };
      }
      return {
        accion: {
          id,
          tipo,
          titulo: `Registrar viático · ${categoria}`,
          resumen: `${comercio} · RD$ ${montoRD.toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${ncf ? ` · NCF ${ncf}` : ''}`,
          requiereConfirmacion: true,
          parametros: { comercio, categoria, montoRD, ncf, notas },
          estado: 'pendiente',
        },
        feedback: {
          status: 'propuesta_lista_requiere_confirmacion',
          comercio,
          categoria,
          montoRD,
          ncf,
        },
      };
    }

    case 'crear_cliente_rapido': {
      const nombreCliente = limpiarTexto(rawArgs.nombreCliente, 140);
      const nombreContacto = limpiarTexto(rawArgs.nombreContacto, 120);
      const rnc = limpiarTexto(rawArgs.rnc, 30);
      const telefono = limpiarTexto(rawArgs.telefono, 40);
      const correo = limpiarTexto(rawArgs.correo, 120);
      if (!nombreCliente || !nombreContacto) {
        return {
          feedback: {
            status: 'invalida',
            motivo: 'Se requieren nombreCliente y nombreContacto.',
          },
        };
      }
      return {
        accion: {
          id,
          tipo,
          titulo: `Crear cliente: ${nombreCliente}`,
          resumen: `Contacto principal: ${nombreContacto}${telefono ? ` · ${telefono}` : ''}${rnc ? ` · RNC ${rnc}` : ''}`,
          requiereConfirmacion: true,
          parametros: { nombreCliente, nombreContacto, rnc, telefono, correo },
          estado: 'pendiente',
        },
        feedback: {
          status: 'propuesta_lista_requiere_confirmacion',
          nombreCliente,
          nombreContacto,
        },
      };
    }

    case 'crear_oportunidad_rapida': {
      const titulo = limpiarTexto(rawArgs.titulo, 160);
      const nombreCliente = limpiarTexto(rawArgs.nombreCliente, 140);
      const tipoOp = sanitizarTipoOportunidad(rawArgs.tipo);
      const valorEstimadoRD = Math.max(0, Number(rawArgs.valorEstimadoRD) || 0);
      const numeroProceso = limpiarTexto(rawArgs.numeroProceso, 80);
      const fechaLimiteOfertas = /^\d{4}-\d{2}-\d{2}$/.test(
        limpiarTexto(rawArgs.fechaLimiteOfertas, 16)
      )
        ? limpiarTexto(rawArgs.fechaLimiteOfertas, 16)
        : '';
      const proximaAccion =
        limpiarTexto(rawArgs.proximaAccion, 160) || 'Dar seguimiento inicial y preparar oferta';

      if (!titulo || valorEstimadoRD <= 0) {
        return {
          feedback: {
            status: 'invalida',
            motivo: 'Se requieren titulo y valorEstimadoRD mayor a 0.',
          },
        };
      }
      return {
        accion: {
          id,
          tipo,
          titulo: `Crear ${tipoOp === 'publica' ? 'licitación pública' : 'oportunidad privada'}`,
          resumen: `${titulo}${nombreCliente ? ` · ${nombreCliente}` : ''} · RD$ ${valorEstimadoRD.toLocaleString('es-DO')}${fechaLimiteOfertas ? ` · Límite ${fechaLimiteOfertas}` : ''}`,
          requiereConfirmacion: true,
          parametros: {
            titulo,
            nombreCliente,
            tipo: tipoOp,
            valorEstimadoRD,
            numeroProceso,
            fechaLimiteOfertas,
            proximaAccion,
          },
          estado: 'pendiente',
        },
        feedback: {
          status: 'propuesta_lista_requiere_confirmacion',
          titulo,
          tipo: tipoOp,
          valorEstimadoRD,
        },
      };
    }

    case 'simular_push_campo': {
      const tipoPush =
        rawArgs.tipo === 'cierre_campo' ? 'cierre_campo' : 'inicio_campo';
      return {
        accion: {
          id,
          tipo,
          titulo:
            tipoPush === 'inicio_campo'
              ? 'Simular inicio de ruta en campo'
              : 'Simular cierre de ruta en campo',
          resumen: 'Dispara un aviso push de prueba en el monitor de campo.',
          requiereConfirmacion: false,
          parametros: { tipo: tipoPush },
          estado: 'pendiente',
        },
        feedback: { status: 'propuesta_lista', tipo: tipoPush },
      };
    }

    default:
      return { feedback: { status: 'desconocida' } };
  }
}

export function formatearErrorAsistenteGemini(err: unknown): {
  status: number;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'La clave de API de Gemini no es válida o no tiene permisos. Revísala en Ajustes > Secrets.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Se alcanzó temporalmente el límite de solicitudes de IA. Espera unos segundos y vuelve a intentarlo.',
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      message:
        'El asistente de IA está con alta demanda en este momento. Intenta de nuevo en unos segundos.',
    };
  }
  return {
    status: 500,
    message: 'No se pudo obtener respuesta del asistente IA. Intenta nuevamente.',
  };
}

export async function procesarChatAsistente(params: {
  ai: GoogleGenAI | null;
  body: unknown;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const { ai, body } = params;
  if (!ai) {
    return {
      status: 503,
      body: {
        error:
          'El asistente de IA requiere una clave GEMINI_API_KEY configurada en Ajustes > Secrets.',
      },
    };
  }

  const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const mensajes = normalizarMensajes(payload.messages);
  const contexto = normalizarContexto(payload.appContext);

  if (mensajes.length === 0 || !contexto) {
    return {
      status: 400,
      body: { error: 'Se requiere al menos un mensaje válido y el contexto de la aplicación.' },
    };
  }

  const ultimoMensaje = mensajes[mensajes.length - 1];
  if (ultimoMensaje.rol !== 'user') {
    return {
      status: 400,
      body: { error: 'El último mensaje de la conversación debe ser del usuario.' },
    };
  }

  const systemInstruction = construirSystemInstruction(contexto);

  // Construir historial stateless para ai.interactions.create (store: false)
  const inputSteps = mensajes.map((m) =>
    m.rol === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.texto }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.texto }] }
  );

  let lastErr: unknown;

  for (const modelName of ASSISTANT_MODELS) {
    try {
      const turn1 = await ai.interactions.create({
        model: modelName,
        input: inputSteps,
        system_instruction: systemInstruction,
        tools: ASSISTANT_TOOLS,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const functionCalls = (turn1.steps ?? []).filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call'
      );

      if (functionCalls.length === 0) {
        return {
          status: 200,
          body: {
            ok: true,
            reply:
              turn1.output_text?.trim() ||
              'Listo. ¿Hay algún otro proceso en el que te pueda ayudar?',
            actions: [],
            modelUsed: modelName,
          },
        };
      }

      const actions: AccionAsistentePropuesta[] = [];
      const resultSteps = functionCalls.map((call) => {
        const rawArgs =
          call.arguments && typeof call.arguments === 'object'
            ? (call.arguments as Record<string, unknown>)
            : {};
        const built = construirAccionDesdeToolCall(call.name, rawArgs, contexto.rol);
        if (built.accion) actions.push(built.accion);
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(built.feedback),
        };
      });

      // Turno 2 stateless (store: false): reproducimos pasos del turno 1 + resultados
      const turn2 = await ai.interactions.create({
        model: modelName,
        input: [...inputSteps, ...(turn1.steps ?? []), ...resultSteps],
        system_instruction: systemInstruction,
        tools: ASSISTANT_TOOLS,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const replyFallback =
        actions.length > 0
          ? 'Preparé las acciones solicitadas abajo. Revísalas y haz clic para confirmar o ejecutar.'
          : 'No fue posible ejecutar esa acción con tu rol actual.';

      return {
        status: 200,
        body: {
          ok: true,
          reply: turn2.output_text?.trim() || replyFallback,
          actions,
          modelUsed: modelName,
        },
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      // Solo intentar modelo de respaldo si es 404/unavailable/503
      if (
        !msg.includes('not_found') &&
        !msg.includes('404') &&
        !msg.includes('503') &&
        !msg.includes('unavailable')
      ) {
        break;
      }
    }
  }

  const formatted = formatearErrorAsistenteGemini(lastErr);
  console.error('Assistant chat error:', lastErr instanceof Error ? lastErr.message : lastErr);
  return { status: formatted.status, body: { error: formatted.message } };
}
