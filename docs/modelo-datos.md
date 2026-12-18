# Modelo de Datos Comercial y CRM — SIRIUS (AIA Services)

Este documento describe el modelo de datos en TypeScript (`src/types/domain.ts`) y las reglas de negocio puras (`src/domain/crm.ts`, `src/domain/configuracion.ts`) para el pipeline comercial, licitaciones públicas/privadas y gestión multicontacto.

> **Alcance piloto**: SIRIUS opera actualmente en fase de prueba local-first (persistencia JSON en navegador + sincronización con `server.ts`), sin comercialización. Todos los valores normativos de plazos y documentos requeridos cargados inicialmente están marcados como **`EJEMPLO – PENDIENTE DE CONFIRMAR`** y deben validarse con un especialista en la **Ley 340-06** y normativa **DGCP** antes de uso productivo.

---

## 1. Entidades del Módulo Comercial

### 1.1 `Cliente` (entidad existente + respaldo de solo lectura)
- `id`: identificador único (`cli-...`).
- `empresaId`: empresa propietaria (`emp-aia`, etc.).
- `nombre`: razón social o propietario.
- `rnc`: RNC o cédula normalizada.
- `contacto`: **respaldo legacy de solo lectura**. Ningún componente nuevo escribe en este campo; en altas nuevas queda en `""` y se eliminará en una fase posterior.
- `telefono`, `email`: opcionales heredados.

### 1.2 `Contacto` (nueva, relación N:1 con `Cliente`)
Permite múltiples contactos por cada cliente sin perder trazabilidad de canal preferido.
- `id`: UUID v4 generado con `crypto.randomUUID()` (`generarIdUuid()`).
- `clienteId`: referencia al `Cliente`.
- `nombre`: nombre completo del contacto.
- `cargo`: puesto o rol dentro de la organización.
- `telefono`, `correo`, `whatsapp`: canales de comunicación (se exige al menos uno).
- `preferenciaContacto`: `'telefono' | 'correo' | 'whatsapp'`.
- `esPrincipal`: booleano que identifica al contacto principal del cliente.
- `version`, `updatedAt`: control de concurrencia optimista / LWW.

### 1.3 `Oportunidad` (nueva)
Representa una licitación pública o un proceso comercial privado dentro del pipeline.
- `id`, `empresaId`
- `clienteId`, `contactoId`
- `titulo`: descripción breve de la oportunidad.
- `tipo`: `'publica' | 'privada'` (`TipoOportunidad`).
- `etapa`: `EtapaOportunidad`:
  - `prospecto`
  - `contacto_inicial`
  - `visita_tecnica` *(opcional: puede saltarse con `saltarVisitaTecnica`)*
  - `licitacion_en_curso`
  - `cotizacion_enviada`
  - `negociacion`
  - `ganada` *(cierre positivo)*
  - `perdida` *(cierre negativo con motivo obligatorio)*
  - `desierta` *(cierre exclusivo de licitaciones con motivo obligatorio; término sujeto a validación DGCP)*
- `valorEstimadoRD`: monto estimado en `RD$`.
- `servicioCodigo`: código del catálogo de servicios vigente utilizado como base al generar proyecto.
- `responsableUsuarioId`: miembro del equipo asignado.
- `proximaAccion`, `fechaProximaAccion`: seguimiento planificado (`YYYY-MM-DD`).
- `cotizacionAprobada`: indica si existe cotización aprobada vinculada.
- `cotizacionFormalizadaEn`: fecha en que se formalizó cotización posterior (si ganó por contrato firmado).
- `motivoPerdida`: obligatorio cuando `etapa` es `'perdida'` o `'desierta'`.
- `excepcionSinCotizacionMotivo`: obligatorio cuando `admin` gana sin cotización aprobada usando contrato firmado; genera evento en `historial`.
- `proyectoId`: proyecto generado automáticamente al pasar a `'ganada'`.
- `datosLicitacion?`: `DatosLicitacion` (obligatorio cuando `tipo === 'publica'` o cuando `tipo === 'privada'` tiene proceso formal).
- `contratoFirmado?`: `ContratoFirmadoOportunidad`.
- `version`, `updatedAt`, `syncStatus`.

### 1.4 `DatosLicitacion`
- `entidadConvocante`: institución o empresa convocante.
- `numeroProceso`: código oficial del proceso (ej. `MOPC-CCC-LPN-2026-0014`).
- `fechaLimiteOfertas`: fecha límite de entrega (`YYYY-MM-DD`).
- `fechaAdjudicacion?`: fecha prevista o real de adjudicación.
- `tieneProcesoFormal`: habilita estructura de licitación también en procesos privados formales.
- `documentosRequeridos`: arreglo de `{ nombre: string; entregado: boolean }`.

