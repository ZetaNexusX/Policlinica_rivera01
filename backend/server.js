const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const express = require("express");
const rutasClinica = require("./routes/clinicaRoutes");
const { inicializarSeguridad } = require("./services/securityService");
const { inicializarDatosClinicos } = require("./services/clinicalMigrationService");

const app = express();
const puerto = Number(process.env.PORT || 3000);

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));
app.use((req, res, next) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
  );
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});

// El cliente estático debe servirse antes del router, porque el router protege
// todas las rutas de la API posteriores al inicio de sesión.
app.get("/vendor/chart.umd.min.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "../node_modules/chart.js/dist/chart.umd.min.js"));
});
app.use(express.static(path.join(__dirname, "../vistas")));
app.use(rutasClinica);

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ mensaje: "El JSON enviado no es válido." });
  }

  if (error.status) {
    return res.status(error.status).json({ mensaje: error.message });
  }

  console.error("Error en la aplicación:", error.message);

  if (error.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ mensaje: "Ya existe un registro con ese dato único." });
  }

  if (error.code === "ER_NO_REFERENCED_ROW_2") {
    return res.status(400).json({
      mensaje: "Uno de los datos relacionados no existe en la base de datos."
    });
  }

  if (error.code === "ER_ROW_IS_REFERENCED_2") {
    return res.status(409).json({
      mensaje: "No se puede eliminar el registro porque tiene información clínica relacionada."
    });
  }

  res.status(500).json({
    mensaje: "No se pudo completar la operación. Revise los datos e inténtelo nuevamente."
  });
});

async function iniciarServidor() {
  await inicializarSeguridad();
  await inicializarDatosClinicos();
  const servidor = app.listen(puerto, () => {
    console.log(`Servidor iniciado en http://localhost:${puerto}`);
  });
  servidor.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`El puerto ${puerto} ya está en uso. Libere el puerto o configure otro valor en PORT.`);
    } else {
      console.error("Error al iniciar el servidor HTTP:", error.message);
    }
    process.exitCode = 1;
  });
}

iniciarServidor().catch((error) => {
  console.error("No se pudo iniciar la aplicación:", error.message);
  process.exitCode = 1;
});
