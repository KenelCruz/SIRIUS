import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  DollarSign,
  FolderPlus,
  MapPin,
  RefreshCw,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import {
  obtenerContactoPrincipalCliente,
  type CrearClienteConContactosInput,
} from '../domain';
import type { Cliente, Contacto, Proyecto } from '../types/domain';
import { formatRD } from '../utils/geodesy';
import {
  coincideBusquedaFlexible,
  limpiarTextoMontoInput,
  normalizarCodigoContrato,
  normalizarRncFlexible,
  parseMontoFlexible,
} from '../utils/postel';

export type AccionPostCreacionProyecto = 'abrir_proyecto' | 'importar_kmz';

interface NuevoProyectoModalProps {
  isOpen: boolean;
  onClose: () => void;
  clientes: Cliente[];
  contactos?: Contacto[];
  proyectosExistentes: Proyecto[];
  moneda?: string;
  onCrearClienteConContactos: (
    datos: Omit<CrearClienteConContactosInput, 'empresaId'>
  ) => Promise<{ cliente: Cliente; contactos: Contacto[]; contactoPrincipal: Contacto }>;
  onCrearProyecto: (
    datos: Omit<
      Proyecto,
      'id' | 'empresaId' | 'estado' | 'fechaCreacion' | 'version' | 'updatedAt' | 'syncStatus'
    >
  ) => Promise<Proyecto | void>;
  onProyectoCreado?: (proyecto: Proyecto, accion: AccionPostCreacionProyecto) => void;
}

type PasoCreacion = 1 | 2 | 3;

function sugerirCodigoContrato(proyectos: Proyecto[]): string {
  const year = new Date().getFullYear();
  const prefijo = `PRY-${year}-`;
  let maxSeq = 0;
  for (const p of proyectos) {
    const m = p.codigoContrato.match(new RegExp(`^PRY-${year}-(\\d+)$`, 'i'));
    if (m) {
      maxSeq = Math.max(maxSeq, Number(m[1]) || 0);
    }
  }
  const siguiente = String(maxSeq + 1).padStart(3, '0');
  const candidato = `${prefijo}${siguiente}`;
  const existe = proyectos.some((p) => p.codigoContrato.toLowerCase() === candidato.toLowerCase());
  if (!existe) return candidato;
  return `${prefijo}${String(Math.floor(100 + Math.random() * 899))}`;
}

