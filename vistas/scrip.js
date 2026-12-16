"use strict";

const CLAVE_TOKEN = "policlinica_token";
const LIMITE = 10;

const MODULOS = [
  { id: "areas", ruta: "areas", titulo: "Áreas", clave: "id_area", ayuda: "Busque por nombre o descripción.", campos: [f("nombre", "Nombre", true), f("descripcion", "Descripción")], columnas: [["nombre", "Nombre"], ["descripcion", "Descripción"]] },
  { id: "especialidades", ruta: "especialidades", titulo: "Especialidades", clave: "id_especialidad", ayuda: "Busque por nombre o descripción.", campos: [f("nombre", "Nombre", true), f("descripcion", "Descripción"), select("estado", "Estado", ["Activo", "Inactivo"], true)], columnas: [["nombre", "Nombre"], ["descripcion", "Descripción"], ["estado", "Estado"]] },
  { id: "pacientes", ruta: "pacientes", titulo: "Pacientes", clave: "id_paciente", ayuda: "Busque por nombre, apellidos, CI o teléfono.", campos: [f("nombre", "Nombre", true), f("apellido_pa", "Apellido paterno", true), f("apellido_ma", "Apellido materno", true), f("ci", "CI"), f("telefono", "Teléfono", false, "tel"), f("fecha_nacimiento", "Fecha de nacimiento", false, "date"), f("direccion", "Dirección"), select("sexo", "Sexo", ["Femenino", "Masculino", "Otro"])], columnas: [["paciente", "Paciente"], ["ci", "CI"], ["telefono", "Teléfono"], ["fecha_nacimiento", "Nacimiento"], ["sexo", "Sexo"], ["profesionales_asignados", "Profesional responsable"]] },
  { id: "profesionales", ruta: "profesionales", titulo: "Profesionales", clave: "id_profesional", ayuda: "Busque por nombre, apellido, teléfono, cargo, área o especialidad.", campos: [f("nombre", "Nombre", true), f("apellido_pa", "Apellido paterno", true), f("apellido_ma", "Apellido materno", true), f("telefono", "Teléfono", false, "tel"), f("cargo", "Cargo"), relacion("id_area", "Área", "areas", "id_area", ["nombre"]), relacion("id_especialidad", "Especialidad principal", "especialidades", "id_especialidad", ["nombre"], true), select("estado", "Estado", ["Activo", "Inactivo"], true)], columnas: [["profesional", "Profesional"], ["telefono", "Teléfono"], ["cargo", "Cargo"], ["area", "Área"], ["especialidad", "Especialidad"], ["estado", "Estado"]] },
  { id: "servicios", ruta: "servicios", titulo: "Servicios", clave: "id_servicio", ayuda: "Busque por nombre, descripción, especialidad o área.", campos: [f("nombre_servicio", "Nombre del servicio", true), f("descripcion", "Descripción", false, "textarea"), f("precio", "Precio (Bs)", true, "number", { min: "0", step: "0.01" }), relacion("id_especialidad", "Especialidad", "especialidades", "id_especialidad", ["nombre"], true), relacion("id_area", "Área", "areas", "id_area", ["nombre"]), select("estado", "Estado", ["Activo", "Inactivo"], true)], columnas: [["nombre_servicio", "Servicio"], ["especialidad", "Especialidad"], ["descripcion", "Descripción"], ["precio", "Precio (Bs)"], ["area", "Área"], ["estado", "Estado"]] },
  { id: "citas", ruta: "citas", titulo: "Citas médicas", clave: "id_cita", ayuda: "Busque por paciente, profesional, especialidad, servicio o fecha (AAAA-MM-DD).", campos: [relacion("id_paciente", "Paciente", "pacientes", "id_paciente", ["paciente", "nombre"], true), relacion("id_profesional", "Profesional", "profesionales", "id_profesional", ["profesional", "nombre"], true), relacion("id_servicio", "Servicio", "servicios", "id_servicio", ["nombre_servicio"], true), f("fecha", "Fecha", true, "date"), f("hora", "Hora", true, "time"), select("estado", "Estado", ["Pendiente", "Confirmada", "Atendida", "Cancelada"])], columnas: [["paciente", "Paciente"], ["profesional", "Profesional"], ["especialidad", "Especialidad"], ["servicio", "Servicio"], ["fecha", "Fecha"], ["hora", "Hora"], ["estado", "Estado"]] },
  { id: "consultas", ruta: "consultas", titulo: "Consultas históricas", clave: "id_consulta", soloLectura: true, ayuda: "Consulte las atenciones anteriores. Las nuevas consultas se registran desde Consultas médicas.", campos: [], columnas: [["paciente", "Paciente"], ["profesional", "Profesional"], ["especialidad", "Especialidad"], ["servicio", "Servicio"], ["fecha_consulta", "Fecha"], ["motivo", "Motivo"], ["diagnostico", "Diagnóstico"]] },
  { id: "historial-medico", ruta: "historial-medico", titulo: "Historial médico", clave: "id_historial", ayuda: "Busque por paciente, profesional, antecedentes, alergias o fecha.", campos: [f("fecha", "Fecha", false, "date"), f("antecedentes", "Antecedentes", false, "textarea"), f("alergias", "Alergias"), f("observaciones", "Observaciones", false, "textarea"), relacion("id_paciente", "Paciente", "pacientes", "id_paciente", ["paciente", "nombre"], true)], columnas: [["paciente", "Paciente"], ["profesional", "Profesional"], ["especialidad", "Especialidad"], ["fecha", "Fecha"], ["antecedentes", "Antecedentes"], ["alergias", "Alergias"], ["observaciones", "Observaciones"]] },
  { id: "tratamientos", ruta: "tratamientos", titulo: "Tratamientos históricos", clave: "id_tratamiento", soloLectura: true, ayuda: "Consulte tratamientos anteriores. Los tratamientos nuevos se registran en Consultas médicas.", campos: [], columnas: [["nombre_tratamiento", "Tratamiento"], ["paciente", "Paciente"], ["profesional", "Profesional"], ["fecha_inicio", "Inicio"], ["fecha_fin", "Fin"], ["estado", "Estado"]] },
  { id: "medicamentos", ruta: "medicamentos", titulo: "Medicamentos", clave: "id_medicamento", ayuda: "Busque por nombre, tipo o descripción.", campos: [f("nombre", "Nombre", true), f("tipo", "Tipo"), f("descripcion", "Descripción", false, "textarea"), f("cantidad", "Cantidad", false, "number", { min: "0", step: "1" }), f("precio", "Precio (Bs)", false, "number", { min: "0", step: "0.01" })], columnas: [["nombre", "Nombre"], ["tipo", "Tipo"], ["descripcion", "Descripción"], ["cantidad", "Cantidad"], ["precio", "Precio (Bs)"]] },
  { id: "recetas", ruta: "recetas", titulo: "Recetas históricas", clave: "id_receta", soloLectura: true, ayuda: "Consulte recetas existentes. Las recetas nuevas se emiten al registrar medicamentos en Consultas médicas.", campos: [], columnas: [["paciente", "Paciente"], ["profesional", "Profesional"], ["fecha", "Fecha"], ["indicaciones", "Indicaciones"]] },
  { id: "pagos", ruta: "pagos", titulo: "Pagos y cobros", clave: "id_pago", ayuda: "Gestione las cuentas pendientes generadas por los profesionales y consulte los comprobantes de cobro.", campos: [], columnas: [["paciente", "Paciente"], ["servicio", "Servicio"], ["concepto", "Concepto"], ["fecha_pago", "Fecha de pago"], ["monto", "Importe (Bs)"], ["metodo_pago", "Método"], ["estado", "Estado"]] },
  { id: "sucursales", ruta: "sucursales", titulo: "Sucursales", clave: "id_sucursal", ayuda: "Administre las sucursales de atención.", campos: [f("nombre", "Nombre de la sucursal", true), f("direccion", "Dirección"), f("telefono", "Teléfono"), select("estado", "Estado", ["Activo", "Inactivo"], true)], columnas: [["nombre", "Sucursal"], ["direccion", "Dirección"], ["telefono", "Teléfono"], ["estado", "Estado"]] },
  { id: "metodos-pago", ruta: "metodos-pago", titulo: "Métodos de pago", clave: "id_metodo_pago", ayuda: "Configure los métodos de pago habilitados para recepción.", campos: [f("nombre", "Nombre", true), f("descripcion", "Descripción"), select("estado", "Estado", ["Activo", "Inactivo"], true)], columnas: [["nombre", "Método"], ["descripcion", "Descripción"], ["estado", "Estado"]] }
];

const PERMISOS = [
  ["areas:read", "Consultar áreas"], ["areas:create", "Crear áreas"], ["areas:update", "Editar áreas"], ["areas:delete", "Eliminar áreas"],
  ["especialidades:read", "Consultar especialidades"], ["especialidades:create", "Crear especialidades"], ["especialidades:update", "Editar especialidades"], ["especialidades:delete", "Eliminar especialidades"],
  ["pacientes:read", "Consultar pacientes"], ["pacientes:create", "Registrar pacientes"], ["pacientes:update", "Editar pacientes"], ["pacientes:delete", "Eliminar pacientes"],
  ["profesionales:read", "Consultar profesionales"], ["profesionales:create", "Registrar profesionales"], ["profesionales:update", "Editar profesionales"], ["profesionales:delete", "Eliminar profesionales"],
  ["servicios:read", "Consultar servicios"], ["servicios:create", "Crear servicios"], ["servicios:update", "Editar servicios"], ["servicios:delete", "Eliminar servicios"],
  ["citas:read", "Consultar citas"], ["citas:create", "Crear citas"], ["citas:update", "Editar citas"], ["citas:delete", "Eliminar citas"],
  ["consultas:read", "Consultar consultas"], ["consultas:create", "Crear consultas"], ["consultas:update", "Editar consultas"], ["consultas:delete", "Eliminar consultas"],
  ["historial-medico:read", "Consultar historiales"], ["historial-medico:create", "Crear historiales"], ["historial-medico:update", "Editar historiales"], ["historial-medico:delete", "Eliminar historiales"],
  ["tratamientos:read", "Consultar tratamientos históricos"], ["tratamientos:create", "Crear tratamientos"], ["tratamientos:update", "Editar tratamientos"], ["tratamientos:delete", "Eliminar tratamientos"],
  ["catalogo-tratamientos:read", "Consultar catálogo por especialidad"], ["catalogo-tratamientos:create", "Crear tratamientos en catálogo"], ["catalogo-tratamientos:update", "Editar tratamientos del catálogo"], ["catalogo-tratamientos:delete", "Eliminar tratamientos del catálogo"],
  ["horarios:read", "Consultar horarios de atención"], ["horarios:create", "Crear horarios"], ["horarios:update", "Editar horarios"], ["horarios:delete", "Eliminar horarios"],
  ["asignaciones:read", "Consultar asignaciones de pacientes"], ["asignaciones:create", "Asignar pacientes"], ["asignaciones:update", "Reasignar pacientes"], ["asignaciones:delete", "Desactivar asignaciones"],
  ["medicamentos:read", "Consultar medicamentos"], ["medicamentos:create", "Crear medicamentos"], ["medicamentos:update", "Editar medicamentos"], ["medicamentos:delete", "Eliminar medicamentos"],
  ["recetas:read", "Consultar recetas"], ["recetas:create", "Crear recetas"], ["recetas:update", "Editar recetas"], ["recetas:delete", "Eliminar recetas"],
  ["pagos:read", "Consultar pagos"], ["pagos:create", "Crear pagos"], ["pagos:update", "Editar pagos"], ["pagos:delete", "Eliminar pagos"],
  ["atenciones:read", "Consultar atenciones médicas"], ["atenciones:create", "Registrar atenciones médicas"], ["atenciones:update", "Modificar atenciones autorizadas"],
  ["reportes:read", "Consultar reportes"], ["reportes:export", "Exportar reportes"],
  ["usuarios:read", "Consultar usuarios"], ["usuarios:create", "Crear usuarios"], ["usuarios:update", "Editar usuarios"], ["usuarios:delete", "Desactivar usuarios"], ["usuarios:password", "Restablecer contraseñas"], ["usuarios:permissions", "Asignar permisos"], ["permisos:read", "Consultar permisos disponibles"]
];

const USUARIOS = {
  id: "usuarios", ruta: "usuarios", titulo: "Usuarios y permisos", clave: "id_usuario", ayuda: "Busque por usuario, nombre completo o rol.",
  campos: [f("nombre_usuario", "Nombre de usuario", true), f("nombre_completo", "Nombre completo", true), select("rol", "Rol", ["administrador", "recepcionista", "empleado", "profesional"], true), relacion("id_profesional", "Perfil profesional", "profesionales", "id_profesional", ["profesional", "nombre"], false, "profesional"), f("contrasena", "Contraseña inicial", true, "password", {}, true), { nombre: "activo", etiqueta: "Cuenta activa", tipo: "checkbox" }, { nombre: "permisos", etiqueta: "Permisos específicos", tipo: "permisos" }],
  columnas: [["nombre_usuario", "Usuario"], ["nombre_completo", "Nombre"], ["rol", "Rol"], ["profesional", "Perfil profesional"], ["especialidad", "Especialidad"], ["activo", "Estado"]]
};

const MODULO_ATENCIONES = {
  id: "atenciones",
  titulo: "Consultas médicas",
  ayuda: "Registre la atención en orden: consulta, indicaciones y pago. Las etapas siguientes se habilitan al finalizar correctamente la anterior."
};

const MODULO_REPORTES = {
  id: "reportes",
  titulo: "Reportes",
  ayuda: "Consulte información real de la policlínica, aplique filtros y exporte el resultado."
};

const ETIQUETAS_PERMISO = {
  areas: "Áreas", especialidades: "Especialidades", pacientes: "Pacientes", profesionales: "Profesionales",
  servicios: "Servicios", citas: "Citas", consultas: "Consultas", "historial-medico": "Historial médico",
  tratamientos: "Tratamientos históricos", "catalogo-tratamientos": "Catálogo de tratamientos",
  horarios: "Horarios de atención", asignaciones: "Asignaciones de pacientes",
  medicamentos: "Medicamentos", recetas: "Recetas", pagos: "Pagos",
  atenciones: "Atenciones médicas", reportes: "Reportes", usuarios: "Usuarios", permisos: "Permisos",
  resumen: "Inicio", auditoria: "Auditoría", sucursales: "Sucursales", "metodos-pago": "Métodos de pago"
};

function f(nombre, etiqueta, requerido, tipo, atributos, soloNuevo) { return { nombre, etiqueta, requerido: Boolean(requerido), tipo: tipo || "text", atributos: atributos || {}, soloNuevo: Boolean(soloNuevo) }; }
function select(nombre, etiqueta, opciones, requerido) { return { nombre, etiqueta, tipo: "select", opciones, requerido: Boolean(requerido) }; }
function relacion(nombre, etiqueta, ruta, clave, texto, requerido, dependeRol) { return { nombre, etiqueta, tipo: "relacion", ruta, clave, texto, requerido: Boolean(requerido), dependeRol: dependeRol || "" }; }

const vistaPublica = document.getElementById("vista-publica");
const vistaLogin = document.getElementById("vista-login");
const aplicacion = document.getElementById("aplicacion");
const contenido = document.getElementById("contenido-principal");
const listaMenu = document.getElementById("lista-menu");
const menu = document.getElementById("menu");
const botonMenu = document.getElementById("btn-menu");
const estados = new Map();
let usuarioActual = null;
let moduloActual = "inicio";

