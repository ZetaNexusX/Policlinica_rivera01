const dayjs = require("dayjs");
const pool = require("../config/db");
const { errorHttp, enteroPositivo } = require("../controllers/clinicaController");
const { obtenerEspecialidadesProfesional } = require("./isolationService");

const LIMITE_PREDETERMINADO = 20;
const LIMITE_MAXIMO = 100;
const LIMITE_EXPORTACION = 5000;

const MESES_ES = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"
];

function formatearMes(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || "Sin fecha";
  const [anio, mes] = ym.split("-");
  const idx = Number(mes) - 1;
  return `${MESES_ES[idx] || mes} ${anio}`;
}

function formatearFechaCorta(fecha) {
  if (!fecha) return "—";
  const texto = fecha instanceof Date ? dayjs(fecha).format("YYYY-MM-DD") : String(fecha).slice(0, 10);
  const d = dayjs(texto);
  return d.isValid() ? d.format("DD/MM/YYYY") : texto;
}

function esProfesional(usuario) {
  return String(usuario?.rol || "").toLowerCase() === "profesional";
}

function enteroPositivoEstricto(valor, etiqueta) {
  if (valor === undefined || valor === null || valor === "") return null;
  const texto = String(valor).trim();
  if (!/^\d+$/.test(texto)) {
    throw errorHttp(`${etiqueta} debe ser un número entero positivo válido.`, 400);
  }
  const numero = Number(texto);
  if (!Number.isSafeInteger(numero) || numero <= 0 || numero > 2147483647) {
    throw errorHttp(`${etiqueta} está fuera del rango numérico permitido.`, 400);
  }
  return numero;
}

function fechaValida(valor, etiqueta) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor.trim())) {
    throw errorHttp(`La fecha ${etiqueta} no es válida. Use el formato AAAA-MM-DD.`, 400);
  }
  const limpia = valor.trim();
  const anio = Number(limpia.slice(0, 4));
  if (anio < 1900 || anio > 2100) {
    throw errorHttp(`El año de la fecha ${etiqueta} debe estar entre 1900 y 2100.`, 400);
  }
  const parsed = dayjs(limpia);
  if (!parsed.isValid() || parsed.format("YYYY-MM-DD") !== limpia) {
    throw errorHttp(`La fecha ${etiqueta} no corresponde a una fecha real del calendario.`, 400);
  }
  return limpia;
}

