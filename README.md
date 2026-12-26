# ECICEP 2026 · Copiloto Clínico CESFAM + Gemini

Herramienta clínica diseñada para completar un **Ingreso Integral ECICEP 2026** en **15 minutos** cumpliendo los **19/19 criterios**, modelada sobre el **Registro de Atención APS (CESFAM)** y conectada a **Gemini** para contrastar indicaciones vigentes con guías clínicas actuales (MINSAL/GES/ECICEP e internacionales) y redactar los 5 recuadros oficiales del Plan Integral.

---

## Descarga directa

- **Extensión de Chrome (recomendado — Panel Lateral junto al CESFAM):**
  👉 [Descargar `ecicep-chrome-extension.zip`](https://github.com/arcrmmiii-boop/ecicep-2026-copilot/raw/main/ecicep-chrome-extension.zip)
- **Versión web portátil sin instalación (1 archivo):**
  👉 [Descargar `index.html`](https://github.com/arcrmmiii-boop/ecicep-2026-copilot/raw/main/web-portatil/index.html) *(clic derecho → Guardar enlace como… y abrir con doble clic en Chrome o Edge)*

---

## Instalación de la Extensión en Google Chrome (30 segundos)

1. Descarga y descomprime **`ecicep-chrome-extension.zip`**.
2. Abre Google Chrome y entra a `chrome://extensions` (en Edge: `edge://extensions`).
3. Activa **Modo de desarrollador** (esquina superior derecha).
4. Haz clic en **Cargar extensión sin empaquetar** (*Load unpacked*) y selecciona la carpeta `ecicep-chrome-extension`.
5. Fija el ícono de **ECICEP 2026** en la barra superior de Chrome.

Al hacer clic en el ícono estando en la página del CESFAM, se abrirá el **Panel Lateral** al costado derecho con:
- **1. Ficha:** signos vitales (cálculo automático de IMC, DNI y VFG), anamnesis 19/19, examen físico, derivaciones y los 5 recuadros del Plan Integral.
- **2. Plan IA:** conexión a **Gemini API** (con búsqueda en guías vigentes) o **Motor Clínico Local MINSAL** sin clave.
- **3. Documento:** vista completa del registro CESFAM con botón **Insertar** (escribe directo en el recuadro activo donde hiciste clic en la página del CESFAM) y **Copiar**.
- **4. 19/19:** auditoría ECICEP en tiempo real + hoja imprimible de indicaciones para el paciente.

---

## Conectar tu clave gratuita de Gemini (opcional)

1. Obtén una API Key gratuita en [Google AI Studio](https://aistudio.google.com/apikey).
2. En la barra superior del copiloto, haz clic en **Local** → elige **Gemini API directo** → pega tu clave y guarda.
3. Sin clave, la herramienta igualmente funciona en modo **Motor Clínico Local (MINSAL/GES/ECICEP)**.

## Privacidad clínica

- El formulario y el prompt enviado a Gemini son **anonimizados por diseño** (no incluye nombre, RUT, dirección ni teléfono).
- Las sugerencias de IA son apoyo a la decisión clínica y requieren validación del profesional tratante antes de registrarse o indicarse.
