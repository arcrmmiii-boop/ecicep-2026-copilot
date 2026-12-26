# Registro Atención APS · ECICEP 2026 (Modelo CESFAM + Plan IA Gemini)

Aplicación clínica en tiempo real (15 minutos) modelada sobre la estructura oficial de **Registro de Atención APS (CESFAM)** con cumplimiento automático de los **19/19 criterios ECICEP 2026**, conexión a **Gemini API** (con búsqueda en guías clínicas actuales y respaldo local MINSAL/GES) y vista previa del **documento completo listo para copiar y pegar** en la página del CESFAM.

## Qué incluye el documento listo para pegar en el CESFAM

Cada sección coincide con los recuadros oficiales de la página del CESFAM y cuenta con botón individual **Copiar** además de **Copiar Todo**, **Ver Documento Completo**, **.TXT** e **Imprimir / PDF**:

1. **Signos Vitales** (con cálculo automático de **IMC** y **DNI**).
2. **Anamnesis** (encuadre ECICEP, motivo principal, categoría G1–G3, RCV, preocupación principal, antecedentes actualizados, fármacos + adherencia comprobable + fitoterapia, SIFE completo, red familiar, DSS, hábitos, gestión de caso, seguimiento telefónico y exámenes/VFG).
3. **Examen Físico**.
4. **Hipótesis Diagnóstica y Diagnóstico / Problema de Salud GES**.
5. **Derivaciones** (tabla Control de Programa con plazos sincronizados con la anamnesis).
6. **Plan Integral (5 recuadros oficiales, generables en 1 clic con Gemini IA)**:
   - Requerimiento del usuario y/o familia hacia el equipo de intervención
   - Compromiso del usuario con el plan de intervención
   - Compromiso del equipo de intervención
   - Objetivo general de la intervención
   - Objetivos específicos (SMART, máx. 3, con escala de confianza 1–10)
7. **Tratamiento e Indicaciones + Acción a tomar**.

## Uso rápido

### Opción 1: Servidor local con API Key segura en backend (recomendado en box)

```bash
export GEMINI_API_KEY="tu_api_key_de_google_ai_studio"
node server.mjs
```

Abrir `http://localhost:3000` y seleccionar **Servidor proxy local (`/api/generate`)** en `Configurar Gemini API`.

### Opción 2: Directo en navegador (sin servidor)

Abrir `index.html` con doble clic en Chrome o Edge, abrir `Gemini: Local` → elegir **Directo desde navegador** e ingresar tu Gemini API Key.

## Privacidad clínica

El formulario y el prompt enviado a Gemini son **anonimizados por diseño** (no incluyen nombre, RUT, dirección ni teléfono). Todas las sugerencias requieren validación clínica profesional antes de ingresarse a la ficha oficial.
