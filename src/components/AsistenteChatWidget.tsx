import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  cargarHistorialAsistente,
  guardarHistorialAsistente,
  MAX_LONGITUD_TEXTO_CHAT,
  obtenerSugerenciasIniciales,
  type AccionAsistentePropuesta,
  type ContextoAppAsistente,
  type MensajeChatAsistente,
} from '../domain';

interface AsistenteChatWidgetProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  empresaId: string;
  usuarioId: string;
  sessionToken: string;
  isOnline: boolean;
  contextoApp: ContextoAppAsistente;
  onEjecutarAccion: (accion: AccionAsistentePropuesta) => Promise<{
    ok: boolean;
    mensaje: string;
  }>;
}

function renderInlineSeguro(texto: string): React.ReactNode[] {
  const parts = texto.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0F2942]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[#F5F5F7] px-1 py-0.5 font-mono text-[11px] text-[#0F2942]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderTextoEstructurado(texto: string): React.ReactNode {
  const lineas = texto.split('\n');
  const nodos: React.ReactNode[] = [];
  let listaActual: Array<{ tipo: 'ul' | 'ol'; texto: string }> = [];

  const volcarLista = (keyBase: number) => {
    if (listaActual.length === 0) return;
    const esOrdenada = listaActual[0].tipo === 'ol';
    const items = listaActual.map((it, i) => (
      <li key={i} className="leading-relaxed">
        {renderInlineSeguro(it.texto)}
      </li>
    ));
    if (esOrdenada) {
      nodos.push(
        <ol key={`ol-${keyBase}`} className="list-decimal pl-4 space-y-1">
          {items}
        </ol>
      );
    } else {
      nodos.push(
        <ul key={`ul-${keyBase}`} className="list-disc pl-4 space-y-1">
          {items}
        </ul>
      );
    }
    listaActual = [];
  };

  lineas.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      volcarLista(idx);
      return;
    }
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      if (listaActual.length > 0 && listaActual[0].tipo !== 'ul') volcarLista(idx);
      listaActual.push({ tipo: 'ul', texto: bullet[1] });
      return;
    }
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    if (numbered) {
      if (listaActual.length > 0 && listaActual[0].tipo !== 'ol') volcarLista(idx);
      listaActual.push({ tipo: 'ol', texto: numbered[1] });
      return;
    }
    volcarLista(idx);
    nodos.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineSeguro(line)}
      </p>
    );
  });

  volcarLista(lineas.length);
  return <div className="space-y-1.5">{nodos}</div>;
}

