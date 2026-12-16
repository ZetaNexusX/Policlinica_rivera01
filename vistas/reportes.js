"use strict";

const INSTANCIAS_GRAFICOS = new Map();
const PALETA_GRAFICOS = [
  "#1d5c63",
  "#2f855a",
  "#2b6cb0",
  "#d97706",
  "#7c3aed",
  "#b42318",
  "#0d9488",
  "#475569",
  "#db2777",
  "#ca8a04"
];

const PATRON_SQL_FRONTEND = /(--|\/\*|\*\/|;|['"`<>]|\b(?:SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|UNION|EXEC|EXECUTE|INTO\s+OUTFILE|SLEEP|BENCHMARK)\b)/i;

let solicitudReporteSeq = 0;

function estadoReportes() {
  const datos = estado("reportes");
  if (!datos.tipo) datos.tipo = "general";
  if (!datos.filtros) datos.filtros = {};
  if (!Object.prototype.hasOwnProperty.call(datos, "resultado")) datos.resultado = null;
  if (!Object.prototype.hasOwnProperty.call(datos, "alcance")) datos.alcance = null;
  return datos;
}

function opcionesTipoReporte() {
  return [
    ["general", "Reporte general"],
    ["pacientes", "Pacientes"],
    ["consultas", "Consultas médicas"],
    ["citas", "Citas médicas"],
    ["pagos", "Pagos"],
    ["medicamentos", "Medicamentos"],
    ["tratamientos", "Tratamientos"],
    ["medicamentos_tratamientos", "Med. y tratamientos"],
    ["recetas", "Recetas médicas"],
    ["profesionales", "Profesionales"]
  ];
}

function tituloTipoReporte(tipo) {
  const encontrado = opcionesTipoReporte().find(([valor]) => valor === tipo);
  return encontrado ? encontrado[1] : "Reporte";
}

function destruirGraficos() {
  INSTANCIAS_GRAFICOS.forEach((instancia) => {
    try { instancia.destroy(); } catch (_) { /* Ignorar instancias previas */ }
  });
  INSTANCIAS_GRAFICOS.clear();
}

function esFechaCalendarioValida(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return { ok: false, mensaje: "Use el formato de fecha AAAA-MM-DD." };
  const [anio, mes, dia] = valor.split("-").map(Number);
  if (anio < 1900 || anio > 2100) {
    return { ok: false, mensaje: "El año de la fecha debe estar entre 1900 y 2100." };
  }
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  const valida = fecha.getUTCFullYear() === anio &&
    (fecha.getUTCMonth() + 1) === mes &&
    fecha.getUTCDate() === dia;
  if (!valida) return { ok: false, mensaje: "La fecha ingresada no existe en el calendario." };
  return { ok: true };
}

function validarYLeerFiltros(formulario) {
  const datos = estadoReportes();
  const tiposValidos = new Set(opcionesTipoReporte().map(([v]) => v));
  const tipoSeleccionado = String(formulario?.elements?.tipo?.value || datos.tipo || "").trim();

  if (!tiposValidos.has(tipoSeleccionado)) {
    return { ok: false, mensaje: "El tipo de reporte seleccionado no es válido.", campo: formulario?.elements?.tipo };
  }

  const inputDesde = formulario?.elements?.desde;
  const inputHasta = formulario?.elements?.hasta;
  const inputEsp = formulario?.elements?.id_especialidad;
  const inputProf = formulario?.elements?.id_profesional;
  const inputQ = formulario?.elements?.q;

  const desde = String(inputDesde?.value || "").trim();
  const hasta = String(inputHasta?.value || "").trim();

  if (desde) {
    const checkDesde = esFechaCalendarioValida(desde);
    if (!checkDesde.ok) {
      return { ok: false, mensaje: `Fecha inicial inválida: ${checkDesde.mensaje}`, campo: inputDesde };
    }
  }
  if (hasta) {
    const checkHasta = esFechaCalendarioValida(hasta);
    if (!checkHasta.ok) {
      return { ok: false, mensaje: `Fecha final inválida: ${checkHasta.mensaje}`, campo: inputHasta };
    }
  }
  if (desde && hasta && desde > hasta) {
    return { ok: false, mensaje: "La fecha final no puede ser anterior a la fecha inicial.", campo: inputHasta };
  }

  const idEspecialidad = String(inputEsp?.value || "").trim();
  const idProfesional = String(inputProf?.value || "").trim();

  if (idEspecialidad && !/^\d+$/.test(idEspecialidad)) {
    return { ok: false, mensaje: "La especialidad seleccionada debe tener un identificador numérico válido.", campo: inputEsp };
  }
  if (idProfesional && !/^\d+$/.test(idProfesional)) {
    return { ok: false, mensaje: "El profesional seleccionado debe tener un identificador numérico válido.", campo: inputProf };
  }

  const qRaw = String(inputQ?.value || "");
  const qLimpio = qRaw.trim().replace(/\s+/g, " ");
  if (qLimpio.length > 100) {
    return { ok: false, mensaje: "El texto de búsqueda no puede superar los 100 caracteres.", campo: inputQ };
  }
  if (qLimpio && PATRON_SQL_FRONTEND.test(qLimpio)) {
    return { ok: false, mensaje: "El campo de búsqueda contiene caracteres o instrucciones no permitidas.", campo: inputQ };
  }
  if (inputQ && inputQ.value !== qLimpio && qLimpio) {
    inputQ.value = qLimpio;
  }

  datos.tipo = tipoSeleccionado;
  datos.filtros = {
    desde,
    hasta,
    id_especialidad: idEspecialidad,
    id_profesional: idProfesional,
    q: qLimpio
  };

  return { ok: true, tipo: datos.tipo, filtros: datos.filtros };
}

function mostrarErrorReportes(mensajeTexto, campo) {
  const aviso = document.getElementById("estado-reportes");
  if (aviso) {
    aviso.className = "estado-resultados error";
    aviso.textContent = mensajeTexto;
  }
  if (campo && typeof campo.focus === "function") {
    campo.focus();
  }
}

function parametrosReporte(pagina) {
  const datos = estadoReportes();
  const parametros = new URLSearchParams();
  Object.entries(datos.filtros || {}).forEach(([clave, valor]) => {
    if (valor !== undefined && valor !== null && String(valor).trim() !== "") {
      parametros.set(clave, String(valor).trim());
    }
  });
  parametros.set("page", String(pagina || 1));
  parametros.set("limit", String(LIMITE));
  return parametros;
}

function actualizarPestanasActivas(tipoActivo) {
  document.querySelectorAll("[data-reporte-tab]").forEach((btn) => {
    const activo = btn.dataset.reporteTab === tipoActivo;
    btn.classList.toggle("activo", activo);
    btn.setAttribute("aria-pressed", String(activo));
  });
}

function renderizarReportes() {
  destruirGraficos();
  const datos = estadoReportes();
  const vista = seccion(MODULO_REPORTES.titulo);
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, MODULO_REPORTES.ayuda));

  // Selector rápido por pestañas sincronizado con el select de tipo de reporte
  const barraModulos = crear("div", { class: "pestanas-reportes", role: "group", ariaLabel: "Tipos de reporte" });
  opcionesTipoReporte().forEach(([valor, etiqueta]) => {
    const btnTab = crear(
      "button",
      {
        type: "button",
        class: `pestana-reporte${datos.tipo === valor ? " activo" : ""}`,
        data: { reporteTab: valor },
        ariaPressed: datos.tipo === valor ? "true" : "false"
      },
      etiqueta
    );
    barraModulos.append(btnTab);
  });
  anexar(vista.raiz, barraModulos);

  const formulario = crear("form", { id: "formulario-reportes", class: "formulario-registro formulario-reportes", novalidate: true });
  const tipo = crear("select", { id: "filtro-tipo-reporte", name: "tipo", required: true });
  opcionesTipoReporte().forEach(([valor, etiqueta]) => {
    anexar(tipo, crear("option", { value: valor, selected: datos.tipo === valor }, etiqueta));
  });

  const desde = crear("input", { id: "filtro-desde-reporte", name: "desde", type: "date", min: "1900-01-01", max: "2100-12-31", value: datos.filtros.desde || "" });
  const hasta = crear("input", { id: "filtro-hasta-reporte", name: "hasta", type: "date", min: "1900-01-01", max: "2100-12-31", value: datos.filtros.hasta || "" });
  const especialidad = crear("select", { id: "filtro-especialidad-reporte", name: "id_especialidad", data: { filtroEspecialidad: "1" } });
  anexar(especialidad, crear("option", { value: "" }, "Todas las especialidades"));
  const profesional = crear("select", { id: "filtro-profesional-reporte", name: "id_profesional", data: { filtroProfesional: "1" } });
  anexar(profesional, crear("option", { value: "" }, "Todos los profesionales"));
  const busqueda = crear("input", {
    id: "filtro-buscar-reporte",
    name: "q",
    type: "search",
    maxLength: 100,
    value: datos.filtros.q || "",
    placeholder: "Buscar paciente, profesional, servicio…"
  });

  const acciones = crear("div", { class: "acciones-formulario" });
  const consultar = crear("button", { type: "submit", id: "btn-consultar-reporte" }, "Consultar reporte");
  const limpiar = crear("button", { type: "button", id: "btn-limpiar-reporte", class: "boton-secundario" }, "Limpiar filtros");
  const pdf = crear("button", { type: "button", id: "btn-descargar-pdf", class: "boton-primario" }, "Descargar PDF");
  const excel = crear("button", { type: "button", id: "btn-descargar-excel", class: "boton-secundario" }, "Exportar Excel");
  if (!puede("reportes", "export")) {
    excel.hidden = true;
    pdf.hidden = true;
  }
  anexar(acciones, consultar, limpiar, pdf, excel);

  const aviso = crear("p", { id: "estado-reportes", class: "estado-resultados", role: "status" }, "Cargando reporte…");
  anexar(
    formulario,
    etiquetarCampo("Tipo de reporte", tipo),
    etiquetarCampo("Fecha inicial", desde),
    etiquetarCampo("Fecha final", hasta),
    etiquetarCampo("Especialidad", especialidad),
    etiquetarCampo("Profesional", profesional),
    etiquetarCampo("Buscar", busqueda),
    acciones,
    aviso
  );

  barraModulos.querySelectorAll("[data-reporte-tab]").forEach((btnTab) => {
    btnTab.addEventListener("click", () => {
      const nuevoTipo = btnTab.dataset.reporteTab;
      tipo.value = nuevoTipo;
      actualizarPestanasActivas(nuevoTipo);
      const validacion = validarYLeerFiltros(formulario);
      if (!validacion.ok) return mostrarErrorReportes(validacion.mensaje, validacion.campo);
      cargarReporte(1);
    });
  });

  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const validacion = validarYLeerFiltros(formulario);
    if (!validacion.ok) return mostrarErrorReportes(validacion.mensaje, validacion.campo);
    actualizarPestanasActivas(validacion.tipo);
    cargarReporte(1);
  });

  tipo.addEventListener("change", () => {
    const validacion = validarYLeerFiltros(formulario);
    actualizarPestanasActivas(tipo.value);
    if (!validacion.ok) return mostrarErrorReportes(validacion.mensaje, validacion.campo);
    cargarReporte(1);
  });

  limpiar.addEventListener("click", () => {
    const tipoActual = datos.tipo || "general";
    datos.filtros = {};
    datos.resultado = null;
    datos.tipo = tipoActual;
    renderizarReportes();
  });

  pdf.addEventListener("click", () => descargarReporte("pdf", pdf, formulario));
  excel.addEventListener("click", () => descargarReporte("excel", excel, formulario));

  const cabeceraActiva = crear("div", { id: "cabecera-reporte-activo", class: "cabecera-reporte-activo" });
  const resumen = crear("div", { id: "resumen-reportes", class: "tarjetas" });
  const graficos = crear("section", { id: "graficos-reportes", class: "panel-graficos" });
  const subresumen = crear("div", { id: "subresumen-reportes", class: "subresumen-reportes" });
  const tablaContenedor = crear("div", { class: "tabla-scroll", id: "tabla-reportes" });
  const paginacion = crear("div", { class: "paginacion", id: "paginacion-reportes" });

  anexar(vista.raiz, formulario, cabeceraActiva, resumen, graficos, subresumen, tablaContenedor, paginacion);
  contenido.replaceChildren(vista.raiz);

  cargarFiltrosReportes(especialidad, profesional).then(() => {
    const validacion = validarYLeerFiltros(formulario);
    if (validacion.ok) cargarReporte(1);
    else mostrarErrorReportes(validacion.mensaje, validacion.campo);
  });
}