function crear(tag, atributos, texto) {
  const elemento = document.createElement(tag);
  Object.entries(atributos || {}).forEach(([clave, valor]) => {
    if (valor === undefined || valor === null || valor === false) return;
    if (clave === "class") elemento.className = valor;
    else if (clave === "for") elemento.htmlFor = valor;
    else if (clave === "data") Object.entries(valor).forEach(([dato, contenidoDato]) => { elemento.dataset[dato] = contenidoDato; });
    else if (clave in elemento) elemento[clave] = valor;
    else elemento.setAttribute(clave, valor);
  });
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function anexar(padre, ...hijos) { hijos.filter(Boolean).forEach((hijo) => padre.append(hijo)); return padre; }
function token() { return sessionStorage.getItem(CLAVE_TOKEN); }
function estado(id) {
  if (!estados.has(id)) estados.set(id, { q: "", todo: false, pagina: 1, items: [], paginacion: null, editando: null });
  return estados.get(id);
}

function puede(modulo, accion) {
  if (!usuarioActual) return false;
  if (String(usuarioActual.rol).toLowerCase() === "administrador") return true;
  const permisos = Array.isArray(usuarioActual.permisos) ? usuarioActual.permisos : [];
  return permisos.includes("*") || permisos.includes(`${modulo}:*`) || permisos.includes(`${modulo}:${accion}`);
}

async function api(ruta, opciones = {}) {
  const cabeceras = new Headers(opciones.headers || {});
  if (token()) cabeceras.set("Authorization", `Bearer ${token()}`);
  if (opciones.body && !cabeceras.has("Content-Type")) cabeceras.set("Content-Type", "application/json");
  let respuesta;
  try { respuesta = await fetch(ruta, { ...opciones, headers: cabeceras, credentials: "same-origin" }); }
  catch (_) { throw new Error("No se pudo conectar con el servidor."); }
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    if (respuesta.status === 401 && ruta !== "/auth/login") mostrarLogin("La sesión terminó. Inicie sesión nuevamente.");
    throw new Error(datos.mensaje || "No se pudo completar la solicitud.");
  }
  return datos;
}

function mensaje(elemento, texto, tipo) {
  if (!elemento) return;
  elemento.textContent = texto || "";
  elemento.className = `mensaje ${tipo || ""}`.trim();
}

function mostrarVistaPublica(abrirModal, texto) {
  sessionStorage.removeItem(CLAVE_TOKEN);
  usuarioActual = null;
  aplicacion.hidden = true;
  if (vistaPublica) vistaPublica.hidden = false;
  menu.classList.remove("abierto");
  botonMenu.setAttribute("aria-expanded", "false");
  if (window.location.hash && window.location.hash.startsWith("#panel/")) {
    history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  if (typeof window.recargarVistaPublica === "function") {
    window.recargarVistaPublica();
  }
  if (abrirModal) {
    if (typeof window.abrirModalLogin === "function") window.abrirModalLogin(texto || "");
    else vistaLogin.hidden = false;
  } else if (typeof window.cerrarModalLogin === "function") {
    window.cerrarModalLogin();
  } else {
    vistaLogin.hidden = true;
  }
}

function mostrarLogin(texto) {
  mostrarVistaPublica(Boolean(texto), texto);
}

function esCuentaProfesional() {
  return String(usuarioActual?.rol || "").toLowerCase() === "profesional";
}

function esCuentaAdmin() {
  return String(usuarioActual?.rol || "").toLowerCase() === "administrador";
}

function esCuentaRecepcionista() {
  const rol = String(usuarioActual?.rol || "").toLowerCase();
  return rol === "empleado" || rol === "recepcionista";
}

function nombreRolLegible(rol) {
  const r = String(rol || "").toLowerCase();
  if (r === "administrador") return "Administrador";
  if (r === "profesional") return "Profesional médico";
  if (r === "empleado" || r === "recepcionista") return "Recepcionista";
  return String(rol || "").replace(/^./, (letra) => letra.toUpperCase());
}

function mostrarAplicacion(usuario) {
  usuarioActual = usuario;
  if (vistaPublica) vistaPublica.hidden = true;
  vistaLogin.hidden = true;
  aplicacion.hidden = false;
  document.getElementById("usuario-conectado").textContent = usuario.profesional || usuario.nombre_completo || usuario.nombre_usuario;
  document.getElementById("rol-conectado").textContent = `Rol: ${nombreRolLegible(usuario.rol)}`;
  const especialidad = usuario.especialidad || usuario.nombre_especialidad || usuario.perfil_profesional?.especialidad;
  const etiquetaEspecialidad = document.getElementById("especialidad-conectada");
  etiquetaEspecialidad.hidden = !especialidad;
  etiquetaEspecialidad.textContent = especialidad ? `Especialidad: ${especialidad}` : "";
  construirMenu();
  mostrarModulo("inicio");
}

function construirMenu() {
  listaMenu.replaceChildren();
  agregarMenu("inicio", "Inicio");
  if (puede("atenciones", "read") && !esCuentaRecepcionista()) agregarMenu("atenciones", "Consultas médicas");
  if (puede("pacientes", "read")) agregarMenu("pacientes", "Pacientes");
  if (puede("horarios", "read")) agregarMenu("horarios", esCuentaProfesional() ? "Mi horario" : "Horarios de atención");
  if (puede("citas", "read")) agregarMenu("citas", "Citas médicas");
  if ((puede("catalogo-tratamientos", "read") || puede("tratamientos", "read")) && !esCuentaRecepcionista()) {
    agregarMenu("catalogo-tratamientos", "Tratamientos");
  }
  const omitidos = new Set(["pacientes", "citas", "sucursales", "metodos-pago"]);
  if (esCuentaProfesional()) {
    omitidos.add("profesionales");
    omitidos.add("areas");
    omitidos.add("especialidades");
  }
  if (esCuentaRecepcionista()) {
    omitidos.add("profesionales");
    omitidos.add("areas");
    omitidos.add("especialidades");
    omitidos.add("consultas");
    omitidos.add("historial-medico");
    omitidos.add("tratamientos");
    omitidos.add("recetas");
    omitidos.add("medicamentos");
  }
  MODULOS
    .filter((modulo) => !omitidos.has(modulo.id) && puede(modulo.id, "read"))
    .forEach((modulo) => agregarMenu(modulo.id, modulo.titulo));
  if (esCuentaAdmin()) {
    agregarMenu("sucursales", "Sucursales");
    agregarMenu("metodos-pago", "Métodos de pago");
    agregarMenu("configuracion-publica", "Página pública");
    agregarMenu("auditoria", "Auditoría");
  }
  if (puede("reportes", "read") && !esCuentaRecepcionista()) agregarMenu("reportes", "Reportes");
  if (puede("usuarios", "read") && esCuentaAdmin()) agregarMenu("usuarios", "Usuarios y permisos");
}

function agregarMenu(id, etiqueta) {
  const boton = crear("button", { type: "button", data: { modulo: id } }, etiqueta);
  boton.addEventListener("click", () => mostrarModulo(id));
  anexar(listaMenu, anexar(crear("li"), boton));
}

function moduloPorId(id) { return id === "usuarios" ? USUARIOS : MODULOS.find((modulo) => modulo.id === id); }

const MODULOS_SOLO_ADMIN = new Set(["usuarios", "auditoria", "sucursales", "metodos-pago", "configuracion-publica"]);
const MODULOS_RESTRINGIDOS_RECEPCION = new Set(["atenciones", "consultas", "historial-medico", "tratamientos", "recetas", "medicamentos", "catalogo-tratamientos", "reportes", "profesionales", "areas", "especialidades"]);
const MODULOS_RESTRINGIDOS_PROFESIONAL = new Set(["profesionales", "areas", "especialidades", "pagos"]);

function moduloPermitidoParaUsuario(id) {
  if (!usuarioActual) return false;
  if (id === "inicio") return true;
  if (MODULOS_SOLO_ADMIN.has(id) && !esCuentaAdmin()) return false;
  if (esCuentaRecepcionista() && MODULOS_RESTRINGIDOS_RECEPCION.has(id)) return false;
  if (esCuentaProfesional() && MODULOS_RESTRINGIDOS_PROFESIONAL.has(id)) return false;
  return true;
}

function sincronizarHashModulo(id) {
  if (!usuarioActual) return;
  const destino = `#panel/${id}`;
  if (window.location.hash !== destino) {
    history.replaceState(null, "", destino);
  }
}

function mostrarModulo(id) {
  if (!usuarioActual) return mostrarVistaPublica(false);
  if (!moduloPermitidoParaUsuario(id)) {
    return mostrarModulo("inicio");
  }
  if (id === "configuracion-publica" && esCuentaAdmin() && typeof renderizarConfiguracionPublica === "function") {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarConfiguracionPublica();
  }
  if (id === "auditoria" && esCuentaAdmin()) {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarAuditoria();
  }
  if (id === "atenciones" && puede("atenciones", "read")) {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarAtenciones();
  }
  if (id === "pacientes" && puede("pacientes", "read") && typeof renderizarPacientesModulo === "function") {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarPacientesModulo();
  }
  if (id === "horarios" && puede("horarios", "read") && typeof renderizarHorarios === "function") {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarHorarios();
  }
  if (id === "citas" && puede("citas", "read") && typeof renderizarCitasModulo === "function") {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarCitasModulo();
  }
  if (id === "servicios" && puede("servicios", "read") && typeof renderizarServiciosModulo === "function") {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarServiciosModulo();
  }
  if (id === "catalogo-tratamientos" && (puede("catalogo-tratamientos", "read") || puede("tratamientos", "read")) && typeof renderizarCatalogoTratamientos === "function") {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarCatalogoTratamientos();
  }
  if (id === "pagos" && puede("pagos", "read")) {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarPagos();
  }
  if (id === "reportes" && puede("reportes", "read")) {
    moduloActual = id;
    marcarModuloActivo(id);
    cerrarMenuMovil();
    sincronizarHashModulo(id);
    return renderizarReportes();
  }
  const modulo = moduloPorId(id);
  if (id !== "inicio" && (!modulo || !puede(modulo.id, "read"))) return mostrarModulo("inicio");
  moduloActual = id;
  marcarModuloActivo(id);
  cerrarMenuMovil();
  sincronizarHashModulo(id);
  if (id === "inicio") {
    if (typeof renderizarInicioPersonalizado === "function") renderizarInicioPersonalizado();
    else renderizarInicio();
  } else {
    renderizarModulo(modulo);
  }
}

function marcarModuloActivo(id) {
  listaMenu.querySelectorAll("button").forEach((boton) => boton.classList.toggle("activo", boton.dataset.modulo === id));
}

function cerrarMenuMovil() {
  menu.classList.remove("abierto");
  botonMenu.setAttribute("aria-expanded", "false");
}

function seccion(titulo) {
  const raiz = crear("section", { class: "seccion" });
  const cabecera = crear("div", { class: "cabecera-seccion" });
  anexar(cabecera, crear("h2", null, titulo));
  anexar(raiz, cabecera);
  return { raiz, cabecera };
}

function renderizarInicio() {
  const vista = seccion("Bienvenido al sistema de la Policlínica Rivera");
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, "Use el menú para buscar y gestionar los módulos autorizados. Las listas no se descargan hasta buscar o elegir Ver registros."));
  const tarjetas = crear("div", { class: "tarjetas" });
  ["Pacientes", "Profesionales", "Citas", "Servicios"].forEach((titulo) => {
    const tarjeta = crear("div", { class: "tarjeta" });
    anexar(tarjeta, crear("span", null, "–"), crear("p", null, titulo));
    anexar(tarjetas, tarjeta);
  });
  anexar(vista.raiz, tarjetas);
  contenido.replaceChildren(vista.raiz);
  cargarResumen(tarjetas);
}

function estadoAuditoria() {
  const datos = estado("auditoria");
  if (!datos.filtros) datos.filtros = {};
  return datos;
}

function renderizarAuditoria() {
  const datos = estadoAuditoria();
  const vista = seccion("Auditoría del sistema");
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, "Actividad registrada en la base de datos. El registro es de solo lectura para Administración."));

  const formulario = crear("form", { class: "formulario-registro filtros-auditoria", "aria-label": "Filtros de auditoría" });
  const campos = [
    ["q", "Buscar", "search", "Acción, módulo o registro"],
    ["usuario", "Usuario", "search", "Filtrar usuario"],
    ["rol", "Rol", "text", "administrador, profesional…"],
    ["modulo", "Módulo", "search", "Filtrar módulo"],
    ["accion", "Tipo de acción", "search", "Filtrar acción"],
    ["desde", "Desde", "date", ""],
    ["hasta", "Hasta", "date", ""]
  ];
  for (const [nombre, etiqueta, tipo, placeholder] of campos) {
    const label = crear("label", null, etiqueta);
    const input = crear("input", {
      type: tipo,
      name: nombre,
      value: datos.filtros[nombre] || "",
      placeholder,
      "aria-label": etiqueta
    });
    anexar(label, input);
    anexar(formulario, label);
  }
  const acciones = crear("div", { class: "acciones-formulario" });
  anexar(acciones,
    crear("button", { type: "submit", class: "boton-primario" }, "Aplicar filtros"),
    crear("button", { type: "button", class: "boton-secundario", id: "limpiar-filtros-auditoria" }, "Limpiar")
  );
  anexar(formulario, acciones);
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    datos.filtros = Object.fromEntries(new FormData(formulario).entries());
    datos.pagina = 1;
    cargarAuditoria(1);
  });
  formulario.querySelector("#limpiar-filtros-auditoria").addEventListener("click", () => {
    datos.filtros = {};
    datos.pagina = 1;
    renderizarAuditoria();
  });

  anexar(vista.raiz, formulario,
    crear("p", { class: "estado-resultados", id: "estado-auditoria", role: "status" }, "Cargando actividad…"),
    crear("div", { class: "tabla-scroll", id: "tabla-auditoria" }),
    crear("div", { class: "paginacion", id: "paginacion-auditoria" })
  );
  contenido.replaceChildren(vista.raiz);
  cargarAuditoria(datos.pagina || 1);
}

async function cargarAuditoria(paginaSolicitada) {
  const datos = estadoAuditoria();
  const aviso = document.getElementById("estado-auditoria");
  const tabla = document.getElementById("tabla-auditoria");
  const paginacion = document.getElementById("paginacion-auditoria");
  if (!aviso || !tabla || !paginacion) return;
  aviso.className = "estado-resultados";
  aviso.textContent = "Cargando actividad…";
  tabla.replaceChildren();
  paginacion.replaceChildren();

  const parametros = new URLSearchParams({ page: String(paginaSolicitada), limit: String(LIMITE) });
  Object.entries(datos.filtros).forEach(([clave, valor]) => {
    if (String(valor || "").trim()) parametros.set(clave, String(valor).trim());
  });
  try {
    const respuesta = await api(`/auditoria?${parametros}`);
    datos.items = Array.isArray(respuesta.items) ? respuesta.items : [];
    datos.paginacion = respuesta.paginacion || { page: paginaSolicitada, limit: LIMITE, total: datos.items.length, totalPages: 1 };
    datos.pagina = datos.paginacion.page || paginaSolicitada;
    aviso.textContent = `${datos.paginacion.total || 0} registros de actividad`;
    if (!datos.items.length) {
      tabla.append(crear("p", { class: "estado-resultados" }, "No hay registros para estos filtros."));
      return;
    }

    const tablaHtml = crear("table");
    const encabezado = crear("thead");
    const filaEncabezado = crear("tr");
    ["Usuario", "Rol", "Acción", "Módulo", "Registro", "Fecha y hora", "Resultado"].forEach((texto) => {
      anexar(filaEncabezado, crear("th", { scope: "col" }, texto));
    });
    anexar(encabezado, filaEncabezado);
    const cuerpo = crear("tbody");
    datos.items.forEach((item) => {
      const fila = crear("tr");
      const fecha = item.fecha_hora ? String(item.fecha_hora).replace("T", " ").slice(0, 19) : "—";
      [item.nombre_usuario, item.rol, item.accion, item.modulo, item.id_registro, fecha, item.resultado].forEach((valor) => {
        anexar(fila, crear("td", null, ver(valor)));
      });
      anexar(cuerpo, fila);
    });
    anexar(tablaHtml, encabezado, cuerpo);
    tabla.append(tablaHtml);
    renderizarPaginacionAuditoria(paginacion, datos);
  } catch (error) {
    aviso.className = "estado-resultados error";
    aviso.textContent = error.message;
  }
}

function renderizarPaginacionAuditoria(contenedor, datos) {
  const pagina = Number(datos.paginacion?.page || 1);
  const totalPaginas = Number(datos.paginacion?.totalPages || 1);
  anexar(contenedor,
    crear("button", { type: "button", disabled: pagina <= 1 }, "Anterior"),
    crear("span", null, `Página ${pagina} de ${totalPaginas}`),
    crear("button", { type: "button", disabled: pagina >= totalPaginas }, "Siguiente")
  );
  const botones = contenedor.querySelectorAll("button");
  botones[0].addEventListener("click", () => cargarAuditoria(pagina - 1));
  botones[1].addEventListener("click", () => cargarAuditoria(pagina + 1));
}