const PATRON_SQL_PELIGROSO = /(--|\/\*|\*\/|;|['"`<>]|[\x00-\x1F\x7F]|\b(?:SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|UNION|EXEC|EXECUTE|INTO\s+OUTFILE|SLEEP|BENCHMARK)\b)/i;

function validarTextoBusqueda(valor) {
  if (valor === undefined || valor === null || valor === "") return "";
  if (typeof valor !== "string") {
    throw errorHttp("El campo de búsqueda debe ser texto válido.", 400);
  }
  const limpio = valor.trim().replace(/\s+/g, " ");
  if (!limpio) return "";
  if (limpio.length > 100) {
    throw errorHttp("El texto de búsqueda no puede superar los 100 caracteres.", 400);
  }
  if (PATRON_SQL_PELIGROSO.test(limpio)) {
    throw errorHttp("El texto de búsqueda contiene caracteres o palabras no permitidas.", 400);
  }
  return limpio;
}

function filtroTexto(campos, valor, destinos, parametros) {
  if (!valor) return;
  const escapado = valor.replace(/[\\%_]/g, "\\$&");
  const patron = `%${escapado}%`;
  destinos.push(`(${campos.map((item) => `${item} LIKE ? ESCAPE '\\\\'`).join(" OR ")})`);
  parametros.push(...campos.map(() => patron));
}

async function construirContextoFiltros(query = {}, usuario = null) {
  const desde = fechaValida(query.desde, "inicial");
  const hasta = fechaValida(query.hasta, "final");
  if (desde && hasta && desde > hasta) {
    throw errorHttp("La fecha final no puede ser anterior a la fecha inicial.", 400);
  }

  let idEspecialidad = enteroPositivoEstricto(query.id_especialidad, "La especialidad");
  let idProfesional = enteroPositivoEstricto(query.id_profesional, "El profesional");
  const q = validarTextoBusqueda(query.q);
  const pagina = enteroPositivoEstricto(query.page, "La página") || 1;
  const limiteSolicitado = enteroPositivoEstricto(query.limit, "El límite de registros") || LIMITE_PREDETERMINADO;
  if (limiteSolicitado > LIMITE_MAXIMO) {
    throw errorHttp(`El límite por página no puede superar ${LIMITE_MAXIMO} registros.`, 400);
  }

  const profesionalLogueado = esProfesional(usuario);
  let idProfesionalPropio = null;

  if (profesionalLogueado) {
    idProfesionalPropio = enteroPositivo(usuario?.id_profesional);
    if (!idProfesionalPropio) {
      throw errorHttp(
        "Su cuenta Profesional debe estar vinculada a un profesional antes de consultar reportes.",
        403
      );
    }
    if (idProfesional && Number(idProfesional) !== Number(idProfesionalPropio)) {
      throw errorHttp("No tiene autorización para consultar reportes de otro profesional.", 403);
    }
    idProfesional = idProfesionalPropio;

    if (idEspecialidad) {
      const espsProf = await obtenerEspecialidadesProfesional(usuario);
      if (!espsProf.includes(Number(idEspecialidad))) {
        throw errorHttp("No tiene autorización para consultar reportes de otra especialidad.", 403);
      }
    }
  }

  let nombreEspecialidad = null;
  let nombreProfesional = null;
  if (idEspecialidad) {
    const [[esp]] = await pool.execute(
      "SELECT nombre FROM ESPECIALIDADES WHERE id_especialidad = ? LIMIT 1",
      [idEspecialidad]
    );
    if (!esp) {
      throw errorHttp("La especialidad seleccionada no existe en la base de datos.", 400);
    }
    nombreEspecialidad = esp.nombre;
  }
  if (idProfesional) {
    const [[prof]] = await pool.execute(
      `SELECT CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional
         FROM PROFESIONALES pr WHERE pr.id_profesional = ? LIMIT 1`,
      [idProfesional]
    );
    if (!prof) {
      throw errorHttp("El profesional seleccionado no existe en la base de datos.", 400);
    }
    nombreProfesional = prof.profesional;
  }

  const periodoTexto = desde && hasta
    ? `Del ${formatearFechaCorta(desde)} al ${formatearFechaCorta(hasta)}`
    : desde
      ? `Desde ${formatearFechaCorta(desde)}`
      : hasta
        ? `Hasta ${formatearFechaCorta(hasta)}`
        : "Todo el historial registrado";

  return {
    desde,
    hasta,
    idEspecialidad,
    idProfesional,
    nombreEspecialidad,
    nombreProfesional,
    periodoTexto,
    esProfesional: profesionalLogueado,
    q,
    pagina,
    limite: limiteSolicitado
  };
}

async function obtenerOpcionesFiltros(usuario) {
  if (esProfesional(usuario)) {
    const idProf = enteroPositivo(usuario?.id_profesional);
    if (!idProf) {
      throw errorHttp(
        "Su cuenta Profesional debe estar vinculada a un profesional antes de consultar reportes.",
        403
      );
    }
    const [profesionales] = await pool.execute(
      `SELECT pr.id_profesional,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              pr.id_especialidad,
              e.nombre AS especialidad
         FROM PROFESIONALES pr
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
        WHERE pr.id_profesional = ?
        LIMIT 1`,
      [idProf]
    );
    const prof = profesionales[0];
    const especialidades = prof && prof.id_especialidad
      ? [{ id_especialidad: prof.id_especialidad, nombre: prof.especialidad }]
      : [];
    return {
      especialidades,
      profesionales,
      alcance: { esProfesional: true, id_profesional: idProf }
    };
  }

  const [[especialidades], [profesionales]] = await Promise.all([
    pool.execute("SELECT id_especialidad, nombre FROM ESPECIALIDADES ORDER BY nombre"),
    pool.execute(
      `SELECT pr.id_profesional,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              pr.id_especialidad,
              e.nombre AS especialidad
         FROM PROFESIONALES pr
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
        ORDER BY pr.nombre, pr.apellido_pa`
    )
  ]);

  return {
    especialidades,
    profesionales,
    alcance: { esProfesional: false, id_profesional: null }
  };
}

function respuestaTabla(items, total, filtros, columnas, titulo, resumen = {}) {
  return {
    titulo,
    columnas,
    items,
    resumen,
    filtrosAplicados: {
      desde: filtros.desde,
      hasta: filtros.hasta,
      periodo: filtros.periodoTexto,
      id_especialidad: filtros.idEspecialidad,
      especialidad: filtros.nombreEspecialidad,
      id_profesional: filtros.idProfesional,
      profesional: filtros.nombreProfesional,
      q: filtros.q || null,
      esProfesional: filtros.esProfesional
    },
    paginacion: {
      page: filtros.pagina,
      limit: filtros.limite,
      total: Number(total),
      totalPages: Math.max(1, Math.ceil(Number(total) / filtros.limite))
    }
  };
}

function whereConsultas(filtros, aliasConsulta = "co", aliasCita = "c", aliasProf = "pr") {
  const where = [];
  const params = [];
  if (filtros.desde) { where.push(`${aliasConsulta}.fecha_consulta >= ?`); params.push(filtros.desde); }
  if (filtros.hasta) { where.push(`${aliasConsulta}.fecha_consulta <= ?`); params.push(filtros.hasta); }
  if (filtros.idEspecialidad) { where.push(`${aliasProf}.id_especialidad = ?`); params.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { where.push(`${aliasCita}.id_profesional = ?`); params.push(filtros.idProfesional); }
  return { where, params };
}

function whereCitas(filtros, aliasCita = "c", aliasProf = "pr") {
  const where = [];
  const params = [];
  if (filtros.desde) { where.push(`${aliasCita}.fecha >= ?`); params.push(filtros.desde); }
  if (filtros.hasta) { where.push(`${aliasCita}.fecha <= ?`); params.push(filtros.hasta); }
  if (filtros.idEspecialidad) { where.push(`${aliasProf}.id_especialidad = ?`); params.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { where.push(`${aliasCita}.id_profesional = ?`); params.push(filtros.idProfesional); }
  return { where, params };
}

function wherePagos(filtros) {
  const where = [];
  const params = [];
  if (filtros.desde) { where.push("pa.fecha_pago >= ?"); params.push(filtros.desde); }
  if (filtros.hasta) { where.push("pa.fecha_pago <= ?"); params.push(filtros.hasta); }
  if (filtros.idEspecialidad) {
    where.push("COALESCE(pr.id_especialidad, s.id_especialidad) = ?");
    params.push(filtros.idEspecialidad);
  }
  if (filtros.idProfesional) {
    where.push("c_eff.id_profesional = ?");
    params.push(filtros.idProfesional);
  }
  return { where, params };
}

const FROM_PAGOS = `
  FROM PAGOS pa
  INNER JOIN PACIENTES p ON p.id_paciente = pa.id_paciente
  LEFT JOIN CONSULTAS co ON co.id_consulta = pa.id_consulta
  LEFT JOIN CITAS c_eff ON c_eff.id_cita = COALESCE(pa.id_cita, co.id_cita)
  LEFT JOIN PROFESIONALES pr ON pr.id_profesional = c_eff.id_profesional
  LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
  LEFT JOIN SERVICIOS s ON s.id_servicio = COALESCE(pa.id_servicio, c_eff.id_servicio)
`;

const COND_INGRESO_VALIDO = "LOWER(COALESCE(pa.estado, '')) NOT IN ('anulado', 'cancelado', 'pendiente')";
const COND_PAGO_NO_ANULADO = "LOWER(COALESCE(pa.estado, '')) NOT IN ('anulado', 'cancelado')";

async function obtenerDatosGraficos(filtros) {
  const wCons = whereConsultas(filtros);
  const sqlConsWhere = wCons.where.length ? `WHERE ${wCons.where.join(" AND ")}` : "";

  const wCitas = whereCitas(filtros);
  const sqlCitasWhere = wCitas.where.length ? `WHERE ${wCitas.where.join(" AND ")}` : "";

  const wPagos = wherePagos(filtros);
  const pagosValidWhere = [...wPagos.where, COND_INGRESO_VALIDO];
  const sqlPagosWhere = `WHERE ${pagosValidWhere.join(" AND ")}`;

  const pacWhere = ["p.fecha_registro IS NOT NULL"];
  const pacParams = [];
  if (filtros.desde) { pacWhere.push("p.fecha_registro >= ?"); pacParams.push(filtros.desde); }
  if (filtros.hasta) { pacWhere.push("p.fecha_registro < DATE_ADD(?, INTERVAL 1 DAY)"); pacParams.push(filtros.hasta); }
  if (filtros.idProfesional) {
    pacWhere.push(`EXISTS (
      SELECT 1 FROM PACIENTE_PROFESIONALES ppx
      WHERE ppx.id_paciente = p.id_paciente AND ppx.id_profesional = ? AND ppx.activo = 1
    )`);
    pacParams.push(filtros.idProfesional);
  }
  if (filtros.idEspecialidad) {
    pacWhere.push(`EXISTS (
      SELECT 1 FROM CITAS cx
      INNER JOIN PROFESIONALES prx ON prx.id_profesional = cx.id_profesional
      WHERE cx.id_paciente = p.id_paciente AND prx.id_especialidad = ?
    )`);
    pacParams.push(filtros.idEspecialidad);
  }

  const [
    [consultasPorEspecialidad],
    [consultasPorMes],
    [ingresosMensuales],
    [estadosCitas],
    [evolucionPacientes],
    [consultasPorProfesional]
  ] = await Promise.all([
    pool.execute(
      `SELECT COALESCE(e.nombre, 'Sin especialidad') AS etiqueta,
              COUNT(DISTINCT co.id_consulta) AS cantidad
         FROM CONSULTAS co
         INNER JOIN CITAS c ON c.id_cita = co.id_cita
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
         ${sqlConsWhere}
        GROUP BY COALESCE(e.nombre, 'Sin especialidad')
        ORDER BY cantidad DESC, etiqueta ASC`,
      wCons.params
    ),
    pool.execute(
      `SELECT DATE_FORMAT(co.fecha_consulta, '%Y-%m') AS mes,
              COUNT(DISTINCT co.id_consulta) AS cantidad
         FROM CONSULTAS co
         INNER JOIN CITAS c ON c.id_cita = co.id_cita
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         ${sqlConsWhere ? `${sqlConsWhere} AND co.fecha_consulta IS NOT NULL` : "WHERE co.fecha_consulta IS NOT NULL"}
        GROUP BY DATE_FORMAT(co.fecha_consulta, '%Y-%m')
        ORDER BY mes ASC`,
      wCons.params
    ),
    pool.execute(
      `SELECT DATE_FORMAT(pa.fecha_pago, '%Y-%m') AS mes,
              COALESCE(SUM(pa.monto), 0) AS total,
              COUNT(DISTINCT pa.id_pago) AS cantidad
         ${FROM_PAGOS}
         ${sqlPagosWhere} AND pa.fecha_pago IS NOT NULL
        GROUP BY DATE_FORMAT(pa.fecha_pago, '%Y-%m')
        ORDER BY mes ASC`,
      wPagos.params
    ),
    pool.execute(
      `SELECT COALESCE(NULLIF(TRIM(c.estado), ''), 'Sin estado') AS etiqueta,
              COUNT(*) AS cantidad
         FROM CITAS c
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         ${sqlCitasWhere}
        GROUP BY COALESCE(NULLIF(TRIM(c.estado), ''), 'Sin estado')
        ORDER BY cantidad DESC, etiqueta ASC`,
      wCitas.params
    ),
    pool.execute(
      `SELECT DATE_FORMAT(p.fecha_registro, '%Y-%m') AS mes,
              COUNT(DISTINCT p.id_paciente) AS cantidad
         FROM PACIENTES p
        WHERE ${pacWhere.join(" AND ")}
        GROUP BY DATE_FORMAT(p.fecha_registro, '%Y-%m')
        ORDER BY mes ASC`,
      pacParams
    ),
    pool.execute(
      `SELECT CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS etiqueta,
              COALESCE(e.nombre, 'Sin especialidad') AS especialidad,
              COUNT(DISTINCT co.id_consulta) AS cantidad
         FROM CONSULTAS co
         INNER JOIN CITAS c ON c.id_cita = co.id_cita
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
         ${sqlConsWhere}
        GROUP BY pr.id_profesional, pr.nombre, pr.apellido_pa, pr.apellido_ma, e.nombre
        ORDER BY cantidad DESC, etiqueta ASC`,
      wCons.params
    )
  ]);

  return {
    consultasPorEspecialidad: consultasPorEspecialidad.map((r) => ({
      etiqueta: r.etiqueta,
      cantidad: Number(r.cantidad || 0)
    })),
    consultasPorMes: consultasPorMes.map((r) => ({
      mes: r.mes,
      etiqueta: formatearMes(r.mes),
      cantidad: Number(r.cantidad || 0)
    })),
    ingresosMensuales: ingresosMensuales.map((r) => ({
      mes: r.mes,
      etiqueta: formatearMes(r.mes),
      total: Number(Number(r.total || 0).toFixed(2)),
      cantidad: Number(r.cantidad || 0)
    })),
    estadosCitas: estadosCitas.map((r) => ({
      etiqueta: r.etiqueta,
      cantidad: Number(r.cantidad || 0)
    })),
    evolucionPacientes: evolucionPacientes.map((r) => ({
      mes: r.mes,
      etiqueta: formatearMes(r.mes),
      cantidad: Number(r.cantidad || 0)
    })),
    consultasPorProfesional: consultasPorProfesional.map((r) => ({
      etiqueta: r.etiqueta,
      especialidad: r.especialidad,
      cantidad: Number(r.cantidad || 0)
    }))
  };
}

async function obtenerResumenGeneral(filtros) {
  const wCons = whereConsultas(filtros);
  const sqlConsWhere = wCons.where.length ? `WHERE ${wCons.where.join(" AND ")}` : "";

  const wCitas = whereCitas(filtros);
  const sqlCitasWhere = wCitas.where.length ? `WHERE ${wCitas.where.join(" AND ")}` : "";

  const wPagos = wherePagos(filtros);
  const sqlPagosWhere = wPagos.where.length ? `WHERE ${wPagos.where.join(" AND ")}` : "";

  // Pacientes en el alcance actual
  const pacWhere = [];
  const pacParams = [];
  if (filtros.desde) { pacWhere.push("p.fecha_registro >= ?"); pacParams.push(filtros.desde); }
  if (filtros.hasta) { pacWhere.push("p.fecha_registro < DATE_ADD(?, INTERVAL 1 DAY)"); pacParams.push(filtros.hasta); }
  if (filtros.idProfesional) {
    pacWhere.push(`EXISTS (
      SELECT 1 FROM PACIENTE_PROFESIONALES ppx
      WHERE ppx.id_paciente = p.id_paciente AND ppx.id_profesional = ? AND ppx.activo = 1
    )`);
    pacParams.push(filtros.idProfesional);
  }
  if (filtros.idEspecialidad) {
    pacWhere.push(`EXISTS (
      SELECT 1 FROM CITAS cx
      INNER JOIN PROFESIONALES prx ON prx.id_profesional = cx.id_profesional
      WHERE cx.id_paciente = p.id_paciente AND prx.id_especialidad = ?
    )`);
    pacParams.push(filtros.idEspecialidad);
  }
  const sqlPacWhere = pacWhere.length ? `WHERE ${pacWhere.join(" AND ")}` : "";

  // Profesionales en alcance
  const profWhere = [];
  const profParams = [];
  if (filtros.idProfesional) { profWhere.push("pr.id_profesional = ?"); profParams.push(filtros.idProfesional); }
  if (filtros.idEspecialidad) { profWhere.push("pr.id_especialidad = ?"); profParams.push(filtros.idEspecialidad); }
  const sqlProfWhere = profWhere.length ? `WHERE ${profWhere.join(" AND ")}` : "";

  const [
    [[pacRow]],
    [[profRow]],
    [[consRow]],
    [[citasRow]],
    [[pagosRow]],
    [[pendientesRow]],
    [[medsRow]],
    [[recetasRow]],
    [[tratsRow]],
    graficos
  ] = await Promise.all([
    pool.execute(`SELECT COUNT(DISTINCT p.id_paciente) AS total FROM PACIENTES p ${sqlPacWhere}`, pacParams),
    pool.execute(`SELECT COUNT(DISTINCT pr.id_profesional) AS total FROM PROFESIONALES pr ${sqlProfWhere}`, profParams),
    pool.execute(
      `SELECT COUNT(DISTINCT co.id_consulta) AS total
         FROM CONSULTAS co
         INNER JOIN CITAS c ON c.id_cita = co.id_cita
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         ${sqlConsWhere}`,
      wCons.params
    ),
    pool.execute(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) IN ('atendida', 'completada') THEN 1 ELSE 0 END) AS atendidas,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) IN ('pendiente', 'confirmada') THEN 1 ELSE 0 END) AS pendientes,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) = 'cancelada' THEN 1 ELSE 0 END) AS canceladas
         FROM CITAS c
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         ${sqlCitasWhere}`,
      wCitas.params
    ),
    pool.execute(
      `SELECT COALESCE(SUM(CASE WHEN ${COND_INGRESO_VALIDO} THEN pa.monto ELSE 0 END), 0) AS ingresos,
              COUNT(DISTINCT pa.id_pago) AS cantidad_pagos,
              SUM(CASE WHEN LOWER(COALESCE(pa.estado, '')) = 'pendiente' THEN 1 ELSE 0 END) AS pagos_pendientes,
              SUM(CASE WHEN LOWER(COALESCE(pa.estado, '')) IN ('parcial', 'parcialmente pagado') THEN 1 ELSE 0 END) AS pagos_parciales
         ${FROM_PAGOS}
         ${sqlPagosWhere}`,
      wPagos.params
    ),
    pool.execute(
      `SELECT COUNT(*) AS cuentas_pendientes
         FROM CUENTAS_ATENCION ca
         INNER JOIN CONSULTAS co ON co.id_consulta = ca.id_consulta
         INNER JOIN CITAS c ON c.id_cita = co.id_cita
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         ${sqlConsWhere ? `${sqlConsWhere} AND` : "WHERE"} LOWER(COALESCE(ca.estado, '')) IN ('pendiente', 'parcial', 'parcialmente pagado')`,
      wCons.params
    ),
    pool.execute("SELECT COUNT(*) AS total FROM MEDICAMENTOS"),
    pool.execute(
      `SELECT COUNT(*) AS total
         FROM RECETAS r
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = r.id_profesional
         ${filtros.desde || filtros.hasta || filtros.idEspecialidad || filtros.idProfesional
           ? `WHERE ${[
               filtros.desde ? "r.fecha >= ?" : null,
               filtros.hasta ? "r.fecha <= ?" : null,
               filtros.idEspecialidad ? "pr.id_especialidad = ?" : null,
               filtros.idProfesional ? "r.id_profesional = ?" : null
             ].filter(Boolean).join(" AND ")}`
           : ""}`,
      [filtros.desde, filtros.hasta, filtros.idEspecialidad, filtros.idProfesional].filter(Boolean)
    ),
    pool.execute(
      `SELECT (SELECT COUNT(*)
                 FROM CONSULTA_TRATAMIENTOS ct
                 INNER JOIN CONSULTAS co ON co.id_consulta = ct.id_consulta
                 INNER JOIN CITAS c ON c.id_cita = co.id_cita
                 INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
                 ${sqlConsWhere}) +
              (SELECT COUNT(*)
                 FROM TRATAMIENTOS t
                 INNER JOIN PROFESIONALES pr ON pr.id_profesional = t.id_profesional
                 ${filtros.desde || filtros.hasta || filtros.idEspecialidad || filtros.idProfesional
                   ? `WHERE ${[
                       filtros.desde ? "t.fecha_inicio >= ?" : null,
                       filtros.hasta ? "t.fecha_inicio <= ?" : null,
                       filtros.idEspecialidad ? "pr.id_especialidad = ?" : null,
                       filtros.idProfesional ? "t.id_profesional = ?" : null
                     ].filter(Boolean).join(" AND ")}`
                   : ""}) AS total`,
      [
        ...wCons.params,
        ...[filtros.desde, filtros.hasta, filtros.idEspecialidad, filtros.idProfesional].filter(Boolean)
      ]
    ),
    obtenerDatosGraficos(filtros)
  ]);

  const totales = {
    pacientes: Number(pacRow.total || 0),
    profesionales: Number(profRow.total || 0),
    consultas: Number(consRow.total || 0),
    citas: Number(citasRow.total || 0),
    citas_atendidas: Number(citasRow.atendidas || 0),
    citas_pendientes: Number(citasRow.pendientes || 0),
    citas_canceladas: Number(citasRow.canceladas || 0),
    ingresos: Number(Number(pagosRow.ingresos || 0).toFixed(2)),
    cantidad_pagos: Number(pagosRow.cantidad_pagos || 0),
    pagos_pendientes: Number(pagosRow.pagos_pendientes || 0) + Number(pendientesRow.cuentas_pendientes || 0),
    pagos_parciales: Number(pagosRow.pagos_parciales || 0),
    medicamentos: Number(medsRow.total || 0),
    recetas: Number(recetasRow.total || 0),
    tratamientos: Number(tratsRow.total || 0)
  };

  return {
    totales,
    por_especialidad: graficos.consultasPorEspecialidad.map((g) => ({
      especialidad: g.etiqueta,
      consultas: g.cantidad
    })),
    graficos
  };
}

// ============================================================
// A. REPORTE DE PACIENTES
// ============================================================
async function reportePacientes(filtros, limiteOverride) {
  const where = [];
  const params = [];
  if (filtros.desde) { where.push("p.fecha_registro >= ?"); params.push(filtros.desde); }
  if (filtros.hasta) { where.push("p.fecha_registro < DATE_ADD(?, INTERVAL 1 DAY)"); params.push(filtros.hasta); }
  if (filtros.idProfesional) {
    where.push(`EXISTS (
      SELECT 1 FROM PACIENTE_PROFESIONALES ppx
      WHERE ppx.id_paciente = p.id_paciente AND ppx.id_profesional = ? AND ppx.activo = 1
    )`);
    params.push(filtros.idProfesional);
  }
  if (filtros.idEspecialidad) {
    where.push(`EXISTS (
      SELECT 1 FROM CITAS cx
      INNER JOIN PROFESIONALES prx ON prx.id_profesional = cx.id_profesional
      WHERE cx.id_paciente = p.id_paciente AND prx.id_especialidad = ?
    )`);
    params.push(filtros.idEspecialidad);
  }
  filtroTexto(["p.nombre", "p.apellido_pa", "p.apellido_ma", "p.ci", "p.telefono", "p.sexo"], filtros.q, where, params);
  const condicion = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const citaJoinParams = filtros.idProfesional ? [filtros.idProfesional] : [];
  const desdeSql = filtros.idProfesional
    ? "FROM PACIENTES p LEFT JOIN CITAS c ON c.id_paciente = p.id_paciente AND c.id_profesional = ?"
    : "FROM PACIENTES p LEFT JOIN CITAS c ON c.id_paciente = p.id_paciente";

  // Total histórico sin filtro de fechas (pero respetando profesional/especialidad si aplica)
  const whereBase = [];
  const paramsBase = [];
  if (filtros.idProfesional) {
    whereBase.push(`EXISTS (
      SELECT 1 FROM PACIENTE_PROFESIONALES ppx
      WHERE ppx.id_paciente = p.id_paciente AND ppx.id_profesional = ? AND ppx.activo = 1
    )`);
    paramsBase.push(filtros.idProfesional);
  }
  if (filtros.idEspecialidad) {
    whereBase.push(`EXISTS (
      SELECT 1 FROM CITAS cx
      INNER JOIN PROFESIONALES prx ON prx.id_profesional = cx.id_profesional
      WHERE cx.id_paciente = p.id_paciente AND prx.id_especialidad = ?
    )`);
    paramsBase.push(filtros.idEspecialidad);
  }
  const condBase = whereBase.length ? `WHERE ${whereBase.join(" AND ")}` : "";

  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[conteo]],
    [[totalesPac]],
    [porSexo],
    [porMes],
    [items]
  ] = await Promise.all([
    pool.execute(`SELECT COUNT(DISTINCT p.id_paciente) AS total ${desdeSql} ${condicion}`, [...citaJoinParams, ...params]),
    pool.execute(
      `SELECT COUNT(*) AS total_registrados,
              SUM(CASE WHEN p.fecha_registro IS NOT NULL THEN 1 ELSE 0 END) AS con_fecha_registro,
              SUM(CASE WHEN p.fecha_registro IS NULL THEN 1 ELSE 0 END) AS historicos_sin_fecha
         FROM PACIENTES p ${condBase}`,
      paramsBase
    ),
    pool.execute(
      `SELECT COALESCE(NULLIF(TRIM(p.sexo), ''), 'No especificado') AS sexo,
              COUNT(DISTINCT p.id_paciente) AS cantidad
         FROM PACIENTES p ${condicion}
        GROUP BY COALESCE(NULLIF(TRIM(p.sexo), ''), 'No especificado')
        ORDER BY cantidad DESC, sexo ASC`,
      params
    ),
    pool.execute(
      `SELECT DATE_FORMAT(p.fecha_registro, '%Y-%m') AS mes,
              COUNT(DISTINCT p.id_paciente) AS cantidad
         FROM PACIENTES p
        ${condicion ? `${condicion} AND p.fecha_registro IS NOT NULL` : "WHERE p.fecha_registro IS NOT NULL"}
        GROUP BY DATE_FORMAT(p.fecha_registro, '%Y-%m')
        ORDER BY mes ASC`,
      params
    ),
    pool.execute(
      `SELECT p.id_paciente,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              p.ci, p.telefono,
              COALESCE(NULLIF(TRIM(p.sexo), ''), 'No especificado') AS sexo,
              DATE_FORMAT(p.fecha_nacimiento, '%Y-%m-%d') AS fecha_nacimiento,
              DATE_FORMAT(p.fecha_registro, '%Y-%m-%d') AS fecha_registro,
              COUNT(DISTINCT c.id_cita) AS cantidad_citas
         ${desdeSql} ${condicion}
        GROUP BY p.id_paciente, p.nombre, p.apellido_pa, p.apellido_ma, p.ci, p.telefono,
                 p.fecha_nacimiento, p.sexo, p.fecha_registro
        ORDER BY p.nombre, p.apellido_pa, p.id_paciente
        LIMIT ? OFFSET ?`,
      [...citaJoinParams, ...params, limite, desplazamiento]
    )
  ]);

  const resumen = {
    total_pacientes_registrados: Number(totalesPac.total_registrados || 0),
    pacientes_en_periodo: Number(conteo.total || 0),
    pacientes_con_fecha_registro: Number(totalesPac.con_fecha_registro || 0),
    pacientes_historicos_sin_fecha: Number(totalesPac.historicos_sin_fecha || 0),
    por_sexo: porSexo.map((r) => ({ sexo: r.sexo, cantidad: Number(r.cantidad || 0) })),
    por_mes: porMes.map((r) => ({ mes: r.mes, etiqueta: formatearMes(r.mes), cantidad: Number(r.cantidad || 0) }))
  };

  return respuestaTabla(
    items,
    conteo.total,
    { ...filtros, limite },
    [
      ["paciente", "Paciente"],
      ["ci", "CI"],
      ["sexo", "Sexo"],
      ["telefono", "Teléfono"],
      ["fecha_nacimiento", "Nacimiento"],
      ["fecha_registro", "Fecha registro"],
      ["cantidad_citas", "Citas"]
    ],
    "Reporte de pacientes",
    resumen
  );
}

// ============================================================
// B. REPORTE DE CONSULTAS MÉDICAS
// ============================================================
async function reporteConsultas(filtros, limiteOverride) {
  const { where, params } = whereConsultas(filtros);
  filtroTexto(
    ["p.nombre", "p.apellido_pa", "p.apellido_ma", "pr.nombre", "pr.apellido_pa", "pr.apellido_ma", "e.nombre", "co.diagnostico", "co.motivo"],
    filtros.q,
    where,
    params
  );
  const condicion = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const desdeSql = `
    FROM CONSULTAS co
    INNER JOIN CITAS c ON c.id_cita = co.id_cita
    INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
    INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
    LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
    LEFT JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
  `;
  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[conteo]],
    [porProfesional],
    [porEspecialidad],
    [porMes],
    [items]
  ] = await Promise.all([
    pool.execute(`SELECT COUNT(DISTINCT co.id_consulta) AS total ${desdeSql} ${condicion}`, params),
    pool.execute(
      `SELECT CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              COALESCE(e.nombre, 'Sin especialidad') AS especialidad,
              COUNT(DISTINCT co.id_consulta) AS cantidad
         ${desdeSql} ${condicion}
        GROUP BY pr.id_profesional, pr.nombre, pr.apellido_pa, pr.apellido_ma, e.nombre
        ORDER BY cantidad DESC, profesional ASC`,
      params
    ),
    pool.execute(
      `SELECT COALESCE(e.nombre, 'Sin especialidad') AS especialidad,
              COUNT(DISTINCT co.id_consulta) AS cantidad
         ${desdeSql} ${condicion}
        GROUP BY COALESCE(e.nombre, 'Sin especialidad')
        ORDER BY cantidad DESC, especialidad ASC`,
      params
    ),
    pool.execute(
      `SELECT DATE_FORMAT(co.fecha_consulta, '%Y-%m') AS mes,
              COUNT(DISTINCT co.id_consulta) AS cantidad
         ${desdeSql} ${condicion ? `${condicion} AND co.fecha_consulta IS NOT NULL` : "WHERE co.fecha_consulta IS NOT NULL"}
        GROUP BY DATE_FORMAT(co.fecha_consulta, '%Y-%m')
        ORDER BY mes ASC`,
      params
    ),
    pool.execute(
      `SELECT co.id_consulta,
              DATE_FORMAT(co.fecha_consulta, '%Y-%m-%d') AS fecha_consulta,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              COALESCE(e.nombre, 'Sin especialidad') AS especialidad,
              co.motivo, co.diagnostico,
              COALESCE(af.etapa_indicaciones, 'Sin flujo') AS estado_indicaciones,
              COALESCE(af.etapa_pago, 'Sin flujo') AS estado_pago
         ${desdeSql} ${condicion}
        ORDER BY co.fecha_consulta DESC, co.id_consulta DESC
        LIMIT ? OFFSET ?`,
      [...params, limite, desplazamiento]
    )
  ]);

  const totalConsultas = Number(conteo.total || 0);
  const resumen = {
    total_consultas: totalConsultas,
    por_profesional: porProfesional.map((r) => ({
      profesional: r.profesional,
      especialidad: r.especialidad,
      cantidad: Number(r.cantidad || 0)
    })),
    por_especialidad: porEspecialidad.map((r) => ({
      especialidad: r.especialidad,
      cantidad: Number(r.cantidad || 0),
      porcentaje: totalConsultas ? Number(((Number(r.cantidad || 0) * 100) / totalConsultas).toFixed(1)) : 0
    })),
    por_mes: porMes.map((r) => ({
      mes: r.mes,
      etiqueta: formatearMes(r.mes),
      cantidad: Number(r.cantidad || 0)
    }))
  };

  return respuestaTabla(
    items,
    conteo.total,
    { ...filtros, limite },
    [
      ["fecha_consulta", "Fecha"],
      ["paciente", "Paciente"],
      ["profesional", "Profesional"],
      ["especialidad", "Especialidad"],
      ["motivo", "Motivo"],
      ["diagnostico", "Diagnóstico"],
      ["estado_indicaciones", "Indicaciones"],
      ["estado_pago", "Pago"]
    ],
    "Reporte de consultas médicas",
    resumen
  );
}

// ============================================================
// C. REPORTE DE CITAS MÉDICAS
// ============================================================
async function reporteCitas(filtros, limiteOverride) {
  const { where, params } = whereCitas(filtros);
  filtroTexto(
    ["p.nombre", "p.apellido_pa", "p.apellido_ma", "pr.nombre", "pr.apellido_pa", "pr.apellido_ma", "s.nombre_servicio", "e.nombre", "c.estado"],
    filtros.q,
    where,
    params
  );
  const condicion = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const desdeSql = `
    FROM CITAS c
    INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
    INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
    LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
    LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
  `;
  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[conteo]],
    [porEstado],
    [porProfesional],
    [items]
  ] = await Promise.all([
    pool.execute(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) IN ('atendida', 'completada') THEN 1 ELSE 0 END) AS atendidas,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) = 'pendiente' THEN 1 ELSE 0 END) AS pendientes,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) = 'confirmada' THEN 1 ELSE 0 END) AS confirmadas,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) = 'cancelada' THEN 1 ELSE 0 END) AS canceladas
         ${desdeSql} ${condicion}`,
      params
    ),
    pool.execute(
      `SELECT COALESCE(NULLIF(TRIM(c.estado), ''), 'Sin estado') AS estado,
              COUNT(*) AS cantidad
         ${desdeSql} ${condicion}
        GROUP BY COALESCE(NULLIF(TRIM(c.estado), ''), 'Sin estado')
        ORDER BY cantidad DESC, estado ASC`,
      params
    ),
    pool.execute(
      `SELECT CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              COALESCE(e.nombre, 'Sin especialidad') AS especialidad,
              COUNT(*) AS total,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) IN ('atendida', 'completada') THEN 1 ELSE 0 END) AS atendidas,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) IN ('pendiente', 'confirmada') THEN 1 ELSE 0 END) AS pendientes,
              SUM(CASE WHEN LOWER(TRIM(COALESCE(c.estado, ''))) = 'cancelada' THEN 1 ELSE 0 END) AS canceladas
         ${desdeSql} ${condicion}
        GROUP BY pr.id_profesional, pr.nombre, pr.apellido_pa, pr.apellido_ma, e.nombre
        ORDER BY total DESC, profesional ASC`,
      params
    ),
    pool.execute(
      `SELECT c.id_cita,
              DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha,
              TIME_FORMAT(c.hora, '%H:%i') AS hora,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              COALESCE(e.nombre, 'Sin especialidad') AS especialidad,
              COALESCE(s.nombre_servicio, '—') AS servicio,
              COALESCE(NULLIF(TRIM(c.estado), ''), 'Sin estado') AS estado
         ${desdeSql} ${condicion}
        ORDER BY c.fecha DESC, c.hora DESC, c.id_cita DESC
        LIMIT ? OFFSET ?`,
      [...params, limite, desplazamiento]
    )
  ]);

  const totalCitas = Number(conteo.total || 0);
  const resumen = {
    total_citas: totalCitas,
    citas_atendidas: Number(conteo.atendidas || 0),
    citas_pendientes: Number(conteo.pendientes || 0),
    citas_confirmadas: Number(conteo.confirmadas || 0),
    citas_canceladas: Number(conteo.canceladas || 0),
    por_estado: porEstado.map((r) => ({
      estado: r.estado,
      cantidad: Number(r.cantidad || 0),
      porcentaje: totalCitas ? Number(((Number(r.cantidad || 0) * 100) / totalCitas).toFixed(1)) : 0
    })),
    por_profesional: porProfesional.map((r) => ({
      profesional: r.profesional,
      especialidad: r.especialidad,
      total: Number(r.total || 0),
      atendidas: Number(r.atendidas || 0),
      pendientes: Number(r.pendientes || 0),
      canceladas: Number(r.canceladas || 0)
    }))
  };

  return respuestaTabla(
    items,
    totalCitas,
    { ...filtros, limite },
    [
      ["fecha", "Fecha"],
      ["hora", "Hora"],
      ["paciente", "Paciente"],
      ["profesional", "Profesional"],
      ["especialidad", "Especialidad"],
      ["servicio", "Servicio"],
      ["estado", "Estado"]
    ],
    "Reporte de citas médicas",
    resumen
  );
}

