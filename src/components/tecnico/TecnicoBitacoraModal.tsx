import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Compass,
  HardDrive,
  Loader2,
  MapPin,
  RefreshCw,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CALIDAD_MODERADA_FOTO_CAMPO,
  LIMITE_ALMACENAMIENTO_FOTOS_BYTES,
  MAX_DIM_FOTO_CAMPO_PX,
  MAX_FOTOS_POR_ENTRADA_BITACORA,
  etiquetaFuenteGpsFoto,
  evaluarCuotaAlmacenamientoFotos,
  evaluarGeocercaParcela,
  formatearBytesLegibles,
  formatearCoordenadasFoto,
  formatearDistanciaGeocerca,
  generarIdUuid,
} from '../../domain';
import { fotoCampoSyncManager } from '../../services/FotoCampoSyncManager';
import type {
  BitacoraEntrada,
  FotoCampoColaRegistro,
  FotoCampoMetadata,
  GeoPoint,
  ResumenAlmacenamientoFotos,
  SnapshotTecnico,
} from '../../types/domain';
import { formatSantoDomingoAST } from '../../utils/geodesy';
import {
  capturarGpsParaFoto,
  compressFieldPhoto,
  type CompressedFieldPhotoResult,
} from '../../utils/imageOptimize';
import { MediaThumb } from '../MediaThumb';

interface TecnicoBitacoraModalProps {
  isOpen: boolean;
  onClose: () => void;
  snapshot: SnapshotTecnico;
  usuarioActual: { id: string; nombre: string };
  defaultServicioId?: string;
  isOnline: boolean;
  liveGpsPoint?: GeoPoint | null;
  resumenAlmacenamiento?: ResumenAlmacenamientoFotos;
  onAgregarBitacora: (
    datos: Omit<BitacoraEntrada, 'id' | 'empresaId' | 'fechaAST' | 'syncStatus'>
  ) => Promise<void>;
}

interface StagedFieldPhoto {
  id: string;
  compressed: CompressedFieldPhotoResult;
  meta: FotoCampoMetadata;
}

