"use strict";

const DIAS_SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

// ============================================================
// 1. PANEL DE INICIO PERSONALIZADO (PROFESIONAL / ADMIN)
// ============================================================
async function renderizarInicioPersonalizado() {
  const esProf = esCuentaProfesional();
  const nombre = usuarioActual?.profesional || usuarioActual?.nombre_completo || usuarioActual?.nombre_usuario || "";
  const especialidad = usuarioActual?.especialidad || "";

  const titulo = esProf
    ? `Panel profesional · ${nombre}`
    : "Bienvenido al sistema de la Policlínica Rivera";
  const vista = seccion(titulo);

  const subtitulo = esProf
    ? `Especialidad: ${especialidad || "Sin especialidad"}. Aquí visualiza únicamente sus pacientes asignados, su horario de atención, sus próximas citas y los tratamientos de su especialidad.`
    : "Panel general de administración y recepción. Gestione profesionales, asignación de pacientes, horarios fijos de atención, citas, consultas y catálogo de tratamientos por especialidad.";
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, subtitulo));

  const tarjetas = crear("div", { class: "tarjetas" });
  const etiquetas = esProf
    ? ["Pacientes asignados", "Próximas citas", "Consultas realizadas", "Tratamientos disponibles"]
    : ["Pacientes", "Profesionales", "Citas", "Servicios", "Horarios activos", "Tratamientos catálogo"];

  etiquetas.forEach((etiqueta) => {
    const tarjeta = crear("div", { class: "tarjeta" });
    anexar(tarjeta, crear("span", null, "–"), crear("p", null, etiqueta));
    anexar(tarjetas, tarjeta);
  });
  anexar(vista.raiz, tarjetas);

  const contenedorExtra = crear("div", { id: "dashboard-contenido-extra" });
  anexar(vista.raiz, contenedorExtra);
  contenido.replaceChildren(vista.raiz);

  try {
    const respResumen = await api("/resumen");
    const totales = respResumen.totales || {};
    const valores = esProf
      ? [totales.pacientes, totales.citas_proximas, totales.consultas, totales.tratamientos_disponibles]
      : [totales.pacientes, totales.profesionales, totales.citas, totales.servicios, totales.horarios_activos, totales.tratamientos_disponibles];
    tarjetas.querySelectorAll(".tarjeta span").forEach((span, idx) => {
      span.textContent = ver(valores[idx] ?? 0);
    });
  } catch (_) { /* No bloquea el panel principal. */ }

  if (esProf) {
    await cargarPanelProfesional(contenedorExtra);
  } else if (esCuentaAdmin()) {
    await cargarPanelAdministrador(contenedorExtra);
  }
}

async function cargarPanelProfesional(contenedor) {
  const grid = crear("div", { class: "panel-dashboard-grid" });
  const cardPac = crear("article", { class: "tarjeta-panel" });
  const cardHor = crear("article", { class: "tarjeta-panel" });
  const cardCitas = crear("article", { class: "tarjeta-panel" });
  const cardTrats = crear("article", { class: "tarjeta-panel" });

  anexar(cardPac, crear("h3", null, "Mis pacientes asignados"), crear("p", { class: "estado-resultados" }, "Cargando…"));
  anexar(cardHor, crear("h3", null, "Mi horario de atención"), crear("p", { class: "estado-resultados" }, "Cargando…"));
  anexar(cardCitas, crear("h3", null, "Mis próximas citas"), crear("p", { class: "estado-resultados" }, "Cargando…"));
  anexar(cardTrats, crear("h3", null, "Tratamientos de mi especialidad"), crear("p", { class: "estado-resultados" }, "Cargando…"));
  anexar(grid, cardPac, cardHor, cardCitas, cardTrats);
  contenedor.replaceChildren(grid);

  const [resPac, resHor, resCitas, resTrats] = await Promise.allSettled([
    api("/pacientes?verTodo=1&limit=10"),
    api("/horarios/mi-horario"),
    api("/citas?verTodo=1&limit=10"),
    api("/catalogo-tratamientos?soloActivos=1&limit=10")
  ]);

  // Pacientes asignados
  cardPac.replaceChildren();
  const cabPac = crear("div", { class: "cabecera-panel-inline" });
  const btnPac = crear("button", { type: "button", class: "boton-tabla" }, "Ver todos");
  btnPac.addEventListener("click", () => mostrarModulo("pacientes"));
  anexar(cabPac, crear("h3", null, "Mis pacientes asignados"), btnPac);
  anexar(cardPac, cabPac);
  if (resPac.status === "fulfilled") {
    const pacs = normalizarLista(resPac.value).items;
    if (!pacs.length) {
      anexar(cardPac, crear("p", { class: "estado-resultados" }, "Aún no tiene pacientes asignados."));
    } else {
      const tabla = crear("table");
      anexar(tabla, anexar(crear("thead"), anexar(crear("tr"), crear("th", null, "Paciente"), crear("th", null, "CI"), crear("th", null, "Acciones"))));
      const tbody = crear("tbody");
      pacs.slice(0, 6).forEach((p) => {
        const tr = crear("tr");
        const tdAcc = crear("td", { class: "acciones" });
        const btnHist = crear("button", { type: "button", class: "boton-tabla" }, "Historial");
        btnHist.addEventListener("click", () => abrirHistorialPaciente(p.id_paciente, "inicio"));
        anexar(tdAcc, btnHist);
        anexar(tr, crear("td", null, ver(p.paciente)), crear("td", null, ver(p.ci)), tdAcc);
        anexar(tbody, tr);
      });
      anexar(tabla, tbody);
      anexar(cardPac, anexar(crear("div", { class: "tabla-scroll" }), tabla));
    }
  } else {
    anexar(cardPac, crear("p", { class: "estado-resultados error" }, resPac.reason?.message || "No se pudo cargar."));
  }

  // Horario de atención
  cardHor.replaceChildren();
  const cabHor = crear("div", { class: "cabecera-panel-inline" });
  const disponible = resHor.status === "fulfilled" && resHor.value?.disponible_ahora;
  const badge = crear("span", { class: `insignia-estado ${disponible ? "activo" : "inactivo"}` }, disponible ? "En turno ahora" : "Fuera de turno");
  anexar(cabHor, crear("h3", null, "Mi horario de atención"), badge);
  anexar(cardHor, cabHor);
  if (resHor.status === "fulfilled") {
    const bloques = (resHor.value.items || []).filter((h) => h.activo);
    if (!bloques.length) {
      anexar(cardHor, crear("p", { class: "estado-resultados" }, "No tiene bloques horarios activos configurados."));
    } else {
      const tabla = crear("table");
      anexar(tabla, anexar(crear("thead"), anexar(crear("tr"), crear("th", null, "Día"), crear("th", null, "Horario"), crear("th", null, "Duración"), crear("th", null, "Sucursal"))));
      const tbody = crear("tbody");
      bloques.forEach((h) => {
        const tr = crear("tr");
        anexar(
          tr,
          crear("td", null, ver(h.dia_nombre)),
          crear("td", null, `${String(h.hora_inicio).slice(0, 5)} - ${String(h.hora_fin).slice(0, 5)}`),
          crear("td", null, `${h.duracion_minutos || 30} min`),
          crear("td", null, ver(h.sucursal))
        );
        anexar(tbody, tr);
      });
      anexar(tabla, tbody);
      anexar(cardHor, anexar(crear("div", { class: "tabla-scroll" }), tabla));
    }
  } else {
    anexar(cardHor, crear("p", { class: "estado-resultados error" }, resHor.reason?.message || "No se pudo cargar."));
  }

  // Próximas citas
  cardCitas.replaceChildren();
  const cabCitas = crear("div", { class: "cabecera-panel-inline" });
  const btnCitas = crear("button", { type: "button", class: "boton-tabla" }, "Ir a citas");
  btnCitas.addEventListener("click", () => mostrarModulo("citas"));
  anexar(cabCitas, crear("h3", null, "Mis próximas citas"), btnCitas);
  anexar(cardCitas, cabCitas);
  if (resCitas.status === "fulfilled") {
    const citas = normalizarLista(resCitas.value).items
      .filter((c) => !["cancelada", "atendida", "completada"].includes(String(c.estado || "").toLowerCase()));
    if (!citas.length) {
      anexar(cardCitas, crear("p", { class: "estado-resultados" }, "No tiene citas pendientes o confirmadas."));
    } else {
      anexar(cardCitas, tablaDetalle(
        [["fecha", "Fecha"], ["hora", "Hora"], ["paciente", "Paciente"], ["motivo", "Motivo"], ["estado", "Estado"]],
        citas.slice(0, 6).map((c) => ({ ...c, hora: String(c.hora || "").slice(0, 5) }))
      ));
    }
  } else {
    anexar(cardCitas, crear("p", { class: "estado-resultados error" }, resCitas.reason?.message || "No se pudo cargar."));
  }

  // Tratamientos disponibles
  cardTrats.replaceChildren();
  const cabTrats = crear("div", { class: "cabecera-panel-inline" });
  const btnTrats = crear("button", { type: "button", class: "boton-tabla" }, "Ver catálogo");
  btnTrats.addEventListener("click", () => mostrarModulo("catalogo-tratamientos"));
  anexar(cabTrats, crear("h3", null, "Tratamientos de mi especialidad"), btnTrats);
  anexar(cardTrats, cabTrats);
  if (resTrats.status === "fulfilled") {
    const trats = normalizarLista(resTrats.value).items;
    if (!trats.length) {
      anexar(cardTrats, crear("p", { class: "estado-resultados" }, "No hay tratamientos activos registrados para su especialidad."));
    } else {
      anexar(cardTrats, tablaDetalle(
        [["nombre", "Tratamiento"], ["precio", "Precio (Bs)"]],
        trats.slice(0, 8).map((t) => ({ ...t, precio: numeroMoneda(t.precio).toFixed(2) }))
      ));
    }
  } else {
    anexar(cardTrats, crear("p", { class: "estado-resultados error" }, resTrats.reason?.message || "No se pudo cargar."));
  }
}

async function cargarPanelAdministrador(contenedor) {
  const grid = crear("div", { class: "panel-dashboard-grid" });
  const cardProfs = crear("article", { class: "tarjeta-panel" });
  const cardAcciones = crear("article", { class: "tarjeta-panel" });
  anexar(cardProfs, crear("h3", null, "Profesionales y especialidades"), crear("p", { class: "estado-resultados" }, "Cargando…"));
  anexar(cardAcciones, crear("h3", null, "Accesos de administración"));
  const botones = crear("div", { class: "acciones-formulario" });
  [
    ["Pacientes y asignaciones", "pacientes"],
    ["Horarios de atención", "horarios"],
    ["Citas médicas", "citas"],
    ["Catálogo de tratamientos", "catalogo-tratamientos"],
    ["Usuarios y permisos", "usuarios"]
  ].forEach(([texto, mod]) => {
    const b = crear("button", { type: "button", class: "boton-secundario" }, texto);
    b.addEventListener("click", () => mostrarModulo(mod));
    anexar(botones, b);
  });
  anexar(cardAcciones, crear("p", { class: "descripcion-seccion" }, "Acceso completo a todos los profesionales, pacientes, asignaciones multiespecialidad, horarios y tratamientos."), botones);
  anexar(grid, cardProfs, cardAcciones);
  contenedor.replaceChildren(grid);

  try {
    const resp = await api("/profesionales?verTodo=1&limit=20");
    const profs = normalizarLista(resp).items;
    cardProfs.replaceChildren(
      crear("h3", null, "Profesionales registrados"),
      tablaDetalle([["profesional", "Profesional"], ["especialidad", "Especialidad"], ["area", "Área"]], profs)
    );
  } catch (_) { /* Ignorar */ }
}

