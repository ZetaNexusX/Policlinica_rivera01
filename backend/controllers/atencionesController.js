const pool = require("../config/db");
const { errorHttp, enteroPositivo } = require("./clinicaController");
const { tienePermiso } = require("../services/securityService");
const {
  esAdministrador,
  esProfesional,
  esRecepcionista,
  bloquearCobroProfesional,
  obtenerEspecialidadesProfesional,
  obtenerEspecialidadesDeProfesionalPorId,
  asegurarPacienteDeProfesional
} = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

const LIMITE_PREDETERMINADO = 10;
const LIMITE_MAXIMO = 50;

function esObjeto(valor) {
  return valor && !Array.isArray(valor) && typeof valor === "object";
}

function validarCampos(datos, permitidos) {
  if (!esObjeto(datos)) throw errorHttp("Envíe los datos en formato JSON.", 400);
  const invalidos = Object.keys(datos).filter((campo) => !permitidos.includes(campo));
  if (invalidos.length) throw errorHttp(`Campo no permitido: ${invalidos.join(", ")}.`, 400);
}

function texto(valor, etiqueta, { requerido = false, maximo = 500 } = {}) {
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

function montoValido(valor, etiqueta, { permitirCero = true } = {}) {
  const numero = typeof valor === "string" && valor.trim() === "" ? NaN : Number(valor);
  if (!Number.isFinite(numero) || numero < 0 || (!permitirCero && numero === 0) || numero > 99999999.99) {
    throw errorHttp(`El campo ${etiqueta} debe ser un monto válido.`, 400);
  }
  return Number(numero.toFixed(2));
}

function enteroNoNegativo(valor, etiqueta, { permitirCero = false } = {}) {
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero < 0 || (!permitirCero && numero === 0)) {
    throw errorHttp(`El campo ${etiqueta} debe ser un número entero válido.`, 400);
  }
  return numero;
}

function obtenerPaginacion(query) {
  const pagina = enteroPositivo(query.page) || 1;
  const limite = Math.min(enteroPositivo(query.limit) || LIMITE_PREDETERMINADO, LIMITE_MAXIMO);
  return { pagina, limite };
}

function asegurarAccesoClinicoAtenciones(req) {
  if (esRecepcionista(req.usuario)) {
    throw errorHttp("El rol Recepción no tiene autorización para consultar o modificar atenciones clínicas.", 403);
  }
}

function asegurarProfesionalConfigurado(req) {
  if (!esProfesional(req.usuario)) return null;
  const id = enteroPositivo(req.usuario.id_profesional);
  if (!id) {
    throw errorHttp("Su cuenta Profesional debe estar vinculada a un profesional con especialidad antes de registrar atenciones.", 403);
  }
  return id;
}

async function autorizarProfesional(req, idProfesional, idPaciente = null, conexion = pool) {
  const propio = asegurarProfesionalConfigurado(req);
  if (propio && Number(propio) !== Number(idProfesional)) {
    throw errorHttp("No tiene autorización para acceder a atenciones de otro profesional.", 403);
  }
  if (propio && idPaciente) {
    await asegurarPacienteDeProfesional(idPaciente, propio, conexion);
  }
}

function estadoCuenta(total, pagado) {
  const pendiente = Math.max(0, Number(total) - Number(pagado));
  if (pendiente < 0.005) return "Pagado";
  if (Number(pagado) > 0) return "Parcialmente pagado";
  return "Pendiente";
}

function generarNumeroComprobante(idPago) {
  const ahora = new Date();
  const y = ahora.getFullYear();
  const m = String(ahora.getMonth() + 1).padStart(2, "0");
  const d = String(ahora.getDate()).padStart(2, "0");
  return `CMP-${y}${m}${d}-${String(idPago).padStart(6, "0")}`;
}

async function obtenerConsultaAtencion(idConsulta, conexion, bloquear = false) {
  const bloqueo = bloquear ? " FOR UPDATE" : "";
  const [filas] = await conexion.execute(
    `SELECT co.id_consulta, co.fecha_consulta, co.motivo, co.diagnostico, co.observacion, co.id_cita,
            c.id_paciente, c.id_profesional, c.id_servicio, c.fecha AS fecha_cita, c.hora AS hora_cita,
            c.estado AS estado_cita, COALESCE(s.precio, 0) AS precio_servicio,
            pr.id_especialidad, s.id_especialidad AS id_especialidad_servicio,
            CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
            CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
            e.nombre AS especialidad, s.nombre_servicio AS servicio,
            af.etapa_consulta, af.etapa_indicaciones, af.sin_indicaciones,
            af.justificacion_sin_indicaciones, af.etapa_pago,
            ca.costo_consulta, ca.costo_medicamentos, ca.costo_tratamientos,
            ca.total, ca.monto_pagado, ca.estado AS estado_pago
       FROM CONSULTAS co
       INNER JOIN CITAS c ON c.id_cita = co.id_cita
       INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
       INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
       LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
       LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = COALESCE(s.id_especialidad, pr.id_especialidad)
       LEFT JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
       LEFT JOIN CUENTAS_ATENCION ca ON ca.id_consulta = co.id_consulta
      WHERE co.id_consulta = ? LIMIT 1${bloqueo}`,
    [idConsulta]
  );
  return filas[0] || null;
}

async function asegurarServicioDeProfesional(idServicio, idProfesional, conexion = pool) {
  if (!idProfesional) return true;
  const [[servicio]] = await conexion.execute(
    "SELECT id_especialidad FROM SERVICIOS WHERE id_servicio = ? LIMIT 1",
    [idServicio]
  );
  const especialidades = await obtenerEspecialidadesDeProfesionalPorId(idProfesional, conexion);
  if (!servicio || !especialidades.includes(Number(servicio.id_especialidad))) {
    throw errorHttp("No tiene autorización para acceder a servicios de otra especialidad.", 403);
  }
  return true;
}

function itemAtencion(fila) {
  return {
    ...fila,
    sin_indicaciones: Boolean(fila.sin_indicaciones),
    flujo: {
      consulta: fila.etapa_consulta || "SIN_FLUJO",
      indicaciones: fila.etapa_indicaciones || "PENDIENTE",
      pago: fila.etapa_pago || "PENDIENTE",
      sin_indicaciones: Boolean(fila.sin_indicaciones),
      justificacion_sin_indicaciones: fila.justificacion_sin_indicaciones || null
    },
    cuenta: {
      costo_consulta: Number(fila.costo_consulta || 0),
      costo_medicamentos: Number(fila.costo_medicamentos || 0),
      costo_tratamientos: Number(fila.costo_tratamientos || 0),
      total: Number(fila.total || 0),
      monto_pagado: Number(fila.monto_pagado || 0),
      pendiente: Math.max(0, Number(fila.total || 0) - Number(fila.monto_pagado || 0)),
      estado: fila.estado_pago || "Pendiente"
    }
  };
}

function validarMedicamentos(valor) {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) throw errorHttp("La lista de medicamentos no es válida.", 400);
  const usados = new Set();
  return valor.map((medicamento, indice) => {
    if (!esObjeto(medicamento)) throw errorHttp(`El medicamento ${indice + 1} no es válido.`, 400);
    const permitidos = ["id_medicamento", "cantidad", "precio_unitario", "dosis", "frecuencia", "duracion", "indicaciones", "observaciones"];
    const invalidos = Object.keys(medicamento).filter((campo) => !permitidos.includes(campo));
    if (invalidos.length) throw errorHttp(`Campo de medicamento no permitido: ${invalidos.join(", ")}.`, 400);
    const id_medicamento = enteroPositivo(medicamento.id_medicamento);
    if (!id_medicamento || usados.has(id_medicamento)) throw errorHttp("Seleccione medicamentos válidos sin repetirlos.", 400);
    usados.add(id_medicamento);
    const tienePrecio = medicamento.precio_unitario !== undefined && medicamento.precio_unitario !== null && medicamento.precio_unitario !== "";
    return {
      id_medicamento,
      cantidad: enteroNoNegativo(medicamento.cantidad, "cantidad de medicamento"),
      precio_unitario: tienePrecio ? montoValido(medicamento.precio_unitario, "precio unitario de medicamento") : null,
      dosis: texto(medicamento.dosis, "dosis", { maximo: 120 }),
      frecuencia: texto(medicamento.frecuencia, "frecuencia", { maximo: 120 }),
      duracion: texto(medicamento.duracion, "duración", { maximo: 120 }),
      indicaciones: texto(medicamento.indicaciones, "indicaciones", { maximo: 500 }),
      observaciones: texto(medicamento.observaciones, "observaciones", { maximo: 500 })
    };
  });
}

