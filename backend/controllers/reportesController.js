const dayjs = require("dayjs");
const { errorHttp } = require("./clinicaController");
const {
  LIMITE_EXPORTACION,
  GENERADORES,
  construirContextoFiltros,
  obtenerOpcionesFiltros,
  obtenerDatosGraficos,
  obtenerResumenGeneral,
  obtenerDatosReporte,
  construirTarjetasPorTipo,
  construirGraficosPorTipo
} = require("../services/reportesQueriesService");
const { generarGraficosParaReporte } = require("../services/chartService");
const { generarPdfReporte } = require("../services/pdfReportService");

async function obtenerFiltros(req, res, next) {
  try {
    const opciones = await obtenerOpcionesFiltros(req.usuario);
    return res.json(opciones);
  } catch (error) {
    return next(error);
  }
}

async function obtenerResumenReportes(req, res, next) {
  try {
    const filtros = await construirContextoFiltros(req.query, req.usuario);
    const resumen = await obtenerResumenGeneral(filtros);
    return res.json(resumen);
  } catch (error) {
    return next(error);
  }
}

async function obtenerEstadisticas(req, res, next) {
  try {
    const tipo = typeof req.query.tipo === "string" && req.query.tipo.trim() ? req.query.tipo.trim() : "general";
    if (!Object.prototype.hasOwnProperty.call(GENERADORES, tipo)) {
      throw errorHttp("El tipo de reporte solicitado no es válido.", 400);
    }
    const filtros = await construirContextoFiltros(req.query, req.usuario);
    const [datos, datosGraficos] = await Promise.all([
      obtenerDatosReporte(tipo, filtros),
      obtenerDatosGraficos(filtros)
    ]);
    return res.json({
      tipo,
      titulo: datos.titulo,
      tarjetas: construirTarjetasPorTipo(tipo, datos),
      graficos: construirGraficosPorTipo(tipo, datosGraficos, datos.resumen),
      graficosGenerales: datosGraficos,
      filtrosAplicados: datos.filtrosAplicados
    });
  } catch (error) {
    return next(error);
  }
}

async function obtenerReporte(req, res, next) {
  try {
    const tipo = req.params.tipo;
    if (typeof tipo !== "string" || !Object.prototype.hasOwnProperty.call(GENERADORES, tipo)) {
      throw errorHttp("El tipo de reporte solicitado no existe.", 404);
    }
    const filtros = await construirContextoFiltros(req.query, req.usuario);
    const [datos, datosGraficos] = await Promise.all([
      obtenerDatosReporte(tipo, filtros),
      obtenerDatosGraficos(filtros)
    ]);
    return res.json({
      ...datos,
      tipo,
      tarjetas: construirTarjetasPorTipo(tipo, datos),
      graficos: construirGraficosPorTipo(tipo, datosGraficos, datos.resumen)
    });
  } catch (error) {
    return next(error);
  }
}

function valorCelda(valor) {
  if (valor === undefined || valor === null || valor === "") return "";
  return String(valor);
}

function escaparXml(valor) {
  return valorCelda(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function generarExcel(datos) {
  const filas = [
    datos.columnas.map(([, etiqueta]) => etiqueta),
    ...datos.items.map((item) => datos.columnas.map(([campo]) => valorCelda(item[campo])))
  ];
  const celdas = filas.map((fila, indice) => `<Row>${fila.map((valor) => {
    const protegido = /^[=+\-@]/.test(valor) ? `'${valor}` : valor;
    const tipo = indice > 0 && /^-?\d+(\.\d+)?$/.test(protegido) ? "Number" : "String";
    return `<Cell><Data ss:Type="${tipo}">${escaparXml(protegido)}</Data></Cell>`;
  }).join("")}</Row>`).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Reporte"><Table>${celdas}</Table></Worksheet>
</Workbook>`;
}

function nombreArchivo(tipo) {
  return `reporte-${String(tipo).replace(/[^a-zA-Z0-9_-]/g, "_")}-${dayjs().format("YYYY-MM-DD")}`;
}

async function construirBufferPdf(tipo, filtros, usuario) {
  const [datos, datosGraficos] = await Promise.all([
    obtenerDatosReporte(tipo, filtros, LIMITE_EXPORTACION),
    obtenerDatosGraficos(filtros)
  ]);
  const graficos = await generarGraficosParaReporte(tipo, datosGraficos, datos.resumen);
  return generarPdfReporte({ tipo, datos, graficos, usuario });
}

async function descargarPdf(req, res, next) {
  try {
    const filtros = await construirContextoFiltros(req.query, req.usuario);
    const pdfBuffer = await construirBufferPdf(req.params.tipo, filtros, req.usuario);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${nombreArchivo(req.params.tipo)}.pdf"`);
    return res.send(pdfBuffer);
  } catch (error) {
    return next(error);
  }
}

async function exportarReporte(req, res, next) {
  try {
    const formato = String(req.query.formato || "").toLowerCase();
    if (!["pdf", "excel"].includes(formato)) {
      throw errorHttp("El formato de exportación debe ser PDF o Excel.", 400);
    }

    const filtros = await construirContextoFiltros(req.query, req.usuario);

    if (formato === "excel") {
      const datos = await obtenerDatosReporte(req.params.tipo, filtros, LIMITE_EXPORTACION);
      res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${nombreArchivo(req.params.tipo)}.xls"`);
      return res.send(`\uFEFF${generarExcel(datos)}`);
    }

    const pdfBuffer = await construirBufferPdf(req.params.tipo, filtros, req.usuario);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${nombreArchivo(req.params.tipo)}.pdf"`);
    return res.send(pdfBuffer);
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  obtenerFiltros,
  obtenerResumenReportes,
  obtenerEstadisticas,
  obtenerReporte,
  descargarPdf,
  exportarReporte
};