async function cargarFiltrosReportes(selectEspecialidad, selectProfesional) {
  try {
    const respuesta = await api("/reportes/filtros");
    const datos = estadoReportes();
    datos.alcance = respuesta.alcance || null;

    selectEspecialidad.replaceChildren();
    selectProfesional.replaceChildren();

    const esProf = Boolean(respuesta.alcance?.esProfesional);
    if (!esProf) {
      anexar(selectEspecialidad, crear("option", { value: "" }, "Todas las especialidades"));
      anexar(selectProfesional, crear("option", { value: "" }, "Todos los profesionales"));
    }

    (respuesta.especialidades || []).forEach((item) => {
      anexar(
        selectEspecialidad,
        crear(
          "option",
          { value: item.id_especialidad, selected: esProf || String(item.id_especialidad) === String(datos.filtros.id_especialidad || "") },
          item.nombre
        )
      );
    });

    (respuesta.profesionales || []).forEach((item) => {
      const etiqueta = `${item.profesional}${item.especialidad ? ` · ${item.especialidad}` : ""}`;
      anexar(
        selectProfesional,
        crear(
          "option",
          { value: item.id_profesional, selected: esProf || String(item.id_profesional) === String(datos.filtros.id_profesional || "") },
          etiqueta
        )
      );
    });

    if (esProf && respuesta.alcance?.id_profesional) {
      datos.filtros.id_profesional = String(respuesta.alcance.id_profesional);
      selectProfesional.disabled = true;
      selectEspecialidad.disabled = true;
    }
  } catch (error) {
    if (selectEspecialidad.options.length) {
      selectEspecialidad.options[0].textContent = error.message;
    }
  }
}

