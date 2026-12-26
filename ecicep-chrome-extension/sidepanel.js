/* ============================================================================
 * ECICEP 2026 · Copiloto CESFAM + Gemini (Chrome Extension MV3)
 * ========================================================================== */

const CATALOGS = {
  conditions: [
    'DIABETES MELLITUS TIPO 2', 'HIPERTENSIÓN ARTERIAL', 'DISLIPIDEMIA',
    'OBESIDAD', 'TRASTORNO ADAPTATIVO CON ÁNIMO DEPRESIVO',
    'ANSIEDAD / DEPRESIÓN', 'EPOC / ASMA', 'HIPOTIROIDISMO', 'ERC', 'ARTROSIS'
  ],
  motivos: [
    'Control integral ECICEP',
    'Revisión de exámenes recientes',
    'Control cardiovascular crónico',
    'Ajuste farmacológico',
    'Descompensación clínica'
  ],
  meds: [
    'METFORMINA 1000 MG CM XR 1 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL PREALMUERZO',
    'METFORMINA 850 MG CM 1 UD C/ 12 HORAS POR 30 DIAS **VÍA ORAL',
    'LOSARTÁN 50 MG CM 1 UD C/ 12 HORAS POR 30 DIAS **VÍA ORAL',
    'ENALAPRIL 10 MG CM 1 UD C/ 12 HORAS POR 30 DIAS **VÍA ORAL',
    'AMLODIPINO 5 MG CM 1 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL',
    'ATORVASTATINA 20 MG 2 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL EN LA NOCHE',
    'SERTRALINA CM 50 MG 0,5 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL',
    'ASPIRINA 100 MG 1 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL',
    'LEVOTIROXINA 50 MCG 1 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL AYUNAS'
  ],
  fitoterapia: [
    'NO UTILIZA TERAPIAS COMPLEMENTARIAS NI FITOTERAPIA.',
    'INFUSIONES DE HIERBAS (MANZANILLA/MENTA)',
    'HIERBA DE SAN JUAN',
    'AJO CONCENTRADO / GINKGO BILOBA',
    'AGÜITAS DIURÉTICAS (COLA DE CABALLO / PELO DE CHOCLO)'
  ],
  profesionales: [
    'NUTRICIONISTA', 'PSICÓLOGO', 'ENFERMERA', 'MÉDICO',
    'QUÍMICO FARMACÉUTICO', 'TRABAJADOR SOCIAL', 'KINESIÓLOGO', 'PODÓLOGA', 'ODONTÓLOGO'
  ]
};

const G_LABELS = {
  G1: 'CATEGORÍA G1 MULTIMORBILIDAD LEVE',
  G2: 'CATEGORÍA G2 MULTIMORBILIDAD MODERADA',
  G3: 'CATEGORÍA G3 MULTIMORBILIDAD SEVERA'
};

const state = {
  gLevel: 'G2',
  selectedConditions: new Set(),
  smartGoals: [{ texto: '', plazo: '1 mes', confianza: 8 }],
  derivations: [],
  lastAiPlan: null,
  config: { mode: 'local', apiKey: '', model: 'gemini-2.5-flash', grounding: 'on' },
  timer: { seconds: 0, running: false, interval: null }
};

const $ = (id) => document.getElementById(id);

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 2600);
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function todayISO(daysOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function formatDateCL(iso) {
  if (!iso || !iso.includes('-')) return iso || '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function monthYearES(daysOffset = 90) {
  const months = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return `${months[d.getMonth()]} ${d.getFullYear()}`;
}

async function copyText(txt, label = 'Copiado al portapapeles') {
  try {
    await navigator.clipboard.writeText(txt);
    toast(label);
  } catch (_) {
    const ta = document.createElement('textarea');
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(label);
  }
}

/* ============================================================================
 * CHROME EXTENSION APIs: STORAGE & DIRECT INSERT INTO ACTIVE CESFAM FIELD
 * ========================================================================== */
function storageGet(key) {
  return new Promise((resolve) => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get([key], (res) => resolve(res[key] || null));
    } else {
      try { resolve(JSON.parse(localStorage.getItem(key) || 'null')); } catch (_) { resolve(null); }
    }
  });
}

function storageSet(key, val) {
  return new Promise((resolve) => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ [key]: val }, resolve);
    } else {
      try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
      resolve();
    }
  });
}

// Executed inside the active CESFAM tab (across same-origin frames) when user clicks "Insertar"
function injectedInsertIntoFocusedField(textToInsert) {
  function findDeepActive(root) {
    let el = root.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  const el = findDeepActive(document);
  if (!el) return { ok: false };

  const tag = (el.tagName || '').toLowerCase();
  const isTextInput = tag === 'textarea' || (tag === 'input' && /^(text|search|email|url|tel|none|)$/i.test(el.type || ''));

  if (isTextInput && !el.disabled && !el.readOnly) {
    const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (nativeSetter) nativeSetter.call(el, textToInsert);
    else el.value = textToInsert;

    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.focus();
    return { ok: true, tag };
  }

  if (el.isContentEditable) {
    el.focus();
    el.innerText = textToInsert;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true, tag: 'contenteditable' };
  }

  return { ok: false };
}

async function insertIntoCesfamTab(text, sectionTitle) {
  if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
    await copyText(text, `Copiado: ${sectionTitle}`);
    return;
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || /^(chrome|edge|about|chrome-extension):/i.test(tab.url || '')) {
      await copyText(text, `Sin página CESFAM activa · Copiado: ${sectionTitle}`);
      return;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: injectedInsertIntoFocusedField,
      args: [text]
    });

    const inserted = (results || []).some((r) => r && r.result && r.result.ok);
    if (inserted) {
      toast(`Insertado en recuadro activo: ${sectionTitle}`);
    } else {
      await copyText(text, 'Haz clic dentro del recuadro CESFAM primero (copiado al portapapeles)');
    }
  } catch (_) {
    await copyText(text, `Copiado al portapapeles: ${sectionTitle}`);
  }
}

/* ============================================================================
 * UI INITIALIZATION & DYNAMIC LISTS
 * ========================================================================== */
function initChips() {
  $('f-fecha-ingreso').value = todayISO(0);

  const cWrap = $('cond-chips');
  CATALOGS.conditions.forEach((c) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = c;
    btn.className = 'chip';
    btn.addEventListener('click', () => {
      if (state.selectedConditions.has(c)) {
        state.selectedConditions.delete(c);
        btn.classList.remove('active');
      } else {
        state.selectedConditions.add(c);
        btn.classList.add('active');
      }
      const arr = [...state.selectedConditions];
      $('c5-morbidos').value = arr.join(', ');
      if (!$('dx-hipotesis').value.trim() || arr.length) {
        $('dx-hipotesis').value = arr.join('\n');
        $('dx-ges').value = arr.map((x) => (x.includes('DIABETES') || x.includes('HIPERTENSIÓN')) ? `${x} — TRATAMIENTO GES` : x).join('\n');
      }
      updateAll();
    });
    cWrap.appendChild(btn);
  });

  const mWrap = $('motivo-chips');
  CATALOGS.motivos.forEach((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '+ ' + m;
    btn.className = 'chip chip-sm';
    btn.addEventListener('click', () => {
      const inp = $('c2-motivo');
      inp.value = inp.value.trim() ? `${inp.value.trim()}; ${m.toUpperCase()}` : `ACUDE A ${m.toUpperCase()}`;
      updateAll();
    });
    mWrap.appendChild(btn);
  });

  const medWrap = $('med-chips');
  CATALOGS.meds.forEach((med) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '+ ' + med.split(' ').slice(0, 2).join(' ');
    btn.title = med;
    btn.className = 'chip chip-sm';
    btn.addEventListener('click', () => {
      const ta = $('c6-meds');
      if (!ta.value.includes(med)) {
        ta.value = ta.value.trim() ? `${ta.value.trim()}\n${med}` : med;
        updateAll();
      }
    });
    medWrap.appendChild(btn);
  });

  const fWrap = $('fito-chips');
  CATALOGS.fitoterapia.forEach((f) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = f.startsWith('NO UTILIZA') ? 'Sin fitoterapia' : f;
    btn.className = 'chip chip-sm';
    btn.addEventListener('click', () => {
      const inp = $('c6-fito');
      if (f.startsWith('NO UTILIZA')) inp.value = f;
      else inp.value = (!inp.value.trim() || inp.value.startsWith('NO UTILIZA')) ? f : `${inp.value.trim()}; ${f}`;
      updateAll();
    });
    fWrap.appendChild(btn);
  });

  document.querySelectorAll('#g-level-group button').forEach((b) => {
    b.addEventListener('click', () => {
      state.gLevel = b.dataset.g;
      renderGLevel();
      updateAll();
    });
  });
}

function renderGLevel() {
  document.querySelectorAll('#g-level-group button').forEach((b) => {
    b.classList.toggle('active', b.dataset.g === state.gLevel);
  });
}

