# Documentación Técnica del Módulo de Reportes PDF y Gráficos Estadísticos

**Sistema:** Policlínica Rivera - Cochabamba  
**Entorno:** Node.js (CommonJS) + Express + MySQL (`mysql2/promise`) + Frontend Vanilla JS  

---

## 1. Librerías utilizadas

| Librería | Versión instalada | Propósito en el módulo |
| --- | --- | --- |
| `pdfkit` | `^0.21.0` | Generación programática de documentos PDF en formato A4 multipágina directamente en memoria (`Buffer`). |
| `chart.js` | `^4.6.2` | Creación de gráficos estadísticos (circular/torta, barras verticales y líneas) tanto en el navegador (`/vendor/chart.umd.min.js`) como en Node.js. |
| `chartjs-node-canvas` | `^5.0.0` | Renderizado server-side de gráficos Chart.js a imágenes PNG (`Buffer`) para incrustarlos en los documentos PDF mediante PDFKit. |
| `dayjs` | `^1.11.23` | Validación de fechas (`YYYY-MM-DD`), formateo de fechas de generación/períodos y nombres de archivos exportados. |

---

## 2. Cómo se instalaron

Desde la raíz del proyecto (`package.json` con `"type": "commonjs"`):

```powershell
npm install pdfkit chart.js chartjs-node-canvas dayjs
```

Para respetar la cabecera `Content-Security-Policy: default-src 'self'` configurada en `backend/server.js`, la distribución UMD de Chart.js para navegador se expone de forma local sin CDNs externos:

```js
// backend/server.js
app.get("/vendor/chart.umd.min.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "../node_modules/chart.js/dist/chart.umd.min.js"));
});
```

---

## 3. Cómo se importan PDFKit, Chart.js y Day.js

El sistema utiliza **CommonJS** (`require` / `module.exports`).

### En el servicio de gráficos (`backend/services/chartService.js`)

```js
const { ChartJSNodeCanvas } = require("chartjs-node-canvas");

const renderer = new ChartJSNodeCanvas({
  width: 760,
  height: 420,
  backgroundColour: "#ffffff"
});
```

### En el servicio de PDF (`backend/services/pdfReportService.js`)

```js
const PDFDocument = require("pdfkit");
const dayjs = require("dayjs");
```

### En el navegador (`vistas/index.html` y `vistas/reportes.js`)

```html
<script src="/vendor/chart.umd.min.js"></script>
<script src="scrip.js"></script>
<script src="reportes.js"></script>
```

---

## 4. Función que cumple cada archivo creado y modificado

### Archivos creados

- **`backend/services/reportesQueriesService.js`**  
  Capa de acceso a datos y seguridad por rol. Valida y construye el contexto de filtros (`desde`, `hasta`, `id_especialidad`, `id_profesional`, `q`), restringe el alcance si el usuario tiene rol `profesional`, obtiene los 6 conjuntos de datos para gráficos y ejecuta las consultas SQL parametrizadas para cada tipo de reporte (`general`, `pacientes`, `consultas`, `citas`, `pagos`, `medicamentos_tratamientos` y reportes auxiliares).
- **`backend/services/chartService.js`**  
  Servicio encargado de renderizar los gráficos estadísticos reales con `chartjs-node-canvas` y `chart.js` en buffers PNG listos para incrustarse en PDFKit. Incluye manejo explícito de conjuntos vacíos sin datos ficticios.
- **`backend/services/pdfReportService.js`**  
  Servicio independiente de maquetación y generación de documentos PDF en tamaño A4 con `pdfkit`: encabezado institucional (`POLICLÍNICA RIVERA - COCHABAMBA`), metadatos del período y filtros, tarjetas KPI, gráficos incrustados, sub-tablas estadísticas, tablas principales multipágina con cabeceras repetidas y pie de página con numeración `Página X de Y`.
- **`vistas/reportes.js`**  
  Componente modular de interfaz para el módulo **Reportes**: formulario de filtros dinámicos, tarjetas KPI, grilla responsiva de los 6 gráficos interactivos con `Chart`, sub-tablas estadísticas, tabla paginada de detalle y descarga directa de PDF/Excel vía `fetch` con token Bearer.
- **`DOCUMENTACION_REPORTES.md`**  
  Documentación técnica completa del módulo.

### Archivos modificados

