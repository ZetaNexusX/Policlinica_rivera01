const PDFDocument = require("pdfkit");
const dayjs = require("dayjs");
const { construirTarjetasPorTipo } = require("./reportesQueriesService");

const ANCHO_A4 = 595.28;
const ALTO_A4 = 841.89;
const MARGEN_IZQ = 40;
const MARGEN_DER = 40;
const ANCHO_CONTENIDO = ANCHO_A4 - MARGEN_IZQ - MARGEN_DER; // 515.28
const INICIO_CONTENIDO = 82;
const LIMITE_INFERIOR = 788;

const COLOR_PRIMARIO = "#1d5c63";
const COLOR_OSCURO = "#1e293b";
const COLOR_TEXTO = "#334155";
const COLOR_GRIS = "#64748b";
const COLOR_BORDE = "#cbd5e1";
const COLOR_FONDO_SUAVE = "#f1f5f9";
const COLOR_FONDO_FILA = "#f8fafc";

function textoSeguro(valor) {
  if (valor === undefined || valor === null || valor === "") return "—";
  return String(valor).replace(/\r?\n/g, " ");
}

function monedaBs(valor) {
  const num = Number(valor || 0);
  return `${Number.isFinite(num) ? num.toFixed(2) : "0.00"} Bs`;
}

function tarjetasResumenPorTipo(tipo, datos) {
  return construirTarjetasPorTipo(tipo, datos).map((t) => [t.etiqueta, String(t.valor ?? 0)]);
}