function validarTratamientos(valor) {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) throw errorHttp("La lista de tratamientos no es válida.", 400);
  return valor.map((tratamiento, indice) => {
    if (!esObjeto(tratamiento)) throw errorHttp(`El tratamiento ${indice + 1} no es válido.`, 400);
    const permitidos = ["id_catalogo_tratamiento", "nombre", "descripcion", "duracion", "sesiones", "observaciones", "costo"];
    const invalidos = Object.keys(tratamiento).filter((campo) => !permitidos.includes(campo));
    if (invalidos.length) throw errorHttp(`Campo de tratamiento no permitido: ${invalidos.join(", ")}.`, 400);
    let sesiones = null;
    if (tratamiento.sesiones !== undefined && tratamiento.sesiones !== null && tratamiento.sesiones !== "") {
      sesiones = enteroNoNegativo(tratamiento.sesiones, "sesiones");
    }
    let idCatalogo = null;
    if (tratamiento.id_catalogo_tratamiento !== undefined && tratamiento.id_catalogo_tratamiento !== null && tratamiento.id_catalogo_tratamiento !== "") {
      idCatalogo = enteroPositivo(tratamiento.id_catalogo_tratamiento);
      if (!idCatalogo) throw errorHttp(`El tratamiento ${indice + 1} del catálogo no es válido.`, 400);
    }
    return {
      id_catalogo_tratamiento: idCatalogo,
      nombre: texto(tratamiento.nombre, "nombre del tratamiento", { requerido: !idCatalogo, maximo: 120 }),
      descripcion: texto(tratamiento.descripcion, "descripción", { maximo: 500 }),
      duracion: texto(tratamiento.duracion, "duración", { maximo: 120 }),
      sesiones,
      observaciones: texto(tratamiento.observaciones, "observaciones", { maximo: 500 }),
      costo: montoValido(tratamiento.costo === undefined || tratamiento.costo === null || tratamiento.costo === "" ? 0 : tratamiento.costo, "costo")
    };
  });
}

async function listarAtenciones(req, res, next) {
  try {
    asegurarAccesoClinicoAtenciones(req);
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const verTodo = req.query.verTodo === "1" || req.query.verTodo === "true";
    const { pagina, limite } = obtenerPaginacion(req.query);
    if (!q && !verTodo) {
      return res.json({ items: [], paginacion: { page: pagina, limit: limite, total: 0, totalPages: 1 } });
    }

    const filtros = [];
    const parametros = [];
    const idProfesional = asegurarProfesionalConfigurado(req);
    if (idProfesional) {
      filtros.push("c.id_profesional = ?");
      parametros.push(idProfesional);
      const especialidades = await obtenerEspecialidadesProfesional(req.usuario);
      filtros.push(`s.id_especialidad IN (${especialidades.map(() => "?").join(", ")})`);
      parametros.push(...especialidades);
      filtros.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = c.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfesional);
    }
    if (q) {
      const patron = `%${q}%`;
      filtros.push(`(
        p.nombre LIKE ? OR p.apellido_pa LIKE ? OR p.apellido_ma LIKE ? OR p.ci LIKE ? OR
        pr.nombre LIKE ? OR pr.apellido_pa LIKE ? OR pr.apellido_ma LIKE ? OR
        co.motivo LIKE ? OR co.diagnostico LIKE ? OR CAST(co.fecha_consulta AS CHAR) LIKE ?
      )`);
      parametros.push(...Array(10).fill(patron));
    }
    const donde = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";
    const desde = `FROM CONSULTAS co
      INNER JOIN CITAS c ON c.id_cita = co.id_cita
      INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
      INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
      LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
      LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = COALESCE(s.id_especialidad, pr.id_especialidad)
      LEFT JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
      LEFT JOIN CUENTAS_ATENCION ca ON ca.id_consulta = co.id_consulta`;
    const [[conteo]] = await pool.execute(`SELECT COUNT(*) AS total ${desde} ${donde}`, parametros);
    const [filas] = await pool.execute(
      `SELECT co.id_consulta, co.fecha_consulta, co.motivo, co.diagnostico, co.id_cita,
              c.id_paciente, c.id_profesional, c.fecha AS fecha_cita,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad, s.nombre_servicio AS servicio,
              af.etapa_consulta, af.etapa_indicaciones, af.sin_indicaciones, af.etapa_pago,
              ca.total, ca.monto_pagado, ca.estado AS estado_pago
         ${desde} ${donde}
        ORDER BY co.fecha_consulta DESC, co.id_consulta DESC LIMIT ? OFFSET ?`,
      [...parametros, limite, (pagina - 1) * limite]
    );
    const total = Number(conteo.total);
    return res.json({
      items: filas.map(itemAtencion),
      paginacion: { page: pagina, limit: limite, total, totalPages: Math.max(1, Math.ceil(total / limite)) }
    });
  } catch (error) {
    return next(error);
  }
}

async function obtenerAtencion(req, res, next) {
  try {
    asegurarAccesoClinicoAtenciones(req);
    const idConsulta = enteroPositivo(req.params.id);
    if (!idConsulta) throw errorHttp("Identificador inválido.", 400);
    const atencion = await obtenerConsultaAtencion(idConsulta, pool);
    if (!atencion) throw errorHttp("No se encontró la atención solicitada.", 404);
    await autorizarProfesional(req, atencion.id_profesional, atencion.id_paciente, pool);
    await asegurarServicioDeProfesional(atencion.id_servicio, asegurarProfesionalConfigurado(req), pool);

    const [medicamentos, tratamientos, recetas, pagos] = await Promise.all([
      pool.execute(
        `SELECT cm.id_consulta_medicamento, cm.id_medicamento, m.nombre AS medicamento,
                cm.cantidad, cm.dosis, cm.frecuencia, cm.duracion, cm.indicaciones,
                cm.observaciones, cm.precio_unitario
           FROM CONSULTA_MEDICAMENTOS cm
           INNER JOIN MEDICAMENTOS m ON m.id_medicamento = cm.id_medicamento
          WHERE cm.id_consulta = ? ORDER BY cm.id_consulta_medicamento`,
        [idConsulta]
      ),
      pool.execute(
        `SELECT id_consulta_tratamiento, id_catalogo_tratamiento, nombre_tratamiento, descripcion, duracion,
                sesiones, observaciones, costo
           FROM CONSULTA_TRATAMIENTOS WHERE id_consulta = ? ORDER BY id_consulta_tratamiento`,
        [idConsulta]
      ),
      pool.execute(
        `SELECT id_receta, fecha, indicaciones FROM RECETAS WHERE id_consulta = ? ORDER BY id_receta DESC`,
        [idConsulta]
      ),
      pool.execute(
        `SELECT pa.id_pago, pa.fecha_pago, pa.monto, pa.metodo_pago, pa.estado,
                COALESCE(NULLIF(pa.concepto, ''), s.nombre_servicio, 'Pago de atención médica') AS concepto,
                COALESCE(s.nombre_servicio, '—') AS servicio
           FROM PAGOS pa
           LEFT JOIN SERVICIOS s ON s.id_servicio = COALESCE(pa.id_servicio, ?)
          WHERE pa.id_consulta = ? OR (pa.id_consulta IS NULL AND ? IS NOT NULL AND pa.id_cita = ?)
          ORDER BY pa.fecha_pago, pa.id_pago`,
        [atencion.id_servicio || null, idConsulta, atencion.id_cita || null, atencion.id_cita || null]
      )
    ]);
    return res.json({
      item: itemAtencion(atencion),
      medicamentos: medicamentos[0],
      tratamientos: tratamientos[0],
      recetas: recetas[0],
      pagos: pagos[0]
    });
  } catch (error) {
    return next(error);
  }
}

