import { describe, expect, it } from 'vitest';
import {
  CREDENCIALES_PRUEBA_SIRIUS,
  generarPdfGuiaUsoPorRol,
} from '../../utils/guiaRolesPdf';

describe('Manual PDF de uso por rol y credenciales de prueba', () => {
  it('incluye credenciales para todos los roles del sistema (admin, coordinador, técnicos y cliente)', () => {
    const emails = CREDENCIALES_PRUEBA_SIRIUS.map((c) => c.email);
    expect(emails).toContain('admin@aiaservices.do');
    expect(emails).toContain('coordinador@aiaservices.do');
    expect(emails).toContain('carlos@aiaservices.do');
    expect(emails).toContain('laura@aiaservices.do');
    expect(emails).toContain('/compartido/<token>');
  });

  it('genera un PDF multipágina válido con cabecera %PDF- sin requerir DOM', () => {
    const { bytes, fileName } = generarPdfGuiaUsoPorRol(false);
    expect(fileName).toBe('SIRIUS_Guia_Uso_por_Rol_y_Credenciales.pdf');
    expect(bytes.byteLength).toBeGreaterThan(5_000);

    const header = new TextDecoder().decode(bytes.slice(0, 8));
    expect(header.startsWith('%PDF-')).toBe(true);
  });
});