// ============================================================
// 2. PACIENTES Y ASIGNACIÓN A PROFESIONALES
// ============================================================
function estadoPacientes() {
  const d = estado("pacientes");
  if (!Object.prototype.hasOwnProperty.call(d, "id_profesional")) d.id_profesional = "";
  if (!Object.prototype.hasOwnProperty.call(d, "asignandoPaciente")) d.asignandoPaciente = null;
  return d;
}

function renderizarPacientesModulo() {
  const vista = seccion("Pacientes");
  const datos = estadoPacientes();
  const esProf = esCuentaProfesional();

  if (puede("pacientes", "create")) {
    const nuevo = crear("button", { type: "button", class: "boton-primario" }, "Nuevo paciente");
    nuevo.addEventListener("click", () => mostrarFormularioPaciente(null));
    anexar(vista.cabecera, nuevo);
  }

  anexar(
    vista.raiz,
    crear(
      "p",
      { class: "descripcion-seccion" },
      esProf
        ? "Visualiza exclusivamente los pacientes asignados a su perfil profesional. Al registrar un nuevo paciente queda asignado automáticamente a usted."
        : "Administre pacientes, asigne un profesional responsable o habilite atención en múltiples especialidades sin mezclar historiales."
    )
  );

  const barra = crear("div", { class: "barra-herramientas" });
  const formBusq = crear("form", { class: "barra-busqueda" });
  const entrada = crear("input", { type: "search", placeholder: "Buscar por nombre, apellidos, CI o teléfono…", value: datos.q });
  const btnBuscar = crear("button", { type: "submit", class: "boton-primario" }, "Buscar");
  const btnLimpiar = crear("button", { type: "button", class: "boton-secundario" }, "Limpiar");
  const btnTodo = crear("button", { type: "button", class: "boton-secundario" }, "Ver registros");
  anexar(formBusq, entrada, btnBuscar, btnLimpiar);
  anexar(barra, formBusq, btnTodo);

  if (!esProf) {
    const selectFiltroProf = crear("select", { ariaLabel: "Filtrar por profesional" });
    anexar(selectFiltroProf, crear("option", { value: "" }, "Todos los profesionales"));
    selectFiltroProf.addEventListener("change", () => {
      datos.id_profesional = selectFiltroProf.value;
      datos.todo = true;
      datos.pagina = 1;
      cargarPacientesModulo(1);
    });
    anexar(barra, selectFiltroProf);
    api("/profesionales?verTodo=1&limit=50").then((resp) => {
      normalizarLista(resp).items.forEach((pr) => {
        const opt = crear("option", { value: String(pr.id_profesional) }, `${pr.profesional}${pr.especialidad ? ` (${pr.especialidad})` : ""}`);
        if (String(datos.id_profesional) === String(pr.id_profesional)) opt.selected = true;
        anexar(selectFiltroProf, opt);
      });
    }).catch(() => {});
  }

  formBusq.addEventListener("submit", (e) => {
    e.preventDefault();
    datos.q = entrada.value.trim();
    datos.todo = !datos.q;
    datos.pagina = 1;
    cargarPacientesModulo(1);
  });
  btnLimpiar.addEventListener("click", () => {
    entrada.value = "";
    datos.q = "";
    datos.todo = false;
    datos.id_profesional = "";
    datos.items = [];
    datos.paginacion = null;
    renderizarResultadosPacientes();
  });
  btnTodo.addEventListener("click", () => {
    entrada.value = "";
    datos.q = "";
    datos.todo = true;
    datos.pagina = 1;
    cargarPacientesModulo(1);
  });

  anexar(
    vista.raiz,
    barra,
    crear("div", { id: "contenedor-form-paciente" }),
    crear("div", { id: "contenedor-asignaciones-paciente" }),
    crear("p", { class: "estado-resultados", id: "estado-pacientes", role: "status" }, "Busque un paciente o seleccione Ver registros."),
    crear("div", { class: "tabla-scroll", id: "tabla-pacientes" }),
    crear("div", { class: "paginacion", id: "paginacion-pacientes" })
  );
  contenido.replaceChildren(vista.raiz);

  if (datos.editando) mostrarFormularioPaciente(datos.editando);
  if (datos.asignandoPaciente) abrirPanelAsignaciones(datos.asignandoPaciente);
  if (datos.q || datos.todo || datos.id_profesional) cargarPacientesModulo(datos.pagina || 1);
  else if (esProf) {
    datos.todo = true;
    cargarPacientesModulo(1);
  }
}

async function cargarPacientesModulo(pagina) {
  const datos = estadoPacientes();
  const aviso = document.getElementById("estado-pacientes");
  if (aviso) { aviso.className = "estado-resultados"; aviso.textContent = "Buscando…"; }
  const params = new URLSearchParams({ page: String(pagina), limit: String(LIMITE) });
  if (datos.q) params.set("q", datos.q);
  else params.set("verTodo", "1");
  if (!esCuentaProfesional() && datos.id_profesional) params.set("id_profesional", datos.id_profesional);

  try {
    const resp = await api(`/pacientes?${params}`);
    const lista = normalizarLista(resp);
    datos.items = lista.items;
    datos.paginacion = lista.paginacion;
    datos.pagina = lista.paginacion.page;
    renderizarResultadosPacientes();
  } catch (error) {
    datos.items = [];
    datos.paginacion = null;
    renderizarResultadosPacientes(error.message);
  }
}

function renderizarResultadosPacientes(error) {
  const datos = estadoPacientes();
  const aviso = document.getElementById("estado-pacientes");
  const tabla = document.getElementById("tabla-pacientes");
  const pag = document.getElementById("paginacion-pacientes");
  if (!aviso || !tabla || !pag) return;
  tabla.replaceChildren();
  pag.replaceChildren();

  if (error) { aviso.className = "estado-resultados error"; aviso.textContent = error; return; }
  if (!datos.q && !datos.todo && !datos.id_profesional) {
    aviso.className = "estado-resultados";
    aviso.textContent = "Introduce un nombre para buscar o seleccione Ver registros.";
    return;
  }
  if (!datos.items.length) {
    aviso.className = "estado-resultados";
    aviso.textContent = "No se encontraron pacientes.";
    return;
  }
  aviso.className = "estado-resultados";
  aviso.textContent = `${datos.paginacion.total} paciente${datos.paginacion.total === 1 ? "" : "s"} encontrado${datos.paginacion.total === 1 ? "" : "s"}.`;

  const esProf = esCuentaProfesional();
  const cols = [
    ["paciente", "Paciente"],
    ["ci", "CI"],
    ["telefono", "Teléfono"],
    ["fecha_nacimiento", "Nacimiento"],
    ["sexo", "Sexo"]
  ];
  if (!esProf) cols.push(["profesionales_asignados", "Profesional asignado"]);

  const table = crear("table");
  const head = crear("tr");
  cols.forEach(([, t]) => anexar(head, crear("th", null, t)));
  anexar(head, crear("th", null, "Acciones"));
  anexar(table, anexar(crear("thead"), head));

  const tbody = crear("tbody");
  datos.items.forEach((reg) => {
    const tr = crear("tr");
    cols.forEach(([c]) => anexar(tr, crear("td", null, ver(reg[c]))));
    const acc = crear("td", { class: "acciones" });

    const btnHist = crear("button", { type: "button", class: "boton-tabla" }, "Historial");
    btnHist.addEventListener("click", () => abrirHistorialPaciente(reg.id_paciente, "pacientes"));
    anexar(acc, btnHist);

    if (esCuentaAdmin()) {
      const btnAsig = crear("button", { type: "button", class: "boton-tabla" }, "Asignaciones");
      btnAsig.addEventListener("click", () => abrirPanelAsignaciones(reg));
      anexar(acc, btnAsig);
    }
    if (puede("pacientes", "update")) {
      const btnEd = crear("button", { type: "button", class: "boton-tabla" }, "Editar");
      btnEd.addEventListener("click", async () => {
        try {
          const resp = await api(`/pacientes/${reg.id_paciente}`);
          mostrarFormularioPaciente(resp.item || reg);
        } catch (err) {
          mensaje(aviso, err.message, "error");
        }
      });
      anexar(acc, btnEd);
    }
    if (puede("pacientes", "delete")) {
      const btnDel = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Eliminar");
      btnDel.addEventListener("click", async () => {
        if (!window.confirm("¿Desea eliminar este paciente? Si tiene consultas, citas o historial médico no podrá eliminarse.")) return;
        try {
          await api(`/pacientes/${reg.id_paciente}`, { method: "DELETE" });
          cargarPacientesModulo(datos.pagina || 1);
        } catch (err) {
          mensaje(aviso, err.message, "error");
        }
      });
      anexar(acc, btnDel);
    }
    anexar(tr, acc);
    anexar(tbody, tr);
  });
  anexar(table, tbody);
  anexar(tabla, table);

  if (datos.paginacion.totalPages > 1) {
    const ant = crear("button", { type: "button", disabled: datos.paginacion.page <= 1 }, "Anterior");
    const sig = crear("button", { type: "button", disabled: datos.paginacion.page >= datos.paginacion.totalPages }, "Siguiente");
    ant.addEventListener("click", () => cargarPacientesModulo(datos.paginacion.page - 1));
    sig.addEventListener("click", () => cargarPacientesModulo(datos.paginacion.page + 1));
    anexar(pag, ant, crear("span", null, `Página ${datos.paginacion.page} de ${datos.paginacion.totalPages}`), sig);
  }
}