function subtablasPorTipo(tipo, datos) {
  const r = datos.resumen || {};
  const subtablas = [];

  if (tipo === "pacientes") {
    if ((r.por_sexo || []).length) {
      subtablas.push({
        titulo: "Distribución de pacientes por sexo",
        columnas: [["sexo", "Sexo"], ["cantidad", "Cantidad de pacientes"]],
        items: r.por_sexo
      });
    }
    if ((r.por_mes || []).length) {
      subtablas.push({
        titulo: "Pacientes registrados por mes",
        columnas: [["etiqueta", "Mes"], ["cantidad", "Pacientes registrados"]],
        items: r.por_mes
      });
    }
  } else if (tipo === "consultas") {
    if ((r.por_profesional || []).length) {
      subtablas.push({
        titulo: "Consultas por profesional",
        columnas: [["profesional", "Profesional"], ["especialidad", "Especialidad"], ["cantidad", "Consultas"]],
        items: r.por_profesional
      });
    }
    if ((r.por_especialidad || []).length) {
      subtablas.push({
        titulo: "Consultas por especialidad",
        columnas: [["especialidad", "Especialidad"], ["cantidad", "Consultas"], ["porcentaje", "Porcentaje (%)"]],
        items: r.por_especialidad.map((x) => ({ ...x, porcentaje: `${x.porcentaje}%` }))
      });
    }
    if ((r.por_mes || []).length) {
      subtablas.push({
        titulo: "Consultas por mes",
        columnas: [["etiqueta", "Mes"], ["cantidad", "Consultas"]],
        items: r.por_mes
      });
    }
  } else if (tipo === "citas") {
    if ((r.por_estado || []).length) {
      subtablas.push({
        titulo: "Citas por estado",
        columnas: [["estado", "Estado"], ["cantidad", "Cantidad"], ["porcentaje", "Porcentaje (%)"]],
        items: r.por_estado.map((x) => ({ ...x, porcentaje: `${x.porcentaje}%` }))
      });
    }
    if ((r.por_profesional || []).length) {
      subtablas.push({
        titulo: "Citas por profesional",
        columnas: [
          ["profesional", "Profesional"],
          ["especialidad", "Especialidad"],
          ["total", "Total"],
          ["atendidas", "Atendidas"],
          ["pendientes", "Pendientes"],
          ["canceladas", "Canceladas"]
        ],
        items: r.por_profesional
      });
    }
  } else if (tipo === "pagos") {
    if ((r.ingresos_por_anio || []).length) {
      subtablas.push({
        titulo: "Ingresos por año",
        columnas: [["anio", "Año"], ["cantidad", "Pagos"], ["total", "Ingresos (Bs)"]],
        items: r.ingresos_por_anio.map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))
      });
    }
    if ((r.ingresos_por_mes || []).length) {
      subtablas.push({
        titulo: "Ingresos por mes",
        columnas: [["etiqueta", "Mes"], ["cantidad", "Pagos"], ["total", "Ingresos (Bs)"]],
        items: r.ingresos_por_mes.map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))
      });
    }
    if ((r.ingresos_por_dia || []).length) {
      subtablas.push({
        titulo: "Ingresos por día (últimos registros)",
        columnas: [["fecha", "Fecha"], ["cantidad", "Pagos"], ["total", "Ingresos (Bs)"]],
        items: r.ingresos_por_dia.map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))
      });
    }
    if ((r.pagos_por_servicio || []).length) {
      subtablas.push({
        titulo: "Pagos por servicio",
        columnas: [["servicio", "Servicio / Concepto"], ["cantidad", "Pagos"], ["total", "Total (Bs)"]],
        items: r.pagos_por_servicio.map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))
      });
    }
    if ((r.pagos_por_profesional || []).length) {
      subtablas.push({
        titulo: "Pagos por profesional",
        columnas: [["profesional", "Profesional"], ["especialidad", "Especialidad"], ["cantidad", "Pagos"], ["total", "Total (Bs)"]],
        items: r.pagos_por_profesional.map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))
      });
    }
  } else if (tipo === "medicamentos") {
    if ((r.por_tipo || []).length) {
      subtablas.push({
        titulo: "Medicamentos por categoría",
        columnas: [["tipo", "Tipo"], ["cantidad_medicamentos", "Medicamentos"], ["unidades_utilizadas", "Unidades usadas"]],
        items: r.por_tipo
      });
    }
  } else if (tipo === "tratamientos") {
    if ((r.por_profesional || []).length) {
      subtablas.push({
        titulo: "Tratamientos por profesional",
        columnas: [["profesional", "Profesional"], ["especialidad", "Especialidad"], ["cantidad", "Tratamientos"], ["total_costo", "Costo total (Bs)"]],
        items: r.por_profesional.map((x) => ({ ...x, total_costo: Number(x.total_costo).toFixed(2) }))
      });
    }
  } else if (tipo === "recetas") {
    if ((r.por_profesional || []).length) {
      subtablas.push({
        titulo: "Recetas emitidas por profesional",
        columnas: [["profesional", "Profesional"], ["especialidad", "Especialidad"], ["cantidad", "Recetas"]],
        items: r.por_profesional
      });
    }
  } else if (tipo === "medicamentos_tratamientos") {
    if ((r.tratamientos_realizados || []).length) {
      subtablas.push({
        titulo: "Tratamientos realizados",
        columnas: [
          ["fecha", "Fecha"],
          ["nombre_tratamiento", "Tratamiento"],
          ["paciente", "Paciente"],
          ["profesional", "Profesional"],
          ["sesiones", "Sesiones"],
          ["costo", "Costo (Bs)"],
          ["estado", "Estado"]
        ],
        items: r.tratamientos_realizados
      });
    }
    if ((r.recetas_medicas || []).length) {
      subtablas.push({
        titulo: "Recetas médicas registradas",
        columnas: [
          ["fecha", "Fecha"],
          ["paciente", "Paciente"],
          ["profesional", "Profesional"],
          ["id_consulta", "Consulta"],
          ["indicaciones", "Indicaciones"]
        ],
        items: r.recetas_medicas
      });
    }
  } else if (tipo === "general") {
    if ((r.por_especialidad || []).length) {
      subtablas.push({
        titulo: "Consultas por especialidad",
        columnas: [["etiqueta", "Especialidad"], ["cantidad", "Consultas"]],
        items: r.por_especialidad
      });
    }
    if ((r.por_estado_citas || []).length) {
      subtablas.push({
        titulo: "Resumen de citas por estado",
        columnas: [["etiqueta", "Estado"], ["cantidad", "Cantidad"]],
        items: r.por_estado_citas
      });
    }
  }

  return subtablas;
}

function calcularAnchosColumnas(columnas) {
  const pesos = columnas.map(([campo]) => {
    const c = String(campo).toLowerCase();
    if (["indicaciones", "diagnostico", "motivo", "detalle", "descripcion"].includes(c)) return 2.3;
    if (["paciente", "profesional", "nombre_tratamiento", "servicio", "concepto"].includes(c)) return 1.7;
    if (["especialidad", "nombre", "origen", "tipo_movimiento"].includes(c)) return 1.3;
    if (["hora", "ci", "sexo", "sesiones", "id_consulta", "anio"].includes(c)) return 0.75;
    if (["fecha", "fecha_pago", "fecha_consulta", "fecha_nacimiento", "fecha_registro", "telefono", "estado", "metodo_pago"].includes(c)) return 0.95;
    return 1.0;
  });
  const totalPesos = pesos.reduce((a, b) => a + b, 0) || 1;
  return pesos.map((p) => (p / totalPesos) * ANCHO_CONTENIDO);
}