async function cargarResumen(tarjetas) {
  try {
    const respuesta = await api("/resumen");
    const totales = respuesta.totales || respuesta;
    ["pacientes", "profesionales", "citas", "servicios"].forEach((campo, indice) => {
      tarjetas.querySelectorAll(".tarjeta span")[indice].textContent = ver(totales[campo] ?? "–");
    });
  } catch (_) { /* El resumen es adicional; no bloquea la interfaz. */ }
}

function renderizarModulo(modulo) {
  const vista = seccion(modulo.titulo);
  if (!modulo.soloLectura && puede(modulo.id, "create")) {
    const nuevo = crear("button", { type: "button", class: "boton-primario" }, "Nuevo registro");
    nuevo.addEventListener("click", () => mostrarFormulario(modulo, null));
    anexar(vista.cabecera, nuevo);
  }
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, modulo.ayuda));
  anexar(vista.raiz, construirBuscador(modulo));
  anexar(vista.raiz, crear("p", { class: "estado-resultados", id: `estado-${modulo.id}`, role: "status" }, "Introduce un nombre para buscar o seleccione Ver registros."));
  anexar(vista.raiz, crear("div", { class: "tabla-scroll", id: `tabla-${modulo.id}` }), crear("div", { class: "paginacion", id: `paginacion-${modulo.id}` }));
  contenido.replaceChildren(vista.raiz);
  const datos = estado(modulo.id);
  if (datos.editando) mostrarFormulario(modulo, datos.editando);
  if (datos.q || datos.todo) cargarResultados(modulo, datos.pagina);
}

function construirBuscador(modulo) {
  const barra = crear("div", { class: "barra-herramientas" });
  const formulario = crear("form", { class: "barra-busqueda" });
  const entrada = crear("input", { type: "search", name: "q", placeholder: "Escriba para buscar…", value: estado(modulo.id).q, ariaLabel: `Buscar en ${modulo.titulo}` });
  const buscar = crear("button", { type: "submit", class: "boton-primario" }, "Buscar");
  const limpiar = crear("button", { type: "button", class: "boton-secundario" }, "Limpiar");
  anexar(formulario, entrada, buscar, limpiar, crear("span", { class: "ayuda-busqueda" }, modulo.ayuda));
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const texto = entrada.value.trim();
    const datos = estado(modulo.id);
    datos.q = texto;
    datos.todo = false;
    datos.pagina = 1;
    if (!texto) { datos.items = []; datos.paginacion = null; renderizarResultados(modulo); return; }
    cargarResultados(modulo, 1);
  });
  limpiar.addEventListener("click", () => {
    const datos = estado(modulo.id);
    entrada.value = ""; datos.q = ""; datos.todo = false; datos.items = []; datos.paginacion = null;
    renderizarResultados(modulo); entrada.focus();
  });
  const todo = crear("button", { type: "button", class: "boton-secundario" }, "Ver registros");
  todo.addEventListener("click", () => { const datos = estado(modulo.id); datos.q = ""; datos.todo = true; datos.pagina = 1; entrada.value = ""; cargarResultados(modulo, 1); });
  anexar(barra, formulario, todo);
  return barra;
}

function mostrarFormulario(modulo, registro) {
  const anterior = document.getElementById("formulario-registro");
  if (anterior) anterior.remove();
  const datos = estado(modulo.id);
  datos.editando = registro;
  const formulario = crear("form", { id: "formulario-registro", class: "formulario-registro" });
  anexar(formulario, crear("p", { class: "mensaje aviso" }, registro ? "Edite los datos y guarde los cambios." : "Complete los datos del nuevo registro."));
  modulo.campos.forEach((campo) => { if (!(registro && campo.soloNuevo)) anexar(formulario, campoFormulario(campo, registro)); });
  if (modulo.id === "usuarios") {
    const selectorRol = formulario.elements.rol;
    if (selectorRol) {
      selectorRol.addEventListener("change", () => actualizarCamposPorRol(formulario));
      actualizarCamposPorRol(formulario);
    }
  }
  const acciones = crear("div", { class: "acciones-formulario" });
  const guardar = crear("button", { type: "submit" }, registro ? "Guardar cambios" : "Guardar");
  const cancelar = crear("button", { type: "button", class: "boton-secundario" }, "Cancelar");
  cancelar.addEventListener("click", () => { datos.editando = null; formulario.remove(); });
  anexar(acciones, guardar, cancelar);
  anexar(formulario, acciones, crear("p", { id: "mensaje-registro", class: "mensaje", role: "alert" }));
  formulario.addEventListener("submit", (evento) => guardarFormulario(evento, modulo, registro));
  const barra = contenido.querySelector(".barra-herramientas");
  barra.before(formulario);
  formulario.querySelectorAll("select[data-ruta]").forEach((selectRelacion) => cargarRelacion(selectRelacion));
  formulario.scrollIntoView({ behavior: "smooth", block: "start" });
}

function campoFormulario(campo, registro) {
  const etiqueta = crear("label", { for: `campo-${campo.nombre}` }, campo.etiqueta);
  if (campo.dependeRol) etiqueta.dataset.dependeRol = campo.dependeRol;
  const valor = registro ? registro[campo.nombre] : (campo.nombre === "activo" ? true : "");
  if (campo.tipo === "permisos") {
    const panel = crear("section", { class: "panel-permisos", ariaLabel: "Permisos específicos" });
    const titulo = crear("h3", null, campo.etiqueta);
    const buscador = crear("input", { type: "search", class: "buscador-permisos", placeholder: "Buscar permiso por nombre o módulo…", ariaLabel: "Buscar permisos" });
    const ayuda = crear("p", { class: "ayuda-busqueda" }, "Los permisos se agrupan por módulo y se filtran mientras escribe.");
    const lista = crear("div", { class: "lista-permisos", data: { permisosLista: "1" } });
    anexar(panel, titulo, buscador, ayuda, lista);
    cargarPermisosDisponibles(panel, new Set(Array.isArray(registro && registro.permisos) ? registro.permisos : []));
    return panel;
  }
  if (campo.tipo === "checkbox") {
    etiqueta.className = "panel-permisos";
    anexar(etiqueta, crear("input", { id: `campo-${campo.nombre}`, type: "checkbox", name: campo.nombre, checked: valor !== false && valor !== 0 && valor !== "0" }));
    return etiqueta;
  }
  let entrada;
  if (campo.tipo === "textarea") {
    entrada = crear("textarea", { id: `campo-${campo.nombre}`, name: campo.nombre, required: campo.requerido });
    entrada.value = valor || "";
  } else if (campo.tipo === "select" || campo.tipo === "relacion") {
    entrada = crear("select", { id: `campo-${campo.nombre}`, name: campo.nombre, required: campo.requerido });
    anexar(entrada, crear("option", { value: "" }, campo.tipo === "relacion" ? `Seleccione ${campo.etiqueta.toLowerCase()}` : "Seleccione una opción"));
    if (campo.tipo === "select") campo.opciones.forEach((opcion) => anexar(entrada, crear("option", { value: opcion, selected: valor === opcion }, opcion)));
    else { entrada.dataset.ruta = campo.ruta; entrada.dataset.clave = campo.clave; entrada.dataset.texto = campo.texto.join(","); entrada.dataset.valor = valor || ""; }
  } else {
    entrada = crear("input", { id: `campo-${campo.nombre}`, type: campo.tipo || "text", name: campo.nombre, required: campo.requerido, value: valorParaInput(valor, campo.tipo) });
    Object.entries(campo.atributos || {}).forEach(([nombre, contenidoAtributo]) => entrada.setAttribute(nombre, contenidoAtributo));
  }
  anexar(etiqueta, entrada);
  return etiqueta;
}

function actualizarCamposPorRol(formulario) {
  const rol = String(formulario.elements.rol?.value || "").toLowerCase();
  formulario.querySelectorAll("[data-depende-rol]").forEach((contenedorCampo) => {
    const corresponde = contenedorCampo.dataset.dependeRol === rol;
    contenedorCampo.hidden = !corresponde;
    const entrada = contenedorCampo.querySelector("select, input, textarea");
    if (!entrada) return;
    entrada.required = corresponde;
    if (!corresponde) entrada.value = "";
  });
}

async function cargarPermisosDisponibles(panel, otorgados) {
  const lista = panel.querySelector("[data-permisos-lista]");
  const buscador = panel.querySelector(".buscador-permisos");
  let permisos = [];
  try {
    const respuesta = await api("/permisos");
    permisos = normalizarLista(respuesta).items.map((permiso) => [permiso.codigo, permiso.descripcion || permiso.codigo]);
  } catch (_) {
    permisos = PERMISOS;
  }
  if (!lista) return;
  lista.replaceChildren();
  const porModulo = new Map();
  permisos.forEach(([codigo, descripcion]) => {
    const modulo = String(codigo).split(":")[0] || "otros";
    if (!porModulo.has(modulo)) porModulo.set(modulo, []);
    porModulo.get(modulo).push([codigo, descripcion]);
  });
  [...porModulo.entries()].sort(([a], [b]) => a.localeCompare(b, "es")).forEach(([modulo, grupo]) => {
    const bloque = crear("section", { class: "grupo-permisos", data: { permisoGrupo: "1" } });
    anexar(bloque, crear("h4", null, ETIQUETAS_PERMISO[modulo] || modulo));
    const opciones = crear("div", { class: "opciones-permisos" });
    grupo.sort(([a], [b]) => a.localeCompare(b, "es")).forEach(([codigo, descripcion]) => {
      const texto = descripcion || codigo;
      const caja = crear("input", { type: "checkbox", name: "permisos", value: codigo, checked: otorgados.has(codigo) });
      const opcion = anexar(crear("label", { data: { permisoTexto: `${codigo} ${texto}`.toLocaleLowerCase("es") } }), caja, document.createTextNode(texto));
      anexar(opciones, opcion);
    });
    anexar(bloque, opciones);
    anexar(lista, bloque);
  });
  const filtrar = () => {
    const termino = String(buscador?.value || "").trim().toLocaleLowerCase("es");
    lista.querySelectorAll("[data-permiso-grupo]").forEach((grupo) => {
      let visibles = 0;
      grupo.querySelectorAll("[data-permiso-texto]").forEach((opcion) => {
        const visible = !termino || opcion.dataset.permisoTexto.includes(termino);
        opcion.hidden = !visible;
        if (visible) visibles += 1;
      });
      grupo.hidden = visibles === 0;
    });
  };
  buscador?.addEventListener("input", filtrar);
}

async function cargarRelacion(selectRelacion) {
  selectRelacion.disabled = true;
  try {
    const respuesta = await api(`/${selectRelacion.dataset.ruta}?verTodo=1&limit=50`);
    normalizarLista(respuesta).items.forEach((registro) => {
      const opcion = crear("option", { value: registro[selectRelacion.dataset.clave] }, textoRelacion(registro, selectRelacion.dataset.texto.split(",")));
      if (String(opcion.value) === String(selectRelacion.dataset.valor)) opcion.selected = true;
      anexar(selectRelacion, opcion);
    });
  } catch (error) { selectRelacion.options[0].textContent = error.message; }
  finally { selectRelacion.disabled = false; }
}

function textoRelacion(registro, campos) {
  for (const campo of campos) if (registro[campo]) return ver(registro[campo]);
  return [registro.nombre, registro.apellido_pa, registro.apellido_ma].filter(Boolean).join(" ") || "Registro sin nombre";
}

async function guardarFormulario(evento, modulo, registro) {
  evento.preventDefault();
  const formulario = evento.currentTarget;
  if (!formulario.reportValidity()) return;
  const datos = {};
  modulo.campos.forEach((campo) => {
    if (registro && campo.soloNuevo) return;
    if (campo.tipo === "permisos") { datos.permisos = [...formulario.querySelectorAll('input[name="permisos"]:checked')].map((caja) => caja.value); return; }
    const entrada = formulario.elements[campo.nombre];
    if (!entrada) return;
    if (campo.dependeRol && formulario.elements.rol && formulario.elements.rol.value !== campo.dependeRol) {
      datos[campo.nombre] = "";
      return;
    }
    datos[campo.nombre] = campo.tipo === "checkbox" ? Boolean(entrada.checked) : entrada.value;
  });
  try {
    const ruta = registro ? `/${modulo.ruta}/${registro[modulo.clave]}` : `/${modulo.ruta}`;
    await api(ruta, { method: registro ? "PUT" : "POST", body: JSON.stringify(datos) });
    estado(modulo.id).editando = null;
    formulario.remove();
    const datosVista = estado(modulo.id);
    datosVista.todo = true;
    datosVista.q = "";
    cargarResultados(modulo, 1);
  } catch (error) { mensaje(formulario.querySelector("#mensaje-registro"), error.message, "error"); }
}

async function cargarResultados(modulo, paginaSolicitada) {
  const datos = estado(modulo.id);
  const aviso = document.getElementById(`estado-${modulo.id}`);
  if (!datos.q && !datos.todo) return renderizarResultados(modulo);
  if (aviso) { aviso.className = "estado-resultados"; aviso.textContent = "Buscando…"; }
  const parametros = new URLSearchParams({ page: String(paginaSolicitada), limit: String(LIMITE) });
  if (datos.q) parametros.set("q", datos.q); else parametros.set("verTodo", "1");
  try {
    const respuesta = await api(`/${modulo.ruta}?${parametros}`);
    const lista = normalizarLista(respuesta);
    datos.items = lista.items; datos.paginacion = lista.paginacion; datos.pagina = lista.paginacion.page;
    renderizarResultados(modulo);
  } catch (error) { datos.items = []; datos.paginacion = null; renderizarResultados(modulo, error.message); }
}

function normalizarLista(respuesta) {
  if (Array.isArray(respuesta)) return { items: respuesta, paginacion: { page: 1, limit: respuesta.length || LIMITE, total: respuesta.length, totalPages: 1 } };
  const info = respuesta.paginacion || respuesta.pagination || {};
  const items = respuesta.items || respuesta.datos || [];
  const total = Number(info.total ?? items.length), limite = Number(info.limit ?? LIMITE);
  return { items, paginacion: { page: Number(info.page ?? 1), limit: limite, total, totalPages: Number(info.totalPages ?? Math.max(1, Math.ceil(total / limite))) } };
}

function renderizarResultados(modulo, error) {
  const datos = estado(modulo.id);
  const aviso = document.getElementById(`estado-${modulo.id}`);
  const tabla = document.getElementById(`tabla-${modulo.id}`);
  const paginacion = document.getElementById(`paginacion-${modulo.id}`);
  if (!aviso || !tabla || !paginacion) return;
  tabla.replaceChildren(); paginacion.replaceChildren();
  if (error) { aviso.className = "estado-resultados error"; aviso.textContent = `Error al realizar la búsqueda: ${error}`; return; }
  if (!datos.q && !datos.todo) { aviso.className = "estado-resultados"; aviso.textContent = "Introduce un nombre para buscar o seleccione Ver registros."; return; }
  if (!datos.items.length) { aviso.className = "estado-resultados"; aviso.textContent = "No se encontraron resultados."; return; }
  aviso.className = "estado-resultados";
  aviso.textContent = `${datos.paginacion.total} resultado${datos.paginacion.total === 1 ? "" : "s"} encontrado${datos.paginacion.total === 1 ? "" : "s"}.`;
  const tablaDatos = crear("table");
  const cabeza = crear("tr");
  modulo.columnas.forEach(([, titulo]) => anexar(cabeza, crear("th", null, titulo)));
  const tieneAcciones = !modulo.soloLectura && (puede(modulo.id, "update") || puede(modulo.id, "delete") || modulo.id === "usuarios" || modulo.id === "pacientes");
  if (tieneAcciones) anexar(cabeza, crear("th", null, "Acciones"));
  anexar(tablaDatos, anexar(crear("thead"), cabeza));
  const cuerpo = crear("tbody");
  datos.items.forEach((registro) => anexar(cuerpo, filaResultado(modulo, registro)));
  anexar(tablaDatos, cuerpo);
  anexar(tabla, tablaDatos);
  if (datos.paginacion.totalPages > 1) {
    const anterior = crear("button", { type: "button", disabled: datos.paginacion.page <= 1 }, "Anterior");
    const siguiente = crear("button", { type: "button", disabled: datos.paginacion.page >= datos.paginacion.totalPages }, "Siguiente");
    anterior.addEventListener("click", () => cargarResultados(modulo, datos.paginacion.page - 1));
    siguiente.addEventListener("click", () => cargarResultados(modulo, datos.paginacion.page + 1));
    anexar(paginacion, anterior, crear("span", null, `Página ${datos.paginacion.page} de ${datos.paginacion.totalPages}`), siguiente);
  }
}