async function listarCitasDisponibles(req, res, next) {
  try {
    asegurarAccesoClinicoAtenciones(req);
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const idPaciente = req.query.id_paciente ? enteroPositivo(req.query.id_paciente) : null;
    if (req.query.id_paciente && !idPaciente) throw errorHttp("El paciente indicado no es válido.", 400);
    const filtros = [
      "(c.estado IS NULL OR LOWER(c.estado) NOT IN ('cancelada', 'atendida', 'completada'))",
      "NOT EXISTS (SELECT 1 FROM CONSULTAS co WHERE co.id_cita = c.id_cita)"
    ];
    const parametros = [];
    const idProfesional = asegurarProfesionalConfigurado(req);
    if (idProfesional) {
      filtros.push("c.id_profesional = ?");
      parametros.push(idProfesional);
      const especialidades = await obtenerEspecialidadesProfesional(req.usuario);
      filtros.push(`s.id_especialidad IN (${especialidades.map(() => "?").join(", ")})`);
      parametros.push(...especialidades);
      filtros.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = c.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfesional);
      if (idPaciente) {
        await asegurarPacienteDeProfesional(idPaciente, idProfesional, pool);
      }
    }
    if (idPaciente) {
      filtros.push("c.id_paciente = ?");
      parametros.push(idPaciente);
    }
    if (q) {
      const patron = `%${q}%`;
      filtros.push("(p.nombre LIKE ? OR p.apellido_pa LIKE ? OR p.apellido_ma LIKE ? OR p.ci LIKE ? OR CAST(c.fecha AS CHAR) LIKE ?)");
      parametros.push(patron, patron, patron, patron, patron);
    }
    const [items] = await pool.execute(
      `SELECT c.id_cita, c.id_paciente, c.id_profesional, c.id_servicio, c.fecha, c.hora, c.motivo, c.estado,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad, s.nombre_servicio AS servicio, COALESCE(s.precio, 0) AS precio,
              CONCAT_WS(' · ', CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma),
                DATE_FORMAT(c.fecha, '%Y-%m-%d'), TIME_FORMAT(c.hora, '%H:%i')) AS descripcion_cita
         FROM CITAS c
         INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = COALESCE(s.id_especialidad, pr.id_especialidad)
        WHERE ${filtros.join(" AND ")}
        ORDER BY c.fecha DESC, c.hora DESC, c.id_cita DESC LIMIT 50`,
      parametros
    );
    return res.json({ items });
  } catch (error) {
    return next(error);
  }
}

async function listarPacientesDisponibles(req, res, next) {
  try {
    asegurarAccesoClinicoAtenciones(req);
    const idProfesional = asegurarProfesionalConfigurado(req);
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const filtros = [];
    const parametros = [];
    if (idProfesional) {
      filtros.push("EXISTS (SELECT 1 FROM PACIENTE_PROFESIONALES pp WHERE pp.id_paciente = p.id_paciente AND pp.id_profesional = ? AND pp.activo = 1)");
      parametros.push(idProfesional);
    }
    if (q) {
      const patron = `%${q}%`;
      filtros.push("(p.nombre LIKE ? OR p.apellido_pa LIKE ? OR p.apellido_ma LIKE ? OR p.ci LIKE ? OR p.telefono LIKE ?)");
      parametros.push(patron, patron, patron, patron, patron);
    }
    const condicion = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";
    const [items] = await pool.execute(
      `SELECT p.id_paciente, p.nombre, p.apellido_pa, p.apellido_ma, p.ci, p.telefono,
              CONCAT_WS(' ', p.nombre, p.apellido_pa, p.apellido_ma) AS paciente
         FROM PACIENTES p
         ${condicion}
        ORDER BY p.nombre, p.apellido_pa, p.id_paciente LIMIT 50`,
      parametros
    );
    return res.json({ items });
  } catch (error) {
    return next(error);
  }
}

