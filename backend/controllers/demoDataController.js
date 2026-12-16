const {
  errorHttp,
  enteroPositivo,
  asegurarAdministrador
} = require("../services/isolationService");
const {
  generarDatosDemostrativos,
  limpiarDatosDemostrativos,
  obtenerResumenDatosDemostrativos
} = require("../services/demoDataService");

async function obtenerResumenDemo(req, res, next) {
  try {
    asegurarAdministrador(req.usuario, "Solo el Administrador puede consultar el estado de los datos demostrativos.");
    const resumen = await obtenerResumenDatosDemostrativos();
    return res.json(resumen);
  } catch (error) {
    return next(error);
  }
}

async function generarDemo(req, res, next) {
  try {
    asegurarAdministrador(req.usuario, "Solo el Administrador puede generar datos demostrativos.");
    let cantidad = null;
    if (req.body && req.body.pacientes_por_profesional !== undefined && req.body.pacientes_por_profesional !== null && req.body.pacientes_por_profesional !== "") {
      const n = enteroPositivo(req.body.pacientes_por_profesional);
      if (!n || n < 5 || n > 10) {
        throw errorHttp("La cantidad de pacientes por profesional debe estar entre 5 y 10.", 400);
      }
      cantidad = n;
    }
    const resultado = await generarDatosDemostrativos({
      pacientesPorProfesional: cantidad,
      actor: req.usuario
    });
    return res.status(201).json({
      mensaje: "Datos demostrativos generados correctamente sin duplicar registros existentes.",
      resultado
    });
  } catch (error) {
    return next(error);
  }
}

async function limpiarDemo(req, res, next) {
  try {
    asegurarAdministrador(req.usuario, "Solo el Administrador puede limpiar los datos demostrativos.");
    const confirmacion = req.body?.confirmar === true || req.query.confirmar === "true";
    if (!confirmacion) {
      throw errorHttp("Confirme explícitamente la limpieza controlada enviando confirmar=true.", 400);
    }
    const eliminados = await limpiarDatosDemostrativos({
      actor: req.usuario,
      registrarAuditoria: true
    });
    return res.json({
      mensaje: "Datos demostrativos eliminados de forma controlada. Los pacientes y registros reales permanecen intactos.",
      eliminados
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  obtenerResumenDemo,
  generarDemo,
  limpiarDemo
};
