const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const pool = require("../config/db");
const { inicializarSeguridad } = require("../services/securityService");
const {
  generarDatosDemostrativos,
  limpiarDatosDemostrativos,
  obtenerResumenDatosDemostrativos
} = require("../services/demoDataService");

async function ejecutar() {
  const comando = (process.argv[2] || "status").toLowerCase();
  await inicializarSeguridad();

  if (comando === "seed") {
    const cantidadArg = process.argv[3] ? Number(process.argv[3]) : null;
    const resultado = await generarDatosDemostrativos({
      pacientesPorProfesional: Number.isInteger(cantidadArg) ? cantidadArg : null
    });
    console.log("Generación de datos demostrativos completada:");
    console.log(JSON.stringify(resultado, null, 2));
  } else if (comando === "clean") {
    const eliminados = await limpiarDatosDemostrativos({ registrarAuditoria: true });
    console.log("Limpieza controlada de datos demostrativos completada:");
    console.log(JSON.stringify(eliminados, null, 2));
  } else if (comando === "status") {
    const resumen = await obtenerResumenDatosDemostrativos();
    console.log("Estado actual de datos demostrativos y reales:");
    console.log(JSON.stringify(resumen, null, 2));
  } else {
    console.error("Uso: node backend/scripts/demoData.js [seed|clean|status] [pacientesPorProfesional]");
    process.exitCode = 1;
  }

  await pool.end();
}

ejecutar().catch(async (error) => {
  console.error("Error en operación de datos demostrativos:", error.message);
  try { await pool.end(); } catch (_) { /* noop */ }
  process.exit(1);
});