function renderizarCabeceraReporteActivo(resultado) {
  const contenedor = document.getElementById("cabecera-reporte-activo");
  if (!contenedor) return;
  contenedor.replaceChildren();

  const f = resultado.filtrosAplicados || {};
  const partesFiltro = [
    `Período: ${f.periodo || "Todo el historial registrado"}`,
    f.especialidad ? `Especialidad: ${f.especialidad}` : null,
    f.profesional ? `Profesional: ${f.profesional}` : null,
    f.q ? `Búsqueda: "${f.q}"` : null
  ].filter(Boolean);

  anexar(
    contenedor,
    crear("h3", null, resultado.titulo || tituloTipoReporte(resultado.tipo)),
    crear("p", null, partesFiltro.join(" · "))
  );
}

function renderizarTarjetasResumen(contenedor, tarjetas) {
  contenedor.replaceChildren();
  (tarjetas || []).forEach((item) => {
    const tarjeta = crear("div", { class: "tarjeta" });
    anexar(tarjeta, crear("span", null, ver(item.valor)), crear("p", null, item.etiqueta));
    anexar(contenedor, tarjeta);
  });
}

function renderizarGraficosReportes(panel, graficos) {
  destruirGraficos();
  panel.replaceChildren();

  const lista = Array.isArray(graficos) ? graficos : [];
  anexar(panel, crear("h3", { class: "titulo-bloque-reporte" }, "Gráficos estadísticos"));

  if (!lista.length) {
    anexar(panel, crear("p", { class: "grafico-vacio" }, "Este reporte no incluye gráficos adicionales."));
    return;
  }

  const rejilla = crear("div", { class: "rejilla-graficos" });
  anexar(panel, rejilla);

  lista.forEach((def) => {
    const tarjeta = crear("article", { class: "tarjeta-grafico" });
    anexar(tarjeta, crear("h4", null, def.titulo));
    const filas = Array.isArray(def.filas) ? def.filas : [];
    const valores = filas.map((item) => Number(item.cantidad ?? item.total ?? 0));
    const hayDatos = filas.length > 0 && valores.some((v) => v > 0);

    if (!hayDatos || typeof window.Chart !== "function") {
      const textoVacio = !hayDatos
        ? "No hay datos disponibles para este período con los filtros seleccionados."
        : "La librería de gráficos no está disponible en el navegador.";
      anexar(tarjeta, crear("p", { class: "grafico-vacio" }, textoVacio));
      anexar(rejilla, tarjeta);
      return;
    }

    const envoltorio = crear("div", { class: "contenedor-canvas" });
    const canvas = crear("canvas", { ariaLabel: def.titulo });
    anexar(envoltorio, canvas);
    anexar(tarjeta, envoltorio);
    anexar(rejilla, tarjeta);

    const tipoChart = def.tipoGrafico === "pie" || def.tipoGrafico === "doughnut"
      ? def.tipoGrafico
      : (def.tipoGrafico === "line" ? "line" : "bar");
    const esCircular = tipoChart === "pie" || tipoChart === "doughnut";
    const total = valores.reduce((acc, v) => acc + v, 0);
    const etiquetas = filas.map((item, idx) => {
      const lbl = item.etiqueta || "Sin dato";
      if (!esCircular) return lbl;
      const pct = total > 0 ? ((valores[idx] * 100) / total).toFixed(1) : "0.0";
      return `${lbl}: ${valores[idx]} (${pct}%)`;
    });
    const colores = def.colorUnico
      ? "#1d5c63"
      : valores.map((_, idx) => PALETA_GRAFICOS[idx % PALETA_GRAFICOS.length]);

    const config = {
      type: tipoChart,
      data: {
        labels: etiquetas,
        datasets: [{
          label: def.etiquetaSerie || def.titulo,
          data: valores,
          backgroundColor: tipoChart === "line" ? "rgba(29, 92, 99, 0.16)" : colores,
          borderColor: tipoChart === "line" ? "#1d5c63" : (esCircular ? "#ffffff" : colores),
          borderWidth: tipoChart === "line" ? 2.5 : (esCircular ? 2 : 0),
          fill: tipoChart === "line",
          tension: 0.25,
          borderRadius: tipoChart === "bar" ? 4 : 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            position: esCircular ? "bottom" : "top",
            labels: { boxWidth: 12, font: { size: 11 } }
          },
          tooltip: {
            callbacks: {
              label(ctx) {
                const val = Number(ctx.raw || 0);
                if (esCircular) {
                  const pct = total > 0 ? ((val * 100) / total).toFixed(1) : "0.0";
                  return ` ${val} (${pct}%)`;
                }
                const serie = def.etiquetaSerie || "Valor";
                return def.moneda ? ` ${serie}: ${val.toFixed(2)} Bs` : ` ${serie}: ${val}`;
              }
            }
          }
        },
        scales: esCircular ? undefined : {
          x: {
            offset: tipoChart === "line"
          },
          y: {
            beginAtZero: true,
            ticks: { precision: def.moneda ? 2 : 0 }
          }
        }
      }
    };

    INSTANCIAS_GRAFICOS.set(def.clave, new window.Chart(canvas.getContext("2d"), config));
  });
}