function mostrarFormularioPaciente(registro) {
  const cont = document.getElementById("contenedor-form-paciente");
  if (!cont) return;
  const datosVista = estadoPacientes();
  datosVista.editando = registro;

  const form = crear("form", { id: "formulario-registro", class: "formulario-registro" });
  anexar(form, crear("p", { class: "mensaje aviso" }, registro ? `Editando paciente: ${ver(registro.paciente)}` : "Complete los datos del nuevo paciente."));

  const campos = [
    f("nombre", "Nombre", true),
    f("apellido_pa", "Apellido paterno", true),
    f("apellido_ma", "Apellido materno", true),
    f("ci", "CI"),
    f("telefono", "Teléfono", false, "tel"),
    f("fecha_nacimiento", "Fecha de nacimiento", false, "date"),
    f("direccion", "Dirección"),
    select("sexo", "Sexo", ["Femenino", "Masculino", "Otro"])
  ];
  campos.forEach((c) => anexar(form, campoFormulario(c, registro)));

  const esProf = esCuentaProfesional();
  let selectProf = null;
  if (esProf) {
    const info = crear(
      "p",
      { class: "mensaje aviso" },
      `Profesional responsable: ${usuarioActual?.profesional || usuarioActual?.nombre_completo} (${usuarioActual?.especialidad || "Sin especialidad"}). Se asignará automáticamente.`
    );
    anexar(form, info);
  } else {
    selectProf = crear("select", { name: "id_profesional" });
    anexar(selectProf, crear("option", { value: "" }, registro ? "Mantener asignación actual" : "Seleccione profesional responsable (opcional)"));
    anexar(form, etiquetarCampo("Profesional responsable", selectProf));
    api("/profesionales?verTodo=1&limit=50").then((resp) => {
      normalizarLista(resp).items.forEach((pr) => {
        const opt = crear("option", { value: String(pr.id_profesional) }, `${pr.profesional}${pr.especialidad ? ` · ${pr.especialidad}` : ""}`);
        if (registro?.id_profesional && String(registro.id_profesional) === String(pr.id_profesional)) opt.selected = true;
        anexar(selectProf, opt);
      });
    }).catch(() => {});
  }

  const acciones = crear("div", { class: "acciones-formulario" });
  const btnGuardar = crear("button", { type: "submit" }, registro ? "Guardar cambios" : "Guardar paciente");
  const btnCancelar = crear("button", { type: "button", class: "boton-secundario" }, "Cancelar");
  btnCancelar.addEventListener("click", () => { datosVista.editando = null; cont.replaceChildren(); });
  anexar(acciones, btnGuardar, btnCancelar);
  const aviso = crear("p", { id: "mensaje-registro", class: "mensaje", role: "alert" });
  anexar(form, acciones, aviso);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const payload = {};
    campos.forEach((c) => {
      const el = form.elements[c.nombre];
      if (el) payload[c.nombre] = el.value;
    });
    if (selectProf && selectProf.value) {
      payload.id_profesional = selectProf.value;
    }
    btnGuardar.disabled = true;
    try {
      const ruta = registro ? `/pacientes/${registro.id_paciente}` : "/pacientes";
      await api(ruta, { method: registro ? "PUT" : "POST", body: JSON.stringify(payload) });
      datosVista.editando = null;
      cont.replaceChildren();
      datosVista.todo = true;
      cargarPacientesModulo(1);
    } catch (err) {
      mensaje(aviso, err.message, "error");
    } finally {
      btnGuardar.disabled = false;
    }
  });

  cont.replaceChildren(form);
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function abrirPanelAsignaciones(paciente) {
  const cont = document.getElementById("contenedor-asignaciones-paciente");
  if (!cont) return;
  estadoPacientes().asignandoPaciente = paciente;

  const panel = crear("section", { class: "panel-asignaciones" });
  const cab = crear("div", { class: "cabecera-panel-inline" });
  const cerrar = crear("button", { type: "button", class: "boton-secundario" }, "Cerrar");
  cerrar.addEventListener("click", () => {
    estadoPacientes().asignandoPaciente = null;
    cont.replaceChildren();
  });
  anexar(cab, crear("h3", null, `Asignación de profesionales · ${ver(paciente.paciente)}`), cerrar);
  anexar(panel, cab, crear("p", { class: "descripcion-seccion" }, "Puede asignar el paciente a una o varias especialidades de forma independiente, o cambiar el profesional responsable conservando el historial médico previo."));

  const listaDiv = crear("div");
  const formAsig = crear("form", { class: "formulario-registro" });
  const selProf = crear("select", { name: "id_profesional", required: true });
  anexar(selProf, crear("option", { value: "" }, "Cargando profesionales…"));
  const selModo = crear("select", { name: "modo" });
  anexar(
    selModo,
    crear("option", { value: "adicional" }, "Agregar especialidad / profesional adicional"),
    crear("option", { value: "reemplazar" }, "Cambiar profesional responsable (reemplaza asignación activa)")
  );
  const inpObs = crear("input", { type: "text", name: "observaciones", maxLength: 250, placeholder: "Motivo o referencia (opcional)" });
  const btnAsig = crear("button", { type: "submit" }, "Aplicar asignación");
  const aviso = crear("p", { class: "mensaje", role: "alert" });
  anexar(
    formAsig,
    etiquetarCampo("Profesional", selProf),
    etiquetarCampo("Tipo de asignación", selModo),
    etiquetarCampo("Observaciones", inpObs),
    anexar(crear("div", { class: "acciones-formulario" }), btnAsig),
    aviso
  );

  anexar(panel, listaDiv, formAsig);
  cont.replaceChildren(panel);
  panel.scrollIntoView({ behavior: "smooth", block: "start" });

  const recargar = async () => {
    try {
      const [respAsig, respProf] = await Promise.all([
        api(`/pacientes/${paciente.id_paciente}/asignaciones`),
        api("/profesionales?verTodo=1&limit=50")
      ]);
      selProf.replaceChildren(crear("option", { value: "" }, "Seleccione profesional"));
      normalizarLista(respProf).items.forEach((pr) => {
        anexar(selProf, crear("option", { value: String(pr.id_profesional) }, `${pr.profesional}${pr.especialidad ? ` · ${pr.especialidad}` : ""}`));
      });

      const items = respAsig.items || [];
      listaDiv.replaceChildren();
      if (!items.length) {
        anexar(listaDiv, crear("p", { class: "estado-resultados" }, "Este paciente no tiene profesionales asignados aún."));
        return;
      }
      const table = crear("table");
      anexar(table, anexar(crear("thead"), anexar(crear("tr"), crear("th", null, "Profesional"), crear("th", null, "Especialidad"), crear("th", null, "Rol"), crear("th", null, "Estado"), crear("th", null, "Observaciones"), crear("th", null, "Acciones"))));
      const tbody = crear("tbody");
      items.forEach((a) => {
        const tr = crear("tr");
        const tdAcc = crear("td", { class: "acciones" });
        if (a.activo) {
          const btnDes = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Desactivar");
          btnDes.addEventListener("click", async () => {
            if (!window.confirm(`¿Desactivar la asignación con ${a.profesional}? Su historial médico se conservará.`)) return;
            try {
              await api(`/pacientes/${paciente.id_paciente}/asignaciones/${a.id_asignacion}`, { method: "DELETE" });
              await recargar();
              cargarPacientesModulo(estadoPacientes().pagina || 1);
            } catch (err) { mensaje(aviso, err.message, "error"); }
          });
          anexar(tdAcc, btnDes);
        } else {
          const btnRe = crear("button", { type: "button", class: "boton-tabla" }, "Reactivar");
          btnRe.addEventListener("click", async () => {
            try {
              await api(`/pacientes/${paciente.id_paciente}/asignaciones/${a.id_asignacion}`, {
                method: "PUT",
                body: JSON.stringify({ activo: true })
              });
              await recargar();
              cargarPacientesModulo(estadoPacientes().pagina || 1);
            } catch (err) { mensaje(aviso, err.message, "error"); }
          });
          anexar(tdAcc, btnRe);
        }
        anexar(
          tr,
          crear("td", null, ver(a.profesional)),
          crear("td", null, ver(a.especialidad)),
          crear("td", null, a.es_principal ? "Principal" : "Especialidad adicional"),
          crear("td", null, a.activo ? "Activa" : "Inactiva"),
          crear("td", null, ver(a.observaciones)),
          tdAcc
        );
        anexar(tbody, tr);
      });
      anexar(table, tbody);
      anexar(listaDiv, anexar(crear("div", { class: "tabla-scroll" }), table));
    } catch (err) {
      mensaje(aviso, err.message, "error");
    }
  };

  formAsig.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!formAsig.reportValidity()) return;
    btnAsig.disabled = true;
    try {
      const resp = await api(`/pacientes/${paciente.id_paciente}/asignaciones`, {
        method: "POST",
        body: JSON.stringify({
          id_profesional: selProf.value,
          es_principal: true,
          reemplazar_principal: selModo.value === "reemplazar",
          observaciones: inpObs.value.trim()
        })
      });
      mensaje(aviso, resp.mensaje || "Asignación guardada.", "exito");
      inpObs.value = "";
      await recargar();
      cargarPacientesModulo(estadoPacientes().pagina || 1);
    } catch (err) {
      mensaje(aviso, err.message, "error");
    } finally {
      btnAsig.disabled = false;
    }
  });

  await recargar();
}

// ============================================================
// 3. HORARIOS FIJOS DE ATENCIÓN POR PROFESIONAL
// ============================================================
function estadoHorarios() {
  const d = estado("horarios");
  if (!Object.prototype.hasOwnProperty.call(d, "id_profesional")) d.id_profesional = "";
  return d;
}

function renderizarHorarios() {
  const esProf = esCuentaProfesional();
  const esAdmin = esCuentaAdmin();
  const vista = seccion(esProf ? "Mi horario de atención" : "Horarios fijos de atención");
  const datos = estadoHorarios();

  if (esAdmin && puede("horarios", "create")) {
    const nuevo = crear("button", { type: "button", class: "boton-primario" }, "Nuevo horario");
    nuevo.addEventListener("click", () => mostrarFormularioHorario(null));
    anexar(vista.cabecera, nuevo);
  }

  anexar(
    vista.raiz,
    crear(
      "p",
      { class: "descripcion-seccion" },
      esProf
        ? "Consulte sus días, turnos, duración de consulta y sucursal asignada. Solo Administración puede modificar horarios."
        : "Configure los horarios fijos de cada profesional por día de la semana, turno, duración de consulta y sucursal."
    )
  );

  if (!esProf) {
    const barra = crear("div", { class: "filtro-barra" });
    const selProf = crear("select", { ariaLabel: "Filtrar horarios por profesional" });
    anexar(selProf, crear("option", { value: "" }, "Todos los profesionales"));
    selProf.addEventListener("change", () => {
      datos.id_profesional = selProf.value;
      cargarHorarios();
    });
    anexar(barra, crear("label", null, "Profesional"), selProf);
    anexar(vista.raiz, barra);
    api("/profesionales?verTodo=1&limit=50").then((resp) => {
      normalizarLista(resp).items.forEach((pr) => {
        const opt = crear("option", { value: String(pr.id_profesional) }, `${pr.profesional}${pr.especialidad ? ` · ${pr.especialidad}` : ""}`);
        if (String(datos.id_profesional) === String(pr.id_profesional)) opt.selected = true;
        anexar(selProf, opt);
      });
    }).catch(() => {});
  }

  anexar(
    vista.raiz,
    crear("div", { id: "contenedor-form-horario" }),
    crear("p", { class: "estado-resultados", id: "estado-horarios", role: "status" }, "Cargando horarios…"),
    crear("div", { class: "tabla-scroll", id: "tabla-horarios" })
  );
  contenido.replaceChildren(vista.raiz);

  if (esAdmin && datos.editando) mostrarFormularioHorario(datos.editando);
  cargarHorarios();
}

