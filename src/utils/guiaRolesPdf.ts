import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatSantoDomingoAST } from './geodesy';
import { descargarPdfBytes } from './ndviPdf';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY?: number;
  };
};

export interface CredencialDemoPdf {
  rolEtiqueta: string;
  nombre: string;
  email: string;
  password: string;
  alcance: string;
}

export const CREDENCIALES_PRUEBA_SIRIUS: CredencialDemoPdf[] = [
  {
    rolEtiqueta: 'Administrador',
    nombre: 'Ing. Roberto Almonte',
    email: 'admin@aiaservices.do',
    password: 'demo123',
    alcance: 'Acceso total en AIA Services SRL + rol Coordinador en Geodesia Caribe SRL.',
  },
  {
    rolEtiqueta: 'Coordinador',
    nombre: 'Lic. Patricia Vargas',
    email: 'coordinador@aiaservices.do',
    password: 'demo123',
    alcance: 'Gestión de proyectos, cotizador KMZ, agenda, aprobación/reparto de viáticos y cobros.',
  },
  {
    rolEtiqueta: 'Técnico (Brigada 1)',
    nombre: 'Ing. Carlos Méndez',
    email: 'carlos@aiaservices.do',
    password: 'demo123',
    alcance: 'Solo rutas asignadas a su cuadrilla, bitácora GPS, fotos y viáticos propios.',
  },
  {
    rolEtiqueta: 'Técnico (Brigada 2)',
    nombre: 'Agrim. Laura Ramírez',
    email: 'laura@aiaservices.do',
    password: 'demo123',
    alcance: 'Brigada Cibao Sur (Santiago) — útil para probar aislamiento entre cuadrillas.',
  },
  {
    rolEtiqueta: 'Cliente (Sin login)',
    nombre: 'Enlace compartido',
    email: '/compartido/<token>',
    password: 'No requiere',
    alcance: 'Vista pública de cotización, mapa parcelario, NDVI y firma digital de aprobación.',
  },
];

