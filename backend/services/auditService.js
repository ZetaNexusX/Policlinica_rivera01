const pool = require("../config/db");

/**
 * Registra una acción relevante en AUDITORIA_ACCIONES.
 * Nunca propaga errores de auditoría si se invoca en modo seguro para no romper
 * respuestas ya confirmadas, salvo cuando se usa dentro de una transacción crítica.
 */
async function registrarAuditoria(
  {
    req = null,
    usuario = null,
    accion,
    modulo,
    idRegistro = null,
    descripcion,
    detalle = null,
    resultado = "EXITOSO"
  },
  conexion = pool
) {
  try {
    const actor = usuario || req?.usuario || null;
    const idUsuario = actor?.id_usuario || null;
    const nombreUsuario = actor?.nombre_usuario || null;
    const rol = actor?.rol || null;
    const ipOrigen = req ? (req.ip || req.socket?.remoteAddress || null) : null;
    const detalleTexto = detalle ? JSON.stringify(detalle).slice(0, 4000) : null;

    await conexion.execute(
      `INSERT INTO AUDITORIA_ACCIONES
        (id_usuario, nombre_usuario, rol, accion, modulo, id_registro, descripcion, detalle_json, resultado, ip_origen)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        idUsuario,
        nombreUsuario ? String(nombreUsuario).slice(0, 80) : null,
        rol ? String(rol).slice(0, 30) : null,
        String(accion || "ACCION").slice(0, 80),
        String(modulo || "sistema").slice(0, 80),
        idRegistro !== undefined && idRegistro !== null ? String(idRegistro).slice(0, 60) : null,
        String(descripcion || "").slice(0, 500),
        detalleTexto,
        String(resultado || "EXITOSO").slice(0, 20),
        ipOrigen ? String(ipOrigen).slice(0, 64) : null
      ]
    );
  } catch (error) {
    console.error("Error al registrar auditoría:", error.message);
  }
}

module.exports = { registrarAuditoria };