async function cargarHorarios() {
  const esProf = esCuentaProfesional();
  const datos = estadoHorarios();
  const aviso = document.getElementById("estado-horarios");
  const tabla = document.getElementById("tabla-horarios");
  if (!aviso || !tabla) return;

  try {
    const url = esProf
      ? "/horarios/mi-horario"
      : (datos.id_profesional ? `/horarios?id_profesional=${encodeURIComponent(datos.id_profesional)}` : "/horarios");
    const resp = await api(url);
    const items = resp.items || [];
    tabla.replaceChildren();
    if (!items.length) {
      aviso.className = "estado-resultados";
      aviso.textContent = "No hay horarios registrados.";
      return;
    }
    const estadoTurno = esProf ? ` (${resp.disponible_ahora ? "Actualmente en turno" : "Fuera de turno en este momento"})` : "";
    aviso.className = "estado-resultados";
    aviso.textContent = `${items.length} bloque${items.length === 1 ? "" : "s"} horario${items.length === 1 ? "" : "s"}${estadoTurno}.`;

    const table = crear("table");
    const head = crear("tr");
    const cols = esProf
      ? ["Día", "Inicio", "Fin", "Duración consulta", "Sucursal", "Estado"]
      : ["Profesional", "Especialidad", "Día", "Inicio", "Fin", "Duración", "Sucursal", "Estado", "Acciones"];
    cols.forEach((t) => anexar(head, crear("th", null, t)));
    anexar(table, anexar(crear("thead"), head));

    const tbody = crear("tbody");
    items.forEach((h) => {
      const tr = crear("tr");
      if (!esProf) {
        anexar(tr, crear("td", null, ver(h.profesional || "")), crear("td", null, ver(h.especialidad || "")));
      }
      anexar(
        tr,
        crear("td", null, ver(h.dia_nombre)),
        crear("td", null, String(h.hora_inicio || "").slice(0, 5)),
        crear("td", null, String(h.hora_fin || "").slice(0, 5)),
        crear("td", null, `${h.duracion_minutos || 30} min`),
        crear("td", null, ver(h.sucursal || "Cochabamba - Central")),
        crear("td", null, h.activo ? "Activo" : "Inactivo")
      );
      if (!esProf) {
        const acc = crear("td", { class: "acciones" });
        if (esCuentaAdmin()) {
          const btnEd = crear("button", { type: "button", class: "boton-tabla" }, "Editar");
          btnEd.addEventListener("click", () => mostrarFormularioHorario(h));
          const btnEst = crear("button", { type: "button", class: "boton-tabla" }, h.activo ? "Desactivar" : "Activar");
          btnEst.addEventListener("click", async () => {
            try {
              await api(`/horarios/${h.id_horario}`, {
                method: "PUT",
                body: JSON.stringify({ estado: h.activo ? "Inactivo" : "Activo" })
              });
              cargarHorarios();
            } catch (err) { mensaje(aviso, err.message, "error"); }
          });
          const btnDel = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Eliminar");
          btnDel.addEventListener("click", async () => {
            if (!window.confirm("¿Desea eliminar este bloque horario?")) return;
            try {
              await api(`/horarios/${h.id_horario}`, { method: "DELETE" });
              cargarHorarios();
            } catch (err) { mensaje(aviso, err.message, "error"); }
          });
          anexar(acc, btnEd, btnEst, btnDel);
        }
        anexar(tr, acc);
      }
      anexar(tbody, tr);
    });
    anexar(table, tbody);
    anexar(tabla, table);
  } catch (err) {
    aviso.className = "estado-resultados error";
    aviso.textContent = err.message;
  }
}

function mostrarFormularioHorario(registro) {
  const cont = document.getElementById("contenedor-form-horario");
  if (!cont) return;
  estadoHorarios().editando = registro;

  const form = crear("form", { id: "formulario-registro", class: "formulario-registro" });
  anexar(form, crear("p", { class: "mensaje aviso" }, registro ? "Editando bloque horario." : "Configure un nuevo turno de atención para el profesional."));

  const selProf = crear("select", { name: "id_profesional", required: true });
  anexar(selProf, crear("option", { value: "" }, "Seleccione profesional"));
  const selDia = crear("select", { name: "dia_semana", required: true });
  DIAS_SEMANA.forEach((d, idx) => {
    anexar(selDia, crear("option", { value: String(idx + 1), selected: Number(registro?.dia_semana || 1) === idx + 1 }, d));
  });
  const inpInicio = crear("input", { type: "time", name: "hora_inicio", required: true, value: registro ? String(registro.hora_inicio).slice(0, 5) : "08:00" });
  const inpFin = crear("input", { type: "time", name: "hora_fin", required: true, value: registro ? String(registro.hora_fin).slice(0, 5) : "12:00" });
  const inpDuracion = crear("input", { type: "number", name: "duracion_minutos", min: "5", max: "240", step: "5", required: true, value: String(registro?.duracion_minutos || 30) });
  const inpSucursal = crear("input", { type: "text", name: "sucursal", maxLength: 100, value: registro?.sucursal || "Cochabamba - Central" });
  const selEstado = crear("select", { name: "estado", required: true });
  ["Activo", "Inactivo"].forEach((est) => {
    anexar(selEstado, crear("option", { value: est, selected: (registro?.estado || "Activo") === est }, est));
  });

  const acciones = crear("div", { class: "acciones-formulario" });
  const btnGuardar = crear("button", { type: "submit" }, registro ? "Guardar cambios" : "Guardar horario");
  const btnCancelar = crear("button", { type: "button", class: "boton-secundario" }, "Cancelar");
  btnCancelar.addEventListener("click", () => { estadoHorarios().editando = null; cont.replaceChildren(); });
  anexar(acciones, btnGuardar, btnCancelar);
  const aviso = crear("p", { id: "mensaje-registro", class: "mensaje", role: "alert" });

  anexar(
    form,
    etiquetarCampo("Profesional", selProf),
    etiquetarCampo("Día de la semana", selDia),
    etiquetarCampo("Hora de inicio", inpInicio),
    etiquetarCampo("Hora de fin", inpFin),
    etiquetarCampo("Duración de consulta (min)", inpDuracion),
    etiquetarCampo("Sucursal", inpSucursal),
    etiquetarCampo("Estado", selEstado),
    acciones,
    aviso
  );
  cont.replaceChildren(form);

  api("/profesionales?verTodo=1&limit=50").then((resp) => {
    normalizarLista(resp).items.forEach((pr) => {
      const opt = crear("option", { value: String(pr.id_profesional) }, `${pr.profesional}${pr.especialidad ? ` · ${pr.especialidad}` : ""}`);
      if (String(registro?.id_profesional || estadoHorarios().id_profesional || "") === String(pr.id_profesional)) opt.selected = true;
      anexar(selProf, opt);
    });
  }).catch(() => {});

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    btnGuardar.disabled = true;
    try {
      const payload = {
        id_profesional: Number(selProf.value),
        dia_semana: Number(selDia.value),
        hora_inicio: inpInicio.value,
        hora_fin: inpFin.value,
        duracion_minutos: Number(inpDuracion.value),
        sucursal: inpSucursal.value.trim(),
        estado: selEstado.value
      };
      const ruta = registro ? `/horarios/${registro.id_horario}` : "/horarios";
      await api(ruta, { method: registro ? "PUT" : "POST", body: JSON.stringify(payload) });
      estadoHorarios().editando = null;
      cont.replaceChildren();
      cargarHorarios();
    } catch (err) {
      mensaje(aviso, err.message, "error");
    } finally {
      btnGuardar.disabled = false;
    }
  });
}

// ============================================================
// 4. CITAS MÉDICAS CON DISPONIBILIDAD DE HORARIOS
// ============================================================
function estadoCitas() {
  const d = estado("citas");
  if (!Object.prototype.hasOwnProperty.call(d, "id_profesional")) d.id_profesional = "";
  return d;
}

function renderizarCitasModulo() {
  const vista = seccion("Citas médicas");
  const datos = estadoCitas();
  const esProf = esCuentaProfesional();

  if (puede("citas", "create")) {
    const nuevo = crear("button", { type: "button", class: "boton-primario" }, "Nueva cita");
    nuevo.addEventListener("click", () => mostrarFormularioCita(null));
    anexar(vista.cabecera, nuevo);
  }

  anexar(
    vista.raiz,
    crear(
      "p",
      { class: "descripcion-seccion" },
      esProf
        ? "Visualice y gestione únicamente sus propias citas médicas. La disponibilidad respeta su horario fijo y evita citas simultáneas."
        : "Programe citas verificando la especialidad del profesional y los horarios disponibles sin superposiciones."
    )
  );

  const barra = crear("div", { class: "barra-herramientas" });
  const formBusq = crear("form", { class: "barra-busqueda" });
  const entrada = crear("input", { type: "search", placeholder: "Buscar por paciente, profesional, servicio, fecha o estado…", value: datos.q });
  const btnBuscar = crear("button", { type: "submit", class: "boton-primario" }, "Buscar");
  const btnLimpiar = crear("button", { type: "button", class: "boton-secundario" }, "Limpiar");
  const btnTodo = crear("button", { type: "button", class: "boton-secundario" }, "Ver registros");
  anexar(formBusq, entrada, btnBuscar, btnLimpiar);
  anexar(barra, formBusq, btnTodo);

  if (!esProf) {
    const selFiltroProf = crear("select", { ariaLabel: "Filtrar citas por profesional" });
    anexar(selFiltroProf, crear("option", { value: "" }, "Todos los profesionales"));
    selFiltroProf.addEventListener("change", () => {
      datos.id_profesional = selFiltroProf.value;
      datos.todo = true;
      datos.pagina = 1;
      cargarCitasModulo(1);
    });
    anexar(barra, selFiltroProf);
    api("/profesionales?verTodo=1&limit=50").then((resp) => {
      normalizarLista(resp).items.forEach((pr) => {
        const opt = crear("option", { value: String(pr.id_profesional) }, `${pr.profesional}${pr.especialidad ? ` · ${pr.especialidad}` : ""}`);
        if (String(datos.id_profesional) === String(pr.id_profesional)) opt.selected = true;
        anexar(selFiltroProf, opt);
      });
    }).catch(() => {});
  }

  formBusq.addEventListener("submit", (e) => {
    e.preventDefault();
    datos.q = entrada.value.trim();
    datos.todo = !datos.q;
    datos.pagina = 1;
    cargarCitasModulo(1);
  });
  btnLimpiar.addEventListener("click", () => {
    entrada.value = "";
    datos.q = "";
    datos.todo = false;
    datos.id_profesional = "";
    datos.items = [];
    datos.paginacion = null;
    renderizarResultadosCitas();
  });
  btnTodo.addEventListener("click", () => {
    entrada.value = "";
    datos.q = "";
    datos.todo = true;
    datos.pagina = 1;
    cargarCitasModulo(1);
  });

  anexar(
    vista.raiz,
    barra,
    crear("div", { id: "contenedor-form-cita" }),
    crear("p", { class: "estado-resultados", id: "estado-citas", role: "status" }, "Busque una cita o seleccione Ver registros."),
    crear("div", { class: "tabla-scroll", id: "tabla-citas" }),
    crear("div", { class: "paginacion", id: "paginacion-citas" })
  );
  contenido.replaceChildren(vista.raiz);

  if (datos.editando) mostrarFormularioCita(datos.editando);
  if (datos.q || datos.todo || datos.id_profesional) cargarCitasModulo(datos.pagina || 1);
  else if (esProf) {
    datos.todo = true;
    cargarCitasModulo(1);
  }
}

async function cargarCitasModulo(pagina) {
  const datos = estadoCitas();
  const aviso = document.getElementById("estado-citas");
  if (aviso) { aviso.className = "estado-resultados"; aviso.textContent = "Buscando…"; }
  const params = new URLSearchParams({ page: String(pagina), limit: String(LIMITE) });
  if (datos.q) params.set("q", datos.q);
  else params.set("verTodo", "1");
  if (!esCuentaProfesional() && datos.id_profesional) params.set("id_profesional", datos.id_profesional);

  try {
    const resp = await api(`/citas?${params}`);
    const lista = normalizarLista(resp);
    datos.items = lista.items;
    datos.paginacion = lista.paginacion;
    datos.pagina = lista.paginacion.page;
    renderizarResultadosCitas();
  } catch (err) {
    datos.items = [];
    datos.paginacion = null;
    renderizarResultadosCitas(err.message);
  }
}

