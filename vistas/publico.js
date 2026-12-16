"use strict";

(function () {
  const DIAS_ORDEN = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

  let datosPublicos = null;
  let especialidadSeleccionadaId = null;

  function el(tag, attrs, ...hijos) {
    const nodo = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (v === undefined || v === null || v === false) return;
        if (k === "class") nodo.className = v;
        else if (k === "text") nodo.textContent = v;
        else if (k in nodo && k !== "list") nodo[k] = v;
        else nodo.setAttribute(k, String(v));
      });
    }
    hijos.flat().forEach((h) => {
      if (h !== null && h !== undefined && h !== false) nodo.append(h);
    });
    return nodo;
  }

  function svgEspecialidad(nombre) {
    const n = String(nombre || "").toLowerCase();
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("fill", "currentColor");

    if (n.includes("odont")) {
      path.setAttribute("d", "M7 2c-2.2 0-4 2-4 4.8 0 2.6 1.2 4.8 2 7.8.6 2.2 1 5.4 2.4 5.4 1.1 0 1.6-2 2.4-4 .5-1.2 1.2-2 2.2-2s1.7.8 2.2 2c.8 2 1.3 4 2.4 4 1.4 0 1.8-3.2 2.4-5.4.8-3 2-5.2 2-7.8C21 4 19.2 2 17 2c-1.7 0-3.1.9-5 .9S8.7 2 7 2z");
    } else if (n.includes("pediatr")) {
      path.setAttribute("d", "M12 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm-6 10c0-1.1.9-2 2-2h8a2 2 0 0 1 2 2v5h-2v5h-3v-5h-2v5H8v-5H6v-5z");
    } else if (n.includes("fisioter")) {
      path.setAttribute("d", "M13.5 5.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9.8 8.9 7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3A7.3 7.3 0 0 0 19 13v-2a5.2 5.2 0 0 1-4.3-2.4l-1-1.6a2 2 0 0 0-1.7-1c-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7z");
    } else if (n.includes("suero")) {
      path.setAttribute("d", "M10 2h4v2h1a2 2 0 0 1 2 2v7a3 3 0 0 1-3 3h-1v3a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-3H9a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2h1V2zm-1 6v5a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1V8H9z");
    } else if (n.includes("manicur") || n.includes("estét") || n.includes("estet")) {
      path.setAttribute("d", "M12 2l2.2 5.4L20 9.6l-5.8 2.2L12 17.2l-2.2-5.4L4 9.6l5.8-2.2L12 2zm6 13 1.1 2.7 2.7 1.1-2.7 1.1L18 22.6l-1.1-2.7-2.7-1.1 2.7-1.1L18 15z");
    } else {
      path.setAttribute("d", "M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-2 11h-3v3h-4v-3H7v-4h3V7h4v3h3v4z");
    }
    svg.append(path);
    return svg;
  }

  function formatearListaDias(diasIndices) {
    const unicos = [...new Set(diasIndices)].sort((a, b) => a - b);
    if (!unicos.length) return "";
    const rangos = [];
    let inicio = unicos[0];
    let fin = unicos[0];
    for (let i = 1; i < unicos.length; i += 1) {
      if (unicos[i] === fin + 1) {
        fin = unicos[i];
      } else {
        rangos.push([inicio, fin]);
        inicio = unicos[i];
        fin = unicos[i];
      }
    }
    rangos.push([inicio, fin]);
    return rangos
      .map(([a, b]) => {
        const nomA = DIAS_ORDEN[a - 1] || "";
        const nomB = DIAS_ORDEN[b - 1] || "";
        if (a === b) return nomA;
        if (b === a + 1) return `${nomA} y ${nomB.toLowerCase()}`;
        return `${nomA} a ${nomB.toLowerCase()}`;
      })
      .join(", ");
  }

  function agruparHorariosPorSucursal(horarios) {
    const porSucursal = new Map();
    horarios.forEach((h) => {
      const suc = h.sucursal || "Cochabamba - Central";
      if (!porSucursal.has(suc)) porSucursal.set(suc, []);
      porSucursal.get(suc).push(h);
    });

    const resultado = [];
    porSucursal.forEach((bloquesSuc, sucursal) => {
      const porDia = new Map();
      bloquesSuc.forEach((b) => {
        if (!porDia.has(b.dia_semana)) porDia.set(b.dia_semana, []);
        porDia.get(b.dia_semana).push(`${b.hora_inicio} a ${b.hora_fin}`);
      });

      const porPatronHoras = new Map();
      [...porDia.keys()].sort((a, b) => a - b).forEach((dia) => {
        const firma = porDia.get(dia).join(" · ");
        if (!porPatronHoras.has(firma)) porPatronHoras.set(firma, []);
        porPatronHoras.get(firma).push(dia);
      });

      const grupos = [];
      porPatronHoras.forEach((dias, horasTexto) => {
        grupos.push({
          diasTexto: formatearListaDias(dias),
          horasTexto,
          primerDia: Math.min(...dias)
        });
      });
      grupos.sort((a, b) => a.primerDia - b.primerDia);

      const duraciones = [...new Set(bloquesSuc.map((b) => Number(b.duracion_minutos || 30)))];
      resultado.push({
        sucursal,
        grupos,
        duracionTexto: duraciones.length === 1 ? `Turnos de ${duraciones[0]} min` : "Turnos programados"
      });
    });

    return resultado;
  }

  function renderizarContactoItem(titulo, valor, tipo) {
    const cont = el("div", { class: "pub-contacto-item" }, el("strong", { text: titulo }));
    if (!valor) {
      cont.append(el("span", { class: "pub-dato-pendiente", text: "Pendiente de configuración administrativa" }));
      return cont;
    }
    if (tipo === "email") {
      cont.append(el("a", { href: `mailto:${valor}`, text: valor }));
    } else if (tipo === "whatsapp") {
      const limpio = valor.replace(/[^\d]/g, "");
      if (limpio.length >= 7) {
        cont.append(el("a", { href: `https://wa.me/${limpio}`, target: "_blank", rel: "noopener noreferrer", text: valor }));
      } else {
        cont.append(el("span", { text: valor }));
      }
    } else if (tipo === "tel") {
      const limpio = valor.replace(/[^\d+]/g, "");
      cont.append(limpio ? el("a", { href: `tel:${limpio}`, text: valor }) : el("span", { text: valor }));
    } else {
      cont.append(el("span", { text: valor }));
    }
    return cont;
  }

  function renderizarCabeceraYPortada(inst) {
    const nombre = inst.nombre_institucion || "Policlínica Rivera";
    const subtitulo = inst.subtitulo || "Centro Médico Integral - Cochabamba";

    const hNombre = document.getElementById("pub-header-nombre");
    const hSub = document.getElementById("pub-header-sub");
    const heroTit = document.getElementById("pub-hero-titulo");
    const heroSub = document.getElementById("pub-hero-subtitulo");
    const heroDesc = document.getElementById("pub-hero-desc");
    const heroImg = document.getElementById("pub-hero-img");

    if (hNombre) hNombre.textContent = nombre.toUpperCase();
    if (hSub) hSub.textContent = subtitulo;
    if (heroTit) heroTit.textContent = nombre.toUpperCase();
    if (heroSub) heroSub.textContent = subtitulo;
    if (heroDesc && inst.descripcion_portada) heroDesc.textContent = inst.descripcion_portada;
    if (heroImg && inst.imagen_portada) {
      heroImg.src = inst.imagen_portada;
      heroImg.onerror = () => {
        if (!heroImg.dataset.fallback) {
          heroImg.dataset.fallback = "1";
          heroImg.src = "/assets/portada-clinica.jpg";
        }
      };
    }

    const sobreEl = document.getElementById("pub-sobre-texto");
    const misionEl = document.getElementById("pub-mision-texto");
    const enfoqueEl = document.getElementById("pub-enfoque-texto");
    if (sobreEl) sobreEl.textContent = inst.sobre_nosotros || "";
    if (misionEl) misionEl.textContent = inst.mision || "";
    if (enfoqueEl) enfoqueEl.textContent = inst.enfoque_institucional || "";
  }

  function renderizarTarjetasResumen(datos) {
    const contEsp = document.getElementById("pub-resumen-especialidades");
    if (contEsp) {
      contEsp.replaceChildren();
      if (!datos.especialidades.length) {
        contEsp.append(el("p", { class: "pub-dato-pendiente", text: "No hay especialidades activas registradas." }));
      } else {
        datos.especialidades.forEach((esp) => {
          const serviciosTxt = esp.servicios.length
            ? esp.servicios.slice(0, 3).map((s) => s.nombre_servicio).join(" · ")
            : (esp.descripcion || "Atención especializada");
          contEsp.append(
            el(
              "div",
              { class: "pub-resumen-esp-item" },
              el("strong", { text: esp.nombre }),
              el("span", { text: serviciosTxt })
            )
          );
        });
      }
    }

    const contContacto = document.getElementById("pub-resumen-contacto");
    if (contContacto) {
      contContacto.replaceChildren();
      const inst = datos.institucion || {};
      const sucursales = datos.sucursales || [];

      if (sucursales.length) {
        const bloqueDir = el("div", { class: "pub-contacto-item" }, el("strong", { text: sucursales.length > 1 ? "Sucursales y direcciones" : "Dirección" }));
        sucursales.forEach((s) => {
          const dir = s.direccion ? `${s.nombre}: ${s.direccion}` : s.nombre;
          bloqueDir.append(el("span", { text: dir }));
        });
        contContacto.append(bloqueDir);
      } else {
        contContacto.append(renderizarContactoItem("Dirección", null));
      }

      const telSucursal = sucursales.map((s) => s.telefono).filter(Boolean).join(" / ");
      contContacto.append(
        renderizarContactoItem("Teléfono", inst.telefono || telSucursal || null, "tel"),
        renderizarContactoItem("WhatsApp", inst.whatsapp, "whatsapp"),
        renderizarContactoItem("Correo electrónico", inst.correo, "email"),
        renderizarContactoItem("Horarios generales", inst.horario_general_efectivo || inst.horario_general)
      );

      const redes = [];
      if (inst.facebook) redes.push(`Facebook: ${inst.facebook}`);
      if (inst.instagram) redes.push(`Instagram: ${inst.instagram}`);
      contContacto.append(
        renderizarContactoItem("Redes sociales", redes.length ? redes.join(" · ") : null)
      );
    }
  }

  function renderizarDetalleEspecialidad(esp) {
    const panel = document.getElementById("pub-detalle-especialidad");
    if (!panel) return;
    if (!esp) {
      panel.hidden = true;
      panel.replaceChildren();
      return;
    }

    const profsEsp = (datosPublicos?.profesionales || []).filter((pr) =>
      pr.especialidades.some((pe) => Number(pe.id_especialidad) === Number(esp.id_especialidad))
    );

    const btnCerrar = el("button", { type: "button", class: "pub-btn-cerrar-detalle", text: "Cerrar detalle" });
    btnCerrar.addEventListener("click", () => {
      especialidadSeleccionadaId = null;
      renderizarEspecialidades(datosPublicos.especialidades);
      renderizarDetalleEspecialidad(null);
    });

    const colServicios = el(
      "div",
      null,
      el("p", { class: "pub-esp-subtitulo", text: "Servicios habilitados" }),
      esp.servicios.length
        ? el(
            "ul",
            { class: "pub-esp-servicios" },
            esp.servicios.map((s) =>
              el("li", { text: s.descripcion ? `${s.nombre_servicio} — ${s.descripcion}` : s.nombre_servicio })
            )
          )
        : el("p", { class: "pub-dato-pendiente", text: "Sin servicios públicos registrados en esta especialidad." })
    );

    const colProfs = el("div", null, el("p", { class: "pub-esp-subtitulo", text: "Profesionales y horarios" }));
    if (!profsEsp.length) {
      colProfs.append(el("p", { class: "pub-dato-pendiente", text: "Actualmente no hay profesionales activos asignados a esta especialidad." }));
    } else {
      const lista = el("div", { class: "pub-resumen-esp-lista" });
      profsEsp.forEach((pr) => {
        const gruposSuc = agruparHorariosPorSucursal(pr.horarios || []);
        const resumenHor = gruposSuc.length
          ? gruposSuc
              .map((g) => `${g.sucursal}: ${g.grupos.map((x) => `${x.diasTexto} (${x.horasTexto})`).join("; ")}`)
              .join(" | ")
          : "Sin horario publicado";
        lista.append(
          el(
            "div",
            { class: "pub-resumen-esp-item" },
            el("strong", { text: `${pr.nombre_completo} · ${pr.cargo}` }),
            el("span", { text: resumenHor })
          )
        );
      });
      colProfs.append(lista);
    }

    const btnIrHorarios = el("a", {
      href: "#horarios",
      class: "pub-btn-esp",
      text: `Filtrar horarios de ${esp.nombre}`
    });
    btnIrHorarios.addEventListener("click", () => {
      const selEsp = document.getElementById("pub-filtro-especialidad");
      if (selEsp) {
        selEsp.value = String(esp.id_especialidad);
        aplicarFiltrosHorarios();
      }
    });

    panel.replaceChildren(
      el(
        "div",
        { class: "pub-detalle-cabecera" },
        el("div", null, el("h3", { text: esp.nombre }), el("p", { class: "pub-esp-desc", text: esp.descripcion || "" })),
        btnCerrar
      ),
      el("div", { class: "pub-detalle-grid" }, colServicios, colProfs),
      el("div", { class: "pub-esp-acciones" }, btnIrHorarios)
    );
    panel.hidden = false;
  }

  function renderizarEspecialidades(especialidades) {
    const grid = document.getElementById("pub-grid-especialidades");
    if (!grid) return;
    grid.replaceChildren();

    if (!especialidades.length) {
      grid.append(el("p", { class: "pub-cargando", text: "No hay especialidades activas registradas." }));
      return;
    }

    especialidades.forEach((esp) => {
      const card = el("article", {
        class: `pub-esp-card ${Number(especialidadSeleccionadaId) === Number(esp.id_especialidad) ? "activa" : ""}`
      });

      const top = el(
        "div",
        { class: "pub-esp-top" },
        el("div", { class: "pub-esp-icono" }, svgEspecialidad(esp.nombre)),
        el("div", null, el("h3", { text: esp.nombre }))
      );

      const desc = el("p", {
        class: "pub-esp-desc",
        text: esp.descripcion || "Atención profesional especializada en Policlínica Rivera."
      });

      const bloqueServicios = el("div", null, el("p", { class: "pub-esp-subtitulo", text: "Servicios principales" }));
      if (esp.servicios.length) {
        bloqueServicios.append(
          el(
            "ul",
            { class: "pub-esp-servicios" },
            esp.servicios.slice(0, 4).map((s) => el("li", { text: s.nombre_servicio }))
          )
        );
      } else {
        bloqueServicios.append(el("p", { class: "pub-dato-pendiente", text: "Consulte disponibilidad en recepción." }));
      }

      const bloqueProfs = el("div", null, el("p", { class: "pub-esp-subtitulo", text: "Profesionales disponibles" }));
      const pills = el("div", { class: "pub-esp-profs" });
      if (esp.profesionales.length) {
        esp.profesionales.forEach((p) => {
          pills.append(el("span", { class: "pub-pill-prof", text: p.nombre_completo }));
        });
      } else {
        pills.append(el("span", { class: "pub-pill-prof pub-pill-suave", text: "Horarios en programación" }));
      }
      bloqueProfs.append(pills);

      const btnVer = el("button", {
        type: "button",
        class: "pub-btn-esp",
        text: Number(especialidadSeleccionadaId) === Number(esp.id_especialidad)
          ? "Ocultar detalle"
          : "Consultar profesionales y horarios"
      });
      btnVer.addEventListener("click", () => {
        if (Number(especialidadSeleccionadaId) === Number(esp.id_especialidad)) {
          especialidadSeleccionadaId = null;
          renderizarEspecialidades(datosPublicos.especialidades);
          renderizarDetalleEspecialidad(null);
        } else {
          especialidadSeleccionadaId = esp.id_especialidad;
          renderizarEspecialidades(datosPublicos.especialidades);
          renderizarDetalleEspecialidad(esp);
          document.getElementById("pub-detalle-especialidad")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });

      card.append(top, desc, bloqueServicios, bloqueProfs, el("div", { class: "pub-esp-acciones" }, btnVer));
      grid.append(card);
    });
  }

  function poblarFiltrosHorarios(datos) {
    const selSuc = document.getElementById("pub-filtro-sucursal");
    const selEsp = document.getElementById("pub-filtro-especialidad");
    if (!selSuc || !selEsp) return;

    const sucSet = new Set((datos.sucursales || []).map((s) => s.nombre));
    (datos.profesionales || []).forEach((pr) => {
      (pr.horarios || []).forEach((h) => {
        if (h.sucursal) sucSet.add(h.sucursal);
      });
    });

    const valSucActual = selSuc.value;
    selSuc.replaceChildren(el("option", { value: "", text: "Todas las sucursales" }));
    [...sucSet].sort().forEach((suc) => {
      selSuc.append(el("option", { value: suc, text: suc }));
    });
    if ([...sucSet].includes(valSucActual)) selSuc.value = valSucActual;

    const valEspActual = selEsp.value;
    selEsp.replaceChildren(el("option", { value: "", text: "Todas las especialidades" }));
    (datos.especialidades || []).forEach((esp) => {
      selEsp.append(el("option", { value: String(esp.id_especialidad), text: esp.nombre }));
    });
    if (valEspActual) selEsp.value = valEspActual;
  }

  function aplicarFiltrosHorarios() {
    if (!datosPublicos) return;
    const selSuc = document.getElementById("pub-filtro-sucursal")?.value || "";
    const selEsp = document.getElementById("pub-filtro-especialidad")?.value || "";
    const q = (document.getElementById("pub-filtro-busqueda")?.value || "").trim().toLowerCase();

    const filtrados = (datosPublicos.profesionales || []).filter((pr) => {
      if (selEsp && !pr.especialidades.some((pe) => String(pe.id_especialidad) === selEsp)) return false;
      if (q && !`${pr.nombre_completo} ${pr.especialidad} ${pr.cargo}`.toLowerCase().includes(q)) return false;
      const bloques = pr.horarios || [];
      if (selSuc && !bloques.some((h) => h.sucursal === selSuc)) return false;
      return bloques.length > 0;
    });

    renderizarTarjetasHorarios(filtrados, selSuc);
  }

  function renderizarTarjetasHorarios(profesionales, filtroSucursal) {
    const grid = document.getElementById("pub-grid-horarios");
    const estado = document.getElementById("pub-horarios-estado");
    if (!grid || !estado) return;
    grid.replaceChildren();

    if (!profesionales.length) {
      estado.textContent = "No se encontraron horarios activos para los filtros seleccionados.";
      return;
    }

    estado.textContent = `Mostrando ${profesionales.length} profesional${profesionales.length === 1 ? "" : "es"} con horario activo.`;

    profesionales.forEach((pr) => {
      const bloquesVisibles = filtroSucursal
        ? (pr.horarios || []).filter((h) => h.sucursal === filtroSucursal)
        : (pr.horarios || []);

      const gruposSucursal = agruparHorariosPorSucursal(bloquesVisibles);

      const card = el("article", { class: "pub-horario-card" });
      card.append(
        el(
          "div",
          { class: "pub-horario-cabecera" },
          el(
            "div",
            null,
            el("h3", { text: pr.nombre_completo }),
            el("p", { class: "pub-horario-cargo", text: pr.cargo || pr.especialidad })
          ),
          el("span", { class: "pub-badge-esp", text: pr.especialidad })
        )
      );

      gruposSucursal.forEach((sucGrupo) => {
        const ul = el("ul", { class: "pub-bloques-lista" });
        sucGrupo.grupos.forEach((g) => {
          ul.append(
            el(
              "li",
              null,
              el("span", { class: "pub-bloque-dias", text: g.diasTexto }),
              el("span", { class: "pub-bloque-horas", text: g.horasTexto })
            )
          );
        });
        card.append(
          el(
            "div",
            { class: "pub-sucursal-bloque" },
            el(
              "div",
              { class: "pub-sucursal-titulo" },
              el("span", { text: `Sucursal: ${sucGrupo.sucursal}` }),
              el("span", { text: sucGrupo.duracionTexto })
            ),
            ul
          )
        );
      });

      const turnosHoy = pr.turnos_hoy || {};
      const hayTurnos = Number(turnosHoy.disponibles || 0) > 0;
      const textoTurnos = turnosHoy.total > 0
        ? (hayTurnos
            ? `${turnosHoy.disponibles} turno${turnosHoy.disponibles === 1 ? "" : "s"} libre${turnosHoy.disponibles === 1 ? "" : "s"} hoy`
            : "Sin turnos libres restantes hoy")
        : `Sin atención hoy (${turnosHoy.dia_nombre || ""})`;

      const detalleHorasHoy = hayTurnos && Array.isArray(turnosHoy.horarios_disponibles) && turnosHoy.horarios_disponibles.length
        ? `Hoy (${turnosHoy.dia_nombre}): ${turnosHoy.horarios_disponibles.slice(0, 4).join(", ")}${turnosHoy.horarios_disponibles.length > 4 ? "…" : ""}`
        : `Atención según agenda ${pr.sucursales?.join(", ") || ""}`;

      card.append(
        el(
          "div",
          { class: "pub-turnos-hoy" },
          el("span", { text: detalleHorasHoy }),
          el("span", { class: `pub-turnos-badge ${hayTurnos ? "hay" : "sin"}`, text: textoTurnos })
        )
      );

      grid.append(card);
    });
  }

  function renderizarSeccionContacto(datos) {
    const grid = document.getElementById("pub-grid-contacto");
    if (!grid) return;
    grid.replaceChildren();

    const sucursales = datos.sucursales || [];
    const inst = datos.institucion || {};

    sucursales.forEach((s) => {
      grid.append(
        el(
          "article",
          { class: "pub-contacto-card" },
          el("h3", { text: s.nombre }),
          renderizarContactoItem("Dirección", s.direccion || "Dirección por definir"),
          renderizarContactoItem("Teléfono de sucursal", s.telefono || inst.telefono || null, "tel"),
          renderizarContactoItem("Horario de atención", inst.horario_general_efectivo || inst.horario_general)
        )
      );
    });

    const redesItems = [];
    if (inst.facebook) redesItems.push(`Facebook: ${inst.facebook}`);
    if (inst.instagram) redesItems.push(`Instagram: ${inst.instagram}`);

    grid.append(
      el(
        "article",
        { class: "pub-contacto-card" },
        el("h3", { text: "Canales de atención y redes" }),
        renderizarContactoItem("Teléfono central", inst.telefono, "tel"),
        renderizarContactoItem("WhatsApp", inst.whatsapp, "whatsapp"),
        renderizarContactoItem("Correo electrónico", inst.correo, "email"),
        renderizarContactoItem("Redes sociales", redesItems.length ? redesItems.join(" · ") : null)
      )
    );
  }

  function renderizarFooter(datos) {
    const inst = datos.institucion || {};
    const sucursales = datos.sucursales || [];
    const nombre = inst.nombre_institucion || "Policlínica Rivera";

    const fNombre = document.getElementById("pub-footer-nombre");
    const fDesc = document.getElementById("pub-footer-desc");
    const fDirs = document.getElementById("pub-footer-direcciones");
    const fCont = document.getElementById("pub-footer-contacto");
    const anio = document.getElementById("pub-anio");

    if (fNombre) fNombre.textContent = nombre;
    if (fDesc && inst.descripcion_portada) fDesc.textContent = inst.descripcion_portada;
    if (anio) anio.textContent = String(new Date().getFullYear());

    if (fDirs) {
      fDirs.replaceChildren();
      if (sucursales.length) {
        const ul = el("ul");
        sucursales.forEach((s) => {
          ul.append(el("li", { text: s.direccion ? `${s.nombre}: ${s.direccion}` : s.nombre }));
        });
        fDirs.append(ul);
      } else {
        fDirs.append(el("p", { text: "Cochabamba, Bolivia" }));
      }
    }

    if (fCont) {
      fCont.replaceChildren();
      const ul = el("ul");
      if (inst.telefono) ul.append(el("li", { text: `Teléfono: ${inst.telefono}` }));
      if (inst.whatsapp) ul.append(el("li", { text: `WhatsApp: ${inst.whatsapp}` }));
      if (inst.correo) ul.append(el("li", { text: `Correo: ${inst.correo}` }));
      if (inst.facebook) ul.append(el("li", { text: `Facebook: ${inst.facebook}` }));
      if (inst.instagram) ul.append(el("li", { text: `Instagram: ${inst.instagram}` }));
      ul.append(el("li", { text: `Horarios: ${inst.horario_general_efectivo || inst.horario_general || "Según agenda profesional"}` }));
      fCont.append(ul);
    }
  }

  async function cargarVistaPublica() {
    try {
      const resp = await fetch("/publico/inicio", { credentials: "same-origin" });
      if (!resp.ok) throw new Error("No se pudo cargar la información institucional.");
      datosPublicos = await resp.json();
      renderizarCabeceraYPortada(datosPublicos.institucion || {});
      renderizarTarjetasResumen(datosPublicos);
      renderizarEspecialidades(datosPublicos.especialidades || []);
      poblarFiltrosHorarios(datosPublicos);
      aplicarFiltrosHorarios();
      renderizarSeccionContacto(datosPublicos);
      renderizarFooter(datosPublicos);
    } catch (error) {
      const estado = document.getElementById("pub-horarios-estado");
      if (estado) estado.textContent = error.message || "No se pudo consultar la información institucional.";
    }
  }

  function abrirModalLogin(mensajeTexto) {
    const modal = document.getElementById("vista-login");
    const aviso = document.getElementById("mensaje-acceso");
    const inputPass = document.getElementById("contrasena");
    const inputUser = document.getElementById("nombre-usuario");
    const btnVer = document.getElementById("btn-ver-contrasena");
    if (!modal) return;
    modal.hidden = false;
    if (aviso) {
      aviso.textContent = mensajeTexto || "";
      aviso.className = `mensaje ${mensajeTexto ? "error" : ""}`.trim();
    }
    if (inputPass) {
      inputPass.value = "";
      inputPass.type = "password";
    }
    if (btnVer) {
      btnVer.textContent = "Mostrar";
      btnVer.setAttribute("aria-pressed", "false");
    }
    if (inputUser) inputUser.focus();
  }

  function cerrarModalLogin() {
    const modal = document.getElementById("vista-login");
    const aviso = document.getElementById("mensaje-acceso");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (aviso) {
      aviso.textContent = "";
      aviso.className = "mensaje";
    }
    document.getElementById("btn-abrir-login")?.focus();
  }

  function inicializarEventosPublicos() {
    const anio = document.getElementById("pub-anio");
    if (anio) anio.textContent = String(new Date().getFullYear());

    document.getElementById("btn-abrir-login")?.addEventListener("click", () => abrirModalLogin());
    document.getElementById("btn-cerrar-login")?.addEventListener("click", cerrarModalLogin);
    document.querySelectorAll("[data-cerrar-login]").forEach((elCerrar) => {
      elCerrar.addEventListener("click", cerrarModalLogin);
    });

    document.addEventListener("keydown", (e) => {
      const modal = document.getElementById("vista-login");
      if (e.key === "Escape" && modal && !modal.hidden) {
        cerrarModalLogin();
      }
    });

    const btnVerPass = document.getElementById("btn-ver-contrasena");
    const inputPass = document.getElementById("contrasena");
    if (btnVerPass && inputPass) {
      btnVerPass.addEventListener("click", () => {
        const visible = inputPass.type === "text";
        inputPass.type = visible ? "password" : "text";
        btnVerPass.textContent = visible ? "Mostrar" : "Ocultar";
        btnVerPass.setAttribute("aria-pressed", String(!visible));
      });
    }

    const btnMenuMovil = document.getElementById("btn-menu-publico");
    const navMovil = document.getElementById("pub-nav-movil");
    if (btnMenuMovil && navMovil) {
      btnMenuMovil.addEventListener("click", () => {
        const oculto = navMovil.hidden;
        navMovil.hidden = !oculto;
        btnMenuMovil.setAttribute("aria-expanded", String(oculto));
      });
      navMovil.querySelectorAll("a").forEach((enlace) => {
        enlace.addEventListener("click", () => {
          navMovil.hidden = true;
          btnMenuMovil.setAttribute("aria-expanded", "false");
        });
      });
    }

    document.getElementById("pub-filtro-sucursal")?.addEventListener("change", aplicarFiltrosHorarios);
    document.getElementById("pub-filtro-especialidad")?.addEventListener("change", aplicarFiltrosHorarios);
    document.getElementById("pub-filtro-busqueda")?.addEventListener("input", aplicarFiltrosHorarios);
    document.getElementById("pub-btn-limpiar-filtros")?.addEventListener("click", () => {
      const suc = document.getElementById("pub-filtro-sucursal");
      const esp = document.getElementById("pub-filtro-especialidad");
      const q = document.getElementById("pub-filtro-busqueda");
      if (suc) suc.value = "";
      if (esp) esp.value = "";
      if (q) q.value = "";
      aplicarFiltrosHorarios();
    });
  }

  window.abrirModalLogin = abrirModalLogin;
  window.cerrarModalLogin = cerrarModalLogin;
  window.recargarVistaPublica = cargarVistaPublica;

  inicializarEventosPublicos();
  cargarVistaPublica();
})();
