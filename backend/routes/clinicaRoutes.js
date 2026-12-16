const express = require("express");
const {
  recursos,
  crearControlador,
  crearControladorEstado,
  listarProfesionalesPorEspecialidad,
  obtenerResumen,
  probarConexion
} = require("../controllers/clinicaController");
const { iniciarSesion, perfil, cerrarSesion } = require("../controllers/authController");
const usuarios = require("../controllers/usuariosController");
const atenciones = require("../controllers/atencionesController");
const pagos = require("../controllers/pagosController");
const reportes = require("../controllers/reportesController");
const horarios = require("../controllers/horariosController");
const asignaciones = require("../controllers/asignacionesController");
const catalogoTratamientos = require("../controllers/tratamientosCatalogoController");
const adminCatalogos = require("../controllers/adminCatalogosController");
const demoData = require("../controllers/demoDataController");
const publico = require("../controllers/publicoController");
const { autenticar, autorizar, autorizarAlguno } = require("../middleware/auth");

const router = express.Router();

// Rutas públicas institucionales (sin datos médicos privados ni credenciales) y autenticación.
router.get("/publico/inicio", publico.obtenerResumenPublico);
router.post("/auth/login", iniciarSesion);
router.get("/auth/me", autenticar, perfil);
router.post("/auth/logout", autenticar, cerrarSesion);

router.use(autenticar);

router.get("/resumen", autorizar("resumen:read"), obtenerResumen);
router.get("/prueba-db", autorizar("resumen:read"), probarConexion);

function registrarRecurso(ruta, recurso, permiso) {
  const controlador = crearControlador(recurso);
  router.get(ruta, autorizar(`${permiso}:read`), controlador.listar);
  router.get(`${ruta}/:id`, autorizar(`${permiso}:read`), controlador.obtenerUno);
  router.post(ruta, autorizar(`${permiso}:create`), controlador.guardar);
  router.put(`${ruta}/:id`, autorizar(`${permiso}:update`), controlador.actualizar);
  router.delete(`${ruta}/:id`, autorizar(`${permiso}:delete`), controlador.eliminar);
}

registrarRecurso("/areas", recursos.areas, "areas");
registrarRecurso("/especialidades", recursos.especialidades, "especialidades");
router.patch("/especialidades/:id/estado", autorizar("especialidades:update"), crearControladorEstado(recursos.especialidades));
router.get("/especialidades/:id/profesionales", autorizar("profesionales:read"), listarProfesionalesPorEspecialidad);
registrarRecurso("/pacientes", recursos.pacientes, "pacientes");
router.get("/pacientes/:id/historial", autorizar("pacientes:read"), atenciones.obtenerHistorialPaciente);
router.get("/pacientes/:id/asignaciones", autorizarAlguno(["asignaciones:read", "pacientes:update"]), asignaciones.listarPorPaciente);
router.post("/pacientes/:id/asignaciones", autorizarAlguno(["asignaciones:create", "pacientes:update"]), asignaciones.asignarProfesional);
router.put("/pacientes/:id/asignaciones/:idAsignacion", autorizarAlguno(["asignaciones:update", "pacientes:update"]), asignaciones.actualizarAsignacion);
router.delete("/pacientes/:id/asignaciones/:idAsignacion", autorizarAlguno(["asignaciones:delete", "pacientes:update"]), asignaciones.desactivarAsignacion);

registrarRecurso("/profesionales", recursos.profesionales, "profesionales");
router.patch("/profesionales/:id/estado", autorizar("profesionales:update"), crearControladorEstado(recursos.profesionales));
router.get("/horarios", autorizar("horarios:read"), horarios.listarTodos);
router.get("/horarios/mi-horario", autorizar("horarios:read"), horarios.miHorario);
router.get("/horarios/disponibilidad", autorizarAlguno(["horarios:read", "citas:read", "citas:create", "citas:update"]), horarios.obtenerDisponibilidad);
router.get("/horarios/profesional/:id", autorizar("horarios:read"), horarios.listarPorProfesional);
router.post("/horarios", autorizar("horarios:create"), horarios.crear);
router.put("/horarios/:id", autorizar("horarios:update"), horarios.actualizar);
router.delete("/horarios/:id", autorizar("horarios:delete"), horarios.eliminar);