// ============================================================
// D. REPORTE DE PAGOS
// ============================================================
async function reportePagos(filtros, limiteOverride) {
  const { where, params } = wherePagos(filtros);
  filtroTexto(
    ["p.nombre", "p.apellido_pa", "p.apellido_ma", "pr.nombre", "pr.apellido_pa", "pr.apellido_ma", "s.nombre_servicio", "pa.concepto", "pa.estado", "pa.metodo_pago"],
    filtros.q,
    where,
    params
  );
  const condicion = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const condValidos = [...where, COND_INGRESO_VALIDO];
  const condicionValidos = `WHERE ${condValidos.join(" AND ")}`;

  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[conteo]],
    [porDia],
    [porMes],
    [porAnio],
    [porServicio],
    [porProfesional],
    [items]
  ] = await Promise.all([
    pool.execute(
      `SELECT COUNT(DISTINCT pa.id_pago) AS cantidad_pagos,
              SUM(CASE WHEN ${COND_INGRESO_VALIDO} THEN 1 ELSE 0 END) AS pagos_efectivos,
              COALESCE(SUM(CASE WHEN ${COND_INGRESO_VALIDO} THEN pa.monto ELSE 0 END), 0) AS total_ingresos,
              COALESCE(SUM(CASE WHEN LOWER(COALESCE(pa.estado, '')) = 'pendiente' THEN pa.monto ELSE 0 END), 0) AS monto_pendiente
         ${FROM_PAGOS} ${condicion}`,
      params
    ),
    pool.execute(
      `SELECT DATE_FORMAT(pa.fecha_pago, '%Y-%m-%d') AS dia,
              COUNT(DISTINCT pa.id_pago) AS cantidad,
              COALESCE(SUM(pa.monto), 0) AS total
         ${FROM_PAGOS} ${condicionValidos} AND pa.fecha_pago IS NOT NULL
        GROUP BY DATE_FORMAT(pa.fecha_pago, '%Y-%m-%d')
        ORDER BY dia DESC
        LIMIT 31`,
      params
    ),
    pool.execute(
      `SELECT DATE_FORMAT(pa.fecha_pago, '%Y-%m') AS mes,
              COUNT(DISTINCT pa.id_pago) AS cantidad,
              COALESCE(SUM(pa.monto), 0) AS total
         ${FROM_PAGOS} ${condicionValidos} AND pa.fecha_pago IS NOT NULL
        GROUP BY DATE_FORMAT(pa.fecha_pago, '%Y-%m')
        ORDER BY mes ASC`,
      params
    ),
    pool.execute(
      `SELECT YEAR(pa.fecha_pago) AS anio,
              COUNT(DISTINCT pa.id_pago) AS cantidad,
              COALESCE(SUM(pa.monto), 0) AS total
         ${FROM_PAGOS} ${condicionValidos} AND pa.fecha_pago IS NOT NULL
        GROUP BY YEAR(pa.fecha_pago)
        ORDER BY anio DESC`,
      params
    ),
    pool.execute(
      `SELECT COALESCE(s.nombre_servicio, NULLIF(TRIM(pa.concepto), ''), 'Sin servicio asociado') AS servicio,
              COUNT(DISTINCT pa.id_pago) AS cantidad,
              COALESCE(SUM(pa.monto), 0) AS total
         ${FROM_PAGOS} ${condicionValidos}
        GROUP BY COALESCE(s.nombre_servicio, NULLIF(TRIM(pa.concepto), ''), 'Sin servicio asociado')
        ORDER BY total DESC, servicio ASC`,
      params
    ),
    pool.execute(
      `SELECT COALESCE(NULLIF(CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma), ''), 'Pago directo sin profesional') AS profesional,
              COALESCE(e.nombre, '—') AS especialidad,
              COUNT(DISTINCT pa.id_pago) AS cantidad,
              COALESCE(SUM(pa.monto), 0) AS total
         ${FROM_PAGOS} ${condicionValidos}
        GROUP BY c_eff.id_profesional, pr.nombre, pr.apellido_pa, pr.apellido_ma, e.nombre
        ORDER BY total DESC, profesional ASC`,
      params
    ),
    pool.execute(
      `SELECT pa.id_pago,
              DATE_FORMAT(pa.fecha_pago, '%Y-%m-%d') AS fecha_pago,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              COALESCE(s.nombre_servicio, NULLIF(TRIM(pa.concepto), ''), '—') AS servicio,
              COALESCE(NULLIF(CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma), ''), '—') AS profesional,
              COALESCE(e.nombre, '—') AS especialidad,
              pa.metodo_pago,
              pa.estado,
              pa.monto,
              CASE WHEN pa.id_consulta IS NOT NULL THEN 'Flujo de atención'
                   WHEN pa.id_cita IS NOT NULL THEN 'Cita registrada'
                   ELSE 'Pago directo' END AS origen
         ${FROM_PAGOS} ${condicion}
        ORDER BY pa.fecha_pago DESC, pa.id_pago DESC
        LIMIT ? OFFSET ?`,
      [...params, limite, desplazamiento]
    )
  ]);

  const resumen = {
    total_ingresos: Number(Number(conteo.total_ingresos || 0).toFixed(2)),
    monto_pendiente: Number(Number(conteo.monto_pendiente || 0).toFixed(2)),
    cantidad_pagos: Number(conteo.cantidad_pagos || 0),
    pagos_efectivos: Number(conteo.pagos_efectivos || 0),
    ingresos_por_dia: porDia.map((r) => ({
      dia: r.dia,
      fecha: formatearFechaCorta(r.dia),
      cantidad: Number(r.cantidad || 0),
      total: Number(Number(r.total || 0).toFixed(2))
    })),
    ingresos_por_mes: porMes.map((r) => ({
      mes: r.mes,
      etiqueta: formatearMes(r.mes),
      cantidad: Number(r.cantidad || 0),
      total: Number(Number(r.total || 0).toFixed(2))
    })),
    ingresos_por_anio: porAnio.map((r) => ({
      anio: String(r.anio),
      cantidad: Number(r.cantidad || 0),
      total: Number(Number(r.total || 0).toFixed(2))
    })),
    pagos_por_servicio: porServicio.map((r) => ({
      servicio: r.servicio,
      cantidad: Number(r.cantidad || 0),
      total: Number(Number(r.total || 0).toFixed(2))
    })),
    pagos_por_profesional: porProfesional.map((r) => ({
      profesional: r.profesional,
      especialidad: r.especialidad,
      cantidad: Number(r.cantidad || 0),
      total: Number(Number(r.total || 0).toFixed(2))
    }))
  };

  return respuestaTabla(
    items.map((r) => ({ ...r, monto: Number(r.monto || 0).toFixed(2) })),
    conteo.cantidad_pagos,
    { ...filtros, limite },
    [
      ["fecha_pago", "Fecha pago"],
      ["paciente", "Paciente"],
      ["servicio", "Servicio / Concepto"],
      ["profesional", "Profesional"],
      ["metodo_pago", "Método"],
      ["estado", "Estado"],
      ["monto", "Importe (Bs)"],
      ["origen", "Origen"]
    ],
    "Reporte de pagos",
    resumen
  );
}

