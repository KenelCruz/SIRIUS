# SIRIUS: Sistema Integral de Recursos, Información, Operaciones y Análisis

Aplicación web progresiva (PWA) multi-empresa diseñada para empresas de agrimensura y topografía en República Dominicana (**empresa piloto: AIA Services**). Moneda en **RD$** y marcas de tiempo en zona **America/Santo_Domingo (AST)**. Fase de prueba, sin comercialización.

## Funcionalidades Principales

- **F1. Acceso y Multiempresa**: Inicio de sesión con selector de empresa y soporte offline usando la última sesión y datos locales en caché.
- **F2. Clientes Multicontacto y Proyectos**: Alta unificada (`crearClienteConContactos`) con múltiples contactos por cliente (`telefono`, `correo`, `whatsapp`, preferencia y contacto principal), proyectos iniciando en estado `cotizado`, presupuesto de viáticos y valor de contrato. Importación de proyectos desde Excel con **vista previa obligatoria** antes de confirmar (clientes nuevos, coincidencias existentes sin duplicar, errores con motivo y filas omitidas).
- **F3. Rutas desde KMZ / KML / GeoJSON**: Carga y parseo geodésico (UTM Zona 19N, áreas en $m^2$, hectáreas y tareas dominicanas, perímetro, centroide), autollenado y geocodificación OpenStreetMap, más visualización interactiva Leaflet y Diorama 3D.
- **F4, F7, F8. Servicios, Estados y Bitácora**: Servicios sumatorios por ruta con máquina de estados normalizada (`cotizado → aprobado → programado → en_campo → procesando → entregado → cobrado`), captura obligatoria de `montoCobradoRD` y `fechaPago` al cobrar, y bitácora con notas y evidencia fotográfica.
- **F5, F6. Asignaciones por Rango de Fechas y Conflictos**: Asignación de cuadrillas, vehículos y equipos GNSS sobre `[fechaInicio, fechaFin]` (bloqueo de fechas pasadas según fecha del dispositivo), expansión día por día en la agenda, bloqueos duros por mantenimiento, bloqueos con override auditado y advertencia espacial (< 120 m).
- **F9–F11. Viáticos, OCR y Reparto Exacto**: Captura móvil por foto OCR (Gemini), ruta GPS (OSRM / Haversine) o tarifa estándar; distribución exacta en `RD$` entre uno o varios proyectos o `sin_asignar`; aprobación o rechazo con motivo obligatorio; gráfica comparativa Presupuesto vs. Gasto Real.
- **F12. Pipeline Comercial (CRM) y Licitaciones**:
  - Tablero Kanban en desktop (arrastrar y soltar validado en dominio) y vista por etapas en móvil para `admin` y `coordinador` (completamente aislado de `tecnico` y de `/compartido/:token`).
  - Flujo de etapas: `Prospecto → Contacto inicial → Visita técnica (opcional) → Invitación o licitación en curso → Cotización enviada → Negociación → Ganada / Perdida / Desierta`.
  - Seguimiento de licitaciones (`entidadConvocante`, `numeroProceso`, `fechaLimiteOfertas`, `documentosRequeridos`), alta rápida con sugerencias y parser `"Pegar firma o correo"`, importación CSV de contactos con vista previa y registro de actividades.
  - Generación automática de `Proyecto` y presupuesto al ganar una oportunidad.
  - Sección **Alertas comerciales** siempre activa en `Inicio (Hoy)` para vencimientos de licitación, documentos faltantes, oportunidades estancadas y formalizaciones de cotización vencidas.
- **F15–F16. Sincronización LWW y Auditoría**: Cola offline (`pending`, `needs_ocr`) sincronizada contra Express (`server.ts`) con reconciliación Last-Write-Wins por `version` y `updatedAt`, y bitácora filtrable de eventos y excepciones.
- **T1–T10. Experiencia Móvil del Técnico (`rol === 'tecnico'`)**: Aislamiento estricto por proyección de tipos (`proyectarSnapshotParaRol` → `SnapshotTecnico`) sin acceso a CRM, presupuestos, montos contractuales ni auditoría.

## Validaciones Legales y Operativas Pendientes (Fase Piloto)

Antes de operar con licitaciones reales en producción, un **especialista en compras públicas (Ley 340-06 y normativa DGCP)** debe revisar y validar en **Configuración → Comercial** los valores cargados como **`EJEMPLO – PENDIENTE DE CONFIRMAR`**:

1. **Plazo de formalización tras firma de contrato**: fijado inicialmente en `15` días como ejemplo tanto para oportunidades públicas como privadas.
2. **Lista de documentos requeridos por tipo de licitación**: plantilla inicial de ejemplo para licitaciones públicas y privadas formales.
3. **Uso y alcance del cierre `"Desierta"`**: confirmar criterio legal de declaración desierta vs. cancelada/no adjudicada según la Ley 340-06 y pliegos de la DGCP.
4. **Días sin movimiento (estancamiento = 10 días) y antelación de alertas (7 días)**: calibrar según tiempos internos de AIA Services.

## Configuración Necesaria para Envío Real de Correos

- Los recordatorios por correo desde el módulo comercial tienen el interruptor **apagado por defecto** en **Configuración → Comercial** (`recordatoriosCorreoHabilitados = false`).
- Mientras no exista un servicio de envío conectado en servidor, `enviarRecordatorioCorreo` valida preferencia y dirección del contacto y responde `"Envío de correo no configurado"` sin realizar envíos reales.
- Para habilitar envíos reales en producción se requerirá:
  1. Configurar un endpoint en servidor (`POST /api/comercial/recordatorios`) autenticado por sesión y rol (`admin` / `coordinador`).
  2. Proveer credenciales SMTP o proveedor transaccional (p. ej. `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) mediante variables de entorno del servidor (nunca en código ni navegador).
  3. Registrar cada envío y error en el historial de actividades y auditoría.

## Roles y Cuentas Demo

Las cuentas piloto de acceso rápido y el banner `"Datos de demostración, no son reales"` se muestran cuando `import.meta.env.DEV` está activo o `VITE_ENABLE_DEMO=true`. Contraseña demo: `demo123`.

| Correo | Rol | Alcance |
| --- | --- | --- |
| `admin@aiaservices.do` | `admin` / `coordinador` | Acceso total en **AIA Services** (incluye empresa, usuarios, configuración comercial y excepciones al ganar por contrato firmado) + Coordinador en **Geodesia Caribe SRL** |
| `coordinador@aiaservices.do` | `coordinador` | Gestiona clientes, contactos, pipeline comercial, licitaciones, proyectos, rutas, cuadrillas, viáticos y auditoría; lectura de Configuración Comercial |
| `carlos@aiaservices.do` | `tecnico` | Ve únicamente sus rutas/servicios asignados, registra inicio/cierre de campo, bitácora y viáticos propios |
| `laura@aiaservices.do` | `tecnico` | Brigada Cibao Sur (Santiago) |

## Arquitectura y Notas Técnicas

- `src/types/domain.ts`: Modelo normalizado multi-empresa (incluye `Contacto`, `Oportunidad`, `ActividadComercial`, `ComercialConfigVersion`) y tipo proyectado `SnapshotTecnico`.
- `src/domain/`: Reglas de negocio puras (`crm.ts`, `permisos.ts`, `configuracion.ts`, `estados.ts`, `conflictos.ts`, `presupuesto.ts`, `alertas.ts`, `tecnico.ts`).
- `docs/modelo-datos.md`: Especificación detallada del modelo comercial, migración Opción A de contactos, unificación de alta de clientes y vista previa de Excel.
- `src/data/` y `src/hooks/useOperacionEmpresa.ts`: Las vistas consumen estado y acciones exclusivamente a través del hook `useOperacionEmpresa` sobre `RepositorioOperacion`.
- `server.ts`: Servidor Express + Vite con autenticación por sesión (`x-session-token`), persistencia aislada por `empresaId` en `.data/geomatrix-saas-store.json` y endpoint OCR `/api/expenses/analyze-receipt`.
- **Vista pública para el cliente (`/compartido/:token`)**: Funciona mediante `ResolutorEnlaceCompartido` (`src/data/ResolutorEnlace.ts`) sin exponer oportunidades ni contactos internos.

## Análisis Satelital NDVI (Google Earth Engine)

La aplicación permite calcular el índice de vegetación **NDVI** sobre `COPERNICUS/S2_SR_HARMONIZED` exclusivamente desde el servidor (`POST /api/satelite/ndvi`). Define `EE_PROJECT_ID` y `EE_SERVICE_ACCOUNT_FILE` fuera del repositorio (ver `.env.example`).

> Esta cuenta de Google Earth Engine está registrada como uso no comercial. No la uses con datos de clientes ni para servicios cobrados.

## Comandos

```bash
npm install
npm test        # Pruebas unitarias de dominio (Vitest)
npm run lint    # Verificación TypeScript (tsc --noEmit)
npm run build   # Build de producción Vite
npm run dev     # Servidor Express + Vite en puerto 3000
```