function filaResultado(modulo, registro) {
  const fila = crear("tr");
  modulo.columnas.forEach(([campo]) => anexar(fila, crear("td", null, ver(registro[campo]))));
  if (!modulo.soloLectura && (puede(modulo.id, "update") || puede(modulo.id, "delete") || modulo.id === "usuarios" || modulo.id === "pacientes")) {
    const acciones = crear("td", { class: "acciones" });
    if (modulo.id === "pacientes") {
      const historial = crear("button", { type: "button", class: "boton-tabla" }, "Historial");
      historial.addEventListener("click", () => abrirHistorialPaciente(registro.id_paciente, "pacientes"));
      anexar(acciones, historial);
    }
    if (puede(modulo.id, "update")) {
      const editar = crear("button", { type: "button", class: "boton-tabla" }, "Editar");
      editar.addEventListener("click", () => editarRegistro(modulo, registro)); anexar(acciones, editar);
    }
    if (modulo.id === "usuarios") {
      const activo = Boolean(registro.activo);
      const cambiar = crear("button", { type: "button", class: "boton-tabla eliminar" }, activo ? "Desactivar" : "Activar");
      cambiar.addEventListener("click", () => cambiarEstado(registro, !activo));
      const clave = crear("button", { type: "button", class: "boton-tabla" }, "Contraseña");
      clave.addEventListener("click", () => cambiarContrasena(registro));
      anexar(acciones, cambiar, clave);
    } else if (puede(modulo.id, "delete")) {
      const borrar = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Eliminar");
      borrar.addEventListener("click", () => eliminarRegistro(modulo, registro)); anexar(acciones, borrar);
    }
    anexar(fila, acciones);
  }
  return fila;
}

async function editarRegistro(modulo, registro) {
  try {
    const respuesta = await api(`/${modulo.ruta}/${registro[modulo.clave]}`);
    const completo = respuesta.item || respuesta.usuario || respuesta.registro || respuesta;
    estado(modulo.id).editando = completo;
    mostrarFormulario(modulo, completo);
  } catch (error) { mensaje(document.getElementById(`estado-${modulo.id}`), error.message, "error"); }
}

async function eliminarRegistro(modulo, registro) {
  if (!window.confirm("¿Desea eliminar este registro? La información relacionada se conservará y puede impedir la eliminación.")) return;
  try { await api(`/${modulo.ruta}/${registro[modulo.clave]}`, { method: "DELETE" }); cargarResultados(modulo, estado(modulo.id).pagina); }
  catch (error) { mensaje(document.getElementById(`estado-${modulo.id}`), error.message, "error"); }
}

async function cambiarEstado(registro, activo) {
  if (!window.confirm(`¿Desea ${activo ? "activar" : "desactivar"} la cuenta de ${registro.nombre_usuario}?`)) return;
  try { await api(`/usuarios/${registro.id_usuario}/estado`, { method: "PATCH", body: JSON.stringify({ activo }) }); cargarResultados(USUARIOS, estado("usuarios").pagina); }
  catch (error) { mensaje(document.getElementById("estado-usuarios"), error.message, "error"); }
}

async function cambiarContrasena(registro) {
  const contrasena = window.prompt(`Nueva contraseña para ${registro.nombre_usuario}:`);
  if (contrasena === null) return;
  if (contrasena.length < 3) return window.alert("La contraseña debe tener al menos 3 caracteres.");
  try { await api(`/usuarios/${registro.id_usuario}/contrasena`, { method: "PATCH", body: JSON.stringify({ contrasena }) }); window.alert("Contraseña restablecida correctamente."); }
  catch (error) { window.alert(error.message); }
}

function valorParaInput(valor, tipo) {
  if (valor === undefined || valor === null) return "";
  const texto = String(valor);
  if (tipo === "date" && texto.includes("T")) return texto.slice(0, 10);
  if (tipo === "time") return texto.slice(0, 5);
  return texto;
}

function ver(valor) {
  if (valor === undefined || valor === null || valor === "") return "—";
  if (typeof valor === "boolean") return valor ? "Activa" : "Inactiva";
  const texto = String(valor);
  return /^\d{4}-\d{2}-\d{2}T/.test(texto) ? texto.slice(0, 10) : texto;
}

function hoyLocal() {
  const fecha = new Date();
  const zona = fecha.getTimezoneOffset() * 60000;
  return new Date(fecha.getTime() - zona).toISOString().slice(0, 10);
}

function numeroMoneda(valor) {
  const numero = Number(valor || 0);
  return Number.isFinite(numero) ? numero : 0;
}

function moneda(valor) {
  return `${numeroMoneda(valor).toFixed(2)} Bs`;
}

function estadoAtenciones() {
  const datos = estado("atenciones");
  if (!Object.prototype.hasOwnProperty.call(datos, "atencion")) datos.atencion = null;
  if (!Object.prototype.hasOwnProperty.call(datos, "paso")) datos.paso = 1;
  if (!Object.prototype.hasOwnProperty.call(datos, "editandoConsulta")) datos.editandoConsulta = false;
  return datos;
}

function textoEtapa(valor, completada) {
  if (completada) return "Completada";
  const texto = String(valor || "").toLowerCase();
  return texto.includes("proceso") || texto.includes("parcial") ? "En proceso" : "Pendiente";
}

function indicacionesCompletadas(atencion) {
  const valor = atencion?.etapa_indicaciones ?? atencion?.etapa_medicamentos ?? atencion?.estado_indicaciones;
  return atencion?.sin_indicaciones === true || atencion?.sin_indicaciones === 1 || ["completada", "completo", "finalizada", "finalizado"].includes(String(valor || "").toLowerCase());
}

function pagoCompletado(atencion) {
  const cuenta = atencion?.cuenta || atencion?.resumen_pago || {};
  const etapa = atencion?.etapa_pago ?? atencion?.flujo?.pago;
  if (String(etapa || "").toLowerCase() !== "completada") return false;
  const estadoPago = atencion?.estado_pago ?? cuenta.estado ?? cuenta.estado_pago;
  return ["completado", "completa", "pagado", "sin cargo"].includes(String(estadoPago || "").toLowerCase());
}

function renderizarAtenciones() {
  const vista = seccion(MODULO_ATENCIONES.titulo);
  if (puede("atenciones", "create")) {
    const nuevo = crear("button", { type: "button", class: "boton-primario" }, "Nueva consulta");
    nuevo.addEventListener("click", () => mostrarFormularioConsulta());
    anexar(vista.cabecera, nuevo);
  }
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, MODULO_ATENCIONES.ayuda));
  anexar(vista.raiz, construirBuscadorAtenciones());
  anexar(vista.raiz, crear("p", { class: "estado-resultados", id: "estado-atenciones", role: "status" }, "Busque una atención o seleccione Ver registros."));
  anexar(vista.raiz, crear("div", { class: "tabla-scroll", id: "tabla-atenciones" }), crear("div", { class: "paginacion", id: "paginacion-atenciones" }));
  contenido.replaceChildren(vista.raiz);
  const datos = estadoAtenciones();
  if (datos.atencion) return renderizarDetalleAtencion(datos.atencion);
  if (datos.q || datos.todo) cargarAtenciones(datos.pagina || 1);
}

function construirBuscadorAtenciones() {
  const barra = crear("div", { class: "barra-herramientas" });
  const formulario = crear("form", { class: "barra-busqueda" });
  const entrada = crear("input", { type: "search", placeholder: "Paciente, profesional, diagnóstico o fecha…", value: estadoAtenciones().q, ariaLabel: "Buscar atenciones" });
  const buscar = crear("button", { type: "submit", class: "boton-primario" }, "Buscar");
  const limpiar = crear("button", { type: "button", class: "boton-secundario" }, "Limpiar");
  anexar(formulario, entrada, buscar, limpiar, crear("span", { class: "ayuda-busqueda" }, "Las atenciones se consultan por paciente, profesional, diagnóstico o fecha."));
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const datos = estadoAtenciones();
    datos.q = entrada.value.trim();
    datos.todo = false;
    datos.pagina = 1;
    if (!datos.q) return renderizarResultadosAtenciones();
    cargarAtenciones(1);
  });
  limpiar.addEventListener("click", () => {
    const datos = estadoAtenciones();
    entrada.value = ""; datos.q = ""; datos.todo = false; datos.items = []; datos.paginacion = null;
    renderizarResultadosAtenciones();
    entrada.focus();
  });
  const todo = crear("button", { type: "button", class: "boton-secundario" }, "Ver registros");
  todo.addEventListener("click", () => {
    const datos = estadoAtenciones();
    entrada.value = ""; datos.q = ""; datos.todo = true; datos.pagina = 1;
    cargarAtenciones(1);
  });
  anexar(barra, formulario, todo);
  return barra;
}

async function cargarAtenciones(paginaSolicitada) {
  const datos = estadoAtenciones();
  const aviso = document.getElementById("estado-atenciones");
  if (!datos.q && !datos.todo) return renderizarResultadosAtenciones();
  if (aviso) { aviso.className = "estado-resultados"; aviso.textContent = "Buscando…"; }
  const parametros = new URLSearchParams({ page: String(paginaSolicitada), limit: String(LIMITE) });
  if (datos.q) parametros.set("q", datos.q); else parametros.set("verTodo", "1");
  try {
    const respuesta = await api(`/atenciones?${parametros}`);
    const lista = normalizarLista(respuesta);
    datos.items = lista.items; datos.paginacion = lista.paginacion; datos.pagina = lista.paginacion.page;
    renderizarResultadosAtenciones();
  } catch (error) {
    datos.items = []; datos.paginacion = null;
    renderizarResultadosAtenciones(error.message);
  }
}

function renderizarResultadosAtenciones(error) {
  const datos = estadoAtenciones();
  const aviso = document.getElementById("estado-atenciones");
  const tabla = document.getElementById("tabla-atenciones");
  const paginacion = document.getElementById("paginacion-atenciones");
  if (!aviso || !tabla || !paginacion) return;
  tabla.replaceChildren(); paginacion.replaceChildren();
  if (error) { aviso.className = "estado-resultados error"; aviso.textContent = `Error al realizar la búsqueda: ${error}`; return; }
  if (!datos.q && !datos.todo) { aviso.className = "estado-resultados"; aviso.textContent = "Busque una atención o seleccione Ver registros."; return; }
  if (!datos.items.length) { aviso.className = "estado-resultados"; aviso.textContent = "No se encontraron atenciones."; return; }
  aviso.className = "estado-resultados";
  aviso.textContent = `${datos.paginacion.total} atención${datos.paginacion.total === 1 ? "" : "es"} encontrada${datos.paginacion.total === 1 ? "" : "s"}.`;
  const tablaDatos = crear("table");
  const cabeza = crear("tr");
  [["paciente", "Paciente"], ["profesional", "Profesional"], ["especialidad", "Especialidad"], ["fecha_consulta", "Fecha"], ["diagnostico", "Diagnóstico"], ["estado_pago", "Pago"]].forEach(([, titulo]) => anexar(cabeza, crear("th", null, titulo)));
  anexar(cabeza, crear("th", null, "Atención"));
  anexar(tablaDatos, anexar(crear("thead"), cabeza));
  const cuerpo = crear("tbody");
  datos.items.forEach((registro) => {
    const fila = crear("tr");
    ["paciente", "profesional", "especialidad", "fecha_consulta", "diagnostico", "estado_pago"].forEach((campo) => anexar(fila, crear("td", null, ver(registro[campo]))));
    const acciones = crear("td", { class: "acciones" });
    const abrir = crear("button", { type: "button", class: "boton-tabla" }, "Abrir flujo");
    abrir.addEventListener("click", () => abrirAtencion(registro.id_atencion || registro.id_flujo || registro.id_consulta));
    anexar(acciones, abrir);
    if (puede("atenciones", "update")) {
      const editar = crear("button", { type: "button", class: "boton-tabla" }, "Editar");
      editar.addEventListener("click", () => abrirAtencion(registro.id_atencion || registro.id_flujo || registro.id_consulta, 1, true));
      anexar(acciones, editar);
    }
    if (registro.id_paciente && puede("pacientes", "read")) {
      const historial = crear("button", { type: "button", class: "boton-tabla" }, "Historial");
      historial.addEventListener("click", () => abrirHistorialPaciente(registro.id_paciente, "atenciones"));
      anexar(acciones, historial);
    }
    anexar(fila, acciones); anexar(cuerpo, fila);
  });
  anexar(tablaDatos, cuerpo); anexar(tabla, tablaDatos);
  if (datos.paginacion.totalPages > 1) {
    const anterior = crear("button", { type: "button", disabled: datos.paginacion.page <= 1 }, "Anterior");
    const siguiente = crear("button", { type: "button", disabled: datos.paginacion.page >= datos.paginacion.totalPages }, "Siguiente");
    anterior.addEventListener("click", () => cargarAtenciones(datos.paginacion.page - 1));
    siguiente.addEventListener("click", () => cargarAtenciones(datos.paginacion.page + 1));
    anexar(paginacion, anterior, crear("span", null, `Página ${datos.paginacion.page} de ${datos.paginacion.totalPages}`), siguiente);
  }
}

function volverAListaAtenciones() {
  const datos = estadoAtenciones();
  datos.atencion = null;
  datos.detalle = null;
  datos.paso = 1;
  datos.editandoConsulta = false;
  renderizarAtenciones();
}

async function abrirHistorialPaciente(idPaciente, origen) {
  try {
    const data = await api(`/pacientes/${encodeURIComponent(idPaciente)}/historial`);
    renderizarHistorialPaciente(data, origen);
  } catch (error) {
    window.alert(error.message);
  }
}