// ============================================================
// E. REPORTE DE MEDICAMENTOS Y TRATAMIENTOS (unificado)
// ============================================================
async function reporteMedicamentosYTratamientos(filtros, limiteOverride) {
  const cmJoinConds = ["cm.id_medicamento = m.id_medicamento"];
  const cmJoinParams = [];
  if (filtros.desde) { cmJoinConds.push("co.fecha_consulta >= ?"); cmJoinParams.push(filtros.desde); }
  if (filtros.hasta) { cmJoinConds.push("co.fecha_consulta <= ?"); cmJoinParams.push(filtros.hasta); }
  if (filtros.idProfesional) { cmJoinConds.push("c.id_profesional = ?"); cmJoinParams.push(filtros.idProfesional); }
  if (filtros.idEspecialidad) { cmJoinConds.push("pr.id_especialidad = ?"); cmJoinParams.push(filtros.idEspecialidad); }

  const medWhere = [];
  const medParams = [];
  filtroTexto(["m.nombre", "m.tipo", "m.descripcion"], filtros.q, medWhere, medParams);
  const medCond = medWhere.length ? `WHERE ${medWhere.join(" AND ")}` : "";

  const medFrom = `
    FROM MEDICAMENTOS m
    LEFT JOIN (
      SELECT cm.id_consulta_medicamento, cm.id_medicamento, cm.cantidad, cm.precio_unitario
        FROM CONSULTA_MEDICAMENTOS cm
        INNER JOIN CONSULTAS co ON co.id_consulta = cm.id_consulta
        INNER JOIN CITAS c ON c.id_cita = co.id_cita
        INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
       WHERE ${cmJoinConds.slice(1).length ? cmJoinConds.slice(1).join(" AND ") : "1=1"}
    ) cm ON cm.id_medicamento = m.id_medicamento
  `;

  // Tratamientos (flujo CONSULTA_TRATAMIENTOS + históricos TRATAMIENTOS)
  const ctWhere = [];
  const ctParams = [];
  if (filtros.desde) { ctWhere.push("co.fecha_consulta >= ?"); ctParams.push(filtros.desde); }
  if (filtros.hasta) { ctWhere.push("co.fecha_consulta <= ?"); ctParams.push(filtros.hasta); }
  if (filtros.idEspecialidad) { ctWhere.push("pr.id_especialidad = ?"); ctParams.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { ctWhere.push("c.id_profesional = ?"); ctParams.push(filtros.idProfesional); }
  filtroTexto(["ct.nombre_tratamiento", "ct.descripcion", "p.nombre", "p.apellido_pa", "pr.nombre", "pr.apellido_pa"], filtros.q, ctWhere, ctParams);

  const thWhere = [];
  const thParams = [];
  if (filtros.desde) { thWhere.push("t.fecha_inicio >= ?"); thParams.push(filtros.desde); }
  if (filtros.hasta) { thWhere.push("t.fecha_inicio <= ?"); thParams.push(filtros.hasta); }
  if (filtros.idEspecialidad) { thWhere.push("pr.id_especialidad = ?"); thParams.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { thWhere.push("t.id_profesional = ?"); thParams.push(filtros.idProfesional); }
  filtroTexto(["t.nombre_tratamiento", "t.descripcion", "p.nombre", "p.apellido_pa", "pr.nombre", "pr.apellido_pa"], filtros.q, thWhere, thParams);

  const recWhere = [];
  const recParams = [];
  if (filtros.desde) { recWhere.push("r.fecha >= ?"); recParams.push(filtros.desde); }
  if (filtros.hasta) { recWhere.push("r.fecha <= ?"); recParams.push(filtros.hasta); }
  if (filtros.idEspecialidad) { recWhere.push("pr.id_especialidad = ?"); recParams.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { recWhere.push("r.id_profesional = ?"); recParams.push(filtros.idProfesional); }
  filtroTexto(["r.indicaciones", "p.nombre", "p.apellido_pa", "pr.nombre", "pr.apellido_pa"], filtros.q, recWhere, recParams);

  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[medTotales]],
    [[conteoMed]],
    [medicamentos],
    [tratamientos],
    [recetas]
  ] = await Promise.all([
    pool.execute(
      `SELECT COUNT(*) AS registrados, COALESCE(SUM(cantidad), 0) AS stock_total FROM MEDICAMENTOS`
    ),
    pool.execute(
      `SELECT COUNT(DISTINCT m.id_medicamento) AS total ${medFrom} ${medCond}`,
      [...cmJoinParams, ...medParams]
    ),
    pool.execute(
      `SELECT m.id_medicamento, m.nombre, COALESCE(m.tipo, '—') AS tipo,
              COALESCE(m.cantidad, 0) AS existencias,
              m.precio,
              COUNT(cm.id_consulta_medicamento) AS veces_indicado,
              COALESCE(SUM(cm.cantidad), 0) AS unidades_utilizadas,
              COALESCE(SUM(cm.cantidad * cm.precio_unitario), 0) AS valor_consumo
         ${medFrom} ${medCond}
        GROUP BY m.id_medicamento, m.nombre, m.tipo, m.cantidad, m.precio
        ORDER BY unidades_utilizadas DESC, veces_indicado DESC, m.nombre ASC
        LIMIT ? OFFSET ?`,
      [...cmJoinParams, ...medParams, limite, desplazamiento]
    ),
    pool.execute(
      `SELECT * FROM (
         SELECT DATE_FORMAT(co.fecha_consulta, '%Y-%m-%d') AS fecha,
                ct.nombre_tratamiento,
                COALESCE(ct.duracion, '—') AS duracion,
                COALESCE(CAST(ct.sesiones AS CHAR), '—') AS sesiones,
                ct.costo,
                CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
                CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
                'Consulta médica' AS origen,
                COALESCE(af.estado_atencion, 'Registrado') AS estado
           FROM CONSULTA_TRATAMIENTOS ct
           INNER JOIN CONSULTAS co ON co.id_consulta = ct.id_consulta
           INNER JOIN CITAS c ON c.id_cita = co.id_cita
           INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
           INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
           LEFT JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
           ${ctWhere.length ? `WHERE ${ctWhere.join(" AND ")}` : ""}
         UNION ALL
         SELECT DATE_FORMAT(t.fecha_inicio, '%Y-%m-%d') AS fecha,
                t.nombre_tratamiento,
                COALESCE(CONCAT('Hasta ', DATE_FORMAT(t.fecha_fin, '%Y-%m-%d')), '—') AS duracion,
                '—' AS sesiones,
                0.00 AS costo,
                CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
                CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
                'Registro histórico' AS origen,
                COALESCE(t.estado, '—') AS estado
           FROM TRATAMIENTOS t
           INNER JOIN PACIENTES p ON p.id_paciente = t.id_paciente
           INNER JOIN PROFESIONALES pr ON pr.id_profesional = t.id_profesional
           ${thWhere.length ? `WHERE ${thWhere.join(" AND ")}` : ""}
       ) tr ORDER BY tr.fecha DESC`,
      [...ctParams, ...thParams]
    ),
    pool.execute(
      `SELECT r.id_receta,
              DATE_FORMAT(r.fecha, '%Y-%m-%d') AS fecha,
              r.id_consulta,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              COALESCE(e.nombre, '—') AS especialidad,
              r.indicaciones
         FROM RECETAS r
         INNER JOIN PACIENTES p ON p.id_paciente = r.id_paciente
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = r.id_profesional
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
         ${recWhere.length ? `WHERE ${recWhere.join(" AND ")}` : ""}
        ORDER BY r.fecha DESC, r.id_receta DESC`,
      recParams
    )
  ]);

  const itemsFormateados = medicamentos.map((m) => ({
    ...m,
    precio: Number(m.precio || 0).toFixed(2),
    veces_indicado: Number(m.veces_indicado || 0),
    unidades_utilizadas: Number(m.unidades_utilizadas || 0),
    valor_consumo: Number(m.valor_consumo || 0).toFixed(2)
  }));

  const resumen = {
    cantidad_medicamentos_registrados: Number(medTotales.registrados || 0),
    unidades_en_stock: Number(medTotales.stock_total || 0),
    total_unidades_utilizadas: itemsFormateados.reduce((acc, m) => acc + Number(m.unidades_utilizadas || 0), 0),
    total_tratamientos_realizados: tratamientos.length,
    total_recetas_medicas: recetas.length,
    medicamentos_mas_utilizados: itemsFormateados,
    tratamientos_realizados: tratamientos.map((t) => ({
      ...t,
      costo: Number(t.costo || 0).toFixed(2)
    })),
    recetas_medicas: recetas
  };

  return respuestaTabla(
    itemsFormateados,
    conteoMed.total,
    { ...filtros, limite },
    [
      ["nombre", "Medicamento"],
      ["tipo", "Tipo"],
      ["existencias", "Stock actual"],
      ["precio", "Precio (Bs)"],
      ["veces_indicado", "Indicaciones"],
      ["unidades_utilizadas", "Unidades usadas"],
      ["valor_consumo", "Consumo (Bs)"]
    ],
    "Reporte de medicamentos y tratamientos",
    resumen
  );
}

// ============================================================
// F. REPORTE GENERAL
// ============================================================
async function reporteGeneral(filtros, limiteOverride) {
  const resumenGeneral = await obtenerResumenGeneral(filtros);

  const wCons = whereConsultas(filtros);
  const sqlConsWhere = wCons.where.length ? `WHERE ${wCons.where.join(" AND ")}` : "";

  const wCitas = whereCitas(filtros);
  const sqlCitasWhere = wCitas.where.length ? `WHERE ${wCitas.where.join(" AND ")}` : "";

  const wPagos = wherePagos(filtros);
  const sqlPagosWhere = wPagos.where.length ? `WHERE ${wPagos.where.join(" AND ")}` : "";

  const textoWhere = [];
  const textoParams = [];
  filtroTexto(["mov.tipo_movimiento", "mov.paciente", "mov.profesional", "mov.detalle", "mov.estado"], filtros.q, textoWhere, textoParams);
  const sqlTextoWhere = textoWhere.length ? `WHERE ${textoWhere.join(" AND ")}` : "";

  const unionMovimientosValido = `
    SELECT DATE_FORMAT(co.fecha_consulta, '%Y-%m-%d') AS fecha,
           'Consulta médica' AS tipo_movimiento,
           CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
           CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
           COALESCE(co.motivo, co.diagnostico, 'Atención médica') AS detalle,
           COALESCE(af.estado_atencion, 'Completada') AS estado
      FROM CONSULTAS co
      INNER JOIN CITAS c ON c.id_cita = co.id_cita
      INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
      INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
      LEFT JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
      ${sqlConsWhere}
    UNION ALL
    SELECT DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha,
           'Cita médica' AS tipo_movimiento,
           CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
           CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
           COALESCE(s.nombre_servicio, 'Cita programada') AS detalle,
           COALESCE(c.estado, 'Pendiente') AS estado
      FROM CITAS c
      INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
      INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
      LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
      ${sqlCitasWhere}
    UNION ALL
    SELECT DATE_FORMAT(pa.fecha_pago, '%Y-%m-%d') AS fecha,
           'Pago registrado' AS tipo_movimiento,
           CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
           COALESCE(NULLIF(CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma), ''), '—') AS profesional,
           CONCAT(COALESCE(s.nombre_servicio, pa.concepto, 'Pago'), ' (', FORMAT(pa.monto, 2), ' Bs)') AS detalle,
           COALESCE(pa.estado, 'Pagado') AS estado
      ${FROM_PAGOS}
      ${sqlPagosWhere}
  `;

  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;
  const unionParams = [...wCons.params, ...wCitas.params, ...wPagos.params, ...textoParams];

  const [
    [[conteo]],
    [items]
  ] = await Promise.all([
    pool.execute(`SELECT COUNT(*) AS total FROM (${unionMovimientosValido}) mov ${sqlTextoWhere}`, unionParams),
    pool.execute(
      `SELECT fecha, tipo_movimiento, paciente, profesional, detalle, estado
         FROM (${unionMovimientosValido}) mov
         ${sqlTextoWhere}
        ORDER BY mov.fecha DESC
        LIMIT ? OFFSET ?`,
      [...unionParams, limite, desplazamiento]
    )
  ]);

  const resumen = {
    ...resumenGeneral.totales,
    por_especialidad: resumenGeneral.graficos.consultasPorEspecialidad,
    por_estado_citas: resumenGeneral.graficos.estadosCitas,
    ingresos_mensuales: resumenGeneral.graficos.ingresosMensuales
  };

  return respuestaTabla(
    items,
    conteo.total,
    { ...filtros, limite },
    [
      ["fecha", "Fecha"],
      ["tipo_movimiento", "Movimiento"],
      ["paciente", "Paciente"],
      ["profesional", "Profesional"],
      ["detalle", "Detalle"],
      ["estado", "Estado"]
    ],
    "Reporte general de la policlínica",
    resumen
  );
}

// ============================================================
// REPORTES COMPLEMENTARIOS (compatibilidad con rutas previas)
// ============================================================
async function reporteProfesionales(filtros, limiteOverride) {
  const where = [];
  const params = [];
  if (filtros.idEspecialidad) { where.push("pr.id_especialidad = ?"); params.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { where.push("pr.id_profesional = ?"); params.push(filtros.idProfesional); }
  filtroTexto(["pr.nombre", "pr.apellido_pa", "pr.apellido_ma", "pr.cargo", "e.nombre"], filtros.q, where, params);
  const condicion = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const consultaConds = ["c.id_cita = co.id_cita"];
  const consultaParams = [];
  if (filtros.desde) { consultaConds.push("co.fecha_consulta >= ?"); consultaParams.push(filtros.desde); }
  if (filtros.hasta) { consultaConds.push("co.fecha_consulta <= ?"); consultaParams.push(filtros.hasta); }

  const desdeSql = `
    FROM PROFESIONALES pr
    LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
    LEFT JOIN USUARIOS u ON u.id_profesional = pr.id_profesional
    LEFT JOIN CITAS c ON c.id_profesional = pr.id_profesional
    LEFT JOIN CONSULTAS co ON ${consultaConds.join(" AND ")}
  `;
  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[conteo]],
    [items]
  ] = await Promise.all([
    pool.execute(`SELECT COUNT(DISTINCT pr.id_profesional) AS total ${desdeSql} ${condicion}`, [...consultaParams, ...params]),
    pool.execute(
      `SELECT pr.id_profesional,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              pr.telefono, pr.cargo,
              COALESCE(e.nombre, 'Sin especialidad') AS especialidad,
              CASE WHEN u.id_usuario IS NULL THEN 'Sin cuenta' WHEN u.activo = 1 THEN 'Activa' ELSE 'Inactiva' END AS estado_cuenta,
              COUNT(DISTINCT co.id_consulta) AS cantidad_consultas
         ${desdeSql} ${condicion}
        GROUP BY pr.id_profesional, pr.nombre, pr.apellido_pa, pr.apellido_ma, pr.telefono, pr.cargo, e.nombre, u.id_usuario, u.activo
        ORDER BY cantidad_consultas DESC, pr.nombre, pr.apellido_pa
        LIMIT ? OFFSET ?`,
      [...consultaParams, ...params, limite, desplazamiento]
    )
  ]);

  const cuentasActivas = items.filter((r) => r.estado_cuenta === "Activa").length;
  const totalConsultas = items.reduce((acc, r) => acc + Number(r.cantidad_consultas || 0), 0);

  return respuestaTabla(
    items,
    conteo.total,
    { ...filtros, limite },
    [
      ["profesional", "Profesional"],
      ["especialidad", "Especialidad"],
      ["cargo", "Cargo"],
      ["estado_cuenta", "Cuenta"],
      ["telefono", "Teléfono"],
      ["cantidad_consultas", "Consultas realizadas"]
    ],
    "Reporte de profesionales",
    {
      total_profesionales: Number(conteo.total || 0),
      cuentas_activas: cuentasActivas,
      total_consultas: totalConsultas,
      por_profesional: items.map((r) => ({
        etiqueta: r.profesional,
        especialidad: r.especialidad,
        cantidad: Number(r.cantidad_consultas || 0)
      }))
    }
  );
}