- **`backend/controllers/reportesController.js`**: Orquesta los servicios de consultas, gráficos, PDF y exportación Excel.
- **`backend/routes/clinicaRoutes.js`**: Incorpora `/reportes/estadisticas` y `/reportes/:tipo/pdf`, manteniendo protegidas todas las rutas con `autenticar` y `autorizar("reportes:read" | "reportes:export")`.
- **`backend/server.js`**: Expone `/vendor/chart.umd.min.js` desde `node_modules` respetando la política CSP `'self'`.
- **`vistas/index.html`**: Incluye Chart.js local y `reportes.js`.
- **`vistas/scrip.js`**: Delega la vista de reportes en `vistas/reportes.js`.
- **`vistas/estilos.css`**: Agrega estilos responsivos para la grilla de gráficos, tarjetas de subresumen y mensajes de estado vacío.

---

## 5. Cómo funciona la generación de PDF

El servicio `backend/services/pdfReportService.js` crea el documento directamente en un `Buffer` en memoria (sin archivos temporales en disco) usando `bufferPages: true` para poder estampar el encabezado y la numeración total `Página X de Y` al finalizar el cuerpo:

```js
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

    y = dibujarTabla(doc, y, "Detalle de registros", datos.columnas, datos.items);
    aplicarEncabezadoYPie(doc, datos.titulo, fechaGeneracion);
    doc.end();
  });
}
```

Para insertar las imágenes generadas con Chart.js dentro del PDF:

```js
y = asegurarEspacio(doc, y, altoImg + 14);
doc.image(graf.buffer, xImg, y, {
  fit: [anchoImg, altoImg],
  align: "center",
  valign: "center"
});
```

Y el controlador envía el `Buffer` resultante directamente por HTTP:

```js
res.setHeader("Content-Type", "application/pdf");
res.setHeader("Content-Disposition", `attachment; filename="${nombreArchivo(req.params.tipo)}.pdf"`);
return res.send(pdfBuffer);
```

---

## 6. Cómo se generan los gráficos

### En el servidor (para incrustar en PDF)

`backend/services/chartService.js` utiliza `ChartJSNodeCanvas` y un plugin interno (`etiquetasDatosPlugin`) para dibujar porcentajes sobre gráficos circulares y valores exactos sobre barras y líneas:

```js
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
  return { clave, titulo, vacio: false, mensaje: null, buffer };
}
```

Los 6 gráficos estadísticos implementados son:

1. **Consultas por especialidad (%)** (`pie`)
2. **Consultas médicas por mes** (`bar`)
3. **Ingresos mensuales en Bs** (`bar`)
4. **Distribución de estados de las citas** (`pie` / `doughnut`)
5. **Evolución de pacientes registrados** (`line`)
6. **Consultas realizadas por profesional** (`bar`)

### En el navegador (`vistas/reportes.js`)

Cuando la respuesta de `/reportes/estadisticas` llega al cliente, `renderizarGraficosReportes()` destruye cualquier instancia previa (`instancia.destroy()`) y crea los 6 gráficos interactivos en elementos `<canvas>` usando `new window.Chart(ctx, config)`, o muestra un aviso claro cuando no hay registros para los filtros elegidos.

---

## 7. Cómo se obtienen los datos desde MySQL

Todas las consultas en `backend/services/reportesQueriesService.js` utilizan `pool.execute(...)` con marcadores `?` (consultas preparadas/parametrizadas) sobre las tablas reales de `clinica_bda`: `PACIENTES`, `PROFESIONALES`, `ESPECIALIDADES`, `SERVICIOS`, `CITAS`, `CONSULTAS`, `ATENCION_FLUJOS`, `CUENTAS_ATENCION`, `PAGOS`, `MEDICAMENTOS`, `CONSULTA_MEDICAMENTOS`, `TRATAMIENTOS`, `CONSULTA_TRATAMIENTOS` y `RECETAS`.

### Ejemplo real: Consultas por especialidad y por mes

```sql
SELECT COALESCE(e.nombre, 'Sin especialidad') AS etiqueta,
       COUNT(DISTINCT co.id_consulta) AS cantidad
  FROM CONSULTAS co
  INNER JOIN CITAS c ON c.id_cita = co.id_cita
  INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
  LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
 WHERE co.fecha_consulta >= ? AND co.fecha_consulta <= ?
 GROUP BY COALESCE(e.nombre, 'Sin especialidad')
 ORDER BY cantidad DESC, etiqueta ASC;
```