function asegurarEspacio(doc, yActual, alturaNecesaria) {
  if (yActual + alturaNecesaria <= LIMITE_INFERIOR) return yActual;
  doc.addPage();
  return INICIO_CONTENIDO;
}

function dibujarTituloSeccion(doc, y, titulo) {
  y = asegurarEspacio(doc, y, 26);
  doc.save();
  doc.fillColor(COLOR_PRIMARIO).font("Helvetica-Bold").fontSize(11.5);
  doc.text(titulo, MARGEN_IZQ, y, { width: ANCHO_CONTENIDO });
  const nuevaY = y + doc.heightOfString(titulo, { width: ANCHO_CONTENIDO }) + 3;
  doc.moveTo(MARGEN_IZQ, nuevaY).lineTo(MARGEN_IZQ + ANCHO_CONTENIDO, nuevaY).strokeColor(COLOR_PRIMARIO).lineWidth(0.8).stroke();
  doc.restore();
  return nuevaY + 8;
}

function dibujarMetadatos(doc, y, datos, usuario) {
  const filtros = datos.filtrosAplicados || {};
  const lineas = [
    ["Período consultado:", filtros.periodo || "Todo el historial registrado"],
    ["Especialidad:", filtros.especialidad || "Todas las especialidades"],
    ["Profesional:", filtros.profesional || "Todos los profesionales"],
    ["Generado por:", usuario?.nombre_completo ? `${usuario.nombre_completo} (${usuario.rol})` : "Sistema"]
  ];
  if (filtros.q) lineas.push(["Filtro de búsqueda:", filtros.q]);

  const alturaCaja = 14 + lineas.length * 14;
  y = asegurarEspacio(doc, y, alturaCaja + 8);

  doc.save();
  doc.roundedRect(MARGEN_IZQ, y, ANCHO_CONTENIDO, alturaCaja, 4).fillAndStroke(COLOR_FONDO_SUAVE, COLOR_BORDE);
  let cursorY = y + 8;
  lineas.forEach(([etiq, val]) => {
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(COLOR_OSCURO).text(etiq, MARGEN_IZQ + 10, cursorY, { width: 110 });
    doc.font("Helvetica").fontSize(8.5).fillColor(COLOR_TEXTO).text(textoSeguro(val), MARGEN_IZQ + 122, cursorY, { width: ANCHO_CONTENIDO - 132 });
    cursorY += 14;
  });
  doc.restore();
  return y + alturaCaja + 14;
}

function dibujarTarjetasKpi(doc, y, tarjetas) {
  if (!tarjetas.length) return y;
  y = dibujarTituloSeccion(doc, y, "Resumen estadístico");

  const porFila = Math.min(3, tarjetas.length);
  const gap = 8;
  const anchoTarjeta = (ANCHO_CONTENIDO - gap * (porFila - 1)) / porFila;
  const altoTarjeta = 44;

  for (let i = 0; i < tarjetas.length; i += porFila) {
    y = asegurarEspacio(doc, y, altoTarjeta + 8);
    const grupo = tarjetas.slice(i, i + porFila);
    grupo.forEach(([etiqueta, valor], idx) => {
      const x = MARGEN_IZQ + idx * (anchoTarjeta + gap);
      doc.save();
      doc.roundedRect(x, y, anchoTarjeta, altoTarjeta, 3).fillAndStroke("#ffffff", COLOR_BORDE);
      doc.rect(x, y, 3.5, altoTarjeta).fill(COLOR_PRIMARIO);
      doc.font("Helvetica-Bold").fontSize(13).fillColor(COLOR_OSCURO).text(textoSeguro(valor), x + 10, y + 8, { width: anchoTarjeta - 16, ellipsis: true });
      doc.font("Helvetica").fontSize(8).fillColor(COLOR_GRIS).text(textoSeguro(etiqueta), x + 10, y + 26, { width: anchoTarjeta - 16, ellipsis: true });
      doc.restore();
    });
    y += altoTarjeta + 8;
  }
  return y + 6;
}