async function crearAtencion(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    asegurarAccesoClinicoAtenciones(req);
    validarCampos(req.body, [
      "id_cita", "id_paciente", "id_profesional", "id_servicio",
      "fecha_consulta", "motivo", "diagnostico", "observacion"
    ]);
    const tieneCita = req.body.id_cita !== undefined && req.body.id_cita !== null && String(req.body.id_cita).trim() !== "";
    let idCita = tieneCita ? enteroPositivo(req.body.id_cita) : null;
    if (tieneCita && !idCita) throw errorHttp("Seleccione una cita válida.", 400);

    const fechaConsulta = fechaValida(req.body.fecha_consulta, "consulta");
    const motivo = texto(req.body.motivo, "motivo de consulta", { requerido: true, maximo: 150 });
    const diagnostico = texto(req.body.diagnostico, "diagnóstico", { requerido: true, maximo: 150 });
    const observacion = texto(req.body.observacion, "observaciones", { maximo: 200 });

    await conexion.beginTransaction();
    let costoConsulta = 0;

    if (idCita) {
      const [citas] = await conexion.execute(
        `SELECT c.id_cita, c.id_paciente, c.id_profesional, c.id_servicio, c.estado, COALESCE(s.precio, 0) AS precio_servicio
           FROM CITAS c LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
          WHERE c.id_cita = ? LIMIT 1 FOR UPDATE`,
        [idCita]
      );
      if (!citas.length) throw errorHttp("La cita seleccionada no existe.", 400);
      const cita = citas[0];
      if (String(cita.estado || "").toLowerCase() === "cancelada") {
        throw errorHttp("No se puede registrar una atención para una cita cancelada.", 409);
      }
      if (req.body.id_paciente && Number(req.body.id_paciente) !== Number(cita.id_paciente)) {
        throw errorHttp("La cita seleccionada no pertenece al paciente indicado.", 400);
      }
      const [yaConsultada] = await conexion.execute(
        "SELECT id_consulta FROM CONSULTAS WHERE id_cita = ? LIMIT 1",
        [idCita]
      );
      if (yaConsultada.length) {
        throw errorHttp("La cita seleccionada ya tiene una consulta médica registrada.", 409);
      }
      await autorizarProfesional(req, cita.id_profesional, cita.id_paciente, conexion);
      if (req.body.id_servicio !== undefined && req.body.id_servicio !== null && String(req.body.id_servicio).trim() !== "") {
        const idServReq = enteroPositivo(req.body.id_servicio);
        if (!idServReq) throw errorHttp("Seleccione un servicio válido.", 400);
        await asegurarServicioDeProfesional(idServReq, asegurarProfesionalConfigurado(req) || cita.id_profesional, conexion);
      }
      await asegurarServicioDeProfesional(cita.id_servicio, cita.id_profesional, conexion);
      costoConsulta = Number(cita.precio_servicio || 0);
      await conexion.execute("UPDATE CITAS SET estado = 'Atendida' WHERE id_cita = ?", [idCita]);
    } else {
      const idPaciente = enteroPositivo(req.body.id_paciente);
      const idProfesional = enteroPositivo(req.body.id_profesional);
      const idServicio = enteroPositivo(req.body.id_servicio);
      if (!idPaciente) throw errorHttp("Seleccione un paciente válido.", 400);
      if (!idProfesional) throw errorHttp("Seleccione el profesional responsable.", 400);
      if (!idServicio) throw errorHttp("Seleccione el servicio de la consulta.", 400);
      await autorizarProfesional(req, idProfesional);

      const [[paciente]] = await conexion.execute("SELECT id_paciente FROM PACIENTES WHERE id_paciente = ? LIMIT 1", [idPaciente]);
      if (!paciente) throw errorHttp("El paciente seleccionado no existe.", 400);
      const idProfPropio = asegurarProfesionalConfigurado(req);
      if (idProfPropio) {
        await asegurarPacienteDeProfesional(idPaciente, idProfPropio, conexion);
      }
      const [[profesional]] = await conexion.execute(
        "SELECT id_profesional, COALESCE(estado, 'Activo') AS estado FROM PROFESIONALES WHERE id_profesional = ? LIMIT 1",
        [idProfesional]
      );
      if (!profesional) throw errorHttp("El profesional seleccionado no existe.", 400);
      if (String(profesional.estado).toLowerCase() !== "activo") {
        throw errorHttp("El profesional seleccionado está inactivo.", 409);
      }
      const [[servicio]] = await conexion.execute(
        "SELECT id_servicio, id_especialidad, precio, COALESCE(estado, 'Activo') AS estado FROM SERVICIOS WHERE id_servicio = ? LIMIT 1",
        [idServicio]
      );
      if (!servicio) throw errorHttp("El servicio seleccionado no existe.", 400);
      if (String(servicio.estado).toLowerCase() !== "activo") {
        throw errorHttp("El servicio seleccionado está inactivo.", 409);
      }
      const espsProf = await obtenerEspecialidadesDeProfesionalPorId(idProfesional, conexion);
      if (!servicio.id_especialidad || !espsProf.includes(Number(servicio.id_especialidad))) {
        throw errorHttp("El servicio seleccionado no corresponde a la especialidad del profesional.", 403);
      }

      if (!idProfPropio) {
        await conexion.execute(
          `INSERT IGNORE INTO PACIENTE_PROFESIONALES (id_paciente, id_profesional, es_principal, activo, observaciones)
           VALUES (?, ?, 0, 1, 'Asignación desde consulta médica')`,
          [idPaciente, idProfesional]
        );
      }

      const [citaCreada] = await conexion.execute(
        `INSERT INTO CITAS (id_paciente, id_profesional, id_servicio, fecha, hora, motivo, estado)
         VALUES (?, ?, ?, COALESCE(?, CURDATE()), CURTIME(), ?, 'Atendida')`,
        [idPaciente, idProfesional, idServicio, fechaConsulta, motivo]
      );
      idCita = citaCreada.insertId;
      costoConsulta = Number(servicio.precio || 0);
    }

    const [resultado] = await conexion.execute(
      `INSERT INTO CONSULTAS (fecha_consulta, motivo, diagnostico, observacion, id_cita)
       VALUES (COALESCE(?, CURDATE()), ?, ?, ?, ?)`,
      [fechaConsulta, motivo, diagnostico, observacion, idCita]
    );
    const idConsulta = resultado.insertId;
    await conexion.execute(
      `INSERT INTO ATENCION_FLUJOS
        (id_consulta, etapa_consulta, etapa_indicaciones, sin_indicaciones, etapa_pago, estado_atencion)
       VALUES (?, 'COMPLETADA', 'PENDIENTE', 0, 'PENDIENTE', 'EN_CONSULTA')`,
      [idConsulta]
    );
    await conexion.execute(
      `INSERT INTO CUENTAS_ATENCION
        (id_consulta, costo_consulta, costo_medicamentos, costo_tratamientos, total, monto_pagado, estado, id_usuario_genera, fecha_generacion)
       VALUES (?, ?, 0, 0, ?, 0, 'Pendiente', ?, NOW())`,
      [idConsulta, costoConsulta, costoConsulta, req.usuario.id_usuario]
    );
    await registrarAuditoria({
      req,
      accion: "REGISTRAR_CONSULTA",
      modulo: "consultas",
      idRegistro: idConsulta,
      descripcion: `Consulta médica #${idConsulta} registrada (cita #${idCita})`,
      detalle: { id_cita: idCita, motivo, diagnostico, costo_consulta: costoConsulta }
    }, conexion);
    await conexion.commit();
    return res.status(201).json({
      mensaje: "Consulta registrada. Ya puede completar medicamentos, tratamientos e importe de la atención.",
      id: idConsulta
    });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function actualizarAtencion(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    asegurarAccesoClinicoAtenciones(req);
    validarCampos(req.body, ["fecha_consulta", "motivo", "diagnostico", "observacion", "id_profesional", "id_servicio"]);
    const idConsulta = enteroPositivo(req.params.id);
    if (!idConsulta) throw errorHttp("Identificador inválido.", 400);

    const fechaConsulta = fechaValida(req.body.fecha_consulta, "consulta", true);
    const motivo = texto(req.body.motivo, "motivo de consulta", { requerido: true, maximo: 150 });
    const diagnostico = texto(req.body.diagnostico, "diagnóstico", { requerido: true, maximo: 150 });
    const observacion = texto(req.body.observacion, "observaciones", { maximo: 200 });

    await conexion.beginTransaction();
    const atencion = await obtenerConsultaAtencion(idConsulta, conexion, true);
    if (!atencion) throw errorHttp("No se encontró la consulta solicitada.", 404);
    await autorizarProfesional(req, atencion.id_profesional, atencion.id_paciente, conexion);
    await asegurarServicioDeProfesional(atencion.id_servicio, asegurarProfesionalConfigurado(req), conexion);

    const nuevoProfesional = req.body.id_profesional !== undefined && req.body.id_profesional !== ""
      ? enteroPositivo(req.body.id_profesional)
      : atencion.id_profesional;
    const nuevoServicio = req.body.id_servicio !== undefined && req.body.id_servicio !== ""
      ? enteroPositivo(req.body.id_servicio)
      : atencion.id_servicio;
    if (!nuevoProfesional) throw errorHttp("Seleccione un profesional válido.", 400);
    if (!nuevoServicio) throw errorHttp("Seleccione un servicio válido.", 400);
    await autorizarProfesional(req, nuevoProfesional);

    if (Number(nuevoProfesional) !== Number(atencion.id_profesional)) {
      const [[prof]] = await conexion.execute("SELECT id_profesional FROM PROFESIONALES WHERE id_profesional = ? LIMIT 1", [nuevoProfesional]);
      if (!prof) throw errorHttp("El profesional seleccionado no existe.", 400);
    }

    let costoConsulta = Number(atencion.costo_consulta || 0);
    if (Number(nuevoServicio) !== Number(atencion.id_servicio) || Number(nuevoProfesional) !== Number(atencion.id_profesional)) {
      if (Number(nuevoServicio) !== Number(atencion.id_servicio) && Number(atencion.monto_pagado || 0) > 0) {
        throw errorHttp("No se puede cambiar el servicio porque la consulta ya tiene pagos registrados.", 409);
      }
      const [[serv]] = await conexion.execute(
        "SELECT id_servicio, id_especialidad, precio, COALESCE(estado, 'Activo') AS estado FROM SERVICIOS WHERE id_servicio = ? LIMIT 1",
        [nuevoServicio]
      );
      if (!serv) throw errorHttp("El servicio seleccionado no existe.", 400);
      const espsProf = await obtenerEspecialidadesDeProfesionalPorId(nuevoProfesional, conexion);
      if (!serv.id_especialidad || !espsProf.includes(Number(serv.id_especialidad))) {
        throw errorHttp("El servicio seleccionado no corresponde a la especialidad del profesional.", 403);
      }
      if (Number(nuevoServicio) !== Number(atencion.id_servicio)) {
        if (String(serv.estado).toLowerCase() !== "activo") {
          throw errorHttp("El servicio seleccionado está inactivo.", 409);
        }
        costoConsulta = Number(serv.precio || 0);
      }
    }

    await conexion.execute(
      `UPDATE CONSULTAS
          SET fecha_consulta = ?, motivo = ?, diagnostico = ?, observacion = ?
        WHERE id_consulta = ?`,
      [fechaConsulta, motivo, diagnostico, observacion, idConsulta]
    );

    if (atencion.id_cita && (Number(nuevoProfesional) !== Number(atencion.id_profesional) || Number(nuevoServicio) !== Number(atencion.id_servicio))) {
      await conexion.execute(
        "UPDATE CITAS SET id_profesional = ?, id_servicio = ? WHERE id_cita = ?",
        [nuevoProfesional, nuevoServicio, atencion.id_cita]
      );
      const costoMeds = Number(atencion.costo_medicamentos || 0);
      const costoTrats = Number(atencion.costo_tratamientos || 0);
      const total = Number((costoConsulta + costoMeds + costoTrats).toFixed(2));
      const pagado = Number(atencion.monto_pagado || 0);
      const estado = estadoCuenta(total, pagado);
      await conexion.execute(
        `UPDATE CUENTAS_ATENCION
            SET costo_consulta = ?, total = ?, estado = ?
          WHERE id_consulta = ?`,
        [costoConsulta, total, estado, idConsulta]
      );
    }

    await registrarAuditoria({
      req,
      accion: "MODIFICAR_CONSULTA",
      modulo: "consultas",
      idRegistro: idConsulta,
      descripcion: `Consulta médica #${idConsulta} actualizada`,
      detalle: { fecha_consulta: fechaConsulta, motivo, diagnostico, id_servicio: nuevoServicio }
    }, conexion);

    await conexion.commit();
    return res.json({ mensaje: "Consulta médica actualizada correctamente." });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function obtenerHistorialPaciente(req, res, next) {
  try {
    const idPaciente = enteroPositivo(req.params.id);
    if (!idPaciente) throw errorHttp("Identificador de paciente inválido.", 400);

    const idProfPropio = asegurarProfesionalConfigurado(req);
    const esRecep = esRecepcionista(req.usuario);

    const [[paciente]] = await pool.execute(
      `SELECT id_paciente, nombre, apellido_pa, apellido_ma, ci, telefono, fecha_nacimiento, direccion, sexo,
              CONCAT_WS(' ', nombre, apellido_pa, apellido_ma) AS paciente
         FROM PACIENTES WHERE id_paciente = ? LIMIT 1`,
      [idPaciente]
    );
    if (!paciente) throw errorHttp("No se encontró el paciente solicitado.", 404);

    if (idProfPropio) {
      await asegurarPacienteDeProfesional(idPaciente, idProfPropio, pool);
    }

    const desde = typeof req.query.desde === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde) ? req.query.desde : null;
    const hasta = typeof req.query.hasta === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.hasta) ? req.query.hasta : null;
    const idProfFiltro = req.query.id_profesional ? enteroPositivo(req.query.id_profesional) : null;
    const idEspFiltro = req.query.id_especialidad ? enteroPositivo(req.query.id_especialidad) : null;
    if (req.query.id_profesional && !idProfFiltro) throw errorHttp("El profesional indicado no es válido.", 400);
    if (req.query.id_especialidad && !idEspFiltro) throw errorHttp("La especialidad indicada no es válida.", 400);

    if (idProfPropio) {
      const idsEspecialidad = await obtenerEspecialidadesProfesional(req.usuario);
      if (idProfFiltro && Number(idProfFiltro) !== Number(idProfPropio)) {
        throw errorHttp("No tiene autorización para consultar historiales de otro profesional.", 403);
      }
      if (idEspFiltro) {
        if (!idsEspecialidad.includes(Number(idEspFiltro))) {
          throw errorHttp("No tiene autorización para consultar historiales de otra especialidad.", 403);
        }
      }
    }

    let asignaciones = [];
    if (!idProfPropio) {
      const [asig] = await pool.execute(
        `SELECT pp.id_asignacion, pp.id_profesional, pp.es_principal, pp.activo,
                CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
                e.nombre AS especialidad
           FROM PACIENTE_PROFESIONALES pp
           INNER JOIN PROFESIONALES pr ON pr.id_profesional = pp.id_profesional
           LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
          WHERE pp.id_paciente = ? AND pp.activo = 1
          ORDER BY pp.es_principal DESC, pr.nombre`,
        [idPaciente]
      );
      asignaciones = asig.map((a) => ({ ...a, es_principal: Boolean(a.es_principal), activo: Boolean(a.activo) }));
    }

    let pagos = [];
    if (tienePermiso(req.usuario, "pagos:read") || tienePermiso(req.usuario, "atenciones:read")) {
      const filtroPagos = idProfPropio ? " AND COALESCE(c.id_profesional, co_c.id_profesional) = ?" : "";
      const paramsPagos = idProfPropio ? [idPaciente, idProfPropio] : [idPaciente];
      const [pg] = await pool.execute(
        `SELECT pa.id_pago, pa.fecha_pago, pa.monto, pa.metodo_pago, pa.estado, pa.id_consulta,
                pa.numero_comprobante,
                COALESCE(NULLIF(pa.concepto, ''), s.nombre_servicio, 'Pago de servicio médico') AS concepto,
                COALESCE(s.nombre_servicio, '—') AS servicio,
                CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional
           FROM PAGOS pa
           LEFT JOIN CITAS c ON c.id_cita = pa.id_cita
           LEFT JOIN CONSULTAS co ON co.id_consulta = pa.id_consulta
           LEFT JOIN CITAS co_c ON co_c.id_cita = co.id_cita
           LEFT JOIN PROFESIONALES pr ON pr.id_profesional = COALESCE(c.id_profesional, co_c.id_profesional)
           LEFT JOIN SERVICIOS s ON s.id_servicio = COALESCE(pa.id_servicio, c.id_servicio, co_c.id_servicio)
          WHERE pa.id_paciente = ?${filtroPagos}
          ORDER BY pa.fecha_pago DESC, pa.id_pago DESC`,
        paramsPagos
      );
      pagos = pg;
    }

    // Recepción solo visualiza datos básicos, citas y estado de pagos; nunca información médica confidencial.
    if (esRecep) {
      const [citas] = await pool.execute(
        `SELECT c.id_cita, c.fecha, c.hora, c.estado,
                CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
                e.nombre AS especialidad, s.nombre_servicio AS servicio
           FROM CITAS c
           INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
           LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
           LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
          WHERE c.id_paciente = ?
          ORDER BY c.fecha DESC, c.hora DESC`,
        [idPaciente]
      );
      return res.json({
        solo_administrativo: true,
        paciente,
        asignaciones,
        citas,
        consultas: [],
        historial_medico: [],
        pagos
      });
    }

    const condsConsultas = ["c.id_paciente = ?"];
    const paramsConsultas = [idPaciente];
    if (idProfPropio) {
      condsConsultas.push("c.id_profesional = ?");
      paramsConsultas.push(idProfPropio);
      const idsEspecialidad = await obtenerEspecialidadesProfesional(req.usuario);
      condsConsultas.push(`s.id_especialidad IN (${idsEspecialidad.map(() => "?").join(", ")})`);
      paramsConsultas.push(...idsEspecialidad);
    } else {
      if (idProfFiltro) { condsConsultas.push("c.id_profesional = ?"); paramsConsultas.push(idProfFiltro); }
      if (idEspFiltro) { condsConsultas.push("pr.id_especialidad = ?"); paramsConsultas.push(idEspFiltro); }
    }
    if (desde) { condsConsultas.push("co.fecha_consulta >= ?"); paramsConsultas.push(desde); }
    if (hasta) { condsConsultas.push("co.fecha_consulta <= ?"); paramsConsultas.push(hasta); }

    const [consultas] = await pool.execute(
      `SELECT co.id_consulta, co.fecha_consulta, co.motivo, co.diagnostico, co.observacion, co.id_cita,
              c.id_profesional, c.id_servicio, pr.id_especialidad,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad, s.nombre_servicio AS servicio,
              af.etapa_consulta, af.etapa_indicaciones, af.etapa_pago,
              COALESCE(ca.total, s.precio, 0) AS total,
              COALESCE(ca.monto_pagado, 0) AS monto_pagado,
              COALESCE(ca.estado, 'Pendiente') AS estado_pago
         FROM CONSULTAS co
         INNER JOIN CITAS c ON c.id_cita = co.id_cita
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = c.id_profesional
         LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = COALESCE(s.id_especialidad, pr.id_especialidad)
         LEFT JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
         LEFT JOIN CUENTAS_ATENCION ca ON ca.id_consulta = co.id_consulta
        WHERE ${condsConsultas.join(" AND ")}
        ORDER BY co.fecha_consulta DESC, co.id_consulta DESC`,
      paramsConsultas
    );

    const idsConsulta = consultas.map((c) => c.id_consulta);
    const medsPorConsulta = new Map();
    const tratsPorConsulta = new Map();
    const recetasPorConsulta = new Map();
    if (idsConsulta.length) {
      const marcas = idsConsulta.map(() => "?").join(", ");
      const [[meds], [trats], [recs]] = await Promise.all([
        pool.execute(
          `SELECT cm.id_consulta, m.nombre AS medicamento, cm.cantidad, cm.precio_unitario, cm.dosis, cm.frecuencia, cm.duracion
             FROM CONSULTA_MEDICAMENTOS cm
             INNER JOIN MEDICAMENTOS m ON m.id_medicamento = cm.id_medicamento
            WHERE cm.id_consulta IN (${marcas})
            ORDER BY cm.id_consulta_medicamento`,
          idsConsulta
        ),
        pool.execute(
          `SELECT id_consulta, id_catalogo_tratamiento, nombre_tratamiento, duracion, sesiones, costo
             FROM CONSULTA_TRATAMIENTOS
            WHERE id_consulta IN (${marcas})
            ORDER BY id_consulta_tratamiento`,
          idsConsulta
        ),
        pool.execute(
          `SELECT id_receta, id_consulta, fecha, indicaciones
             FROM RECETAS
            WHERE id_consulta IN (${marcas})
            ORDER BY id_receta DESC`,
          idsConsulta
        )
      ]);
      meds.forEach((m) => {
        if (!medsPorConsulta.has(m.id_consulta)) medsPorConsulta.set(m.id_consulta, []);
        medsPorConsulta.get(m.id_consulta).push(m);
      });
      trats.forEach((t) => {
        if (!tratsPorConsulta.has(t.id_consulta)) tratsPorConsulta.set(t.id_consulta, []);
        tratsPorConsulta.get(t.id_consulta).push(t);
      });
      recs.forEach((r) => {
        if (!recetasPorConsulta.has(r.id_consulta)) recetasPorConsulta.set(r.id_consulta, []);
        recetasPorConsulta.get(r.id_consulta).push(r);
      });
    }

    const consultasEnriquecidas = consultas.map((c) => ({
      ...c,
      medicamentos: medsPorConsulta.get(c.id_consulta) || [],
      tratamientos: tratsPorConsulta.get(c.id_consulta) || [],
      recetas: recetasPorConsulta.get(c.id_consulta) || []
    }));

    let historialMedico = [];
    if (tienePermiso(req.usuario, "historial-medico:read")) {
      const condsHM = ["h.id_paciente = ?"];
      const paramsHM = [idPaciente];
      if (idProfPropio) {
        condsHM.push("h.id_profesional = ?");
        paramsHM.push(idProfPropio);
      } else {
        if (idProfFiltro) { condsHM.push("h.id_profesional = ?"); paramsHM.push(idProfFiltro); }
        if (idEspFiltro) { condsHM.push("pr.id_especialidad = ?"); paramsHM.push(idEspFiltro); }
      }
      if (desde) { condsHM.push("h.fecha >= ?"); paramsHM.push(desde); }
      if (hasta) { condsHM.push("h.fecha <= ?"); paramsHM.push(hasta); }
      const [hm] = await pool.execute(
        `SELECT h.id_historial, h.fecha, h.antecedentes, h.alergias, h.observaciones,
                h.id_profesional, pr.id_especialidad, e.nombre AS especialidad,
                CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional
           FROM HISTORIAL_MEDICO h
           LEFT JOIN PROFESIONALES pr ON pr.id_profesional = h.id_profesional
           LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
          WHERE ${condsHM.join(" AND ")}
          ORDER BY h.fecha DESC, h.id_historial DESC`,
        paramsHM
      );
      historialMedico = hm;
    }

    return res.json({
      solo_administrativo: false,
      paciente,
      asignaciones,
      consultas: consultasEnriquecidas,
      historial_medico: historialMedico,
      pagos
    });
  } catch (error) {
    return next(error);
  }
}

