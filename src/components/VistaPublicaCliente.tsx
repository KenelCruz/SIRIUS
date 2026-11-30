import React from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  FileText,
  Lock,
  MapPin,
  Phone,
  ShieldAlert,
} from 'lucide-react';
import {
  MENSAJE_ENLACE_NO_DISPONIBLE,
  formatearAvisoSoloLecturaCliente,
  type VistaClienteProyecto,
} from '../domain';
import { formatRD } from '../utils/geodesy';

interface VistaPublicaClienteProps {
  loading?: boolean;
  disponible: boolean;
  mensajeError?: string;
  vista?: VistaClienteProyecto;
}

export const VistaPublicaCliente: React.FC<VistaPublicaClienteProps> = ({
  loading = false,
  disponible,
  mensajeError,
  vista,
}) => {
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3 shadow-sm">
          <div className="mx-auto h-10 w-10 rounded-full border-2 border-[#0284C7] border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-[#0F2942]">Cargando información del proyecto...</p>
        </div>
      </div>
    );
  }

  if (!disponible || !vista) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-[#0F2942]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-[#0F2942]">
              {mensajeError || MENSAJE_ENLACE_NO_DISPONIBLE}
            </h1>
            <p className="text-xs text-[#475569] leading-relaxed">
              Solicita un nuevo enlace directamente a la empresa emisora si necesitas consultar esta información.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const esCotizacion = vista.alcance === 'cotizacion';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F2942] flex flex-col">
      {/* Encabezado limpio de la empresa emisora (sin menús internos) */}
      <header className="border-b border-slate-200 bg-[#0F2942] text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 border border-white/15">
              <Compass className="h-6 w-6 text-sky-300" />
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-lg font-bold tracking-tight text-white">
                {vista.empresa.nombre}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-sky-200 font-mono">
                <span>RNC {vista.empresa.rnc}</span>
                {vista.empresa.telefonoContacto && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3" />
                    {vista.empresa.telefonoContacto}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 self-start sm:self-auto rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-sky-100">
            <Lock className="h-3.5 w-3.5 text-sky-300 shrink-0" />
            <span>{esCotizacion ? 'Resumen de Cotización' : 'Estado de Avance'}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Tarjeta resumen del proyecto y cliente */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 space-y-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex flex-wrap items-center gap-2 text-xs font-mono text-[#0284C7] font-semibold">
                <span>{vista.proyecto.codigoContrato}</span>
                <span className="text-slate-300">·</span>
                <span className="text-[#475569]">Emitido {vista.fechaEmision}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F2942] leading-snug">
                {vista.proyecto.nombre}
              </h1>
            </div>
            <span className="inline-flex items-center self-start rounded-lg border border-sky-200 bg-sky-50 px-3 py-1 font-mono text-xs font-semibold text-[#0369A1] whitespace-nowrap">
              {vista.proyecto.estadoCliente}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#475569]">
                <Building2 className="h-3.5 w-3.5 text-[#0284C7]" />
                Cliente
              </div>
              <div className="text-sm font-bold text-[#0F2942]">{vista.cliente.nombre}</div>
              {vista.cliente.rnc && (
                <div className="font-mono text-[#475569]">RNC {vista.cliente.rnc}</div>
              )}
            </div>

            {esCotizacion ? (
              <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[#475569]">
                  <FileText className="h-3.5 w-3.5 text-[#0284C7]" />
                  Condiciones de pago
                </div>
                <div className="text-sm font-semibold text-[#0F2942]">
                  {vista.proyecto.condicionesPago || 'Según acuerdo contractual vigente'}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#475569]">Progreso general</span>
                  <span className="font-mono text-sm font-bold text-[#0F2942] tabular-nums">
                    {vista.progresoPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-all ${
                      vista.progresoPct >= 100 ? 'bg-[#15803D]' : 'bg-[#0284C7]'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, vista.progresoPct))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Alcance 1: Cotización */}
        {esCotizacion && (
          <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs">
            <div className="border-b border-slate-200/80 bg-[#F8FAFC] px-5 py-3.5 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F2942]">
                Servicios incluidos en cotización ({vista.servicios.length})
              </h2>
            </div>

            {vista.servicios.length === 0 ? (
              <div className="p-5 text-xs text-[#475569]">
                Resumen consolidado del contrato sin desglose individual registrado.
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {vista.servicios.map((srv, idx) => (
                    <div key={`${srv.nombre}-${idx}`} className="p-4 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-[#0F2942]">{srv.nombre}</span>
                      <span className="font-mono text-xs font-bold text-[#0F2942] tabular-nums shrink-0">
                        {formatRD(srv.cotizacionRD)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                        <th className="px-5 py-3">Concepto / Servicio</th>
                        <th className="px-5 py-3 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {vista.servicios.map((srv, idx) => (
                        <tr key={`${srv.nombre}-${idx}`}>
                          <td className="px-5 py-3 font-medium text-[#0F2942]">{srv.nombre}</td>
                          <td className="px-5 py-3 text-right font-mono font-semibold text-[#0F2942] tabular-nums">
                            {formatRD(srv.cotizacionRD)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="border-t border-slate-200 bg-[#F8FAFC] px-5 py-4 flex items-center justify-between gap-4">
              <span className="text-xs sm:text-sm font-bold text-[#0F2942]">
                Valor total cotizado
              </span>
              <span className="font-mono text-lg sm:text-xl font-bold text-[#0F2942] tabular-nums">
                {formatRD(vista.valorTotalRD)}
              </span>
            </div>
          </section>
        )}

        {/* Alcance 2: Avance de obra / campo (sin montos ni datos internos) */}
        {!esCotizacion && (
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs">
              <div className="border-b border-slate-200/80 bg-[#F8FAFC] px-5 py-3.5">
                <h2 className="text-sm font-bold text-[#0F2942]">
                  Servicios y fechas registradas ({vista.servicios.length})
                </h2>
              </div>

              {vista.servicios.length === 0 ? (
                <div className="p-5 text-xs text-[#475569]">
                  No hay servicios activos registrados en este momento.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {vista.servicios.map((srv, idx) => (
                    <div
                      key={`${srv.nombre}-${idx}`}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0F2942]">
                          <CheckCircle2 className="h-4 w-4 text-[#0284C7] shrink-0" />
                          <span>{srv.nombre}</span>
                        </div>
                        <div className="font-mono text-[11px] text-[#475569] pl-6">
                          {srv.fechaRealInicio ? `Inicio: ${srv.fechaRealInicio}` : 'Pendiente de inicio'}
                          {srv.fechaRealFin ? ` · Finalización: ${srv.fechaRealFin}` : ''}
                        </div>
                      </div>
                      <span className="inline-flex items-center self-start sm:self-auto rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#0F2942] whitespace-nowrap">
                        {srv.estadoCliente}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs">
              <div className="border-b border-slate-200/80 bg-[#F8FAFC] px-5 py-3.5">
                <h2 className="text-sm font-bold text-[#0F2942]">
                  Parcelas y frentes de trabajo ({vista.rutas.length})
                </h2>
              </div>

              {vista.rutas.length === 0 ? (
                <div className="p-5 text-xs text-[#475569]">
                  Sin parcelas activas registradas para este proyecto.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {vista.rutas.map((ruta, idx) => (
                    <div
                      key={`${ruta.codigoParcela}-${idx}`}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                        <MapPin className="h-4 w-4 text-[#0284C7] shrink-0 mt-0.5 sm:mt-0" />
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-[#0F2942]">
                            {ruta.codigoParcela}
                          </span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="font-semibold text-[#334155]">{ruta.nombre}</span>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#475569] pl-6 sm:pl-0 shrink-0">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        Prevista: {ruta.fechaPrevista}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 py-4 text-center text-xs text-[#475569]">
          {formatearAvisoSoloLecturaCliente(vista.empresa.nombre)}
        </div>
      </footer>
    </div>
  );
};