router.get("/catalogo-tratamientos", autorizarAlguno(["catalogo-tratamientos:read", "tratamientos:read", "atenciones:read", "atenciones:create"]), catalogoTratamientos.listar);
router.get("/catalogo-tratamientos/:id", autorizarAlguno(["catalogo-tratamientos:read", "tratamientos:read", "atenciones:read"]), catalogoTratamientos.obtenerUno);
router.post("/catalogo-tratamientos", autorizarAlguno(["catalogo-tratamientos:create", "tratamientos:create"]), catalogoTratamientos.crear);
router.put("/catalogo-tratamientos/:id", autorizarAlguno(["catalogo-tratamientos:update", "tratamientos:update"]), catalogoTratamientos.actualizar);
router.patch("/catalogo-tratamientos/:id/estado", autorizarAlguno(["catalogo-tratamientos:update", "tratamientos:update"]), catalogoTratamientos.cambiarEstado);
router.delete("/catalogo-tratamientos/:id", autorizarAlguno(["catalogo-tratamientos:delete", "tratamientos:delete"]), catalogoTratamientos.eliminar);
registrarRecurso("/servicios", recursos.servicios, "servicios");
router.patch("/servicios/:id/estado", autorizar("servicios:update"), crearControladorEstado(recursos.servicios));
registrarRecurso("/citas", recursos.citas, "citas");
// Las consultas nuevas se realizan exclusivamente mediante /atenciones para
// asegurar que se respeten las tres etapas obligatorias. Las consultas
// históricas conservan su consulta de solo lectura.
{
  const consultas = crearControlador(recursos.consultas);
  router.get("/consultas", autorizar("consultas:read"), consultas.listar);
  router.get("/consultas/:id", autorizar("consultas:read"), consultas.obtenerUno);
}
registrarRecurso("/historial-medico", recursos.historialMedico, "historial-medico");
// Estos catálogos conservan los registros históricos en consulta. Las nuevas
// indicaciones y recetas sólo nacen dentro de /atenciones, donde el backend
// valida el orden obligatorio de las tres etapas.
{
  const tratamientos = crearControlador(recursos.tratamientos);
  router.get("/tratamientos", autorizar("tratamientos:read"), tratamientos.listar);
  router.get("/tratamientos/:id", autorizar("tratamientos:read"), tratamientos.obtenerUno);
}
registrarRecurso("/medicamentos", recursos.medicamentos, "medicamentos");
{
  const recetas = crearControlador(recursos.recetas);
  router.get("/recetas", autorizar("recetas:read"), recetas.listar);
  router.get("/recetas/:id", autorizar("recetas:read"), recetas.obtenerUno);
}
// Módulo completo de pagos: soporta pagos directos por paciente/servicio
// y pagos vinculados al flujo de atención médica, con validación y control
// de duplicados.
router.get("/pagos", autorizar("pagos:read"), pagos.listarPagos);
router.get("/pagos/cuentas-pendientes", autorizar("pagos:read"), pagos.listarCuentasPendientes);
router.get("/pagos/pendientes-paciente/:id", autorizarAlguno(["pagos:create", "pagos:read"]), pagos.pendientesPaciente);
router.get("/pagos/:id/comprobante", autorizar("pagos:read"), pagos.obtenerComprobante);
router.get("/pagos/:id", autorizar("pagos:read"), pagos.obtenerPago);
router.post("/pagos", autorizar("pagos:create"), pagos.crearPago);
router.put("/pagos/:id", autorizar("pagos:update"), pagos.actualizarPago);
router.patch("/pagos/:id/anular", autorizarAlguno(["pagos:anular", "pagos:update"]), pagos.anularPago);
router.delete("/pagos/:id", autorizar("pagos:delete"), pagos.eliminarPago);