async function cargarReporte(pagina) {
  const datos = estadoReportes();
  const aviso = document.getElementById("estado-reportes");
  const solicitudActual = ++solicitudReporteSeq;

  if (aviso) {
    aviso.className = "estado-resultados";
    aviso.textContent = `Consultando ${tituloTipoReporte(datos.tipo).toLowerCase()}…`;
  }

  try {
    const resultado = await api(`/reportes/${encodeURIComponent(datos.tipo)}?${parametrosReporte(pagina)}`);
    if (solicitudActual !== solicitudReporteSeq) return;
    datos.resultado = resultado;
    renderizarResultadosReporte();
  } catch (error) {
    if (solicitudActual !== solicitudReporteSeq) return;
    datos.resultado = null;
    limpiarVistaResultados();
    mostrarErrorReportes(error.message);
  }
}

function limpiarVistaResultados() {
  destruirGraficos();
  ["cabecera-reporte-activo", "resumen-reportes", "graficos-reportes", "subresumen-reportes", "tabla-reportes", "paginacion-reportes"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.replaceChildren();
  });
}

function crearSubtabla(titulo, columnas, filas) {
  const bloque = crear("article", { class: "tarjeta-subresumen" });
  anexar(bloque, crear("h4", null, titulo));
  if (!filas || !filas.length) {
    anexar(bloque, crear("p", { class: "grafico-vacio" }, "No hay datos disponibles para este período."));
    return bloque;
  }
  const scroll = crear("div", { class: "tabla-scroll" });
  const tabla = crear("table");
  const trCab = crear("tr");
  columnas.forEach(([, etiq]) => anexar(trCab, crear("th", null, etiq)));
  anexar(tabla, anexar(crear("thead"), trCab));
  const tbody = crear("tbody");
  filas.forEach((fila) => {
    const tr = crear("tr");
    columnas.forEach(([campo]) => anexar(tr, crear("td", null, ver(fila[campo]))));
    anexar(tbody, tr);
  });
  anexar(tabla, tbody);
  anexar(scroll, tabla);
  anexar(bloque, scroll);
  return bloque;
}