export const AsistenteChatWidget: React.FC<AsistenteChatWidgetProps> = ({
  isOpen,
  onOpen,
  onClose,
  empresaId,
  usuarioId,
  sessionToken,
  isOnline,
  contextoApp,
  onEjecutarAccion,
}) => {
  const [mensajes, setMensajes] = useState<MensajeChatAsistente[]>(() =>
    cargarHistorialAsistente(empresaId, usuarioId)
  );
  const [entrada, setEntrada] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [ejecutandoId, setEjecutandoId] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMensajes(cargarHistorialAsistente(empresaId, usuarioId));
  }, [empresaId, usuarioId]);

  useEffect(() => {
    guardarHistorialAsistente(empresaId, usuarioId, mensajes);
  }, [empresaId, usuarioId, mensajes]);

  useEffect(() => {
    if (!isOpen) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [isOpen, mensajes.length, enviando]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const sugerencias = useMemo(
    () => obtenerSugerenciasIniciales(contextoApp.rol),
    [contextoApp.rol]
  );

  const rolEtiqueta =
    contextoApp.rol === 'admin'
      ? 'Admin'
      : contextoApp.rol === 'coordinador'
      ? 'Coordinador'
      : 'Técnico';

  const enviarMensaje = async (textoDirecto?: string) => {
    const limpio = (textoDirecto ?? entrada).trim().slice(0, MAX_LONGITUD_TEXTO_CHAT);
    if (!limpio || enviando) return;

    if (!isOnline) {
      setMensajes((prev) => [
        ...prev,
        {
          id: `err-off-${Date.now()}`,
          rol: 'assistant',
          texto:
            'No hay conexión a internet en este momento. El asistente de IA requiere red para responder y ejecutar procesos; tus mensajes anteriores siguen disponibles aquí.',
          timestampIso: new Date().toISOString(),
          esError: true,
        },
      ]);
      return;
    }

    const msgUsuario: MensajeChatAsistente = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rol: 'user',
      texto: limpio,
      timestampIso: new Date().toISOString(),
    };

    const historialParaEnvio = [...mensajes.filter((m) => !m.esError), msgUsuario].slice(-16);

    setMensajes((prev) => [...prev, msgUsuario]);
    setEntrada('');
    setEnviando(true);

    try {
      const resp = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          messages: historialParaEnvio.map((m) => ({ rol: m.rol, texto: m.texto })),
          appContext: contextoApp,
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        const errorMsg =
          typeof data?.error === 'string'
            ? data.error
            : 'No se pudo conectar con el asistente de IA.';
        setMensajes((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            rol: 'assistant',
            texto: errorMsg,
            timestampIso: new Date().toISOString(),
            esError: true,
          },
        ]);
        return;
      }

      const acciones: AccionAsistentePropuesta[] = Array.isArray(data.actions)
        ? data.actions
        : [];

      const msgAsistente: MensajeChatAsistente = {
        id: `ast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        rol: 'assistant',
        texto:
          typeof data.reply === 'string' && data.reply.trim()
            ? data.reply.trim()
            : 'Listo.',
        timestampIso: new Date().toISOString(),
        acciones: acciones.length > 0 ? acciones : undefined,
        modelo: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
      };

      setMensajes((prev) => [...prev, msgAsistente]);
    } catch {
      setMensajes((prev) => [
        ...prev,
        {
          id: `err-net-${Date.now()}`,
          rol: 'assistant',
          texto: 'Error de red al consultar el asistente. Verifica tu conexión e intenta de nuevo.',
          timestampIso: new Date().toISOString(),
          esError: true,
        },
      ]);
    } finally {
      setEnviando(false);
    }
  };

  const actualizarEstadoAccion = (
    mensajeId: string,
    accionId: string,
    patch: Partial<AccionAsistentePropuesta>
  ) => {
    setMensajes((prev) =>
      prev.map((m) =>
        m.id !== mensajeId || !m.acciones
          ? m
          : {
              ...m,
              acciones: m.acciones.map((a) => (a.id === accionId ? { ...a, ...patch } : a)),
            }
      )
    );
  };

  const handleConfirmarAccion = async (
    mensajeId: string,
    accion: AccionAsistentePropuesta
  ) => {
    if (ejecutandoId) return;
    setEjecutandoId(accion.id);
    try {
      const res = await onEjecutarAccion(accion);
      actualizarEstadoAccion(mensajeId, accion.id, {
        estado: res.ok ? 'ejecutada' : 'error',
        resultadoTexto: res.mensaje,
      });
    } catch (err) {
      actualizarEstadoAccion(mensajeId, accion.id, {
        estado: 'error',
        resultadoTexto:
          err instanceof Error ? err.message : 'No se pudo ejecutar la acción.',
      });
    } finally {
      setEjecutandoId(null);
    }
  };

  const handleCancelarAccion = (mensajeId: string, accionId: string) => {
    actualizarEstadoAccion(mensajeId, accionId, {
      estado: 'cancelada',
      resultadoTexto: 'Acción cancelada por el usuario.',
    });
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label="Abrir asistente IA de SIRIUS"
        title="Asistente IA — Guía y acciones"
        className="group fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-40 flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-[#0F2942] text-white shadow-xl border border-white/15 hover:bg-[#0284C7] hover:scale-105 active:scale-95 transition-all"
      >
        <Sparkles className="h-5 w-5 text-[#38BDF8] group-hover:text-white transition-colors" />
        <span className="pointer-events-none hidden lg:inline-flex items-center whitespace-nowrap rounded-full bg-[#091A2C]/95 border border-white/10 px-3 py-1.5 text-xs font-semibold text-white shadow-lg opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all absolute right-16">
          Asistente IA
        </span>
      </button>
    );
  }

  return (
    <aside
      role="dialog"
      aria-label="Asistente IA de SIRIUS"
      className="fixed inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[410px] sm:h-[min(620px,calc(100dvh-96px))] z-50 flex flex-col bg-white sm:rounded-[22px] border border-[#0F2942]/[0.1] shadow-2xl overflow-hidden"
    >
      {/* Cabecera */}
      <div className="flex items-center justify-between gap-3 bg-[#0F2942] px-4 py-3 text-white shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[#0284C7] text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold truncate">Asistente SIRIUS</h2>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 whitespace-nowrap">
                {rolEtiqueta}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 truncate">
              Guía de procesos y ejecución con IA
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {mensajes.length > 0 && (
            <button
              type="button"
              onClick={() => setMensajes([])}
              title="Nueva conversación"
              aria-label="Limpiar conversación"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar asistente"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] font-medium text-[#B45309] shrink-0">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>Sin conexión. Reconecta para consultar o ejecutar procesos con IA.</span>
        </div>
      )}

      {/* Cuerpo del chat */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 bg-[#FAFAFC]">
        {mensajes.length === 0 ? (
          <div className="space-y-4 py-4">
            <div className="rounded-[16px] border border-[#0F2942]/[0.08] bg-white p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F2942]">
                <Bot className="h-4 w-4 text-[#0284C7]" />
                <span>¿En qué te ayudo hoy, {contextoApp.usuarioNombre.split(' ')[0]}?</span>
              </div>
              <p className="text-xs text-[#475569] leading-relaxed">
                Pregúntame cómo usar cualquier módulo de la app, consulta licitaciones y
                contratos próximos a vencer, o pídeme que prepare acciones como registrar
                viáticos, crear oportunidades o abrir secciones.
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="px-1 text-[11px] font-semibold text-[#475569]">
                Sugerencias rápidas
              </p>
              <div className="flex flex-col gap-1.5">
                {sugerencias.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => {
                      enviarMensaje(sug).catch(() => {});
                    }}
                    className="group flex items-center justify-between gap-2 rounded-[14px] border border-[#0F2942]/[0.08] bg-white px-3.5 py-2.5 text-left text-xs font-medium text-[#0F2942] hover:border-[#0284C7] hover:bg-sky-50 transition-colors"
                  >
                    <span>{sug}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#0284C7] transition-transform group-hover:translate-x-0.5" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          mensajes.map((msg) => {
            const esUsuario = msg.rol === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 ${esUsuario ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-[16px] px-3.5 py-2.5 text-xs ${
                    esUsuario
                      ? 'bg-[#0F2942] text-white'
                      : msg.esError
                      ? 'border border-rose-200 bg-rose-50 text-[#991B1B]'
                      : 'border border-[#0F2942]/[0.08] bg-white text-[#0F2942]'
                  }`}
                >
                  {esUsuario ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.texto}</p>
                  ) : msg.esError ? (
                    <div className="flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
                      <p className="leading-relaxed">{msg.texto}</p>
                    </div>
                  ) : (
                    renderTextoEstructurado(msg.texto)
                  )}
                </div>

                {/* Tarjetas de acciones propuestas por IA */}
                {msg.acciones && msg.acciones.length > 0 && (
                  <div className="w-[92%] space-y-2">
                    {msg.acciones.map((accion) => {
                      const ejecutada = accion.estado === 'ejecutada';
                      const cancelada = accion.estado === 'cancelada';
                      const errorAccion = accion.estado === 'error';
                      const enProceso = ejecutandoId === accion.id;

                      return (
                        <div
                          key={accion.id}
                          className={`rounded-[14px] border bg-white p-3 text-xs space-y-2 ${
                            ejecutada
                              ? 'border-emerald-200'
                              : errorAccion
                              ? 'border-rose-200'
                              : 'border-[#0F2942]/[0.1]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-[#0F2942]">
                                {accion.titulo}
                              </div>
                              <div className="text-[11px] text-[#475569] mt-0.5">
                                {accion.resumen}
                              </div>
                            </div>
                            {ejecutada && (
                              <CheckCircle2 className="h-4 w-4 text-[#15803D] shrink-0" />
                            )}
                          </div>

                          {accion.resultadoTexto && (
                            <p
                              className={`text-[11px] font-medium ${
                                ejecutada
                                  ? 'text-[#15803D]'
                                  : errorAccion
                                  ? 'text-[#DC2626]'
                                  : 'text-[#475569]'
                              }`}
                            >
                              {accion.resultadoTexto}
                            </p>
                          )}

                          {(!accion.estado || accion.estado === 'pendiente') && (
                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                disabled={enProceso}
                                onClick={() => {
                                  handleConfirmarAccion(msg.id, accion).catch(() => {});
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-[#0284C7] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0369A1] disabled:opacity-60 transition-colors"
                              >
                                {enProceso ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : accion.requiereConfirmacion ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <ArrowRight className="h-3 w-3" />
                                )}
                                <span>
                                  {accion.requiereConfirmacion
                                    ? 'Confirmar y ejecutar'
                                    : 'Ejecutar ahora'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={enProceso}
                                onClick={() => handleCancelarAccion(msg.id, accion.id)}
                                className="rounded-full border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-1.5 text-[11px] font-medium text-[#475569] hover:text-[#0F2942] transition-colors"
                              >
                                Cancelar
                              </button>
                            </div>
                          )}

                          {errorAccion && (
                            <button
                              type="button"
                              onClick={() => {
                                handleConfirmarAccion(msg.id, accion).catch(() => {});
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-[#DC2626]"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Reintentar</span>
                            </button>
                          )}

                          {cancelada && (
                            <span className="inline-block text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                              Cancelada
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {enviando && (
          <div className="flex items-center gap-2 rounded-[14px] border border-[#0F2942]/[0.08] bg-white px-3.5 py-2.5 w-fit text-xs text-[#475569]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0284C7]" />
            <span>Analizando tu solicitud...</span>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Entrada */}
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          enviarMensaje().catch(() => {});
        }}
        className="border-t border-[#0F2942]/[0.08] bg-white p-3 shrink-0"
      >
        <div className="flex items-end gap-2 rounded-[16px] border border-[#0F2942]/[0.1] bg-[#FAFAFC] px-3 py-2 focus-within:border-[#0284C7] focus-within:bg-white transition-colors">
          <textarea
            ref={inputRef}
            rows={1}
            value={entrada}
            onChange={(ev) => setEntrada(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter' && !ev.shiftKey) {
                ev.preventDefault();
                enviarMensaje().catch(() => {});
              }
            }}
            placeholder="Pregunta cómo hacer un proceso o pide una acción..."
            maxLength={MAX_LONGITUD_TEXTO_CHAT}
            className="flex-1 resize-none bg-transparent text-xs text-[#0F2942] placeholder:text-[#64748B] focus:outline-none max-h-24"
          />
          <button
            type="submit"
            disabled={!entrada.trim() || enviando}
            aria-label="Enviar mensaje"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0284C7] text-white hover:bg-[#0369A1] disabled:opacity-40 transition-colors"
          >
            {enviando ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-[#475569] text-center">
          Las acciones que modifican datos siempre piden tu confirmación antes de guardarse.
        </p>
      </form>
    </aside>
  );
};
