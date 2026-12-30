// planilla_csv.js
// Módulo portable (navegador, Node 18+, React Native) para convertir la foto de una
// PLANILLA DE PARTIDO en CSV con las columnas: Numero,Nombre,Rol,Tecnico,Asistente,Preparador
//
// IMPORTANTE: no pongas tu API key en una app que se distribuye a usuarios.
// Lo recomendado es llamar a TU backend (opción `endpoint`) y que él use la key.

export const COLUMNAS = ["Numero", "Nombre", "Rol", "Tecnico", "Asistente", "Preparador"];

const MODELO = "claude-sonnet-5-6";

export const PROMPT = `Eres experto en extraer datos de documentos manuscritos de fútbol amateur. La imagen es una PLANILLA DE PARTIDO.
Responde SOLO con JSON: {"equipo":string,"tecnico":string,"asistente":string,"preparador":string,"jugadores":[{"numero":string,"nombre":string,"rol":"Titular"|"Sustituto"}]}.
- numero: columna "No. Cam" (número de camiseta).
- nombre: columna "Nombre del jugador". Corrige ortografía básica, conserva los nombres propios y las mayúsculas/minúsculas como se leen.
- rol: "Titular" si el jugador está en la tabla principal superior; "Sustituto" si está en la sección inferior "Sustitutos".
- tecnico, asistente, preparador: campos "Director técnico", "Asistente técnico" y "Preparador físico"; cadena vacía si están en blanco.
Incluye a TODOS los jugadores, titulares y sustitutos, sin omitir ninguno. No inventes datos.`;

/** (Solo navegador) Reduce la foto a máx. 1800 px y devuelve base64 JPEG sin prefijo. */
export async function archivoABase64(file, maxLado = 1800) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  const dataUrl = cv.toDataURL("image/jpeg", 0.85);
  return dataUrl.split(",")[1];
}

/**
 * Extrae los datos de la planilla.
 * @param {object} o
 * @param {string} o.imageBase64  Imagen JPEG en base64 (sin "data:...;base64,")
 * @param {string} [o.endpoint]   URL de TU backend (recomendado). Recibe {imageBase64, prompt} y devuelve la respuesta de /v1/messages.
 * @param {string} [o.apiKey]     Solo para pruebas o servidores (Node). Si se usa, llama directo a Anthropic.
 * @returns {Promise<{equipo:string,tecnico:string,asistente:string,preparador:string,jugadores:{numero:string,nombre:string,rol:string}[]}>}
 */
export async function extraerPlanilla({ imageBase64, endpoint, apiKey, modelo = MODELO }) {
  const body = {
    model: modelo,
    max_tokens: 2000,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: imageBase64 } },
        { type: "text", text: PROMPT },
      ],
    }],
  };

  let res;
  if (endpoint) {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } else if (apiKey) {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        // Solo necesario si lo llamas desde un navegador (no recomendado en producción):
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify(body),
    });
  } else {
    throw new Error("Indica `endpoint` (tu backend) o `apiKey`.");
  }

  if (!res.ok) throw new Error(`Error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const texto = data.content.filter(b => b.type === "text").map(b => b.text).join("");
  return JSON.parse(texto.replace(/```json|```/g, "").trim());
}

const esc = v => {
  v = String(v ?? "");
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
};

/** Convierte el resultado de extraerPlanilla() en texto CSV. */
export function aCSV(d) {
  const filas = d.jugadores.map(j =>
    [j.numero, j.nombre, j.rol, d.tecnico, d.asistente, d.preparador].map(esc).join(",")
  );
  return [COLUMNAS.join(","), ...filas].join("\n") + "\n";
}

// ---------- Ejemplo de uso en el navegador ----------
// import { archivoABase64, extraerPlanilla, aCSV } from "./planilla_csv.js";
// const file = document.querySelector("#foto").files[0];
// const imageBase64 = await archivoABase64(file);
// const datos = await extraerPlanilla({ imageBase64, endpoint: "/api/planilla" });
// console.log(aCSV(datos));   // también puedes editar `datos.jugadores` antes de convertir
