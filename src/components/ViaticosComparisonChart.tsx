import React, { useMemo } from 'react';
import { calcularGastoPorProyecto } from '../domain';
import type { Proyecto, Viatico } from '../types/domain';
import { formatRD } from '../utils/geodesy';
import { InteractiveMultiChart, type MultiChartDatum } from './InteractiveMultiChart';

interface ViaticosComparisonChartProps {
  proyectos: Proyecto[];
  viaticos: Viatico[];
  onSelectProyecto?: (proyectoId: string) => void;
  selectedProyectoId?: string | null;
}

export const ViaticosComparisonChart: React.FC<ViaticosComparisonChartProps> = ({
  proyectos,
  viaticos,
  onSelectProyecto,
  selectedProyectoId = null,
}) => {
  const { data, sinAsignarRD } = useMemo(() => {
    const gastosMap = calcularGastoPorProyecto(viaticos);
    const sinAsignar = gastosMap['sin_asignar']?.totalEjecutadoRD || 0;

    const list: MultiChartDatum[] = proyectos
      .filter((p) => p.estado !== 'cobrado')
      .map((p) => {
        const gastoReal = Math.round(gastosMap[p.id]?.totalEjecutadoRD || 0);
        const presupuesto = Math.round(p.presupuestoViaticosRD);
        const shortPart = p.codigoContrato.split('-').slice(-1)[0] || p.codigoContrato.slice(0, 8);
        return {
          id: p.id,
          label: `P-${shortPart}`,
          fullLabel: p.nombre,
          subtitle: p.codigoContrato,
          primaryValue: presupuesto,
          secondaryValue: gastoReal,
          alert: gastoReal > presupuesto,
        };
      });

    return { data: list, sinAsignarRD: sinAsignar };
  }, [proyectos, viaticos]);

  return (
    <InteractiveMultiChart
      title="Presupuesto Viáticos vs. Gasto Real (Proyectos Activos)"
      subtitle="Comparativa interactiva en RD$ · Haz clic en un proyecto para inspeccionarlo"
      data={data}
      primaryLabel="Presupuesto Viáticos"
      secondaryLabel="Gasto Real"
      primaryColor="#0F2942"
      secondaryColor="#0284C7"
      alertColor="#DC2626"
      formatValue={(v) => formatRD(v)}
      selectedId={selectedProyectoId}
      onSelectItem={onSelectProyecto}
      chartHeightClassName="h-[215px]"
      emptyMessage="No hay proyectos activos para comparar viáticos."
      headerRightExtra={
        sinAsignarRD > 0 ? (
          <div className="font-mono text-[11px] font-semibold text-[#B45309] tabular-nums whitespace-nowrap">
            Sin asignar: {formatRD(sinAsignarRD)}
          </div>
        ) : undefined
      }
    />
  );
};
