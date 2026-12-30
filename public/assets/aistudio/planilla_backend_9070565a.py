"""
planilla_backend.py
Backend mínimo que guarda tu API key y recibe la petición del módulo JS (opción `endpoint`).
También incluye una función independiente para usar la extracción desde Python.

Instalación:  pip install fastapi uvicorn anthropic
Ejecución:    ANTHROPIC_API_KEY=tu_clave uvicorn planilla_backend:app --host 0.0.0.0 --port 8000
"""
import base64
import csv
import io
import json
import os

import anthropic
from fastapi import FastAPI, Request

MODELO = "claude-sonnet-5-6"
COLUMNAS = ["Numero", "Nombre", "Rol", "Tecnico", "Asistente", "Preparador"]

PROMPT = """Eres experto en extraer datos de documentos manuscritos de fútbol amateur. La imagen es una PLANILLA DE PARTIDO.
Responde SOLO con JSON: {"equipo":string,"tecnico":string,"asistente":string,"preparador":string,"jugadores":[{"numero":string,"nombre":string,"rol":"Titular"|"Sustituto"}]}.
- numero: columna "No. Cam" (número de camiseta).
- nombre: columna "Nombre del jugador". Corrige ortografía básica, conserva los nombres propios y las mayúsculas/minúsculas como se leen.
- rol: "Titular" si el jugador está en la tabla principal superior; "Sustituto" si está en la sección inferior "Sustitutos".
- tecnico, asistente, preparador: campos "Director técnico", "Asistente técnico" y "Preparador físico"; cadena vacía si están en blanco.
Incluye a TODOS los jugadores, titulares y sustitutos, sin omitir ninguno. No inventes datos."""

client = anthropic.Anthropic()  # lee ANTHROPIC_API_KEY del entorno


def extraer_planilla(image_bytes: bytes, media_type: str = "image/jpeg") -> dict:
    """Devuelve {equipo, tecnico, asistente, preparador, jugadores:[{numero,nombre,rol}]}."""
    resp = client.messages.create(
        model=MODELO,
        max_tokens=2000,
        messages=[{
            "role": "user",
            "content": [
                {"type": "image", "source": {
                    "type": "base64", "media_type": media_type,
                    "data": base64.b64encode(image_bytes).decode()}},
                {"type": "text", "text": PROMPT},
            ],
        }],
    )
    texto = "".join(b.text for b in resp.content if b.type == "text")
    return json.loads(texto.replace("```json", "").replace("```", "").strip())


def a_csv(d: dict) -> str:
    """Convierte el resultado en CSV (comillas automáticas si un campo trae coma)."""
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(COLUMNAS)
    for j in d["jugadores"]:
        w.writerow([j["numero"], j["nombre"], j["rol"],
                    d["tecnico"], d["asistente"], d["preparador"]])
    return buf.getvalue()


# ---------- API HTTP ----------
app = FastAPI()


@app.post("/api/planilla")
async def proxy(request: Request):
    """Reenvía el cuerpo que arma planilla_csv.js a Anthropic y devuelve la respuesta tal cual."""
    body = await request.json()
    resp = client.messages.create(**body)
    return resp.model_dump()


# Uso directo desde Python:
# with open("planilla.jpg", "rb") as f:
#     datos = extraer_planilla(f.read())
# print(a_csv(datos))
