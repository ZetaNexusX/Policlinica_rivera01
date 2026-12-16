const pool = require("../config/db");
const {
  errorHttp,
  enteroPositivo,
  esAdministrador,
  esProfesional
} = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

function esObjeto(valor) {
  return valor && !Array.isArray(valor) && typeof valor === "object";
}

function asegurarGestionAsignaciones(req) {
  if (esProfesional(req.usuario)) {
    throw errorHttp("No tiene autorización para gestionar asignaciones de pacientes a otros profesionales.", 403);
  }
  if (!esAdministrador(req.usuario)) {
    throw errorHttp("Solo Administración puede administrar las asignaciones de pacientes.", 403);
  }
}

async function listarPorPaciente(req, res, next) {
  try {
    asegurarGestionAsignaciones(req);
    const idPaciente = enteroPositivo(req.params.id);
    if (!idPaciente) throw errorHttp("Identificador de paciente inválido.", 400);

    const [[paciente]] = await pool.execute(
      `SELECT id_paciente, CONCAT_WS(' ', nombre, apellido_pa, apellido_ma) AS paciente, ci
         FROM PACIENTES WHERE id_paciente = ? LIMIT 1`,
      [idPaciente]
    );
    if (!paciente) throw errorHttp("No se encontró el paciente solicitado.", 404);

    const [items] = await pool.execute(
      `SELECT pp.id_asignacion, pp.id_paciente, pp.id_profesional, pp.es_principal, pp.activo,
              pp.observaciones, pp.fecha_asignacion, pp.fecha_actualizacion,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              pr.id_especialidad, e.nombre AS especialidad
         FROM PACIENTE_PROFESIONALES pp
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = pp.id_profesional
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
        WHERE pp.id_paciente = ?
        ORDER BY pp.activo DESC, pp.es_principal DESC, pp.fecha_asignacion DESC`,
      [idPaciente]
    );

    return res.json({
      paciente,
      items: items.map((r) => ({
        ...r,
        es_principal: Boolean(r.es_principal),
        activo: Boolean(r.activo)
      }))
    });
  } catch (error) {
    return next(error);
  }
}