function renderizarHistorialPaciente(data, origen) {
  const paciente = data.paciente || {};
  const vista = seccion(`Historial de consultas · ${ver(paciente.paciente)}`);
  const accionesCabecera = crear("div", { class: "acciones-cabecera" });
  const volver = crear("button", { type: "button", class: "boton-secundario" }, "Volver");
  volver.addEventListener("click", () => {
    if (origen === "atenciones") renderizarAtenciones();
    else mostrarModulo(origen || "pacientes");
  });
  anexar(accionesCabecera, volver);
  anexar(vista.cabecera, accionesCabecera);

  const resumen = crear("div", { class: "resumen-atencion" });
  anexar(resumen,
    campoResumen("Paciente", paciente.paciente),
    campoResumen("CI", paciente.ci),
    campoResumen("Teléfono", paciente.telefono),
    campoResumen("Fecha de nacimiento", paciente.fecha_nacimiento),
    campoResumen("Sexo", paciente.sexo),
    campoResumen("Dirección", paciente.direccion)
  );
  anexar(vista.raiz, resumen);

  const secConsultas = crear("section", { class: "subseccion-historial" });
  anexar(secConsultas, crear("h3", null, `Consultas médicas registradas (${(data.consultas || []).length})`));
  if (!(data.consultas || []).length) {
    anexar(secConsultas, crear("p", { class: "estado-resultados" }, "Este paciente aún no tiene consultas médicas registradas."));
  } else {
    const envoltura = crear("div", { class: "tabla-scroll" });
    const tabla = crear("table");
    const cabeza = crear("tr");
    ["Fecha", "Profesional", "Servicio", "Motivo", "Diagnóstico", "Observaciones", "Indicaciones", "Pago"].forEach((t) => anexar(cabeza, crear("th", null, t)));
    if (puede("atenciones", "read")) anexar(cabeza, crear("th", null, "Acciones"));
    anexar(tabla, anexar(crear("thead"), cabeza));
    const cuerpo = crear("tbody");
    data.consultas.forEach((c) => {
      const fila = crear("tr");
      const meds = (c.medicamentos || []).map((m) => `${m.medicamento} x${m.cantidad}`).join(", ");
      const trats = (c.tratamientos || []).map((t) => t.nombre_tratamiento).join(", ");
      const indicaciones = [meds ? `Med: ${meds}` : "", trats ? `Trat: ${trats}` : ""].filter(Boolean).join(" | ") || "—";
      const pagoTexto = `${ver(c.estado_pago)} (${moneda(c.monto_pagado)} / ${moneda(c.total)})`;
      [ver(c.fecha_consulta), ver(c.profesional), ver(c.servicio), ver(c.motivo), ver(c.diagnostico), ver(c.observacion), indicaciones, pagoTexto]
        .forEach((val) => anexar(fila, crear("td", null, val)));
      if (puede("atenciones", "read")) {
        const td = crear("td", { class: "acciones" });
        const btn = crear("button", { type: "button", class: "boton-tabla" }, "Abrir");
        btn.addEventListener("click", () => {
          moduloActual = "atenciones";
          marcarModuloActivo("atenciones");
          abrirAtencion(c.id_consulta, 1);
        });
        anexar(td, btn);
        anexar(fila, td);
      }
      anexar(cuerpo, fila);
    });
    anexar(tabla, cuerpo);
    anexar(envoltura, tabla);
    anexar(secConsultas, envoltura);
  }
  anexar(vista.raiz, secConsultas);

  if (puede("historial-medico", "read")) {
    const secHM = crear("section", { class: "subseccion-historial" });
    anexar(secHM, crear("h3", null, "Antecedentes y alergias (Historial médico)"));
    anexar(secHM, tablaDetalle([["fecha", "Fecha"], ["antecedentes", "Antecedentes"], ["alergias", "Alergias"], ["observaciones", "Observaciones"]], data.historial_medico || []));
    anexar(vista.raiz, secHM);
  }

  if (puede("pagos", "read") || puede("atenciones", "read")) {
    const secPagos = crear("section", { class: "subseccion-historial" });
    anexar(secPagos, crear("h3", null, "Pagos del paciente"));
    anexar(secPagos, tablaDetalle([["fecha_pago", "Fecha"], ["servicio", "Servicio"], ["concepto", "Concepto"], ["monto", "Importe (Bs)"], ["metodo_pago", "Método"], ["estado", "Estado"]], data.pagos || []));
    anexar(vista.raiz, secPagos);
  }

  contenido.replaceChildren(vista.raiz);
}

function mostrarFormularioConsulta() {
  const vista = seccion("Nueva consulta médica");
  const volver = crear("button", { type: "button", class: "boton-secundario" }, "Volver a consultas");
  volver.addEventListener("click", volverAListaAtenciones);
  anexar(vista.cabecera, volver);
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, "Etapa 1 de 3. Seleccione al paciente existente, al profesional responsable y el servicio (o una cita previa), y registre los datos de la consulta."));
  const formulario = crear("form", { class: "formulario-registro formulario-consulta" });
  const pacienteBusquedaEtiqueta = crear("label", { for: "buscar-paciente-atencion" }, "Filtrar paciente");
  const pacienteBusqueda = crear("input", { id: "buscar-paciente-atencion", type: "search", placeholder: "Nombre, apellido, CI o teléfono", autocomplete: "off" });
  anexar(pacienteBusquedaEtiqueta, pacienteBusqueda);
  const pacienteEtiqueta = crear("label", { for: "atencion-paciente" }, "Paciente existente");
  const paciente = crear("select", { id: "atencion-paciente", name: "id_paciente", required: true, disabled: true });
  anexar(paciente, crear("option", { value: "" }, "Cargando pacientes…"));
  anexar(pacienteEtiqueta, paciente);
  const citaEtiqueta = crear("label", { for: "atencion-cita" }, "Cita médica (opcional)");
  const cita = crear("select", { id: "atencion-cita", name: "id_cita", disabled: true });
  anexar(cita, crear("option", { value: "" }, "Sin cita previa (seleccione profesional y servicio)"));
  anexar(citaEtiqueta, cita);
  const profesionalEtiqueta = crear("label", { for: "atencion-profesional" }, "Profesional responsable");
  const profesional = crear("select", { id: "atencion-profesional", name: "id_profesional", required: true, disabled: true });
  anexar(profesional, crear("option", { value: "" }, "Cargando profesionales…"));
  anexar(profesionalEtiqueta, profesional);
  const servicioEtiqueta = crear("label", { for: "atencion-servicio" }, "Servicio médico");
  const servicio = crear("select", { id: "atencion-servicio", name: "id_servicio", required: true, disabled: true });
  anexar(servicio, crear("option", { value: "" }, "Cargando servicios…"));
  anexar(servicioEtiqueta, servicio);
  const fechaEtiqueta = crear("label", { for: "atencion-fecha" }, "Fecha de consulta");
  const fecha = crear("input", { id: "atencion-fecha", name: "fecha_consulta", type: "date", required: true, value: hoyLocal() });
  anexar(fechaEtiqueta, fecha);
  const motivoEtiqueta = crear("label", { for: "atencion-motivo" }, "Motivo de consulta");
  const motivo = crear("textarea", { id: "atencion-motivo", name: "motivo", required: true, maxLength: 150 });
  anexar(motivoEtiqueta, motivo);
  const diagnosticoEtiqueta = crear("label", { for: "atencion-diagnostico" }, "Diagnóstico");
  const diagnostico = crear("textarea", { id: "atencion-diagnostico", name: "diagnostico", required: true, maxLength: 150 });
  anexar(diagnosticoEtiqueta, diagnostico);
  const observacionEtiqueta = crear("label", { for: "atencion-observacion" }, "Observaciones");
  const observacion = crear("textarea", { id: "atencion-observacion", name: "observacion", maxLength: 200 });
  anexar(observacionEtiqueta, observacion);
  const acciones = crear("div", { class: "acciones-formulario" });
  const btnGuardar = crear("button", { type: "submit" }, "Guardar y continuar");
  anexar(acciones, btnGuardar);
  const aviso = crear("p", { class: "mensaje", role: "alert" });
  anexar(formulario, pacienteBusquedaEtiqueta, pacienteEtiqueta, citaEtiqueta, profesionalEtiqueta, servicioEtiqueta, fechaEtiqueta, motivoEtiqueta, diagnosticoEtiqueta, observacionEtiqueta, acciones, aviso);
  anexar(vista.raiz, formulario);
  contenido.replaceChildren(vista.raiz);

  let citasCargadas = [];
  const esCuentaProfesional = String(usuarioActual?.rol || "").toLowerCase() === "profesional" && usuarioActual?.id_profesional;

  const sincronizarDesdeCita = async () => {
    const citaElegida = citasCargadas.find((c) => String(c.id_cita) === String(cita.value));
    if (citaElegida) {
      profesional.value = String(citaElegida.id_profesional || "");
      await cargarServiciosSegunProfesional(servicio, citaElegida.id_profesional, citaElegida.id_servicio, true);
      if (citaElegida.motivo && !motivo.value.trim()) {
        motivo.value = citaElegida.motivo;
      }
      profesional.disabled = true;
      servicio.disabled = true;
    } else {
      if (esCuentaProfesional) {
        profesional.value = String(usuarioActual.id_profesional);
        profesional.disabled = true;
      } else {
        profesional.disabled = false;
      }
      await cargarServiciosSegunProfesional(servicio, profesional.value, servicio.value, false);
    }
  };

  cargarCatalogoProfesionalesYServicios(profesional, servicio, esCuentaProfesional ? usuarioActual.id_profesional : null).then(sincronizarDesdeCita);
  prepararBusquedaPacientesParaAtencion(pacienteBusqueda, paciente, cita, (citas) => { citasCargadas = citas; sincronizarDesdeCita(); });
  paciente.addEventListener("change", () => cargarCitasParaAtencion(paciente.value, cita, (citas) => { citasCargadas = citas; sincronizarDesdeCita(); }));
  cita.addEventListener("change", sincronizarDesdeCita);

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!formulario.reportValidity()) return;
    btnGuardar.disabled = true;
    const datos = {
      id_paciente: paciente.value,
      id_profesional: profesional.value,
      id_servicio: servicio.value,
      fecha_consulta: fecha.value,
      motivo: motivo.value.trim(),
      diagnostico: diagnostico.value.trim(),
      observacion: observacion.value.trim()
    };
    if (cita.value) datos.id_cita = cita.value;
    try {
      const respuesta = await api("/atenciones", { method: "POST", body: JSON.stringify(datos) });
      const id = respuesta.id_atencion || respuesta.id || respuesta.id_flujo || respuesta.id_consulta;
      if (!id) throw new Error("La atención se registró, pero el servidor no devolvió su identificador.");
      await abrirAtencion(id);
    } catch (error) {
      mensaje(aviso, error.message, "error");
    } finally {
      btnGuardar.disabled = false;
    }
  });
}

async function cargarServiciosSegunProfesional(selectServicio, idProfesional, valorServActual, forzarBloqueo = false) {
  selectServicio.replaceChildren();
  if (!idProfesional) {
    anexar(selectServicio, crear("option", { value: "" }, "Seleccione primero un profesional"));
    selectServicio.disabled = true;
    return [];
  }
  try {
    const respServ = await api(`/servicios?id_profesional=${encodeURIComponent(idProfesional)}&soloActivos=1&limit=50`);
    const servs = normalizarLista(respServ).items;
    anexar(selectServicio, crear("option", { value: "" }, servs.length ? "Seleccione servicio" : "Sin servicios disponibles para esta especialidad"));
    servs.forEach((s) => {
      anexar(selectServicio, crear("option", { value: s.id_servicio }, `${s.nombre_servicio} · ${moneda(s.precio)}`));
    });
    if (valorServActual && servs.some((s) => String(s.id_servicio) === String(valorServActual))) {
      selectServicio.value = String(valorServActual);
    }
    selectServicio.disabled = Boolean(forzarBloqueo) || !servs.length;
    return servs;
  } catch (error) {
    anexar(selectServicio, crear("option", { value: "" }, error.message));
    selectServicio.disabled = true;
    return [];
  }
}

async function cargarCatalogoProfesionalesYServicios(selectProfesional, selectServicio, idProfesionalFijo, valorProfActual, valorServActual, bloquearServicio = false) {
  try {
    const respProf = await api("/profesionales?verTodo=1&limit=50");
    const profs = normalizarLista(respProf).items;

    selectProfesional.replaceChildren();
    anexar(selectProfesional, crear("option", { value: "" }, "Seleccione profesional responsable"));
    profs.forEach((pr) => {
      const etiqueta = `${pr.profesional || textoRelacion(pr, ["profesional", "nombre"])}${pr.especialidad ? ` · ${pr.especialidad}` : ""}`;
      anexar(selectProfesional, crear("option", { value: pr.id_profesional }, etiqueta));
    });
    if (idProfesionalFijo) {
      selectProfesional.value = String(idProfesionalFijo);
      selectProfesional.disabled = true;
    } else {
      if (valorProfActual) selectProfesional.value = String(valorProfActual);
      selectProfesional.disabled = false;
    }

    const profInicial = idProfesionalFijo || valorProfActual || selectProfesional.value;
    const servs = await cargarServiciosSegunProfesional(selectServicio, profInicial, valorServActual, bloquearServicio);

    if (!selectProfesional.dataset.vinculadoServicios) {
      selectProfesional.dataset.vinculadoServicios = "1";
      selectProfesional.addEventListener("change", () => {
        if (!selectServicio.dataset.bloqueadoPorPagos) {
          cargarServiciosSegunProfesional(selectServicio, selectProfesional.value, "", false);
        }
      });
    }
    return { profs, servs };
  } catch (error) {
    selectProfesional.replaceChildren();
    anexar(selectProfesional, crear("option", { value: "" }, error.message));
    selectServicio.replaceChildren();
    anexar(selectServicio, crear("option", { value: "" }, error.message));
    return { profs: [], servs: [] };
  }
}

function prepararBusquedaPacientesParaAtencion(entrada, selectPaciente, selectCita, alCargarCitas) {
  let temporizador;
  const limpiarCitas = () => {
    selectCita.replaceChildren();
    anexar(selectCita, crear("option", { value: "" }, "Sin cita previa (registro directo)"));
    selectCita.disabled = false;
    if (alCargarCitas) alCargarCitas([]);
  };
  const buscar = async () => {
    const termino = entrada.value.trim();
    selectPaciente.replaceChildren();
    selectPaciente.disabled = true;
    limpiarCitas();
    anexar(selectPaciente, crear("option", { value: "" }, "Cargando pacientes…"));
    try {
      const url = termino
        ? `/atenciones/pacientes-disponibles?q=${encodeURIComponent(termino)}`
        : "/atenciones/pacientes-disponibles";
      const respuesta = await api(url);
      const pacientes = normalizarLista(respuesta).items;
      selectPaciente.replaceChildren();
      anexar(selectPaciente, crear("option", { value: "" }, pacientes.length ? "Seleccione un paciente" : "No se encontraron pacientes"));
      pacientes.forEach((registro) => {
        const detalle = [registro.paciente || textoRelacion(registro, ["paciente", "nombre"]), registro.ci ? `CI: ${registro.ci}` : "", registro.telefono || ""].filter(Boolean).join(" · ");
        anexar(selectPaciente, crear("option", { value: registro.id_paciente }, detalle));
      });
      selectPaciente.disabled = false;
    } catch (error) {
      selectPaciente.replaceChildren();
      anexar(selectPaciente, crear("option", { value: "" }, error.message));
    }
  };
  entrada.addEventListener("keydown", (evento) => {
    if (evento.key === "Enter") evento.preventDefault();
  });
  entrada.addEventListener("input", () => {
    window.clearTimeout(temporizador);
    temporizador = window.setTimeout(buscar, 250);
  });
  buscar();
}

async function cargarCitasParaAtencion(idPaciente, selectCita, alCargarCitas) {
  selectCita.replaceChildren();
  anexar(selectCita, crear("option", { value: "" }, idPaciente ? "Cargando citas…" : "Sin cita previa (registro directo)"));
  selectCita.disabled = !idPaciente;
  if (!idPaciente) {
    if (alCargarCitas) alCargarCitas([]);
    return;
  }
  try {
    const respuesta = await api(`/atenciones/citas-disponibles?id_paciente=${encodeURIComponent(idPaciente)}`);
    const citas = normalizarLista(respuesta).items;
    selectCita.replaceChildren();
    anexar(selectCita, crear("option", { value: "" }, citas.length ? "Sin cita previa (registro directo)" : "Sin citas pendientes (se registrará directo)"));
    citas.forEach((registro) => {
      const descripcion = registro.descripcion_cita || `${ver(registro.fecha)} ${ver(registro.hora)} · ${ver(registro.servicio)} · ${ver(registro.profesional)}`;
      anexar(selectCita, crear("option", { value: registro.id_cita }, descripcion));
    });
    if (alCargarCitas) alCargarCitas(citas);
  } catch (error) {
    selectCita.replaceChildren();
    anexar(selectCita, crear("option", { value: "" }, error.message));
    if (alCargarCitas) alCargarCitas([]);
  } finally { selectCita.disabled = false; }
}

async function abrirAtencion(idAtencion, paso, editandoConsulta = false) {
  try {
    const respuesta = await api(`/atenciones/${encodeURIComponent(idAtencion)}`);
    const datos = estadoAtenciones();
    datos.atencion = respuesta.item || respuesta.atencion || respuesta;
    datos.detalle = respuesta;
    datos.editandoConsulta = Boolean(editandoConsulta);
    datos.paso = paso || (indicacionesCompletadas(datos.atencion) ? 3 : 2);
    renderizarDetalleAtencion(datos.atencion);
  } catch (error) {
    const aviso = document.getElementById("estado-atenciones");
    if (aviso) mensaje(aviso, error.message, "error");
    else window.alert(error.message);
  }
}

