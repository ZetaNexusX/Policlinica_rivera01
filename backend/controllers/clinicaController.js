const pool = require("../config/db");
const {
  errorHttp,
  enteroPositivo,
  esAdministrador,
  esProfesional,
  esRecepcionista,
  asegurarAdministrador,
  obtenerIdProfesionalPropio,
  obtenerEspecialidadesProfesional,
  obtenerEspecialidadesDeProfesionalPorId,
  asegurarPacienteDeProfesional,
  validarCitaContraHorario
} = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

const LIMITE_PREDETERMINADO = 10;
const LIMITE_MAXIMO = 50;

// Todas las partes interpoladas en estas consultas son constantes de este archivo.
// Los valores recibidos del cliente se envían exclusivamente como parámetros.
const recursos = {
  areas: {
    tabla: "AREAS", alias: "a", clave: "id_area", columnas: ["nombre", "descripcion"], obligatorios: ["nombre"],
    select: "a.id_area, a.nombre, a.descripcion", desde: "AREAS a", buscar: ["a.nombre", "a.descripcion"], ordenar: "a.nombre, a.id_area"
  },
  especialidades: {
    tabla: "ESPECIALIDADES", alias: "e", clave: "id_especialidad", columnas: ["nombre", "descripcion", "estado"], obligatorios: ["nombre"],
    select: "e.id_especialidad, e.nombre, e.descripcion, COALESCE(e.estado, 'Activo') AS estado", desde: "ESPECIALIDADES e", buscar: ["e.nombre", "e.descripcion"], ordenar: "e.nombre, e.id_especialidad"
  },
  pacientes: {
    tabla: "PACIENTES", alias: "p", clave: "id_paciente",
    columnas: ["nombre", "apellido_pa", "apellido_ma", "ci", "telefono", "fecha_nacimiento", "direccion", "sexo"],
    obligatorios: ["nombre", "apellido_pa", "apellido_ma"],
    select: `p.id_paciente, p.nombre, p.apellido_pa, p.apellido_ma, p.ci, p.telefono, p.fecha_nacimiento, p.direccion, p.sexo, p.fecha_registro,
             CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
             COALESCE((SELECT GROUP_CONCAT(DISTINCT CONCAT(CONCAT_WS(' ', prx.nombre, prx.apellido_pa, prx.apellido_ma), IF(ex.nombre IS NOT NULL, CONCAT(' (', ex.nombre, ')'), '')) ORDER BY ppx.es_principal DESC, prx.nombre SEPARATOR ', ')
                         FROM PACIENTE_PROFESIONALES ppx
                         INNER JOIN PROFESIONALES prx ON prx.id_profesional = ppx.id_profesional
                         LEFT JOIN ESPECIALIDADES ex ON ex.id_especialidad = prx.id_especialidad
                        WHERE ppx.id_paciente = p.id_paciente AND ppx.activo = 1), 'Sin asignar') AS profesionales_asignados,
             (SELECT ppx.id_profesional FROM PACIENTE_PROFESIONALES ppx
               WHERE ppx.id_paciente = p.id_paciente AND ppx.activo = 1
               ORDER BY ppx.es_principal DESC, ppx.id_asignacion ASC LIMIT 1) AS id_profesional`,
    desde: "PACIENTES p",
    buscar: ["p.nombre", "p.apellido_pa", "p.apellido_ma", "p.ci", "p.telefono"],
    ordenar: "p.nombre, p.apellido_pa, p.id_paciente"
  },
  profesionales: {
    tabla: "PROFESIONALES", alias: "pr", clave: "id_profesional",
    columnas: ["nombre", "apellido_pa", "apellido_ma", "telefono", "cargo", "id_area", "id_especialidad", "estado"],
    obligatorios: ["nombre", "apellido_pa", "apellido_ma", "id_especialidad"],
    relaciones: { id_area: ["AREAS", "id_area"], id_especialidad: ["ESPECIALIDADES", "id_especialidad"] },
    select: `pr.id_profesional, pr.nombre, pr.apellido_pa, pr.apellido_ma, pr.telefono, pr.cargo, pr.id_area, pr.id_especialidad,
             COALESCE(pr.estado, 'Activo') AS estado,
             CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
             a.nombre AS area,
             COALESCE(NULLIF((SELECT GROUP_CONCAT(DISTINCT ex.nombre ORDER BY pex.es_principal DESC, ex.nombre SEPARATOR ', ')
                                FROM PROFESIONAL_ESPECIALIDADES pex
                                INNER JOIN ESPECIALIDADES ex ON ex.id_especialidad = pex.id_especialidad
                               WHERE pex.id_profesional = pr.id_profesional AND pex.activo = 1), ''), e.nombre) AS especialidad`,
    desde: "PROFESIONALES pr LEFT JOIN AREAS a ON a.id_area = pr.id_area LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad",
    buscar: ["pr.nombre", "pr.apellido_pa", "pr.apellido_ma", "pr.telefono", "pr.cargo", "a.nombre", "e.nombre"],
    ordenar: "pr.nombre, pr.apellido_pa, pr.id_profesional"
  },
  servicios: {
    tabla: "SERVICIOS", alias: "s", clave: "id_servicio", columnas: ["nombre_servicio", "descripcion", "precio", "id_area", "id_especialidad", "estado"], obligatorios: ["nombre_servicio", "id_especialidad"],
    relaciones: { id_area: ["AREAS", "id_area"], id_especialidad: ["ESPECIALIDADES", "id_especialidad"] },
    select: "s.id_servicio, s.nombre_servicio, s.descripcion, s.precio, s.id_area, s.id_especialidad, COALESCE(s.estado, 'Activo') AS estado, a.nombre AS area, e.nombre AS especialidad",
    desde: "SERVICIOS s LEFT JOIN AREAS a ON a.id_area = s.id_area LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = s.id_especialidad",
    buscar: ["s.nombre_servicio", "s.descripcion", "a.nombre", "e.nombre"], ordenar: "e.nombre, s.nombre_servicio, s.id_servicio"
  },
  citas: {
    tabla: "CITAS", alias: "c", clave: "id_cita", columnas: ["id_paciente", "id_profesional", "id_servicio", "fecha", "hora", "estado", "motivo"],
    obligatorios: ["id_paciente", "id_profesional", "id_servicio", "fecha", "hora"],
    relaciones: { id_paciente: ["PACIENTES", "id_paciente"], id_profesional: ["PROFESIONALES", "id_profesional"], id_servicio: ["SERVICIOS", "id_servicio"] },
    select: "c.id_cita, c.id_paciente, c.id_profesional, c.id_servicio, s.id_especialidad AS id_especialidad_servicio, c.fecha, c.hora, c.duracion_minutos, c.motivo, c.estado, CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente, CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional, s.nombre_servicio AS servicio, e.nombre AS especialidad, CONCAT_WS(' · ', CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma), DATE_FORMAT(c.fecha, '%Y-%m-%d'), TIME_FORMAT(c.hora, '%H:%i')) AS descripcion_cita",
    desde: "CITAS c INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional INNER JOIN SERVICIOS s ON s.id_servicio = c.id_servicio LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = s.id_especialidad",
    buscar: ["p.nombre", "p.apellido_pa", "p.apellido_ma", "pr.nombre", "pr.apellido_pa", "pr.apellido_ma", "s.nombre_servicio", "e.nombre", "CAST(c.fecha AS CHAR)", "c.estado", "c.motivo"],
    ordenar: "c.fecha DESC, c.hora DESC, c.id_cita DESC"
  },
  consultas: {
    tabla: "CONSULTAS", alias: "co", clave: "id_consulta", columnas: ["fecha_consulta", "motivo", "diagnostico", "observacion", "id_cita"], obligatorios: [],
    relaciones: { id_cita: ["CITAS", "id_cita"] },
    select: "co.id_consulta, co.fecha_consulta, co.motivo, co.diagnostico, co.observacion, co.id_cita, c.id_profesional, c.id_paciente, c.id_servicio, c.fecha AS fecha_cita, c.hora AS hora_cita, pr.id_especialidad, s.id_especialidad AS id_especialidad_servicio, e.nombre AS especialidad, s.nombre_servicio AS servicio, CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente, CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional",
    desde: "CONSULTAS co LEFT JOIN CITAS c ON c.id_cita = co.id_cita LEFT JOIN PACIENTES p ON p.id_paciente = c.id_paciente LEFT JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = COALESCE(s.id_especialidad, pr.id_especialidad)",
    buscar: ["p.nombre", "p.apellido_pa", "p.apellido_ma", "pr.nombre", "pr.apellido_pa", "pr.apellido_ma", "e.nombre", "s.nombre_servicio", "co.motivo", "co.diagnostico", "co.observacion", "CAST(co.fecha_consulta AS CHAR)"],
    ordenar: "co.fecha_consulta DESC, co.id_consulta DESC"
  },
  historialMedico: {
    tabla: "HISTORIAL_MEDICO", alias: "h", clave: "id_historial", columnas: ["fecha", "antecedentes", "alergias", "observaciones", "id_paciente", "id_profesional"], obligatorios: ["id_paciente"],
    relaciones: { id_paciente: ["PACIENTES", "id_paciente"], id_profesional: ["PROFESIONALES", "id_profesional"] },
    select: "h.id_historial, h.fecha, h.antecedentes, h.alergias, h.observaciones, h.id_paciente, h.id_profesional, pr.id_especialidad, e.nombre AS especialidad, CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente, CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional",
    desde: "HISTORIAL_MEDICO h INNER JOIN PACIENTES p ON p.id_paciente = h.id_paciente LEFT JOIN PROFESIONALES pr ON pr.id_profesional = h.id_profesional LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad",
    buscar: ["p.nombre", "p.apellido_pa", "p.apellido_ma", "pr.nombre", "pr.apellido_pa", "e.nombre", "h.antecedentes", "h.alergias", "h.observaciones", "CAST(h.fecha AS CHAR)"],
    ordenar: "h.fecha DESC, h.id_historial DESC"
  },
  tratamientos: {
    tabla: "TRATAMIENTOS", alias: "t", clave: "id_tratamiento", columnas: ["nombre_tratamiento", "descripcion", "fecha_inicio", "fecha_fin", "estado", "id_paciente", "id_profesional"], obligatorios: ["id_paciente", "id_profesional"],
    relaciones: { id_paciente: ["PACIENTES", "id_paciente"], id_profesional: ["PROFESIONALES", "id_profesional"] },
    select: "t.id_tratamiento, t.nombre_tratamiento, t.descripcion, t.fecha_inicio, t.fecha_fin, t.estado, t.id_paciente, t.id_profesional, CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente, CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional",
    desde: "TRATAMIENTOS t INNER JOIN PACIENTES p ON p.id_paciente = t.id_paciente INNER JOIN PROFESIONALES pr ON pr.id_profesional = t.id_profesional",
    buscar: ["t.nombre_tratamiento", "t.descripcion", "t.estado", "p.nombre", "p.apellido_pa", "p.apellido_ma", "pr.nombre", "pr.apellido_pa", "pr.apellido_ma"],
    ordenar: "t.fecha_inicio DESC, t.id_tratamiento DESC"
  },
  medicamentos: {
    tabla: "MEDICAMENTOS", alias: "m", clave: "id_medicamento", columnas: ["nombre", "tipo", "descripcion", "cantidad", "precio"], obligatorios: ["nombre"],
    select: "m.id_medicamento, m.nombre, m.tipo, m.descripcion, m.cantidad, m.precio", desde: "MEDICAMENTOS m", buscar: ["m.nombre", "m.tipo", "m.descripcion"], ordenar: "m.nombre, m.id_medicamento"
  },
  recetas: {
    tabla: "RECETAS", alias: "r", clave: "id_receta", columnas: ["fecha", "indicaciones", "id_paciente", "id_profesional"], obligatorios: ["id_paciente", "id_profesional"],
    relaciones: { id_paciente: ["PACIENTES", "id_paciente"], id_profesional: ["PROFESIONALES", "id_profesional"] },
    select: "r.id_receta, r.fecha, r.indicaciones, r.id_paciente, r.id_profesional, CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente, CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional",
    desde: "RECETAS r INNER JOIN PACIENTES p ON p.id_paciente = r.id_paciente INNER JOIN PROFESIONALES pr ON pr.id_profesional = r.id_profesional",
    buscar: ["p.nombre", "p.apellido_pa", "p.apellido_ma", "pr.nombre", "pr.apellido_pa", "pr.apellido_ma", "r.indicaciones", "CAST(r.fecha AS CHAR)"],
    ordenar: "r.fecha DESC, r.id_receta DESC"
  },
  pagos: {
    tabla: "PAGOS", alias: "pa", clave: "id_pago", columnas: ["fecha_pago", "monto", "metodo_pago", "estado", "id_paciente", "id_cita"], obligatorios: ["id_paciente", "id_cita"],
    relaciones: { id_paciente: ["PACIENTES", "id_paciente"], id_cita: ["CITAS", "id_cita"] },
    select: "pa.id_pago, pa.fecha_pago, pa.monto, pa.metodo_pago, pa.estado, pa.id_paciente, pa.id_cita, CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente, c.fecha AS fecha_cita, c.hora AS hora_cita",
    desde: "PAGOS pa INNER JOIN PACIENTES p ON p.id_paciente = pa.id_paciente INNER JOIN CITAS c ON c.id_cita = pa.id_cita",
    buscar: ["p.nombre", "p.apellido_pa", "p.apellido_ma", "CAST(pa.fecha_pago AS CHAR)", "pa.metodo_pago", "pa.estado", "CAST(c.fecha AS CHAR)"],
    ordenar: "pa.fecha_pago DESC, pa.id_pago DESC"
  }
};