function renderizarResultadosCitas(error) {
  const datos = estadoCitas();
  const aviso = document.getElementById("estado-citas");
  const tabla = document.getElementById("tabla-citas");
  const pag = document.getElementById("paginacion-citas");
  if (!aviso || !tabla || !pag) return;
  tabla.replaceChildren();
  pag.replaceChildren();

  if (error) { aviso.className = "estado-resultados error"; aviso.textContent = error; return; }
  if (!datos.q && !datos.todo && !datos.id_profesional) {
    aviso.className = "estado-resultados";
    aviso.textContent = "Busque una cita o seleccione Ver registros.";
    return;
  }
  if (!datos.items.length) {
    aviso.className = "estado-resultados";
    aviso.textContent = "No se encontraron citas.";
    return;
  }
  aviso.className = "estado-resultados";
  aviso.textContent = `${datos.paginacion.total} cita${datos.paginacion.total === 1 ? "" : "s"} encontrada${datos.paginacion.total === 1 ? "" : "s"}.`;

  const cols = [
    ["paciente", "Paciente"],
    ["profesional", "Profesional"],
    ["especialidad", "Especialidad"],
    ["servicio", "Servicio"],
    ["fecha", "Fecha"],
    ["hora", "Hora"],
    ["motivo", "Motivo"],
    ["estado", "Estado"]
  ];
  const table = crear("table");
  const head = crear("tr");
  cols.forEach(([, t]) => anexar(head, crear("th", null, t)));
  const tieneAcc = puede("citas", "update") || puede("citas", "delete");
  if (tieneAcc) anexar(head, crear("th", null, "Acciones"));
  anexar(table, anexar(crear("thead"), head));

  const tbody = crear("tbody");
  datos.items.forEach((reg) => {
    const tr = crear("tr");
    cols.forEach(([c]) => {
      const val = c === "hora" ? String(reg[c] || "").slice(0, 5) : ver(reg[c]);
      anexar(tr, crear("td", null, val));
    });
    if (tieneAcc) {
      const acc = crear("td", { class: "acciones" });
      if (puede("citas", "update")) {
        const btnEd = crear("button", { type: "button", class: "boton-tabla" }, "Editar");
        btnEd.addEventListener("click", async () => {
          try {
            const resp = await api(`/citas/${reg.id_cita}`);
            mostrarFormularioCita(resp.item || reg);
          } catch (err) { mensaje(aviso, err.message, "error"); }
        });
        anexar(acc, btnEd);
      }
      if (puede("citas", "delete")) {
        const btnDel = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Eliminar");
        btnDel.addEventListener("click", async () => {
          if (!window.confirm("¿Desea eliminar esta cita médica?")) return;
          try {
            await api(`/citas/${reg.id_cita}`, { method: "DELETE" });
            cargarCitasModulo(datos.pagina || 1);
          } catch (err) { mensaje(aviso, err.message, "error"); }
        });
        anexar(acc, btnDel);
      }
      anexar(tr, acc);
    }
    anexar(tbody, tr);
  });
  anexar(table, tbody);
  anexar(tabla, table);

  if (datos.paginacion.totalPages > 1) {
    const ant = crear("button", { type: "button", disabled: datos.paginacion.page <= 1 }, "Anterior");
    const sig = crear("button", { type: "button", disabled: datos.paginacion.page >= datos.paginacion.totalPages }, "Siguiente");
    ant.addEventListener("click", () => cargarCitasModulo(datos.paginacion.page - 1));
    sig.addEventListener("click", () => cargarCitasModulo(datos.paginacion.page + 1));
    anexar(pag, ant, crear("span", null, `Página ${datos.paginacion.page} de ${datos.paginacion.totalPages}`), sig);
  }
}

function mostrarFormularioCita(registro) {
  const cont = document.getElementById("contenedor-form-cita");
  if (!cont) return;
  estadoCitas().editando = registro;

  const esProf = esCuentaProfesional();
  const form = crear("form", { id: "formulario-registro", class: "formulario-registro" });
  anexar(form, crear("p", { class: "mensaje aviso" }, registro ? "Editando cita médica." : "Seleccione paciente, profesional, fecha y uno de los horarios disponibles."));

  const selPac = crear("select", { name: "id_paciente", required: true, disabled: true });
  anexar(selPac, crear("option", { value: "" }, "Cargando pacientes…"));

  const selProf = crear("select", { name: "id_profesional", required: true, disabled: true });
  anexar(selProf, crear("option", { value: "" }, "Cargando profesionales…"));

  const inpEsp = crear("input", { type: "text", readOnly: true, value: registro?.especialidad || (esProf ? (usuarioActual?.especialidad || "") : ""), placeholder: "Se muestra según profesional" });

  const selServ = crear("select", { name: "id_servicio", required: true, disabled: true });
  anexar(selServ, crear("option", { value: "" }, "Cargando servicios…"));

  const inpFecha = crear("input", { type: "date", name: "fecha", required: true, value: valorParaInput(registro?.fecha, "date") || hoyLocal() });
  const selHora = crear("select", { name: "hora", required: true, disabled: true });
  anexar(selHora, crear("option", { value: "" }, "Seleccione fecha y profesional"));
  const slotsCont = crear("div", { class: "slots-disponibles" });
  const infoDisp = crear("p", { class: "ayuda-busqueda campo-completo" }, "Los horarios disponibles se calculan según el horario fijo y citas ya programadas.");

  const inpMotivo = crear("input", { type: "text", name: "motivo", maxLength: 200, placeholder: "Motivo de consulta", value: registro?.motivo || "" });
  const selEstado = crear("select", { name: "estado", required: true });
  ["Pendiente", "Confirmada", "Atendida", "Cancelada"].forEach((est) => {
    anexar(selEstado, crear("option", { value: est, selected: (registro?.estado || "Pendiente") === est }, est));
  });

  const acciones = crear("div", { class: "acciones-formulario" });
  const btnGuardar = crear("button", { type: "submit" }, registro ? "Guardar cambios" : "Registrar cita");
  const btnCancelar = crear("button", { type: "button", class: "boton-secundario" }, "Cancelar");
  btnCancelar.addEventListener("click", () => { estadoCitas().editando = null; cont.replaceChildren(); });
  anexar(acciones, btnGuardar, btnCancelar);
  const aviso = crear("p", { id: "mensaje-registro", class: "mensaje", role: "alert" });

  anexar(
    form,
    etiquetarCampo("Paciente", selPac),
    etiquetarCampo("Profesional autorizado", selProf),
    etiquetarCampo("Especialidad", inpEsp),
    etiquetarCampo("Servicio", selServ),
    etiquetarCampo("Fecha", inpFecha),
    etiquetarCampo("Hora disponible", selHora),
    infoDisp,
    slotsCont,
    etiquetarCampo("Motivo de consulta", inpMotivo),
    etiquetarCampo("Estado", selEstado),
    acciones,
    aviso
  );
  cont.replaceChildren(form);
  form.scrollIntoView({ behavior: "smooth", block: "start" });

  let profLista = [];
  const horaInicial = registro?.hora ? String(registro.hora).slice(0, 5) : "";

  const refrescarDisponibilidad = async () => {
    const idProf = selProf.value;
    const fecha = inpFecha.value;
    slotsCont.replaceChildren();
    selHora.replaceChildren();

    const profObj = profLista.find((p) => String(p.id_profesional) === String(idProf));
    if (profObj) inpEsp.value = profObj.especialidad || "";

    if (!idProf || !fecha) {
      anexar(selHora, crear("option", { value: "" }, "Seleccione profesional y fecha"));
      selHora.disabled = true;
      return;
    }

    anexar(selHora, crear("option", { value: "" }, "Consultando disponibilidad…"));
    selHora.disabled = true;
    try {
      const qs = new URLSearchParams({ id_profesional: idProf, fecha });
      if (registro?.id_cita) qs.set("id_cita", String(registro.id_cita));
      const resp = await api(`/horarios/disponibilidad?${qs}`);
      const slots = resp.slots || [];
      const disponibles = slots.filter((s) => s.disponible);

      selHora.replaceChildren();
      if (!slots.length) {
        anexar(selHora, crear("option", { value: "" }, "El profesional no atiende en esa fecha"));
        infoDisp.textContent = "El profesional no tiene horario activo configurado para este día de la semana.";
        selHora.disabled = true;
        return;
      }

      anexar(selHora, crear("option", { value: "" }, disponibles.length ? "Seleccione un horario disponible" : "Sin cupos disponibles en esta fecha"));
      disponibles.forEach((s) => {
        const opt = crear("option", { value: s.hora }, `${s.hora} - ${s.hora_fin} (${s.duracion_minutos} min · ${s.sucursal})`);
        if (horaInicial && s.hora === horaInicial) opt.selected = true;
        anexar(selHora, opt);
      });
      selHora.disabled = !disponibles.length;

      infoDisp.textContent = disponibles.length
        ? `${disponibles.length} horario${disponibles.length === 1 ? "" : "s"} disponible${disponibles.length === 1 ? "" : "s"} de ${slots.length} turnos.`
        : "Todos los horarios de esta fecha ya están ocupados.";

      slots.forEach((s) => {
        const btn = crear(
          "button",
          {
            type: "button",
            class: `slot-hora${selHora.value === s.hora ? " seleccionado" : ""}`,
            disabled: !s.disponible
          },
          s.disponible ? s.hora : `${s.hora} (Ocupado)`
        );
        btn.addEventListener("click", () => {
          selHora.value = s.hora;
          slotsCont.querySelectorAll(".slot-hora").forEach((b) => b.classList.remove("seleccionado"));
          btn.classList.add("seleccionado");
        });
        anexar(slotsCont, btn);
      });

      selHora.onchange = () => {
        slotsCont.querySelectorAll(".slot-hora").forEach((b) => {
          b.classList.toggle("seleccionado", !b.disabled && b.textContent === selHora.value);
        });
      };
    } catch (err) {
      selHora.replaceChildren(crear("option", { value: "" }, err.message));
      infoDisp.textContent = err.message;
      selHora.disabled = true;
    }
  };

  const recargarServiciosCita = async (idProf, valorServActual) => {
    selServ.replaceChildren();
    if (!idProf) {
      selServ.append(crear("option", { value: "" }, "Seleccione primero un profesional"));
      selServ.disabled = true;
      return;
    }
    try {
      const respServ = await api(`/servicios?id_profesional=${encodeURIComponent(idProf)}&soloActivos=1&limit=50`);
      const servs = normalizarLista(respServ).items;
      selServ.append(crear("option", { value: "" }, servs.length ? "Seleccione servicio" : "Sin servicios disponibles para esta especialidad"));
      servs.forEach((s) => {
        const opt = crear("option", { value: String(s.id_servicio) }, `${s.nombre_servicio} · ${moneda(s.precio)}`);
        if (String(valorServActual || "") === String(s.id_servicio)) opt.selected = true;
        anexar(selServ, opt);
      });
      selServ.disabled = !servs.length;
    } catch (err) {
      selServ.append(crear("option", { value: "" }, err.message));
      selServ.disabled = true;
    }
  };

  (async () => {
    try {
      const [respPac, respProf] = await Promise.all([
        api("/pacientes?verTodo=1&limit=50"),
        api("/profesionales?verTodo=1&limit=50")
      ]);
      const pacs = normalizarLista(respPac).items;
      profLista = normalizarLista(respProf).items;

      selPac.replaceChildren(crear("option", { value: "" }, "Seleccione un paciente"));
      pacs.forEach((p) => {
        const opt = crear("option", { value: String(p.id_paciente) }, `${p.paciente}${p.ci ? ` · CI: ${p.ci}` : ""}`);
        if (String(registro?.id_paciente || "") === String(p.id_paciente)) opt.selected = true;
        anexar(selPac, opt);
      });
      selPac.disabled = false;

      selProf.replaceChildren(crear("option", { value: "" }, "Seleccione profesional"));
      profLista.forEach((pr) => {
        const opt = crear("option", { value: String(pr.id_profesional) }, `${pr.profesional}${pr.especialidad ? ` · ${pr.especialidad}` : ""}`);
        if (esProf && String(usuarioActual.id_profesional) === String(pr.id_profesional)) opt.selected = true;
        else if (String(registro?.id_profesional || "") === String(pr.id_profesional)) opt.selected = true;
        anexar(selProf, opt);
      });
      selProf.disabled = Boolean(esProf);

      const profInicial = selProf.value || (esProf ? String(usuarioActual.id_profesional) : "");
      await recargarServiciosCita(profInicial, registro?.id_servicio);
      await refrescarDisponibilidad();
    } catch (err) {
      mensaje(aviso, err.message, "error");
    }
  })();

  selProf.addEventListener("change", async () => {
    await recargarServiciosCita(selProf.value, "");
    await refrescarDisponibilidad();
  });
  inpFecha.addEventListener("change", refrescarDisponibilidad);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    btnGuardar.disabled = true;
    try {
      const payload = {
        id_paciente: selPac.value,
        id_profesional: selProf.value,
        id_servicio: selServ.value,
        fecha: inpFecha.value,
        hora: selHora.value,
        motivo: inpMotivo.value.trim(),
        estado: selEstado.value
      };
      const ruta = registro ? `/citas/${registro.id_cita}` : "/citas";
      await api(ruta, { method: registro ? "PUT" : "POST", body: JSON.stringify(payload) });
      estadoCitas().editando = null;
      cont.replaceChildren();
      estadoCitas().todo = true;
      cargarCitasModulo(1);
    } catch (err) {
      mensaje(aviso, err.message, "error");
    } finally {
      btnGuardar.disabled = false;
    }
  });
}

