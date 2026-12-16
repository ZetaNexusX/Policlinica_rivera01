const { ChartJSNodeCanvas } = require("chartjs-node-canvas");
const { construirGraficosPorTipo } = require("./reportesQueriesService");

const ANCHO_GRAFICO = 760;
const ALTO_GRAFICO = 420;

const PALETA = [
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

const renderer = new ChartJSNodeCanvas({
  width: ANCHO_GRAFICO,
  height: ALTO_GRAFICO,
  backgroundColour: "#ffffff"
});

const etiquetasDatosPlugin = {
  id: "etiquetasDatos",
  afterDatasetsDraw(chart) {
    const { ctx, config } = chart;
    const tipo = config.type;
    const dataset = chart.data.datasets[0];
    if (!dataset || !Array.isArray(dataset.data) || !dataset.data.length) return;

    const meta = chart.getDatasetMeta(0);
    if (!meta || !Array.isArray(meta.data)) return;

    const esMoneda = Boolean(config.options?.plugins?.etiquetasDatos?.moneda);
    const total = dataset.data.reduce((acc, v) => acc + Number(v || 0), 0);

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    meta.data.forEach((elemento, index) => {
      const valor = Number(dataset.data[index] || 0);
      if (valor <= 0) return;

      if (tipo === "pie" || tipo === "doughnut") {
        const porcentaje = total > 0 ? (valor * 100) / total : 0;
        if (porcentaje < 4.5) return;
        const pos = elemento.tooltipPosition();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 13px Arial, sans-serif";
        ctx.fillText(`${porcentaje.toFixed(1)}%`, pos.x, pos.y);
      } else {
        const pos = elemento.tooltipPosition();
        const texto = esMoneda ? `${valor.toFixed(2)} Bs` : String(valor);
        ctx.fillStyle = "#1e293b";
        ctx.font = "bold 12px Arial, sans-serif";
        ctx.fillText(texto, pos.x, Math.max(16, pos.y - 12));
      }
    });

    ctx.restore();
  }
};

function coloresPara(cantidad) {
  return Array.from({ length: cantidad }, (_, i) => PALETA[i % PALETA.length]);
}

function configuracionCircular(titulo, filas) {
  const labels = filas.map((r) => r.etiqueta);
  const values = filas.map((r) => Number(r.cantidad || 0));
  const total = values.reduce((acc, v) => acc + v, 0);
  const etiquetasLeyenda = labels.map((lbl, idx) => {
    const val = values[idx];
    const pct = total > 0 ? ((val * 100) / total).toFixed(1) : "0.0";
    return `${lbl}: ${val} (${pct}%)`;
  });

  return {
    type: "pie",
    data: {
      labels: etiquetasLeyenda,
      datasets: [
        {
          data: values,
          backgroundColor: coloresPara(values.length),
          borderColor: "#ffffff",
          borderWidth: 2
        }
      ]
    },
    options: {
      responsive: false,
      animation: false,
      layout: { padding: { top: 10, bottom: 10, left: 10, right: 16 } },
      plugins: {
        title: {
          display: true,
          text: titulo,
          color: "#1d5c63",
          font: { size: 17, weight: "bold" },
          padding: { bottom: 14 }
        },
        legend: {
          display: true,
          position: "right",
          labels: {
            color: "#243a42",
            font: { size: 12 },
            boxWidth: 14,
            padding: 12
          }
        }
      }
    },
    plugins: [etiquetasDatosPlugin]
  };
}

function configuracionBarras(titulo, etiquetaEjeY, labels, values, opciones = {}) {
  const esMoneda = Boolean(opciones.moneda);
  return {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: opciones.etiquetaSerie || etiquetaEjeY,
          data: values,
          backgroundColor: opciones.colorUnico ? "#1d5c63" : coloresPara(values.length),
          borderRadius: 4,
          maxBarThickness: 56
        }
      ]
    },
    options: {
      responsive: false,
      animation: false,
      layout: { padding: { top: 18, right: 20, bottom: 8, left: 10 } },
      scales: {
        x: {
          ticks: { color: "#334155", font: { size: 11 }, maxRotation: 25, minRotation: 0 },
          grid: { display: false }
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: "#334155",
            font: { size: 11 },
            precision: esMoneda ? 2 : 0
          },
          title: {
            display: true,
            text: etiquetaEjeY,
            color: "#334155",
            font: { size: 12, weight: "bold" }
          }
        }
      },
      plugins: {
        etiquetasDatos: { moneda: esMoneda },
        title: {
          display: true,
          text: titulo,
          color: "#1d5c63",
          font: { size: 17, weight: "bold" },
          padding: { bottom: 16 }
        },
        legend: {
          display: true,
          position: "top",
          labels: { color: "#243a42", font: { size: 12 } }
        }
      }
    },
    plugins: [etiquetasDatosPlugin]
  };
}

