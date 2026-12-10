import React, { useEffect, useState } from 'react';
import { localResolutorEnlace } from '../data/ResolutorEnlace';
import { MENSAJE_ENLACE_NO_DISPONIBLE, type VistaClienteProyecto } from '../domain';
import { VistaPublicaCliente } from '../components/VistaPublicaCliente';

const PUBLIC_SHARE_REGEX = /^\/compartido\/([A-Za-z0-9_-]+)\/?$/;

export function parsePublicShareToken(pathname: string): string | null {
  const match = pathname.match(PUBLIC_SHARE_REGEX);
  return match ? match[1] : null;
}

interface PublicShareRouteProps {
  token: string;
}

export const PublicShareRoute: React.FC<PublicShareRouteProps> = ({ token }) => {
  const [state, setState] = useState<{
    loading: boolean;
    disponible: boolean;
    mensaje?: string;
    vista?: VistaClienteProyecto;
  }>({ loading: true, disponible: false });

  useEffect(() => {
    let active = true;
    setState({ loading: true, disponible: false });

    localResolutorEnlace
      .resolverEnlace(token)
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setState({
            loading: false,
            disponible: true,
            vista: res.datos,
          });
        } else {
          setState({
            loading: false,
            disponible: false,
            mensaje: res.error,
          });
        }
      })
      .catch(() => {
        if (!active) return;
        setState({
          loading: false,
          disponible: false,
          mensaje: MENSAJE_ENLACE_NO_DISPONIBLE,
        });
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleEnviarRespuesta = async (input: {
    decision: 'aprobado' | 'observaciones';
    nombreFirmante: string;
    cargoORelacion?: string;
    comentario?: string;
    firmaDataUrl?: string;
  }) => {
    const res = await localResolutorEnlace.registrarRespuestaCliente(token, input);
    if (!res.ok) {
      return { ok: false as const, error: res.error };
    }
    setState((prev) => ({
      ...prev,
      loading: false,
      disponible: true,
      vista: res.datos,
    }));
    return { ok: true as const };
  };

  return (
    <VistaPublicaCliente
      loading={state.loading}
      disponible={state.disponible}
      mensajeError={state.mensaje}
      vista={state.vista}
      onEnviarRespuesta={handleEnviarRespuesta}
    />
  );
};