### 1.5 `ContratoFirmadoOportunidad`
Requerido para poder ganar por excepción de `admin` cuando aún no hay cotización aprobada:
- `fechaFirma`: fecha de firma del contrato (`YYYY-MM-DD`).
- `documentoAdjunto`: referencia al archivo o código de contrato firmado.
- `plazoFormalizarCotizacionDias`: plazo máximo configurado para formalizar la cotización en el proyecto generado.

### 1.6 `ActividadComercial`
Historial cronológico de gestiones comerciales por oportunidad:
- `id`, `empresaId`, `oportunidadId`
- `tipo`: `'llamada' | 'visita' | 'correo' | 'mensaje' | 'reunion'`
- `fecha`: `YYYY-MM-DD` (AST)
- `resultado`: resumen concreto de la interacción.
- `autorUsuarioId`, `autorNombre?`

### 1.7 `ComercialConfigVersion` (en `ConfiguracionEmpresa.comercial`)
Configuración versionada por fecha de vigencia (`vigenciaDesde`), editable solo por `admin` y de lectura para `coordinador`:
- `version`, `vigenciaDesde`
- `plazoFormalizarCotizacionPorTipo`: `{ publica: number; privada: number }` *(valor inicial de ejemplo: `15` días — `EJEMPLO – PENDIENTE DE CONFIRMAR`)*.
- `documentosPorTipoLicitacion`: `{ publica: string[]; privada: string[] }` *(valores iniciales marcados `EJEMPLO – PENDIENTE DE CONFIRMAR`)*.
- `diasEstancamiento`: días sin movimiento para marcar oportunidad como estancada (por defecto `10`).
- `diasAntelacionRecordatorio`: días previos a `fechaLimiteOfertas` para alertar en **Hoy** y en pipeline (por defecto `7`).
- `recordatoriosCorreoHabilitados`: apagado (`false`) por defecto hasta conectar transporte SMTP/transaccional en servidor.

---

## 2. Reglas de Migración, Unificación e Importación

### 2.1 Migración de contactos — Opción A (idempotente)
- Al hidratar el repositorio (`hidratarDatabase` / `migrarContactoTextoAContacto`), cada `Cliente` que tenga texto en `Cliente.contacto` y **cero** registros en `contactos` para ese `clienteId` genera automáticamente un `Contacto` con `esPrincipal: true` y UUID v4.
- Si el cliente ya posee contactos registrados o `Cliente.contacto` está vacío, no crea duplicados.
- `Cliente.contacto` permanece como respaldo de solo lectura.

### 2.2 Creación unificada de clientes (`crearClienteConContactos`)
- Única puerta de entrada en `src/domain/crm.ts` invocada por:
  1. Modal de clientes en `ProyectosView` y `CatalogosView`.
  2. Alta inline en `NuevoProyectoModal` y `KmzImportModal` (vía `App.tsx`).
  3. Confirmación de importación Excel (`importarProyectosExcelConfirmado`) y CSV/Alta rápida en `ComercialPipelineView`.
- Valida `nombre`, `rnc`, nombre del contacto principal y al menos un medio (`telefono`, `correo` o `whatsapp`).

### 2.3 Importación Excel con vista previa (`Ajuste 2`)
1. Al seleccionar un archivo `.xlsx`/`.xls`/`.csv`, `previsualizarImportacionExcel` clasifica sin guardar nada en repositorio:
   - **Clientes nuevos** a crear.
   - **Clientes existentes coincidentes** (por RNC normalizado o nombre) para **asociar sin duplicar**.
   - **Filas con error** y su motivo explícito (nunca se importan).
   - **Filas omitidas** (códigos de contrato ya existentes o duplicados en archivo, más exclusiones manuales del usuario).
2. Solo al confirmar (`confirmarImportacionExcel`) se persisten los clientes nuevos y proyectos válidos no omitidos.

---

## 3. Aislamiento por Rol y Alertas

- **`tecnico`**: `proyectarSnapshotParaRol` excluye por completo `contactos`, `oportunidades`, `actividadesComerciales` y `configuracion.comercial`. La navegación de campo no incluye acceso al módulo comercial.
- **Vista pública del cliente (`/compartido/:token`)**: `proyectarVistaCliente` expone únicamente estado del proyecto/rutas autorizadas sin oportunidades, actividades ni contactos internos.
- **Alertas comerciales en `Hoy`**: siempre activas para `admin` y `coordinador` mediante `calcularAlertasComerciales`, reportando vencimientos próximos/vencidos de ofertas, documentos faltantes, oportunidades estancadas y contratos firmados cuyo plazo de formalización de cotización expiró.
- **Recordatorios por correo (`enviarRecordatorioCorreo`)**: exige interruptor habilitado, `preferenciaContacto === 'correo'` y correo válido; mientras no exista servidor de correo, retorna `{ enviado: false, motivo: 'Envío de correo no configurado' }`.