export const TecnicoBitacoraModal: React.FC<TecnicoBitacoraModalProps> = ({
  isOpen,
  onClose,
  snapshot,
  usuarioActual,
  defaultServicioId,
  isOnline,
  liveGpsPoint,
  resumenAlmacenamiento,
  onAgregarBitacora,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [servicioId, setServicioId] = useState<string>('');
  const [nota, setNota] = useState<string>('');
  const [kmRecorridos, setKmRecorridos] = useState<string>('');
  const [fotosStaged, setFotosStaged] = useState<StagedFieldPhoto[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsFix, setGpsFix] = useState<{
    lat: number;
    lon: number;
    precisionM?: number;
    capturadoEnIso: string;
  } | null>(null);

  const capturarGpsBitacora = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsFix({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          precisionM: Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : undefined,
          capturadoEnIso: new Date().toISOString(),
        });
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 }
    );
  }, []);

  const serviciosDisponibles = useMemo(() => {
    return snapshot.servicios.filter(
      (s) => s.estado === 'en_campo' || s.estado === 'programado' || s.estado === 'procesando'
    );
  }, [snapshot.servicios]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setNota('');
    setKmRecorridos('');
    setFotosStaged([]);
    if (liveGpsPoint && Number.isFinite(liveGpsPoint.lat) && Number.isFinite(liveGpsPoint.lon)) {
      setGpsFix({
        lat: liveGpsPoint.lat,
        lon: liveGpsPoint.lon,
        capturadoEnIso: new Date().toISOString(),
      });
    } else {
      setGpsFix(null);
      capturarGpsBitacora();
    }

    if (defaultServicioId && snapshot.servicios.some((s) => s.id === defaultServicioId)) {
      setServicioId(defaultServicioId);
    } else {
      const enCampo = serviciosDisponibles.find((s) => s.estado === 'en_campo');
      setServicioId(enCampo?.id || serviciosDisponibles[0]?.id || snapshot.servicios[0]?.id || '');
    }
  }, [
    isOpen,
    defaultServicioId,
    serviciosDisponibles,
    snapshot.servicios,
    liveGpsPoint,
    capturarGpsBitacora,
  ]);

  const servicioActual = useMemo(
    () => snapshot.servicios.find((s) => s.id === servicioId),
    [snapshot.servicios, servicioId]
  );

  const rutaActual = useMemo(
    () =>
      servicioActual
        ? snapshot.rutas.find((r) => r.id === servicioActual.rutaId)
        : undefined,
    [snapshot.rutas, servicioActual]
  );

  const proyectoActual = useMemo(
    () =>
      rutaActual
        ? snapshot.proyectos.find((p) => p.id === rutaActual.proyectoId)
        : undefined,
    [snapshot.proyectos, rutaActual]
  );

  const evalGeocercaBitacora = useMemo(() => {
    if (!gpsFix) return null;
    return evaluarGeocercaParcela({
      lat: gpsFix.lat,
      lon: gpsFix.lon,
      precisionM: gpsFix.precisionM,
      ruta: rutaActual,
      capturadoEnIso: gpsFix.capturadoEnIso,
    });
  }, [gpsFix, rutaActual]);

  const entradasDelServicio = useMemo(
    () =>
      snapshot.bitacoras
        .filter((b) => b.servicioId === servicioId)
        .sort((a, b) => b.fechaAST.localeCompare(a.fechaAST)),
    [snapshot.bitacoras, servicioId]
  );

  const bytesStaged = useMemo(
    () => fotosStaged.reduce((sum, f) => sum + f.compressed.compressedBytes, 0),
    [fotosStaged]
  );

  const cuotaProyectada = useMemo(
    () =>
      evaluarCuotaAlmacenamientoFotos(
        resumenAlmacenamiento?.bytesUsados ?? 0,
        bytesStaged,
        resumenAlmacenamiento?.limiteBytes ?? LIMITE_ALMACENAMIENTO_FOTOS_BYTES
      ),
    [resumenAlmacenamiento, bytesStaged]
  );

  if (!isOpen) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    if (fotosStaged.length >= MAX_FOTOS_POR_ENTRADA_BITACORA) {
      setErrorMsg(`Máximo ${MAX_FOTOS_POR_ENTRADA_BITACORA} fotos por entrada de bitácora.`);
      e.target.value = '';
      return;
    }

    if (!servicioActual || !rutaActual) {
      setErrorMsg('Selecciona primero un servicio/ruta para asociar la foto.');
      e.target.value = '';
      return;
    }

    setIsProcessingPhoto(true);
    try {
      const compressed = await compressFieldPhoto(file, {
        maxDim: MAX_DIM_FOTO_CAMPO_PX,
        quality: CALIDAD_MODERADA_FOTO_CAMPO,
      });

      const evalConNueva = evaluarCuotaAlmacenamientoFotos(
        resumenAlmacenamiento?.bytesUsados ?? 0,
        bytesStaged + compressed.compressedBytes,
        resumenAlmacenamiento?.limiteBytes ?? LIMITE_ALMACENAMIENTO_FOTOS_BYTES
      );
      if (evalConNueva.superaLimite && (resumenAlmacenamiento?.subidas ?? 0) === 0) {
        setErrorMsg(
          evalConNueva.mensajeError ||
            'Espacio local de fotos lleno en el dispositivo. Sincroniza primero.'
        );
        return;
      }

      const gps = await capturarGpsParaFoto({
        liveGpsPoint,
        fallbackCentroid: rutaActual.centroid,
      });

      const now = new Date();
      const fotoId = generarIdUuid();
      const meta: FotoCampoMetadata = {
        id: fotoId,
        empresaId: snapshot.empresa.id,
        servicioId: servicioActual.id,
        rutaId: rutaActual.id,
        proyectoId: proyectoActual?.id ?? rutaActual.proyectoId,
        proyectoNombre: proyectoActual?.nombre ?? 'Proyecto asignado',
        codigoContrato: proyectoActual?.codigoContrato ?? 'S/N',
        predioNombre: rutaActual.nombre,
        codigoParcela: rutaActual.codigoParcela,
        usuarioId: usuarioActual.id,
        usuarioNombre: usuarioActual.nombre,
        capturadaEnIso: now.toISOString(),
        fechaAST: formatSantoDomingoAST(now),
        gps,
        anchoPx: compressed.width,
        altoPx: compressed.height,
        tamanoOriginalBytes: compressed.originalBytes,
        tamanoComprimidoBytes: compressed.compressedBytes,
        mimeType: compressed.mimeType,
      };

      setFotosStaged((prev) => [...prev, { id: fotoId, compressed, meta }]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo adjuntar la fotografía.');
    } finally {
      setIsProcessingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!servicioActual || !rutaActual) {
      setErrorMsg('Selecciona un servicio asignado antes de guardar la bitácora.');
      return;
    }
    if (!nota.trim()) {
      setErrorMsg('Describe las novedades, vértices o incidencias de campo.');
      return;
    }

    const kmNum = kmRecorridos.trim() ? Number(kmRecorridos) : undefined;
    if (kmNum !== undefined && (!Number.isFinite(kmNum) || kmNum < 0)) {
      setErrorMsg('Los kilómetros recorridos deben ser un número mayor o igual a 0.');
      return;
    }

    setIsSaving(true);
    try {
      const bitacoraIdRef = generarIdUuid();
      const fotosMetaFinal: FotoCampoMetadata[] = [];
      const fotosPreviews: string[] = [];

      for (const item of fotosStaged) {
        const nowIso = new Date().toISOString();
        const metaConBitacora: FotoCampoMetadata = {
          ...item.meta,
          bitacoraId: bitacoraIdRef,
        };
        const registroCola: FotoCampoColaRegistro = {
          id: item.id,
          empresaId: snapshot.empresa.id,
          meta: metaConBitacora,
          dataUrl: item.compressed.dataUrl,
          previewDataUrl: item.compressed.previewDataUrl,
          bytesAlmacenados: item.compressed.compressedBytes,
          estadoSubida: 'pendiente',
          intentos: 0,
          creadoEnIso: nowIso,
          actualizadoEnIso: nowIso,
        };
        await fotoCampoSyncManager.encolarFoto(registroCola);
        fotosMetaFinal.push(metaConBitacora);
        fotosPreviews.push(item.compressed.previewDataUrl);
      }

      await onAgregarBitacora({
        servicioId: servicioActual.id,
        rutaId: rutaActual.id,
        autorUsuarioId: usuarioActual.id,
        autorNombre: usuarioActual.nombre,
        nota: nota.trim(),
        kmRecorridos: kmNum && kmNum > 0 ? kmNum : undefined,
        fotos: fotosPreviews,
        fotosMeta: fotosMetaFinal.length > 0 ? fotosMetaFinal : undefined,
        gpsUbicacion: evalGeocercaBitacora?.registro,
      });

      setNota('');
      setKmRecorridos('');
      setFotosStaged([]);
      setSuccessMsg(
        isOnline
          ? fotosMetaFinal.length > 0
            ? 'Entrada guardada; las fotos optimizadas se están subiendo en segundo plano.'
            : 'Entrada guardada en la bitácora del servicio.'
          : 'Entrada y fotos guardadas localmente; subirán automáticamente al recuperar señal.'
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la entrada de bitácora.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F2942]/65 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-bitacora-tecnico"
    >
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200/90 bg-white shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center bg-[#F8FAFC]">
          <div className="h-1.5 w-10 rounded-full bg-slate-300" />
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-[#F8FAFC] px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="min-w-0">
            <h2 id="titulo-bitacora-tecnico" className="text-base font-bold tracking-tight text-[#0F2942]">
              Bitácora de Campo
            </h2>
            <p className="text-xs text-[#475569]">
              Fotos comprimidas en dispositivo (máx. {MAX_DIM_FOTO_CAMPO_PX} px) con GPS, proyecto y predio.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#475569] hover:bg-slate-200/70 shrink-0 transition-colors"
            aria-label="Cerrar bitácora"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4">
          {!isOnline && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <WifiOff className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309]" />
              <span>
                Modo sin conexión: las notas y fotos se guardan en IndexedDB y suben en segundo plano al volver a tener señal.
              </span>
            </div>
          )}

          {/* Cuota local del dispositivo */}
          <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3 py-2 text-[11px] space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[#0F2942]">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <HardDrive className="h-3.5 w-3.5 text-[#0284C7]" />
                Almacenamiento local de fotos
              </span>
              <span className="font-mono tabular-nums">
                {formatearBytesLegibles(cuotaProyectada.totalProyectado)} /{' '}
                {formatearBytesLegibles(cuotaProyectada.limiteBytes)} ({cuotaProyectada.porcentajeUso}%)
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full transition-all ${
                  cuotaProyectada.superaLimite
                    ? 'bg-[#DC2626]'
                    : cuotaProyectada.enAdvertencia
                    ? 'bg-[#D97706]'
                    : 'bg-[#0284C7]'
                }`}
                style={{ width: `${Math.min(100, cuotaProyectada.porcentajeUso)}%` }}
              />
            </div>
            {cuotaProyectada.mensajeAdvertencia && (
              <p className="text-[#B45309] font-medium">{cuotaProyectada.mensajeAdvertencia}</p>
            )}
          </div>

          {snapshot.servicios.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/70 bg-[#F8FAFC] p-5 text-xs text-[#475569] text-center">
              No tienes servicios asignados disponibles para registrar bitácora.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Servicio / Ruta Asignada
                </label>
                <select
                  value={servicioId}
                  onChange={(e) => {
                    setServicioId(e.target.value);
                    setSuccessMsg(null);
                    setErrorMsg(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-[#0F2942] min-h-[44px] focus:border-[#0284C7] focus:outline-none"
                >
                  {snapshot.servicios.map((s) => {
                    const r = snapshot.rutas.find((x) => x.id === s.rutaId);
                    return (
                      <option key={s.id} value={s.id}>
                        {r?.codigoParcela || 'RUTA'} · {s.nombre} ({s.estado.replace('_', ' ')})
                      </option>
                    );
                  })}
                </select>
                {rutaActual && (
                  <p className="mt-1 text-[11px] text-[#475569]">
                    {proyectoActual ? `${proyectoActual.nombre} · ` : ''}
                    {rutaActual.nombre} · {rutaActual.ubicacion}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Nota Técnica de Campo
                </label>
                <textarea
                  rows={3}
                  required
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  placeholder="Ej. Base RTK fijada en vértice V1 con PDOP 1.3; replanteo completado sin obstrucciones."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs text-[#0F2942] focus:border-[#0284C7] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Kilómetros recorridos en jornada (opcional)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={kmRecorridos}
                  onChange={(e) => setKmRecorridos(e.target.value)}
                  placeholder="Ej. 84.5 (para control de rendimiento de flota)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-xs text-[#0F2942] min-h-[44px] tabular-nums focus:border-[#0284C7] focus:outline-none"
                />
              </div>

              {/* Ubicación GPS y geocerca */}
              <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3 py-2.5 text-[11px] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F2942]">
                    <Compass className="h-3.5 w-3.5 text-[#0284C7]" />
                    Georreferencia de la nota
                  </span>
                  <button
                    type="button"
                    onClick={capturarGpsBitacora}
                    disabled={gpsLoading}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-50"
                  >
                    {gpsLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3 text-[#0284C7]" />
                    )}
                    {gpsLoading ? 'Ubicando...' : 'Capturar GPS'}
                  </button>
                </div>
                {evalGeocercaBitacora ? (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[#475569]">
                    <span
                      className={`font-semibold ${
                        evalGeocercaBitacora.estadoGeocerca === 'en_parcela'
                          ? 'text-[#15803D]'
                          : evalGeocercaBitacora.estadoGeocerca === 'cerca_parcela'
                          ? 'text-[#0369A1]'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {evalGeocercaBitacora.etiqueta} · {evalGeocercaBitacora.detalle}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums">
                      {evalGeocercaBitacora.utm.easting.toFixed(0)}E{' '}
                      {evalGeocercaBitacora.utm.northing.toFixed(0)}N
                    </span>
                  </div>
                ) : (
                  <div className="text-[#475569]">
                    {gpsLoading
                      ? 'Obteniendo coordenadas GPS...'
                      : 'Opcional: pulsa "Capturar GPS" para adjuntar tu posición al registro.'}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handlePhotoChange}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={
                    isProcessingPhoto || fotosStaged.length >= MAX_FOTOS_POR_ENTRADA_BITACORA
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-60 min-h-[44px] whitespace-nowrap transition-colors"
                >
                  {isProcessingPhoto ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4 text-[#0284C7]" />
                  )}
                  {isProcessingPhoto
                    ? 'Optimizando e indexando GPS...'
                    : `Adjuntar foto (${fotosStaged.length}/${MAX_FOTOS_POR_ENTRADA_BITACORA})`}
                </button>

                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#475569]">
                  <Clock className="h-3.5 w-3.5 text-[#0284C7]" />
                  {formatSantoDomingoAST(new Date())}
                </span>
              </div>

              {fotosStaged.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2.5">
                    {fotosStaged.map((item, idx) => (
                      <MediaThumb
                        key={item.id}
                        src={item.compressed.previewDataUrl}
                        alt={`Evidencia de campo ${idx + 1}`}
                        caption={`${item.meta.anchoPx}×${item.meta.altoPx}`}
                        meta={item.meta}
                        sizeClass="h-20 w-20"
                        onRemove={() =>
                          setFotosStaged((prev) => prev.filter((f) => f.id !== item.id))
                        }
                        removeLabel={`Quitar fotografía ${idx + 1}`}
                      />
                    ))}
                  </div>
                  <div className="space-y-1 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-2.5 text-[11px] text-[#475569]">
                    {fotosStaged.map((item, idx) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[#0F2942] font-medium">
                          <MapPin className="h-3 w-3 text-[#0284C7]" />
                          Foto {idx + 1} · {etiquetaFuenteGpsFoto(item.meta.gps.fuente)}:{' '}
                          <span className="font-mono">{formatearCoordenadasFoto(item.meta.gps)}</span>
                        </span>
                        <span className="font-mono text-[10px]">
                          {formatearBytesLegibles(item.meta.tamanoOriginalBytes)} →{' '}
                          {formatearBytesLegibles(item.meta.tamanoComprimidoBytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#15803D]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-200/80">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isProcessingPhoto}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50 min-h-[44px] transition-colors shadow-sm"
                >
                  <ClipboardList className="h-4 w-4" />
                  {isSaving
                    ? 'Guardando y encolando...'
                    : isOnline
                    ? 'Registrar en bitácora'
                    : 'Encolar nota offline'}
                </button>
              </div>
            </form>
          )}

          {/* Historial reciente del servicio seleccionado */}
          {entradasDelServicio.length > 0 && (
            <div className="border-t border-slate-200 pt-3.5 space-y-2">
              <div className="text-xs font-bold text-[#0F2942]">
                Entradas registradas en este servicio ({entradasDelServicio.length})
              </div>
              <div className="divide-y divide-slate-200 max-h-48 overflow-y-auto pr-1">
                {entradasDelServicio.map((b) => (
                  <div key={b.id} className="py-2.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#0F2942]">{b.autorNombre}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-slate-500">{b.fechaAST}</span>
                        <span
                          className={`font-semibold ${
                            b.syncStatus === 'synced' ? 'text-[#15803D]' : 'text-[#B45309]'
                          }`}
                        >
                          · {b.syncStatus === 'synced' ? 'Sincronizada' : 'Pendiente'}
                        </span>
                      </div>
                    </div>
                    <p className="text-slate-700">{b.nota}</p>
                    {typeof b.kmRecorridos === 'number' && b.kmRecorridos > 0 && (
                      <div className="font-mono text-[11px] text-[#0284C7]">
                        Recorrido reportado: {b.kmRecorridos} km
                      </div>
                    )}
                    {b.gpsUbicacion && (
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#475569] tabular-nums">
                        <MapPin className="h-3 w-3 text-[#0284C7]" />
                        <span>
                          {b.gpsUbicacion.dentroPoligono
                            ? 'En parcela'
                            : `${formatearDistanciaGeocerca(b.gpsUbicacion.distanciaBordeM)} del lindero`}
                        </span>
                        <span>·</span>
                        <span>
                          {b.gpsUbicacion.easting.toFixed(0)}E {b.gpsUbicacion.northing.toFixed(0)}N
                        </span>
                      </div>
                    )}
                    {b.fotos.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {b.fotos.map((src, idx) => (
                          <MediaThumb
                            key={idx}
                            src={src}
                            alt={`Evidencia bitácora ${idx + 1}`}
                            caption={`Foto ${idx + 1}`}
                            meta={b.fotosMeta?.[idx]}
                            sizeClass="h-14 w-14"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