async function asignarProfesional(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    asegurarGestionAsignaciones(req);
    const idPaciente = enteroPositivo(req.params.id);
    if (!idPaciente) throw errorHttp("Identificador de paciente inválido.", 400);
    if (!esObjeto(req.body)) throw errorHttp("Envíe los datos en formato JSON.", 400);

    const idProfesional = enteroPositivo(req.body.id_profesional);
    if (!idProfesional) throw errorHttp("Seleccione un profesional válido.", 400);

    const esPrincipal = req.body.es_principal === undefined ? true : Boolean(req.body.es_principal);
    const reemplazarPrincipal = req.body.reemplazar_principal === true;
    const observaciones = typeof req.body.observaciones === "string"
      ? req.body.observaciones.trim().slice(0, 250) || null
      : null;

    await conexion.beginTransaction();

    const [[paciente]] = await conexion.execute(
      "SELECT id_paciente FROM PACIENTES WHERE id_paciente = ? LIMIT 1 FOR UPDATE",
      [idPaciente]
    );
    if (!paciente) throw errorHttp("El paciente seleccionado no existe.", 404);

    const [[profesional]] = await conexion.execute(
      `SELECT pr.id_profesional, e.nombre AS especialidad
         FROM PROFESIONALES pr
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
        WHERE pr.id_profesional = ? LIMIT 1`,
      [idProfesional]
    );
    if (!profesional) throw errorHttp("El profesional seleccionado no existe.", 404);

    if (reemplazarPrincipal) {
      // Desactiva las asignaciones activas previas para transferir el paciente al nuevo profesional
      // sin eliminar su historial médico ni consultas anteriores.
      await conexion.execute(
        `UPDATE PACIENTE_PROFESIONALES
            SET activo = 0, es_principal = 0
          WHERE id_paciente = ? AND id_profesional <> ?`,
        [idPaciente, idProfesional]
      );
    } else if (esPrincipal) {
      await conexion.execute(
        `UPDATE PACIENTE_PROFESIONALES
            SET es_principal = 0
          WHERE id_paciente = ? AND id_profesional <> ?`,
        [idPaciente, idProfesional]
      );
    }

    const [[existente]] = await conexion.execute(
      `SELECT id_asignacion, activo
         FROM PACIENTE_PROFESIONALES
        WHERE id_paciente = ? AND id_profesional = ?
        LIMIT 1 FOR UPDATE`,
      [idPaciente, idProfesional]
    );

    let idAsignacion;
    if (existente) {
      idAsignacion = existente.id_asignacion;
      await conexion.execute(
        `UPDATE PACIENTE_PROFESIONALES
            SET activo = 1, es_principal = ?, observaciones = COALESCE(?, observaciones)
          WHERE id_asignacion = ?`,
        [esPrincipal ? 1 : 0, observaciones, idAsignacion]
      );
    } else {
      const [resInsert] = await conexion.execute(
        `INSERT INTO PACIENTE_PROFESIONALES
          (id_paciente, id_profesional, es_principal, activo, observaciones)
         VALUES (?, ?, ?, 1, ?)`,
        [idPaciente, idProfesional, esPrincipal ? 1 : 0, observaciones]
      );
      idAsignacion = resInsert.insertId;
    }

    await registrarAuditoria({
      req,
      accion: reemplazarPrincipal ? "REASIGNAR_PACIENTE" : "ASIGNAR_PACIENTE",
      modulo: "asignaciones",
      idRegistro: idAsignacion,
      descripcion: `Paciente #${idPaciente} asignado a profesional #${idProfesional}`,
      detalle: { id_paciente: idPaciente, id_profesional: idProfesional, es_principal: esPrincipal, reemplazar_principal: reemplazarPrincipal }
    }, conexion);

    await conexion.commit();
    return res.status(existente ? 200 : 201).json({
      mensaje: reemplazarPrincipal
        ? "Profesional responsable cambiado correctamente. Se conservó todo el historial médico."
        : "Profesional asignado al paciente correctamente.",
      id: idAsignacion
    });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function actualizarAsignacion(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    asegurarGestionAsignaciones(req);
    const idPaciente = enteroPositivo(req.params.id);
    const idAsignacion = enteroPositivo(req.params.idAsignacion);
    if (!idPaciente || !idAsignacion) throw errorHttp("Identificador inválido.", 400);
    if (!esObjeto(req.body)) throw errorHttp("Envíe los datos en formato JSON.", 400);

    await conexion.beginTransaction();
    const [[actual]] = await conexion.execute(
      `SELECT id_asignacion, id_paciente, id_profesional, es_principal, activo, observaciones
         FROM PACIENTE_PROFESIONALES
        WHERE id_asignacion = ? AND id_paciente = ?
        LIMIT 1 FOR UPDATE`,
      [idAsignacion, idPaciente]
    );
    if (!actual) throw errorHttp("No se encontró la asignación solicitada.", 404);

    const activo = req.body.activo === undefined ? Boolean(actual.activo) : Boolean(req.body.activo);
    const esPrincipal = activo
      ? (req.body.es_principal === undefined ? Boolean(actual.es_principal) : Boolean(req.body.es_principal))
      : false;
    const observaciones = req.body.observaciones === undefined
      ? actual.observaciones
      : (typeof req.body.observaciones === "string" ? req.body.observaciones.trim().slice(0, 250) || null : null);

    if (esPrincipal) {
      await conexion.execute(
        "UPDATE PACIENTE_PROFESIONALES SET es_principal = 0 WHERE id_paciente = ? AND id_asignacion <> ?",
        [idPaciente, idAsignacion]
      );
    }

    await conexion.execute(
      `UPDATE PACIENTE_PROFESIONALES
          SET activo = ?, es_principal = ?, observaciones = ?
        WHERE id_asignacion = ?`,
      [activo ? 1 : 0, esPrincipal ? 1 : 0, observaciones, idAsignacion]
    );

    await registrarAuditoria({
      req,
      accion: "ACTUALIZAR_ASIGNACION",
      modulo: "asignaciones",
      idRegistro: idAsignacion,
      descripcion: `Asignación #${idAsignacion} de paciente #${idPaciente} actualizada (activo: ${activo})`,
      detalle: { id_paciente: idPaciente, activo, es_principal: esPrincipal }
    }, conexion);

    await conexion.commit();
    return res.json({ mensaje: "Asignación actualizada correctamente." });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function desactivarAsignacion(req, res, next) {
  try {
    asegurarGestionAsignaciones(req);
    const idPaciente = enteroPositivo(req.params.id);
    const idAsignacion = enteroPositivo(req.params.idAsignacion);
    if (!idPaciente || !idAsignacion) throw errorHttp("Identificador inválido.", 400);

    const [resultado] = await pool.execute(
      `UPDATE PACIENTE_PROFESIONALES
          SET activo = 0, es_principal = 0
        WHERE id_asignacion = ? AND id_paciente = ?`,
      [idAsignacion, idPaciente]
    );
    if (!resultado.affectedRows) throw errorHttp("No se encontró la asignación solicitada.", 404);

    await registrarAuditoria({
      req,
      accion: "DESACTIVAR_ASIGNACION",
      modulo: "asignaciones",
      idRegistro: idAsignacion,
      descripcion: `Asignación #${idAsignacion} de paciente #${idPaciente} desactivada`
    });

    return res.json({ mensaje: "Asignación desactivada correctamente. El historial médico se conserva intacto." });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listarPorPaciente,
  asignarProfesional,
  actualizarAsignacion,
  desactivarAsignacion
};