function esObjeto(datos) {
  return datos && !Array.isArray(datos) && typeof datos === "object";
}

function tieneContenido(valor) {
  return valor !== undefined && valor !== null && String(valor).trim() !== "";
}

function limpiarValor(valor) {
  if (typeof valor !== "string") return valor;
  const texto = valor.trim();
  return texto === "" ? null : texto;
}

function obtenerPaginacion(query) {
  const pagina = enteroPositivo(query.page) || 1;
  const limiteSolicitado = enteroPositivo(query.limit) || LIMITE_PREDETERMINADO;
  return { pagina, limite: Math.min(limiteSolicitado, LIMITE_MAXIMO) };
}

function obtenerConsulta(query) {
  if (typeof query.q !== "string") return "";
  return query.q.trim().slice(0, 100);
}

async function construirCondicionesAlcance(recurso, req) {
  const condiciones = [];
  const parametros = [];
  const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
  const esRecep = esRecepcionista(req.usuario);

  if (
    esRecep &&
    (recurso === recursos.historialMedico ||
      recurso === recursos.consultas ||
      recurso === recursos.tratamientos ||
      recurso === recursos.recetas)
  ) {
    throw errorHttp("El rol Recepción no tiene autorización para acceder a información clínica confidencial.", 403);
  }

  if (recurso === recursos.pacientes) {
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar pacientes de otro profesional.", 403);
      }
      condiciones.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = p.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfPropio);
    } else if (req.query.id_profesional) {
      const idFiltro = enteroPositivo(req.query.id_profesional);
      if (!idFiltro) throw errorHttp("El profesional indicado no es válido.", 400);
      condiciones.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = p.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idFiltro);
    }
  } else if (recurso === recursos.profesionales) {
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar información de otro profesional.", 403);
      }
      condiciones.push("pr.id_profesional = ?");
      parametros.push(idProfPropio);
    } else {
      if (req.query.id_especialidad) {
        const idEsp = enteroPositivo(req.query.id_especialidad);
        if (!idEsp) throw errorHttp("La especialidad indicada no es válida.", 400);
        condiciones.push("(pr.id_especialidad = ? OR EXISTS (SELECT 1 FROM PROFESIONAL_ESPECIALIDADES pe WHERE pe.id_profesional = pr.id_profesional AND pe.id_especialidad = ? AND pe.activo = 1))");
        parametros.push(idEsp, idEsp);
      }
      if (req.query.soloActivos === "1" || req.query.soloActivos === "true") {
        condiciones.push("LOWER(COALESCE(pr.estado, 'activo')) = 'activo'");
      }
    }
  } else if (recurso === recursos.especialidades) {
    if (req.query.soloActivos === "1" || req.query.soloActivos === "true") {
      condiciones.push("LOWER(COALESCE(e.estado, 'activo')) = 'activo'");
    }
  } else if (recurso === recursos.servicios) {
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar servicios de otro profesional.", 403);
      }
      const idsEspPropias = await obtenerEspecialidadesProfesional(req.usuario);
      if (req.query.id_especialidad) {
        const espSolicitada = enteroPositivo(req.query.id_especialidad);
        if (!espSolicitada || !idsEspPropias.includes(espSolicitada)) {
          throw errorHttp("No tiene autorización para consultar servicios de otra especialidad.", 403);
        }
        condiciones.push("s.id_especialidad = ?");
        parametros.push(espSolicitada);
      } else {
        condiciones.push(`s.id_especialidad IN (${idsEspPropias.map(() => "?").join(", ")})`);
        parametros.push(...idsEspPropias);
      }
      condiciones.push("LOWER(COALESCE(s.estado, 'activo')) = 'activo'");
    } else {
      if (req.query.id_especialidad) {
        const idEsp = enteroPositivo(req.query.id_especialidad);
        if (!idEsp) throw errorHttp("La especialidad indicada no es válida.", 400);
        condiciones.push("s.id_especialidad = ?");
        parametros.push(idEsp);
      }
      if (req.query.id_profesional) {
        const idProfFiltro = enteroPositivo(req.query.id_profesional);
        if (!idProfFiltro) throw errorHttp("El profesional indicado no es válido.", 400);
        const espsProf = await obtenerEspecialidadesDeProfesionalPorId(idProfFiltro);
        if (espsProf.length) {
          condiciones.push(`s.id_especialidad IN (${espsProf.map(() => "?").join(", ")})`);
          parametros.push(...espsProf);
        } else {
          condiciones.push("1 = 0");
        }
      }
      if (req.query.estado) {
        const est = String(req.query.estado).trim().toLowerCase();
        if (!["activo", "inactivo"].includes(est)) {
          throw errorHttp("El estado indicado para filtrar servicios no es válido.", 400);
        }
        condiciones.push("LOWER(COALESCE(s.estado, 'activo')) = ?");
        parametros.push(est);
      } else if (req.query.soloActivos === "1" || req.query.soloActivos === "true") {
        condiciones.push("LOWER(COALESCE(s.estado, 'activo')) = 'activo'");
      }
    }
  } else if (recurso === recursos.citas) {
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar citas de otro profesional.", 403);
      }
      condiciones.push("c.id_profesional = ?");
      parametros.push(idProfPropio);
      const idsEsp = await obtenerEspecialidadesProfesional(req.usuario);
      condiciones.push(`s.id_especialidad IN (${idsEsp.map(() => "?").join(", ")})`);
      parametros.push(...idsEsp);
      condiciones.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = c.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfPropio);
    } else if (req.query.id_profesional) {
      const idFiltro = enteroPositivo(req.query.id_profesional);
      if (!idFiltro) throw errorHttp("El profesional indicado no es válido.", 400);
      condiciones.push("c.id_profesional = ?");
      parametros.push(idFiltro);
    }
  } else if (recurso === recursos.consultas) {
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar atenciones de otro profesional.", 403);
      }
      const idsEsp = await obtenerEspecialidadesProfesional(req.usuario);
      if (req.query.id_especialidad && !idsEsp.includes(enteroPositivo(req.query.id_especialidad))) {
        throw errorHttp("No tiene autorización para consultar atenciones de otra especialidad.", 403);
      }
      condiciones.push("c.id_profesional = ?");
      parametros.push(idProfPropio);
      condiciones.push(`s.id_especialidad IN (${idsEsp.map(() => "?").join(", ")})`);
      parametros.push(...idsEsp);
      condiciones.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = c.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfPropio);
    } else {
      if (req.query.id_profesional) {
        const idP = enteroPositivo(req.query.id_profesional);
        if (!idP) throw errorHttp("El profesional indicado no es válido.", 400);
        condiciones.push("c.id_profesional = ?");
        parametros.push(idP);
      }
      if (req.query.id_especialidad) {
        const idE = enteroPositivo(req.query.id_especialidad);
        if (!idE) throw errorHttp("La especialidad indicada no es válida.", 400);
        condiciones.push("pr.id_especialidad = ?");
        parametros.push(idE);
      }
    }
    if (req.query.id_paciente) {
      const idPac = enteroPositivo(req.query.id_paciente);
      if (!idPac) throw errorHttp("El paciente indicado no es válido.", 400);
      if (idProfPropio) await asegurarPacienteDeProfesional(idPac, idProfPropio);
      condiciones.push("c.id_paciente = ?");
      parametros.push(idPac);
    }
    if (req.query.desde && /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde)) {
      condiciones.push("co.fecha_consulta >= ?");
      parametros.push(req.query.desde);
    }
    if (req.query.hasta && /^\d{4}-\d{2}-\d{2}$/.test(req.query.hasta)) {
      condiciones.push("co.fecha_consulta <= ?");
      parametros.push(req.query.hasta);
    }
  } else if (recurso === recursos.tratamientos) {
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar tratamientos de otro profesional.", 403);
      }
      condiciones.push("t.id_profesional = ?");
      parametros.push(idProfPropio);
      condiciones.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = t.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfPropio);
    } else if (req.query.id_profesional) {
      const idP = enteroPositivo(req.query.id_profesional);
      if (!idP) throw errorHttp("El profesional indicado no es válido.", 400);
      condiciones.push("t.id_profesional = ?");
      parametros.push(idP);
    }
    if (req.query.id_paciente) {
      const idPac = enteroPositivo(req.query.id_paciente);
      if (!idPac) throw errorHttp("El paciente indicado no es válido.", 400);
      if (idProfPropio) await asegurarPacienteDeProfesional(idPac, idProfPropio);
      condiciones.push("t.id_paciente = ?");
      parametros.push(idPac);
    }
  } else if (recurso === recursos.recetas) {
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar recetas de otro profesional.", 403);
      }
      condiciones.push("r.id_profesional = ?");
      parametros.push(idProfPropio);
      condiciones.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = r.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfPropio);
    } else if (req.query.id_profesional) {
      const idP = enteroPositivo(req.query.id_profesional);
      if (!idP) throw errorHttp("El profesional indicado no es válido.", 400);
      condiciones.push("r.id_profesional = ?");
      parametros.push(idP);
    }
    if (req.query.id_paciente) {
      const idPac = enteroPositivo(req.query.id_paciente);
      if (!idPac) throw errorHttp("El paciente indicado no es válido.", 400);
      if (idProfPropio) await asegurarPacienteDeProfesional(idPac, idProfPropio);
      condiciones.push("r.id_paciente = ?");
      parametros.push(idPac);
    }
  } else if (recurso === recursos.historialMedico) {
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar historiales de otro profesional.", 403);
      }
      const idsEsp = await obtenerEspecialidadesProfesional(req.usuario);
      if (req.query.id_especialidad && !idsEsp.includes(enteroPositivo(req.query.id_especialidad))) {
        throw errorHttp("No tiene autorización para consultar historiales de otra especialidad.", 403);
      }
      condiciones.push("h.id_profesional = ?");
      condiciones.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = h.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfPropio, idProfPropio);
    } else {
      if (req.query.id_profesional) {
        const idP = enteroPositivo(req.query.id_profesional);
        if (!idP) throw errorHttp("El profesional indicado no es válido.", 400);
        condiciones.push("h.id_profesional = ?");
        parametros.push(idP);
      }
      if (req.query.id_especialidad) {
        const idE = enteroPositivo(req.query.id_especialidad);
        if (!idE) throw errorHttp("La especialidad indicada no es válida.", 400);
        condiciones.push("pr.id_especialidad = ?");
        parametros.push(idE);
      }
    }
    if (req.query.id_paciente) {
      const idPac = enteroPositivo(req.query.id_paciente);
      if (!idPac) throw errorHttp("El paciente indicado no es válido.", 400);
      if (idProfPropio) await asegurarPacienteDeProfesional(idPac, idProfPropio);
      condiciones.push("h.id_paciente = ?");
      parametros.push(idPac);
    }
    if (req.query.desde && /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde)) {
      condiciones.push("h.fecha >= ?");
      parametros.push(req.query.desde);
    }
    if (req.query.hasta && /^\d{4}-\d{2}-\d{2}$/.test(req.query.hasta)) {
      condiciones.push("h.fecha <= ?");
      parametros.push(req.query.hasta);
    }
  }

  return { condiciones, parametros };
}