router.get("/atenciones/pacientes-disponibles", autorizar("atenciones:create"), atenciones.listarPacientesDisponibles);
router.get("/atenciones/citas-disponibles", autorizar("atenciones:create"), atenciones.listarCitasDisponibles);
router.get("/atenciones", autorizar("atenciones:read"), atenciones.listarAtenciones);
router.get("/atenciones/:id", autorizar("atenciones:read"), atenciones.obtenerAtencion);
router.post("/atenciones", autorizar("atenciones:create"), atenciones.crearAtencion);
router.put("/atenciones/:id", autorizar("atenciones:update"), atenciones.actualizarAtencion);
router.put("/atenciones/:id/indicaciones", autorizar("atenciones:create"), atenciones.guardarIndicaciones);
router.post("/atenciones/:id/pagos", autorizarAlguno(["atenciones:pay", "pagos:create"]), atenciones.registrarPago);

router.get("/auditoria", autorizar("auditoria:read"), adminCatalogos.listarAuditoria);
router.get("/demo/resumen", demoData.obtenerResumenDemo);
router.post("/demo/generar", demoData.generarDemo);
router.delete("/demo/limpiar", demoData.limpiarDemo);
router.get("/configuracion-publica", autorizar("sucursales:read"), publico.obtenerConfiguracionPublica);
router.put("/configuracion-publica", autorizar("sucursales:update"), publico.actualizarConfiguracionPublica);

router.get("/sucursales", autorizarAlguno(["sucursales:read", "horarios:read", "citas:read"]), adminCatalogos.listarSucursales);
router.get("/sucursales/:id", autorizar("sucursales:read"), adminCatalogos.obtenerSucursal);
router.post("/sucursales", autorizar("sucursales:create"), adminCatalogos.crearSucursal);
router.put("/sucursales/:id", autorizar("sucursales:update"), adminCatalogos.actualizarSucursal);
router.delete("/sucursales/:id", autorizar("sucursales:delete"), adminCatalogos.eliminarSucursal);

router.get("/metodos-pago", autorizarAlguno(["metodos-pago:read", "pagos:read", "pagos:create", "atenciones:pay"]), adminCatalogos.listarMetodosPago);
router.get("/metodos-pago/:id", autorizar("metodos-pago:read"), adminCatalogos.obtenerMetodoPago);
router.post("/metodos-pago", autorizar("metodos-pago:create"), adminCatalogos.crearMetodoPago);
router.put("/metodos-pago/:id", autorizar("metodos-pago:update"), adminCatalogos.actualizarMetodoPago);
router.delete("/metodos-pago/:id", autorizar("metodos-pago:delete"), adminCatalogos.eliminarMetodoPago);

router.get("/reportes/filtros", autorizar("reportes:read"), reportes.obtenerFiltros);
router.get("/reportes/resumen", autorizar("reportes:read"), reportes.obtenerResumenReportes);
router.get("/reportes/estadisticas", autorizar("reportes:read"), reportes.obtenerEstadisticas);
router.get("/reportes/:tipo/pdf", autorizar("reportes:export"), reportes.descargarPdf);
router.get("/reportes/:tipo/exportar", autorizar("reportes:export"), reportes.exportarReporte);
router.get("/reportes/:tipo", autorizar("reportes:read"), reportes.obtenerReporte);

router.get("/permisos", autorizar("permisos:read"), usuarios.listarPermisos);
router.get("/usuarios", autorizar("usuarios:read"), usuarios.listarUsuarios);
router.get("/usuarios/:id", autorizar("usuarios:read"), usuarios.obtenerUsuario);
router.post("/usuarios", autorizar("usuarios:create"), usuarios.crearUsuario);
router.put("/usuarios/:id", autorizar("usuarios:update"), usuarios.actualizarUsuario);
router.patch("/usuarios/:id/estado", autorizar("usuarios:delete"), usuarios.cambiarEstado);
router.patch("/usuarios/:id/contrasena", autorizar("usuarios:password"), usuarios.restablecerContrasena);

module.exports = router;
