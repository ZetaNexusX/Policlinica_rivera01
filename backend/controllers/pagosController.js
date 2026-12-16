const PDFDocument = require("pdfkit");
const pool = require("../config/db");
const { errorHttp, enteroPositivo } = require("./clinicaController");
const {
  esAdministrador,
  bloquearCobroProfesional,
  obtenerIdProfesionalPropio,
  asegurarPacienteDeProfesional
} = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

const LIMITE_PREDETERMINADO = 10;
const LIMITE_MAXIMO = 50;
const ESTADOS_PAGO = new Map([
  ["pagado", "Pagado"],
  ["completado", "Pagado"],
  ["pendiente", "Pendiente"],
  ["parcial", "Parcialmente pagado"],
  ["parcialmente pagado", "Parcialmente pagado"],
  ["anulado", "Anulado"]
]);

function esObjeto(valor) {
  return valor && !Array.isArray(valor) && typeof valor === "object";
}

function validarCampos(datos, permitidos) {
  if (!esObjeto(datos)) throw errorHttp("Envíe los datos en formato JSON.", 400);
  const invalidos = Object.keys(datos).filter((campo) => !permitidos.includes(campo));
  if (invalidos.length) throw errorHttp(`Campo no permitido: ${invalidos.join(", ")}.`, 400);
}

function texto(valor, etiqueta, { requerido = false, maximo = 180 } = {}) {
  if (valor === undefined || valor === null) {
    if (requerido) throw errorHttp(`Complete el campo obligatorio: ${etiqueta}.`, 400);
    return null;
  }
  if (typeof valor !== "string") throw errorHttp(`El campo ${etiqueta} no es válido.`, 400);
  const limpio = valor.trim();
  if (requerido && !limpio) throw errorHttp(`Complete el campo obligatorio: ${etiqueta}.`, 400);
  if (!limpio) return null;
  if (limpio.length > maximo) throw errorHttp(`El campo ${etiqueta} supera el límite permitido.`, 400);
  return limpio;
}

function fechaValida(valor, etiqueta, requerido = false) {
  if (valor === undefined || valor === null || valor === "") {
    if (requerido) throw errorHttp(`Complete la fecha de ${etiqueta}.`, 400);
    return null;
  }
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    throw errorHttp(`La fecha de ${etiqueta} no es válida.`, 400);
  }
  return valor;
}

function montoValido(valor, { permitirCero = false } = {}) {
  const numero = typeof valor === "string" && valor.trim() === "" ? NaN : Number(valor);
  if (!Number.isFinite(numero) || numero < 0 || (!permitirCero && numero <= 0) || numero > 99999999.99) {
    throw errorHttp(
      permitirCero
        ? "El importe debe ser un número mayor o igual a cero."
        : "El importe debe ser un número mayor que cero.",
      400
    );
  }
  return Number(numero.toFixed(2));
}

function estadoValido(valor) {
  if (valor === undefined || valor === null || String(valor).trim() === "") return null;
  const normalizado = ESTADOS_PAGO.get(String(valor).trim().toLowerCase());
  if (!normalizado) {
    throw errorHttp("El estado del pago debe ser Pagado, Completado, Pendiente, Parcial o Anulado.", 400);
  }
  return normalizado;
}

async function metodoValido(valor, conexion = pool) {
  const limpio = texto(valor, "método de pago", { requerido: true, maximo: 40 });
  const [filas] = await conexion.execute(
    "SELECT nombre FROM METODOS_PAGO WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(?)) AND LOWER(COALESCE(estado, 'activo')) = 'activo' LIMIT 1",
    [limpio]
  );
  if (!filas.length) {
    throw errorHttp("Seleccione un método de pago activo configurado por Administración.", 400);
  }
  return filas[0].nombre;
}

function generarNumeroComprobante(idPago) {
  const ahora = new Date();
  const y = ahora.getFullYear();
  const m = String(ahora.getMonth() + 1).padStart(2, "0");
  const d = String(ahora.getDate()).padStart(2, "0");
  return `CMP-${y}${m}${d}-${String(idPago).padStart(6, "0")}`;
}

function estadoCuenta(total, pagado) {
  const pendiente = Math.max(0, Number(total) - Number(pagado));
  if (pendiente < 0.005) return "Pagado";
  if (Number(pagado) > 0) return "Parcialmente pagado";
  return "Pendiente";
}

async function recalcularCuentaAtencion(idConsulta, conexion) {
  const [[cuenta]] = await conexion.execute(
    "SELECT total FROM CUENTAS_ATENCION WHERE id_consulta = ? LIMIT 1 FOR UPDATE",
    [idConsulta]
  );
  if (!cuenta) return null;

  const [[suma]] = await conexion.execute(
    `SELECT COALESCE(SUM(CASE WHEN LOWER(COALESCE(estado, '')) IN ('anulado', 'cancelado', 'pendiente') THEN 0 ELSE monto END), 0) AS pagado
       FROM PAGOS
      WHERE id_consulta = ?`,
    [idConsulta]
  );
  const total = Number(cuenta.total || 0);
  const pagado = Number(Number(suma.pagado || 0).toFixed(2));
  const estado = estadoCuenta(total, pagado);
  const etapaPago = estado === "Pagado" ? "COMPLETADA" : (pagado > 0 ? "EN_PROCESO" : "PENDIENTE");
  const estadoAtencion = estado === "Pagado" ? "PAGADA" : "FINALIZADA";

  await conexion.execute(
    "UPDATE CUENTAS_ATENCION SET monto_pagado = ?, estado = ? WHERE id_consulta = ?",
    [pagado, estado, idConsulta]
  );
  await conexion.execute(
    "UPDATE ATENCION_FLUJOS SET etapa_pago = ?, estado_atencion = ? WHERE id_consulta = ?",
    [etapaPago, estadoAtencion, idConsulta]
  );
  return { total, monto_pagado: pagado, pendiente: Math.max(0, Number((total - pagado).toFixed(2))), estado };
}