function dibujarTabla(doc, y, titulo, columnas, items) {
  y = dibujarTituloSeccion(doc, y, titulo);

  if (!items || !items.length) {
    y = asegurarEspacio(doc, y, 30);
    doc.save();
    doc.roundedRect(MARGEN_IZQ, y, ANCHO_CONTENIDO, 26, 3).fillAndStroke(COLOR_FONDO_SUAVE, COLOR_BORDE);
    doc.font("Helvetica-Oblique").fontSize(9).fillColor(COLOR_GRIS)
      .text("No se encontraron registros para los filtros seleccionados.", MARGEN_IZQ + 10, y + 8, { width: ANCHO_CONTENIDO - 20 });
    doc.restore();
    return y + 36;
  }

  const anchos = calcularAnchosColumnas(columnas);
  const padX = 4;
  const padY = 5;

  function dibujarCabecera(yCabecera) {
    doc.save();
    doc.font("Helvetica-Bold").fontSize(8);
    const alturas = columnas.map(([, etiq], idx) => doc.heightOfString(etiq, { width: anchos[idx] - padX * 2 }));
    const altoCab = Math.max(20, Math.max(...alturas) + padY * 2);

    doc.rect(MARGEN_IZQ, yCabecera, ANCHO_CONTENIDO, altoCab).fill(COLOR_PRIMARIO);
    let x = MARGEN_IZQ;
    columnas.forEach(([, etiq], idx) => {
      doc.fillColor("#ffffff").text(etiq, x + padX, yCabecera + padY, {
        width: anchos[idx] - padX * 2,
        align: "left"
      });
      x += anchos[idx];
    });
    doc.restore();
    return yCabecera + altoCab;
  }

  y = asegurarEspacio(doc, y, 42);
  y = dibujarCabecera(y);

  items.forEach((item, filaIdx) => {
    doc.font("Helvetica").fontSize(8);
    const textos = columnas.map(([campo]) => textoSeguro(item[campo]));
    const alturas = textos.map((txt, idx) => doc.heightOfString(txt, { width: anchos[idx] - padX * 2 }));
    const altoFila = Math.max(18, Math.max(...alturas) + padY * 2);

    if (y + altoFila > LIMITE_INFERIOR) {
      doc.addPage();
      y = INICIO_CONTENIDO;
      y = dibujarCabecera(y);
    }

    doc.save();
    if (filaIdx % 2 === 1) {
      doc.rect(MARGEN_IZQ, y, ANCHO_CONTENIDO, altoFila).fill(COLOR_FONDO_FILA);
    }
    doc.moveTo(MARGEN_IZQ, y + altoFila).lineTo(MARGEN_IZQ + ANCHO_CONTENIDO, y + altoFila)
      .strokeColor("#e2e8f0").lineWidth(0.5).stroke();

    let x = MARGEN_IZQ;
    textos.forEach((txt, idx) => {
      doc.fillColor(COLOR_OSCURO).font("Helvetica").fontSize(8)
        .text(txt, x + padX, y + padY, { width: anchos[idx] - padX * 2, align: "left" });
      x += anchos[idx];
    });
    doc.restore();
    y += altoFila;
  });

  return y + 14;
}

function dibujarGraficos(doc, y, graficos) {
  if (!graficos || !graficos.length) return y;
  y = dibujarTituloSeccion(doc, y, "Gráficos estadísticos");

  const anchoImg = 460;
  const altoImg = 254;
  const xImg = MARGEN_IZQ + (ANCHO_CONTENIDO - anchoImg) / 2;

  for (const graf of graficos) {
    if (graf.vacio || !graf.buffer) {
      const altoAviso = 48;
      y = asegurarEspacio(doc, y, altoAviso + 10);
      doc.save();
      doc.roundedRect(MARGEN_IZQ, y, ANCHO_CONTENIDO, altoAviso, 4).fillAndStroke(COLOR_FONDO_SUAVE, COLOR_BORDE);
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor(COLOR_PRIMARIO)
        .text(graf.titulo, MARGEN_IZQ + 10, y + 8, { width: ANCHO_CONTENIDO - 20 });
      doc.font("Helvetica-Oblique").fontSize(8.5).fillColor(COLOR_GRIS)
        .text(graf.mensaje || "No hay información suficiente para generar el gráfico.", MARGEN_IZQ + 10, y + 24, { width: ANCHO_CONTENIDO - 20 });
      doc.restore();
      y += altoAviso + 10;
      continue;
    }

    y = asegurarEspacio(doc, y, altoImg + 14);
    doc.save();
    doc.roundedRect(xImg - 4, y - 2, anchoImg + 8, altoImg + 4, 4).strokeColor(COLOR_BORDE).lineWidth(0.7).stroke();
    doc.image(graf.buffer, xImg, y, { fit: [anchoImg, altoImg], align: "center", valign: "center" });
    doc.restore();
    y += altoImg + 12;
  }

  return y + 4;
}