// ============================================================
// 5. CATÁLOGO DE TRATAMIENTOS POR ESPECIALIDAD
// ============================================================
function estadoCatalogo() {
  const d = estado("catalogo-tratamientos");
  if (!Object.prototype.hasOwnProperty.call(d, "id_especialidad")) d.id_especialidad = "";
  return d;
}

function renderizarCatalogoTratamientos() {
  const esProf = esCuentaProfesional();
  const esAdmin = esCuentaAdmin();
  const vista = seccion(esProf ? `Tratamientos · ${usuarioActual?.especialidad || "Mi especialidad"}` : "Catálogo de tratamientos por especialidad");
  const datos = estadoCatalogo();

  if (esAdmin) {
    const nuevo = crear("button", { type: "button", class: "boton-primario" }, "Nuevo tratamiento");
    nuevo.addEventListener("click", () => mostrarFormularioCatalogo(null));
    anexar(vista.cabecera, nuevo);
  }

  anexar(
    vista.raiz,
    crear(
      "p",
      { class: "descripcion-seccion" },
      esProf
        ? "Visualiza automáticamente los tratamientos activos de su especialidad. Los procedimientos quedan sujetos a valoración y autorización del profesional competente."
        : "Administre los tratamientos disponibles por especialidad y, cuando corresponda, por profesional. Los tratamientos asociados a historiales médicos no pueden eliminarse, pero sí desactivarse."
    )
  );

  const barra = crear("div", { class: "barra-herramientas" });
  const formBusq = crear("form", { class: "barra-busqueda" });
  const entrada = crear("input", { type: "search", placeholder: "Buscar tratamiento por nombre o descripción…", value: datos.q });
  const btnBuscar = crear("button", { type: "submit", class: "boton-primario" }, "Buscar");
  const btnLimpiar = crear("button", { type: "button", class: "boton-secundario" }, "Limpiar");
  anexar(formBusq, entrada, btnBuscar, btnLimpiar);
  anexar(barra, formBusq);

  if (!esProf) {
    const selEsp = crear("select", { ariaLabel: "Filtrar por especialidad" });
    anexar(selEsp, crear("option", { value: "" }, "Todas las especialidades"));
    selEsp.addEventListener("change", () => {
      datos.id_especialidad = selEsp.value;
      cargarCatalogoTratamientos(1);
    });
    anexar(barra, selEsp);
    api("/especialidades?verTodo=1&limit=50").then((resp) => {
      normalizarLista(resp).items.forEach((esp) => {
        const opt = crear("option", { value: String(esp.id_especialidad) }, esp.nombre);
        if (String(datos.id_especialidad) === String(esp.id_especialidad)) opt.selected = true;
        anexar(selEsp, opt);
      });
    }).catch(() => {});
  }

  formBusq.addEventListener("submit", (e) => {
    e.preventDefault();
    datos.q = entrada.value.trim();
    cargarCatalogoTratamientos(1);
  });
  btnLimpiar.addEventListener("click", () => {
    entrada.value = "";
    datos.q = "";
    datos.id_especialidad = "";
    cargarCatalogoTratamientos(1);
  });

  anexar(
    vista.raiz,
    barra,
    crear("div", { id: "contenedor-form-catalogo" }),
    crear("p", { class: "estado-resultados", id: "estado-catalogo", role: "status" }, "Cargando tratamientos…"),
    crear("div", { class: "tabla-scroll", id: "tabla-catalogo" }),
    crear("div", { class: "paginacion", id: "paginacion-catalogo" })
  );
  contenido.replaceChildren(vista.raiz);

  if (esAdmin && datos.editando) mostrarFormularioCatalogo(datos.editando);
  cargarCatalogoTratamientos(datos.pagina || 1);
}

async function cargarCatalogoTratamientos(pagina) {
  const datos = estadoCatalogo();
  const aviso = document.getElementById("estado-catalogo");
  const tabla = document.getElementById("tabla-catalogo");
  const pag = document.getElementById("paginacion-catalogo");
  if (!aviso || !tabla || !pag) return;

  const params = new URLSearchParams({ page: String(pagina), limit: "20" });
  if (datos.q) params.set("q", datos.q);
  if (!esCuentaProfesional() && datos.id_especialidad) params.set("id_especialidad", datos.id_especialidad);

  try {
    const resp = await api(`/catalogo-tratamientos?${params}`);
    const lista = normalizarLista(resp);
    datos.items = lista.items;
    datos.paginacion = lista.paginacion;
    datos.pagina = lista.paginacion.page;

    tabla.replaceChildren();
    pag.replaceChildren();
    if (!lista.items.length) {
      aviso.className = "estado-resultados";
      aviso.textContent = "No se encontraron tratamientos.";
      return;
    }
    aviso.className = "estado-resultados";
    aviso.textContent = `${lista.paginacion.total} tratamiento${lista.paginacion.total === 1 ? "" : "s"} disponible${lista.paginacion.total === 1 ? "" : "s"}.`;

    const esAdmin = esCuentaAdmin();
    const cols = [
      ["nombre", "Tratamiento"],
      ["descripcion", "Descripción"],
      ["especialidad", "Especialidad"],
      ["profesional", "Profesional"],
      ["precio", "Precio (Bs)"],
      ["estado", "Estado"]
    ];
    const table = crear("table");
    const head = crear("tr");
    cols.forEach(([, t]) => anexar(head, crear("th", null, t)));
    if (esAdmin) anexar(head, crear("th", null, "Acciones"));
    anexar(table, anexar(crear("thead"), head));

    const tbody = crear("tbody");
    lista.items.forEach((reg) => {
      const tr = crear("tr");
      cols.forEach(([c]) => {
        const val = c === "precio" ? numeroMoneda(reg[c]).toFixed(2) : ver(reg[c]);
        anexar(tr, crear("td", null, val));
      });
      if (esAdmin) {
        const acc = crear("td", { class: "acciones" });
        const activo = String(reg.estado || "").toLowerCase() === "activo";
        const btnEd = crear("button", { type: "button", class: "boton-tabla" }, "Editar");
        btnEd.addEventListener("click", () => mostrarFormularioCatalogo(reg));
        const btnEst = crear("button", { type: "button", class: "boton-tabla" }, activo ? "Desactivar" : "Activar");
        btnEst.addEventListener("click", async () => {
          try {
            await api(`/catalogo-tratamientos/${reg.id_catalogo_tratamiento}/estado`, {
              method: "PATCH",
              body: JSON.stringify({ estado: activo ? "Inactivo" : "Activo" })
            });
            cargarCatalogoTratamientos(datos.pagina || 1);
          } catch (err) { mensaje(aviso, err.message, "error"); }
        });
        const btnDel = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Eliminar");
        btnDel.addEventListener("click", async () => {
          if (!window.confirm("¿Desea eliminar este tratamiento del catálogo? Si ya está asociado a consultas o historiales no podrá eliminarse.")) return;
          try {
            await api(`/catalogo-tratamientos/${reg.id_catalogo_tratamiento}`, { method: "DELETE" });
            cargarCatalogoTratamientos(datos.pagina || 1);
          } catch (err) { mensaje(aviso, err.message, "error"); }
        });
        anexar(acc, btnEd, btnEst, btnDel);
        anexar(tr, acc);
      }
      anexar(tbody, tr);
    });
    anexar(table, tbody);
    anexar(tabla, table);

    if (lista.paginacion.totalPages > 1) {
      const ant = crear("button", { type: "button", disabled: lista.paginacion.page <= 1 }, "Anterior");
      const sig = crear("button", { type: "button", disabled: lista.paginacion.page >= lista.paginacion.totalPages }, "Siguiente");
      ant.addEventListener("click", () => cargarCatalogoTratamientos(lista.paginacion.page - 1));
      sig.addEventListener("click", () => cargarCatalogoTratamientos(lista.paginacion.page + 1));
      anexar(pag, ant, crear("span", null, `Página ${lista.paginacion.page} de ${lista.paginacion.totalPages}`), sig);
    }
  } catch (err) {
    aviso.className = "estado-resultados error";
    aviso.textContent = err.message;
  }
}