function renderizarSubresumenReporte(tipo, resultado) {
  const contenedor = document.getElementById("subresumen-reportes");
  if (!contenedor) return;
  contenedor.replaceChildren();
  const r = resultado.resumen || {};

  if (tipo === "pacientes") {
    const nota = crear(
      "p",
      { class: "nota-reporte" },
      `Total histórico: ${r.total_pacientes_registrados ?? 0} paciente(s) · En período seleccionado: ${r.pacientes_en_periodo ?? 0} · Con fecha de registro: ${r.pacientes_con_fecha_registro ?? 0} · Históricos sin fecha: ${r.pacientes_historicos_sin_fecha ?? 0}.`
    );
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Pacientes por sexo", [["sexo", "Sexo"], ["cantidad", "Pacientes"]], r.por_sexo || []),
      crearSubtabla("Pacientes registrados por mes", [["etiqueta", "Mes"], ["cantidad", "Pacientes"]], r.por_mes || [])
    );
    anexar(contenedor, nota, rejilla);
  } else if (tipo === "consultas") {
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Consultas por profesional", [["profesional", "Profesional"], ["especialidad", "Especialidad"], ["cantidad", "Consultas"]], r.por_profesional || []),
      crearSubtabla("Consultas por especialidad", [["especialidad", "Especialidad"], ["cantidad", "Consultas"], ["porcentaje", "%"]], (r.por_especialidad || []).map((x) => ({ ...x, porcentaje: `${x.porcentaje}%` }))),
      crearSubtabla("Consultas por mes", [["etiqueta", "Mes"], ["cantidad", "Consultas"]], r.por_mes || [])
    );
    anexar(contenedor, rejilla);
  } else if (tipo === "citas") {
    const nota = crear(
      "p",
      { class: "nota-reporte" },
      `Total de citas: ${r.total_citas ?? 0} · Atendidas: ${r.citas_atendidas ?? 0} · Pendientes: ${r.citas_pendientes ?? 0} · Confirmadas: ${r.citas_confirmadas ?? 0} · Canceladas: ${r.citas_canceladas ?? 0}.`
    );
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Citas por estado", [["estado", "Estado"], ["cantidad", "Cantidad"], ["porcentaje", "%"]], (r.por_estado || []).map((x) => ({ ...x, porcentaje: `${x.porcentaje}%` }))),
      crearSubtabla("Citas por profesional", [["profesional", "Profesional"], ["total", "Total"], ["atendidas", "Atendidas"], ["pendientes", "Pendientes"], ["canceladas", "Canceladas"]], r.por_profesional || [])
    );
    anexar(contenedor, nota, rejilla);
  } else if (tipo === "pagos") {
    const nota = crear(
      "p",
      { class: "nota-reporte" },
      `Ingresos recaudados: ${moneda(r.total_ingresos ?? 0)} · Saldo pendiente: ${moneda(r.monto_pendiente ?? 0)} · Pagos registrados: ${r.cantidad_pagos ?? 0} (${r.pagos_efectivos ?? 0} efectivos).`
    );
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Ingresos por año", [["anio", "Año"], ["cantidad", "Pagos"], ["total", "Total (Bs)"]], (r.ingresos_por_anio || []).map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))),
      crearSubtabla("Ingresos por mes", [["etiqueta", "Mes"], ["cantidad", "Pagos"], ["total", "Total (Bs)"]], (r.ingresos_por_mes || []).map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))),
      crearSubtabla("Ingresos por día", [["fecha", "Fecha"], ["cantidad", "Pagos"], ["total", "Total (Bs)"]], (r.ingresos_por_dia || []).map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))),
      crearSubtabla("Pagos por servicio", [["servicio", "Servicio"], ["cantidad", "Pagos"], ["total", "Total (Bs)"]], (r.pagos_por_servicio || []).map((x) => ({ ...x, total: Number(x.total).toFixed(2) }))),
      crearSubtabla("Pagos por profesional", [["profesional", "Profesional"], ["cantidad", "Pagos"], ["total", "Total (Bs)"]], (r.pagos_por_profesional || []).map((x) => ({ ...x, total: Number(x.total).toFixed(2) })))
    );
    anexar(contenedor, nota, rejilla);
  } else if (tipo === "medicamentos") {
    const nota = crear(
      "p",
      { class: "nota-reporte" },
      `Medicamentos registrados: ${r.cantidad_medicamentos_registrados ?? 0} · Stock total: ${r.unidades_en_stock ?? 0} uds. · Con stock bajo (<=10): ${r.medicamentos_stock_bajo ?? 0} · Unidades utilizadas en el período: ${r.total_unidades_utilizadas ?? 0}.`
    );
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Medicamentos por tipo", [["tipo", "Tipo"], ["cantidad_medicamentos", "Medicamentos"], ["unidades_utilizadas", "Unidades usadas"]], r.por_tipo || [])
    );
    anexar(contenedor, nota, rejilla);
  } else if (tipo === "tratamientos") {
    const nota = crear(
      "p",
      { class: "nota-reporte" },
      `Total tratamientos: ${r.total_tratamientos ?? 0} · En consultas: ${r.tratamientos_consulta ?? 0} · Históricos: ${r.tratamientos_historicos ?? 0} · Sesiones totales: ${r.total_sesiones ?? 0} · Costo total: ${moneda(r.costo_total ?? 0)}.`
    );
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Tratamientos por profesional", [["profesional", "Profesional"], ["especialidad", "Especialidad"], ["cantidad", "Cantidad"], ["total_costo", "Total (Bs)"]], (r.por_profesional || []).map((x) => ({ ...x, total_costo: Number(x.total_costo).toFixed(2) })))
    );
    anexar(contenedor, nota, rejilla);
  } else if (tipo === "medicamentos_tratamientos") {
    const nota = crear(
      "p",
      { class: "nota-reporte" },
      `Medicamentos registrados: ${r.cantidad_medicamentos_registrados ?? 0} · Stock total: ${r.unidades_en_stock ?? 0} uds. · Unidades utilizadas: ${r.total_unidades_utilizadas ?? 0} · Tratamientos realizados: ${r.total_tratamientos_realizados ?? 0} · Recetas médicas: ${r.total_recetas_medicas ?? 0}.`
    );
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Tratamientos realizados", [["fecha", "Fecha"], ["nombre_tratamiento", "Tratamiento"], ["paciente", "Paciente"], ["profesional", "Profesional"], ["sesiones", "Sesiones"], ["costo", "Costo (Bs)"], ["estado", "Estado"]], r.tratamientos_realizados || []),
      crearSubtabla("Recetas médicas", [["fecha", "Fecha"], ["paciente", "Paciente"], ["profesional", "Profesional"], ["id_consulta", "Consulta"], ["indicaciones", "Indicaciones"]], r.recetas_medicas || [])
    );
    anexar(contenedor, nota, rejilla);
  } else if (tipo === "recetas") {
    const nota = crear(
      "p",
      { class: "nota-reporte" },
      `Total recetas: ${r.total_recetas ?? 0} · Vinculadas a consulta: ${r.vinculadas_consulta ?? 0} · Pacientes distintos: ${r.pacientes_unicos ?? 0} · Profesionales emisores: ${r.profesionales_emisores ?? 0}.`
    );
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Recetas por profesional", [["profesional", "Profesional"], ["especialidad", "Especialidad"], ["cantidad", "Recetas"]], r.por_profesional || [])
    );
    anexar(contenedor, nota, rejilla);
  } else if (tipo === "general") {
    const rejilla = crear("div", { class: "rejilla-subresumen" });
    anexar(
      rejilla,
      crearSubtabla("Consultas por especialidad", [["etiqueta", "Especialidad"], ["cantidad", "Consultas"]], r.por_especialidad || []),
      crearSubtabla("Estado de citas médicas", [["etiqueta", "Estado"], ["cantidad", "Cantidad"]], r.por_estado_citas || [])
    );
    anexar(contenedor, rejilla);
  }
}