### Ejemplo real: Ingresos mensuales excluyendo pagos anulados o pendientes

```sql
SELECT DATE_FORMAT(pa.fecha_pago, '%Y-%m') AS mes,
       COALESCE(SUM(pa.monto), 0) AS total,
       COUNT(DISTINCT pa.id_pago) AS cantidad
  FROM PAGOS pa
  INNER JOIN PACIENTES p ON p.id_paciente = pa.id_paciente
  LEFT JOIN CONSULTAS co ON co.id_consulta = pa.id_consulta
  LEFT JOIN CITAS c_eff ON c_eff.id_cita = COALESCE(pa.id_cita, co.id_cita)
  LEFT JOIN PROFESIONALES pr ON pr.id_profesional = c_eff.id_profesional
  LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
  LEFT JOIN SERVICIOS s ON s.id_servicio = COALESCE(pa.id_servicio, c_eff.id_servicio)
 WHERE LOWER(COALESCE(pa.estado, '')) NOT IN ('anulado', 'cancelado', 'pendiente')
   AND pa.fecha_pago IS NOT NULL
 GROUP BY DATE_FORMAT(pa.fecha_pago, '%Y-%m')
 ORDER BY mes ASC;
```

### Control de acceso por rol

En `construirContextoFiltros(query, usuario)`:

- Un usuario con rol **`administrador`** puede consultar todos los filtros, especialidades y profesionales.
- Un usuario con rol **`profesional`** queda restringido estrictamente a su propio `id_profesional`; si intenta enviar otro `id_profesional` o `id_especialidad` en los parámetros de consulta, el backend responde `403 Forbidden`.

---

## 8. Rutas del módulo de reportes

Todas las rutas requieren cabecera `Authorization: Bearer <token>` validada por `autenticar`:

| Método | Ruta | Permiso requerido | Descripción |
| --- | --- | --- | --- |
| `GET` | `/reportes/filtros` | `reportes:read` | Devuelve especialidades, profesionales y alcance según el rol conectado. |
| `GET` | `/reportes/resumen` | `reportes:read` | Devuelve totales generales y distribución por especialidad. |
| `GET` | `/reportes/estadisticas` | `reportes:read` | Devuelve los KPIs y las 6 series de gráficos filtradas (`desde`, `hasta`, `id_especialidad`, `id_profesional`). |
| `GET` | `/reportes/:tipo` | `reportes:read` | Devuelve la tabla paginada, columnas y sub-resúmenes del reporte (`general`, `pacientes`, `consultas`, `citas`, `pagos`, `medicamentos_tratamientos`, `profesionales`, `tratamientos`, `recetas`). |
| `GET` | `/reportes/:tipo/pdf` | `reportes:export` | Genera y descarga directamente el documento PDF (`application/pdf`) con gráficos y tablas. |
| `GET` | `/reportes/:tipo/exportar` | `reportes:export` | Exporta el reporte en `?formato=pdf` o `?formato=excel`. |

---

## 9. Cómo modificar o agregar nuevos tipos de reportes

1. **Agregar la función de consulta SQL** en `backend/services/reportesQueriesService.js`:
   - Crea una función `async function reporteNuevo(filtros, limiteOverride)` usando consultas parametrizadas con `pool.execute`.
   - Devuelve `respuestaTabla(items, total, filtros, columnas, titulo, resumen)`.
   - Regístrala en el mapa `GENERADORES`:
     ```js
     const GENERADORES = {
       ...,
       nuevo_tipo: reporteNuevo
     };
     ```
2. **Asociar gráficos al nuevo reporte (opcional)** en `backend/services/chartService.js`:
   - Dentro de `generarGraficosParaReporte(tipo, datosGraficos, resumen)`, añade una rama `else if (tipo === "nuevo_tipo")` invocando `renderizarGrafico(...)`.
3. **Configurar tarjetas KPI y sub-tablas en el PDF** en `backend/services/pdfReportService.js`:
   - Agrega el `case "nuevo_tipo":` en `tarjetasResumenPorTipo(tipo, datos)` y, si tiene desgloses adicionales, en `subtablasPorTipo(tipo, datos)`.
4. **Exponerlo en el selector del frontend** en `vistas/reportes.js`:
   - Añade `["nuevo_tipo", "Nombre visible"]` en `opcionesTipoReporte()`.
   - Si tiene sub-tablas específicas en pantalla, agrégalas en `renderizarSubresumenReporte(tipo, resultado)`.
