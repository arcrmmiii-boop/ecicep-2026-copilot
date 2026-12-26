# Extensión de Chrome · ECICEP 2026 (Copiloto CESFAM + Gemini)

Extensión **Manifest V3** que abre el **Copiloto ECICEP 2026** en el **Panel Lateral de Chrome**, justo al lado de la página del CESFAM (RAYEN / RAS), permitiendo:

- Completar la consulta en **15 minutos** con cronómetro por fases y auditoría en vivo **19/19**.
- Conectar las indicaciones vigentes del paciente con **Gemini API** (`gemini-2.5-flash` / `gemini-2.5-pro` + Google Search en guías clínicas actuales) o usar el **Motor Clínico Local MINSAL/GES** sin API Key.
- Rellenar automáticamente los **5 recuadros oficiales del Plan Integral del CESFAM**.
- **Insertar en 1 clic** cada bloque (`ANAMNÉSIS`, `EXAMEN FÍSICO`, `DERIVACIÓN`, los 5 recuadros del `PLAN INTEGRAL`, `TRATAMIENTO`) directamente en el recuadro activo donde hiciste clic en la página del CESFAM (o copiar al portapapeles).

## Cómo instalar en Google Chrome (30 segundos)

1. Descomprime `ecicep-chrome-extension.zip` (o usa la carpeta `ecicep-chrome-extension/`).
2. Abre Chrome y entra a `chrome://extensions`.
3. Activa el interruptor **Modo de desarrollador** (esquina superior derecha).
4. Haz clic en **Cargar extensión sin empaquetar** (*Load unpacked*) y selecciona la carpeta `ecicep-chrome-extension`.
5. Fija el ícono de **ECICEP 2026** en la barra de Chrome. Al hacer clic mientras estás en la página del CESFAM, se abrirá el **Panel Lateral** al costado derecho.

## Cómo conectar tu clave de Gemini

1. En la barra superior del panel lateral, pulsa **Local** (botón con punto ámbar).
2. Selecciona **Gemini API directo (Google AI Studio)** y pega tu API Key.
3. La clave se guarda únicamente en `chrome.storage.local` de tu navegador y solo se envía a `generativelanguage.googleapis.com` con datos **anonimizados** (sin nombre ni RUT).

## Cómo insertar textos directo en la página del CESFAM

1. En la pestaña **3. Documento**, revisa cada recuadro.
2. Haz clic dentro del cuadro correspondiente en la página del CESFAM (por ejemplo, `ANAMNÉSIS` o `COMPROMISO DEL USUARIO`).
3. Pulsa **Insertar** en el panel lateral → el texto se escribe automáticamente en ese campo (compatible con formularios web y marcos internos). Si no había ningún campo seleccionado, lo copia al portapapeles como respaldo.