function renderizarDetalleAtencion(atencion) {
  const datos = estadoAtenciones();
  const vista = seccion("Flujo de atención médica");
  const accionesCabecera = crear("div", { class: "acciones-cabecera" });
  if (atencion.id_paciente && puede("pacientes", "read")) {
    const historial = crear("button", { type: "button", class: "boton-secundario" }, "Historial del paciente");
    historial.addEventListener("click", () => abrirHistorialPaciente(atencion.id_paciente, "atenciones"));
    anexar(accionesCabecera, historial);
  }
  const volver = crear("button", { type: "button", class: "boton-secundario" }, "Volver al listado");
  volver.addEventListener("click", volverAListaAtenciones);
  anexar(accionesCabecera, volver);
  anexar(vista.cabecera, accionesCabecera);
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, `${ver(atencion.paciente)} · ${ver(atencion.profesional)}${atencion.especialidad ? ` · ${atencion.especialidad}` : ""}`));
  const pasos = [
    { numero: 1, titulo: "Consulta médica", completada: Boolean(atencion.id_consulta), disponible: true },
    { numero: 2, titulo: "Medicamentos y tratamientos", completada: indicacionesCompletadas(atencion), disponible: Boolean(atencion.id_consulta) },
    { numero: 3, titulo: "Pago", completada: pagoCompletado(atencion), disponible: indicacionesCompletadas(atencion) }
  ];
  const stepper = crear("ol", { class: "stepper", ariaLabel: "Etapas de atención" });
  pasos.forEach((paso) => {
    const estadoPaso = textoEtapa(paso.numero === 2 ? (atencion.etapa_indicaciones || atencion.etapa_medicamentos) : paso.numero === 3 ? atencion.estado_pago : atencion.etapa_consulta, paso.completada);
    const boton = crear("button", { type: "button", class: `paso ${paso.completada ? "completado" : ""} ${datos.paso === paso.numero ? "activo" : ""}`, disabled: !paso.disponible, ariaCurrent: datos.paso === paso.numero ? "step" : null });
    anexar(boton, crear("strong", null, `${paso.numero}. ${paso.titulo}`), crear("small", { class: `estado-paso ${estadoPaso.toLowerCase().replace(/\s/g, "-")}` }, estadoPaso));
    boton.addEventListener("click", () => { datos.paso = paso.numero; renderizarDetalleAtencion(atencion); });
    anexar(stepper, anexar(crear("li"), boton));
  });
  anexar(vista.raiz, stepper);
  const panel = crear("div", { class: "panel-etapa" });
  if (datos.paso === 1) renderizarEtapaConsulta(panel, atencion);
  else if (datos.paso === 2) renderizarEtapaIndicaciones(panel, atencion);
  else renderizarEtapaPago(panel, atencion);
  anexar(vista.raiz, panel);
  contenido.replaceChildren(vista.raiz);
}

function campoResumen(etiqueta, valor) {
  const bloque = crear("div", { class: "dato-resumen" });
  anexar(bloque, crear("small", null, etiqueta), crear("strong", null, ver(valor)));
  return bloque;
}

function renderizarEtapaConsulta(panel, atencion) {
  const datos = estadoAtenciones();
  anexar(panel, crear("h3", null, "1. Consulta médica"));
  if (datos.editandoConsulta && puede("atenciones", "update")) {
    anexar(panel, crear("p", { class: "descripcion-seccion" }, "Modifique los datos de la consulta médica y guarde los cambios."));
    const formEdit = crear("form", { class: "formulario-registro" });
    const fecha = crear("input", { type: "date", name: "fecha_consulta", required: true, value: valorParaInput(atencion.fecha_consulta, "date") || hoyLocal() });
    const prof = crear("select", { name: "id_profesional", required: true, disabled: true });
    const serv = crear("select", { name: "id_servicio", required: true, disabled: true });
    const motivo = crear("textarea", { name: "motivo", required: true, maxLength: 150 });
    motivo.value = atencion.motivo || "";
    const diagnostico = crear("textarea", { name: "diagnostico", required: true, maxLength: 150 });
    diagnostico.value = atencion.diagnostico || "";
    const observacion = crear("textarea", { name: "observacion", maxLength: 200 });
    observacion.value = atencion.observacion || "";

    const tienePagos = Number(atencion.cuenta?.monto_pagado || atencion.monto_pagado || 0) > 0;
    if (tienePagos) serv.dataset.bloqueadoPorPagos = "1";
    const esCuentaProf = String(usuarioActual?.rol || "").toLowerCase() === "profesional" && usuarioActual?.id_profesional;
    cargarCatalogoProfesionalesYServicios(prof, serv, esCuentaProf ? usuarioActual.id_profesional : null, atencion.id_profesional, atencion.id_servicio, tienePagos);

    const acciones = crear("div", { class: "acciones-formulario" });
    const btnGuardar = crear("button", { type: "submit" }, "Guardar cambios");
    const btnCancelar = crear("button", { type: "button", class: "boton-secundario" }, "Cancelar");
    btnCancelar.addEventListener("click", () => {
      datos.editandoConsulta = false;
      renderizarDetalleAtencion(atencion);
    });
    anexar(acciones, btnGuardar, btnCancelar);
    const aviso = crear("p", { class: "mensaje", role: "alert" });
    anexar(formEdit,
      etiquetarCampo("Fecha de consulta", fecha),
      etiquetarCampo("Profesional responsable", prof),
      etiquetarCampo(tienePagos ? "Servicio (bloqueado por pagos)" : "Servicio médico", serv),
      etiquetarCampo("Motivo de consulta", motivo),
      etiquetarCampo("Diagnóstico", diagnostico),
      etiquetarCampo("Observaciones", observacion),
      acciones,
      aviso
    );
    formEdit.addEventListener("submit", async (evento) => {
      evento.preventDefault();
      if (!formEdit.reportValidity()) return;
      btnGuardar.disabled = true;
      try {
        await api(`/atenciones/${encodeURIComponent(atencion.id_consulta)}`, {
          method: "PUT",
          body: JSON.stringify({
            fecha_consulta: fecha.value,
            id_profesional: prof.value,
            id_servicio: serv.value,
            motivo: motivo.value.trim(),
            diagnostico: diagnostico.value.trim(),
            observacion: observacion.value.trim()
          })
        });
        await abrirAtencion(atencion.id_consulta, 1, false);
      } catch (error) {
        mensaje(aviso, error.message, "error");
      } finally {
        btnGuardar.disabled = false;
      }
    });
    anexar(panel, formEdit);
    return;
  }

  anexar(panel, crear("p", { class: "descripcion-seccion" }, "La consulta se encuentra registrada. Puede editar sus datos o continuar con medicamentos y tratamientos."));
  const resumen = crear("div", { class: "resumen-atencion" });
  anexar(resumen,
    campoResumen("Paciente", atencion.paciente),
    campoResumen("Profesional", atencion.profesional),
    campoResumen("Especialidad", atencion.especialidad),
    campoResumen("Servicio", atencion.servicio),
    campoResumen("Fecha", atencion.fecha_consulta),
    campoResumen("Motivo", atencion.motivo),
    campoResumen("Diagnóstico", atencion.diagnostico),
    campoResumen("Observaciones", atencion.observacion)
  );
  anexar(panel, resumen);
  const acciones = crear("div", { class: "acciones-formulario" });
  if (puede("atenciones", "update")) {
    const editar = crear("button", { type: "button", class: "boton-secundario" }, "Editar consulta");
    editar.addEventListener("click", () => {
      datos.editandoConsulta = true;
      renderizarDetalleAtencion(atencion);
    });
    anexar(acciones, editar);
  }
  if (puede("atenciones", "create")) {
    const continuar = crear("button", { type: "button", class: "boton-primario" }, "Continuar a medicamentos y tratamientos");
    continuar.addEventListener("click", () => { datos.paso = 2; renderizarDetalleAtencion(atencion); });
    anexar(acciones, continuar);
  }
  if (acciones.childElementCount) anexar(panel, acciones);
}

function tablaDetalle(columnas, registros, claseVacia) {
  if (!registros || !registros.length) return crear("p", { class: claseVacia || "estado-resultados" }, "No hay registros.");
  const envoltura = crear("div", { class: "tabla-scroll" });
  const tabla = crear("table");
  const cabecera = crear("tr");
  columnas.forEach(([, etiqueta]) => anexar(cabecera, crear("th", null, etiqueta)));
  anexar(tabla, anexar(crear("thead"), cabecera));
  const cuerpo = crear("tbody");
  registros.forEach((registro) => {
    const fila = crear("tr");
    columnas.forEach(([campo]) => anexar(fila, crear("td", null, ver(registro[campo]))));
    anexar(cuerpo, fila);
  });
  anexar(tabla, cuerpo);
  anexar(envoltura, tabla);
  return envoltura;
}

function renderizarEtapaIndicaciones(panel, atencion) {
  const detalle = estadoAtenciones().detalle || {};
  anexar(panel, crear("h3", null, "2. Medicamentos y tratamientos"));
  if (indicacionesCompletadas(atencion)) {
    if (atencion.sin_indicaciones) {
      anexar(panel, crear("p", { class: "mensaje aviso" }, `Sin medicamentos ni tratamientos: ${ver(atencion.justificacion_sin_indicaciones)}`));
    } else {
      anexar(panel, crear("h4", null, "Medicamentos indicados"));
      anexar(panel, tablaDetalle([
        ["medicamento", "Medicamento"], ["cantidad", "Cantidad"], ["dosis", "Dosis"],
        ["frecuencia", "Frecuencia"], ["duracion", "Duración"], ["indicaciones", "Indicaciones"]
      ], detalle.medicamentos || [], "estado-resultados"));
      anexar(panel, crear("h4", null, "Tratamientos indicados"));
      anexar(panel, tablaDetalle([
        ["nombre_tratamiento", "Tratamiento"], ["descripcion", "Descripción"], ["duracion", "Duración"],
        ["sesiones", "Sesiones"], ["costo", "Costo (Bs)"]
      ], detalle.tratamientos || [], "estado-resultados"));
      if ((detalle.recetas || []).length) {
        anexar(panel, crear("h4", null, "Receta médica"));
        anexar(panel, tablaDetalle([["fecha", "Fecha"], ["indicaciones", "Indicaciones"]], detalle.recetas));
      }
    }
    const continuar = crear("button", { type: "button", class: "boton-primario" }, "Continuar al pago");
    continuar.addEventListener("click", () => { estadoAtenciones().paso = 3; renderizarDetalleAtencion(atencion); });
    anexar(panel, continuar);
    return;
  }
  if (!puede("atenciones", "create")) {
    anexar(panel, crear("p", { class: "mensaje aviso" }, "No tiene autorización para registrar medicamentos y tratamientos."));
    return;
  }
  anexar(panel, crear("p", { class: "descripcion-seccion" }, "Registre las indicaciones clínicas. Si no corresponde ninguna, justifíquelo para habilitar el pago."));
  anexar(panel, construirFormularioIndicaciones(atencion));
}

function crearCampoMedicamento(registro) {
  const tarjeta = crear("article", { class: "registro-dinamico", data: { medicamentoId: registro.id_medicamento } });
  const cabecera = crear("div", { class: "cabecera-registro-dinamico" });
  const quitar = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Quitar");
  quitar.addEventListener("click", () => tarjeta.remove());
  anexar(cabecera, crear("strong", null, `${registro.nombre} · Disponible: ${ver(registro.cantidad)}`), quitar);
  const campos = crear("div", { class: "campos-dinamicos" });
  const cantidad = crear("input", { type: "number", min: "1", step: "1", required: true, value: "1", data: { campo: "cantidad" } });
  const dosis = crear("input", { type: "text", maxLength: 120, data: { campo: "dosis" } });
  const frecuencia = crear("input", { type: "text", maxLength: 120, data: { campo: "frecuencia" } });
  const duracion = crear("input", { type: "text", maxLength: 120, data: { campo: "duracion" } });
  const indicaciones = crear("input", { type: "text", maxLength: 500, data: { campo: "indicaciones" } });
  const observaciones = crear("input", { type: "text", maxLength: 500, data: { campo: "observaciones" } });
  anexar(campos,
    etiquetarCampo("Cantidad", cantidad), etiquetarCampo("Dosis", dosis), etiquetarCampo("Frecuencia", frecuencia),
    etiquetarCampo("Duración", duracion), etiquetarCampo("Indicaciones", indicaciones), etiquetarCampo("Observaciones", observaciones)
  );
  anexar(tarjeta, cabecera, campos);
  return tarjeta;
}

function etiquetarCampo(etiqueta, entrada) {
  return anexar(crear("label", null, etiqueta), entrada);
}

function crearCampoTratamiento(tratamientoCatalogo = null) {
  const tarjeta = crear("article", {
    class: "registro-dinamico",
    data: {
      tratamiento: "1",
      catalogoTratamientoId: tratamientoCatalogo?.id_catalogo_tratamiento ? String(tratamientoCatalogo.id_catalogo_tratamiento) : ""
    }
  });
  const cabecera = crear("div", { class: "cabecera-registro-dinamico" });
  const quitar = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Quitar");
  quitar.addEventListener("click", () => tarjeta.remove());
  const tituloTarjeta = tratamientoCatalogo
    ? `${tratamientoCatalogo.nombre}${tratamientoCatalogo.especialidad ? ` · ${tratamientoCatalogo.especialidad}` : ""}`
    : "Tratamiento indicado";
  anexar(cabecera, crear("strong", null, tituloTarjeta), quitar);
  const campos = crear("div", { class: "campos-dinamicos" });
  const nombre = crear("input", {
    type: "text",
    required: true,
    maxLength: 120,
    readOnly: Boolean(tratamientoCatalogo),
    value: tratamientoCatalogo?.nombre || "",
    data: { campo: "nombre" }
  });
  const descripcion = crear("input", {
    type: "text",
    maxLength: 500,
    value: tratamientoCatalogo?.descripcion || "",
    data: { campo: "descripcion" }
  });
  const duracion = crear("input", { type: "text", maxLength: 120, data: { campo: "duracion" } });
  const sesiones = crear("input", { type: "number", min: "1", step: "1", data: { campo: "sesiones" } });
  const costo = crear("input", {
    type: "number",
    min: "0",
    step: "0.01",
    value: tratamientoCatalogo && tratamientoCatalogo.precio !== undefined ? String(numeroMoneda(tratamientoCatalogo.precio)) : "0",
    data: { campo: "costo" }
  });
  const observaciones = crear("input", { type: "text", maxLength: 500, data: { campo: "observaciones" } });
  anexar(campos,
    etiquetarCampo("Nombre", nombre), etiquetarCampo("Descripción", descripcion), etiquetarCampo("Duración", duracion),
    etiquetarCampo("Sesiones", sesiones), etiquetarCampo("Costo (Bs)", costo), etiquetarCampo("Observaciones", observaciones)
  );
  anexar(tarjeta, cabecera, campos);
  return tarjeta;
}

function valorRegistro(registro, campo) {
  return registro.querySelector(`[data-campo="${campo}"]`)?.value.trim() || "";
}

