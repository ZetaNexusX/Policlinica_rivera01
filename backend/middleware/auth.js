const {
  verificarTokenSesion,
  obtenerSesionActiva,
  obtenerUsuarioConPermisos,
  tienePermiso
} = require("../services/securityService");

function extraerToken(req) {
  const encabezado = req.get("authorization");
  if (!encabezado) {
    return null;
  }

  const [tipo, token, ...resto] = encabezado.trim().split(/\s+/);
  if (tipo?.toLowerCase() !== "bearer" || !token || resto.length) {
    return null;
  }

  return token;
}

async function autenticar(req, res, next) {
  try {
    const token = extraerToken(req);
    const carga = verificarTokenSesion(token);

    if (!carga) {
      return res.status(401).json({ mensaje: "Debe iniciar sesión para continuar." });
    }

    const sesion = await obtenerSesionActiva(carga.sid, carga.sub);
    if (!sesion) {
      return res.status(401).json({ mensaje: "La sesión ya no es válida. Inicie sesión nuevamente." });
    }

    const usuario = await obtenerUsuarioConPermisos(carga.sub);
    if (!usuario || !usuario.activo) {
      return res.status(401).json({ mensaje: "La sesión ya no es válida. Inicie sesión nuevamente." });
    }

    req.usuario = usuario;
    req.sesion = { id_sesion: carga.sid, token };
    return next();
  } catch (error) {
    return next(error);
  }
}

function autorizar(permiso) {
  return (req, res, next) => {
    if (!tienePermiso(req.usuario, permiso)) {
      return res.status(403).json({
        mensaje: "No tiene permisos para realizar esta operación."
      });
    }

    return next();
  };
}

function autorizarAlguno(permisos) {
  return (req, res, next) => {
    if (!permisos.some((permiso) => tienePermiso(req.usuario, permiso))) {
      return res.status(403).json({
        mensaje: "No tiene permisos para realizar esta operación."
      });
    }

    return next();
  };
}

module.exports = {
  autenticar,
  autorizar,
  autorizarAlguno,
  extraerToken
};