function renderizarResultadosReporte() {
  const datos = estadoReportes();
  const resultado = datos.resultado;
  const aviso = document.getElementById("estado-reportes");
  const tarjetasContenedor = document.getElementById("resumen-reportes");
  const graficosContenedor = document.getElementById("graficos-reportes");
  const contenedor = document.getElementById("tabla-reportes");
  const paginacion = document.getElementById("paginacion-reportes");
  if (!resultado || !contenedor || !paginacion || !aviso) return;

  renderizarCabeceraReporteActivo(resultado);
  if (tarjetasContenedor) renderizarTarjetasResumen(tarjetasContenedor, resultado.tarjetas || []);
  if (graficosContenedor) renderizarGraficosReportes(graficosContenedor, resultado.graficos || []);
  renderizarSubresumenReporte(datos.tipo, resultado);

  contenedor.replaceChildren();
  paginacion.replaceChildren();

  const columnas = resultado.columnas || [];
  const items = resultado.items || [];
  if (!items.length) {
    aviso.className = "estado-resultados";
    aviso.textContent = "No hay datos disponibles para este período con los filtros seleccionados.";
    anexar(contenedor, crear("p", { class: "grafico-vacio" }, "No hay registros disponibles para mostrar en la tabla."));
    return;
  }

  aviso.className = "estado-resultados";
  aviso.textContent = `${resultado.paginacion?.total ?? items.length} registro(s) en ${resultado.titulo || "el reporte"}.`;

  const tabla = crear("table");
  const cabeza = crear("tr");
  columnas.forEach(([, etiqueta]) => anexar(cabeza, crear("th", null, etiqueta)));
  anexar(tabla, anexar(crear("thead"), cabeza));

  const cuerpo = crear("tbody");
  items.forEach((item) => {
    const fila = crear("tr");
    columnas.forEach(([campo]) => anexar(fila, crear("td", null, ver(item[campo]))));
    anexar(cuerpo, fila);
  });
  anexar(tabla, cuerpo);
  anexar(contenedor, tabla);

  const info = resultado.paginacion || {};
  if (Number(info.totalPages) > 1) {
    const anterior = crear("button", { type: "button", disabled: Number(info.page) <= 1 }, "Anterior");
    const siguiente = crear("button", { type: "button", disabled: Number(info.page) >= Number(info.totalPages) }, "Siguiente");
    anterior.addEventListener("click", () => cargarReporte(Number(info.page) - 1));
    siguiente.addEventListener("click", () => cargarReporte(Number(info.page) + 1));
    anexar(paginacion, anterior, crear("span", null, `Página ${info.page} de ${info.totalPages}`), siguiente);
  }
}