function aplicarEncabezadoYPie(doc, tituloReporte, fechaGeneracion) {
  const rango = doc.bufferedPageRange();
  const totalPaginas = rango.count;

  for (let i = 0; i < totalPaginas; i += 1) {
    doc.switchToPage(rango.start + i);
    // Evita saltos automáticos de página al dibujar encabezados/pies en páginas ya creadas.
    doc.page.margins.top = 0;
    doc.page.margins.bottom = 0;

    // Encabezado
    doc.save();
    doc.rect(0, 0, ANCHO_A4, 8).fill(COLOR_PRIMARIO);
    doc.font("Helvetica-Bold").fontSize(13).fillColor(COLOR_PRIMARIO)
      .text("POLICLÍNICA RIVERA - COCHABAMBA", MARGEN_IZQ, 20, { width: 320, lineBreak: false });
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(COLOR_OSCURO)
      .text(tituloReporte, MARGEN_IZQ, 38, { width: 320, lineBreak: false });

    doc.font("Helvetica").fontSize(8.5).fillColor(COLOR_GRIS)
      .text(`Fecha de generación: ${fechaGeneracion}`, MARGEN_IZQ + 310, 23, { width: ANCHO_CONTENIDO - 310, align: "right", lineBreak: false });
    doc.font("Helvetica").fontSize(8).fillColor(COLOR_GRIS)
      .text("Documento oficial de gestión clínica", MARGEN_IZQ + 310, 38, { width: ANCHO_CONTENIDO - 310, align: "right", lineBreak: false });

    doc.moveTo(MARGEN_IZQ, 60).lineTo(MARGEN_IZQ + ANCHO_CONTENIDO, 60)
      .strokeColor(COLOR_PRIMARIO).lineWidth(1.2).stroke();

    // Pie de página
    doc.moveTo(MARGEN_IZQ, 804).lineTo(MARGEN_IZQ + ANCHO_CONTENIDO, 804)
      .strokeColor(COLOR_BORDE).lineWidth(0.7).stroke();
    doc.font("Helvetica").fontSize(8).fillColor(COLOR_GRIS)
      .text("Policlínica Rivera · Cochabamba, Bolivia", MARGEN_IZQ, 811, { width: 300, lineBreak: false });
    doc.font("Helvetica-Bold").fontSize(8).fillColor(COLOR_TEXTO)
      .text(`Página ${i + 1} de ${totalPaginas}`, MARGEN_IZQ + 300, 811, { width: ANCHO_CONTENIDO - 300, align: "right", lineBreak: false });
    doc.restore();
  }
}

async function generarPdfReporte({ tipo, datos, graficos = [], usuario = null }) {
  const fechaGeneracion = dayjs().format("DD/MM/YYYY HH:mm");

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: INICIO_CONTENIDO, bottom: 52, left: MARGEN_IZQ, right: MARGEN_DER },
      bufferPages: true,
      info: {
        Title: `${datos.titulo} - Policlínica Rivera`,
        Author: "Policlínica Rivera - Cochabamba",
        Subject: datos.titulo
      }
    });

    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    let y = INICIO_CONTENIDO;
    y = dibujarMetadatos(doc, y, datos, usuario);
    y = dibujarTarjetasKpi(doc, y, tarjetasResumenPorTipo(tipo, datos));
    y = dibujarGraficos(doc, y, graficos);

    const subtablas = subtablasPorTipo(tipo, datos);
    for (const sub of subtablas) {
      y = dibujarTabla(doc, y, sub.titulo, sub.columnas, sub.items);
    }

    const tituloTablaPrincipal = tipo === "general"
      ? "Movimientos principales de la policlínica"
      : tipo === "medicamentos_tratamientos" || tipo === "medicamentos"
        ? "Detalle de medicamentos y uso en consultas"
        : "Detalle de registros";

    y = dibujarTabla(doc, y, tituloTablaPrincipal, datos.columnas, datos.items);

    aplicarEncabezadoYPie(doc, datos.titulo, fechaGeneracion);
    doc.end();
  });
}

module.exports = {
  generarPdfReporte
};