async function construirFiltro(recurso, consulta, req) {
  const condiciones = [];
  const parametros = [];

  const alcance = await construirCondicionesAlcance(recurso, req);
  condiciones.push(...alcance.condiciones);
  parametros.push(...alcance.parametros);

  if (consulta) {
    const texto = `%${consulta}%`;
    condiciones.push(`(${recurso.buscar.map((campo) => `${campo} LIKE ?`).join(" OR ")})`);
    parametros.push(...recurso.buscar.map(() => texto));
  }

  return {
    sql: condiciones.length ? ` WHERE ${condiciones.join(" AND ")}` : "",
    parametros
  };
}

async function obtenerCrudo(recurso, id, conexion = pool) {
  const [filas] = await conexion.execute(
    `SELECT ${recurso.columnas.map((campo) => `\`${campo}\``).join(", ")} FROM \`${recurso.tabla}\` WHERE \`${recurso.clave}\` = ? LIMIT 1`,
    [id]
  );
  return filas[0] || null;
}

async function validarRelaciones(recurso, datos, conexion) {
  for (const [campo, [tabla, clave]] of Object.entries(recurso.relaciones || {})) {
    if (datos[campo] === null || datos[campo] === undefined) continue;
    const id = enteroPositivo(datos[campo]);
    if (!id) throw errorHttp(`El campo ${campo} debe ser un identificador válido.`, 400);
    const [filas] = await conexion.execute(`SELECT 1 FROM \`${tabla}\` WHERE \`${clave}\` = ? LIMIT 1`, [id]);
    if (!filas.length) throw errorHttp(`El dato relacionado para ${campo} no existe.`, 400);
    datos[campo] = id;
  }
}