// ============================================================
// E1. REPORTE DE MEDICAMENTOS (individual)
// ============================================================
async function reporteMedicamentos(filtros, limiteOverride) {
  const cmJoinConds = [];
  const cmJoinParams = [];
  if (filtros.desde) { cmJoinConds.push("co.fecha_consulta >= ?"); cmJoinParams.push(filtros.desde); }
  if (filtros.hasta) { cmJoinConds.push("co.fecha_consulta <= ?"); cmJoinParams.push(filtros.hasta); }
  if (filtros.idProfesional) { cmJoinConds.push("c.id_profesional = ?"); cmJoinParams.push(filtros.idProfesional); }
  if (filtros.idEspecialidad) { cmJoinConds.push("pr.id_especialidad = ?"); cmJoinParams.push(filtros.idEspecialidad); }

  const medWhere = [];
  const medParams = [];
  filtroTexto(["m.nombre", "m.tipo", "m.descripcion"], filtros.q, medWhere, medParams);
  const medCond = medWhere.length ? `WHERE ${medWhere.join(" AND ")}` : "";

  const medFrom = `
    FROM MEDICAMENTOS m
    LEFT JOIN (
      SELECT cm.id_consulta_medicamento, cm.id_medicamento, cm.cantidad, cm.precio_unitario
        FROM CONSULTA_MEDICAMENTOS cm
        INNER JOIN CONSULTAS co ON co.id_consulta = cm.id_consulta
        INNER JOIN CITAS c ON c.id_cita = co.id_cita
        INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
       WHERE ${cmJoinConds.length ? cmJoinConds.join(" AND ") : "1=1"}
    ) cm ON cm.id_medicamento = m.id_medicamento
  `;

  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[medTotales]],
    [[conteoMed]],
    [porTipo],
    [medicamentos]
  ] = await Promise.all([
    pool.execute(
      `SELECT COUNT(*) AS registrados,
              COALESCE(SUM(cantidad), 0) AS stock_total,
              SUM(CASE WHEN COALESCE(cantidad, 0) <= 10 THEN 1 ELSE 0 END) AS stock_bajo
         FROM MEDICAMENTOS`
    ),
    pool.execute(
      `SELECT COUNT(DISTINCT m.id_medicamento) AS total ${medFrom} ${medCond}`,
      [...cmJoinParams, ...medParams]
    ),
    pool.execute(
      `SELECT COALESCE(NULLIF(TRIM(m.tipo), ''), 'Sin tipo') AS tipo,
              COUNT(DISTINCT m.id_medicamento) AS cantidad_medicamentos,
              COALESCE(SUM(cm.cantidad), 0) AS unidades_utilizadas
         ${medFrom} ${medCond}
        GROUP BY COALESCE(NULLIF(TRIM(m.tipo), ''), 'Sin tipo')
        ORDER BY unidades_utilizadas DESC, cantidad_medicamentos DESC`,
      [...cmJoinParams, ...medParams]
    ),
    pool.execute(
      `SELECT m.id_medicamento, m.nombre, COALESCE(m.tipo, '—') AS tipo,
              COALESCE(m.descripcion, '—') AS descripcion,
              COALESCE(m.cantidad, 0) AS existencias,
              m.precio,
              COUNT(cm.id_consulta_medicamento) AS veces_indicado,
              COALESCE(SUM(cm.cantidad), 0) AS unidades_utilizadas,
              COALESCE(SUM(cm.cantidad * cm.precio_unitario), 0) AS valor_consumo
         ${medFrom} ${medCond}
        GROUP BY m.id_medicamento, m.nombre, m.tipo, m.descripcion, m.cantidad, m.precio
        ORDER BY unidades_utilizadas DESC, veces_indicado DESC, m.nombre ASC
        LIMIT ? OFFSET ?`,
      [...cmJoinParams, ...medParams, limite, desplazamiento]
    )
  ]);

  const itemsFormateados = medicamentos.map((m) => ({
    ...m,
    precio: Number(m.precio || 0).toFixed(2),
    veces_indicado: Number(m.veces_indicado || 0),
    unidades_utilizadas: Number(m.unidades_utilizadas || 0),
    valor_consumo: Number(m.valor_consumo || 0).toFixed(2)
  }));

  const resumen = {
    cantidad_medicamentos_registrados: Number(medTotales.registrados || 0),
    unidades_en_stock: Number(medTotales.stock_total || 0),
    medicamentos_stock_bajo: Number(medTotales.stock_bajo || 0),
    total_veces_indicado: itemsFormateados.reduce((acc, m) => acc + Number(m.veces_indicado || 0), 0),
    total_unidades_utilizadas: itemsFormateados.reduce((acc, m) => acc + Number(m.unidades_utilizadas || 0), 0),
    valor_total_consumo: Number(
      itemsFormateados.reduce((acc, m) => acc + Number(m.valor_consumo || 0), 0).toFixed(2)
    ),
    por_tipo: porTipo.map((r) => ({
      tipo: r.tipo,
      cantidad_medicamentos: Number(r.cantidad_medicamentos || 0),
      unidades_utilizadas: Number(r.unidades_utilizadas || 0)
    })),
    medicamentos_mas_utilizados: itemsFormateados
  };

  return respuestaTabla(
    itemsFormateados,
    conteoMed.total,
    { ...filtros, limite },
    [
      ["nombre", "Medicamento"],
      ["tipo", "Tipo"],
      ["descripcion", "Descripción"],
      ["existencias", "Stock actual"],
      ["precio", "Precio (Bs)"],
      ["veces_indicado", "Veces indicado"],
      ["unidades_utilizadas", "Unidades usadas"],
      ["valor_consumo", "Consumo (Bs)"]
    ],
    "Reporte de medicamentos",
    resumen
  );
}

