import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  FileDown,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { CuentaDemoInfo } from '../data/RepositorioOperacion';
import type { Empresa, RolEmpresa, SesionActiva } from '../types/domain';
import { generarPdfGuiaUsoPorRol } from '../utils/guiaRolesPdf';
import { SiriusEmblem, SiriusWordmark } from './SiriusLogo';
import { SplitText } from './reactbits/SplitText';
import { Squares } from './reactbits/Squares';

interface AuthGateProps {
  isOnline: boolean;
  isDemoActivo: boolean;
  cuentasDemo: CuentaDemoInfo[];
  sesionGuardada: SesionActiva | null;
  empresasDisponibles: Array<{ empresa: Empresa; rol: RolEmpresa }>;
  onLogin: (email: string, password: string) => Promise<void>;
  onEntrarConCacheOffline: () => Promise<void>;
  onSeleccionarEmpresa: (empresaId: string) => Promise<void>;
  onCerrarSesion: () => Promise<void>;
}

const HERO_IMAGE_PATH = '/src/assets/images/auth_topography_hero_1795434660064.jpg';

const ROLE_SLIDES: Array<{
  rol: RolEmpresa;
  titulo: string;
  subtitulo: string;
  etiquetaCorta: string;
}> = [
  {
    rol: 'admin',
    titulo: 'Administrador SIRIUS',
    subtitulo: 'Control integral de proyectos, presupuestos, viáticos y configuración.',
    etiquetaCorta: 'Admin',
  },
  {
    rol: 'coordinador',
    titulo: 'Coordinador Operativo',
    subtitulo: 'Planificación de rutas KMZ, brigadas, aprobaciones y cobros.',
    etiquetaCorta: 'Coord.',
  },
  {
    rol: 'tecnico',
    titulo: 'Técnico de Campo',
    subtitulo: 'Rutas asignadas, bitácora GPS, entregables y registro de viáticos.',
    etiquetaCorta: 'Técnico',
  },
];

function formatRolLabel(rol: RolEmpresa): string {
  switch (rol) {
    case 'admin':
      return 'Administrador';
    case 'coordinador':
      return 'Coordinador';
    case 'tecnico':
      return 'Técnico';
  }
}

function getDemoRoleMeta(cuenta: CuentaDemoInfo, index: number): {
  shortLabel: string;
  roleBadge: string;
  initials: string;
} {
  const lower = `${cuenta.email} ${cuenta.nombre}`.toLowerCase();
  if (lower.includes('admin')) {
    return { shortLabel: 'Admin', roleBadge: 'Administrador', initials: 'RA' };
  }
  if (lower.includes('coordinador')) {
    return { shortLabel: 'Coord.', roleBadge: 'Coordinador', initials: 'PV' };
  }
  if (lower.includes('carlos')) {
    return { shortLabel: 'Técnico 1', roleBadge: 'Técnico', initials: 'CM' };
  }
  if (lower.includes('laura')) {
    return { shortLabel: 'Técnico 2', roleBadge: 'Técnico', initials: 'LR' };
  }
  return {
    shortLabel: `Perfil ${index + 1}`,
    roleBadge: 'Operativo',
    initials: cuenta.nombre.slice(0, 2).toUpperCase(),
  };
}

function getUserInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export const AuthGate: React.FC<AuthGateProps> = ({
  isOnline,
  isDemoActivo,
  cuentasDemo,
  sesionGuardada,
  empresasDisponibles,
  onLogin,
  onEntrarConCacheOffline,
  onSeleccionarEmpresa,
  onCerrarSesion,
}) => {
  const [email, setEmail] = useState(
    isDemoActivo ? (cuentasDemo[0]?.email ?? 'admin@aiaservices.do') : ''
  );
  const [password, setPassword] = useState(
    isDemoActivo ? (cuentasDemo[0]?.passwordDemo ?? 'demo123') : ''
  );
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);

  const hasDemoAccounts = isDemoActivo && cuentasDemo.length > 0;
  const totalSlides = hasDemoAccounts ? cuentasDemo.length : ROLE_SLIDES.length;
  const safeSlideIndex = ((activeSlideIndex % totalSlides) + totalSlides) % totalSlides;

  const selectSlide = (nextIndex: number) => {
    const normalized = ((nextIndex % totalSlides) + totalSlides) % totalSlides;
    setActiveSlideIndex(normalized);
    if (hasDemoAccounts) {
      const target = cuentasDemo[normalized];
      if (target) {
        setEmail(target.email);
        setPassword(target.passwordDemo);
        setError(null);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onLogin(email, password);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const renderSplitBackdrop = () => (
    <div
      aria-hidden="true"
      className="hidden md:block pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      {/* Cuadrícula geodésica sutil en el fondo claro derecho */}
      <Squares
        direction="diagonal"
        speed={0.16}
        squareSize={56}
        borderColor="rgba(15, 41, 66, 0.05)"
        hoverFillColor="rgba(2, 132, 199, 0.06)"
        vignetteColor="rgba(241, 245, 249, 0.6)"
        interactive
        className="opacity-90"
      />

      <div
        className="absolute inset-y-0 left-0 w-[58%] bg-[#091A2C]"
        style={{ clipPath: 'polygon(0 0, 100% 0, 82% 100%, 0 100%)' }}
      >
        {!heroImgFailed && (
          <img
            src={HERO_IMAGE_PATH}
            alt=""
            decoding="async"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-full w-full object-cover opacity-35 scale-105 blur-[2px]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-br from-[#091A2C]/90 via-[#0F2942]/80 to-[#091A2C]/95" />
        <div className="absolute inset-0">
          <Squares
            direction="diagonal"
            speed={0.26}
            squareSize={48}
            borderColor="rgba(56, 189, 248, 0.14)"
            hoverFillColor="rgba(2, 132, 199, 0.2)"
            vignetteColor="rgba(9, 26, 44, 0.65)"
            interactive
            className="opacity-85"
          />
        </div>
      </div>
    </div>
  );

  // Paso 2 de F1: Selección de empresa (adaptado tanto a móvil full-width como a desktop split-card)
  if (sesionGuardada && empresasDisponibles.length > 0) {
    return (
      <div className="min-h-[100dvh] bg-white md:bg-[#F1F5F9] flex flex-col relative overflow-x-hidden">
        {renderSplitBackdrop()}

        <div className="relative z-10 flex-1 flex flex-col md:items-center md:justify-center md:p-6 lg:p-8">
          <div className="w-full flex-1 md:flex-none md:max-w-5xl md:rounded-[28px] md:border md:border-slate-200/80 bg-white md:p-4 md:shadow-[0_24px_64px_-20px_rgba(15,41,66,0.22)] flex flex-col">
            <div className="flex-1 grid grid-cols-1 md:grid-cols-12 md:min-h-[560px]">
              {/* Encabezado visual móvil (< md) y columna izquierda desktop (md+) */}
              <div className="relative md:col-span-6 rounded-b-[28px] md:rounded-[22px] bg-[#0F2942] text-white px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 sm:p-8 flex flex-col justify-between overflow-hidden min-h-[156px] md:min-h-[528px]">
                {!heroImgFailed && (
                  <img
                    src={HERO_IMAGE_PATH}
                    alt="Terreno topográfico y linderos catastrales al amanecer"
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-[#091A2C]/85 via-[#0F2942]/65 to-[#091A2C]/95"
                />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
                  <Squares
                    direction="diagonal"
                    speed={0.22}
                    squareSize={42}
                    borderColor="rgba(125, 211, 252, 0.14)"
                    hoverFillColor="rgba(2, 132, 199, 0.18)"
                    vignetteColor="rgba(9, 26, 44, 0.35)"
                  />
                </div>

                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <SiriusEmblem size="sm" className="md:hidden border-white/25" />
                    <span className="text-sm font-semibold tracking-tight text-white">
                      <span className="md:hidden">SIRIUS · </span>Sesión verificada
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-sky-200 whitespace-nowrap">
                      <UserCheck className="h-3.5 w-3.5 text-sky-300" />
                      {empresasDisponibles.length}{' '}
                      {empresasDisponibles.length === 1 ? 'empresa' : 'empresas'}
                    </span>
                    <button
                      type="button"
                      onClick={onCerrarSesion}
                      className="md:hidden min-h-[40px] rounded-xl border border-white/25 bg-white/10 backdrop-blur-sm px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
                    >
                      Cambiar cuenta
                    </button>
                  </div>
                </div>

                <div className="relative z-10 mt-5 md:mt-8 flex items-center gap-3.5">
                  <div className="flex h-11 w-11 md:h-12 md:w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0284C7] to-[#0F2942] border border-white/30 text-sm font-bold text-white shadow-md">
                    {getUserInitials(sesionGuardada.usuario.nombre)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm md:text-base font-bold text-white truncate">
                      {sesionGuardada.usuario.nombre}
                    </div>
                    <div className="text-xs text-sky-200 truncate">
                      {sesionGuardada.usuario.email} · {empresasDisponibles.length}{' '}
                      {empresasDisponibles.length === 1 ? 'empresa' : 'empresas'}
                    </div>
                    <p className="hidden md:block mt-1 text-[11px] text-slate-200/90 leading-snug">
                      Elige tu empresa operativa para cargar el panel correspondiente a tu rol.
                    </p>
                  </div>
                </div>
              </div>

              {/* Panel blanco derecho */}
              <div className="md:col-span-6 px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-9 sm:py-8 flex flex-col justify-between bg-white">
                <div className="hidden md:flex items-center justify-between gap-3">
                  <SiriusWordmark heightClassName="h-11" />
                  <button
                    type="button"
                    onClick={onCerrarSesion}
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    Cambiar cuenta
                  </button>
                </div>

                <div className="md:my-auto py-2 md:py-6 w-full max-w-md mx-auto space-y-4 sm:space-y-5">
                  <div className="text-left md:text-center space-y-1">
                    <h1 className="text-xl sm:text-[28px] font-bold tracking-tight text-[#0F2942] text-balance">
                      <SplitText text="Selecciona tu empresa" delay={28} duration={0.45} fromY={14} />
                    </h1>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      Tu rol define las herramientas, vistas y permisos disponibles.
                    </p>
                  </div>

                  {!isOnline && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      <WifiOff className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309]" />
                      <span>Sin conexión: puedes ingresar con los datos guardados en caché local.</span>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {empresasDisponibles.map(({ empresa, rol }) => (
                      <button
                        key={empresa.id}
                        type="button"
                        onClick={() => onSeleccionarEmpresa(empresa.id)}
                        className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-4 text-left hover:border-[#0284C7] hover:bg-[#F8FAFC] active:scale-[0.99] transition-all min-h-[68px]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0284C7]">
                            <Building2 className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#0F2942] truncate">
                              {empresa.nombre}
                            </div>
                            <div className="text-xs text-[#475569] truncate">
                              RNC {empresa.rnc} · {empresa.direccionBase}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-bold text-[#0284C7]">
                            {formatRolLabel(rol)}
                          </div>
                          <div className="text-[11px] font-medium text-[#475569]">Entrar →</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <p className="pt-4 text-[11px] text-slate-400 text-center">
                  Consola unificada · Administrador · Coordinador · Técnico
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeDemoAccount = hasDemoAccounts ? cuentasDemo[safeSlideIndex] : null;
  const activeDemoMeta = activeDemoAccount
    ? getDemoRoleMeta(activeDemoAccount, safeSlideIndex)
    : null;
  const activeRoleSlide = ROLE_SLIDES[safeSlideIndex] ?? ROLE_SLIDES[0];

  return (
    <div className="min-h-[100dvh] bg-white md:bg-[#F1F5F9] flex flex-col relative overflow-x-hidden">
      {renderSplitBackdrop()}

      <div className="relative z-10 flex-1 flex flex-col md:items-center md:justify-center md:p-6 lg:p-8">
        <div className="w-full flex-1 md:flex-none md:max-w-5xl md:rounded-[28px] md:border md:border-slate-200/80 bg-white md:p-4 md:shadow-[0_24px_64px_-20px_rgba(15,41,66,0.22)] flex flex-col">
          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 md:min-h-[580px]">
            {/* Móvil (< md): encabezado hero compacto arriba para dejar todo el login visible sin scroll. Desktop (md+): columna izquierda completa */}
            <div className="relative md:col-span-6 rounded-b-[28px] md:rounded-[22px] bg-[#0F2942] text-white px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 sm:p-8 flex flex-col justify-between overflow-hidden min-h-[156px] md:min-h-[548px]">
              {!heroImgFailed && (
                <img
                  src={HERO_IMAGE_PATH}
                  alt="Terreno topográfico y linderos catastrales al amanecer"
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-[#091A2C]/85 via-[#0F2942]/55 to-[#091A2C]/95"
              />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
                <Squares
                  direction="diagonal"
                  speed={0.22}
                  squareSize={42}
                  borderColor="rgba(125, 211, 252, 0.14)"
                  hoverFillColor="rgba(2, 132, 199, 0.18)"
                  vignetteColor="rgba(9, 26, 44, 0.35)"
                />
              </div>

              {/* Barra superior de la tarjeta visual */}
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SiriusEmblem size="sm" className="md:hidden border-white/25" />
                  <div className="min-w-0">
                    <div className="md:hidden text-sm font-bold tracking-tight text-white">
                      SIRIUS
                    </div>
                    <div className="text-[11px] md:text-sm font-semibold tracking-tight text-sky-100 md:text-white/95 truncate">
                      Operación Topográfica
                    </div>
                  </div>
                </div>

                {/* Estado de red en móvil (limpio sin cápsulas ni puntos decorativos) y rol activo en desktop */}
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`md:hidden inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap ${
                      isOnline ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                    <span>{isOnline ? 'En línea' : 'Sin conexión'}</span>
                  </span>

                  <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200 whitespace-nowrap">
                    <ShieldCheck className="h-3.5 w-3.5 text-sky-300" />
                    <span>
                      {activeDemoMeta
                        ? activeDemoMeta.roleBadge
                        : formatRolLabel(activeRoleSlide.rol)}
                    </span>
                  </span>
                </div>
              </div>

              {/* Carrusel inferior de roles / perfiles piloto */}
              <div className="relative z-10 mt-5 md:mt-10 flex items-end justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 md:h-11 md:w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0284C7] to-[#0F2942] border border-white/30 text-xs font-bold text-white shadow-md">
                    {activeDemoMeta
                      ? activeDemoMeta.initials
                      : activeRoleSlide.etiquetaCorta.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-white truncate">
                      {activeDemoAccount ? activeDemoAccount.nombre : activeRoleSlide.titulo}
                    </div>
                    <p className="text-[11px] sm:text-xs text-sky-100/90 leading-snug line-clamp-1 sm:line-clamp-2">
                      {activeDemoAccount ? activeDemoAccount.descripcion : activeRoleSlide.subtitulo}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => selectSlide(safeSlideIndex - 1)}
                    aria-label="Perfil anterior"
                    title="Perfil anterior"
                    className="flex h-11 w-11 md:h-10 md:w-10 items-center justify-center rounded-full border border-white/30 bg-white/10 backdrop-blur-sm text-white hover:bg-[#0284C7] hover:border-[#0284C7] transition-colors"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => selectSlide(safeSlideIndex + 1)}
                    aria-label="Siguiente perfil"
                    title="Siguiente perfil"
                    className="flex h-11 w-11 md:h-10 md:w-10 items-center justify-center rounded-full border border-white/30 bg-white/10 backdrop-blur-sm text-white hover:bg-[#0284C7] hover:border-[#0284C7] transition-colors"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Columna derecha: panel limpio blanco de inicio de sesión */}
            <div className="md:col-span-6 px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-9 sm:py-8 flex flex-col justify-between bg-white">
              {/* Encabezado superior visible solo en desktop (en móvil ya vive en el banner superior) */}
              <div className="hidden md:flex items-center justify-between gap-3">
                <SiriusWordmark heightClassName="h-11" />

                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                    isOnline ? 'text-[#15803D]' : 'text-[#B45309]'
                  }`}
                >
                  {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                  <span>{isOnline ? 'En línea' : 'Sin conexión'}</span>
                </div>
              </div>

              {/* Bloque central del formulario */}
              <div className="md:my-auto py-1 md:py-6 w-full max-w-sm mx-auto space-y-4 sm:space-y-5">
                <div className="text-left md:text-center space-y-1">
                  <h1 className="text-2xl sm:text-[30px] font-bold tracking-tight text-[#0F2942] text-balance">
                    <SplitText text="Bienvenido a SIRIUS" delay={32} duration={0.5} fromY={16} />
                  </h1>
                  <p className="text-xs text-[#475569] leading-relaxed">
                    Accede con tu cuenta operativa para gestionar proyectos, rutas KMZ y viáticos.
                  </p>
                </div>

                {hasDemoAccounts && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#475569] text-left md:text-center">
                      Acceso rápido por rol (Modo piloto)
                    </div>
                    <div
                      role="tablist"
                      aria-label="Seleccionar cuenta demo por rol"
                      className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-1"
                    >
                      {cuentasDemo.map((cuenta, idx) => {
                        const meta = getDemoRoleMeta(cuenta, idx);
                        const isSelected = email.trim().toLowerCase() === cuenta.email.toLowerCase();
                        return (
                          <button
                            key={cuenta.email}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            onClick={() => selectSlide(idx)}
                            className={`min-h-[44px] sm:min-h-[34px] rounded-lg px-2 py-1.5 text-xs sm:text-[11px] font-semibold transition-colors truncate whitespace-nowrap ${
                              isSelected
                                ? 'bg-[#0F2942] text-white shadow-sm'
                                : 'text-[#475569] hover:text-[#0F2942] hover:bg-white'
                            }`}
                          >
                            {meta.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {!isOnline && sesionGuardada && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2 text-xs text-amber-900">
                    <div className="flex items-center gap-2 font-semibold">
                      <WifiOff className="h-4 w-4 shrink-0 text-[#B45309]" />
                      Modo sin conexión detectado
                    </div>
                    <p>
                      Existe una sesión guardada para <strong>{sesionGuardada.usuario.nombre}</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={onEntrarConCacheOffline}
                      className="w-full rounded-xl bg-[#0F2942] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#0284C7] transition-colors min-h-[44px]"
                    >
                      Entrar con caché offline
                    </button>
                  </div>
                )}

                {error && (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
                  <div>
                    <label htmlFor="auth-email" className="block font-semibold text-[#0F2942] mb-1.5">
                      Correo electrónico
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        id="auth-email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        required
                        placeholder="usuario@empresa.do"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC]/70 pl-10 pr-3.5 py-2.5 text-base md:text-xs text-[#0F2942] placeholder:text-slate-400 focus:bg-white focus:border-[#0284C7] focus:outline-none transition-colors min-h-[48px] md:min-h-[46px]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="block font-semibold text-[#0F2942] mb-1.5"
                    >
                      Contraseña
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        placeholder="Ingresa tu contraseña"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC]/70 pl-10 pr-12 py-2.5 text-base md:text-xs text-[#0F2942] placeholder:text-slate-400 focus:bg-white focus:border-[#0284C7] focus:outline-none transition-colors min-h-[48px] md:min-h-[46px]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-lg text-slate-400 hover:text-[#0F2942] hover:bg-slate-100 transition-colors"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-[#0F2942] py-3 md:py-2.5 px-4 text-sm md:text-xs font-semibold text-white hover:bg-[#0284C7] active:scale-[0.99] disabled:opacity-60 transition-all shadow-sm min-h-[48px] md:min-h-[46px]"
                  >
                    {loading ? 'Verificando acceso...' : 'Iniciar sesión'}
                  </button>
                </form>

                {isDemoActivo && (
                  <div className="space-y-2 text-center">
                    <p className="text-[11px] text-[#475569] leading-relaxed">
                      Clave piloto:{' '}
                      <span className="font-mono font-semibold text-[#0F2942]">demo123</span> · Los
                      datos locales se sincronizan automáticamente.
                    </p>
                    <button
                      type="button"
                      onClick={() => generarPdfGuiaUsoPorRol(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:border-[#0284C7] hover:text-[#0284C7] transition-colors whitespace-nowrap"
                    >
                      <FileDown className="h-3.5 w-3.5 text-[#0284C7]" />
                      Descargar guía de uso y credenciales (PDF)
                    </button>
                  </div>
                )}
              </div>

              {/* Pie discreto */}
              <p className="pt-4 text-[11px] text-slate-400 text-center">
                Consola unificada · Administrador · Coordinador · Técnico
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