export const NuevoProyectoModal: React.FC<NuevoProyectoModalProps> = ({
  isOpen,
  onClose,
  clientes,
  contactos = [],
  proyectosExistentes,
  moneda = 'RD$',
  onCrearClienteConContactos,
  onCrearProyecto,
  onProyectoCreado,
}) => {
  const [paso, setPaso] = useState<PasoCreacion>(1);
  const [modoCliente, setModoCliente] = useState<'existente' | 'nuevo'>(
    clientes.length > 0 ? 'existente' : 'nuevo'
  );
  const [clienteSearch, setClienteSearch] = useState('');
  const [clienteId, setClienteId] = useState(clientes[0]?.id || '');

  // Campos de nuevo cliente inline (Contacto principal estructurado)
  const [cliNombre, setCliNombre] = useState('');
  const [cliRnc, setCliRnc] = useState('');
  const [cliContacto, setCliContacto] = useState('');
  const [cliCargo, setCliCargo] = useState('Contacto principal');
  const [cliTelefono, setCliTelefono] = useState('');
  const [cliCorreo, setCliCorreo] = useState('');
  const [cliWhatsapp, setCliWhatsapp] = useState('');

  // Identidad del proyecto
  const [nombreProyecto, setNombreProyecto] = useState('');
  const [codigoContrato, setCodigoContrato] = useState('');

  // Economía y alcance
  const [valorContrato, setValorContrato] = useState('150000');
  const [presupuestoViaticos, setPresupuestoViaticos] = useState('20000');
  const [notas, setNotas] = useState('');

  // Paso 3: siguiente acción
  const [accionPost, setAccionPost] = useState<AccionPostCreacionProyecto>('abrir_proyecto');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPaso(1);
    setModoCliente(clientes.length > 0 ? 'existente' : 'nuevo');
    setClienteSearch('');
    setClienteId(clientes[0]?.id || '');
    setCliNombre('');
    setCliRnc('');
    setCliContacto('');
    setCliCargo('Contacto principal');
    setCliTelefono('');
    setCliCorreo('');
    setCliWhatsapp('');
    setNombreProyecto('');
    setCodigoContrato(sugerirCodigoContrato(proyectosExistentes));
    setValorContrato('150000');
    setPresupuestoViaticos('20000');
    setNotas('');
    setAccionPost('abrir_proyecto');
    setErrorMsg(null);
    setIsSaving(false);
  }, [isOpen, clientes, proyectosExistentes]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  const clientesFiltrados = useMemo(() => {
    if (!clienteSearch.trim()) return clientes;
    return clientes.filter((c) => {
      const principal = obtenerContactoPrincipalCliente(c, contactos);
      return (
        coincideBusquedaFlexible(c.nombre, clienteSearch) ||
        coincideBusquedaFlexible(c.rnc, clienteSearch) ||
        coincideBusquedaFlexible(principal.nombre, clienteSearch)
      );
    });
  }, [clientes, contactos, clienteSearch]);

  const clienteSeleccionado = useMemo(
    () => clientes.find((c) => c.id === clienteId),
    [clientes, clienteId]
  );

  const contactoPrincipalSeleccionado = useMemo(
    () =>
      clienteSeleccionado
        ? obtenerContactoPrincipalCliente(clienteSeleccionado, contactos)
        : null,
    [clienteSeleccionado, contactos]
  );

  const codigoNormalizado = normalizarCodigoContrato(codigoContrato);

  const codigoDuplicado = useMemo(() => {
    const clean = codigoNormalizado.toLowerCase();
    if (!clean) return false;
    return proyectosExistentes.some((p) => p.codigoContrato.trim().toLowerCase() === clean);
  }, [codigoNormalizado, proyectosExistentes]);

  const valorNum = parseMontoFlexible(valorContrato);
  const viaticosNum = parseMontoFlexible(presupuestoViaticos);
  const margenEstimado = valorNum - viaticosNum;
  const pctViaticos = valorNum > 0 ? Math.round((viaticosNum / valorNum) * 100) : 0;

  const clienteResumenNombre =
    modoCliente === 'existente'
      ? clienteSeleccionado?.nombre || 'Sin cliente seleccionado'
      : cliNombre.trim() || 'Nuevo cliente por definir';
  const clienteResumenRnc =
    modoCliente === 'existente'
      ? clienteSeleccionado?.rnc || '—'
      : normalizarRncFlexible(cliRnc) || 'Por definir';

  const validarPaso1 = (): string | null => {
    if (modoCliente === 'existente') {
      if (!clienteId) return 'Selecciona un cliente existente o cambia a «Nuevo cliente».';
    } else {
      if (!cliNombre.trim()) return 'Ingresa la razón social o nombre del cliente.';
      if (!normalizarRncFlexible(cliRnc)) return 'Ingresa el RNC o cédula del cliente.';
      if (!cliContacto.trim()) return 'Ingresa el nombre del contacto principal del cliente.';
      if (!cliTelefono.trim() && !cliCorreo.trim() && !cliWhatsapp.trim()) {
        return 'Ingresa al menos un medio de contacto (teléfono, correo o WhatsApp).';
      }
    }
    if (nombreProyecto.trim().length < 3) {
      return 'El nombre del proyecto debe tener al menos 3 caracteres.';
    }
    if (!codigoNormalizado) {
      return 'El código de contrato es obligatorio.';
    }
    if (codigoDuplicado) {
      return `El código «${codigoNormalizado}» ya pertenece a otro proyecto activo.`;
    }
    return null;
  };

  const validarPaso2 = (): string | null => {
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      return 'Indica un valor de contrato mayor a 0.';
    }
    if (!Number.isFinite(viaticosNum) || viaticosNum < 0) {
      return 'El presupuesto de viáticos debe ser 0 o mayor.';
    }
    return null;
  };

  const irAPaso = (destino: PasoCreacion) => {
    setErrorMsg(null);
    if (destino > 1) {
      const err1 = validarPaso1();
      if (err1) {
        setErrorMsg(err1);
        setPaso(1);
        return;
      }
    }
    if (destino > 2) {
      const err2 = validarPaso2();
      if (err2) {
        setErrorMsg(err2);
        setPaso(2);
        return;
      }
    }
    setPaso(destino);
  };

  const handleConfirmarCreacion = async () => {
    setErrorMsg(null);
    const err1 = validarPaso1();
    if (err1) {
      setPaso(1);
      setErrorMsg(err1);
      return;
    }
    const err2 = validarPaso2();
    if (err2) {
      setPaso(2);
      setErrorMsg(err2);
      return;
    }

    setIsSaving(true);
    try {
      let clienteFinalId = clienteId;
      if (modoCliente === 'nuevo') {
        const resCli = await onCrearClienteConContactos({
          nombre: cliNombre.trim(),
          rnc: normalizarRncFlexible(cliRnc),
          contactos: [
            {
              nombre: cliContacto.trim(),
              cargo: cliCargo.trim() || 'Contacto principal',
              telefono: cliTelefono.trim() || undefined,
              correo: cliCorreo.trim() || undefined,
              whatsapp: cliWhatsapp.trim() || undefined,
              esPrincipal: true,
            },
          ],
        });
        clienteFinalId = resCli.cliente.id;
      }

      if (!clienteFinalId) {
        throw new Error('No se pudo resolver el identificador del cliente.');
      }

      const proyectoCreado = await onCrearProyecto({
        clienteId: clienteFinalId,
        nombre: nombreProyecto.trim(),
        codigoContrato: codigoNormalizado,
        presupuestoViaticosRD: viaticosNum,
        valorContratoRD: valorNum,
        notas: notas.trim() || undefined,
      });

      onClose();
      if (proyectoCreado && 'id' in proyectoCreado && onProyectoCreado) {
        onProyectoCreado(proyectoCreado, accionPost);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo crear el proyecto.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const pasosMeta: Array<{ num: PasoCreacion; titulo: string; sub: string }> = [
    { num: 1, titulo: '01. Cliente e identidad', sub: 'Titular y contrato' },
    { num: 2, titulo: '02. Economía y alcance', sub: 'Contrato y viáticos' },
    { num: 3, titulo: '03. Confirmación', sub: 'Revisión y arranque' },
  ];

  const paso1Completo = !validarPaso1();
  const paso2Completo = !validarPaso2();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#091A2C]/70 backdrop-blur-[2px] sm:p-4 sirius-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-nuevo-proyecto-modal"
    >
      <div className="w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl max-h-[94dvh] flex flex-col overflow-hidden sirius-modal-arc">
        {/* Encabezado contrastado de alto foco */}
        <div className="bg-[#0F2942] text-white px-4 py-3.5 sm:px-6 sm:py-4 shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-sky-300">
                Alta guiada de proyecto · Paso {paso} de 3
              </div>
              <h2
                id="titulo-nuevo-proyecto-modal"
                className="mt-0.5 text-base sm:text-lg font-bold tracking-tight text-white text-balance truncate"
              >
                {nombreProyecto.trim() || 'Nuevo proyecto topográfico'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar asistente de proyecto"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-200 hover:bg-white/15 hover:text-white transition-colors shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Barra de pasos interactiva con estados diferenciados */}
          <div className="mt-3.5 grid grid-cols-3 gap-2">
            {pasosMeta.map((item) => {
              const activo = paso === item.num;
              const completado =
                (item.num === 1 && paso > 1 && paso1Completo) ||
                (item.num === 2 && paso > 2 && paso2Completo);
              return (
                <button
                  key={item.num}
                  type="button"
                  onClick={() => irAPaso(item.num)}
                  className={`rounded-xl px-2.5 py-2 text-left transition-colors border min-h-[44px] ${
                    activo
                      ? 'bg-white text-[#0F2942] border-white shadow-sm'
                      : completado
                      ? 'bg-white/10 text-white border-sky-400/40 hover:bg-white/15'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-bold truncate">
                    <span className="truncate">{item.titulo}</span>
                    {completado && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" />}
                  </div>
                  <div
                    className={`hidden sm:block text-[10px] truncate mt-0.5 ${
                      activo ? 'text-[#475569]' : 'text-slate-300'
                    }`}
                  >
                    {item.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Cuerpo dividido: Lienzo de formulario + Riel de resumen contextual */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Lienzo principal */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-white">
            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900 sirius-shake-feedback"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
                <span>{errorMsg}</span>
              </div>
            )}

            {paso === 1 && (
              <div key="paso-1" className="space-y-5 sirius-step-pose">
                {/* Bloque A: Cliente */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F2942]">Cliente titular</h3>
                      <p className="text-xs text-[#475569]">
                        Elige un cliente registrado o créalo sin salir de este flujo.
                      </p>
                    </div>
                    <div className="inline-flex rounded-xl bg-[#F1F5F9] p-1 border border-slate-200">
                      <button
                        type="button"
                        disabled={clientes.length === 0}
                        onClick={() => {
                          setErrorMsg(null);
                          setModoCliente('existente');
                        }}
                        className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] disabled:opacity-40 ${
                          modoCliente === 'existente'
                            ? 'bg-white text-[#0F2942] shadow-sm'
                            : 'text-[#475569] hover:text-[#0F2942]'
                        }`}
                      >
                        Existente ({clientes.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setModoCliente('nuevo');
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                          modoCliente === 'nuevo'
                            ? 'bg-white text-[#0F2942] shadow-sm'
                            : 'text-[#475569] hover:text-[#0F2942]'
                        }`}
                      >
                        <UserPlus className="h-3.5 w-3.5 text-[#0284C7]" />
                        Nuevo cliente
                      </button>
                    </div>
                  </div>

                  {modoCliente === 'existente' ? (
                    <div className="space-y-2.5">
                      {clientes.length > 4 && (
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="text"
                            value={clienteSearch}
                            onChange={(e) => setClienteSearch(e.target.value)}
                            placeholder="Filtrar cliente por nombre, RNC o contacto..."
                            className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] pl-9 pr-3 py-2 text-xs text-[#0F2942] min-h-[42px] focus:bg-white focus:border-[#0284C7] focus:outline-none"
                          />
                        </div>
                      )}
                      <select
                        value={clienteId}
                        onChange={(e) => setClienteId(e.target.value)}
                        aria-label="Seleccionar cliente"
                        className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-2.5 text-xs font-medium text-[#0F2942] min-h-[44px] focus:bg-white focus:border-[#0284C7] focus:outline-none"
                      >
                        {clientesFiltrados.length === 0 ? (
                          <option value="">Sin coincidencias para "{clienteSearch}"</option>
                        ) : (
                          clientesFiltrados.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre} · {c.rnc}
                            </option>
                          ))
                        )}
                      </select>

                      {clienteSeleccionado && contactoPrincipalSeleccionado && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569] px-1">
                          <span className="font-semibold text-[#0F2942]">
                            Contacto: {contactoPrincipalSeleccionado.nombre}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">RNC {clienteSeleccionado.rnc}</span>
                          {(contactoPrincipalSeleccionado.telefono ||
                            contactoPrincipalSeleccionado.correo ||
                            contactoPrincipalSeleccionado.whatsapp) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">
                                {contactoPrincipalSeleccionado.telefono ||
                                  contactoPrincipalSeleccionado.whatsapp ||
                                  contactoPrincipalSeleccionado.correo}
                              </span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#0F2942] mb-1">
                          Razón social o propietario
                        </label>
                        <input
                          type="text"
                          value={cliNombre}
                          onChange={(e) => setCliNombre(e.target.value)}
                          placeholder="Ej. Inversiones del Este SRL"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F2942] mb-1">
                          RNC o Cédula
                        </label>
                        <input
                          type="text"
                          value={cliRnc}
                          onChange={(e) => setCliRnc(e.target.value)}
                          placeholder="1-31-48290-1"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F2942] mb-1">
                          Contacto principal
                        </label>
                        <input
                          type="text"
                          value={cliContacto}
                          onChange={(e) => setCliContacto(e.target.value)}
                          placeholder="Nombre del representante"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F2942] mb-1">
                          Cargo
                        </label>
                        <input
                          type="text"
                          value={cliCargo}
                          onChange={(e) => setCliCargo(e.target.value)}
                          placeholder="Ej. Director de Ingeniería"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F2942] mb-1">
                          Teléfono
                        </label>
                        <input
                          type="tel"
                          value={cliTelefono}
                          onChange={(e) => setCliTelefono(e.target.value)}
                          placeholder="809-555-0190"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F2942] mb-1">
                          Correo electrónico
                        </label>
                        <input
                          type="email"
                          value={cliCorreo}
                          onChange={(e) => setCliCorreo(e.target.value)}
                          placeholder="contacto@empresa.do"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F2942] mb-1">
                          WhatsApp
                        </label>
                        <input
                          type="tel"
                          value={cliWhatsapp}
                          onChange={(e) => setCliWhatsapp(e.target.value)}
                          placeholder="809-555-0190"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#0F2942] min-h-[42px] focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </section>

                {/* Divisor sutil y Bloque B: Identidad del proyecto */}
                <section className="border-t border-slate-200 pt-5 space-y-3.5">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2942]">Identidad del proyecto</h3>
                    <p className="text-xs text-[#475569]">
                      Nombre descriptivo y código único para seguimiento en campo y auditoría.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0F2942] mb-1.5">
                      Nombre del proyecto
                    </label>
                    <input
                      type="text"
                      value={nombreProyecto}
                      onChange={(e) => setNombreProyecto(e.target.value)}
                      placeholder="Ej. Saneamiento y Deslinde Parcela 44 — Bávaro"
                      className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-medium text-[#0F2942] min-h-[44px] focus:bg-white focus:border-[#0284C7] focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-semibold text-[#0F2942]">
                        Código de contrato
                      </label>
                      <button
                        type="button"
                        onClick={() => setCodigoContrato(sugerirCodigoContrato(proyectosExistentes))}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-[#0284C7] hover:bg-sky-50 transition-colors"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Sugerir código libre
                      </button>
                    </div>
                    <input
                      type="text"
                      value={codigoContrato}
                      onChange={(e) => setCodigoContrato(e.target.value)}
                      onBlur={() => {
                        if (codigoContrato.trim()) {
                          setCodigoContrato(normalizarCodigoContrato(codigoContrato));
                        }
                      }}
                      placeholder="PRY-2026-001"
                      className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-xs font-semibold min-h-[44px] focus:bg-white focus:outline-none ${
                        codigoDuplicado
                          ? 'border-rose-400 bg-rose-50 text-rose-900 focus:border-[#DC2626]'
                          : 'border-slate-300 bg-[#F8FAFC] text-[#0F2942] focus:border-[#0284C7]'
                      }`}
                    />
                    {codigoDuplicado && (
                      <p className="mt-1 text-[11px] font-medium text-[#DC2626]">
                        Este código ya existe. Usa «Sugerir código libre» o escribe uno distinto.
                      </p>
                    )}
                  </div>
                </section>
              </div>
            )}

            {paso === 2 && (
              <div key="paso-2" className="space-y-5 sirius-step-pose">
                <section className="space-y-3.5">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2942]">Estructura financiera</h3>
                    <p className="text-xs text-[#475569]">
                      Define el monto total contratado y el tope operativo autorizado para viáticos. Acepta comas o prefijos de moneda.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#0F2942] mb-1.5">
                        Valor del contrato ({moneda})
                      </label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-[#475569]">
                          {moneda}
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={valorContrato}
                          onChange={(e) => setValorContrato(limpiarTextoMontoInput(e.target.value))}
                          placeholder="150000"
                          className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] pl-11 pr-3 py-2.5 font-mono text-sm font-bold text-[#0F2942] tabular-nums min-h-[44px] focus:bg-white focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[#475569] tabular-nums">
                        {formatRD(valorNum, moneda)}
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#0F2942] mb-1.5">
                        Tope de viáticos ({moneda})
                      </label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-[#475569]">
                          {moneda}
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={presupuestoViaticos}
                          onChange={(e) =>
                            setPresupuestoViaticos(limpiarTextoMontoInput(e.target.value))
                          }
                          placeholder="20000"
                          className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] pl-11 pr-3 py-2.5 font-mono text-sm font-bold text-[#0F2942] tabular-nums min-h-[44px] focus:bg-white focus:border-[#0284C7] focus:outline-none"
                        />
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="text-[11px] text-[#475569]">Sugerido:</span>
                        {[10, 15, 20].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() =>
                              setPresupuestoViaticos(String(Math.round((valorNum * pct) / 100)))
                            }
                            className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 min-h-[36px] font-mono text-xs font-semibold text-[#0F2942] hover:bg-sky-50 hover:border-[#0284C7] transition-colors"
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Lectura inmediata de coherencia económica */}
                  <div
                    className={`rounded-xl border px-4 py-3 grid grid-cols-2 gap-3 text-xs ${
                      viaticosNum > valorNum && valorNum > 0
                        ? 'border-rose-300 bg-rose-50 text-rose-950'
                        : pctViaticos > 35
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-slate-200 bg-[#F8FAFC] text-[#0F2942]'
                    }`}
                  >
                    <div>
                      <div className="text-[11px] text-[#475569]">Margen operativo estimado</div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                        {formatRD(margenEstimado, moneda)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#475569]">Proporción de viáticos</div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                        {pctViaticos}% del contrato
                      </div>
                    </div>
                    {viaticosNum > valorNum && valorNum > 0 && (
                      <div className="col-span-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#DC2626]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        El tope de viáticos supera el valor total del contrato.
                      </div>
                    )}
                    {viaticosNum <= valorNum && pctViaticos > 35 && (
                      <div className="col-span-2 flex items-center gap-1.5 text-[11px] font-medium text-[#B45309]">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Proporción de viáticos superior al 35%; verifica la rentabilidad esperada.
                      </div>
                    )}
                  </div>
                </section>

                <section className="border-t border-slate-200 pt-5 space-y-2">
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    Notas técnicas y alcance (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                    placeholder="Ej. Levantamiento RTK con 2 brigadas, entrega de plano definitivo visado ante Jurisdicción Inmobiliaria."
                    className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#0F2942] focus:bg-white focus:border-[#0284C7] focus:outline-none"
                  />
                </section>
              </div>
            )}

            {paso === 3 && (
              <div key="paso-3" className="space-y-5 sirius-step-pose">
                <div>
                  <h3 className="text-sm font-bold text-[#0F2942]">Revisión previa al registro</h3>
                  <p className="text-xs text-[#475569]">
                    Verifica los datos principales y elige qué deseas hacer inmediatamente después de crearlo.
                  </p>
                </div>

                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs">
                  <div className="flex items-start justify-between gap-3 p-3.5">
                    <div className="space-y-0.5">
                      <div className="text-[11px] text-[#475569]">Cliente e identidad</div>
                      <div className="font-bold text-[#0F2942]">{nombreProyecto.trim()}</div>
                      <div className="text-[#475569]">
                        {clienteResumenNombre} · RNC {clienteResumenRnc} ·{' '}
                        <span className="font-mono font-semibold text-[#0284C7]">
                          {codigoNormalizado}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPaso(1)}
                      className="rounded-lg px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#0284C7] hover:bg-sky-50 shrink-0 transition-colors"
                    >
                      Editar
                    </button>
                  </div>

                  <div className="flex items-start justify-between gap-3 p-3.5">
                    <div className="space-y-0.5">
                      <div className="text-[11px] text-[#475569]">Economía y alcance</div>
                      <div className="font-mono font-bold text-[#0F2942] tabular-nums">
                        Contrato: {formatRD(valorNum, moneda)} · Tope viáticos: {formatRD(viaticosNum, moneda)} ({pctViaticos}%)
                      </div>
                      {notas.trim() && <div className="text-[#475569]">{notas.trim()}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPaso(2)}
                      className="rounded-lg px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#0284C7] hover:bg-sky-50 shrink-0 transition-colors"
                    >
                      Editar
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-[#0F2942]">
                    Siguiente acción al guardar
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setAccionPost('abrir_proyecto')}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                        accionPost === 'abrir_proyecto'
                          ? 'border-[#0284C7] bg-sky-50/70 text-[#0F2942]'
                          : 'border-slate-200 bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      <FolderPlus className="h-4 w-4 shrink-0 mt-0.5 text-[#0284C7]" />
                      <div>
                        <div className="text-xs font-bold text-[#0F2942]">Ir al proyecto</div>
                        <div className="text-[11px] text-[#475569]">
                          Configura presupuesto detallado, equipo o enlaces para el cliente.
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAccionPost('importar_kmz')}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                        accionPost === 'importar_kmz'
                          ? 'border-[#0284C7] bg-sky-50/70 text-[#0F2942]'
                          : 'border-slate-200 bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-[#0284C7]" />
                      <div>
                        <div className="text-xs font-bold text-[#0F2942]">Agregar primera parcela (KMZ)</div>
                        <div className="text-[11px] text-[#475569]">
                          Carga el archivo .kmz/.kml para calcular área, servicios y ruta.
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Riel lateral derecho (contraste visual en desktop) */}
          <aside className="hidden lg:flex lg:w-72 shrink-0 flex-col justify-between border-l border-slate-200 bg-[#F1F5F9] p-5 text-xs">
            <div className="space-y-4">
              <div className="text-[11px] font-bold tracking-wide text-[#475569]">
                Resumen en vivo
              </div>

              <div className="space-y-3 border-t border-slate-200 pt-3">
                <div className="flex items-start gap-2">
                  <Building2 className="h-4 w-4 shrink-0 mt-0.5 text-[#0284C7]" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#475569]">Cliente</div>
                    <div className="font-semibold text-[#0F2942] truncate">
                      {clienteResumenNombre}
                    </div>
                    <div className="font-mono text-[11px] text-[#475569]">
                      RNC {clienteResumenRnc}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <FolderPlus className="h-4 w-4 shrink-0 mt-0.5 text-[#0284C7]" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#475569]">Contrato y nombre</div>
                    <div className="font-mono font-bold text-[#0284C7]">
                      {codigoContrato.trim() || '—'}
                    </div>
                    <div className="font-medium text-[#0F2942] line-clamp-2">
                      {nombreProyecto.trim() || 'Sin nombre definido'}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <DollarSign className="h-4 w-4 shrink-0 mt-0.5 text-[#0284C7]" />
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="text-[11px] text-[#475569]">Presupuesto</div>
                    <div className="flex justify-between font-mono tabular-nums">
                      <span className="text-[#475569]">Contrato</span>
                      <span className="font-bold text-[#0F2942]">{formatRD(valorNum, moneda)}</span>
                    </div>
                    <div className="flex justify-between font-mono tabular-nums">
                      <span className="text-[#475569]">Viáticos</span>
                      <span className="font-semibold text-[#0F2942]">{formatRD(viaticosNum, moneda)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1 font-mono tabular-nums">
                      <span className="text-[#475569]">Margen</span>
                      <span className="font-bold text-[#15803D]">{formatRD(margenEstimado, moneda)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-[#475569]">Cliente y contrato</span>
                <span className={`font-semibold ${paso1Completo ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                  {paso1Completo ? 'Listo' : 'Pendiente'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#475569]">Montos financieros</span>
                <span className={`font-semibold ${paso2Completo ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                  {paso2Completo ? 'Listo' : 'Pendiente'}
                </span>
              </div>
            </div>
          </aside>
        </div>

        {/* Barra inferior de acciones clara y fija */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-[#F8FAFC] px-4 py-3 sm:px-6 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3 shrink-0">
          <div>
            {paso === 1 ? (
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 min-h-[44px] whitespace-nowrap transition-colors"
              >
                Cancelar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setPaso((prev) => (prev === 3 ? 2 : 1));
                }}
                className="group inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 min-h-[44px] whitespace-nowrap transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                Anterior
              </button>
            )}
          </div>

          <div>
            {paso < 3 ? (
              <button
                type="button"
                onClick={() => irAPaso((paso + 1) as PasoCreacion)}
                className="group inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] min-h-[44px] whitespace-nowrap transition-colors sirius-depth-primary"
              >
                <span>{paso === 1 ? 'Siguiente: Economía' : 'Siguiente: Confirmar'}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleConfirmarCreacion()}
                disabled={isSaving}
                className="group inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50 min-h-[44px] whitespace-nowrap transition-colors sirius-depth-primary"
              >
                <CheckCircle2 className="h-4 w-4 transition-transform group-hover:scale-110" />
                <span>
                  {isSaving
                    ? 'Creando proyecto...'
                    : accionPost === 'importar_kmz'
                    ? 'Crear y agregar parcela KMZ'
                    : 'Crear y abrir proyecto'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