function normalizarFechaTexto(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return String(valor).slice(0, 10);
}

function validarFormato(recurso, datos) {
  for (const campo of recurso.obligatorios) {
    if (!tieneContenido(datos[campo])) throw errorHttp(`Complete el campo obligatorio: ${campo}.`, 400);
  }

  ["fecha", "fecha_nacimiento", "fecha_consulta", "fecha_inicio", "fecha_fin", "fecha_pago"].forEach((campo) => {
    if (datos[campo]) {
      const fechaTexto = normalizarFechaTexto(datos[campo]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaTexto)) {
        throw errorHttp(`La fecha de ${campo} no es válida.`, 400);
      }
      datos[campo] = fechaTexto;
    }
  });
  if (datos.hora && !/^\d{2}:\d{2}(:\d{2})?$/.test(String(datos.hora))) {
    throw errorHttp("La hora no es válida.", 400);
  }
  ["precio", "monto", "cantidad"].forEach((campo) => {
    if (datos[campo] !== null && datos[campo] !== undefined) {
      const numero = Number(datos[campo]);
      if (!Number.isFinite(numero) || numero < 0) throw errorHttp(`El campo ${campo} debe ser un número no negativo.`, 400);
      datos[campo] = numero;
    }
  });
  if (datos.fecha_inicio && datos.fecha_fin && datos.fecha_fin < datos.fecha_inicio) {
    throw errorHttp("La fecha de fin no puede ser anterior a la fecha de inicio.", 400);
  }
  if ((recurso === recursos.especialidades || recurso === recursos.profesionales || recurso === recursos.servicios) && datos.estado !== undefined && datos.estado !== null) {
    const est = String(datos.estado).trim().toLowerCase();
    if (!["activo", "inactivo"].includes(est)) {
      throw errorHttp("El estado debe ser Activo o Inactivo.", 400);
    }
    datos.estado = est === "activo" ? "Activo" : "Inactivo";
  }
}

async function validarReglasClinicas(recurso, datos, idActual, conexion, actual = null) {
  if (recurso === recursos.citas) {
    if (!idActual || (actual && Number(datos.id_profesional) !== Number(actual.id_profesional))) {
      const [[prof]] = await conexion.execute(
        "SELECT COALESCE(estado, 'Activo') AS estado FROM PROFESIONALES WHERE id_profesional = ? LIMIT 1",
        [datos.id_profesional]
      );
      if (prof && String(prof.estado).toLowerCase() !== "activo") {
        throw errorHttp("No se pueden programar citas para un profesional desactivado.", 409);
      }
    }
    if (!idActual || (actual && (Number(datos.id_servicio) !== Number(actual.id_servicio) || Number(datos.id_profesional) !== Number(actual.id_profesional)))) {
      const [[serv]] = await conexion.execute(
        "SELECT id_servicio, id_especialidad, COALESCE(estado, 'Activo') AS estado FROM SERVICIOS WHERE id_servicio = ? LIMIT 1",
        [datos.id_servicio]
      );
      if (!serv) throw errorHttp("El servicio seleccionado no existe.", 400);
      if (String(serv.estado).toLowerCase() !== "activo") {
        throw errorHttp("El servicio seleccionado se encuentra inactivo.", 409);
      }
      const espsProf = await obtenerEspecialidadesDeProfesionalPorId(datos.id_profesional, conexion);
      if (!serv.id_especialidad || !espsProf.includes(Number(serv.id_especialidad))) {
        throw errorHttp("El servicio seleccionado no corresponde a la especialidad del profesional.", 403);
      }
    }

    const infoHorario = await validarCitaContraHorario(
      {
        id_profesional: datos.id_profesional,
        fecha: normalizarFechaTexto(datos.fecha),
        hora: datos.hora,
        id_cita_excluir: idActual || 0,
        estado: datos.estado || "Pendiente"
      },
      conexion
    );
    if (infoHorario.duracion_minutos) {
      datos.duracion_minutos = infoHorario.duracion_minutos;
    }
  }
  if (recurso === recursos.servicios) {
    if (!datos.id_especialidad) {
      throw errorHttp("Seleccione la especialidad a la que pertenece el servicio.", 400);
    }
    const [[esp]] = await conexion.execute(
      "SELECT id_especialidad FROM ESPECIALIDADES WHERE id_especialidad = ? LIMIT 1",
      [datos.id_especialidad]
    );
    if (!esp) throw errorHttp("La especialidad seleccionada no existe.", 400);

    if (datos.id_area) {
      const [[area]] = await conexion.execute(
        "SELECT id_area FROM AREAS WHERE id_area = ? LIMIT 1",
        [datos.id_area]
      );
      if (!area) throw errorHttp("El área seleccionada no existe.", 400);
    }

    const [duplicados] = await conexion.execute(
      `SELECT id_servicio
         FROM SERVICIOS
        WHERE LOWER(TRIM(nombre_servicio)) = LOWER(TRIM(?))
          AND COALESCE(id_especialidad, 0) = COALESCE(?, 0)
          AND id_servicio <> ?
        LIMIT 1`,
      [datos.nombre_servicio, datos.id_especialidad, idActual || 0]
    );
    if (duplicados.length) {
      throw errorHttp("Ya existe un servicio registrado con ese nombre para la especialidad seleccionada.", 409);
    }
  }
  if (recurso === recursos.pagos) {
    const [filas] = await conexion.execute("SELECT id_paciente FROM CITAS WHERE id_cita = ? LIMIT 1", [datos.id_cita]);
    if (!filas.length || Number(filas[0].id_paciente) !== Number(datos.id_paciente)) {
      throw errorHttp("La cita seleccionada no corresponde al paciente indicado.", 400);
    }
  }
}