function configuracionLinea(titulo, etiquetaEjeY, labels, values, etiquetaSerie) {
  return {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: etiquetaSerie,
          data: values,
          borderColor: "#1d5c63",
          backgroundColor: "rgba(29, 92, 99, 0.16)",
          borderWidth: 3,
          pointRadius: 5,
          pointBackgroundColor: "#1d5c63",
          fill: true,
          tension: 0.25
        }
      ]
    },
    options: {
      responsive: false,
      animation: false,
      layout: { padding: { top: 24, right: 24, bottom: 8, left: 16 } },
      scales: {
        x: {
          offset: true,
          ticks: { color: "#334155", font: { size: 11 } },
          grid: { display: false }
        },
        y: {
          beginAtZero: true,
          ticks: { color: "#334155", font: { size: 11 }, precision: 0 },
          title: {
            display: true,
            text: etiquetaEjeY,
            color: "#334155",
            font: { size: 12, weight: "bold" }
          }
        }
      },
      plugins: {
        etiquetasDatos: { moneda: false },
        title: {
          display: true,
          text: titulo,
          color: "#1d5c63",
          font: { size: 17, weight: "bold" },
          padding: { bottom: 16 }
        },
        legend: {
          display: true,
          position: "top",
          labels: { color: "#243a42", font: { size: 12 } }
        }
      }
    },
    plugins: [etiquetasDatosPlugin]
  };
}

async function renderizarGrafico(clave, titulo, filas, constructorConfig) {
  const tieneDatos = Array.isArray(filas) && filas.some((r) => Number(r.cantidad ?? r.total ?? 0) > 0);
  if (!tieneDatos) {
    return {
      clave,
      titulo,
      vacio: true,
      mensaje: "No hay información suficiente para generar este gráfico con los filtros actuales.",
      buffer: null
    };
  }
  const config = constructorConfig(filas);
  const buffer = await renderer.renderToBuffer(config, "image/png");
  return {
    clave,
    titulo,
    vacio: false,
    mensaje: null,
    buffer
  };
}

async function generarGraficosParaReporte(tipo, datosGraficos, resumen = {}) {
  const especificaciones = construirGraficosPorTipo(tipo, datosGraficos, resumen);
  const tareas = especificaciones.map((esp) => {
    const filas = esp.filas || [];
    if (esp.tipoGrafico === "pie" || esp.tipoGrafico === "doughnut") {
      return renderizarGrafico(esp.clave, esp.titulo, filas, (f) =>
        configuracionCircular(esp.titulo, f)
      );
    }
    if (esp.tipoGrafico === "line") {
      return renderizarGrafico(esp.clave, esp.titulo, filas, (f) =>
        configuracionLinea(
          esp.titulo,
          esp.etiquetaSerie || "Cantidad",
          f.map((x) => x.etiqueta),
          f.map((x) => Number(x.cantidad ?? x.total ?? 0)),
          esp.etiquetaSerie || esp.titulo
        )
      );
    }
    return renderizarGrafico(esp.clave, esp.titulo, filas, (f) =>
      configuracionBarras(
        esp.titulo,
        esp.moneda ? "Monto (Bs)" : (esp.etiquetaSerie || "Cantidad"),
        f.map((x) => x.etiqueta),
        f.map((x) => Number(x.cantidad ?? x.total ?? 0)),
        {
          etiquetaSerie: esp.etiquetaSerie || esp.titulo,
          moneda: Boolean(esp.moneda),
          colorUnico: Boolean(esp.colorUnico)
        }
      )
    );
  });

  return Promise.all(tareas);
}

module.exports = {
  ANCHO_GRAFICO,
  ALTO_GRAFICO,
  PALETA,
  generarGraficosParaReporte
};