function construirFormularioIndicaciones(atencion) {
  const formulario = crear("form", { class: "formulario-indicaciones" });
  const seccionMedicamentos = crear("section", { class: "subseccion-atencion" });
  anexar(seccionMedicamentos, crear("h4", null, "Medicamentos"));
  const busqueda = crear("div", { class: "busqueda-medicamento" });
  const buscar = crear("input", { type: "search", placeholder: "Buscar medicamento existente…", ariaLabel: "Buscar medicamento" });
  const resultados = crear("select", { disabled: true, ariaLabel: "Resultados de medicamentos" });
  anexar(resultados, crear("option", { value: "" }, "Escriba para buscar"));
  const agregar = crear("button", { type: "button", class: "boton-secundario", disabled: true }, "Agregar medicamento");
  anexar(busqueda, buscar, resultados, agregar);
  const listaMedicamentos = crear("div", { class: "lista-registros-dinamicos" });
  anexar(seccionMedicamentos, busqueda, listaMedicamentos);

  let resultadosActuales = [];
  let temporizadorBusqueda;
  const buscarMedicamentos = async () => {
    const termino = buscar.value.trim();
    resultados.replaceChildren();
    anexar(resultados, crear("option", { value: "" }, termino ? "Buscando…" : "Escriba al menos un nombre"));
    resultados.disabled = true; agregar.disabled = true;
    if (!termino) return;
    try {
      const respuesta = await api(`/medicamentos?q=${encodeURIComponent(termino)}&limit=50`);
      resultadosActuales = normalizarLista(respuesta).items;
      resultados.replaceChildren();
      anexar(resultados, crear("option", { value: "" }, resultadosActuales.length ? "Seleccione un medicamento" : "No se encontraron medicamentos"));
      resultadosActuales.forEach((medicamento) => {
        anexar(resultados, crear("option", { value: medicamento.id_medicamento }, `${medicamento.nombre} · Stock: ${ver(medicamento.cantidad)} · ${moneda(medicamento.precio)}`));
      });
      resultados.disabled = false;
      agregar.disabled = !resultadosActuales.length;
    } catch (error) {
      resultados.replaceChildren(); anexar(resultados, crear("option", { value: "" }, error.message));
    }
  };
  buscar.addEventListener("input", () => {
    window.clearTimeout(temporizadorBusqueda);
    temporizadorBusqueda = window.setTimeout(buscarMedicamentos, 250);
  });
  agregar.addEventListener("click", () => {
    const id = resultados.value;
    const medicamento = resultadosActuales.find((item) => String(item.id_medicamento) === String(id));
    if (!medicamento) return;
    const yaAgregado = [...listaMedicamentos.querySelectorAll("[data-medicamento-id]")]
      .some((elemento) => String(elemento.dataset.medicamentoId) === String(id));
    if (yaAgregado) return window.alert("Ese medicamento ya está agregado a la indicación.");
    anexar(listaMedicamentos, crearCampoMedicamento(medicamento));
  });

  const seccionTratamientos = crear("section", { class: "subseccion-atencion" });
  const notaTrat = crear("p", { class: "ayuda-busqueda" }, `Catálogo automático de la especialidad${atencion.especialidad ? ` (${atencion.especialidad})` : ""}. Los procedimientos quedan sujetos a valoración y autorización del profesional competente.`);
  const selectorTratRow = crear("div", { class: "busqueda-medicamento" });
  const selectCatalogoTrat = crear("select", { disabled: true, ariaLabel: "Tratamientos de la especialidad" });
  anexar(selectCatalogoTrat, crear("option", { value: "" }, "Cargando tratamientos de la especialidad…"));
  const agregarTratamiento = crear("button", { type: "button", class: "boton-secundario", disabled: true }, "Agregar tratamiento");
  const listaTratamientos = crear("div", { class: "lista-registros-dinamicos" });
  let catalogoTratamientosDisponibles = [];
  (async () => {
    try {
      const paramsCat = new URLSearchParams({ soloActivos: "1", limit: "100" });
      if (!esCuentaProfesional() && atencion.id_especialidad) {
        paramsCat.set("id_especialidad", String(atencion.id_especialidad));
      }
      if (!esCuentaProfesional() && atencion.id_profesional) {
        paramsCat.set("id_profesional", String(atencion.id_profesional));
      }
      const respCat = await api(`/catalogo-tratamientos?${paramsCat}`);
      catalogoTratamientosDisponibles = normalizarLista(respCat).items;
      selectCatalogoTrat.replaceChildren();
      anexar(selectCatalogoTrat, crear("option", { value: "" }, catalogoTratamientosDisponibles.length ? "Seleccione un tratamiento de su especialidad" : "No hay tratamientos configurados para esta especialidad"));
      catalogoTratamientosDisponibles.forEach((tr) => {
        anexar(selectCatalogoTrat, crear("option", { value: tr.id_catalogo_tratamiento }, `${tr.nombre} · ${moneda(tr.precio)}`));
      });
      selectCatalogoTrat.disabled = sinIndicaciones.checked || !catalogoTratamientosDisponibles.length;
      agregarTratamiento.disabled = sinIndicaciones.checked || !catalogoTratamientosDisponibles.length;
    } catch (error) {
      selectCatalogoTrat.replaceChildren();
      anexar(selectCatalogoTrat, crear("option", { value: "" }, error.message));
    }
  })();
  agregarTratamiento.addEventListener("click", () => {
    const idSel = selectCatalogoTrat.value;
    const elegido = catalogoTratamientosDisponibles.find((item) => String(item.id_catalogo_tratamiento) === String(idSel));
    if (!elegido) return window.alert("Seleccione un tratamiento del catálogo.");
    anexar(listaTratamientos, crearCampoTratamiento(elegido));
  });
  anexar(selectorTratRow, selectCatalogoTrat, agregarTratamiento);
  anexar(seccionTratamientos, crear("h4", null, "Tratamientos por especialidad"), notaTrat, selectorTratRow, listaTratamientos);

  const sinIndicaciones = crear("input", { type: "checkbox", name: "sin_indicaciones" });
  const justificacion = crear("textarea", { name: "justificacion", maxLength: 500, placeholder: "Justifique por qué no corresponden medicamentos ni tratamientos." });
  const bloqueSinIndicaciones = crear("section", { class: "subseccion-atencion" });
  anexar(bloqueSinIndicaciones, anexar(crear("label", { class: "opcion-check" }), sinIndicaciones, document.createTextNode("No corresponden medicamentos ni tratamientos")), etiquetarCampo("Justificación", justificacion));

  const emitirReceta = crear("input", { type: "checkbox", name: "emitir_receta" });
  const indicacionesReceta = crear("textarea", { name: "indicaciones_receta", maxLength: 250, placeholder: "Indicaciones adicionales para la receta." });
  const bloqueReceta = crear("section", { class: "subseccion-atencion" });
  anexar(bloqueReceta, anexar(crear("label", { class: "opcion-check" }), emitirReceta, document.createTextNode("Emitir receta médica con los medicamentos indicados")), etiquetarCampo("Indicaciones adicionales", indicacionesReceta));

  const actualizarSinIndicaciones = () => {
    const activo = sinIndicaciones.checked;
    buscar.disabled = activo; resultados.disabled = activo; agregar.disabled = activo;
    selectCatalogoTrat.disabled = activo || !catalogoTratamientosDisponibles.length;
    agregarTratamiento.disabled = activo || !catalogoTratamientosDisponibles.length;
    listaMedicamentos.querySelectorAll("input, button").forEach((entrada) => { entrada.disabled = activo; });
    listaTratamientos.querySelectorAll("input, button").forEach((entrada) => { entrada.disabled = activo; });
    emitirReceta.disabled = activo; indicacionesReceta.disabled = activo;
    justificacion.required = activo;
  };
  sinIndicaciones.addEventListener("change", actualizarSinIndicaciones);
  actualizarSinIndicaciones();

  const acciones = crear("div", { class: "acciones-formulario" });
  const guardar = crear("button", { type: "submit" }, "Guardar indicaciones y habilitar pago");
  const aviso = crear("p", { class: "mensaje", role: "alert" });
  anexar(acciones, guardar);
  anexar(formulario, seccionMedicamentos, seccionTratamientos, bloqueSinIndicaciones, bloqueReceta, acciones, aviso);
  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!formulario.reportValidity()) return;
    const medicamentos = [...listaMedicamentos.querySelectorAll("[data-medicamento-id]")].map((registro) => ({
      id_medicamento: Number(registro.dataset.medicamentoId), cantidad: Number(valorRegistro(registro, "cantidad")),
      dosis: valorRegistro(registro, "dosis"), frecuencia: valorRegistro(registro, "frecuencia"),
      duracion: valorRegistro(registro, "duracion"), indicaciones: valorRegistro(registro, "indicaciones"), observaciones: valorRegistro(registro, "observaciones")
    }));
    const tratamientos = [...listaTratamientos.querySelectorAll("[data-tratamiento]")].map((registro) => {
      const obj = {
        nombre: valorRegistro(registro, "nombre"),
        descripcion: valorRegistro(registro, "descripcion"),
        duracion: valorRegistro(registro, "duracion"),
        sesiones: valorRegistro(registro, "sesiones"),
        costo: valorRegistro(registro, "costo"),
        observaciones: valorRegistro(registro, "observaciones")
      };
      if (registro.dataset.catalogoTratamientoId) {
        obj.id_catalogo_tratamiento = Number(registro.dataset.catalogoTratamientoId);
      }
      return obj;
    });
    const datos = {
      medicamentos, tratamientos, sin_indicaciones: sinIndicaciones.checked,
      justificacion: justificacion.value.trim(), emitir_receta: emitirReceta.checked,
      indicaciones_receta: indicacionesReceta.value.trim()
    };
    try {
      await api(`/atenciones/${encodeURIComponent(atencion.id_consulta)}/indicaciones`, { method: "PUT", body: JSON.stringify(datos) });
      await abrirAtencion(atencion.id_consulta, 3);
    } catch (error) { mensaje(aviso, error.message, "error"); }
  });
  return formulario;
}

function renderizarCuenta(panel, cuenta) {
  const tarjetas = crear("div", { class: "tarjetas tarjetas-cuenta" });
  [["Consulta", cuenta.costo_consulta], ["Medicamentos", cuenta.costo_medicamentos], ["Tratamientos", cuenta.costo_tratamientos], ["Total", cuenta.total], ["Pagado", cuenta.monto_pagado], ["Pendiente", cuenta.pendiente]].forEach(([etiqueta, valor]) => {
    const tarjeta = crear("div", { class: "tarjeta" });
    anexar(tarjeta, crear("span", null, moneda(valor)), crear("p", null, etiqueta));
    anexar(tarjetas, tarjeta);
  });
  anexar(panel, tarjetas, crear("p", { class: `estado-cuenta ${String(cuenta.estado || "").toLowerCase()}` }, `Estado: ${ver(cuenta.estado)}`));
}

function renderizarEtapaPago(panel, atencion) {
  const detalle = estadoAtenciones().detalle || {};
  const cuenta = atencion.cuenta || {};
  anexar(panel, crear("h3", null, "3. Registrar pago"));
  if (!indicacionesCompletadas(atencion)) {
    anexar(panel, crear("p", { class: "mensaje aviso" }, "Esta etapa permanecerá bloqueada hasta que se registren los medicamentos y tratamientos o su justificación."));
    return;
  }
  renderizarCuenta(panel, cuenta);
  anexar(panel, crear("h4", null, "Pagos registrados"));
  anexar(panel, tablaDetalle([["fecha_pago", "Fecha"], ["concepto", "Concepto"], ["monto", "Monto (Bs)"], ["metodo_pago", "Método"], ["estado", "Estado"]], detalle.pagos || []));
  if (pagoCompletado(atencion)) {
    anexar(panel, crear("p", { class: "mensaje exito" }, "El pago está completado. La atención quedó finalizada."));
    return;
  }
  if (!puede("atenciones", "pay") && !puede("atenciones", "create") && !puede("pagos", "create")) {
    anexar(panel, crear("p", { class: "mensaje aviso" }, "No tiene autorización para registrar pagos."));
    return;
  }
  const formulario = crear("form", { class: "formulario-registro formulario-pago" });
  const pendiente = Math.max(0, numeroMoneda(cuenta.pendiente));
  const conceptoDefault = atencion.servicio ? `Atención: ${atencion.servicio}` : "Pago de atención médica";
  const concepto = crear("input", { name: "concepto", type: "text", maxLength: 180, required: true, value: conceptoDefault });
  const monto = crear("input", { name: "monto", type: "number", min: pendiente > 0 ? "0.01" : "0", max: String(pendiente), step: "0.01", required: true, value: String(pendiente) });
  const metodo = crear("select", { name: "metodo_pago", required: true });
  anexar(metodo, crear("option", { value: "" }, "Seleccione método"));
  ["Efectivo", "Transferencia", "Tarjeta", "QR", "Otro", "Sin cargo"].forEach((opcion) => anexar(metodo, crear("option", { value: opcion }, opcion)));
  const fecha = crear("input", { name: "fecha_pago", type: "date", required: true, value: hoyLocal() });
  const acciones = crear("div", { class: "acciones-formulario" });
  const btnPagar = crear("button", { type: "submit" }, pendiente ? "Registrar pago" : "Finalizar pago sin cargo");
  const aviso = crear("p", { class: "mensaje", role: "alert" });
  anexar(acciones, btnPagar);
  anexar(formulario, etiquetarCampo("Concepto", concepto), etiquetarCampo("Monto pagado (Bs)", monto), etiquetarCampo("Método de pago", metodo), etiquetarCampo("Fecha de pago", fecha), acciones, aviso);
  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!formulario.reportValidity()) return;
    btnPagar.disabled = true;
    try {
      await api(`/atenciones/${encodeURIComponent(atencion.id_consulta)}/pagos`, {
        method: "POST",
        body: JSON.stringify({
          concepto: concepto.value.trim(),
          monto: monto.value,
          metodo_pago: metodo.value,
          fecha_pago: fecha.value
        })
      });
      await abrirAtencion(atencion.id_consulta, 3);
    } catch (error) {
      mensaje(aviso, error.message, "error");
    } finally {
      btnPagar.disabled = false;
    }
  });
  anexar(panel, formulario);
}

function renderizarPagos() {
  const modulo = moduloPorId("pagos");
  const vista = seccion("Pagos");
  if (puede("pagos", "create")) {
    const nuevo = crear("button", { type: "button", class: "boton-primario" }, "Nuevo pago");
    nuevo.addEventListener("click", () => mostrarFormularioPago(null));
    anexar(vista.cabecera, nuevo);
  }
  anexar(vista.raiz, crear("p", { class: "descripcion-seccion" }, modulo.ayuda));
  anexar(vista.raiz, construirBuscadorPagos(modulo));
  anexar(vista.raiz, crear("p", { class: "estado-resultados", id: "estado-pagos", role: "status" }, "Busque un pago o seleccione Ver registros."));
  anexar(vista.raiz, crear("div", { class: "tabla-scroll", id: "tabla-pagos" }), crear("div", { class: "paginacion", id: "paginacion-pagos" }));
  contenido.replaceChildren(vista.raiz);
  const datos = estado("pagos");
  if (datos.editando) mostrarFormularioPago(datos.editando);
  if (datos.q || datos.todo) cargarPagos(datos.pagina || 1);
}

function construirBuscadorPagos(modulo) {
  const barra = crear("div", { class: "barra-herramientas" });
  const formulario = crear("form", { class: "barra-busqueda" });
  const entrada = crear("input", { type: "search", name: "q", placeholder: "Paciente, servicio, concepto, método, estado o fecha…", value: estado("pagos").q, ariaLabel: "Buscar pagos" });
  const buscar = crear("button", { type: "submit", class: "boton-primario" }, "Buscar");
  const limpiar = crear("button", { type: "button", class: "boton-secundario" }, "Limpiar");
  anexar(formulario, entrada, buscar, limpiar, crear("span", { class: "ayuda-busqueda" }, modulo.ayuda));
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const datos = estado("pagos");
    datos.q = entrada.value.trim();
    datos.todo = false;
    datos.pagina = 1;
    if (!datos.q) { datos.items = []; datos.paginacion = null; renderizarResultadosPagos(); return; }
    cargarPagos(1);
  });
  limpiar.addEventListener("click", () => {
    const datos = estado("pagos");
    entrada.value = ""; datos.q = ""; datos.todo = false; datos.items = []; datos.paginacion = null;
    renderizarResultadosPagos();
    entrada.focus();
  });
  const todo = crear("button", { type: "button", class: "boton-secundario" }, "Ver registros");
  todo.addEventListener("click", () => {
    const datos = estado("pagos");
    entrada.value = ""; datos.q = ""; datos.todo = true; datos.pagina = 1;
    cargarPagos(1);
  });
  anexar(barra, formulario, todo);
  return barra;
}

async function cargarPagos(paginaSolicitada) {
  const datos = estado("pagos");
  const aviso = document.getElementById("estado-pagos");
  if (!datos.q && !datos.todo) return renderizarResultadosPagos();
  if (aviso) { aviso.className = "estado-resultados"; aviso.textContent = "Buscando…"; }
  const parametros = new URLSearchParams({ page: String(paginaSolicitada), limit: String(LIMITE) });
  if (datos.q) parametros.set("q", datos.q); else parametros.set("verTodo", "1");
  try {
    const respuesta = await api(`/pagos?${parametros}`);
    const lista = normalizarLista(respuesta);
    datos.items = lista.items; datos.paginacion = lista.paginacion; datos.pagina = lista.paginacion.page;
    renderizarResultadosPagos();
  } catch (error) {
    datos.items = []; datos.paginacion = null;
    renderizarResultadosPagos(error.message);
  }
}