function datosPermitidos(recurso, datos, camposExtra = []) {
  if (!esObjeto(datos)) throw errorHttp("Envíe los datos en formato JSON.", 400);
  const recibidos = Object.keys(datos);
  const permitidos = new Set([...recurso.columnas, ...camposExtra]);
  const invalidos = recibidos.filter((campo) => !permitidos.has(campo));
  if (invalidos.length) throw errorHttp(`Campo no permitido: ${invalidos.join(", ")}.`, 400);
  const limpios = {};
  recurso.columnas.forEach((campo) => {
    if (Object.prototype.hasOwnProperty.call(datos, campo)) limpios[campo] = limpiarValor(datos[campo]);
  });
  if (!Object.keys(limpios).length && !camposExtra.some((c) => Object.prototype.hasOwnProperty.call(datos, c))) {
    throw errorHttp("Ingrese al menos un dato para guardar.", 400);
  }
  return limpios;
}

function respuestaPaginada(items, pagina, limite, total) {
  return {
    items,
    paginacion: {
      page: pagina,
      limit: limite,
      total,
      totalPages: Math.max(1, Math.ceil(total / limite))
    }
  };
}

async function verificarAccesoLecturaUno(recurso, fila, req) {
  if (
    esRecepcionista(req.usuario) &&
    (recurso === recursos.historialMedico ||
      recurso === recursos.consultas ||
      recurso === recursos.tratamientos ||
      recurso === recursos.recetas)
  ) {
    throw errorHttp("El rol Recepción no tiene autorización para acceder a información clínica confidencial.", 403);
  }

  const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
  if (!idProfPropio) return;

  if (recurso === recursos.pacientes) {
    await asegurarPacienteDeProfesional(fila.id_paciente, idProfPropio, pool);
  } else if (recurso === recursos.profesionales) {
    if (Number(fila.id_profesional) !== idProfPropio) {
      throw errorHttp("No tiene autorización para consultar información de otro profesional.", 403);
    }
  } else if (recurso === recursos.servicios) {
    const idsEsp = await obtenerEspecialidadesProfesional(req.usuario);
    if (!idsEsp.includes(Number(fila.id_especialidad)) || String(fila.estado || "").toLowerCase() !== "activo") {
      throw errorHttp("No tiene autorización para consultar servicios de otra especialidad.", 403);
    }
  } else if (recurso === recursos.citas || recurso === recursos.consultas || recurso === recursos.tratamientos || recurso === recursos.recetas) {
    if (Number(fila.id_profesional) !== idProfPropio) {
      throw errorHttp("No tiene autorización para acceder a registros de otro profesional.", 403);
    }
    if (recurso === recursos.citas || recurso === recursos.consultas) {
      const idsEspecialidad = await obtenerEspecialidadesProfesional(req.usuario);
      if (!idsEspecialidad.includes(Number(fila.id_especialidad_servicio))) {
        throw errorHttp("No tiene autorización para acceder a servicios de otra especialidad.", 403);
      }
    }
    await asegurarPacienteDeProfesional(fila.id_paciente, idProfPropio, pool);
  } else if (recurso === recursos.historialMedico) {
    if (Number(fila.id_profesional) !== idProfPropio) {
      throw errorHttp("No tiene autorización para consultar historiales de otro profesional.", 403);
    }
    await asegurarPacienteDeProfesional(fila.id_paciente, idProfPropio, pool);
  }
}

async function sincronizarAsignacionPaciente(idPaciente, idProfesional, esPrincipal, reemplazarPrevio, observacion, conexion) {
  const [[prof]] = await conexion.execute("SELECT id_profesional FROM PROFESIONALES WHERE id_profesional = ? LIMIT 1", [idProfesional]);
  if (!prof) throw errorHttp("El profesional asignado no existe.", 400);

  if (reemplazarPrevio) {
    await conexion.execute(
      "UPDATE PACIENTE_PROFESIONALES SET activo = 0, es_principal = 0 WHERE id_paciente = ? AND id_profesional <> ?",
      [idPaciente, idProfesional]
    );
  } else if (esPrincipal) {
    await conexion.execute(
      "UPDATE PACIENTE_PROFESIONALES SET es_principal = 0 WHERE id_paciente = ? AND id_profesional <> ?",
      [idPaciente, idProfesional]
    );
  }

  await conexion.execute(
    `INSERT INTO PACIENTE_PROFESIONALES (id_paciente, id_profesional, es_principal, activo, observaciones)
     VALUES (?, ?, ?, 1, ?)
     ON DUPLICATE KEY UPDATE
       activo = 1,
       es_principal = IF(VALUES(es_principal) = 1, 1, es_principal),
       observaciones = COALESCE(VALUES(observaciones), observaciones)`,
    [idPaciente, idProfesional, esPrincipal ? 1 : 0, observacion || null]
  );
}

const RECURSOS_SOLO_ADMIN = new Set([
  recursos.areas,
  recursos.especialidades,
  recursos.profesionales,
  recursos.servicios,
  recursos.medicamentos
]);

async function sincronizarEspecialidadesProfesional(idProfesional, idPrincipal, especialidadesIds, conexion) {
  const lista = [idPrincipal, ...(Array.isArray(especialidadesIds) ? especialidadesIds : [])]
    .map(enteroPositivo)
    .filter(Boolean);
  const unicas = [...new Set(lista)];
  if (!unicas.length) return;

  const marcas = unicas.map(() => "?").join(", ");
  const [validas] = await conexion.execute(
    `SELECT id_especialidad FROM ESPECIALIDADES WHERE id_especialidad IN (${marcas})`,
    unicas
  );
  if (validas.length !== unicas.length) {
    throw errorHttp("Una o más especialidades seleccionadas no existen.", 400);
  }

  await conexion.execute("UPDATE PROFESIONAL_ESPECIALIDADES SET activo = 0, es_principal = 0 WHERE id_profesional = ?", [idProfesional]);
  for (const idEsp of unicas) {
    const esPrincipal = Number(idEsp) === Number(idPrincipal) ? 1 : 0;
    await conexion.execute(
      `INSERT INTO PROFESIONAL_ESPECIALIDADES (id_profesional, id_especialidad, es_principal, activo)
       VALUES (?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE activo = 1, es_principal = VALUES(es_principal)`,
      [idProfesional, idEsp, esPrincipal]
    );
  }
}