async function descargarReporte(formato, boton, formulario) {
  const validacion = validarYLeerFiltros(formulario || document.getElementById("formulario-reportes"));
  if (!validacion.ok) {
    return mostrarErrorReportes(validacion.mensaje, validacion.campo);
  }

  const datos = estadoReportes();
  const parametros = parametrosReporte(1);
  const textoOriginal = boton ? boton.textContent : "";
  if (boton) {
    boton.disabled = true;
    boton.textContent = formato === "pdf" ? "Generando PDF…" : "Generando Excel…";
  }

  try {
    const url = formato === "pdf"
      ? `/reportes/${encodeURIComponent(datos.tipo)}/pdf?${parametros}`
      : `/reportes/${encodeURIComponent(datos.tipo)}/exportar?${parametros}&formato=excel`;

    const respuesta = await fetch(url, {
      headers: { Authorization: `Bearer ${token()}` },
      credentials: "same-origin"
    });
    if (!respuesta.ok) {
      const error = await respuesta.json().catch(() => ({}));
      throw new Error(error.mensaje || "No se pudo generar el documento.");
    }
    const archivo = await respuesta.blob();
    const enlace = crear("a", {
      href: URL.createObjectURL(archivo),
      download: `reporte-${datos.tipo}.${formato === "excel" ? "xls" : "pdf"}`
    });
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(enlace.href), 1500);
  } catch (error) {
    mostrarErrorReportes(error.message);
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.textContent = textoOriginal;
    }
  }
}