function drawPageChrome(params: {
  doc: JsPdfWithAutoTable;
  title: string;
  subtitle: string;
  badgeText: string;
  pageW: number;
  marginX: number;
}) {
  const { doc, title, subtitle, badgeText, pageW, marginX } = params;

  // Cabecera corporativa SIRIUS
  doc.setFillColor(15, 41, 66); // #0F2942
  doc.rect(0, 0, pageW, 25, 'F');
  doc.setFillColor(2, 132, 199); // #0284C7
  doc.rect(0, 25, pageW, 1.4, 'F');

  // Emblema geométrico vectorial SIRIUS (brújula/geodesia)
  const cx = marginX + 5.5;
  const cy = 12.5;
  doc.setDrawColor(56, 189, 248);
  doc.setLineWidth(0.5);
  doc.circle(cx, cy, 4.8, 'S');
  doc.setFillColor(56, 189, 248);
  doc.triangle(cx, cy - 3.6, cx + 1.5, cy + 0.6, cx - 1.5, cy + 0.6, 'F');
  doc.setFillColor(255, 255, 255);
  doc.triangle(cx, cy + 3.6, cx + 1.3, cy + 0.6, cx - 1.3, cy + 0.6, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(title, marginX + 14, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(186, 230, 253);
  doc.text(subtitle, marginX + 14, 17.5);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text(badgeText, pageW - marginX, 12, { align: 'right' });
}

function drawSectionHeading(params: {
  doc: JsPdfWithAutoTable;
  x: number;
  y: number;
  width: number;
  titulo: string;
  acentoRgb?: [number, number, number];
}): number {
  const { doc, x, y, width, titulo, acentoRgb = [2, 132, 199] } = params;
  doc.setFillColor(acentoRgb[0], acentoRgb[1], acentoRgb[2]);
  doc.rect(x, y - 3.6, 2.2, 5.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 41, 66);
  doc.text(titulo, x + 4.5, y);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(x, y + 2.2, x + width, y + 2.2);
  return y + 6.5;
}

function drawRoleChecklistBox(params: {
  doc: JsPdfWithAutoTable;
  x: number;
  y: number;
  width: number;
  titulo: string;
  pasos: string[];
  fillRgb?: [number, number, number];
  borderRgb?: [number, number, number];
}): number {
  const {
    doc,
    x,
    y,
    width,
    titulo,
    pasos,
    fillRgb = [239, 246, 255],
    borderRgb = [191, 219, 254],
  } = params;

  const linesPerStep = pasos.map((p, idx) =>
    doc.splitTextToSize(`${idx + 1}. ${p}`, width - 10) as string[]
  );
  const totalLines = linesPerStep.reduce((acc, lines) => acc + lines.length, 0);
  const boxHeight = 11 + totalLines * 4.2 + 3;

  doc.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
  doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, width, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 41, 66);
  doc.text(titulo, x + 4.5, y + 6.5);

  let cy = y + 11.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  for (const lines of linesPerStep) {
    for (const line of lines) {
      doc.text(line, x + 5, cy);
      cy += 4.2;
    }
  }

  return y + boxHeight;
}

export function generarPdfGuiaUsoPorRol(
  descargar: boolean = true
): { bytes: Uint8Array; fileName: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  }) as JsPdfWithAutoTable;

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const ahoraAst = formatSantoDomingoAST(new Date());

  // =========================================================================
  // PÁGINA 1: PORTADA, CREDENCIALES DE PRUEBA Y MATRIZ DE PERMISOS
  // =========================================================================
  drawPageChrome({
    doc,
    title: 'SIRIUS · MANUAL DE USO POR ROL Y CREDENCIALES',
    subtitle: 'Plataforma Integral de Topografía, Geodesia, Catastro y Operaciones en Campo',
    badgeText: 'GUÍA PILOTO v1.0',
    pageW,
    marginX,
  });

  let y = 34;

  // Caja introductoria
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, y, contentW, 22, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(15, 41, 66);
  doc.text('Propósito del documento', marginX + 4.5, y + 6.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const introText = doc.splitTextToSize(
    'Esta guía describe el flujo operativo, alcance de datos y pasos recomendados para probar cada rol dentro de SIRIUS. En el entorno piloto puedes cambiar de rol desde el selector rápido de la pantalla de acceso o ingresando manualmente el correo y contraseña indicados abajo. Los cambios se almacenan localmente y sincronizan al estar en línea.',
    contentW - 9
  );
  doc.text(introText, marginX + 4.5, y + 11.2);

  y += 28;
  y = drawSectionHeading({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: '1. Credenciales de Acceso para Pruebas (Modo Piloto)',
  });

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Rol / Perfil', 'Usuario', 'Correo / Ruta', 'Clave', 'Alcance de Prueba']],
    body: CREDENCIALES_PRUEBA_SIRIUS.map((c) => [
      c.rolEtiqueta,
      c.nombre,
      c.email,
      c.password,
      c.alcance,
    ]),
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 2.5,
      textColor: [15, 41, 66],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 26 },
      1: { cellWidth: 31 },
      2: { font: 'courier', cellWidth: 50 },
      3: { font: 'courier', fontStyle: 'bold', halign: 'center', cellWidth: 18 },
      4: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y + 40) + 8;
  y = drawSectionHeading({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: '2. Matriz Comparativa de Módulos y Permisos por Rol',
  });

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Capacidad / Módulo del Sistema', 'Admin', 'Coordinador', 'Técnico', 'Cliente']],
    body: [
      ['Configuración central, tarifas con vigencia y RNC empresa', 'Total', 'Sin acceso', 'Sin acceso', 'Sin acceso'],
      ['Gestión de usuarios, roles y delegación de viáticos', 'Total', 'Sin acceso', 'Sin acceso', 'Sin acceso'],
      ['Proyectos, contratos, estados y registro de cobros', 'Total', 'Total', 'Sin acceso', 'Solo su enlace'],
      ['Cotizador KMZ/KML, rutas OSM y clima operativo', 'Total', 'Total', 'Sin acceso', 'Sin acceso'],
      ['Agenda de cuadrillas, vehículos, GNSS y conflictos', 'Total', 'Total', 'Solo lectura', 'Sin acceso'],
      ['Visor cartográfico KMZ / planos DWG / satélite NDVI', 'Total', 'Total', 'Solo asignadas', 'Lectura enlace'],
      ['Aprobación y reparto exacto de viáticos por proyecto', 'Total', 'Total', 'Sin acceso', 'Sin acceso'],
      ['Captura de viáticos, recibos IA y cálculo GPS ruta', 'Total', 'Total', 'Propios', 'Sin acceso'],
      ['Bitácora de campo, fotos geotagged y geocerca', 'Supervisión', 'Supervisión', 'Ejecución', 'Solo hitos'],
      ['Auditoría inmutable, alertas y enlaces públicos', 'Total', 'Total', 'Alertas propias', 'Firma digital'],
      ['Visibilidad de montos de contrato y cotizaciones', 'Visible', 'Visible', 'Oculto', 'Solo su oferta'],
    ],
    theme: 'striped',
    styles: {
      fontSize: 7.7,
      cellPadding: 2.2,
      textColor: [15, 41, 66],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 'auto' },
      1: { halign: 'center', cellWidth: 23 },
      2: { halign: 'center', cellWidth: 27 },
      3: { halign: 'center', cellWidth: 28 },
      4: { halign: 'center', cellWidth: 30 },
    },
  });

  // =========================================================================
  // PÁGINA 2: GUÍA DEL ROL ADMINISTRADOR
  // =========================================================================
  doc.addPage();
  drawPageChrome({
    doc,
    title: 'ROL 1 · ADMINISTRADOR DEL SISTEMA',
    subtitle: 'Credencial: admin@aiaservices.do / demo123 · Gobierno multi-empresa, tarifas, auditoría y control total',
    badgeText: 'PERFIL ADMIN',
    pageW,
    marginX,
  });

  y = 34;
  y = drawSectionHeading({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: 'Alcance y Módulos Exclusivos del Administrador',
  });

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Módulo (Menú)', 'Qué hace este módulo', 'Acciones exclusivas / Reglas clave']],
    body: [
      [
        'Inicio + Puesta en Marcha',
        'Tablero ejecutivo con KPIs del día, rutas activas y asistente de configuración inicial.',
        'Reiniciar o completar pasos del onboarding corporativo y cambiar entre empresas asignadas.',
      ],
      [
        'Configuración Central',
        'Parámetros base de la empresa, coordenadas UTM de oficina, catálogo de tarifas, cargos y feriados.',
        'EXCLUSIVO ADMIN: Toda tarifa de servicio, combustible o tope de viático guarda historial con "vigenciaDesde" sin alterar cotizaciones pasadas.',
      ],
      [
        'Usuarios y Delegación',
        'Control de acceso de usuarios por empresa y delegación temporal de aprobación de viáticos.',
        'EXCLUSIVO ADMIN: Asigna roles (Admin, Coordinador, Técnico), vincula personal a cuentas y habilita delegados auditados.',
      ],
      [
        'Proyectos y Presupuestos',
        'Carpeta por cliente, importación Excel, emisión de cotizaciones PDF, enlaces públicos y cobros.',
        'Controla presupuesto de viáticos vs. ejecutado real y registra cobros/revocación de enlaces externos.',
      ],
      [
        'Cotizador KMZ + Clima',
        'Carga archivos .KMZ/.KML, calcula distancia vial en OpenStreetMap y evalúa viabilidad climática.',
        'Integra pronóstico de 3/7/14 días y ventanas 06:00-18:00 según servicio (Dron/LiDAR, RTK, Deslinde, Ingeniería).',
      ],
      [
        'Visor KMZ / DWG / NDVI',
        'Inspección cartográfica de polígonos UTM 19N, planos AutoCAD .DWG/.DXF y análisis satelital NDVI.',
        'Genera reportes técnicos NDVI en PDF con historial multitemporal e interpretación agronómica/topográfica.',
      ],
      [
        'Viáticos, Catálogos y Auditoría',
        'Aprobación/reparto exacto de gastos, lectura IA de recibos, flota/equipos y bitácora de eventos.',
        'Consulta registro inmutable de cada cambio de tarifa, excepción de conflicto y aprobación ejecutada.',
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.9,
      cellPadding: 2.5,
      textColor: [15, 41, 66],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 38 },
      1: { cellWidth: 72 },
      2: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y + 60) + 8;
  drawRoleChecklistBox({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: 'Guion paso a paso para probar el rol Administrador (5 pruebas clave)',
    pasos: [
      'Inicia sesión con admin@aiaservices.do (clave demo123) y verifica en la barra superior la opción para cambiar entre AIA Services SRL y Geodesia Caribe SRL.',
      'Entra a Configuración -> Tarifas y vigencias y crea una actualización de precio por servicio o combustible; confirma que se conserva la versión histórica previa.',
      'Ve a Configuración -> Usuarios y roles para inspeccionar membresías, o abre Auditoría para revisar el historial de cambios y centro de alertas operativas.',
      'Abre Cotizador, importa o selecciona un polígono KMZ/KML y cambia la fecha operativa para validar el panel Bento de clima (3/7/14 días y salud por servicio).',
      'Ingresa a Proyectos, genera un enlace público de cliente (/compartido/<token>) y exporta el PDF de cotización para validar la salida documental.',
    ],
  });

  // =========================================================================
  // PÁGINA 3: GUÍA DEL ROL COORDINADOR
  // =========================================================================
  doc.addPage();
  drawPageChrome({
    doc,
    title: 'ROL 2 · COORDINADOR OPERATIVO',
    subtitle: 'Credencial: coordinador@aiaservices.do / demo123 · Logística, agenda, cotizaciones, viáticos y cobros',
    badgeText: 'PERFIL COORDINADOR',
    pageW,
    marginX,
  });

  y = 34;
  y = drawSectionHeading({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: 'Flujo de Trabajo del Coordinador en SIRIUS',
    acentoRgb: [14, 116, 144],
  });

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Área Operativa', 'Tareas principales del Coordinador', 'Controles y Validaciones']],
    body: [
      [
        'Proyectos y Clientes',
        'Registra nuevos clientes y proyectos, cambia estados (Cotizado -> Aprobado -> Entregado -> Cobrado) y registra pagos.',
        'Valida presupuesto de viáticos contra lo ejecutado y comparte el enlace público con el cliente.',
      ],
      [
        'Agenda y Asignaciones',
        'Programa brigadas, vehículos y equipos GNSS en fechas continuas desde vista diaria o semanal.',
        'Bloquea choques de recursos y vehículos en mantenimiento; las excepciones exigen motivo obligatorio auditado.',
      ],
      [
        'Cotizador KMZ y Presupuestos',
        'Carga parcelas KMZ/KML para calcular rutas en OpenStreetMap, combustible, peajes y servicios sumatorios.',
        'Aplica el cálculo directamente al proyecto usando las tarifas vigentes configuradas por el Admin.',
      ],
      [
        'Viáticos y Reparto Exacto',
        'Revisa comprobantes subidos por los técnicos (foto + análisis IA), aprueba o rechaza con motivo.',
        'El reparto entre proyectos o "Sin asignar" exige cuadrar el 100% exacto del monto antes de guardar; permite exportar CSV/PDF.',
      ],
      [
        'Visor KMZ / DWG / Satélite',
        'Consulta vértices UTM 19N, clima actual en la parcela, bitácoras de campo y reportes NDVI.',
        'Supervisa el cierre de servicios técnicos ("En campo" -> "Procesando") y revisa fotos georreferenciadas.',
      ],
      [
        'Límites frente al Admin',
        'No visualiza ni modifica Configuración Central, tarifas maestras, roles de usuarios ni delegación.',
        'En Catálogos puede operar recursos diarios, pero las tarifas base permanecen en modo lectura.',
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.9,
      cellPadding: 2.5,
      textColor: [15, 41, 66],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 40 },
      1: { cellWidth: 74 },
      2: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y + 60) + 8;
  drawRoleChecklistBox({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: 'Guion paso a paso para probar el rol Coordinador (5 pruebas clave)',
    pasos: [
      'Inicia sesión con coordinador@aiaservices.do (clave demo123) y confirma que el menú oculta el módulo Configuración.',
      'Abre Agenda e intenta asignar un vehículo o cuadrilla en fechas ya ocupadas (o en mantenimiento) para verificar la detección automática de conflictos.',
      'Entra a Viáticos, selecciona un gasto en estado Pendiente, reparte su monto entre dos proyectos verificando la suma exacta al 100% y apruébalo.',
      'Abre Presupuestos o Cotizador para vincular un KMZ y observar cómo cambia el cálculo de viento/lluvia por servicio para la fecha planificada.',
      'En Proyectos, selecciona un proyecto aprobado o entregado y registra un cobro o abre su pestaña de Reporte de Viáticos PDF.',
    ],
    fillRgb: [240, 253, 250],
    borderRgb: [153, 246, 228],
  });

  // =========================================================================
  // PÁGINA 4: GUÍA DEL ROL TÉCNICO DE CAMPO + CLIENTE EXTERNO
  // =========================================================================
  doc.addPage();
  drawPageChrome({
    doc,
    title: 'ROL 3 · TÉCNICO DE CAMPO Y VISTA CLIENTE',
    subtitle: 'Credenciales: carlos@aiaservices.do / laura@aiaservices.do (demo123) · Móvil-first, offline PWA y geocerca',
    badgeText: 'CAMPO & CLIENTE',
    pageW,
    marginX,
  });

  y = 34;
  y = drawSectionHeading({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: 'Módulos y Reglas del Técnico de Campo (Datos Sanitizados)',
    acentoRgb: [21, 128, 61],
  });

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Vista del Técnico', 'Qué puede hacer en campo', 'Restricciones y funcionamiento Offline']],
    body: [
      [
        'Hoy en Campo',
        'Visualiza únicamente las rutas asignadas a su cuadrilla para el día actual, vehículos, GNSS y botón rápido Reportar.',
        'Privacidad estricta: no ve valor de contrato, cotizaciones ni montos de peajes/combustible.',
      ],
      [
        'Mis Rutas + Detalle Parcelario',
        'Abre el polígono UTM 19N en el mapa, consulta el clima actual de la parcela (Hoy) y verifica distancia de geocerca GPS.',
        'Permite cambiar estado a "En campo" y cerrar a "Procesando" (requiere al menos 1 nota de bitácora previa).',
      ],
      [
        'Bitácora + Fotos Geotagged',
        'Registra hitos, monumentación, observaciones de colindancia y fotografías comprimidas asociadas al servicio.',
        'Si no hay señal celular, las fotos y notas se encolan en local y sincronizan automáticamente al reconectar.',
      ],
      [
        'Mis Viáticos + GPS Ruta',
        'Sube recibos con foto (análisis IA), usa tarifas rápidas por cargo o calcula combustible por distancia GPS real.',
        'Puede editar o eliminar sus propios viáticos únicamente mientras permanezcan en estado "Pendiente".',
      ],
      [
        'Mi Agenda Semanal',
        'Consulta el calendario de su cuadrilla, días asignados y rutas próximas sin acceso a otras brigadas.',
        'Inicia sesión con carlos@aiaservices.do y luego con laura@aiaservices.do para comprobar el aislamiento por brigada.',
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 7.8,
      cellPadding: 2.3,
      textColor: [15, 41, 66],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
      valign: 'top',
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 38 },
      1: { cellWidth: 74 },
      2: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y + 55) + 7;
  y = drawSectionHeading({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: 'Vista Pública del Cliente (/compartido/<token>) y Prueba Integral End-to-End',
    acentoRgb: [2, 132, 199],
  });

  drawRoleChecklistBox({
    doc,
    x: marginX,
    y,
    width: contentW,
    titulo: 'Flujo completo sugerido para validar la plataforma entre todos los roles',
    pasos: [
      'Como Técnico (carlos@aiaservices.do): entra a Hoy en Campo -> abre una ruta -> revisa el Clima Actual de la parcela -> registra 1 nota de bitácora y reporta un viático con tarifa rápida o GPS Ruta.',
      'Cambia de cuenta a Laura (laura@aiaservices.do): verifica que solo aparecen las rutas de la Brigada Cibao Sur en Santiago y no los registros de Carlos.',
      'Como Coordinador (coordinador@aiaservices.do): aprueba el viático reportado por Carlos repartiendo el 100% al proyecto, y revisa la bitácora registrada.',
      'Como Admin (admin@aiaservices.do): entra a Auditoría para validar la traza completa y en Proyectos genera un enlace público de cliente.',
      'Sin iniciar sesión (o en otra pestaña), abre la URL /compartido/<token>: revisa el mapa, NDVI y oferta, firma la aprobación digital y descarga el PDF de cotización.',
    ],
  });

  // Pie de página uniforme en todas las páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageH - 13, pageW - marginX, pageH - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SIRIUS · Manual de Uso por Rol y Credenciales Piloto · Generado ${ahoraAst}`,
      marginX,
      pageH - 8
    );
    doc.text(`Página ${p} de ${totalPages}`, pageW - marginX, pageH - 8, {
      align: 'right',
    });
  }

  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const fileName = 'SIRIUS_Guia_Uso_por_Rol_y_Credenciales.pdf';

  if (descargar) {
    descargarPdfBytes(bytes, fileName);
  }

  return { bytes, fileName };
}