async function verificarUsoAntesDeEliminar(recurso, id, conexion) {
  if (recurso === recursos.profesionales) {
    const [usos] = await conexion.execute(
      `SELECT (SELECT COUNT(*) FROM CITAS WHERE id_profesional = ?) +
              (SELECT COUNT(*) FROM HISTORIAL_MEDICO WHERE id_profesional = ?) +
              (SELECT COUNT(*) FROM TRATAMIENTOS WHERE id_profesional = ?) +
              (SELECT COUNT(*) FROM RECETAS WHERE id_profesional = ?) +
              (SELECT COUNT(*) FROM USUARIOS WHERE id_profesional = ?) AS total`,
      [id, id, id, id, id]
    );
    if (Number(usos[0]?.total || 0) > 0) {
      throw errorHttp("No se puede eliminar este profesional porque tiene historiales, citas o usuarios asociados. Desactívelo para conservar la trazabilidad.", 409);
    }
  } else if (recurso === recursos.especialidades) {
    const [usos] = await conexion.execute(
      `SELECT (SELECT COUNT(*) FROM PROFESIONALES WHERE id_especialidad = ?) +
              (SELECT COUNT(*) FROM PROFESIONAL_ESPECIALIDADES WHERE id_especialidad = ? AND activo = 1) +
              (SELECT COUNT(*) FROM SERVICIOS WHERE id_especialidad = ?) +
              (SELECT COUNT(*) FROM CATALOGO_TRATAMIENTOS WHERE id_especialidad = ?) AS total`,
      [id, id, id, id]
    );
    if (Number(usos[0]?.total || 0) > 0) {
      throw errorHttp("No se puede eliminar esta especialidad porque tiene profesionales, servicios o tratamientos asociados. Desactívela para conservar el historial.", 409);
    }
  } else if (recurso === recursos.servicios) {
    const [usos] = await conexion.execute(
      `SELECT (SELECT COUNT(*) FROM CITAS WHERE id_servicio = ?) +
              (SELECT COUNT(*) FROM PAGOS WHERE id_servicio = ?) AS total`,
      [id, id]
    );
    if (Number(usos[0]?.total || 0) > 0) {
      throw errorHttp("No se puede eliminar este servicio porque ya fue utilizado en citas o pagos. Desactívelo en su lugar.", 409);
    }
  }
}