function renderSmartGoals() {
  const wrap = $('smart-list');
  wrap.innerHTML = '';
  state.smartGoals.forEach((g, idx) => {
    const low = Number(g.confianza) < 7;
    const box = document.createElement('div');
    box.className = 'subbox';
    box.innerHTML = `
      <div class="row-between">
        <span class="field-label">Objetivo ${idx + 1}</span>
        ${state.smartGoals.length > 1 ? `<button type="button" data-del="${idx}" class="btn-ghost btn-xs">Eliminar</button>` : ''}
      </div>
      <input data-sf="texto" data-si="${idx}" type="text" value="${esc(g.texto)}" placeholder="Acción específica y medible..." />
      <div class="grid-2">
        <input data-sf="plazo" data-si="${idx}" type="text" value="${esc(g.plazo)}" placeholder="Plazo (ej. 1 mes)" />
        <label class="row-between field-sublabel">
          <span>Confianza: <strong class="mono">${g.confianza}/10</strong></span>
          <input data-sf="confianza" data-si="${idx}" type="range" min="1" max="10" value="${g.confianza}" style="width:76px" />
        </label>
      </div>
      <span class="${low ? 'text-warning' : 'text-success'}" style="font-size:11px;font-weight:600;">
        ${low ? 'Confianza <7: simplificar meta para hacerla realista (C13)' : 'Meta realista ✓'}
      </span>
    `;
    wrap.appendChild(box);
  });

  wrap.querySelectorAll('input').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const i = Number(e.target.dataset.si);
      const f = e.target.dataset.sf;
      state.smartGoals[i][f] = f === 'confianza' ? Number(e.target.value) : e.target.value;
      if (f === 'confianza') renderSmartGoals();
      updateAll();
    });
  });
  wrap.querySelectorAll('button[data-del]').forEach((b) => {
    b.addEventListener('click', () => {
      state.smartGoals.splice(Number(b.dataset.del), 1);
      renderSmartGoals();
      updateAll();
    });
  });
  $('btn-add-smart').classList.toggle('hidden', state.smartGoals.length >= 3);
}