async function guardarIndicaciones(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    asegurarAccesoClinicoAtenciones(req);
    validarCampos(req.body, [
      "medicamentos", "tratamientos", "sin_indicaciones", "justificacion",
      "emitir_receta", "indicaciones_receta", "costo_consulta", "observacion_importe"
    ]);
    const idConsulta = enteroPositivo(req.params.id);
    if (!idConsulta) throw errorHttp("Identificador inválido.", 400);
    if (req.body.sin_indicaciones !== undefined && typeof req.body.sin_indicaciones !== "boolean") {
      throw errorHttp("La opción sin indicaciones no es válida.", 400);
    }
    if (req.body.emitir_receta !== undefined && typeof req.body.emitir_receta !== "boolean") {
      throw errorHttp("La opción de receta no es válida.", 400);
    }
    const medicamentos = validarMedicamentos(req.body.medicamentos);
    const tratamientos = validarTratamientos(req.body.tratamientos);
    const sinIndicaciones = req.body.sin_indicaciones === true;
    const justificacion = texto(req.body.justificacion, "justificación", { maximo: 500 });
    const emitirReceta = req.body.emitir_receta === true;
    const indicacionesReceta = texto(req.body.indicaciones_receta, "indicaciones de receta", { maximo: 250 });
    const observacionImporte = texto(req.body.observacion_importe, "observación económica", { maximo: 300 });
    const tieneCostoConsulta = req.body.costo_consulta !== undefined && req.body.costo_consulta !== null && req.body.costo_consulta !== "";
    const costoConsultaBody = tieneCostoConsulta ? montoValido(req.body.costo_consulta, "importe del servicio", { permitirCero: true }) : null;

    if (sinIndicaciones) {
      if (medicamentos.length || tratamientos.length) throw errorHttp("No combine la justificación sin indicaciones con registros clínicos.", 400);
      if (!justificacion || justificacion.length < 3) throw errorHttp("Explique por qué no corresponden medicamentos ni tratamientos.", 400);
      if (emitirReceta) throw errorHttp("No se puede emitir receta sin medicamentos indicados.", 400);
    } else if (!medicamentos.length && !tratamientos.length) {
      throw errorHttp("Registre al menos un medicamento o tratamiento, o marque que no corresponde con su justificación.", 400);
    }
    if (emitirReceta && !medicamentos.length) throw errorHttp("Registre al menos un medicamento antes de emitir la receta.", 400);

    await conexion.beginTransaction();
    const atencion = await obtenerConsultaAtencion(idConsulta, conexion, true);
    if (!atencion) throw errorHttp("No se encontró la atención solicitada.", 404);
    await autorizarProfesional(req, atencion.id_profesional, atencion.id_paciente, conexion);
    await asegurarServicioDeProfesional(atencion.id_servicio, asegurarProfesionalConfigurado(req), conexion);
    if (atencion.etapa_consulta !== "COMPLETADA") throw errorHttp("La consulta médica debe estar finalizada antes de continuar.", 409);
    if (atencion.etapa_indicaciones === "COMPLETADA") {
      throw errorHttp("Los medicamentos, tratamientos y el importe ya fueron finalizados; consulte el registro para conservar su trazabilidad.", 409);
    }

    const espsProf = await obtenerEspecialidadesDeProfesionalPorId(atencion.id_profesional, conexion);

    let costoMedicamentos = 0;
    for (const medicamento of medicamentos) {
      const [existentes] = await conexion.execute(
        `SELECT id_medicamento, cantidad, precio FROM MEDICAMENTOS
          WHERE id_medicamento = ? LIMIT 1 FOR UPDATE`,
        [medicamento.id_medicamento]
      );
      if (!existentes.length) throw errorHttp("Uno de los medicamentos seleccionados ya no existe.", 400);
      const existente = existentes[0];
      const precio = medicamento.precio_unitario !== null ? medicamento.precio_unitario : Number(existente.precio || 0);
      if (existente.cantidad !== null && existente.cantidad !== undefined) {
        const disponible = Number(existente.cantidad);
        if (!Number.isSafeInteger(disponible) || disponible < medicamento.cantidad) {
          throw errorHttp("No hay existencias suficientes para uno de los medicamentos seleccionados.", 409);
        }
        await conexion.execute(
          "UPDATE MEDICAMENTOS SET cantidad = cantidad - ? WHERE id_medicamento = ?",
          [medicamento.cantidad, medicamento.id_medicamento]
        );
      }
      await conexion.execute(
        `INSERT INTO CONSULTA_MEDICAMENTOS
          (id_consulta, id_medicamento, cantidad, dosis, frecuencia, duracion, indicaciones, observaciones, precio_unitario)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [idConsulta, medicamento.id_medicamento, medicamento.cantidad, medicamento.dosis,
          medicamento.frecuencia, medicamento.duracion, medicamento.indicaciones,
          medicamento.observaciones, precio]
      );
      costoMedicamentos += medicamento.cantidad * precio;
    }

    let costoTratamientos = 0;
    for (const tratamiento of tratamientos) {
      let idCatalogo = tratamiento.id_catalogo_tratamiento || null;
      let nombreFinal = tratamiento.nombre;
      let descripcionFinal = tratamiento.descripcion;
      let costoFinal = tratamiento.costo;

      if (idCatalogo) {
        const [[cat]] = await conexion.execute(
          `SELECT id_catalogo_tratamiento, nombre, descripcion, id_especialidad, id_profesional, precio, estado
             FROM CATALOGO_TRATAMIENTOS
            WHERE id_catalogo_tratamiento = ? LIMIT 1`,
          [idCatalogo]
        );
        if (!cat) throw errorHttp("Uno de los tratamientos seleccionados no existe en el catálogo.", 400);
        if (String(cat.estado || "").toLowerCase() !== "activo") {
          throw errorHttp("Uno de los tratamientos seleccionados está inactivo.", 409);
        }
        if (
          !espsProf.includes(Number(cat.id_especialidad)) ||
          (cat.id_profesional !== null && Number(cat.id_profesional) !== Number(atencion.id_profesional))
        ) {
          throw errorHttp("No puede registrar tratamientos que corresponden a otra especialidad o profesional.", 403);
        }
        nombreFinal = nombreFinal || cat.nombre;
        if (!descripcionFinal && cat.descripcion) descripcionFinal = cat.descripcion;
        if (costoFinal === 0 && Number(cat.precio || 0) > 0 && req.body.tratamientos?.every((t) => t.costo === undefined)) {
          costoFinal = Number(cat.precio || 0);
        }
      } else if (nombreFinal && espsProf.length) {
        const marcasEsp = espsProf.map(() => "?").join(", ");
        const [[propio]] = await conexion.execute(
          `SELECT id_catalogo_tratamiento
             FROM CATALOGO_TRATAMIENTOS
            WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(?))
              AND id_especialidad IN (${marcasEsp})
              AND (id_profesional IS NULL OR id_profesional = ?)
              AND LOWER(COALESCE(estado, 'activo')) = 'activo'
            LIMIT 1`,
          [nombreFinal, ...espsProf, atencion.id_profesional]
        );
        if (propio) {
          idCatalogo = propio.id_catalogo_tratamiento;
        } else {
          const [[ajeno]] = await conexion.execute(
            `SELECT id_catalogo_tratamiento
               FROM CATALOGO_TRATAMIENTOS
              WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(?))
                AND id_especialidad NOT IN (${marcasEsp})
              LIMIT 1`,
            [nombreFinal, ...espsProf]
          );
          if (ajeno) {
            throw errorHttp("El tratamiento indicado pertenece exclusivamente a otra especialidad.", 403);
          }
        }
      }

      await conexion.execute(
        `INSERT INTO CONSULTA_TRATAMIENTOS
          (id_consulta, id_catalogo_tratamiento, nombre_tratamiento, descripcion, duracion, sesiones, observaciones, costo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [idConsulta, idCatalogo, nombreFinal, descripcionFinal, tratamiento.duracion,
          tratamiento.sesiones, tratamiento.observaciones, costoFinal]
      );
      costoTratamientos += costoFinal;
    }

    let idReceta = null;
    if (emitirReceta) {
      const [resultado] = await conexion.execute(
        `INSERT INTO RECETAS (fecha, indicaciones, id_paciente, id_profesional, id_consulta)
         VALUES (CURDATE(), ?, ?, ?, ?)`,
        [indicacionesReceta, atencion.id_paciente, atencion.id_profesional, idConsulta]
      );
      idReceta = resultado.insertId;
    }

    const costoConsulta = costoConsultaBody !== null
      ? costoConsultaBody
      : (Number(atencion.costo_consulta === null || atencion.costo_consulta === undefined
        ? atencion.precio_servicio : atencion.costo_consulta) || 0);
    const montoPagado = Number(atencion.monto_pagado || 0);
    costoMedicamentos = Number(costoMedicamentos.toFixed(2));
    costoTratamientos = Number(costoTratamientos.toFixed(2));
    const total = Number((costoConsulta + costoMedicamentos + costoTratamientos).toFixed(2));
    const estadoCta = montoPagado > 0 ? estadoCuenta(total, montoPagado) : "Pendiente";
    const etapaPago = (montoPagado > 0 && estadoCta === "Pagado") ? "COMPLETADA" : (montoPagado > 0 ? "EN_PROCESO" : "PENDIENTE");

    await conexion.execute(
      `INSERT INTO CUENTAS_ATENCION
        (id_consulta, costo_consulta, costo_medicamentos, costo_tratamientos, total, monto_pagado, estado, id_usuario_genera, fecha_generacion, observacion_importe)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
       ON DUPLICATE KEY UPDATE
         costo_consulta = VALUES(costo_consulta),
         costo_medicamentos = VALUES(costo_medicamentos),
         costo_tratamientos = VALUES(costo_tratamientos),
         total = VALUES(total),
         monto_pagado = VALUES(monto_pagado),
         estado = VALUES(estado),
         id_usuario_genera = VALUES(id_usuario_genera),
         fecha_generacion = NOW(),
         observacion_importe = VALUES(observacion_importe)`,
      [idConsulta, costoConsulta, costoMedicamentos, costoTratamientos, total, montoPagado, estadoCta, req.usuario.id_usuario, observacionImporte]
    );
    await conexion.execute(
      `UPDATE ATENCION_FLUJOS
          SET etapa_indicaciones = 'COMPLETADA', sin_indicaciones = ?,
              justificacion_sin_indicaciones = ?, etapa_pago = ?,
              estado_atencion = ?
        WHERE id_consulta = ?`,
      [sinIndicaciones ? 1 : 0, sinIndicaciones ? justificacion : null, etapaPago, etapaPago === "COMPLETADA" ? "PAGADA" : "FINALIZADA", idConsulta]
    );
    await registrarAuditoria({
      req,
      accion: "GENERAR_IMPORTE_ATENCION",
      modulo: "atenciones",
      idRegistro: idConsulta,
      descripcion: `Indicaciones e importe generados para consulta #${idConsulta} (Total: ${total.toFixed(2)} Bs, Estado: ${estadoCta})`,
      detalle: { costo_consulta: costoConsulta, costo_medicamentos: costoMedicamentos, costo_tratamientos: costoTratamientos, total, id_receta: idReceta }
    }, conexion);

    await conexion.commit();
    return res.json({
      mensaje: "Indicaciones registradas y cuenta pendiente generada para cobro en Recepción.",
      receta_id: idReceta,
      cuenta: { costo_consulta: costoConsulta, costo_medicamentos: costoMedicamentos, costo_tratamientos: costoTratamientos, total, monto_pagado: montoPagado, pendiente: Math.max(0, Number((total - montoPagado).toFixed(2))), estado: estadoCta }
    });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function registrarPago(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    bloquearCobroProfesional(req.usuario);
    validarCampos(req.body, ["monto", "metodo_pago", "fecha_pago", "concepto"]);
    const idConsulta = enteroPositivo(req.params.id);
    if (!idConsulta) throw errorHttp("Identificador inválido.", 400);
    const monto = montoValido(req.body.monto, "monto", { permitirCero: true });
    const metodo = texto(req.body.metodo_pago, "método de pago", { requerido: true, maximo: 40 });
    const fechaPago = fechaValida(req.body.fecha_pago, "pago");
    const conceptoBody = texto(req.body.concepto, "concepto", { maximo: 180 });

    await conexion.beginTransaction();
    const [[metodoRow]] = await conexion.execute(
      "SELECT nombre FROM METODOS_PAGO WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(?)) AND LOWER(COALESCE(estado, 'activo')) = 'activo' LIMIT 1",
      [metodo]
    );
    if (!metodoRow) {
      throw errorHttp("Seleccione un método de pago activo configurado por Administración.", 400);
    }
    const metodoFinal = metodoRow.nombre;

    const atencion = await obtenerConsultaAtencion(idConsulta, conexion, true);
    if (!atencion) throw errorHttp("No se encontró la atención solicitada.", 404);
    if (atencion.etapa_consulta !== "COMPLETADA" || atencion.etapa_indicaciones !== "COMPLETADA") {
      throw errorHttp("No se puede registrar el cobro hasta que el profesional finalice la consulta e indicaciones.", 409);
    }
    const [cuentas] = await conexion.execute(
      "SELECT total, monto_pagado, estado FROM CUENTAS_ATENCION WHERE id_consulta = ? LIMIT 1 FOR UPDATE",
      [idConsulta]
    );
    if (!cuentas.length) throw errorHttp("No se encontró la cuenta de la atención.", 409);
    const total = Number(cuentas[0].total || 0);
    const pagado = Number(cuentas[0].monto_pagado || 0);
    const pendiente = Number(Math.max(0, total - pagado).toFixed(2));
    const yaPagadoTotal = ["pagado", "completado"].includes(String(cuentas[0].estado || "").toLowerCase()) && pendiente < 0.005;
    if (yaPagadoTotal) throw errorHttp("La atención ya tiene el pago completado.", 409);
    if (total === 0) {
      if (monto !== 0) throw errorHttp("Esta atención no tiene importe pendiente; registre un monto de 0.", 400);
    } else {
      if (monto <= 0) throw errorHttp("El monto pagado debe ser mayor que cero.", 400);
      if (monto - pendiente > 0.004) throw errorHttp("El monto supera el saldo pendiente de la atención.", 400);
    }

    const [duplicados] = await conexion.execute(
      `SELECT id_pago FROM PAGOS
        WHERE id_consulta = ?
          AND fecha_pago = COALESCE(?, CURDATE())
          AND monto = ?
          AND LOWER(TRIM(COALESCE(metodo_pago, ''))) = LOWER(TRIM(?))
          AND LOWER(COALESCE(estado, '')) NOT IN ('anulado', 'cancelado')
        LIMIT 1`,
      [idConsulta, fechaPago, monto, metodoFinal]
    );
    if (duplicados.length) {
      throw errorHttp("Ya existe un pago idéntico registrado para esta atención.", 409);
    }

    const conceptoFinal = conceptoBody || (atencion.servicio ? `Atención: ${atencion.servicio}` : "Pago de atención médica");
    const nuevoPagado = Number((pagado + monto).toFixed(2));
    const nuevoPendiente = Math.max(0, Number((total - nuevoPagado).toFixed(2)));
    const estado = estadoCuenta(total, nuevoPagado);
    const etapaPago = estado === "Pagado" ? "COMPLETADA" : "EN_PROCESO";
    const estadoAtencion = estado === "Pagado" ? "PAGADA" : "FINALIZADA";

    const [resultado] = await conexion.execute(
      `INSERT INTO PAGOS
        (fecha_pago, monto, metodo_pago, estado, id_paciente, id_cita, id_consulta, id_servicio, concepto, fecha_hora_pago, id_usuario_cobra, importe_original, monto_recibido, saldo_pendiente_despues)
       VALUES (COALESCE(?, CURDATE()), ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?)`,
      [fechaPago, monto, metodoFinal, estado, atencion.id_paciente, atencion.id_cita, idConsulta, atencion.id_servicio || null, conceptoFinal, req.usuario.id_usuario, total, monto, nuevoPendiente]
    );
    const comprobante = generarNumeroComprobante(resultado.insertId);
    await conexion.execute("UPDATE PAGOS SET numero_comprobante = ? WHERE id_pago = ?", [comprobante, resultado.insertId]);

    await conexion.execute(
      "UPDATE CUENTAS_ATENCION SET monto_pagado = ?, estado = ? WHERE id_consulta = ?",
      [nuevoPagado, estado, idConsulta]
    );
    await conexion.execute(
      "UPDATE ATENCION_FLUJOS SET etapa_pago = ?, estado_atencion = ? WHERE id_consulta = ?",
      [etapaPago, estadoAtencion, idConsulta]
    );

    await registrarAuditoria({
      req,
      accion: "PROCESAR_COBRO",
      modulo: "pagos",
      idRegistro: resultado.insertId,
      descripcion: `Cobro procesado (${comprobante}) para consulta #${idConsulta}: ${monto.toFixed(2)} Bs (${metodoFinal}) -> ${estado}`,
      detalle: { id_consulta: idConsulta, monto, metodo_pago: metodoFinal, total, saldo_pendiente: nuevoPendiente, comprobante }
    }, conexion);

    await conexion.commit();
    return res.status(201).json({
      mensaje: estado === "Pagado" ? "Cobro confirmado y pago completado." : "Abono parcial registrado correctamente.",
      id: resultado.insertId,
      numero_comprobante: comprobante,
      cuenta: { total, monto_pagado: nuevoPagado, pendiente: nuevoPendiente, estado }
    });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

module.exports = {
  listarAtenciones,
  obtenerAtencion,
  listarPacientesDisponibles,
  listarCitasDisponibles,
  crearAtencion,
  actualizarAtencion,
  obtenerHistorialPaciente,
  guardarIndicaciones,
  registrarPago
};