function crearControlador(recurso) {
  return {
    async listar(req, res, next) {
      try {
        const consulta = obtenerConsulta(req.query);
        const verTodo =
          req.query.verTodo === "1" ||
          req.query.verTodo === "true" ||
          recurso === recursos.servicios;
        const { pagina, limite } = obtenerPaginacion(req.query);
        const filtro = await construirFiltro(recurso, consulta, req);
        if (!consulta && !verTodo) return res.json(respuestaPaginada([], pagina, limite, 0));
        const [[conteo]] = await pool.execute(
          `SELECT COUNT(DISTINCT ${recurso.alias}.\`${recurso.clave}\`) AS total FROM ${recurso.desde}${filtro.sql}`,
          filtro.parametros
        );
        const total = Number(conteo.total);
        const [items] = await pool.execute(
          `SELECT ${recurso.select} FROM ${recurso.desde}${filtro.sql} ORDER BY ${recurso.ordenar} LIMIT ? OFFSET ?`,
          [...filtro.parametros, limite, (pagina - 1) * limite]
        );
        return res.json(respuestaPaginada(items, pagina, limite, total));
      } catch (error) {
        return next(error);
      }
    },

    async obtenerUno(req, res, next) {
      try {
        const id = enteroPositivo(req.params.id);
        if (!id) throw errorHttp("Identificador inválido.", 400);
        const [filas] = await pool.execute(
          `SELECT ${recurso.select} FROM ${recurso.desde} WHERE ${recurso.alias}.\`${recurso.clave}\` = ? LIMIT 1`,
          [id]
        );
        if (!filas.length) throw errorHttp("No se encontró el registro solicitado.", 404);
        await verificarAccesoLecturaUno(recurso, filas[0], req);
        const item = filas[0];
        if (recurso === recursos.profesionales) {
          const [esps] = await pool.execute(
            "SELECT id_especialidad FROM PROFESIONAL_ESPECIALIDADES WHERE id_profesional = ? AND activo = 1 ORDER BY es_principal DESC, id_especialidad ASC",
            [id]
          );
          item.especialidades_ids = esps.length
            ? esps.map((r) => Number(r.id_especialidad))
            : (item.id_especialidad ? [Number(item.id_especialidad)] : []);
        }
        return res.json({ item });
      } catch (error) {
        return next(error);
      }
    },

    async guardar(req, res, next) {
      const conexion = await pool.getConnection();
      try {
        if (RECURSOS_SOLO_ADMIN.has(recurso)) {
          asegurarAdministrador(req.usuario, `Solo el Administrador puede registrar o modificar ${recurso.tabla.toLowerCase()}.`);
        }

        const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
        if (recurso === recursos.profesionales && idProfPropio) {
          throw errorHttp("No tiene autorización para crear perfiles profesionales.", 403);
        }

        const camposExtra = recurso === recursos.pacientes
          ? ["id_profesional"]
          : (recurso === recursos.profesionales ? ["especialidades_ids"] : []);
        const datos = datosPermitidos(recurso, req.body, camposExtra);

        let idProfesionalPaciente = null;
        if (recurso === recursos.pacientes) {
          datos.fecha_registro = new Date();
          const idProfBody = req.body.id_profesional !== undefined && req.body.id_profesional !== null && String(req.body.id_profesional).trim() !== ""
            ? enteroPositivo(req.body.id_profesional)
            : null;
          if (req.body.id_profesional !== undefined && req.body.id_profesional !== null && String(req.body.id_profesional).trim() !== "" && !idProfBody) {
            throw errorHttp("El profesional asignado no es válido.", 400);
          }
          if (idProfPropio) {
            if (idProfBody && idProfBody !== idProfPropio) {
              throw errorHttp("No puede asignar pacientes a otro profesional.", 403);
            }
            idProfesionalPaciente = idProfPropio;
          } else {
            idProfesionalPaciente = idProfBody;
          }
        }

        if (recurso === recursos.citas && idProfPropio) {
          if (datos.id_profesional !== undefined && Number(datos.id_profesional) !== idProfPropio) {
            throw errorHttp("No puede registrar citas para otro profesional.", 403);
          }
          datos.id_profesional = idProfPropio;
        }

        if (recurso === recursos.historialMedico) {
          if (idProfPropio) {
            if (datos.id_profesional !== undefined && datos.id_profesional !== null && Number(datos.id_profesional) !== idProfPropio) {
              throw errorHttp("No puede registrar historiales médicos a nombre de otro profesional.", 403);
            }
            datos.id_profesional = idProfPropio;
          }
        }

        validarFormato(recurso, datos);
        await conexion.beginTransaction();
        await validarRelaciones(recurso, datos, conexion);

        if (recurso === recursos.citas && idProfPropio) {
          await asegurarPacienteDeProfesional(datos.id_paciente, idProfPropio, conexion);
        }
        if (recurso === recursos.historialMedico && idProfPropio) {
          await asegurarPacienteDeProfesional(datos.id_paciente, idProfPropio, conexion);
        }

        await validarReglasClinicas(recurso, datos, null, conexion);

        const campos = Object.keys(datos);
        const [resultado] = await conexion.execute(
          `INSERT INTO \`${recurso.tabla}\` (${campos.map((campo) => `\`${campo}\``).join(", ")}) VALUES (${campos.map(() => "?").join(", ")})`,
          campos.map((campo) => datos[campo])
        );

        if (recurso === recursos.profesionales) {
          await sincronizarEspecialidadesProfesional(resultado.insertId, datos.id_especialidad, req.body.especialidades_ids, conexion);
        }

        if (recurso === recursos.pacientes && idProfesionalPaciente) {
          await sincronizarAsignacionPaciente(
            resultado.insertId,
            idProfesionalPaciente,
            true,
            false,
            idProfPropio ? "Registrado por el profesional" : "Asignación inicial al registrar paciente",
            conexion
          );
        }

        if (recurso === recursos.citas && !idProfPropio) {
          await conexion.execute(
            `INSERT IGNORE INTO PACIENTE_PROFESIONALES (id_paciente, id_profesional, es_principal, activo, observaciones)
             VALUES (?, ?, 0, 1, 'Asignación al programar cita')`,
            [datos.id_paciente, datos.id_profesional]
          );
        }

        if (RECURSOS_SOLO_ADMIN.has(recurso) || recurso === recursos.historialMedico) {
          await registrarAuditoria({
            req,
            accion: `CREAR_${recurso.tabla}`,
            modulo: recurso.tabla.toLowerCase(),
            idRegistro: resultado.insertId,
            descripcion: `Registro creado en ${recurso.tabla} (#${resultado.insertId})`,
            detalle: datos
          }, conexion);
        }

        await conexion.commit();
        return res.status(201).json({ mensaje: "Registro guardado correctamente.", id: resultado.insertId });
      } catch (error) {
        await conexion.rollback();
        return next(error);
      } finally {
        conexion.release();
      }
    },

    async actualizar(req, res, next) {
      const conexion = await pool.getConnection();
      try {
        const id = enteroPositivo(req.params.id);
        if (!id) throw errorHttp("Identificador inválido.", 400);

        if (RECURSOS_SOLO_ADMIN.has(recurso)) {
          asegurarAdministrador(req.usuario, `Solo el Administrador puede modificar ${recurso.tabla.toLowerCase()}.`);
        }

        const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
        if (recurso === recursos.profesionales && idProfPropio) {
          throw errorHttp("No tiene autorización para modificar perfiles profesionales.", 403);
        }

        const camposExtra = recurso === recursos.pacientes
          ? ["id_profesional"]
          : (recurso === recursos.profesionales ? ["especialidades_ids"] : []);
        const cambios = datosPermitidos(recurso, req.body, camposExtra);

        await conexion.beginTransaction();
        const actual = await obtenerCrudo(recurso, id, conexion);
        if (!actual) throw errorHttp("No se encontró el registro solicitado.", 404);

        if (idProfPropio) {
          if (recurso === recursos.pacientes) {
            await asegurarPacienteDeProfesional(id, idProfPropio, conexion);
            if (req.body.id_profesional !== undefined && req.body.id_profesional !== null && String(req.body.id_profesional).trim() !== "" && Number(req.body.id_profesional) !== idProfPropio) {
              throw errorHttp("No tiene autorización para reasignar el paciente a otro profesional.", 403);
            }
          } else if (recurso === recursos.citas) {
            if (Number(actual.id_profesional) !== idProfPropio) {
              throw errorHttp("No tiene autorización para modificar citas de otro profesional.", 403);
            }
            await asegurarPacienteDeProfesional(actual.id_paciente, idProfPropio, conexion);
            if (cambios.id_profesional !== undefined && Number(cambios.id_profesional) !== idProfPropio) {
              throw errorHttp("No puede transferir una cita a otro profesional.", 403);
            }
          } else if (recurso === recursos.historialMedico) {
            if (Number(actual.id_profesional) !== idProfPropio) {
              throw errorHttp("No tiene autorización para modificar historiales de otro profesional.", 403);
            }
            await asegurarPacienteDeProfesional(actual.id_paciente, idProfPropio, conexion);
            if (cambios.id_profesional !== undefined && cambios.id_profesional !== null && Number(cambios.id_profesional) !== idProfPropio) {
              throw errorHttp("No puede cambiar el profesional del historial.", 403);
            }
          }
        }

        const combinados = { ...actual, ...cambios };
        validarFormato(recurso, combinados);
        await validarRelaciones(recurso, combinados, conexion);

        if (idProfPropio && (recurso === recursos.citas || recurso === recursos.historialMedico)) {
          await asegurarPacienteDeProfesional(combinados.id_paciente, idProfPropio, conexion);
        }

        await validarReglasClinicas(recurso, combinados, id, conexion, actual);
        if (recurso === recursos.citas && combinados.duracion_minutos !== undefined) {
          cambios.duracion_minutos = combinados.duracion_minutos;
        }

        const campos = Object.keys(cambios);
        if (campos.length) {
          await conexion.execute(
            `UPDATE \`${recurso.tabla}\` SET ${campos.map((campo) => `\`${campo}\` = ?`).join(", ")} WHERE \`${recurso.clave}\` = ?`,
            [...campos.map((campo) => combinados[campo]), id]
          );
        }

        if (recurso === recursos.profesionales && (Object.prototype.hasOwnProperty.call(req.body, "especialidades_ids") || cambios.id_especialidad !== undefined)) {
          await sincronizarEspecialidadesProfesional(id, combinados.id_especialidad, req.body.especialidades_ids, conexion);
        }

        if (recurso === recursos.pacientes && !idProfPropio && Object.prototype.hasOwnProperty.call(req.body, "id_profesional")) {
          if (req.body.id_profesional !== null && String(req.body.id_profesional).trim() !== "") {
            const idProfNuevo = enteroPositivo(req.body.id_profesional);
            if (!idProfNuevo) throw errorHttp("El profesional asignado no es válido.", 400);
            if (esAdministrador(req.usuario)) {
              await sincronizarAsignacionPaciente(id, idProfNuevo, true, true, "Profesional responsable actualizado", conexion);
            }
          }
        }

        if (RECURSOS_SOLO_ADMIN.has(recurso) || recurso === recursos.historialMedico) {
          await registrarAuditoria({
            req,
            accion: `MODIFICAR_${recurso.tabla}`,
            modulo: recurso.tabla.toLowerCase(),
            idRegistro: id,
            descripcion: `Registro #${id} actualizado en ${recurso.tabla}`,
            detalle: cambios
          }, conexion);
        }

        await conexion.commit();
        return res.json({ mensaje: "Registro actualizado correctamente." });
      } catch (error) {
        await conexion.rollback();
        return next(error);
      } finally {
        conexion.release();
      }
    },

    async eliminar(req, res, next) {
      const conexion = await pool.getConnection();
      try {
        const id = enteroPositivo(req.params.id);
        if (!id) throw errorHttp("Identificador inválido.", 400);

        if (RECURSOS_SOLO_ADMIN.has(recurso)) {
          asegurarAdministrador(req.usuario, `Solo el Administrador puede eliminar ${recurso.tabla.toLowerCase()}.`);
        }

        const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
        if (recurso === recursos.profesionales && idProfPropio) {
          throw errorHttp("No tiene autorización para eliminar perfiles profesionales.", 403);
        }

        await conexion.beginTransaction();
        if (idProfPropio) {
          const actual = await obtenerCrudo(recurso, id, conexion);
          if (!actual) throw errorHttp("No se encontró el registro solicitado.", 404);
          if (recurso === recursos.pacientes) {
            await asegurarPacienteDeProfesional(id, idProfPropio, conexion);
            const [otros] = await conexion.execute(
              "SELECT 1 FROM PACIENTE_PROFESIONALES WHERE id_paciente = ? AND id_profesional <> ? AND activo = 1 LIMIT 1",
              [id, idProfPropio]
            );
            if (otros.length) {
              throw errorHttp("Este paciente también pertenece a otro profesional; solicite la gestión a Administración.", 403);
            }
          } else if (recurso === recursos.citas) {
            if (Number(actual.id_profesional) !== idProfPropio) {
              throw errorHttp("No tiene autorización para eliminar citas de otro profesional.", 403);
            }
            await asegurarPacienteDeProfesional(actual.id_paciente, idProfPropio, conexion);
          } else if (recurso === recursos.historialMedico) {
            if (Number(actual.id_profesional) !== idProfPropio) {
              throw errorHttp("No tiene autorización para eliminar historiales de otro profesional.", 403);
            }
            await asegurarPacienteDeProfesional(actual.id_paciente, idProfPropio, conexion);
          }
        }

        await verificarUsoAntesDeEliminar(recurso, id, conexion);

        const [resultado] = await conexion.execute(`DELETE FROM \`${recurso.tabla}\` WHERE \`${recurso.clave}\` = ?`, [id]);
        if (!resultado.affectedRows) throw errorHttp("No se encontró el registro solicitado.", 404);

        if (RECURSOS_SOLO_ADMIN.has(recurso)) {
          await registrarAuditoria({
            req,
            accion: `ELIMINAR_${recurso.tabla}`,
            modulo: recurso.tabla.toLowerCase(),
            idRegistro: id,
            descripcion: `Registro #${id} eliminado de ${recurso.tabla}`
          }, conexion);
        }

        await conexion.commit();
        return res.json({ mensaje: "Registro eliminado correctamente." });
      } catch (error) {
        await conexion.rollback();
        return next(error);
      } finally {
        conexion.release();
      }
    }
  };
}

