const {
  verificarContrasena,
  obtenerUsuarioParaInicio,
  obtenerUsuarioConPermisos,
  crearSesion,
  revocarSesion
} = require("../services/securityService");

const intentos = new Map();
const MAXIMO_INTENTOS = 6;
const VENTANA_INTENTOS_MS = 15 * 60 * 1000;

function claveIntento(req, nombreUsuario) {
  return `${req.ip || "sin-ip"}:${String(nombreUsuario || "").toLowerCase()}`;
}

function registrarFallo(clave) {
  const ahora = Date.now();
  const actual = intentos.get(clave);
  if (!actual || actual.hasta <= ahora) {
    intentos.set(clave, { cantidad: 1, hasta: ahora + VENTANA_INTENTOS_MS });
    return;
  }
  actual.cantidad += 1;
}

function estaBloqueado(clave) {
  const actual = intentos.get(clave);
  if (!actual) return false;
  if (actual.hasta <= Date.now()) {
    intentos.delete(clave);
    return false;
  }
  return actual.cantidad >= MAXIMO_INTENTOS;
}

function limpiarIntentos(clave) {
  intentos.delete(clave);
}

function credencialesValidas(cuerpo) {
  return cuerpo && !Array.isArray(cuerpo) && typeof cuerpo === "object" &&
    typeof cuerpo.nombre_usuario === "string" &&
    typeof cuerpo.contrasena === "string" &&
    cuerpo.nombre_usuario.trim().length >= 1 &&
    cuerpo.nombre_usuario.trim().length <= 80 &&
    cuerpo.contrasena.length >= 1 && cuerpo.contrasena.length <= 200;
}

async function iniciarSesion(req, res, next) {
  try {
    if (!credencialesValidas(req.body)) {
      return res.status(400).json({ mensaje: "Ingrese un usuario y una contraseña válidos." });
    }
    const nombreUsuario = req.body.nombre_usuario.trim();
    const clave = claveIntento(req, nombreUsuario);
    if (estaBloqueado(clave)) {
      return res.status(429).json({ mensaje: "Demasiados intentos. Espere unos minutos antes de volver a intentar." });
    }
    const registro = await obtenerUsuarioParaInicio(nombreUsuario);
    const valido = registro && registro.activo && await verificarContrasena(req.body.contrasena, registro.password_hash);
    if (!valido) {
      registrarFallo(clave);
      return res.status(401).json({ mensaje: "Usuario o contraseña incorrectos, o cuenta desactivada." });
    }
    limpiarIntentos(clave);
    const usuario = await obtenerUsuarioConPermisos(registro.id_usuario);
    const sesion = await crearSesion(registro.id_usuario);
    return res.json({
      mensaje: "Inicio de sesión correcto.",
      token: sesion.token,
      expira_en: sesion.expira_en,
      usuario
    });
  } catch (error) {
    return next(error);
  }
}

function perfil(req, res) {
  return res.json({ usuario: req.usuario });
}

async function cerrarSesion(req, res, next) {
  try {
    await revocarSesion(req.sesion.id_sesion);
    return res.json({ mensaje: "Sesión cerrada correctamente." });
  } catch (error) {
    return next(error);
  }
}

module.exports = { iniciarSesion, perfil, cerrarSesion };