function mostrarFormularioCatalogo(registro) {
  const cont = document.getElementById("contenedor-form-catalogo");
  if (!cont) return;
  estadoCatalogo().editando = registro;

  const form = crear("form", { id: "formulario-registro", class: "formulario-registro" });
  anexar(form, crear("p", { class: "mensaje aviso" }, registro ? "Editando tratamiento del catálogo." : "Registre un tratamiento asociado a una especialidad."));

  const inpNombre = crear("input", { type: "text", name: "nombre", required: true, maxLength: 120, value: registro?.nombre || "" });
  const inpDesc = crear("textarea", { name: "descripcion", maxLength: 500 });
  inpDesc.value = registro?.descripcion || "";
  const selEsp = crear("select", { name: "id_especialidad", required: true });
  anexar(selEsp, crear("option", { value: "" }, "Cargando especialidades…"));
  const selProf = crear("select", { name: "id_profesional" });
  anexar(selProf, crear("option", { value: "" }, "Toda la especialidad (opcional)"));
  const inpPrecio = crear("input", { type: "number", name: "precio", min: "0", step: "0.01", value: String(numeroMoneda(registro?.precio || 0)) });
  const selEstado = crear("select", { name: "estado", required: true });
  ["Activo", "Inactivo"].forEach((est) => {
    anexar(selEstado, crear("option", { value: est, selected: (registro?.estado || "Activo") === est }, est));
  });

  const acciones = crear("div", { class: "acciones-formulario" });
  const btnGuardar = crear("button", { type: "submit" }, registro ? "Guardar cambios" : "Guardar tratamiento");
  const btnCancelar = crear("button", { type: "button", class: "boton-secundario" }, "Cancelar");
  btnCancelar.addEventListener("click", () => { estadoCatalogo().editando = null; cont.replaceChildren(); });
  anexar(acciones, btnGuardar, btnCancelar);
  const aviso = crear("p", { id: "mensaje-registro", class: "mensaje", role: "alert" });

  anexar(
    form,
    etiquetarCampo("Nombre del tratamiento", inpNombre),
    etiquetarCampo("Especialidad", selEsp),
    etiquetarCampo("Profesional específico (opcional)", selProf),
    etiquetarCampo("Precio (Bs)", inpPrecio),
    etiquetarCampo("Estado", selEstado),
    etiquetarCampo("Descripción", inpDesc),
    acciones,
    aviso
  );
  cont.replaceChildren(form);

  let profesionales = [];
  const filtrarProfs = () => {
    const idEsp = selEsp.value;
    const actual = selProf.value || (registro?.id_profesional ? String(registro.id_profesional) : "");
    selProf.replaceChildren(crear("option", { value: "" }, "Toda la especialidad (general)"));
    profesionales
      .filter((pr) => !idEsp || String(pr.id_especialidad) === String(idEsp))
      .forEach((pr) => {
        const opt = crear("option", { value: String(pr.id_profesional) }, pr.profesional);
        if (actual && actual === String(pr.id_profesional)) opt.selected = true;
        anexar(selProf, opt);
      });
  };
  selEsp.addEventListener("change", filtrarProfs);

  Promise.all([
    api("/especialidades?verTodo=1&limit=50"),
    api("/profesionales?verTodo=1&limit=50")
  ]).then(([respEsp, respProf]) => {
    profesionales = normalizarLista(respProf).items;
    selEsp.replaceChildren(crear("option", { value: "" }, "Seleccione especialidad"));
    normalizarLista(respEsp).items.forEach((esp) => {
      const opt = crear("option", { value: String(esp.id_especialidad) }, esp.nombre);
      if (String(registro?.id_especialidad || estadoCatalogo().id_especialidad || "") === String(esp.id_especialidad)) opt.selected = true;
      anexar(selEsp, opt);
    });
    filtrarProfs();
  }).catch(() => {});

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    btnGuardar.disabled = true;
    try {
      const payload = {
        nombre: inpNombre.value.trim(),
        descripcion: inpDesc.value.trim(),
        id_especialidad: Number(selEsp.value),
        id_profesional: selProf.value ? Number(selProf.value) : null,
        precio: Number(inpPrecio.value || 0),
        estado: selEstado.value
      };
      const ruta = registro ? `/catalogo-tratamientos/${registro.id_catalogo_tratamiento}` : "/catalogo-tratamientos";
      await api(ruta, { method: registro ? "PUT" : "POST", body: JSON.stringify(payload) });
      estadoCatalogo().editando = null;
      cont.replaceChildren();
      cargarCatalogoTratamientos(1);
    } catch (err) {
      mensaje(aviso, err.message, "error");
    } finally {
      btnGuardar.disabled = false;
    }
  });
}

// ============================================================
// 6. CONFIGURACIÓN INSTITUCIONAL DE PÁGINA PÚBLICA (ADMIN)
// ============================================================
async function renderizarConfiguracionPublica() {
  const vista = seccion("Configuración de página pública");
  anexar(
    vista.raiz,
    crear(
      "p",
      { class: "descripcion-seccion" },
      "Complete o actualice la información institucional, medios de contacto, redes sociales e imagen de portada visibles para los visitantes antes de iniciar sesión. Las direcciones de sucursales se administran desde el módulo Sucursales."
    )
  );

  const estadoCarga = crear("p", { class: "estado-resultados" }, "Cargando configuración actual…");
  const contForm = crear("div");
  anexar(vista.raiz, estadoCarga, contForm);
  contenido.replaceChildren(vista.raiz);

  try {
    const resp = await api("/configuracion-publica");
    const cfg = resp.item || {};
    estadoCarga.remove();

    const form = crear("form", { class: "formulario-registro" });
    const inpNombre = crear("input", { type: "text", name: "nombre_institucion", required: true, maxLength: 140, value: cfg.nombre_institucion || "Policlínica Rivera" });
    const inpSubtitulo = crear("input", { type: "text", name: "subtitulo", required: true, maxLength: 180, value: cfg.subtitulo || "Centro Médico Integral - Cochabamba" });
    const inpImagen = crear("input", { type: "text", name: "imagen_portada", required: true, maxLength: 260, value: cfg.imagen_portada || "/assets/portada-clinica.jpg" });
    const inpTel = crear("input", { type: "text", name: "telefono", maxLength: 60, value: cfg.telefono || "", placeholder: "Ej. +591 4 ..." });
    const inpWhatsapp = crear("input", { type: "text", name: "whatsapp", maxLength: 60, value: cfg.whatsapp || "", placeholder: "Ej. +591 7..." });
    const inpCorreo = crear("input", { type: "email", name: "correo", maxLength: 140, value: cfg.correo || "", placeholder: "Ej. contacto@..." });
    const inpHorario = crear("input", { type: "text", name: "horario_general", maxLength: 220, value: cfg.horario_general || "", placeholder: "Opcional (si se deja vacío se calcula de los horarios activos)" });
    const inpFacebook = crear("input", { type: "text", name: "facebook", maxLength: 180, value: cfg.facebook || "", placeholder: "Usuario o página de Facebook" });
    const inpInstagram = crear("input", { type: "text", name: "instagram", maxLength: 180, value: cfg.instagram || "", placeholder: "Usuario o perfil de Instagram" });

    const inpDescPortada = crear("textarea", { name: "descripcion_portada", maxLength: 600 });
    inpDescPortada.value = cfg.descripcion_portada || "";
    const inpSobre = crear("textarea", { name: "sobre_nosotros", maxLength: 2000 });
    inpSobre.value = cfg.sobre_nosotros || "";
    const inpMision = crear("textarea", { name: "mision", maxLength: 1500 });
    inpMision.value = cfg.mision || "";
    const inpEnfoque = crear("textarea", { name: "enfoque_institucional", maxLength: 1500 });
    inpEnfoque.value = cfg.enfoque_institucional || "";

    const acciones = crear("div", { class: "acciones-formulario" });
    const btnGuardar = crear("button", { type: "submit" }, "Guardar configuración pública");
    anexar(acciones, btnGuardar);
    const aviso = crear("p", { class: "mensaje", role: "alert" });

    anexar(
      form,
      etiquetarCampo("Nombre de la institución", inpNombre),
      etiquetarCampo("Subtítulo principal", inpSubtitulo),
      etiquetarCampo("Imagen de portada (/assets/...)", inpImagen),
      etiquetarCampo("Teléfono institucional", inpTel),
      etiquetarCampo("WhatsApp de atención", inpWhatsapp),
      etiquetarCampo("Correo electrónico", inpCorreo),
      etiquetarCampo("Horario general visible", inpHorario),
      etiquetarCampo("Facebook", inpFacebook),
      etiquetarCampo("Instagram", inpInstagram),
      etiquetarCampo("Descripción en portada", inpDescPortada, "campo-completo"),
      etiquetarCampo("Sobre nosotros", inpSobre, "campo-completo"),
      etiquetarCampo("Misión institucional", inpMision, "campo-completo"),
      etiquetarCampo("Enfoque de atención", inpEnfoque, "campo-completo"),
      acciones,
      aviso
    );
    contForm.replaceChildren(form);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      btnGuardar.disabled = true;
      try {
        const res = await api("/configuracion-publica", {
          method: "PUT",
          body: JSON.stringify({
            nombre_institucion: inpNombre.value.trim(),
            subtitulo: inpSubtitulo.value.trim(),
            imagen_portada: inpImagen.value.trim(),
            telefono: inpTel.value.trim(),
            whatsapp: inpWhatsapp.value.trim(),
            correo: inpCorreo.value.trim(),
            horario_general: inpHorario.value.trim(),
            facebook: inpFacebook.value.trim(),
            instagram: inpInstagram.value.trim(),
            descripcion_portada: inpDescPortada.value.trim(),
            sobre_nosotros: inpSobre.value.trim(),
            mision: inpMision.value.trim(),
            enfoque_institucional: inpEnfoque.value.trim()
          })
        });
        mensaje(aviso, res.mensaje || "Configuración guardada correctamente.", "exito");
        if (typeof window.recargarVistaPublica === "function") window.recargarVistaPublica();
      } catch (err) {
        mensaje(aviso, err.message, "error");
      } finally {
        btnGuardar.disabled = false;
      }
    });
  } catch (err) {
    estadoCarga.className = "estado-resultados error";
    estadoCarga.textContent = err.message;
  }
}

function estadoServiciosModulo() {
  if (!estados.has("servicios-mod")) {
    estados.set("servicios-mod", {
      q: "",
      id_especialidad: "",
      estado: "",
      pagina: 1,
      items: [],
      paginacion: null,
      editando: null
    });
  }
  return estados.get("servicios-mod");
}

function renderizarServiciosModulo() {
  const datos = estadoServiciosModulo();
  const esProf = esCuentaProfesional();
  const esAdmin = esCuentaAdmin();
  const puedeCrear = esAdmin && puede("servicios", "create");
  const especialidadPropia = usuarioActual?.especialidad || "";

  const vista = crearVistaSeccion(
    esProf ? "Servicios de mi especialidad" : "Servicios clínicos",
    esProf
      ? `Servicios habilitados para ${especialidadPropia || "su especialidad asignada"}.`
      : "Catálogo de servicios clínicos organizado por especialidad y área de atención."
  );

  if (puedeCrear) {
    const btnNuevo = crear("button", { type: "button" }, "+ Nuevo servicio");
    btnNuevo.addEventListener("click", () => {
      datos.editando = null;
      mostrarFormularioServicio(null);
    });
    anexar(vista.cabecera, btnNuevo);
  }

  const barra = crear("div", { class: "filtro-barra" });
  const formBusq = crear("form", { class: "barra-busqueda" });
  const entrada = crear("input", {
    type: "search",
    value: datos.q || "",
    placeholder: esProf ? "Buscar por nombre o descripción…" : "Buscar servicio, descripción, área o especialidad…"
  });
  const btnBuscar = crear("button", { type: "submit" }, "Buscar");
  const btnLimpiar = crear("button", { type: "button", class: "boton-secundario" }, "Limpiar");
  anexar(formBusq, entrada, btnBuscar, btnLimpiar);
  anexar(barra, formBusq);

  let selEsp = null;
  let selEstado = null;
  if (!esProf) {
    selEsp = crear("select", { "aria-label": "Filtrar por especialidad" });
    anexar(selEsp, crear("option", { value: "" }, "Todas las especialidades"));
    selEsp.addEventListener("change", () => {
      datos.id_especialidad = selEsp.value;
      cargarServiciosModulo(1);
    });
    anexar(barra, selEsp);

    selEstado = crear("select", { "aria-label": "Filtrar por estado" });
    [
      ["", "Todos los estados"],
      ["activo", "Solo activos"],
      ["inactivo", "Solo inactivos"]
    ].forEach(([val, textoOpt]) => {
      const opt = crear("option", { value: val }, textoOpt);
      if (String(datos.estado || "") === val) opt.selected = true;
      anexar(selEstado, opt);
    });
    selEstado.addEventListener("change", () => {
      datos.estado = selEstado.value;
      cargarServiciosModulo(1);
    });
    anexar(barra, selEstado);

    api("/especialidades?verTodo=1&limit=50").then((resp) => {
      normalizarLista(resp).items.forEach((esp) => {
        const opt = crear("option", { value: String(esp.id_especialidad) }, esp.nombre);
        if (String(datos.id_especialidad || "") === String(esp.id_especialidad)) opt.selected = true;
        anexar(selEsp, opt);
      });
    }).catch(() => {});
  }

  formBusq.addEventListener("submit", (e) => {
    e.preventDefault();
    datos.q = entrada.value.trim();
    cargarServiciosModulo(1);
  });
  btnLimpiar.addEventListener("click", () => {
    entrada.value = "";
    datos.q = "";
    datos.id_especialidad = "";
    datos.estado = "";
    if (selEsp) selEsp.value = "";
    if (selEstado) selEstado.value = "";
    cargarServiciosModulo(1);
  });

  anexar(
    vista.raiz,
    barra,
    crear("div", { id: "contenedor-form-servicio" }),
    crear("p", { class: "estado-resultados", id: "estado-servicios", role: "status" }, "Cargando servicios…"),
    crear("div", { class: "tabla-scroll", id: "tabla-servicios" }),
    crear("div", { class: "paginacion", id: "paginacion-servicios" })
  );
  contenido.replaceChildren(vista.raiz);

  if (esAdmin && datos.editando) {
    mostrarFormularioServicio(datos.editando);
  }
  cargarServiciosModulo(datos.pagina || 1);
}