async function listarPagos(req, res, next) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const verTodo = req.query.verTodo === "1" || req.query.verTodo === "true";
    const idPaciente = req.query.id_paciente ? enteroPositivo(req.query.id_paciente) : null;
    if (req.query.id_paciente && !idPaciente) throw errorHttp("El paciente indicado no es válido.", 400);

    const pagina = enteroPositivo(req.query.page) || 1;
    const limite = Math.min(enteroPositivo(req.query.limit) || LIMITE_PREDETERMINADO, LIMITE_MAXIMO);
    if (!q && !verTodo && !idPaciente) {
      return res.json({ items: [], paginacion: { page: pagina, limit: limite, total: 0, totalPages: 1 } });
    }

    const filtros = [];
    const parametros = [];
    const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar pagos de otro profesional.", 403);
      }
      if (idPaciente) {
        await asegurarPacienteDeProfesional(idPaciente, idProfPropio, pool);
      }
      filtros.push("COALESCE(c.id_profesional, co_c.id_profesional) = ?");
      parametros.push(idProfPropio);
      filtros.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = pa.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfPropio);
    }
    if (idPaciente) {
      filtros.push("pa.id_paciente = ?");
      parametros.push(idPaciente);
    }
    if (q) {
      const patron = `%${q}%`;
      filtros.push(`(
        p.nombre LIKE ? OR p.apellido_pa LIKE ? OR p.apellido_ma LIKE ? OR p.ci LIKE ? OR
        s.nombre_servicio LIKE ? OR pa.concepto LIKE ? OR pa.metodo_pago LIKE ? OR
        pa.estado LIKE ? OR CAST(pa.fecha_pago AS CHAR) LIKE ?
      )`);
      parametros.push(...Array(9).fill(patron));
    }

    const donde = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";
    const desde = `FROM PAGOS pa
      INNER JOIN PACIENTES p ON p.id_paciente = pa.id_paciente
      LEFT JOIN CITAS c ON c.id_cita = pa.id_cita
      LEFT JOIN CONSULTAS co ON co.id_consulta = pa.id_consulta
      LEFT JOIN CITAS co_c ON co_c.id_cita = co.id_cita
      LEFT JOIN PROFESIONALES pr ON pr.id_profesional = COALESCE(c.id_profesional, co_c.id_profesional)
      LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
      LEFT JOIN SERVICIOS s ON s.id_servicio = COALESCE(pa.id_servicio, c.id_servicio, co_c.id_servicio)
      LEFT JOIN USUARIOS uc ON uc.id_usuario = pa.id_usuario_cobra`;

    const [[conteo]] = await pool.execute(`SELECT COUNT(DISTINCT pa.id_pago) AS total ${desde} ${donde}`, parametros);
    const total = Number(conteo.total);
    const [items] = await pool.execute(
      `SELECT pa.id_pago, pa.fecha_pago, pa.fecha_hora_pago, pa.monto, pa.metodo_pago, pa.estado,
              pa.id_paciente, pa.id_cita, pa.id_consulta,
              pa.numero_comprobante, pa.importe_original, pa.monto_recibido, pa.saldo_pendiente_despues,
              pa.motivo_anulacion, pa.fecha_anulacion,
              COALESCE(pa.id_servicio, c.id_servicio, co_c.id_servicio) AS id_servicio,
              COALESCE(NULLIF(pa.concepto, ''), s.nombre_servicio, 'Pago de servicio médico') AS concepto,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              COALESCE(s.nombre_servicio, '—') AS servicio,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad,
              uc.nombre_completo AS cajero,
              c.fecha AS fecha_cita, c.hora AS hora_cita, co.fecha_consulta
         ${desde} ${donde}
        ORDER BY pa.fecha_pago DESC, pa.id_pago DESC
        LIMIT ? OFFSET ?`,
      [...parametros, limite, (pagina - 1) * limite]
    );

    return res.json({
      items,
      paginacion: {
        page: pagina,
        limit: limite,
        total,
        totalPages: Math.max(1, Math.ceil(total / limite))
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function obtenerPago(req, res, next) {
  try {
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    const [filas] = await pool.execute(
      `SELECT pa.id_pago, pa.fecha_pago, pa.fecha_hora_pago, pa.monto, pa.metodo_pago, pa.estado,
              pa.id_paciente, pa.id_cita, pa.id_consulta,
              pa.numero_comprobante, pa.importe_original, pa.monto_recibido, pa.saldo_pendiente_despues,
              pa.motivo_anulacion, pa.fecha_anulacion,
              COALESCE(c.id_profesional, co_c.id_profesional) AS id_profesional,
              COALESCE(pa.id_servicio, c.id_servicio, co_c.id_servicio) AS id_servicio,
              COALESCE(NULLIF(pa.concepto, ''), s.nombre_servicio, 'Pago de servicio médico') AS concepto,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              p.ci AS paciente_ci,
              COALESCE(s.nombre_servicio, '—') AS servicio,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad,
              uc.nombre_completo AS cajero,
              c.fecha AS fecha_cita, c.hora AS hora_cita, co.fecha_consulta
         FROM PAGOS pa
         INNER JOIN PACIENTES p ON p.id_paciente = pa.id_paciente
         LEFT JOIN CITAS c ON c.id_cita = pa.id_cita
         LEFT JOIN CONSULTAS co ON co.id_consulta = pa.id_consulta
         LEFT JOIN CITAS co_c ON co_c.id_cita = co.id_cita
         LEFT JOIN PROFESIONALES pr ON pr.id_profesional = COALESCE(c.id_profesional, co_c.id_profesional)
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
         LEFT JOIN SERVICIOS s ON s.id_servicio = COALESCE(pa.id_servicio, c.id_servicio, co_c.id_servicio)
         LEFT JOIN USUARIOS uc ON uc.id_usuario = pa.id_usuario_cobra
        WHERE pa.id_pago = ? LIMIT 1`,
      [id]
    );
    if (!filas.length) throw errorHttp("No se encontró el pago solicitado.", 404);
    const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
    if (idProfPropio) {
      if (Number(filas[0].id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar pagos de otro profesional.", 403);
      }
      await asegurarPacienteDeProfesional(filas[0].id_paciente, idProfPropio, pool);
    }
    return res.json({ item: filas[0] });
  } catch (error) {
    return next(error);
  }
}

async function pendientesPaciente(req, res, next) {
  try {
    const idPaciente = enteroPositivo(req.params.id);
    if (!idPaciente) throw errorHttp("Identificador de paciente inválido.", 400);
    const [[paciente]] = await pool.execute("SELECT id_paciente FROM PACIENTES WHERE id_paciente = ? LIMIT 1", [idPaciente]);
    if (!paciente) throw errorHttp("No se encontró el paciente seleccionado.", 404);

    const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
    if (idProfPropio) {
      await asegurarPacienteDeProfesional(idPaciente, idProfPropio, pool);
    }
    const filtroProf = idProfPropio ? " AND c.id_profesional = ?" : "";
    const paramsAt = idProfPropio ? [idPaciente, idProfPropio] : [idPaciente];

    const [atenciones] = await pool.execute(
      `SELECT co.id_consulta, co.fecha_consulta, co.motivo, co.diagnostico,
              c.id_cita, c.id_servicio, s.nombre_servicio AS servicio,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              COALESCE(ca.costo_consulta, s.precio, 0) AS costo_consulta,
              COALESCE(ca.costo_medicamentos, 0) AS costo_medicamentos,
              COALESCE(ca.costo_tratamientos, 0) AS costo_tratamientos,
              COALESCE(ca.total, s.precio, 0) AS total,
              COALESCE(ca.monto_pagado, 0) AS monto_pagado,
              GREATEST(0, COALESCE(ca.total, s.precio, 0) - COALESCE(ca.monto_pagado, 0)) AS pendiente,
              COALESCE(ca.estado, 'Pendiente') AS estado
         FROM CONSULTAS co
         INNER JOIN CITAS c ON c.id_cita = co.id_cita
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
         LEFT JOIN CUENTAS_ATENCION ca ON ca.id_consulta = co.id_consulta
        WHERE c.id_paciente = ?${filtroProf}
          AND GREATEST(0, COALESCE(ca.total, s.precio, 0) - COALESCE(ca.monto_pagado, 0)) > 0.004
        ORDER BY co.fecha_consulta DESC, co.id_consulta DESC`,
      paramsAt
    );

    const [citas] = await pool.execute(
      `SELECT c.id_cita, c.id_servicio, c.fecha, c.hora, c.estado,
              s.nombre_servicio AS servicio, COALESCE(s.precio, 0) AS precio,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional
         FROM CITAS c
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
        WHERE c.id_paciente = ?${filtroProf}
          AND LOWER(COALESCE(c.estado, '')) <> 'cancelada'
          AND NOT EXISTS (SELECT 1 FROM CONSULTAS co WHERE co.id_cita = c.id_cita)
          AND NOT EXISTS (
            SELECT 1 FROM PAGOS pa
             WHERE pa.id_cita = c.id_cita
               AND LOWER(COALESCE(pa.estado, '')) IN ('pagado', 'completado')
          )
        ORDER BY c.fecha DESC, c.hora DESC, c.id_cita DESC`,
      paramsAt
    );

    return res.json({ atenciones, citas });
  } catch (error) {
    return next(error);
  }
}

/**
 * Lista todas las cuentas de atención (pendientes, parciales o filtradas) con su
 * detalle económico (servicio, tratamientos, medicamentos) sin exponer notas clínicas.
 */
async function listarCuentasPendientes(req, res, next) {
  try {
    const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const estadoFiltro = String(req.query.estado || "pendientes").trim().toLowerCase();
    const pagina = enteroPositivo(req.query.page) || 1;
    const limite = Math.min(enteroPositivo(req.query.limit) || 20, LIMITE_MAXIMO);

    const filtros = ["af.etapa_indicaciones = 'COMPLETADA'"];
    const params = [];

    if (idProfPropio) {
      if (req.query.id_profesional && Number(req.query.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar cuentas de otro profesional.", 403);
      }
      filtros.push("c.id_profesional = ?");
      params.push(idProfPropio);
    }

    if (estadoFiltro === "pendientes") {
      filtros.push("(LOWER(COALESCE(ca.estado, 'pendiente')) IN ('pendiente', 'parcial', 'parcialmente pagado') OR GREATEST(0, COALESCE(ca.total, 0) - COALESCE(ca.monto_pagado, 0)) > 0.004)");
    } else if (estadoFiltro === "pagadas") {
      filtros.push("LOWER(COALESCE(ca.estado, '')) IN ('pagado', 'completado') AND GREATEST(0, COALESCE(ca.total, 0) - COALESCE(ca.monto_pagado, 0)) < 0.005");
    }

    if (q) {
      const patron = `%${q}%`;
      filtros.push("(p.nombre LIKE ? OR p.apellido_pa LIKE ? OR p.apellido_ma LIKE ? OR p.ci LIKE ? OR pr.nombre LIKE ? OR pr.apellido_pa LIKE ? OR s.nombre_servicio LIKE ? OR e.nombre LIKE ?)");
      params.push(...Array(8).fill(patron));
    }

    const donde = `WHERE ${filtros.join(" AND ")}`;
    const desde = `FROM CUENTAS_ATENCION ca
      INNER JOIN CONSULTAS co ON co.id_consulta = ca.id_consulta
      INNER JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
      INNER JOIN CITAS c ON c.id_cita = co.id_cita
      INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
      INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
      LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
      LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
      LEFT JOIN USUARIOS ug ON ug.id_usuario = ca.id_usuario_genera`;

    const [[conteo]] = await pool.execute(`SELECT COUNT(*) AS total ${desde} ${donde}`, params);
    const total = Number(conteo.total || 0);
    const [cuentas] = await pool.execute(
      `SELECT ca.id_consulta, co.fecha_consulta, c.id_cita, c.id_paciente, c.id_profesional, c.id_servicio,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente, p.ci AS paciente_ci,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad, COALESCE(s.nombre_servicio, 'Atención médica') AS servicio,
              ca.costo_consulta, ca.costo_medicamentos, ca.costo_tratamientos,
              ca.total, ca.monto_pagado,
              GREATEST(0, ca.total - ca.monto_pagado) AS saldo_pendiente,
              ca.estado, ca.fecha_generacion, ca.observacion_importe,
              ug.nombre_completo AS generado_por
         ${desde} ${donde}
        ORDER BY CASE WHEN GREATEST(0, ca.total - ca.monto_pagado) > 0.004 OR LOWER(ca.estado) = 'pendiente' THEN 0 ELSE 1 END,
                 co.fecha_consulta DESC, ca.id_consulta DESC
        LIMIT ? OFFSET ?`,
      [...params, limite, (pagina - 1) * limite]
    );

    const ids = cuentas.map((r) => r.id_consulta);
    const medsPorCta = new Map();
    const tratsPorCta = new Map();
    if (ids.length) {
      const marcas = ids.map(() => "?").join(", ");
      const [[meds], [trats]] = await Promise.all([
        pool.execute(
          `SELECT cm.id_consulta, m.nombre AS medicamento, cm.cantidad, cm.precio_unitario,
                  ROUND(cm.cantidad * cm.precio_unitario, 2) AS subtotal
             FROM CONSULTA_MEDICAMENTOS cm
             INNER JOIN MEDICAMENTOS m ON m.id_medicamento = cm.id_medicamento
            WHERE cm.id_consulta IN (${marcas})
            ORDER BY cm.id_consulta_medicamento`,
          ids
        ),
        pool.execute(
          `SELECT id_consulta, nombre_tratamiento, COALESCE(sesiones, 1) AS sesiones, costo
             FROM CONSULTA_TRATAMIENTOS
            WHERE id_consulta IN (${marcas})
            ORDER BY id_consulta_tratamiento`,
          ids
        )
      ]);
      meds.forEach((m) => {
        if (!medsPorCta.has(m.id_consulta)) medsPorCta.set(m.id_consulta, []);
        medsPorCta.get(m.id_consulta).push(m);
      });
      trats.forEach((t) => {
        if (!tratsPorCta.has(t.id_consulta)) tratsPorCta.set(t.id_consulta, []);
        tratsPorCta.get(t.id_consulta).push(t);
      });
    }

    const items = cuentas.map((c) => ({
      ...c,
      tratamientos: tratsPorCta.get(c.id_consulta) || [],
      medicamentos: medsPorCta.get(c.id_consulta) || []
    }));

    return res.json({
      items,
      paginacion: {
        page: pagina,
        limit: limite,
        total,
        totalPages: Math.max(1, Math.ceil(total / limite))
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function crearPago(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    bloquearCobroProfesional(req.usuario);
    validarCampos(req.body, [
      "id_paciente", "id_servicio", "id_cita", "id_consulta",
      "concepto", "monto", "metodo_pago", "fecha_pago", "estado"
    ]);
    const idPaciente = enteroPositivo(req.body.id_paciente);
    if (!idPaciente) throw errorHttp("Seleccione un paciente válido.", 400);

    const tieneServicio = req.body.id_servicio !== undefined && req.body.id_servicio !== null && String(req.body.id_servicio).trim() !== "";
    let idServicio = tieneServicio ? enteroPositivo(req.body.id_servicio) : null;
    if (tieneServicio && !idServicio) throw errorHttp("El servicio seleccionado no es válido.", 400);

    const tieneCita = req.body.id_cita !== undefined && req.body.id_cita !== null && String(req.body.id_cita).trim() !== "";
    let idCita = tieneCita ? enteroPositivo(req.body.id_cita) : null;
    if (tieneCita && !idCita) throw errorHttp("La cita seleccionada no es válida.", 400);

    const tieneConsulta = req.body.id_consulta !== undefined && req.body.id_consulta !== null && String(req.body.id_consulta).trim() !== "";
    let idConsulta = tieneConsulta ? enteroPositivo(req.body.id_consulta) : null;
    if (tieneConsulta && !idConsulta) throw errorHttp("La consulta seleccionada no es válida.", 400);

    const fechaPago = fechaValida(req.body.fecha_pago, "pago", true);
    const conceptoBody = texto(req.body.concepto, "concepto", { maximo: 180 });
    const estadoSolicitado = estadoValido(req.body.estado);

    await conexion.beginTransaction();
    const metodo = await metodoValido(req.body.metodo_pago, conexion);
    const [[paciente]] = await conexion.execute("SELECT id_paciente FROM PACIENTES WHERE id_paciente = ? LIMIT 1", [idPaciente]);
    if (!paciente) throw errorHttp("El paciente seleccionado no existe.", 400);

    if (idCita && !idConsulta) {
      const [[consultaCita]] = await conexion.execute(
        "SELECT id_consulta FROM CONSULTAS WHERE id_cita = ? LIMIT 1",
        [idCita]
      );
      if (consultaCita) idConsulta = consultaCita.id_consulta;
    }

    let nombreServicio = null;
    let estadoFinal = estadoSolicitado || "Pagado";
    let monto;
    let importeOriginal = null;
    let saldoPendienteDespues = 0;

    if (idConsulta) {
      const [[atencion]] = await conexion.execute(
        `SELECT co.id_consulta, co.id_cita, c.id_paciente, c.id_profesional, c.id_servicio,
                s.nombre_servicio, COALESCE(ca.total, s.precio, 0) AS total,
                COALESCE(ca.monto_pagado, 0) AS monto_pagado,
                ca.estado AS estado_cuenta,
                ca.id_consulta AS tiene_cuenta
           FROM CONSULTAS co
           INNER JOIN CITAS c ON c.id_cita = co.id_cita
           LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
           LEFT JOIN CUENTAS_ATENCION ca ON ca.id_consulta = co.id_consulta
          WHERE co.id_consulta = ? LIMIT 1 FOR UPDATE`,
        [idConsulta]
      );
      if (!atencion) throw errorHttp("La consulta médica seleccionada no existe.", 400);
      if (Number(atencion.id_paciente) !== idPaciente) {
        throw errorHttp("La consulta médica seleccionada no pertenece al paciente indicado.", 400);
      }
      idCita = atencion.id_cita;
      if (!idServicio) idServicio = atencion.id_servicio;
      nombreServicio = atencion.nombre_servicio;

      const total = Number(atencion.total || 0);
      const pagado = Number(atencion.monto_pagado || 0);
      const pendiente = Number(Math.max(0, total - pagado).toFixed(2));
      importeOriginal = total;
      monto = montoValido(req.body.monto, { permitirCero: total === 0 });

      if (atencion.tiene_cuenta) {
        const yaPagadoTotal = ["pagado", "completado"].includes(String(atencion.estado_cuenta || "").toLowerCase()) && pendiente < 0.005;
        if (yaPagadoTotal) {
          throw errorHttp("La consulta seleccionada ya tiene el pago completado.", 409);
        }
        if (total > 0 && monto - pendiente > 0.004) {
          throw errorHttp("El importe supera el saldo pendiente de la consulta.", 400);
        }
        if (estadoSolicitado === "Pendiente" || estadoSolicitado === "Anulado") {
          throw errorHttp("Para cobrar una cuenta use estado Pagado o Parcialmente pagado.", 400);
        }
        estadoFinal = estadoCuenta(total, pagado + monto);
        saldoPendienteDespues = Math.max(0, Number((total - (pagado + monto)).toFixed(2)));
      }
    } else if (idCita) {
      const [[cita]] = await conexion.execute(
        `SELECT c.id_cita, c.id_paciente, c.id_profesional, c.id_servicio, c.estado, s.nombre_servicio, COALESCE(s.precio, 0) AS precio
           FROM CITAS c
           LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
          WHERE c.id_cita = ? LIMIT 1 FOR UPDATE`,
        [idCita]
      );
      if (!cita) throw errorHttp("La cita seleccionada no existe.", 400);
      if (Number(cita.id_paciente) !== idPaciente) {
        throw errorHttp("La cita seleccionada no corresponde al paciente indicado.", 400);
      }
      if (String(cita.estado || "").toLowerCase() === "cancelada") {
        throw errorHttp("No se puede registrar un pago para una cita cancelada.", 409);
      }
      if (!idServicio) idServicio = cita.id_servicio;
      nombreServicio = cita.nombre_servicio;
      monto = montoValido(req.body.monto, { permitirCero: false });
      importeOriginal = Number(cita.precio || monto);

      const [yaPagada] = await conexion.execute(
        `SELECT id_pago FROM PAGOS
          WHERE id_cita = ? AND LOWER(COALESCE(estado, '')) IN ('pagado', 'completado')
          LIMIT 1`,
        [idCita]
      );
      if (yaPagada.length) {
        throw errorHttp("La cita seleccionada ya cuenta con un pago completado.", 409);
      }
    } else {
      if (!idServicio) {
        throw errorHttp("Seleccione el servicio correspondiente al pago.", 400);
      }
      monto = montoValido(req.body.monto, { permitirCero: false });
      importeOriginal = monto;
    }

    if (idServicio) {
      const [[servicio]] = await conexion.execute(
        "SELECT id_servicio, nombre_servicio FROM SERVICIOS WHERE id_servicio = ? LIMIT 1",
        [idServicio]
      );
      if (!servicio) throw errorHttp("El servicio seleccionado no existe.", 400);
      nombreServicio = servicio.nombre_servicio;
    }

    const conceptoFinal = conceptoBody || nombreServicio;
    if (!conceptoFinal) {
      throw errorHttp("Ingrese el concepto del pago.", 400);
    }

    // Evita registros duplicados exactos (doble clic, reenvío o mismo pago en el día).
    const [duplicados] = await conexion.execute(
      `SELECT id_pago FROM PAGOS
        WHERE id_paciente = ?
          AND COALESCE(id_servicio, 0) = COALESCE(?, 0)
          AND COALESCE(id_cita, 0) = COALESCE(?, 0)
          AND COALESCE(id_consulta, 0) = COALESCE(?, 0)
          AND fecha_pago = ?
          AND monto = ?
          AND LOWER(TRIM(COALESCE(metodo_pago, ''))) = LOWER(TRIM(?))
          AND LOWER(COALESCE(estado, '')) NOT IN ('anulado', 'cancelado')
        LIMIT 1`,
      [idPaciente, idServicio, idCita, idConsulta, fechaPago, monto, metodo]
    );
    if (duplicados.length) {
      throw errorHttp("Ya existe un pago idéntico registrado para este paciente, servicio y fecha.", 409);
    }

    const [resultado] = await conexion.execute(
      `INSERT INTO PAGOS
        (fecha_pago, monto, metodo_pago, estado, id_paciente, id_cita, id_consulta, id_servicio, concepto, fecha_hora_pago, id_usuario_cobra, importe_original, monto_recibido, saldo_pendiente_despues)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?)`,
      [fechaPago, monto, metodo, estadoFinal, idPaciente, idCita, idConsulta, idServicio, conceptoFinal, req.usuario.id_usuario, importeOriginal, monto, saldoPendienteDespues]
    );
    const comprobante = generarNumeroComprobante(resultado.insertId);
    await conexion.execute("UPDATE PAGOS SET numero_comprobante = ? WHERE id_pago = ?", [comprobante, resultado.insertId]);

    if (idConsulta) {
      await recalcularCuentaAtencion(idConsulta, conexion);
    }

    await registrarAuditoria({
      req,
      accion: "PROCESAR_COBRO",
      modulo: "pagos",
      idRegistro: resultado.insertId,
      descripcion: `Cobro registrado (${comprobante}): ${monto.toFixed(2)} Bs (${metodo}) -> ${estadoFinal}`,
      detalle: { id_paciente: idPaciente, id_consulta: idConsulta, id_cita: idCita, id_servicio: idServicio, monto, metodo, estado: estadoFinal, comprobante }
    }, conexion);

    await conexion.commit();
    return res.status(201).json({
      mensaje: "Cobro registrado correctamente.",
      id: resultado.insertId,
      numero_comprobante: comprobante
    });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function actualizarPago(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    bloquearCobroProfesional(req.usuario);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    validarCampos(req.body, ["id_servicio", "concepto", "monto", "metodo_pago", "fecha_pago", "estado", "motivo_modificacion"]);
    if (!Object.keys(req.body).length) throw errorHttp("Ingrese al menos un dato para actualizar.", 400);

    await conexion.beginTransaction();
    const [[actual]] = await conexion.execute(
      `SELECT pa.id_pago, pa.fecha_pago, pa.monto, pa.metodo_pago, pa.estado, pa.id_paciente, pa.id_cita, pa.id_consulta, pa.id_servicio, pa.concepto,
              COALESCE(c.id_profesional, co_c.id_profesional) AS id_profesional
         FROM PAGOS pa
         LEFT JOIN CITAS c ON c.id_cita = pa.id_cita
         LEFT JOIN CONSULTAS co ON co.id_consulta = pa.id_consulta
         LEFT JOIN CITAS co_c ON co_c.id_cita = co.id_cita
        WHERE pa.id_pago = ? LIMIT 1 FOR UPDATE`,
      [id]
    );
    if (!actual) throw errorHttp("No se encontró el pago solicitado.", 404);

    const estadoActualLow = String(actual.estado || "").toLowerCase();
    if (["anulado", "cancelado"].includes(estadoActualLow)) {
      throw errorHttp("No se puede modificar un pago que ya fue anulado.", 409);
    }
    if (["pagado", "completado"].includes(estadoActualLow) && !esAdministrador(req.usuario)) {
      throw errorHttp("No se puede modificar un cobro ya confirmado. Solicite a Administración una revisión autorizada.", 403);
    }

    const motivoModificacion = texto(req.body.motivo_modificacion, "motivo de modificación", { maximo: 250 });
    if (["pagado", "completado"].includes(estadoActualLow) && (!motivoModificacion || motivoModificacion.length < 3)) {
      throw errorHttp("Para modificar un cobro confirmado debe indicar el motivo para el registro de auditoría.", 400);
    }

    if (actual.id_consulta && Object.prototype.hasOwnProperty.call(req.body, "monto") && !esAdministrador(req.usuario)) {
      throw errorHttp("Recepción no puede alterar los importes establecidos en la atención.", 403);
    }

    const idServicio = Object.prototype.hasOwnProperty.call(req.body, "id_servicio")
      ? (req.body.id_servicio ? enteroPositivo(req.body.id_servicio) : null)
      : actual.id_servicio;
    if (Object.prototype.hasOwnProperty.call(req.body, "id_servicio") && req.body.id_servicio && !idServicio) {
      throw errorHttp("El servicio seleccionado no es válido.", 400);
    }
    if (idServicio) {
      const [[serv]] = await conexion.execute("SELECT id_servicio FROM SERVICIOS WHERE id_servicio = ? LIMIT 1", [idServicio]);
      if (!serv) throw errorHttp("El servicio seleccionado no existe.", 400);
    }

    const fechaActualTexto = actual.fecha_pago instanceof Date
      ? actual.fecha_pago.toISOString().slice(0, 10)
      : String(actual.fecha_pago || "").slice(0, 10);
    const fechaPago = Object.prototype.hasOwnProperty.call(req.body, "fecha_pago")
      ? fechaValida(req.body.fecha_pago, "pago", true)
      : fechaActualTexto;
    const monto = Object.prototype.hasOwnProperty.call(req.body, "monto")
      ? montoValido(req.body.monto, { permitirCero: Boolean(actual.id_consulta) })
      : Number(actual.monto);
    const metodo = Object.prototype.hasOwnProperty.call(req.body, "metodo_pago")
      ? await metodoValido(req.body.metodo_pago, conexion)
      : actual.metodo_pago;
    const estado = Object.prototype.hasOwnProperty.call(req.body, "estado")
      ? (estadoValido(req.body.estado) || actual.estado)
      : actual.estado;
    if (estado === "Anulado" && !esAdministrador(req.usuario)) {
      throw errorHttp("Solo Administración puede anular pagos mediante el procedimiento autorizado.", 403);
    }
    const concepto = Object.prototype.hasOwnProperty.call(req.body, "concepto")
      ? texto(req.body.concepto, "concepto", { requerido: true, maximo: 180 })
      : actual.concepto;

    const [duplicados] = await conexion.execute(
      `SELECT id_pago FROM PAGOS
        WHERE id_pago <> ?
          AND id_paciente = ?
          AND COALESCE(id_servicio, 0) = COALESCE(?, 0)
          AND COALESCE(id_cita, 0) = COALESCE(?, 0)
          AND COALESCE(id_consulta, 0) = COALESCE(?, 0)
          AND fecha_pago = ?
          AND monto = ?
          AND LOWER(TRIM(COALESCE(metodo_pago, ''))) = LOWER(TRIM(?))
          AND LOWER(COALESCE(estado, '')) NOT IN ('anulado', 'cancelado')
        LIMIT 1`,
      [id, actual.id_paciente, idServicio, actual.id_cita, actual.id_consulta, fechaPago, monto, metodo]
    );
    if (duplicados.length) {
      throw errorHttp("Ya existe otro pago idéntico registrado para este paciente, servicio y fecha.", 409);
    }

    await conexion.execute(
      `UPDATE PAGOS
          SET fecha_pago = ?, monto = ?, metodo_pago = ?, estado = ?, id_servicio = ?, concepto = ?
        WHERE id_pago = ?`,
      [fechaPago, monto, metodo, estado, idServicio, concepto, id]
    );

    if (actual.id_consulta) {
      await recalcularCuentaAtencion(actual.id_consulta, conexion);
    }

    await registrarAuditoria({
      req,
      accion: "MODIFICAR_PAGO",
      modulo: "pagos",
      idRegistro: id,
      descripcion: `Pago #${id} modificado${motivoModificacion ? ` (${motivoModificacion})` : ""}`,
      detalle: {
        antes: { monto: actual.monto, metodo_pago: actual.metodo_pago, estado: actual.estado, fecha_pago: fechaActualTexto },
        despues: { monto, metodo_pago: metodo, estado, fecha_pago: fechaPago },
        motivo: motivoModificacion || null
      }
    }, conexion);

    await conexion.commit();
    return res.json({ mensaje: "Pago actualizado correctamente." });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function anularPago(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    bloquearCobroProfesional(req.usuario);
    if (!esAdministrador(req.usuario)) {
      throw errorHttp("Solo el Administrador está autorizado para anular pagos.", 403);
    }
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    const motivo = texto(req.body?.motivo, "motivo de anulación", { requerido: true, maximo: 300 });
    if (motivo.length < 3) {
      throw errorHttp("Ingrese un motivo válido para la anulación del pago.", 400);
    }

    await conexion.beginTransaction();
    const [[actual]] = await conexion.execute(
      "SELECT id_pago, id_consulta, monto, estado, numero_comprobante FROM PAGOS WHERE id_pago = ? LIMIT 1 FOR UPDATE",
      [id]
    );
    if (!actual) throw errorHttp("No se encontró el pago solicitado.", 404);
    if (String(actual.estado || "").toLowerCase() === "anulado") {
      throw errorHttp("Este pago ya se encuentra anulado.", 409);
    }

    await conexion.execute(
      `UPDATE PAGOS
          SET estado = 'Anulado',
              id_usuario_anula = ?,
              motivo_anulacion = ?,
              fecha_anulacion = NOW()
        WHERE id_pago = ?`,
      [req.usuario.id_usuario, motivo, id]
    );

    let cuentaActualizada = null;
    if (actual.id_consulta) {
      cuentaActualizada = await recalcularCuentaAtencion(actual.id_consulta, conexion);
    }

    await registrarAuditoria({
      req,
      accion: "ANULAR_PAGO",
      modulo: "pagos",
      idRegistro: id,
      descripcion: `Pago #${id} (${actual.numero_comprobante || "sin comprobante"}) anulado. Motivo: ${motivo}`,
      detalle: { monto: actual.monto, estado_anterior: actual.estado, motivo, cuenta_recalculada: cuentaActualizada }
    }, conexion);

    await conexion.commit();
    return res.json({ mensaje: "Pago anulado correctamente. El saldo de la cuenta fue recalculado.", cuenta: cuentaActualizada });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function eliminarPago(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    bloquearCobroProfesional(req.usuario);
    if (!esAdministrador(req.usuario)) {
      throw errorHttp("Solo Administración puede eliminar registros de pagos.", 403);
    }
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);

    await conexion.beginTransaction();
    const [[actual]] = await conexion.execute(
      `SELECT pa.id_pago, pa.id_consulta, pa.id_paciente, pa.monto, pa.estado, pa.numero_comprobante
         FROM PAGOS pa
        WHERE pa.id_pago = ? LIMIT 1 FOR UPDATE`,
      [id]
    );
    if (!actual) throw errorHttp("No se encontró el pago solicitado.", 404);

    if (["pagado", "completado"].includes(String(actual.estado || "").toLowerCase())) {
      throw errorHttp("No se puede eliminar un pago ya cobrado. Utilice el procedimiento de anulación para conservar la auditoría.", 409);
    }

    await conexion.execute("DELETE FROM PAGOS WHERE id_pago = ?", [id]);
    if (actual.id_consulta) {
      await recalcularCuentaAtencion(actual.id_consulta, conexion);
    }
    await registrarAuditoria({
      req,
      accion: "ELIMINAR_PAGO",
      modulo: "pagos",
      idRegistro: id,
      descripcion: `Pago pendiente #${id} eliminado (${actual.monto} Bs)`
    }, conexion);
    await conexion.commit();
    return res.json({ mensaje: "Pago eliminado correctamente." });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function obtenerComprobante(req, res, next) {
  try {
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);

    const [[pago]] = await pool.execute(
      `SELECT pa.id_pago, pa.numero_comprobante, pa.fecha_pago, pa.fecha_hora_pago,
              pa.monto, pa.metodo_pago, pa.estado, pa.concepto,
              pa.importe_original, pa.monto_recibido, pa.saldo_pendiente_despues,
              pa.id_paciente, pa.id_cita, pa.id_consulta,
              COALESCE(c.id_profesional, co_c.id_profesional) AS id_profesional,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              p.ci AS paciente_ci,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad,
              COALESCE(s.nombre_servicio, 'Atención médica') AS servicio,
              ca.costo_consulta, ca.costo_tratamientos, ca.costo_medicamentos,
              ca.total AS cuenta_total, ca.monto_pagado AS cuenta_pagado,
              uc.nombre_completo AS cajero,
              ug.nombre_completo AS generado_por
         FROM PAGOS pa
         INNER JOIN PACIENTES p ON p.id_paciente = pa.id_paciente
         LEFT JOIN CITAS c ON c.id_cita = pa.id_cita
         LEFT JOIN CONSULTAS co ON co.id_consulta = pa.id_consulta
         LEFT JOIN CITAS co_c ON co_c.id_cita = co.id_cita
         LEFT JOIN PROFESIONALES pr ON pr.id_profesional = COALESCE(c.id_profesional, co_c.id_profesional)
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
         LEFT JOIN SERVICIOS s ON s.id_servicio = COALESCE(pa.id_servicio, c.id_servicio, co_c.id_servicio)
         LEFT JOIN CUENTAS_ATENCION ca ON ca.id_consulta = pa.id_consulta
         LEFT JOIN USUARIOS uc ON uc.id_usuario = pa.id_usuario_cobra
         LEFT JOIN USUARIOS ug ON ug.id_usuario = ca.id_usuario_genera
        WHERE pa.id_pago = ? LIMIT 1`,
      [id]
    );
    if (!pago) throw errorHttp("No se encontró el comprobante solicitado.", 404);

    const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
    if (idProfPropio) {
      if (Number(pago.id_profesional) !== idProfPropio) {
        throw errorHttp("No tiene autorización para consultar comprobantes de otro profesional.", 403);
      }
      await asegurarPacienteDeProfesional(pago.id_paciente, idProfPropio, pool);
    }

    let tratamientos = [];
    let medicamentos = [];
    if (pago.id_consulta) {
      const [[trats], [meds]] = await Promise.all([
        pool.execute(
          "SELECT nombre_tratamiento, COALESCE(sesiones, 1) AS sesiones, costo FROM CONSULTA_TRATAMIENTOS WHERE id_consulta = ?",
          [pago.id_consulta]
        ),
        pool.execute(
          `SELECT m.nombre AS medicamento, cm.cantidad, cm.precio_unitario,
                  ROUND(cm.cantidad * cm.precio_unitario, 2) AS subtotal
             FROM CONSULTA_MEDICAMENTOS cm
             INNER JOIN MEDICAMENTOS m ON m.id_medicamento = cm.id_medicamento
            WHERE cm.id_consulta = ?`,
          [pago.id_consulta]
        )
      ]);
      tratamientos = trats;
      medicamentos = meds;
    }

    const comprobante = {
      numero_comprobante: pago.numero_comprobante || generarNumeroComprobante(pago.id_pago),
      id_pago: pago.id_pago,
      fecha_pago: pago.fecha_pago,
      fecha_hora_pago: pago.fecha_hora_pago,
      paciente: pago.paciente,
      paciente_ci: pago.paciente_ci || "—",
      profesional: pago.profesional || "—",
      especialidad: pago.especialidad || "—",
      servicio: pago.servicio,
      concepto: pago.concepto,
      metodo_pago: pago.metodo_pago,
      estado: pago.estado,
      importe_original: Number(pago.importe_original ?? pago.cuenta_total ?? pago.monto ?? 0),
      monto_abonado: Number(pago.monto || 0),
      total_pagado_cuenta: Number(pago.cuenta_pagado ?? pago.monto ?? 0),
      saldo_pendiente: Number(pago.saldo_pendiente_despues ?? Math.max(0, Number(pago.cuenta_total || 0) - Number(pago.cuenta_pagado || 0))),
      cajero: pago.cajero || "—",
      generado_por: pago.generado_por || pago.profesional || "—",
      tratamientos,
      medicamentos
    };

    if (String(req.query.formato || "").toLowerCase() === "pdf") {
      const doc = new PDFDocument({ size: "A5", margin: 32 });
      const chunks = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => {
        const buffer = Buffer.concat(chunks);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `inline; filename="${comprobante.numero_comprobante}.pdf"`);
        res.send(buffer);
      });

      doc.fontSize(14).font("Helvetica-Bold").text("POLICLÍNICA RIVERA - COCHABAMBA", { align: "center" });
      doc.fontSize(10).font("Helvetica").text(`Comprobante de Pago: ${comprobante.numero_comprobante}`, { align: "center" });
      doc.moveDown(0.8);
      doc.fontSize(9);
      doc.text(`Fecha y hora: ${comprobante.fecha_hora_pago ? new Date(comprobante.fecha_hora_pago).toLocaleString("es-BO") : String(comprobante.fecha_pago).slice(0, 10)}`);
      doc.text(`Paciente: ${comprobante.paciente} (CI: ${comprobante.paciente_ci})`);
      doc.text(`Profesional: ${comprobante.profesional} · Especialidad: ${comprobante.especialidad}`);
      doc.text(`Servicio / Concepto: ${comprobante.servicio} - ${comprobante.concepto}`);
      doc.text(`Método de pago: ${comprobante.metodo_pago} · Estado: ${comprobante.estado}`);
      doc.text(`Cobrado por: ${comprobante.cajero}`);
      doc.moveDown(0.5);

      if (tratamientos.length) {
        doc.font("Helvetica-Bold").text("Tratamientos:");
        doc.font("Helvetica");
        tratamientos.forEach((t) => doc.text(`  • ${t.nombre_tratamiento} (x${t.sesiones}): ${Number(t.costo).toFixed(2)} Bs`));
      }
      if (medicamentos.length) {
        doc.font("Helvetica-Bold").text("Medicamentos:");
        doc.font("Helvetica");
        medicamentos.forEach((m) => doc.text(`  • ${m.medicamento} x${m.cantidad} (${Number(m.precio_unitario).toFixed(2)} Bs): ${Number(m.subtotal).toFixed(2)} Bs`));
      }

      doc.moveDown(0.6);
      doc.font("Helvetica-Bold");
      doc.text(`Importe total: ${comprobante.importe_original.toFixed(2)} Bs`);
      doc.text(`Monto recibido en este pago: ${comprobante.monto_abonado.toFixed(2)} Bs`);
      doc.text(`Saldo pendiente: ${comprobante.saldo_pendiente.toFixed(2)} Bs`);
      doc.end();
      return;
    }

    return res.json({ comprobante });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listarPagos,
  obtenerPago,
  pendientesPaciente,
  listarCuentasPendientes,
  crearPago,
  actualizarPago,
  anularPago,
  eliminarPago,
  obtenerComprobante
};