function renderDerivations() {
  const wrap = $('deriv-list');
  wrap.innerHTML = '';
  if (!state.derivations.length && !$('c16-none').checked) {
    wrap.innerHTML = '<span class="field-sublabel">Sin derivaciones agregadas.</span>';
  }
  state.derivations.forEach((d, idx) => {
    const box = document.createElement('div');
    box.className = 'subbox';
    box.innerHTML = `
      <div class="row-between">
        <select data-df="prof" data-di="${idx}" style="flex:1">
          ${CATALOGS.profesionales.map((p) => `<option value="${p}" ${d.prof === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
        <input data-df="plazo" data-di="${idx}" type="text" value="${esc(d.plazo)}" placeholder="MARZO 2027" class="mono" style="width:110px" />
        <button type="button" data-ddel="${idx}" class="btn-ghost btn-xs">✕</button>
      </div>
      <input data-df="motivo" data-di="${idx}" type="text" value="${esc(d.motivo)}" placeholder="Motivo de derivación" />
    `;
    wrap.appendChild(box);
  });
  wrap.querySelectorAll('input, select').forEach((el) => {
    el.addEventListener('input', (e) => {
      state.derivations[Number(e.target.dataset.di)][e.target.dataset.df] = e.target.value;
      updateAll();
    });
  });
  wrap.querySelectorAll('button[data-ddel]').forEach((b) => {
    b.addEventListener('click', () => {
      state.derivations.splice(Number(b.dataset.ddel), 1);
      renderDerivations();
      updateAll();
    });
  });
}

/* ============================================================================
 * DATA EXTRACTION, IMC/DNI/VFG & LIVE 19/19 ECICEP AUDIT
 * ========================================================================== */
function calcDNI(imc) {
  if (!imc) return '';
  if (imc < 18.5) return 'BAJO PESO';
  if (imc < 25) return 'NORMOPESO';
  if (imc < 30) return 'SOBREPESO';
  if (imc < 35) return 'OBESIDAD LEVE';
  if (imc < 40) return 'OBESIDAD MODERADA';
  return 'OBESIDAD SEVERA';
}

function collectData() {
  const age = Number($('pt-age').value) || null;
  const sex = $('pt-sex').value;
  const ps = Number($('sv-ps').value) || null;
  const pd = Number($('sv-pd').value) || null;
  const cc = Number($('sv-cc').value) || null;
  const peso = Number($('sv-peso').value) || null;
  const talla = Number($('sv-talla').value) || null;
  const pulso = Number($('sv-pulso').value) || null;
  const sat = Number($('sv-sat').value) || null;
  const hgt = Number($('sv-hgt').value) || null;
  const imc = (peso && talla) ? +(peso / Math.pow(talla / 100, 2)).toFixed(2) : null;
  const dni = calcDNI(imc);

  const crea = Number($('lab-crea').value) || null;
  let vfgCalc = null;
  if (age && peso && crea && crea > 0) {
    let cg = ((140 - age) * peso) / (crea * 72);
    if (sex === 'Femenino') cg *= 0.85;
    vfgCalc = +cg.toFixed(1);
  }
  const vfgManual = Number($('lab-vfg').value) || null;
  const vfg = vfgManual || vfgCalc;

  const afSel = $('c10-af-sel').value;
  const afDet = $('c10-af-det').value.trim();
  const actividadFisica = afSel ? (afDet ? `${afSel}. ${afDet}` : afSel) : afDet;

  return {
    fechaIngreso: $('f-fecha-ingreso').value,
    age, sex,
    rcv: $('f-rcv').value,
    gLevel: state.gLevel,
    actividades: $('f-actividad').value.trim(),
    c1Check: $('c1-check').checked,
    c1Text: $('c1-text').value.trim(),
    sv: { ps, pd, cc, peso, talla, pulso, sat, hgt, imc, dni, rasChecked: $('c11-ras-check').checked },
    c2Motivo: $('c2-motivo').value.trim(),
    c3Necesidad: $('c3-necesidad').value.trim(),
    c5Morbidos: $('c5-morbidos').value.trim(),
    c5Sm: $('c5-sm').value.trim(),
    c5Fam: $('c5-fam').value.trim(),
    c5Qx: $('c5-qx').value.trim(),
    c5Alergias: $('c5-alergias').value.trim(),
    c5Inm: $('c5-inm').value.trim(),
    c5Analf: $('c5-analf').value,
    sintomas: $('f-sintomas').value.trim(),
    c6Meds: $('c6-meds').value.trim(),
    c6Stock: $('c6-stock').value,
    c6Olvidos: $('c6-olvidos').value,
    c6Estrategia: $('c6-estrategia').value,
    c6Fito: $('c6-fito').value.trim(),
    c7S: $('c7-s').value.trim(),
    c7I: $('c7-i').value.trim(),
    c7F: $('c7-f').value.trim(),
    c7E: $('c7-e').value.trim(),
    c8Fam: $('c8-fam').value.trim(),
    c9Soc: $('c9-soc').value.trim(),
    c10Tabaco: $('c10-tabaco').value.trim(),
    c10Oh: $('c10-oh').value.trim(),
    c10Af: actividadFisica,
    c10Fisio: $('c10-fisio').value.trim(),
    lab: {
      hba1c: $('lab-hba1c').value.trim(),
      ldl: $('lab-ldl').value.trim(),
      tg: $('lab-tg').value.trim(),
      crea, vfg, vfgCalc,
      rac: $('lab-rac').value.trim(),
      otros: $('f-examenes').value.trim()
    },
    c18Status: $('c18-status').value,
    c18Motivo: $('c18-motivo').value.trim(),
    c18Resp: $('c18-resp').value.trim(),
    c18Dur: $('c18-dur').value.trim(),
    c19Status: $('c19-status').value,
    c19Motivo: $('c19-motivo').value.trim(),
    c19Resp: $('c19-resp').value.trim(),
    c19Dur: $('c19-dur').value.trim(),
    ef: {
      general: $('ef-general').value.trim(),
      cardio: $('ef-cardio').value.trim(),
      abdo: $('ef-abdo').value.trim(),
      eeii: $('ef-eeii').value.trim()
    },
    dxHipotesis: $('dx-hipotesis').value.trim(),
    dxGes: $('dx-ges').value.trim(),
    c16None: $('c16-none').checked,
    derivations: state.derivations,
    plan: {
      requerimiento: $('pi-requerimiento').value.trim(),
      compUsuario: $('pi-comp-usuario').value.trim(),
      compEquipo: $('pi-comp-equipo').value.trim(),
      objGeneral: $('pi-obj-general').value.trim(),
      smartGoals: state.smartGoals
    },
    receta: $('f-receta').value.trim(),
    accion: $('f-accion').value.trim()
  };
}

function evaluateEcicep19(d) {
  const hasSmart = d.plan.smartGoals.some((g) => g.texto.trim().length > 5 && g.plazo.trim().length > 0);
  const derivValid = d.c16None || (d.derivations.length > 0 && d.derivations.every((x) => x.prof && x.plazo.trim() && x.motivo.trim()));
  const c18Ok = d.c18Status === 'no' ? true : Boolean(d.c18Motivo && d.c18Resp && d.c18Dur);
  const c19Ok = d.c19Status === 'no' ? true : Boolean(d.c19Motivo && d.c19Resp && d.c19Dur);

  return [
    { n: 1, sec: 'sec-sv', label: 'Informa estrategia ECICEP y modalidad', ok: d.c1Check && d.c1Text.length > 10 },
    { n: 2, sec: 'sec-anam', label: 'Motivo principal de atención explícito', ok: d.c2Motivo.length > 4 },
    { n: 3, sec: 'sec-anam', label: 'Necesidad más importante del usuario/a', ok: d.c3Necesidad.length > 4 },
    { n: 4, sec: 'sec-sv', label: 'Estratificación ECICEP (G1–G3) actualizada', ok: Boolean(d.gLevel) },
    { n: 5, sec: 'sec-anam', label: 'Antecedentes clínicos actualizados', ok: Boolean(d.c5Morbidos && d.c5Sm && d.c5Fam && d.c5Qx) },
    { n: 6, sec: 'sec-anam', label: 'Fármacos, fitoterapia y adherencia comprobable', ok: Boolean(d.c6Meds && d.c6Stock && d.c6Olvidos && d.c6Estrategia && d.c6Fito) },
    { n: 7, sec: 'sec-anam', label: 'Vivencia de enfermedad (SIFE completo)', ok: Boolean(d.c7S && d.c7I && d.c7F && d.c7E) },
    { n: 8, sec: 'sec-anam', label: 'Esfera familiar y red de apoyo', ok: d.c8Fam.length > 4 },
    { n: 9, sec: 'sec-anam', label: 'Esfera social y determinantes (DSS)', ok: d.c9Soc.length > 4 },
    { n: 10, sec: 'sec-anam', label: 'Hábitos y actividad física explícita', ok: Boolean(d.c10Af && d.c10Tabaco) },
    { n: 11, sec: 'sec-sv', label: 'Signos vitales registrados en RAS', ok: d.sv.rasChecked && Boolean(d.sv.ps || d.sv.peso || d.sv.pulso) },
    { n: 12, sec: 'sec-plan', label: 'Requerimiento / problemas priorizados', ok: d.plan.requerimiento.length > 5 },
    { n: 13, sec: 'sec-plan', label: 'Objetivos específicos SMART (máx. 3)', ok: hasSmart && d.plan.smartGoals.length <= 3 },
    { n: 14, sec: 'sec-plan', label: 'Objetivo general / metas consensuadas', ok: d.plan.objGeneral.length > 8 },
    { n: 15, sec: 'sec-plan', label: 'Compromisos de usuario y equipo', ok: Boolean(d.plan.compUsuario.length > 8 && d.plan.compEquipo.length > 8) },
    { n: 16, sec: 'sec-ef', label: 'Derivaciones con profesionales pertinentes', ok: d.c16None || d.derivations.length > 0 },
    { n: 17, sec: 'sec-ef', label: 'Derivaciones con motivo, profesional y fecha coherente', ok: derivValid },
    { n: 18, sec: 'sec-anam', label: 'Gestión de caso definida', ok: c18Ok },
    { n: 19, sec: 'sec-anam', label: 'Seguimiento telefónico definido', ok: c19Ok }
  ];
}

/* ============================================================================
 * OFFICIAL CESFAM DOCUMENT SECTIONS
 * ========================================================================== */
function buildCesfamSections(d) {
  const morbLines = (d.c5Morbidos || '')
    .split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean)
    .map((x) => `- ${x.toUpperCase()}`).join('\n') || '- [PENDIENTE]';

  const labLines = [];
  if (d.lab.hba1c) labLines.push(`HBA1C: ${d.lab.hba1c}`);
  if (d.lab.ldl || d.lab.tg) labLines.push(`PERFIL LIPÍDICO: ${d.lab.ldl ? `LDL ${d.lab.ldl}` : ''}${d.lab.ldl && d.lab.tg ? ' · ' : ''}${d.lab.tg ? `TG ${d.lab.tg}` : ''}`);
  if (d.lab.crea || d.lab.vfg) labLines.push(`FUNCIÓN RENAL: ${d.lab.crea ? `CREATININA ${d.lab.crea} mg/dL` : ''}${d.lab.vfg ? ` · VFG ${d.lab.vfg} ml/min/1.73m²` : ''}${d.lab.rac ? ` · RAC ${d.lab.rac}` : ''}`);
  if (d.lab.otros) labLines.push(d.lab.otros.toUpperCase());

  const segTxt = d.c19Status === 'no'
    ? `NO REQUIERE SEGUIMIENTO TELEFÓNICO${d.c19Motivo ? ` (${d.c19Motivo.toUpperCase()})` : ''}.`
    : `SÍ REQUIERE SEGUIMIENTO TELEFÓNICO. MOTIVO: ${d.c19Motivo.toUpperCase() || '[PENDIENTE]'} | RESPONSABLE: ${d.c19Resp.toUpperCase() || '[PENDIENTE]'} | DURACIÓN: ${d.c19Dur.toUpperCase() || '[PENDIENTE]'}.`;

  const gcTxt = d.c18Status === 'no'
    ? `NO, ${d.c18Motivo ? d.c18Motivo.toUpperCase() : 'CUENTA CON RED DE APOYO SUFICIENTE Y ADHERENCIA ADECUADA AL TRATAMIENTO.'}`
    : `SÍ REQUIERE GESTIÓN DE CASO. MOTIVO: ${d.c18Motivo.toUpperCase() || '[PENDIENTE]'} | RESPONSABLE: ${d.c18Resp.toUpperCase() || '[PENDIENTE]'} | DURACIÓN: ${d.c18Dur.toUpperCase() || '[PENDIENTE]'}.`;

  const derivSummary = d.c16None
    ? 'NO REQUIERE DERIVACIONES EN ESTA ATENCIÓN.'
    : (d.derivations.length
        ? d.derivations.map((x) => `DERIVACIÓN ${x.prof} (${x.plazo || 'POR DEFINIR'}): ${x.motivo || 'CONTROL DE PROGRAMA'}`).join(' | ')
        : '[PENDIENTE DERIVACIONES]');

  const anamnesisText = `INGRESADO ECICEP DÍA ${formatDateCL(d.fechaIngreso) || formatDateCL(todayISO(0))}
${d.c1Check ? d.c1Text : '[PENDIENTE ENCUADRE ECICEP]'}

MOTIVO PRINCIPAL DE ATENCIÓN: ${d.c2Motivo || '[PENDIENTE]'}
${G_LABELS[d.gLevel] || '[CATEGORÍA G1-G3 PENDIENTE]'}
RIESGO CARDIOVASCULAR (RCV): ${d.rcv}
REFIERE QUE SU PRINCIPAL PREOCUPACIÓN / NECESIDAD ES: ${d.c3Necesidad || '[PENDIENTE]'}

ANTECEDENTES MÓRBIDOS:
${morbLines}
- SALUD MENTAL: ${d.c5Sm || '[PENDIENTE]'}
- ANTECEDENTES FAMILIARES: ${d.c5Fam || '[PENDIENTE]'}
- ANALFABETISMO: ${d.c5Analf}
QUIRÚRGICOS / HOSPITALIZACIONES: ${d.c5Qx || '[PENDIENTE]'}
ALERGIAS Y RAM: ${d.c5Alergias || 'NIEGA ALERGIAS Y RAM.'}
INMUNIZACIONES: ${d.c5Inm || 'NO ESPECIFICA'}

${d.sintomas || 'EN BUENAS CONDICIONES GENERALES (BEG).'}

TRATAMIENTO FARMACOLÓGICO, ADHERENCIA Y TERAPIAS COMPLEMENTARIAS:
${d.c6Meds || '[PENDIENTE REGISTRAR FÁRMACOS VIGENTES]'}
ADHERENCIA COMPROBABLE: STOCK EN DOMICILIO: ${d.c6Stock || '[PENDIENTE]'} | OLVIDOS/SEMANA: ${d.c6Olvidos || '[PENDIENTE]'} | ESTRATEGIA: ${d.c6Estrategia || '[PENDIENTE]'}
TERAPIAS COMPLEMENTARIAS / FITOTERAPIA: ${d.c6Fito || '[PENDIENTE]'}

VIVENCIA DE ENFERMEDAD (SIFE):
- SENTIMIENTOS: ${d.c7S || '[PENDIENTE]'}
- IDEAS: ${d.c7I || '[PENDIENTE]'}
- FUNCIÓN: ${d.c7F || '[PENDIENTE]'}
- EXPECTATIVAS: ${d.c7E || '[PENDIENTE]'}
ESFERA FAMILIAR Y RED DE APOYO: ${d.c8Fam || '[PENDIENTE]'}
ESFERA SOCIAL Y DETERMINANTES SOCIALES (DSS): ${d.c9Soc || '[PENDIENTE]'}
HÁBITOS: TABACO: ${d.c10Tabaco || '[PENDIENTE]'}. ALCOHOL: ${d.c10Oh || 'NO REFIERE'}.
ACTIVIDAD FÍSICA: ${d.c10Af || '[PENDIENTE ESPECIFICAR SI REALIZA O NO]'}.
FUNCIONES FISIOLÓGICAS: ${d.c10Fisio || 'SIN ALTERACIONES REFERIDAS.'}

SEGUIMIENTO TELEFÓNICO: ${segTxt}
GESTIÓN DE CASO: ${gcTxt}
DERIVACIONES COORDINADAS (FECHAS SINCRONIZADAS CON RAS): ${derivSummary}

EXÁMENES:
${labLines.length ? labLines.join('\n') : 'SIN EXÁMENES NUEVOS REGISTRADOS EN ESTA ATENCIÓN.'}`;

  const tallaM = d.sv.talla ? (d.sv.talla / 100).toFixed(2) : '--';
  const examenFisicoText = `EXAMEN FÍSICO
CSV: PA ${d.sv.ps || '--'}/${d.sv.pd || '--'} MMHG / FC: ${d.sv.pulso || '--'} LPM${d.sv.sat ? ` / SATO2: ${d.sv.sat}%` : ''}${d.sv.hgt ? ` / HGT: ${d.sv.hgt} MG/DL` : ''}
PESO: ${d.sv.peso || '--'} KG | TALLA: ${tallaM} M | IMC: ${d.sv.imc ? String(d.sv.imc).replace('.', ',') : '--'} (${d.sv.dni || '--'}) | CC: ${d.sv.cc || '--'} CM
GENERAL: ${d.ef.general}
${d.ef.cardio}
ABDOMEN: ${d.ef.abdo}
EEII: ${d.ef.eeii}`;

  const dxText = `HIPÓTESIS DIAGNÓSTICA:\n${d.dxHipotesis || '[PENDIENTE]'}\n\nDIAGNÓSTICO / PROBLEMA DE SALUD:\n${d.dxGes || d.dxHipotesis || '[PENDIENTE]'}`;

  const derivText = d.c16None
    ? 'NO REQUIERE DERIVACIONES EN ESTA ATENCIÓN.'
    : (d.derivations.length
        ? d.derivations.map((x) => `CONTROL DE PROGRAMA | DERIVACIÓN ${x.prof} (${x.plazo || 'POR DEFINIR'}) — ${x.motivo || 'SEGUIMIENTO INTEGRAL'}`).join('\n')
        : '[PENDIENTE REGISTRAR DERIVACIONES]');

  const objEspText = d.plan.smartGoals
    .filter((g) => g.texto.trim())
    .map((g, i) => `Objetivo ${i + 1}: ${g.texto.trim()}${g.plazo ? ` (Plazo: ${g.plazo.trim()})` : ''}.`)
    .join('\n') || '[Pendiente definir objetivos específicos SMART]';

  const tratamientoText = `${d.receta || d.c6Meds || '[Mantener indicaciones vigentes]'}\n\nACCIÓN A TOMAR: ${d.accion || 'CONTROL DE PROGRAMA'}`;

  return [
    { key: 'anamnesis', title: 'ANAMNÉSIS', text: anamnesisText },
    { key: 'ef', title: 'EXAMEN FÍSICO', text: examenFisicoText },
    { key: 'dx', title: 'HIPÓTESIS DIAGNÓSTICA / GES', text: dxText },
    { key: 'deriv', title: 'DERIVACIÓN (RAS)', text: derivText },
    { key: 'pi_req', title: 'PLAN · 1) REQUERIMIENTO USUARIO/FAMILIA', text: d.plan.requerimiento || '[Pendiente]' },
    { key: 'pi_cu', title: 'PLAN · 2) COMPROMISO DEL USUARIO', text: d.plan.compUsuario || '[Pendiente]' },
    { key: 'pi_ce', title: 'PLAN · 3) COMPROMISO DEL EQUIPO', text: d.plan.compEquipo || '[Pendiente]' },
    { key: 'pi_og', title: 'PLAN · 4) OBJETIVO GENERAL', text: d.plan.objGeneral || '[Pendiente]' },
    { key: 'pi_oe', title: 'PLAN · 5) OBJETIVOS ESPECÍFICOS (SMART)', text: objEspText },
    { key: 'tto', title: 'TRATAMIENTO E INDICACIONES', text: tratamientoText }
  ];
}

function buildCompletePlainDocument(d, sections) {
  const svHeader = `REGISTRO ATENCIÓN APS · INGRESO INTEGRAL ECICEP 2026
FECHA: ${formatDateCL(d.fechaIngreso) || formatDateCL(todayISO(0))} | ACTIVIDADES: ${d.actividades}
SIGNOS VITALES: PS ${d.sv.ps || '--'} | PD ${d.sv.pd || '--'} | C.Cint ${d.sv.cc || '--'} | Peso ${d.sv.peso || '--'} kg | Talla ${d.sv.talla || '--'} cm | IMC ${d.sv.imc || '--'} (${d.sv.dni || '--'}) | Pulso ${d.sv.pulso || '--'} lpm
========================================================================`;
  return svHeader + '\n\n' + sections.map((s) => `[${s.title}]\n${s.text}`).join('\n\n------------------------------------------------------------------------\n\n');
}

function renderCesfamDocument(d, sections) {
  const wrap = $('cesfam-doc-blocks');
  const svCard = `
    <div class="doc-block">
      <div class="doc-block-head"><span class="doc-block-title">SIGNOS VITALES</span></div>
      <div class="sv-table-wrap">
        <table class="sv-table">
          <thead><tr><th>PA</th><th>C.Cint</th><th>Peso</th><th>Talla</th><th>IMC</th><th>DNI</th><th>Pulso</th><th>HGT</th></tr></thead>
          <tbody><tr>
            <td>${d.sv.ps || '--'}/${d.sv.pd || '--'}</td>
            <td>${d.sv.cc || '--'}</td>
            <td>${d.sv.peso || '--'}</td>
            <td>${d.sv.talla || '--'}</td>
            <td>${d.sv.imc ? String(d.sv.imc).replace('.', ',') : '--'}</td>
            <td>${esc(d.sv.dni || '--')}</td>
            <td>${d.sv.pulso || '--'}</td>
            <td>${d.sv.hgt || '--'}</td>
          </tr></tbody>
        </table>
      </div>
    </div>
  `;

  wrap.innerHTML = svCard + sections.map((s) => `
    <div class="doc-block">
      <div class="doc-block-head">
        <span class="doc-block-title">${esc(s.title)}</span>
        <div class="btn-group no-print">
          <button type="button" data-insert-key="${s.key}" class="btn-primary btn-xs" title="Inserta directo en el recuadro donde hiciste clic en el CESFAM">Insertar</button>
          <button type="button" data-copy-key="${s.key}" class="btn-xs">Copiar</button>
        </div>
      </div>
      <pre class="doc-pre">${esc(s.text)}</pre>
    </div>
  `).join('');

  wrap.querySelectorAll('button[data-insert-key]').forEach((b) => {
    b.addEventListener('click', () => {
      const sec = sections.find((x) => x.key === b.dataset.insertKey);
      if (sec) insertIntoCesfamTab(sec.text, sec.title);
    });
  });
  wrap.querySelectorAll('button[data-copy-key]').forEach((b) => {
    b.addEventListener('click', () => {
      const sec = sections.find((x) => x.key === b.dataset.copyKey);
      if (sec) copyText(sec.text, `Copiado: ${sec.title}`);
    });
  });
}

function renderPatientHandout(d) {
  const smartLi = d.plan.smartGoals.filter((g) => g.texto.trim())
    .map((g) => `<li><strong>${esc(g.texto)}</strong>${g.plazo ? ` (${esc(g.plazo)})` : ''}</li>`)
    .join('') || '<li class="muted">Defina objetivos específicos en el Plan Integral.</li>';

  const derivLi = d.c16None
    ? '<li>Continuar controles habituales según indicación del equipo.</li>'
    : (d.derivations.length
        ? d.derivations.map((x) => `<li><strong>${esc(x.prof)}</strong> (${esc(x.plazo || 'próxima hora')}): ${esc(x.motivo || 'Control')}</li>`).join('')
        : '<li class="muted">Sin derivaciones registradas.</li>');

  const alarms = state.lastAiPlan?.signosAlarma?.length
    ? state.lastAiPlan.signosAlarma
    : ['Dolor opresivo en el pecho o falta de aire súbita', 'Mareo intenso, sudoración fría o confusión (baja de azúcar)', 'Herida o enrojecimiento en pies que no cicatriza'];

  $('patient-handout').innerHTML = `
    <div><strong>Mi Plan de Cuidado Integral (ECICEP)</strong> · ${formatDateCL(d.fechaIngreso)}</div>
    <div><strong>Prioridad:</strong> ${esc(d.c3Necesidad || 'Controlar su salud con acompañamiento del equipo.')}</div>
    <div><strong>Metas acordadas:</strong><ul class="ai-list">${smartLi}</ul></div>
    <div><strong>Compromisos y medicamentos:</strong><div style="white-space:pre-line">${esc(d.plan.compUsuario || 'Tomar sus medicamentos todos los días según receta.')}</div></div>
    <div><strong>Próximos controles:</strong><ul class="ai-list">${derivLi}</ul></div>
    <div class="subbox"><strong class="text-error">Signos de alarma (acudir a Urgencias / SAPU / SAR):</strong><ul class="ai-list">${alarms.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>
  `;
}

function updateAll() {
  const d = collectData();

  const vBar = $('vitals-summary');
  const vp = [];
  if (d.sv.imc) vp.push(`IMC: <strong>${String(d.sv.imc).replace('.', ',')}</strong> (${d.sv.dni})`);
  if (d.sv.ps && d.sv.pd) {
    const hi = d.sv.ps >= 140 || d.sv.pd >= 90;
    vp.push(`<span class="${hi ? 'text-error' : 'text-success'}"><strong>PA ${d.sv.ps}/${d.sv.pd}</strong> ${hi ? '⚠' : '✓'}</span>`);
  }
  vBar.innerHTML = vp.join(' · ');
  vBar.classList.toggle('hidden', !vp.length);

  const ercBar = $('erc-bar');
  if (d.lab.vfg) {
    ercBar.innerHTML = `<strong>ERC:</strong> VFG ${d.lab.vfg} ml/min/1.73m² · ${d.lab.vfg >= 60 ? 'VFG ≥60 (control VFG y RAC anual)' : 'VFG <60 (evaluar ERC y nefroprotección)'}`;
    ercBar.classList.remove('hidden');
  } else {
    ercBar.classList.add('hidden');
  }

  const items = evaluateEcicep19(d);
  const passed = items.filter((i) => i.ok).length;
  const pct = Math.round((passed / 19) * 100);

  const sb = $('score-badge');
  sb.textContent = `${passed}/19 (${pct}%)`;
  sb.className = pct === 100 ? 'text-success' : pct >= 70 ? 'text-primary' : 'text-warning';
  $('score-progress-bar').style.width = `${pct}%`;
  $('audit-tab-score').textContent = `${passed}/19 (${pct}%)`;

  const sc = (sec) => {
    const sub = items.filter((i) => i.sec === sec);
    return `${sub.filter((i) => i.ok).length}/${sub.length}`;
  };
  $('badge-s1').textContent = sc('sec-sv');
  $('badge-s2').textContent = sc('sec-anam');
  $('badge-s3').textContent = sc('sec-ef');
  $('badge-s4').textContent = sc('sec-plan');

  $('audit-checklist').innerHTML = items.map((it) => `
    <button type="button" data-jump="${it.sec}" class="audit-item">
      <span class="mono ${it.ok ? 'text-success' : 'text-error'}" style="font-weight:700">${it.ok ? '✓' : '✕'}</span>
      <span style="flex:1"><span class="code-tag">N°${it.n}</span> ${esc(it.label)}</span>
      <span class="mono ${it.ok ? 'text-success' : 'muted'}">${it.ok ? '1' : '0'}</span>
    </button>
  `).join('');

  $('audit-checklist').querySelectorAll('button[data-jump]').forEach((b) => {
    b.addEventListener('click', () => {
      switchTab('ficha');
      const det = $(b.dataset.jump);
      if (det) { det.open = true; det.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });
  });

  const sections = buildCesfamSections(d);
  renderCesfamDocument(d, sections);
  renderPatientHandout(d);
}

/* ============================================================================
 * GEMINI AI ENGINE + LOCAL MINSAL/GES FALLBACK
 * ========================================================================== */
function buildAnonymizedPrompt(d) {
  return `Eres un copiloto clínico experto en Atención Primaria de Salud (APS) de Chile, estrategia ECICEP 2026 y guías clínicas vigentes (MINSAL/GES Chile, ADA 2025, ESC/ESH 2024, KDIGO, GINA/GOLD).

Analiza este caso ANONIMIZADO y devuelve ÚNICAMENTE un JSON válido (sin texto fuera del JSON) listo para los 5 recuadros oficiales del PLAN INTEGRAL CESFAM:
{
  "resumenClinico": "string breve (2-3 líneas)",
  "alertasSeguridad": ["alerta clínica concreta: meta LDL según RCV, PA/HbA1c, adherencia, interacciones fitoterapia, VFG"],
  "revisionIndicaciones": [
    { "area": "string", "guia": "string (ej. MINSAL GES DM2 / ADA 2025)", "sugerencia": "string accionable para validar por el clínico" }
  ],
  "requerimientoUsuario": "texto breve para REQUERIMIENTO DEL USUARIO Y/O FAMILIA",
  "compromisoUsuario": "texto con viñetas (-) para COMPROMISO DEL USUARIO",
  "compromisoEquipo": "texto estructurado para COMPROMISO DEL EQUIPO",
  "objetivoGeneral": "Objetivo 1 (...): ...\\nObjetivo 2 (...): ...\\nObjetivo 3 (...): ...",
  "objetivosEspecificos": [
    { "texto": "objetivo específico SMART realista y medible", "plazo": "ej. 1 a 3 meses" }
  ],
  "derivacionesSugeridas": [
    { "prof": "uno de: NUTRICIONISTA, PSICÓLOGO, ENFERMERA, MÉDICO, QUÍMICO FARMACÉUTICO, TRABAJADOR SOCIAL, KINESIÓLOGO, PODÓLOGA, ODONTÓLOGO", "plazo": "ej. MARZO 2027", "motivo": "string breve" }
  ],
  "gestionCaso": { "requiere": false, "motivo": "justificación breve", "responsable": "", "duracion": "" },
  "seguimientoTelefonico": { "requiere": false, "motivo": "", "responsable": "", "duracion": "" },
  "examenesSugeridos": ["examen 1", "examen 2"],
  "indicacionesPaciente": ["consejo práctico 1", "consejo 2"],
  "signosAlarma": ["signo 1", "signo 2", "signo 3"]
}

DATOS ANONIMIZADOS:
- Edad/Sexo: ${d.age || 'ND'} años, ${d.sex} | Categoría: ${d.gLevel} | RCV: ${d.rcv}
- Diagnósticos: ${d.c5Morbidos || d.dxHipotesis || 'ND'} | Salud Mental: ${d.c5Sm || 'ND'}
- Motivo: ${d.c2Motivo || 'ND'} | Preocupación principal: ${d.c3Necesidad || 'ND'}
- Signos vitales: PA ${d.sv.ps || '?'}/${d.sv.pd || '?'} mmHg, FC ${d.sv.pulso || '?'}, IMC ${d.sv.imc || '?'} (${d.sv.dni || '?'}), CC ${d.sv.cc || '?'} cm
- Exámenes: HbA1c ${d.lab.hba1c || 'ND'}, LDL ${d.lab.ldl || 'ND'}, TG ${d.lab.tg || 'ND'}, Crea ${d.lab.crea || 'ND'}, VFG ${d.lab.vfg || 'ND'}, RAC ${d.lab.rac || 'ND'}, Otros: ${d.lab.otros || 'ND'}
- Fármacos vigentes: ${d.c6Meds || 'ND'}
- Adherencia: Stock=${d.c6Stock || 'ND'}, Olvidos=${d.c6Olvidos || 'ND'}, Estrategia=${d.c6Estrategia || 'ND'}, Fitoterapia=${d.c6Fito || 'ND'}
- SIFE: S=${d.c7S || 'ND'} | I=${d.c7I || 'ND'} | F=${d.c7F || 'ND'} | E=${d.c7E || 'ND'}
- Red familiar: ${d.c8Fam || 'ND'} | Social/DSS: ${d.c9Soc || 'ND'}
- Hábitos: Tabaco=${d.c10Tabaco}, Alcohol=${d.c10Oh}, Act. Física=${d.c10Af}, Fisiol/Alim=${d.c10Fisio}`;
}

function generateLocalPlan(d) {
  const txt = `${d.c5Morbidos} ${d.dxHipotesis} ${d.c5Sm}`.toLowerCase();
  const meds = d.c6Meds.toLowerCase();
  const fito = d.c6Fito.toLowerCase();
  const alertas = [];
  const revisiones = [];
  const derivs = [];
  const examenes = [];
  const smart = [];
  const objGen = [];
  const compUser = [];

  const hasDM = txt.includes('diabet') || txt.includes('dm');
  const hasHTA = txt.includes('hipert') || txt.includes('hta');
  const hasSM = txt.includes('adaptat') || txt.includes('depres') || txt.includes('ansied');
  const ldlNum = parseFloat(String(d.lab.ldl).replace(',', '.'));
  const hba1cNum = parseFloat(String(d.lab.hba1c).replace(',', '.'));

  if (d.sv.ps >= 140 || d.sv.pd >= 90) {
    alertas.push(`PA elevada (${d.sv.ps}/${d.sv.pd} mmHg): realizar perfil de PA y verificar adherencia y consumo de sodio.`);
  }
  if (d.rcv === 'ALTO' && !isNaN(ldlNum) && ldlNum >= 70) {
    alertas.push(`LDL ${ldlNum} mg/dL fuera de meta para RCV ALTO (<70 mg/dL): validar adherencia a estatina de alta intensidad y plan nutricional.`);
    revisiones.push({
      area: 'Dislipidemia y RCV Alto',
      guia: 'MINSAL PSCV / ESC 2024',
      sugerencia: 'En DM2 con RCV Alto la meta LDL es <70 mg/dL (reducción ≥50%). Revisar toma nocturna de Atorvastatina y reevaluar perfil lipídico en 3 meses.'
    });
  }
  if (hasDM) {
    revisiones.push({
      area: 'Diabetes Mellitus Tipo 2',
      guia: 'MINSAL GES DM2 / ADA 2025',
      sugerencia: (!isNaN(hba1cNum) && hba1cNum < 7)
        ? `HbA1c en meta (${hba1cNum}%): mantener Metformina XR, vigilar tolerancia GI y sostener alimentación, ejercicio, pie diabético y fondo de ojo anual.`
        : `HbA1c fuera de meta (${d.lab.hba1c || 'pendiente'}): reforzar adherencia, ordenamiento alimentario y evaluar ajuste terapéutico.`
    });
    examenes.push('HbA1c y perfil lipídico en 3 meses', 'VFG y RAC anual', 'Evaluación pie diabético y fondo de ojo anual');
  }
  if (hasHTA) {
    revisiones.push({ area: 'Hipertensión Arterial', guia: 'MINSAL GES HTA', sugerencia: 'Meta <140/90 mmHg (o <130/80 si bien tolerado en RCV alto), vigilar adherencia y función renal/ELP anual.' });
  }
  if (hasSM) {
    revisiones.push({
      area: 'Salud Mental',
      guia: 'MINSAL Depresión / ECICEP',
      sugerencia: meds.includes('sertralina')
        ? 'Con Sertralina: evaluar respuesta clínica, adherencia, tolerancia y continuidad con Psicología.'
        : 'Coordinar evaluación psicológica para afrontamiento emocional de condición crónica.'
    });
    derivs.push({ prof: 'PSICÓLOGO', plazo: monthYearES(90), motivo: 'Acompañamiento emocional y afrontamiento de condición crónica' });
  }
  if (fito.includes('san juan')) {
    alertas.push('Interacción crítica: Hierba de San Juan con Sertralina/estatinas/antihipertensivos (riesgo serotoninérgico y pérdida de eficacia).');
  }
  if (fito.includes('diurét') || fito.includes('cola de caballo')) {
    alertas.push('Precaución fitoterapia: infusiones diuréticas pueden favorecer deshidratación o hipotensión.');
  }

  if (d.sv.imc >= 25 || hasDM || d.c10Fisio.toLowerCase().includes('irregular')) {
    objGen.push('Objetivo 1 (Alimentación): Mejorar la organización de las comidas y prevenir mayor aumento de peso mediante horarios regulares y reducción de procesados.');
    smart.push({ texto: 'Ordenar horarios de alimentación (3 comidas + 2 colaciones diarias) evitando ayunos prolongados y reduciendo pan, azúcar y ultraprocesados, con seguimiento nutricional', plazo: '1 a 3 meses' });
    compUser.push('- Realizar 3 comidas + 2 colaciones diarias en horarios regulares evitando ayunos prolongados y reduciendo pan, azúcar, frituras, ultraprocesados y sal.');
    derivs.push({ prof: 'NUTRICIONISTA', plazo: monthYearES(90), motivo: 'Plan alimentario realista para control metabólico y peso' });
  }

  const lowAdh = d.c6Olvidos.includes('1-2') || d.c6Olvidos.includes('3') || d.c6Olvidos.includes('RAM');
  objGen.push(`Objetivo ${objGen.length + 1} (Adherencia): ${lowAdh ? 'Fortalecer la adherencia farmacológica eliminando olvidos semanales.' : 'Mantener una adherencia farmacológica del 100% al esquema diario indicado.'}`);
  smart.push({ texto: lowAdh ? 'Usar pastillero semanal y alarma diaria para lograr 0 olvidos por semana, revisando RAM en el próximo control' : 'Cumplir diariamente con el tratamiento indicado sin modificar dosis por cuenta propia, indagando RAM en próximo control', plazo: '3 meses' });
  compUser.push('- Tomar diariamente sus fármacos indicados sin modificar dosis por cuenta propia.');
  if (lowAdh) {
    alertas.push(`Adherencia subóptima (${d.c6Olvidos}): implementar pastillero/alarma y derivar a Químico Farmacéutico.`);
    derivs.push({ prof: 'QUÍMICO FARMACÉUTICO', plazo: monthYearES(30), motivo: 'Conciliación farmacoterapéutica y apoyo en adherencia' });
  }

  if (!d.c10Af || d.c10Af.includes('NO REALIZA') || d.c10Af.includes('IRREGULAR')) {
    objGen.push(`Objetivo ${objGen.length + 1} (Actividad física): Aumentar progresivamente la actividad física semanal según tolerancia y disponibilidad laboral.`);
    smart.push({ texto: 'Incorporar actividad física segura iniciando con 15 minutos de caminata suave (o caminadora en hogar), 3 veces por semana, aumentando según tolerancia', plazo: '1 a 3 meses' });
    compUser.push('- Iniciar caminatas suaves de 15 minutos al menos 3 días por semana con calzado seguro, aumentando progresivamente.');
  }

  derivs.push({ prof: 'ENFERMERA', plazo: monthYearES(180), motivo: 'Control de programa, pie diabético y evaluación de metas ECICEP' });
  derivs.push({ prof: 'MÉDICO', plazo: monthYearES(270), motivo: 'Control médico integral con exámenes de seguimiento' });

  const needGC = d.gLevel === 'G3' || lowAdh;
  return {
    source: 'Motor Clínico Local (MINSAL / GES / ECICEP 2026)',
    resumenClinico: `Usuario/a ${d.age ? `${d.age} años` : ''} (${d.gLevel}, RCV ${d.rcv}) con ${d.c5Morbidos || 'condición crónica'}. Prioridad: "${d.c3Necesidad || 'control metabólico'}". Plan en 3 ejes realistas: alimentación, adherencia y actividad física.`,
    alertasSeguridad: alertas.length ? alertas : ['Sin alertas críticas agudas; mantener control metabólico y tamizaje anual.'],
    revisionIndicaciones: revisiones.length ? revisiones : [{ area: 'ECICEP Integral', guia: 'Orientación ECICEP MINSAL', sugerencia: 'Mantener seguimiento multidisciplinario y vigencia de exámenes.' }],
    requerimientoUsuario: 'Requiere apoyo práctico para ordenar su alimentación, mantener adherencia farmacológica e iniciar actividad física de forma segura.',
    compromisoUsuario: `El usuario se compromete a participar activamente en su proceso de cuidado integral bajo la estrategia ECICEP, manteniendo:\n${compUser.join('\n')}`,
    compromisoEquipo: `Brindar información clara, basada en evidencia y libre de alarmismo sobre sus diagnósticos, control metabólico y manejo de RCV.\nAcompañar el ordenamiento alimentario y el plan de actividad física progresiva de forma realista.\n- Gestionar las derivaciones pertinentes (${derivs.slice(0, 4).map((x) => x.prof.toLowerCase()).join(', ')}).`,
    objetivoGeneral: objGen.slice(0, 3).join('\n'),
    objetivosEspecificos: smart.slice(0, 3),
    derivacionesSugeridas: derivs.slice(0, 4),
    gestionCaso: {
      requiere: needGC,
      motivo: needGC ? 'Alto riesgo / necesidad de coordinación multidisciplinaria' : 'Cuenta con red de apoyo familiar suficiente y buena adherencia al tratamiento farmacológico.',
      responsable: needGC ? 'Enfermera gestora' : '',
      duracion: needGC ? '3 meses' : ''
    },
    seguimientoTelefonico: {
      requiere: lowAdh || d.gLevel === 'G3',
      motivo: (lowAdh || d.gLevel === 'G3') ? 'Verificar adherencia y tolerancia farmacológica' : '',
      responsable: (lowAdh || d.gLevel === 'G3') ? 'TENS / Enfermera' : '',
      duracion: (lowAdh || d.gLevel === 'G3') ? '1 llamado en 15 días' : ''
    },
    examenesSugeridos: examenes.length ? examenes : ['Exámenes metabólicos y función renal según vigencia anual'],
    indicacionesPaciente: ['Mantenga 3 comidas + 2 colaciones en horarios estables.', 'Inicie caminatas suaves de 15 min, 3 veces por semana.', 'Tome sus fármacos a diario sin modificar dosis.'],
    signosAlarma: ['Dolor opresivo en el pecho o falta de aire brusca', 'Sudoración fría, temblores o confusión (hipoglicemia)', 'Heridas o enrojecimiento en pies que no cicatrizan']
  };
}

async function callGemini(d) {
  const { mode, apiKey, model, grounding } = state.config;
  if (mode === 'local' || !apiKey.trim()) {
    return generateLocalPlan(d);
  }

  const payload = {
    contents: [{ role: 'user', parts: [{ text: buildAnonymizedPrompt(d) }] }],
    generationConfig: {
      temperature: 0.25,
      responseMimeType: grounding === 'on' ? undefined : 'application/json'
    }
  };
  if (grounding === 'on') payload.tools = [{ google_search: {} }];

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!resp.ok) {
    const errTxt = await resp.text().catch(() => '');
    throw new Error(`Gemini HTTP ${resp.status}: ${errTxt.slice(0, 110)}`);
  }

  const raw = await resp.json();
  const cand = raw?.candidates?.[0];
  const text = cand?.content?.parts?.map((p) => p.text || '').join('\n') || '';
  const chunks = cand?.groundingMetadata?.groundingChunks || [];
  const links = chunks.filter((c) => c.web?.uri).map((c) => ({ title: c.web.title || c.web.uri, uri: c.web.uri })).slice(0, 5);

  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Gemini no devolvió JSON válido.');
  const parsed = JSON.parse(match[0]);
  parsed.source = `Gemini (${model}${grounding === 'on' ? ' + Google Search' : ''})`;
  parsed.groundingLinks = links;
  return parsed;
}

function renderAiPlan(plan) {
  state.lastAiPlan = plan;
  $('ai-empty-state').classList.add('hidden');
  const box = $('ai-results');
  box.classList.remove('hidden');

  box.innerHTML = `
    <div class="card" style="display:flex;flex-direction:column;gap:9px;">
      <div class="row-between">
        <span class="badge">${esc(plan.source)}</span>
        <button id="btn-apply-plan" type="button" class="btn-primary btn-xs">Aplicar a Ficha CESFAM →</button>
      </div>
      <p style="margin:0;">${esc(plan.resumenClinico)}</p>
      ${plan.alertasSeguridad?.length ? `
        <div class="subbox">
          <strong class="text-warning">Alertas clínicas y metas terapéuticas</strong>
          <ul class="ai-list">${plan.alertasSeguridad.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
        </div>
      ` : ''}
      <div>
        <p class="ai-section-title">Revisión de indicaciones según guías</p>
        <div class="tab-pane" style="gap:6px;">
          ${(plan.revisionIndicaciones || []).map((r) => `
            <div class="ai-guide-card">
              <div class="row-between"><strong>${esc(r.area)}</strong><span class="badge">${esc(r.guia)}</span></div>
              <span class="muted">${esc(r.sugerencia)}</span>
            </div>
          `).join('')}
        </div>
      </div>
      <div>
        <p class="ai-section-title">Objetivos Específicos SMART propuestos</p>
        <div class="tab-pane" style="gap:6px;">
          ${(plan.objetivosEspecificos || []).map((g, i) => `
            <div class="ai-guide-card">
              <strong>Objetivo ${i + 1}: ${esc(g.texto)}</strong>
              <span class="muted">Plazo: ${esc(g.plazo)}</span>
            </div>
          `).join('')}
        </div>
      </div>
      ${plan.examenesSugeridos?.length ? `
        <div><p class="ai-section-title">Exámenes sugeridos</p><ul class="ai-list muted">${plan.examenesSugeridos.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>
      ` : ''}
      ${plan.groundingLinks?.length ? `
        <div><p class="ai-section-title">Fuentes consultadas</p><ul class="ai-list">${plan.groundingLinks.map((l) => `<li><a href="${esc(l.uri)}" target="_blank" rel="noopener" style="color:var(--link)">${esc(l.title)}</a></li>`).join('')}</ul></div>
      ` : ''}
    </div>
  `;

  $('btn-apply-plan').addEventListener('click', () => applyPlanToForm(plan));
  updateAll();
}

function applyPlanToForm(plan) {
  if (plan.requerimientoUsuario) $('pi-requerimiento').value = plan.requerimientoUsuario;
  if (plan.compromisoUsuario) $('pi-comp-usuario').value = plan.compromisoUsuario;
  if (plan.compromisoEquipo) $('pi-comp-equipo').value = plan.compromisoEquipo;
  if (plan.objetivoGeneral) $('pi-obj-general').value = plan.objetivoGeneral;
  if (plan.objetivosEspecificos?.length) {
    state.smartGoals = plan.objetivosEspecificos.slice(0, 3).map((g) => ({
      texto: g.texto || '', plazo: g.plazo || '3 meses', confianza: 8
    }));
    renderSmartGoals();
  }
  if (plan.derivacionesSugeridas?.length) {
    $('c16-none').checked = false;
    $('deriv-container').classList.remove('hidden');
    state.derivations = plan.derivacionesSugeridas.map((x) => ({
      prof: CATALOGS.profesionales.includes(x.prof) ? x.prof : 'ENFERMERA',
      plazo: x.plazo || monthYearES(90),
      motivo: x.motivo || 'Control de programa'
    }));
    renderDerivations();
  }
  if (plan.gestionCaso) {
    $('c18-status').value = plan.gestionCaso.requiere ? 'si' : 'no';
    $('c18-extra').classList.toggle('hidden', !plan.gestionCaso.requiere);
    $('c18-motivo').value = plan.gestionCaso.motivo || '';
    $('c18-resp').value = plan.gestionCaso.responsable || '';
    $('c18-dur').value = plan.gestionCaso.duracion || '';
  }
  if (plan.seguimientoTelefonico) {
    $('c19-status').value = plan.seguimientoTelefonico.requiere ? 'si' : 'no';
    $('c19-extra').classList.toggle('hidden', !plan.seguimientoTelefonico.requiere);
    $('c19-motivo').value = plan.seguimientoTelefonico.motivo || '';
    $('c19-resp').value = plan.seguimientoTelefonico.responsable || '';
    $('c19-dur').value = plan.seguimientoTelefonico.duracion || '';
  }
  updateAll();
  switchTab('doc');
  toast('Plan aplicado · Listo para Insertar o Copiar en CESFAM');
}

/* ============================================================================
 * DEMO CASE, RESET, TIMER, TABS & CONFIG
 * ========================================================================== */
function loadDemoCase() {
  clearForm(false);
  $('f-fecha-ingreso').value = todayISO(0);
  $('pt-age').value = '61';
  $('pt-sex').value = 'Masculino';
  $('f-rcv').value = 'ALTO';
  state.gLevel = 'G2';
  renderGLevel();

  ['DIABETES MELLITUS TIPO 2', 'TRASTORNO ADAPTATIVO CON ÁNIMO DEPRESIVO', 'OBESIDAD'].forEach((c) => state.selectedConditions.add(c));
  document.querySelectorAll('#cond-chips button').forEach((b) => b.classList.toggle('active', state.selectedConditions.has(b.textContent)));

  $('sv-ps').value = '112';
  $('sv-pd').value = '65';
  $('sv-cc').value = '100';
  $('sv-peso').value = '71';
  $('sv-talla').value = '148';
  $('sv-pulso').value = '72';
  $('c11-ras-check').checked = true;

  $('c2-motivo').value = 'ACUDE A CONTROL INTEGRAL ECICEP Y REVISIÓN DE EXÁMENES METABÓLICOS Y RENALES.';
  $('c3-necesidad').value = 'MANTENER SU DIABETES CONTROLADA Y ORDENAR SU ALIMENTACIÓN.';
  $('c5-morbidos').value = 'DIABETES MELLITUS TIPO 2, TRASTORNO ADAPTATIVO CON ÁNIMO DEPRESIVO, OBESIDAD LEVE';
  $('c5-sm').value = 'TRASTORNO ADAPTATIVO CON ÁNIMO DEPRESIVO EN TRATAMIENTO CON SERTRALINA';
  $('c5-fam').value = 'SIN ANTECEDENTES FAMILIARES DE ERC EN PRIMER GRADO.';
  $('c5-qx').value = 'NIEGA CIRUGÍAS PREVIAS. SIN HOSPITALIZACIONES EN EL ÚLTIMO AÑO.';
  $('c5-inm').value = 'INFLUENZA';

  $('c6-meds').value = 'SERTRALINA CM 50 MG 0,5 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL\nMETFORMINA 1000 MG CM XR 1 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL PREALMUERZO\nATORVASTATINA 20 MG 2 UD C/ 24 HORAS POR 30 DIAS **VÍA ORAL EN LA NOCHE';
  $('c6-stock').value = 'SÍ, STOCK COMPLETO AL DÍA';
  $('c6-olvidos').value = '0 DÍAS/SEMANA (BUENA ADHERENCIA)';
  $('c6-estrategia').value = 'ASOCIADO A COMIDAS Y APOYO FAMILIAR';
  $('c6-fito').value = 'NO UTILIZA TERAPIAS COMPLEMENTARIAS NI FITOTERAPIA.';

  $('c7-s').value = 'PREOCUPADO RESPECTO A QUÉ HACER SI SE DESCOMPENSA SU DIABETES.';
  $('c7-i').value = 'CONSIDERA QUE SUS HORARIOS IRREGULARES DE COMIDA DIFICULTAN EL CONTROL.';
  $('c7-f').value = 'AUTOVALENTE EN ACTIVIDADES DIARIAS Y LABORALES; SEDENTARISMO.';
  $('c7-e').value = 'ESPERA GUÍA PRÁCTICA PARA ALIMENTACIÓN Y EJERCICIO SEGURO.';

  $('c8-fam').value = 'VIVE CON SU ESPOSA Y DOS HIJOS. RED DE APOYO FAMILIAR (INCLUYENDO HERMANOS) DISPONIBLE.';
  $('c9-soc').value = 'ACTIVO LABORALMENTE, VIVIENDA CON SERVICIOS BÁSICOS, SIN BARRERAS DE ACCESO. PARTICIPACIÓN SOCIAL: NO.';

  $('c10-tabaco').value = 'NO';
  $('c10-oh').value = 'OCASIONAL (1 A 2 UD). AUDIT 02 PUNTOS';
  $('c10-af-sel').value = 'NO REALIZA ACTUALMENTE (SEDENTARIO, 0 MIN/SEM)';
  $('c10-af-det').value = 'DISPONE DE CAMINADORA EN EL HOGAR';
  $('c10-fisio').value = 'DEPOSICIONES DIARIAS; APETITO Y HORARIOS IRREGULARES DE ALIMENTACIÓN.';

  $('lab-hba1c').value = '6.7%';
  $('lab-ldl').value = '129.6';
  $('lab-tg').value = '153.8';
  $('lab-crea').value = '0.71';
  $('lab-vfg').value = '112.8';
  $('lab-rac').value = '<30 mg/g';
  $('f-examenes').value = 'CT 199 · HDL 38.6 · ECG NORMAL · FONDO DE OJO EXTRASISTEMA ANEXADO.';

  $('dx-hipotesis').value = 'DIABETES MELLITUS TIPO 2\nTRASTORNO ADAPTATIVO CON ÁNIMO DEPRESIVO';
  $('dx-ges').value = 'DIABETES MELLITUS TIPO 2 — TRATAMIENTO GES\nTRASTORNO ADAPTATIVO C/ ÁNIMO DEPRESIVO';

  updateAll();
  toast('Caso demo cargado · Pasa a "2. Plan IA" para generar el Plan Integral');
}

function clearForm(showToast = true) {
  state.selectedConditions.clear();
  state.gLevel = 'G2';
  state.smartGoals = [{ texto: '', plazo: '1 mes', confianza: 8 }];
  state.derivations = [];
  state.lastAiPlan = null;

  const keep = new Set(['c1-text', 'f-actividad', 'c5-alergias', 'c5-inm', 'f-sintomas', 'c10-tabaco', 'ef-general', 'ef-cardio', 'ef-abdo', 'ef-eeii', 'f-accion']);
  document.querySelectorAll('#pane-ficha input[type="text"], #pane-ficha input[type="number"], #pane-ficha textarea').forEach((el) => {
    if (!keep.has(el.id)) el.value = '';
  });
  $('f-fecha-ingreso').value = todayISO(0);
  $('c6-stock').value = '';
  $('c6-olvidos').value = '';
  $('c6-estrategia').value = '';
  $('c10-af-sel').value = '';
  $('c18-status').value = 'no';
  $('c19-status').value = 'no';
  $('c18-extra').classList.add('hidden');
  $('c19-extra').classList.add('hidden');
  $('c16-none').checked = false;
  $('deriv-container').classList.remove('hidden');
  document.querySelectorAll('#cond-chips button').forEach((b) => b.classList.remove('active'));

  renderGLevel();
  renderSmartGoals();
  renderDerivations();
  $('ai-results').classList.add('hidden');
  $('ai-empty-state').classList.remove('hidden');
  resetTimer();
  updateAll();
  if (showToast) toast('Ficha limpia para nuevo paciente');
}

function updateTimerUI() {
  const s = state.timer.seconds;
  const el = $('timer-display');
  el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')} / 15:00`;
  el.className = `timer-clock mono ${s > 900 ? 'text-error' : s > 720 ? 'text-warning' : ''}`;
  let phase = 'Fase 1: Encuadre';
  if (s >= 180 && s < 480) phase = 'Fase 2: Anamnesis';
  else if (s >= 480 && s < 720) phase = 'Fase 3: Plan IA/SMART';
  else if (s >= 720 && s <= 900) phase = 'Fase 4: Insertar CESFAM';
  else if (s > 900) phase = 'Excedido (>15m)';
  $('timer-phase').textContent = phase;
}

function toggleTimer() {
  if (state.timer.running) {
    clearInterval(state.timer.interval);
    state.timer.running = false;
    $('btn-timer-toggle').textContent = 'Seguir';
  } else {
    state.timer.running = true;
    $('btn-timer-toggle').textContent = 'Pausar';
    state.timer.interval = setInterval(() => { state.timer.seconds += 1; updateTimerUI(); }, 1000);
  }
}

function resetTimer() {
  clearInterval(state.timer.interval);
  state.timer.running = false;
  state.timer.seconds = 0;
  $('btn-timer-toggle').textContent = 'Iniciar';
  updateTimerUI();
}

function switchTab(tab) {
  document.querySelectorAll('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  ['ficha', 'ia', 'doc', 'audit'].forEach((t) => $(`pane-${t}`).classList.toggle('hidden', t !== tab));
}

function refreshConfigBadge() {
  const { mode, apiKey, model, grounding } = state.config;
  if (mode === 'direct' && apiKey.trim()) {
    $('gemini-dot').className = 'dot dot-ok';
    $('gemini-status').textContent = model.replace('gemini-', '');
    $('gen-mode-hint').textContent = `Gemini ${model} (${grounding === 'on' ? 'búsqueda guías ON' : 'estándar'})`;
  } else {
    $('gemini-dot').className = 'dot dot-warn';
    $('gemini-status').textContent = 'Local';
    $('gen-mode-hint').textContent = 'Sin API Key: Motor Clínico Local MINSAL';
  }
}

function openConfigModal() {
  $('cfg-mode').value = state.config.mode;
  $('cfg-apikey').value = state.config.apiKey;
  $('cfg-model').value = state.config.model;
  $('cfg-grounding').value = state.config.grounding;
  $('cfg-direct-fields').classList.toggle('hidden', state.config.mode !== 'direct');
  $('config-modal').classList.remove('hidden');
}

/* ============================================================================
 * BOOTSTRAP & EVENT WIRING
 * ========================================================================== */
async function bootstrap() {
  const savedCfg = await storageGet('ecicep_gemini_cfg');
  if (savedCfg) state.config = { ...state.config, ...savedCfg };

  initChips();
  renderSmartGoals();
  renderDerivations();
  refreshConfigBadge();
  updateTimerUI();
  updateAll();

  $('pane-ficha').addEventListener('input', updateAll);
  $('pane-ficha').addEventListener('change', updateAll);

  $('btn-fill-ant-neg').addEventListener('click', () => {
    if (!$('c5-sm').value.trim()) $('c5-sm').value = 'SIN ANTECEDENTES DE SALUD MENTAL';
    if (!$('c5-fam').value.trim()) $('c5-fam').value = 'SIN ANTECEDENTES FAMILIARES DE RELEVANCIA';
    if (!$('c5-qx').value.trim()) $('c5-qx').value = 'NIEGA CIRUGÍAS PREVIAS. SIN HOSPITALIZACIONES EN EL ÚLTIMO AÑO.';
    updateAll();
  });

  $('btn-add-smart').addEventListener('click', () => {
    if (state.smartGoals.length < 3) {
      state.smartGoals.push({ texto: '', plazo: '3 meses', confianza: 8 });
      renderSmartGoals();
      updateAll();
    }
  });

  $('btn-add-deriv').addEventListener('click', () => {
    state.derivations.push({ prof: 'NUTRICIONISTA', plazo: monthYearES(90), motivo: '' });
    renderDerivations();
    updateAll();
  });

  $('c16-none').addEventListener('change', (e) => {
    $('deriv-container').classList.toggle('hidden', e.target.checked);
    updateAll();
  });
  $('c18-status').addEventListener('change', (e) => {
    $('c18-extra').classList.toggle('hidden', e.target.value !== 'si');
    updateAll();
  });
  $('c19-status').addEventListener('change', (e) => {
    $('c19-extra').classList.toggle('hidden', e.target.value !== 'si');
    updateAll();
  });

  document.querySelectorAll('.nav-tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $('btn-score').addEventListener('click', () => switchTab('audit'));
  $('btn-goto-ai').addEventListener('click', () => switchTab('ia'));

  $('btn-open-tab').addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.runtime) {
      chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel.html') });
    } else {
      window.open(window.location.href, '_blank');
    }
  });

  $('btn-timer-toggle').addEventListener('click', toggleTimer);
  $('btn-timer-reset').addEventListener('click', resetTimer);
  $('btn-demo').addEventListener('click', loadDemoCase);
  $('btn-clear').addEventListener('click', () => clearForm(true));
  $('btn-config').addEventListener('click', openConfigModal);
  $('btn-open-config-inline').addEventListener('click', openConfigModal);

  $('cfg-mode').addEventListener('change', (e) => $('cfg-direct-fields').classList.toggle('hidden', e.target.value !== 'direct'));
  $('btn-close-config').addEventListener('click', () => $('config-modal').classList.add('hidden'));
  $('btn-cancel-config').addEventListener('click', () => $('config-modal').classList.add('hidden'));
  $('btn-save-config').addEventListener('click', async () => {
    state.config = {
      mode: $('cfg-mode').value,
      apiKey: $('cfg-apikey').value.trim(),
      model: $('cfg-model').value,
      grounding: $('cfg-grounding').value
    };
    await storageSet('ecicep_gemini_cfg', state.config);
    refreshConfigBadge();
    $('config-modal').classList.add('hidden');
    toast('Configuración guardada en Chrome');
  });

  $('btn-generate').addEventListener('click', async () => {
    const btn = $('btn-generate');
    btn.disabled = true;
    $('gen-btn-label').textContent = 'Consultando guías clínicas...';
    const d = collectData();
    try {
      const plan = await callGemini(d);
      renderAiPlan(plan);
      toast('Plan IA generado · Pulsa "Aplicar a Ficha CESFAM"');
    } catch (err) {
      const fb = generateLocalPlan(d);
      fb.source = `Motor Local (fallback: ${err.message.slice(0, 50)})`;
      renderAiPlan(fb);
      toast('Error Gemini API; se aplicó Motor Local MINSAL');
    } finally {
      btn.disabled = false;
      $('gen-btn-label').textContent = 'Generar Plan IA y Revisión de Guías';
    }
  });

  $('btn-copy-all-doc').addEventListener('click', () => {
    const d = collectData();
    copyText(buildCompletePlainDocument(d, buildCesfamSections(d)), 'Documento CESFAM completo copiado');
  });

  $('btn-download-txt').addEventListener('click', () => {
    const d = collectData();
    const txt = buildCompletePlainDocument(d, buildCesfamSections(d));
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Registro_Atencion_ECICEP_${todayISO(0)}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $('btn-print-doc').addEventListener('click', () => window.print());
  $('btn-copy-patient').addEventListener('click', () => copyText($('patient-handout').innerText, 'Hoja del paciente copiada'));
  $('btn-print-patient').addEventListener('click', () => window.print());
}

bootstrap();