async function cargarServiciosModulo(pagina) {
  const datos = estadoServiciosModulo();
  const aviso = document.getElementById("estado-servicios");
  const contTabla = document.getElementById("tabla-servicios");
  const contPag = document.getElementById("paginacion-servicios");
  if (!aviso || !contTabla || !contPag) return;

  const params = new URLSearchParams({ page: String(pagina), limit: "25", verTodo: "1" });
  if (datos.q) params.set("q", datos.q);
  if (!esCuentaProfesional()) {
    if (datos.id_especialidad) params.set("id_especialidad", datos.id_especialidad);
    if (datos.estado) params.set("estado", datos.estado);
  }

  try {
    const resp = await api(`/servicios?${params}`);
    const lista = normalizarLista(resp);
    // Evitar duplicados accidentales en vista
    const vistos = new Set();
    const unicos = lista.items.filter((item) => {
      const clave = String(item.id_servicio);
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    });

    datos.items = unicos;
    datos.paginacion = lista.paginacion;
    datos.pagina = lista.paginacion.page;
    contTabla.replaceChildren();
    contPag.replaceChildren();

    if (!unicos.length) {
      aviso.className = "estado-resultados";
      aviso.textContent = "No se encontraron servicios con los criterios seleccionados.";
      return;
    }
    const total = Number(lista.paginacion.total || unicos.length);
    aviso.className = "estado-resultados";
    aviso.textContent = `${total} servicio${total === 1 ? "" : "s"} disponible${total === 1 ? "" : "s"}.`;

    const esAdmin = esCuentaAdmin();
    const puedeEditar = esAdmin && puede("servicios", "update");
    const puedeEliminar = esAdmin && puede("servicios", "delete");
    const mostrarAcciones = puedeEditar || puedeEliminar;

    const cols = [
      ["nombre_servicio", "Servicio"],
      ["descripcion", "Descripción"],
      ["especialidad", "Especialidad"],
      ["area", "Área"],
      ["precio", "Precio (Bs)"],
      ["estado", "Estado"]
    ];
    const table = crear("table");
    const head = crear("tr");
    cols.forEach(([, titulo]) => anexar(head, crear("th", null, titulo)));
    if (mostrarAcciones) anexar(head, crear("th", null, "Acciones"));
    anexar(table, anexar(crear("thead"), head));

    const tbody = crear("tbody");
    unicos.forEach((reg) => {
      const tr = crear("tr");
      cols.forEach(([campo]) => {
        if (campo === "precio") {
          anexar(tr, crear("td", null, numeroMoneda(reg.precio).toFixed(2)));
        } else if (campo === "estado") {
          const est = String(reg.estado || "Activo");
          const tdEst = crear("td");
          anexar(tdEst, crear("span", { class: `insignia-estado ${est.toLowerCase() === "activo" ? "activo" : "inactivo"}` }, est));
          anexar(tr, tdEst);
        } else {
          anexar(tr, crear("td", null, ver(reg[campo])));
        }
      });

      if (mostrarAcciones) {
        const tdAcc = crear("td", { class: "acciones-tabla" });
        if (puedeEditar) {
          const btnEdit = crear("button", { type: "button", class: "boton-tabla" }, "Editar");
          btnEdit.addEventListener("click", () => {
            datos.editando = reg;
            mostrarFormularioServicio(reg);
          });
          const activo = String(reg.estado || "Activo").toLowerCase() === "activo";
          const btnEstado = crear("button", { type: "button", class: "boton-tabla" }, activo ? "Desactivar" : "Activar");
          btnEstado.addEventListener("click", async () => {
            try {
              await api(`/servicios/${encodeURIComponent(reg.id_servicio)}/estado`, {
                method: "PATCH",
                body: JSON.stringify({ estado: activo ? "Inactivo" : "Activo" })
              });
              cargarServiciosModulo(datos.pagina || 1);
            } catch (err) {
              aviso.className = "estado-resultados error";
              aviso.textContent = err.message;
            }
          });
          anexar(tdAcc, btnEdit, btnEstado);
        }
        if (puedeEliminar) {
          const btnDel = crear("button", { type: "button", class: "boton-tabla boton-peligro" }, "Eliminar");
          btnDel.addEventListener("click", async () => {
            if (!window.confirm(`¿Desea eliminar el servicio "${reg.nombre_servicio}"?`)) return;
            try {
              await api(`/servicios/${encodeURIComponent(reg.id_servicio)}`, { method: "DELETE" });
              cargarServiciosModulo(datos.pagina || 1);
            } catch (err) {
              aviso.className = "estado-resultados error";
              aviso.textContent = err.message;
            }
          });
          anexar(tdAcc, btnDel);
        }
        anexar(tr, tdAcc);
      }
      anexar(tbody, tr);
    });
    anexar(table, tbody);
    anexar(contTabla, table);

    if (lista.paginacion.totalPaginas > 1) {
      const btnAnt = crear("button", { type: "button", class: "boton-secundario", disabled: datos.pagina <= 1 }, "Anterior");
      btnAnt.addEventListener("click", () => cargarServiciosModulo(datos.pagina - 1));
      const info = crear("span", null, `Página ${datos.pagina} de ${lista.paginacion.totalPaginas}`);
      const btnSig = crear("button", { type: "button", class: "boton-secundario", disabled: datos.pagina >= lista.paginacion.totalPaginas }, "Siguiente");
      btnSig.addEventListener("click", () => cargarServiciosModulo(datos.pagina + 1));
      anexar(contPag, btnAnt, info, btnSig);
    }
  } catch (err) {
    aviso.className = "estado-resultados error";
    aviso.textContent = err.message;
  }
}

async function mostrarFormularioServicio(reg) {
  const cont = document.getElementById("contenedor-form-servicio");
  if (!cont) return;
  const esNuevo = !reg;

  const panel = crear("div", { class: "panel-asignaciones" });
  anexar(panel, crear("h3", null, esNuevo ? "Registrar nuevo servicio" : `Editar servicio: ${reg.nombre_servicio}`));
  const form = crear("form", { class: "formulario-registro" });

  const inpNombre = crear("input", { type: "text", name: "nombre_servicio", required: true, maxLength: 100, value: reg?.nombre_servicio || "", placeholder: "Nombre claro del servicio" });
  const selEsp = crear("select", { name: "id_especialidad", required: true });
  anexar(selEsp, crear("option", { value: "" }, "Seleccione especialidad"));
  const selArea = crear("select", { name: "id_area" });
  anexar(selArea, crear("option", { value: "" }, "Sin área específica"));
  const inpPrecio = crear("input", { type: "number", name: "precio", required: true, min: 0, step: "0.01", value: reg?.precio !== undefined && reg?.precio !== null ? String(reg.precio) : "0.00" });
  const selEstado = crear("select", { name: "estado", required: true });
  ["Activo", "Inactivo"].forEach((est) => {
    const opt = crear("option", { value: est }, est);
    if (String(reg?.estado || "Activo").toLowerCase() === est.toLowerCase()) opt.selected = true;
    anexar(selEstado, opt);
  });
  const inpDesc = crear("textarea", { name: "descripcion", maxLength: 300, placeholder: "Descripción clara de lo que incluye el servicio" });
  inpDesc.value = reg?.descripcion || "";

  const acciones = crear("div", { class: "acciones-formulario" });
  const btnGuardar = crear("button", { type: "submit" }, esNuevo ? "Guardar servicio" : "Actualizar servicio");
  const btnCancelar = crear("button", { type: "button", class: "boton-secundario" }, "Cancelar");
  btnCancelar.addEventListener("click", () => {
    estadoServiciosModulo().editando = null;
    cont.replaceChildren();
  });
  anexar(acciones, btnGuardar, btnCancelar);
  const aviso = crear("p", { class: "mensaje", role: "alert" });

  anexar(
    form,
    etiquetarCampo("Nombre del servicio", inpNombre),
    etiquetarCampo("Especialidad", selEsp),
    etiquetarCampo("Área clínica", selArea),
    etiquetarCampo("Precio (Bs)", inpPrecio),
    etiquetarCampo("Estado", selEstado),
    etiquetarCampo("Descripción", inpDesc, "campo-completo"),
    acciones,
    aviso
  );
  anexar(panel, form);
  cont.replaceChildren(panel);

  try {
    const [respEsps, respAreas] = await Promise.all([
      api("/especialidades?verTodo=1&limit=50"),
      api("/areas?verTodo=1&limit=50")
    ]);
    normalizarLista(respEsps).items.forEach((esp) => {
      const opt = crear("option", { value: String(esp.id_especialidad) }, esp.nombre);
      if (String(reg?.id_especialidad || "") === String(esp.id_especialidad)) opt.selected = true;
      anexar(selEsp, opt);
    });
    normalizarLista(respAreas).items.forEach((area) => {
      const opt = crear("option", { value: String(area.id_area) }, area.nombre);
      if (String(reg?.id_area || "") === String(area.id_area)) opt.selected = true;
      anexar(selArea, opt);
    });
  } catch (err) {
    mensaje(aviso, err.message, "error");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    btnGuardar.disabled = true;
    try {
      const payload = {
        nombre_servicio: inpNombre.value.trim(),
        id_especialidad: Number(selEsp.value),
        id_area: selArea.value ? Number(selArea.value) : null,
        precio: Number(inpPrecio.value),
        estado: selEstado.value,
        descripcion: inpDesc.value.trim()
      };
      if (esNuevo) {
        await api("/servicios", { method: "POST", body: JSON.stringify(payload) });
      } else {
        await api(`/servicios/${encodeURIComponent(reg.id_servicio)}`, { method: "PUT", body: JSON.stringify(payload) });
      }
      estadoServiciosModulo().editando = null;
      cont.replaceChildren();
      cargarServiciosModulo(esNuevo ? 1 : estadoServiciosModulo().pagina || 1);
    } catch (err) {
      mensaje(aviso, err.message, "error");
    } finally {
      btnGuardar.disabled = false;
    }
  });
}