function crearControladorEstado(recurso) {
  return async (req, res, next) => {
    try {
      asegurarAdministrador(req.usuario, "Solo el Administrador puede cambiar el estado de este registro.");
      const id = enteroPositivo(req.params.id);
      if (!id) throw errorHttp("Identificador inválido.", 400);
      const raw = String(req.body?.estado || "").trim().toLowerCase();
      if (!["activo", "inactivo"].includes(raw)) {
        throw errorHttp("El estado debe ser Activo o Inactivo.", 400);
      }
      const estado = raw === "activo" ? "Activo" : "Inactivo";
      const [resultado] = await pool.execute(
        `UPDATE \`${recurso.tabla}\` SET estado = ? WHERE \`${recurso.clave}\` = ?`,
        [estado, id]
      );
      if (!resultado.affectedRows) throw errorHttp("No se encontró el registro solicitado.", 404);
      await registrarAuditoria({
        req,
        accion: `CAMBIAR_ESTADO_${recurso.tabla}`,
        modulo: recurso.tabla.toLowerCase(),
        idRegistro: id,
        descripcion: `Estado de registro #${id} en ${recurso.tabla} cambiado a ${estado}`
      });
      return res.json({ mensaje: `Registro ${estado === "Activo" ? "activado" : "desactivado"} correctamente.` });
    } catch (error) {
      return next(error);
    }
  };
}

async function listarProfesionalesPorEspecialidad(req, res, next) {
  try {
    const idEsp = enteroPositivo(req.params.id);
    if (!idEsp) throw errorHttp("Identificador de especialidad inválido.", 400);
    const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
    if (idProfPropio) {
      const idsEsp = await obtenerEspecialidadesProfesional(req.usuario);
      if (!idsEsp.includes(idEsp)) {
        throw errorHttp("No tiene autorización para consultar profesionales de otra especialidad.", 403);
      }
    }
    const [items] = await pool.execute(
      `SELECT DISTINCT pr.id_profesional,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              pr.telefono, pr.cargo, COALESCE(pr.estado, 'Activo') AS estado,
              e.nombre AS especialidad
         FROM PROFESIONALES pr
         LEFT JOIN PROFESIONAL_ESPECIALIDADES pe ON pe.id_profesional = pr.id_profesional AND pe.activo = 1
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = COALESCE(pe.id_especialidad, pr.id_especialidad)
        WHERE (pr.id_especialidad = ? OR pe.id_especialidad = ?)
          ${idProfPropio ? "AND pr.id_profesional = ?" : ""}
        ORDER BY pr.nombre, pr.apellido_pa`,
      idProfPropio ? [idEsp, idEsp, idProfPropio] : [idEsp, idEsp]
    );
    return res.json({ items });
  } catch (error) {
    return next(error);
  }
}

async function obtenerResumen(req, res, next) {
  try {
    const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
    if (idProfPropio) {
      const idsEspPropias = await obtenerEspecialidadesProfesional(req.usuario);
      const marcasEsp = idsEspPropias.map(() => "?").join(", ");
      const [[totales]] = await pool.execute(
        `SELECT
          (SELECT COUNT(*) FROM PACIENTE_PROFESIONALES WHERE id_profesional = ? AND activo = 1) AS pacientes,
          1 AS profesionales,
          (SELECT COUNT(*) FROM CITAS WHERE id_profesional = ?) AS citas,
          (SELECT COUNT(*) FROM CITAS WHERE id_profesional = ? AND fecha >= CURDATE() AND LOWER(COALESCE(estado, 'pendiente')) NOT IN ('cancelada', 'atendida', 'completada')) AS citas_proximas,
          (SELECT COUNT(*) FROM CONSULTAS co INNER JOIN CITAS c ON c.id_cita = co.id_cita WHERE c.id_profesional = ?) AS consultas,
          (SELECT COUNT(*) FROM CATALOGO_TRATAMIENTOS WHERE id_especialidad IN (${marcasEsp}) AND (id_profesional IS NULL OR id_profesional = ?) AND LOWER(COALESCE(estado, 'activo')) = 'activo') AS tratamientos_disponibles,
          (SELECT COUNT(*) FROM SERVICIOS WHERE id_especialidad IN (${marcasEsp}) AND LOWER(COALESCE(estado, 'activo')) = 'activo') AS servicios`,
        [idProfPropio, idProfPropio, idProfPropio, idProfPropio, ...idsEspPropias, idProfPropio, ...idsEspPropias]
      );
      return res.json({ totales, alcance: "profesional" });
    }

    const [filas] = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM PACIENTES) AS pacientes,
        (SELECT COUNT(*) FROM PROFESIONALES WHERE LOWER(COALESCE(estado, 'activo')) = 'activo') AS profesionales,
        (SELECT COUNT(*) FROM CITAS) AS citas,
        (SELECT COUNT(*) FROM SERVICIOS WHERE LOWER(COALESCE(estado, 'activo')) = 'activo') AS servicios,
        (SELECT COUNT(*) FROM HORARIOS_PROFESIONALES WHERE LOWER(COALESCE(estado, 'activo')) = 'activo') AS horarios_activos,
        (SELECT COUNT(*) FROM CATALOGO_TRATAMIENTOS WHERE LOWER(COALESCE(estado, 'activo')) = 'activo') AS tratamientos_disponibles`
    );
    return res.json({ totales: filas[0], alcance: "general" });
  } catch (error) {
    return next(error);
  }
}

async function probarConexion(req, res) {
  try {
    await pool.query("SELECT 1");
    return res.json({ mensaje: "La conexión con MySQL funciona correctamente." });
  } catch (error) {
    console.error("No se pudo conectar con MySQL:", error.message);
    return res.status(500).json({ mensaje: "No se pudo conectar con MySQL. Revise la configuración y el servicio MySQL." });
  }
}

module.exports = {
  recursos,
  crearControlador,
  crearControladorEstado,
  listarProfesionalesPorEspecialidad,
  obtenerResumen,
  probarConexion,
  errorHttp,
  enteroPositivo
};