// ============================================================
// E2. REPORTE DE TRATAMIENTOS (individual)
// ============================================================
async function reporteTratamientos(filtros, limiteOverride) {
  const ctWhere = [];
  const ctParams = [];
  if (filtros.desde) { ctWhere.push("co.fecha_consulta >= ?"); ctParams.push(filtros.desde); }
  if (filtros.hasta) { ctWhere.push("co.fecha_consulta <= ?"); ctParams.push(filtros.hasta); }
  if (filtros.idEspecialidad) { ctWhere.push("pr.id_especialidad = ?"); ctParams.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { ctWhere.push("c.id_profesional = ?"); ctParams.push(filtros.idProfesional); }
  filtroTexto(["ct.nombre_tratamiento", "ct.descripcion", "p.nombre", "p.apellido_pa", "pr.nombre", "pr.apellido_pa", "e.nombre"], filtros.q, ctWhere, ctParams);

  const thWhere = [];
  const thParams = [];
  if (filtros.desde) { thWhere.push("t.fecha_inicio >= ?"); thParams.push(filtros.desde); }
  if (filtros.hasta) { thWhere.push("t.fecha_inicio <= ?"); thParams.push(filtros.hasta); }
  if (filtros.idEspecialidad) { thWhere.push("pr.id_especialidad = ?"); thParams.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { thWhere.push("t.id_profesional = ?"); thParams.push(filtros.idProfesional); }
  filtroTexto(["t.nombre_tratamiento", "t.descripcion", "p.nombre", "p.apellido_pa", "pr.nombre", "pr.apellido_pa", "e.nombre"], filtros.q, thWhere, thParams);

  const unionSql = `
    SELECT DATE_FORMAT(co.fecha_consulta, '%Y-%m-%d') AS fecha_consulta,
           ct.nombre_tratamiento,
           COALESCE(ct.descripcion, '—') AS descripcion,
           COALESCE(ct.duracion, '—') AS duracion,
           COALESCE(ct.sesiones, 0) AS sesiones_num,
           COALESCE(CAST(ct.sesiones AS CHAR), '—') AS sesiones,
           ct.costo,
           CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
           CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
           COALESCE(e.nombre, '—') AS especialidad,
           'Consulta médica' AS origen,
           COALESCE(af.estado_atencion, 'Registrado') AS estado
      FROM CONSULTA_TRATAMIENTOS ct
      INNER JOIN CONSULTAS co ON co.id_consulta = ct.id_consulta
      INNER JOIN CITAS c ON c.id_cita = co.id_cita
      INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
      INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
      LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
      LEFT JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
      ${ctWhere.length ? `WHERE ${ctWhere.join(" AND ")}` : ""}
    UNION ALL
    SELECT DATE_FORMAT(t.fecha_inicio, '%Y-%m-%d') AS fecha_consulta,
           t.nombre_tratamiento,
           COALESCE(t.descripcion, '—') AS descripcion,
           COALESCE(CONCAT('Hasta ', DATE_FORMAT(t.fecha_fin, '%Y-%m-%d')), '—') AS duracion,
           0 AS sesiones_num,
           '—' AS sesiones,
           0.00 AS costo,
           CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
           CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
           COALESCE(e.nombre, '—') AS especialidad,
           'Registro histórico' AS origen,
           COALESCE(t.estado, '—') AS estado
      FROM TRATAMIENTOS t
      INNER JOIN PACIENTES p ON p.id_paciente = t.id_paciente
      INNER JOIN PROFESIONALES pr ON pr.id_profesional = t.id_profesional
      LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
      ${thWhere.length ? `WHERE ${thWhere.join(" AND ")}` : ""}
  `;

  const unionParams = [...ctParams, ...thParams];
  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[totalesRow]],
    [porProfesional],
    [porTratamiento],
    [items]
  ] = await Promise.all([
    pool.execute(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN origen = 'Consulta médica' THEN 1 ELSE 0 END) AS en_consulta,
              SUM(CASE WHEN origen = 'Registro histórico' THEN 1 ELSE 0 END) AS historicos,
              COALESCE(SUM(sesiones_num), 0) AS total_sesiones,
              COALESCE(SUM(costo), 0) AS costo_total
         FROM (${unionSql}) tr`,
      unionParams
    ),
    pool.execute(
      `SELECT profesional, especialidad, COUNT(*) AS cantidad, COALESCE(SUM(costo), 0) AS total_costo
         FROM (${unionSql}) tr
        GROUP BY profesional, especialidad
        ORDER BY cantidad DESC, profesional ASC`,
      unionParams
    ),
    pool.execute(
      `SELECT nombre_tratamiento AS etiqueta, COUNT(*) AS cantidad, COALESCE(SUM(costo), 0) AS total_costo
         FROM (${unionSql}) tr
        GROUP BY nombre_tratamiento
        ORDER BY cantidad DESC, etiqueta ASC`,
      unionParams
    ),
    pool.execute(
      `SELECT fecha_consulta, nombre_tratamiento, paciente, profesional, especialidad, duracion, sesiones, costo, origen, estado
         FROM (${unionSql}) tr
        ORDER BY tr.fecha_consulta DESC, tr.nombre_tratamiento ASC
        LIMIT ? OFFSET ?`,
      [...unionParams, limite, desplazamiento]
    )
  ]);

  const resumen = {
    total_tratamientos: Number(totalesRow.total || 0),
    tratamientos_consulta: Number(totalesRow.en_consulta || 0),
    tratamientos_historicos: Number(totalesRow.historicos || 0),
    total_sesiones: Number(totalesRow.total_sesiones || 0),
    costo_total: Number(Number(totalesRow.costo_total || 0).toFixed(2)),
    por_profesional: porProfesional.map((r) => ({
      profesional: r.profesional,
      especialidad: r.especialidad,
      cantidad: Number(r.cantidad || 0),
      total_costo: Number(Number(r.total_costo || 0).toFixed(2))
    })),
    por_tratamiento: porTratamiento.map((r) => ({
      etiqueta: r.etiqueta,
      cantidad: Number(r.cantidad || 0),
      total_costo: Number(Number(r.total_costo || 0).toFixed(2))
    }))
  };

  return respuestaTabla(
    items.map((r) => ({ ...r, costo: Number(r.costo || 0).toFixed(2) })),
    resumen.total_tratamientos,
    { ...filtros, limite },
    [
      ["fecha_consulta", "Fecha"],
      ["nombre_tratamiento", "Tratamiento"],
      ["paciente", "Paciente"],
      ["profesional", "Profesional"],
      ["especialidad", "Especialidad"],
      ["duracion", "Duración"],
      ["sesiones", "Sesiones"],
      ["costo", "Costo (Bs)"],
      ["origen", "Origen"],
      ["estado", "Estado"]
    ],
    "Reporte de tratamientos",
    resumen
  );
}

// ============================================================
// E3. REPORTE DE RECETAS MÉDICAS
// ============================================================
async function reporteRecetas(filtros, limiteOverride) {
  const where = [];
  const params = [];
  if (filtros.desde) { where.push("r.fecha >= ?"); params.push(filtros.desde); }
  if (filtros.hasta) { where.push("r.fecha <= ?"); params.push(filtros.hasta); }
  if (filtros.idEspecialidad) { where.push("pr.id_especialidad = ?"); params.push(filtros.idEspecialidad); }
  if (filtros.idProfesional) { where.push("r.id_profesional = ?"); params.push(filtros.idProfesional); }
  filtroTexto(["p.nombre", "p.apellido_pa", "pr.nombre", "pr.apellido_pa", "r.indicaciones"], filtros.q, where, params);
  const condicion = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const desdeSql = `
    FROM RECETAS r
    INNER JOIN PACIENTES p ON p.id_paciente = r.id_paciente
    INNER JOIN PROFESIONALES pr ON pr.id_profesional = r.id_profesional
    LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
  `;
  const limite = limiteOverride || filtros.limite;
  const desplazamiento = limiteOverride ? 0 : (filtros.pagina - 1) * filtros.limite;

  const [
    [[conteo]],
    [porProfesional],
    [items]
  ] = await Promise.all([
    pool.execute(
      `SELECT COUNT(DISTINCT r.id_receta) AS total,
              SUM(CASE WHEN r.id_consulta IS NOT NULL THEN 1 ELSE 0 END) AS vinculadas_consulta,
              COUNT(DISTINCT r.id_paciente) AS pacientes_unicos,
              COUNT(DISTINCT r.id_profesional) AS profesionales_emisores
         ${desdeSql} ${condicion}`,
      params
    ),
    pool.execute(
      `SELECT CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              COALESCE(e.nombre, 'Sin especialidad') AS especialidad,
              COUNT(DISTINCT r.id_receta) AS cantidad
         ${desdeSql} ${condicion}
        GROUP BY pr.id_profesional, pr.nombre, pr.apellido_pa, pr.apellido_ma, e.nombre
        ORDER BY cantidad DESC, profesional ASC`,
      params
    ),
    pool.execute(
      `SELECT r.id_receta,
              DATE_FORMAT(r.fecha, '%Y-%m-%d') AS fecha,
              r.id_consulta, r.indicaciones,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              COALESCE(e.nombre, '—') AS especialidad
         ${desdeSql} ${condicion}
        ORDER BY r.fecha DESC, r.id_receta DESC
        LIMIT ? OFFSET ?`,
      [...params, limite, desplazamiento]
    )
  ]);

  const resumen = {
    total_recetas: Number(conteo.total || 0),
    vinculadas_consulta: Number(conteo.vinculadas_consulta || 0),
    pacientes_unicos: Number(conteo.pacientes_unicos || 0),
    profesionales_emisores: Number(conteo.profesionales_emisores || 0),
    por_profesional: porProfesional.map((r) => ({
      profesional: r.profesional,
      especialidad: r.especialidad,
      cantidad: Number(r.cantidad || 0)
    }))
  };

  return respuestaTabla(
    items,
    conteo.total,
    { ...filtros, limite },
    [
      ["fecha", "Fecha"],
      ["paciente", "Paciente"],
      ["profesional", "Profesional"],
      ["especialidad", "Especialidad"],
      ["id_consulta", "Consulta"],
      ["indicaciones", "Indicaciones"]
    ],
    "Reporte de recetas médicas",
    resumen
  );
}

// ============================================================
// TARJETAS KPI Y GRÁFICOS ESPECÍFICOS POR TIPO DE REPORTE
// ============================================================
function construirTarjetasPorTipo(tipo, datos) {
  const r = datos.resumen || {};
  const monto = (v) => `${Number(v || 0).toFixed(2)} Bs`;

  switch (tipo) {
    case "general":
      return [
        { etiqueta: "Pacientes registrados", valor: r.pacientes ?? 0 },
        { etiqueta: "Profesionales", valor: r.profesionales ?? 0 },
        { etiqueta: "Consultas médicas", valor: r.consultas ?? 0 },
        { etiqueta: "Citas médicas", valor: r.citas ?? 0 },
        { etiqueta: "Ingresos recaudados", valor: monto(r.ingresos) },
        { etiqueta: "Pagos registrados", valor: r.cantidad_pagos ?? 0 }
      ];
    case "pacientes":
      return [
        { etiqueta: "Total pacientes", valor: r.total_pacientes_registrados ?? 0 },
        { etiqueta: "En el período", valor: r.pacientes_en_periodo ?? 0 },
        { etiqueta: "Con fecha de registro", valor: r.pacientes_con_fecha_registro ?? 0 },
        { etiqueta: "Históricos sin fecha", valor: r.pacientes_historicos_sin_fecha ?? 0 }
      ];
    case "consultas":
      return [
        { etiqueta: "Total consultas", valor: r.total_consultas ?? 0 },
        { etiqueta: "Profesionales activos", valor: (r.por_profesional || []).length },
        { etiqueta: "Especialidades", valor: (r.por_especialidad || []).length },
        { etiqueta: "Meses con actividad", valor: (r.por_mes || []).length }
      ];
    case "citas":
      return [
        { etiqueta: "Total citas", valor: r.total_citas ?? 0 },
        { etiqueta: "Citas atendidas", valor: r.citas_atendidas ?? 0 },
        { etiqueta: "Citas pendientes", valor: r.citas_pendientes ?? 0 },
        { etiqueta: "Citas confirmadas", valor: r.citas_confirmadas ?? 0 },
        { etiqueta: "Citas canceladas", valor: r.citas_canceladas ?? 0 }
      ];
    case "pagos":
      return [
        { etiqueta: "Ingresos recaudados", valor: monto(r.total_ingresos) },
        { etiqueta: "Pagos registrados", valor: r.cantidad_pagos ?? 0 },
        { etiqueta: "Pagos efectivos", valor: r.pagos_efectivos ?? 0 },
        { etiqueta: "Saldo pendiente", valor: monto(r.monto_pendiente) }
      ];
    case "medicamentos":
      return [
        { etiqueta: "Medicamentos registrados", valor: r.cantidad_medicamentos_registrados ?? 0 },
        { etiqueta: "Stock total (uds.)", valor: r.unidades_en_stock ?? 0 },
        { etiqueta: "Stock bajo (<=10)", valor: r.medicamentos_stock_bajo ?? 0 },
        { etiqueta: "Veces indicados", valor: r.total_veces_indicado ?? 0 },
        { etiqueta: "Unidades utilizadas", valor: r.total_unidades_utilizadas ?? 0 },
        { etiqueta: "Consumo valorizado", valor: monto(r.valor_total_consumo) }
      ];
    case "tratamientos":
      return [
        { etiqueta: "Total tratamientos", valor: r.total_tratamientos ?? 0 },
        { etiqueta: "De consultas", valor: r.tratamientos_consulta ?? 0 },
        { etiqueta: "Históricos", valor: r.tratamientos_historicos ?? 0 },
        { etiqueta: "Sesiones totales", valor: r.total_sesiones ?? 0 },
        { etiqueta: "Costo total", valor: monto(r.costo_total) }
      ];
    case "medicamentos_tratamientos":
      return [
        { etiqueta: "Medicamentos registrados", valor: r.cantidad_medicamentos_registrados ?? 0 },
        { etiqueta: "Stock total (uds.)", valor: r.unidades_en_stock ?? 0 },
        { etiqueta: "Unidades utilizadas", valor: r.total_unidades_utilizadas ?? 0 },
        { etiqueta: "Tratamientos realizados", valor: r.total_tratamientos_realizados ?? 0 },
        { etiqueta: "Recetas médicas", valor: r.total_recetas_medicas ?? 0 }
      ];
    case "recetas":
      return [
        { etiqueta: "Total recetas", valor: r.total_recetas ?? 0 },
        { etiqueta: "Vinculadas a consulta", valor: r.vinculadas_consulta ?? 0 },
        { etiqueta: "Pacientes con receta", valor: r.pacientes_unicos ?? 0 },
        { etiqueta: "Profesionales emisores", valor: r.profesionales_emisores ?? 0 }
      ];
    case "profesionales":
      return [
        { etiqueta: "Profesionales", valor: r.total_profesionales ?? 0 },
        { etiqueta: "Cuentas activas", valor: r.cuentas_activas ?? 0 },
        { etiqueta: "Consultas realizadas", valor: r.total_consultas ?? 0 }
      ];
    default:
      return [{ etiqueta: "Registros encontrados", valor: datos.paginacion?.total ?? 0 }];
  }
}

function construirGraficosPorTipo(tipo, datosGraficos, resumen = {}) {
  if (tipo === "general") {
    return [
      {
        clave: "consultasPorEspecialidad",
        titulo: "Porcentaje de consultas por especialidad",
        tipoGrafico: "pie",
        etiquetaSerie: "Consultas",
        moneda: false,
        filas: datosGraficos.consultasPorEspecialidad || []
      },
      {
        clave: "consultasPorMes",
        titulo: "Cantidad de consultas por mes",
        tipoGrafico: "bar",
        etiquetaSerie: "Consultas realizadas",
        moneda: false,
        colorUnico: true,
        filas: datosGraficos.consultasPorMes || []
      },
      {
        clave: "ingresosMensuales",
        titulo: "Ingresos mensuales (Bs)",
        tipoGrafico: "bar",
        etiquetaSerie: "Ingresos recaudados (Bs)",
        moneda: true,
        colorUnico: true,
        filas: (datosGraficos.ingresosMensuales || []).map((x) => ({ etiqueta: x.etiqueta, cantidad: x.total }))
      },
      {
        clave: "estadosCitas",
        titulo: "Distribución de estados de las citas",
        tipoGrafico: "pie",
        etiquetaSerie: "Citas",
        moneda: false,
        filas: datosGraficos.estadosCitas || []
      },
      {
        clave: "evolucionPacientes",
        titulo: "Evolución de pacientes registrados",
        tipoGrafico: "line",
        etiquetaSerie: "Pacientes registrados por mes",
        moneda: false,
        filas: datosGraficos.evolucionPacientes || []
      },
      {
        clave: "consultasPorProfesional",
        titulo: "Consultas realizadas por profesional",
        tipoGrafico: "bar",
        etiquetaSerie: "Consultas realizadas",
        moneda: false,
        filas: datosGraficos.consultasPorProfesional || []
      }
    ];
  }

  if (tipo === "pacientes") {
    return [
      {
        clave: "evolucionPacientes",
        titulo: "Evolución de pacientes registrados por mes",
        tipoGrafico: "line",
        etiquetaSerie: "Pacientes registrados",
        moneda: false,
        filas: (resumen.por_mes || []).map((r) => ({ etiqueta: r.etiqueta, cantidad: r.cantidad }))
      },
      {
        clave: "pacientesPorSexo",
        titulo: "Distribución de pacientes por sexo",
        tipoGrafico: "pie",
        etiquetaSerie: "Pacientes",
        moneda: false,
        filas: (resumen.por_sexo || []).map((r) => ({ etiqueta: r.sexo, cantidad: r.cantidad }))
      }
    ];
  }

  if (tipo === "consultas") {
    return [
      {
        clave: "consultasPorEspecialidad",
        titulo: "Porcentaje de consultas por especialidad",
        tipoGrafico: "pie",
        etiquetaSerie: "Consultas",
        moneda: false,
        filas: (resumen.por_especialidad || []).map((r) => ({ etiqueta: r.especialidad, cantidad: r.cantidad }))
      },
      {
        clave: "consultasPorMes",
        titulo: "Cantidad de consultas por mes",
        tipoGrafico: "bar",
        etiquetaSerie: "Consultas realizadas",
        moneda: false,
        colorUnico: true,
        filas: (resumen.por_mes || []).map((r) => ({ etiqueta: r.etiqueta, cantidad: r.cantidad }))
      },
      {
        clave: "consultasPorProfesional",
        titulo: "Consultas realizadas por profesional",
        tipoGrafico: "bar",
        etiquetaSerie: "Consultas realizadas",
        moneda: false,
        filas: (resumen.por_profesional || []).map((r) => ({ etiqueta: r.profesional, cantidad: r.cantidad }))
      }
    ];
  }

  if (tipo === "citas") {
    return [
      {
        clave: "estadosCitas",
        titulo: "Distribución de estados de las citas",
        tipoGrafico: "pie",
        etiquetaSerie: "Citas",
        moneda: false,
        filas: (resumen.por_estado || []).map((r) => ({ etiqueta: r.estado, cantidad: r.cantidad }))
      },
      {
        clave: "citasPorProfesional",
        titulo: "Citas registradas por profesional",
        tipoGrafico: "bar",
        etiquetaSerie: "Total de citas",
        moneda: false,
        filas: (resumen.por_profesional || []).map((r) => ({ etiqueta: r.profesional, cantidad: r.total }))
      }
    ];
  }

  if (tipo === "pagos") {
    return [
      {
        clave: "ingresosMensuales",
        titulo: "Ingresos mensuales (Bs)",
        tipoGrafico: "bar",
        etiquetaSerie: "Ingresos recaudados (Bs)",
        moneda: true,
        colorUnico: true,
        filas: (resumen.ingresos_por_mes || []).map((r) => ({ etiqueta: r.etiqueta, cantidad: r.total }))
      },
      {
        clave: "ingresosPorServicio",
        titulo: "Ingresos por servicio (Bs)",
        tipoGrafico: "bar",
        etiquetaSerie: "Ingresos (Bs)",
        moneda: true,
        filas: (resumen.pagos_por_servicio || []).slice(0, 8).map((r) => ({ etiqueta: r.servicio, cantidad: r.total }))
      },
      {
        clave: "ingresosPorProfesional",
        titulo: "Ingresos por profesional (Bs)",
        tipoGrafico: "bar",
        etiquetaSerie: "Ingresos (Bs)",
        moneda: true,
        filas: (resumen.pagos_por_profesional || []).slice(0, 8).map((r) => ({ etiqueta: r.profesional, cantidad: r.total }))
      }
    ];
  }

  if (tipo === "medicamentos" || tipo === "medicamentos_tratamientos") {
    const meds = (resumen.medicamentos_mas_utilizados || [])
      .filter((m) => Number(m.unidades_utilizadas || 0) > 0)
      .slice(0, 10)
      .map((m) => ({ etiqueta: m.nombre, cantidad: Number(m.unidades_utilizadas || 0) }));
    const salida = [
      {
        clave: "medicamentosMasUtilizados",
        titulo: "Medicamentos más utilizados (unidades)",
        tipoGrafico: "bar",
        etiquetaSerie: "Unidades utilizadas",
        moneda: false,
        filas: meds
      }
    ];
    if (tipo === "medicamentos") {
      salida.push({
        clave: "stockPorTipo",
        titulo: "Medicamentos registrados por tipo",
        tipoGrafico: "pie",
        etiquetaSerie: "Medicamentos",
        moneda: false,
        filas: (resumen.por_tipo || []).map((t) => ({ etiqueta: t.tipo, cantidad: t.cantidad_medicamentos }))
      });
    }
    return salida;
  }

  if (tipo === "tratamientos") {
    return [
      {
        clave: "tratamientosFrecuentes",
        titulo: "Tratamientos más realizados",
        tipoGrafico: "bar",
        etiquetaSerie: "Tratamientos",
        moneda: false,
        filas: (resumen.por_tratamiento || []).slice(0, 10)
      },
      {
        clave: "tratamientosPorProfesional",
        titulo: "Tratamientos por profesional",
        tipoGrafico: "bar",
        etiquetaSerie: "Tratamientos",
        moneda: false,
        filas: (resumen.por_profesional || []).map((r) => ({ etiqueta: r.profesional, cantidad: r.cantidad }))
      }
    ];
  }

  if (tipo === "recetas") {
    return [
      {
        clave: "recetasPorProfesional",
        titulo: "Recetas médicas emitidas por profesional",
        tipoGrafico: "bar",
        etiquetaSerie: "Recetas emitidas",
        moneda: false,
        filas: (resumen.por_profesional || []).map((r) => ({ etiqueta: r.profesional, cantidad: r.cantidad }))
      }
    ];
  }

  if (tipo === "profesionales") {
    return [
      {
        clave: "consultasPorProfesional",
        titulo: "Consultas realizadas por profesional",
        tipoGrafico: "bar",
        etiquetaSerie: "Consultas realizadas",
        moneda: false,
        filas: (resumen.por_profesional || []).map((r) => ({ etiqueta: r.etiqueta, cantidad: r.cantidad }))
      }
    ];
  }

  return [];
}

const GENERADORES = {
  general: reporteGeneral,
  pacientes: reportePacientes,
  consultas: reporteConsultas,
  citas: reporteCitas,
  pagos: reportePagos,
  medicamentos: reporteMedicamentos,
  tratamientos: reporteTratamientos,
  medicamentos_tratamientos: reporteMedicamentosYTratamientos,
  recetas: reporteRecetas,
  profesionales: reporteProfesionales
};

async function obtenerDatosReporte(tipo, filtros, limiteOverride) {
  if (typeof tipo !== "string" || !Object.prototype.hasOwnProperty.call(GENERADORES, tipo)) {
    throw errorHttp("El tipo de reporte solicitado no es válido.", 404);
  }
  const generador = GENERADORES[tipo];
  return generador(filtros, limiteOverride);
}

module.exports = {
  LIMITE_EXPORTACION,
  GENERADORES,
  construirContextoFiltros,
  obtenerOpcionesFiltros,
  obtenerDatosGraficos,
  obtenerResumenGeneral,
  obtenerDatosReporte,
  construirTarjetasPorTipo,
  construirGraficosPorTipo,
  formatearMes,
  formatearFechaCorta
};