function renderizarResultadosPagos(error) {
  const datos = estado("pagos");
  const aviso = document.getElementById("estado-pagos");
  const tabla = document.getElementById("tabla-pagos");
  const paginacion = document.getElementById("paginacion-pagos");
  if (!aviso || !tabla || !paginacion) return;
  tabla.replaceChildren(); paginacion.replaceChildren();
  if (error) { aviso.className = "estado-resultados error"; aviso.textContent = `Error al realizar la búsqueda: ${error}`; return; }
  if (!datos.q && !datos.todo) { aviso.className = "estado-resultados"; aviso.textContent = "Busque un pago o seleccione Ver registros."; return; }
  if (!datos.items.length) { aviso.className = "estado-resultados"; aviso.textContent = "No se encontraron pagos registrados."; return; }
  aviso.className = "estado-resultados";
  aviso.textContent = `${datos.paginacion.total} pago${datos.paginacion.total === 1 ? "" : "s"} encontrado${datos.paginacion.total === 1 ? "" : "s"}.`;

  const tablaDatos = crear("table");
  const cabeza = crear("tr");
  [["paciente", "Paciente"], ["servicio", "Servicio"], ["concepto", "Concepto"], ["fecha_pago", "Fecha de pago"], ["monto", "Importe (Bs)"], ["metodo_pago", "Método"], ["estado", "Estado"]].forEach(([, titulo]) => anexar(cabeza, crear("th", null, titulo)));
  const tieneAcciones = puede("pagos", "update") || puede("pagos", "delete") || puede("atenciones", "read");
  if (tieneAcciones) anexar(cabeza, crear("th", null, "Acciones"));
  anexar(tablaDatos, anexar(crear("thead"), cabeza));

  const cuerpo = crear("tbody");
  datos.items.forEach((registro) => {
    const fila = crear("tr");
    anexar(fila,
      crear("td", null, ver(registro.paciente)),
      crear("td", null, ver(registro.servicio)),
      crear("td", null, ver(registro.concepto)),
      crear("td", null, ver(registro.fecha_pago)),
      crear("td", null, moneda(registro.monto)),
      crear("td", null, ver(registro.metodo_pago)),
      crear("td", null, ver(registro.estado))
    );
    if (tieneAcciones) {
      const acciones = crear("td", { class: "acciones" });
      if (registro.id_consulta && puede("atenciones", "read")) {
        const verAtencion = crear("button", { type: "button", class: "boton-tabla" }, "Atención");
        verAtencion.addEventListener("click", () => {
          moduloActual = "atenciones";
          marcarModuloActivo("atenciones");
          abrirAtencion(registro.id_consulta, 3);
        });
        anexar(acciones, verAtencion);
      }
      if (puede("pagos", "update")) {
        const editar = crear("button", { type: "button", class: "boton-tabla" }, "Editar");
        editar.addEventListener("click", async () => {
          try {
            const resp = await api(`/pagos/${registro.id_pago}`);
            mostrarFormularioPago(resp.item || registro);
          } catch (err) {
            mensaje(aviso, err.message, "error");
          }
        });
        anexar(acciones, editar);
      }
      if (puede("pagos", "delete")) {
        const borrar = crear("button", { type: "button", class: "boton-tabla eliminar" }, "Eliminar");
        borrar.addEventListener("click", async () => {
          if (!window.confirm("¿Desea eliminar este pago? Si está vinculado a una consulta, su saldo pendiente se recalculará.")) return;
          try {
            await api(`/pagos/${registro.id_pago}`, { method: "DELETE" });
            cargarPagos(datos.pagina || 1);
          } catch (err) {
            mensaje(aviso, err.message, "error");
          }
        });
        anexar(acciones, borrar);
      }
      anexar(fila, acciones);
    }
    anexar(cuerpo, fila);
  });
  anexar(tablaDatos, cuerpo);
  anexar(tabla, tablaDatos);

  if (datos.paginacion.totalPages > 1) {
    const anterior = crear("button", { type: "button", disabled: datos.paginacion.page <= 1 }, "Anterior");
    const siguiente = crear("button", { type: "button", disabled: datos.paginacion.page >= datos.paginacion.totalPages }, "Siguiente");
    anterior.addEventListener("click", () => cargarPagos(datos.paginacion.page - 1));
    siguiente.addEventListener("click", () => cargarPagos(datos.paginacion.page + 1));
    anexar(paginacion, anterior, crear("span", null, `Página ${datos.paginacion.page} de ${datos.paginacion.totalPages}`), siguiente);
  }
}

function mostrarFormularioPago(registro) {
  const anterior = document.getElementById("formulario-registro");
  if (anterior) anterior.remove();
  const datosVista = estado("pagos");
  datosVista.editando = registro;

  const formulario = crear("form", { id: "formulario-registro", class: "formulario-registro" });
  anexar(formulario, crear("p", { class: "mensaje aviso" }, registro ? `Editando pago #${registro.id_pago} de ${ver(registro.paciente)}.` : "Registre un pago asociando al paciente y al servicio o consulta pendiente."));

  const selectPaciente = crear("select", { name: "id_paciente", required: true, disabled: Boolean(registro) });
  anexar(selectPaciente, crear("option", { value: "" }, registro ? ver(registro.paciente) : "Cargando pacientes…"));

  const selectOrigen = crear("select", { name: "origen_pago", disabled: Boolean(registro) });
  anexar(selectOrigen, crear("option", { value: "" }, "Pago directo de servicio (sin consulta/cita)"));

  const selectServicio = crear("select", { name: "id_servicio", required: true, disabled: true });
  anexar(selectServicio, crear("option", { value: "" }, "Cargando servicios…"));

  const inputConcepto = crear("input", { name: "concepto", type: "text", required: true, maxLength: 180, value: registro?.concepto || "" });
  const inputMonto = crear("input", { name: "monto", type: "number", min: "0.01", max: "99999999.99", step: "0.01", required: true, value: registro ? String(numeroMoneda(registro.monto)) : "" });
  const selectMetodo = crear("select", { name: "metodo_pago", required: true });
  anexar(selectMetodo, crear("option", { value: "" }, "Seleccione método"));
  ["Efectivo", "Transferencia", "Tarjeta", "QR", "Otro", "Sin cargo"].forEach((opcion) => {
    anexar(selectMetodo, crear("option", { value: opcion, selected: registro?.metodo_pago === opcion }, opcion));
  });
  const inputFecha = crear("input", { name: "fecha_pago", type: "date", required: true, value: valorParaInput(registro?.fecha_pago, "date") || hoyLocal() });
  const selectEstado = crear("select", { name: "estado", required: true });
  const opcionesEstado = registro ? ["Pagado", "Completado", "Pendiente", "Parcial", "Anulado"] : ["Pagado", "Completado", "Pendiente", "Parcial"];
  opcionesEstado.forEach((opcion) => {
    anexar(selectEstado, crear("option", { value: opcion, selected: (registro?.estado || "Pagado").toLowerCase() === opcion.toLowerCase() }, opcion));
  });

  const acciones = crear("div", { class: "acciones-formulario" });
  const btnGuardar = crear("button", { type: "submit" }, registro ? "Guardar cambios" : "Registrar pago");
  const btnCancelar = crear("button", { type: "button", class: "boton-secundario" }, "Cancelar");
  btnCancelar.addEventListener("click", () => { datosVista.editando = null; formulario.remove(); });
  anexar(acciones, btnGuardar, btnCancelar);
  const aviso = crear("p", { id: "mensaje-registro", class: "mensaje", role: "alert" });

  if (!registro) {
    anexar(formulario, etiquetarCampo("Paciente", selectPaciente), etiquetarCampo("Consulta o cita pendiente (opcional)", selectOrigen));
  }
  anexar(formulario,
    etiquetarCampo("Servicio", selectServicio),
    etiquetarCampo("Concepto", inputConcepto),
    etiquetarCampo("Importe (Bs)", inputMonto),
    etiquetarCampo("Método de pago", selectMetodo),
    etiquetarCampo("Fecha de pago", inputFecha),
    etiquetarCampo("Estado", selectEstado),
    acciones,
    aviso
  );

  const barra = contenido.querySelector(".barra-herramientas");
  barra.before(formulario);
  formulario.scrollIntoView({ behavior: "smooth", block: "start" });

  let serviciosLista = [];
  let pendientesActuales = { atenciones: [], citas: [] };

  (async () => {
    try {
      const peticiones = [api("/servicios?verTodo=1&limit=50")];
      if (!registro) peticiones.push(api("/pacientes?verTodo=1&limit=50"));
      const [respServ, respPac] = await Promise.all(peticiones);
      serviciosLista = normalizarLista(respServ).items;
      selectServicio.replaceChildren();
      anexar(selectServicio, crear("option", { value: "" }, "Seleccione servicio"));
      serviciosLista.forEach((s) => {
        anexar(selectServicio, crear("option", { value: s.id_servicio }, `${s.nombre_servicio} · ${moneda(s.precio)}`));
      });
      if (registro?.id_servicio) selectServicio.value = String(registro.id_servicio);
      selectServicio.disabled = Boolean(registro?.id_consulta);

      if (respPac) {
        const pacientes = normalizarLista(respPac).items;
        selectPaciente.replaceChildren();
        anexar(selectPaciente, crear("option", { value: "" }, "Seleccione paciente"));
        pacientes.forEach((p) => {
          const etiqueta = [p.paciente || textoRelacion(p, ["paciente", "nombre"]), p.ci ? `CI: ${p.ci}` : ""].filter(Boolean).join(" · ");
          anexar(selectPaciente, crear("option", { value: p.id_paciente }, etiqueta));
        });
        selectPaciente.disabled = false;
      }
    } catch (error) {
      mensaje(aviso, error.message, "error");
    }
  })();

  if (!registro) {
    selectPaciente.addEventListener("change", async () => {
      const idPac = selectPaciente.value;
      selectOrigen.replaceChildren();
      anexar(selectOrigen, crear("option", { value: "" }, "Pago directo de servicio (sin consulta/cita)"));
      pendientesActuales = { atenciones: [], citas: [] };
      selectServicio.disabled = false;
      if (!idPac) return;
      try {
        pendientesActuales = await api(`/pagos/pendientes-paciente/${encodeURIComponent(idPac)}`);
        (pendientesActuales.atenciones || []).forEach((a) => {
          anexar(selectOrigen, crear("option", { value: `consulta:${a.id_consulta}` }, `Consulta #${a.id_consulta} · ${ver(a.fecha_consulta)} · ${ver(a.servicio)} · Pendiente: ${moneda(a.pendiente)}`));
        });
        (pendientesActuales.citas || []).forEach((c) => {
          anexar(selectOrigen, crear("option", { value: `cita:${c.id_cita}` }, `Cita #${c.id_cita} · ${ver(c.fecha)} ${ver(c.hora).slice(0, 5)} · ${ver(c.servicio)} · ${moneda(c.precio)}`));
        });
      } catch (err) {
        mensaje(aviso, err.message, "error");
      }
    });

    selectOrigen.addEventListener("change", () => {
      const val = selectOrigen.value;
      if (!val) {
        selectServicio.disabled = false;
        inputMonto.min = "0.01";
        return;
      }
      const [tipo, idTexto] = val.split(":");
      if (tipo === "consulta") {
        const at = (pendientesActuales.atenciones || []).find((a) => String(a.id_consulta) === idTexto);
        if (at) {
          if (at.id_servicio) selectServicio.value = String(at.id_servicio);
          selectServicio.disabled = true;
          inputConcepto.value = `Consulta médica #${at.id_consulta}: ${at.servicio || "Atención"}`;
          inputMonto.value = String(numeroMoneda(at.pendiente));
          inputMonto.min = Number(at.total) === 0 ? "0" : "0.01";
        }
      } else if (tipo === "cita") {
        const ct = (pendientesActuales.citas || []).find((c) => String(c.id_cita) === idTexto);
        if (ct) {
          if (ct.id_servicio) selectServicio.value = String(ct.id_servicio);
          selectServicio.disabled = true;
          inputConcepto.value = `Cita médica: ${ct.servicio || "Servicio"}`;
          inputMonto.value = String(numeroMoneda(ct.precio));
          inputMonto.min = "0.01";
        }
      }
    });

    selectServicio.addEventListener("change", () => {
      const srv = serviciosLista.find((s) => String(s.id_servicio) === String(selectServicio.value));
      if (!srv) return;
      if (!selectOrigen.value) {
        inputConcepto.value = srv.nombre_servicio || "";
        inputMonto.value = String(numeroMoneda(srv.precio));
      }
    });
  }

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!formulario.reportValidity()) return;
    const montoNum = Number(inputMonto.value);
    const minPermitido = Number(inputMonto.min || "0.01");
    if (!Number.isFinite(montoNum) || montoNum < minPermitido || (minPermitido > 0 && montoNum <= 0)) {
      return mensaje(aviso, minPermitido > 0 ? "Ingrese un importe válido mayor que cero." : "Ingrese un importe válido mayor o igual a cero.", "error");
    }
    btnGuardar.disabled = true;
    try {
      if (registro) {
        await api(`/pagos/${registro.id_pago}`, {
          method: "PUT",
          body: JSON.stringify({
            id_servicio: selectServicio.value || undefined,
            concepto: inputConcepto.value.trim(),
            monto: montoNum,
            metodo_pago: selectMetodo.value,
            fecha_pago: inputFecha.value,
            estado: selectEstado.value
          })
        });
      } else {
        const cuerpo = {
          id_paciente: selectPaciente.value,
          id_servicio: selectServicio.value,
          concepto: inputConcepto.value.trim(),
          monto: montoNum,
          metodo_pago: selectMetodo.value,
          fecha_pago: inputFecha.value,
          estado: selectEstado.value
        };
        if (selectOrigen.value.startsWith("consulta:")) cuerpo.id_consulta = selectOrigen.value.split(":")[1];
        else if (selectOrigen.value.startsWith("cita:")) cuerpo.id_cita = selectOrigen.value.split(":")[1];
        await api("/pagos", { method: "POST", body: JSON.stringify(cuerpo) });
      }
      datosVista.editando = null;
      formulario.remove();
      datosVista.todo = true;
      datosVista.q = "";
      cargarPagos(1);
    } catch (error) {
      mensaje(aviso, error.message, "error");
    } finally {
      btnGuardar.disabled = false;
    }
  });
}

// El módulo Reportes se implementa en vistas/reportes.js

document.getElementById("formulario-acceso").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const formulario = evento.currentTarget;
  const nombre_usuario = formulario.elements.nombre_usuario.value.trim();
  const contrasena = formulario.elements.contrasena.value;
  const aviso = document.getElementById("mensaje-acceso");
  if (!nombre_usuario || !contrasena) return mensaje(aviso, "Ingrese su usuario y contraseña.", "error");
  try {
    const respuesta = await api("/auth/login", { method: "POST", body: JSON.stringify({ nombre_usuario, contrasena }) });
    if (!respuesta.token || !respuesta.usuario) throw new Error("El servidor no devolvió una sesión válida.");
    sessionStorage.setItem(CLAVE_TOKEN, respuesta.token);
    mostrarAplicacion(respuesta.usuario);
  } catch (error) { mensaje(aviso, error.message, "error"); }
});

document.getElementById("btn-salir").addEventListener("click", async () => {
  try { await api("/auth/logout", { method: "POST" }); } catch (_) { /* Limpieza local aun si la red falla. */ }
  mostrarVistaPublica(false);
});

window.addEventListener("hashchange", () => {
  if (!usuarioActual) {
    if (window.location.hash && window.location.hash.startsWith("#panel/")) {
      mostrarVistaPublica(false);
    }
    return;
  }
  const match = /^#panel\/([a-z0-9-]+)$/i.exec(window.location.hash || "");
  if (match && match[1] !== moduloActual) {
    mostrarModulo(match[1]);
  }
});

botonMenu.addEventListener("click", () => {
  const abierto = menu.classList.toggle("abierto");
  botonMenu.setAttribute("aria-expanded", String(abierto));
});

(async function restaurarSesion() {
  if (!token()) return mostrarVistaPublica(false);
  try { const respuesta = await api("/auth/me"); mostrarAplicacion(respuesta.usuario || respuesta); }
  catch (_) { mostrarVistaPublica(false); }
})();
