// content/split-agent.js - Universal content script with robust form filling & role detection

(async function () {
  if (window.__SPLITSYNC_AGENT_LOADED) return;
  // Only activate inside embedded split-view frames (do nothing on normal top-level tabs)
  if (window === window.top) return;
  window.__SPLITSYNC_AGENT_LOADED = true;

  // Determine role based on port, form presence, or name
  let role = 'none';

  if (window.name === 'splitsync_left' || window.name === 'leftFrame' || window.location.port === '9090' || window.location.port === '9093' || window.location.href.includes('schoolManagement') || window.location.href.includes('source') || window.location.href.includes('grades') || window.location.href.includes('yoklama')) {
    role = 'left';
  } else if (window.name === 'splitsync_right' || window.name === 'rightFrame' || window.location.port === '8090' || window.location.port === '9092' || window.location.href.includes('e-okul') || window.location.href.includes('eokul') || window.location.href.includes('target') || window.location.href.includes('grading')) {
    role = 'right';
  } else if (document.querySelector('form')) {
    role = 'right';
  } else {
    role = 'left';
  }

  console.log(`[SplitSync Agent] Active as [${role.toUpperCase()}] on:`, window.location.href);

  function clean(str) {
    return typeof str === 'string' ? str.replace(/\s+/g, ' ').trim() : '';
  }

  function showToast(message, isError = false) {
    let toast = document.getElementById('splitsync-frame-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'splitsync-frame-toast';
      toast.className = 'splitsync-frame-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = (isError ? '⚠️ ' : '✅ ') + message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
  }

  // ==========================================
  // SOURCE DISCOVERY
  // ==========================================
  function extractElementValue(el, attr) {
    if (!el) return '';
    if (attr && attr !== 'textContent' && attr !== 'value') {
      return el.getAttribute(attr) || '';
    }
    if ('value' in el && el.value !== undefined && el.tagName !== 'BUTTON') {
      return el.value;
    }
    return clean(el.innerText || el.textContent || '');
  }

  function discoverSourceFields() {
    const fields = [];
    const seenKeys = new Set();

    const elements = document.querySelectorAll('[id], [name], [data-field], [data-key]');
    elements.forEach((el) => {
      if (el.id?.startsWith('splitsync') || el.tagName === 'BODY' || el.tagName === 'HTML' || el.tagName === 'TABLE' || el.tagName === 'TBODY' || el.tagName === 'TR') {
        return;
      }
      const key = el.getAttribute('name') || el.id || el.getAttribute('data-field');
      if (!key || seenKeys.has(key) || key.length > 50) return;

      const val = extractElementValue(el);
      if (val && val.length > 0 && val.length < 600) {
        seenKeys.add(key);
        let humanLabel = key.replace(/[-_]/g, ' ');
        humanLabel = humanLabel.charAt(0).toUpperCase() + humanLabel.slice(1);
        fields.push({
          key,
          label: humanLabel,
          value: val,
          selector: el.id ? `#${el.id}` : `[name="${el.getAttribute('name')}"]`
        });
      }
    });

    return fields;
  }

  // ==========================================
  // TARGET INPUTS DISCOVERY
  // ==========================================
  function discoverTargetInputs() {
    const inputs = [];
    const allFormElements = document.querySelectorAll('input, select, textarea');

    allFormElements.forEach((el) => {
      if (el.type === 'hidden' || el.type === 'submit' || el.type === 'button' || el.type === 'reset') {
        return;
      }

      let humanLabel = '';
      if (el.id) {
        const labelFor = document.querySelector(`label[for="${el.id}"]`);
        if (labelFor) humanLabel = clean(labelFor.textContent);
      }
      if (!humanLabel && el.placeholder) humanLabel = el.placeholder;
      if (!humanLabel) humanLabel = el.name ? el.name.replace(/[-_]/g, ' ') : (el.id || 'Field');

      const selector = el.name
        ? `input[name="${el.name}"]`
        : el.id
        ? `#${el.id}`
        : null;

      inputs.push({
        id: el.id || '',
        name: el.name || '',
        tag: el.tagName.toLowerCase(),
        type: el.type || 'text',
        label: humanLabel,
        placeholder: el.placeholder || '',
        selector
      });
    });

    return inputs;
  }

  // ==========================================
  // ROBUST FORM FILLING
  // ==========================================
  function setNativeValue(el, val) {
    try {
      const proto = Object.getPrototypeOf(el);
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(el, val);
      } else {
        el.value = val;
      }
    } catch {
      el.value = val;
    }
  }

  function triggerEvents(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function fillAll(data, mappings = []) {
    let count = 0;
    const lookup = {};
    if (Array.isArray(mappings)) {
      mappings.forEach((m) => {
        if (m.sourceKey && m.targetSelector) lookup[m.sourceKey] = m.targetSelector;
      });
    }

    for (const [k, v] of Object.entries(data)) {
      const targetSelector = lookup[k];
      let el = targetSelector ? document.querySelector(targetSelector) : null;
      if (!el) {
        el = document.querySelector(`input[name="${k}"], input[id="${k}"], #${k}`);
      }

      if (el && v !== undefined) {
        setNativeValue(el, v);
        triggerEvents(el);

        // Highlight filled inputs
        el.style.backgroundColor = '#ecfdf5';
        el.style.borderColor = '#10b981';
        el.style.outline = '2px solid #10b981';
        setTimeout(() => {
          el.style.outline = '';
        }, 1800);

        count++;
      }
    }
    return count;
  }

  // ==========================================
  // CROSS-ORIGIN POSTMESSAGE BRIDGE
  // ==========================================
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent && event.source !== window.top) return;
    if (!event.data || typeof event.data !== 'object') return;

    if (event.data.type === 'SPLITSYNC_DISCOVER_REQUEST') {
      if (role === 'left') {
        const fields = discoverSourceFields();
        window.parent.postMessage({ type: 'SPLITSYNC_LEFT_DISCOVERED', fields }, '*');
      }
      if (role === 'right' || document.querySelector('input')) {
        const inputs = discoverTargetInputs();
        window.parent.postMessage({ type: 'SPLITSYNC_RIGHT_DISCOVERED', inputs }, '*');
      }
    }

    // Always attempt fill if inputs exist on this page
    if (event.data.type === 'SPLITSYNC_DO_FILL' && (role === 'right' || document.querySelector('form, input'))) {
      const count = fillAll(event.data.data || {}, event.data.mappings || []);
      if (count > 0) {
        showToast(`Auto-filled ${count} form field(s)!`);
        window.parent.postMessage({ type: 'SPLITSYNC_FILL_COMPLETED', count }, '*');
      }
    }
  });

  // ==========================================
  // PARENT BRIDGE (used by splitview.js via postMessage)
  // ==========================================
  function isVisibleEl(el) {
    if (el.hidden) return false;
    const cs = window.getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  function detectPageDataType() {
    const href = window.location.href.toLowerCase();
    if (/yoklama|devams[ıi]zl[ıi]k|attendance|absence/.test(href)) {
      return 'absence';
    }
    if (/notlar|not[-_]giri[şs]i|grade|score/.test(href)) {
      return 'scores';
    }

    // 1. Absence / Yoklama DOM indicators
    const hasAbsenceInputs = Boolean(
      document.querySelector('input[id*="chkTamGun"], input[name*="chkTamGun"], input.chk-tamgun, input[data-type="tamgun"], input[id*="chkYarimGun"], input[data-type="sabah"], input.chk-oglen, input.chk-nobet, input.chk-gec')
    );
    const pageText = (document.title || '') + ' ' + (document.body ? (document.body.innerText || '').slice(0, 5000) : '');
    const hasAbsenceText = /devams[ıi]zl[ıi]k|yoklama|attendance|absence|tam\s*g[üu]n|yar[ıi]m\s*g[üu]n|n[öo]bet[çc]i|ge[çc]\s*kalan/i.test(pageText);

    // Look for absence table headers in DOM
    const hasAbsenceHeaders = Array.from(document.querySelectorAll('th, mat-header-cell, [role="columnheader"]')).some(th => {
      const t = clean(th.textContent).toLowerCase();
      return /tam\s*g[üu]n|sabahtan\s*yar[ıi]m|yar[ıi]m\s*g[üu]n|n[öo]bet|ge[çc]/i.test(t);
    });

    if (hasAbsenceInputs || hasAbsenceText || hasAbsenceHeaders) {
      return 'absence';
    }

    // 2. Score / Not DOM indicators
    const hasScoreInputs = Boolean(
      document.querySelector('input[id^="dgListem_txt"], input[data-col], input[name^="score_"], #groups, .g-sinav')
    );
    const hasScoreText = /not\s*giri[şs]i|notlar|grade|exam/i.test(pageText);

    if (hasScoreInputs || hasScoreText) {
      return 'scores';
    }

    return 'unknown';
  }

  function cleanTurkish(str) {
    return String(str || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/[iİıI]/g, 'i')
      .replace(/[çÇ]/g, 'c')
      .replace(/[ğĞ]/g, 'g')
      .replace(/[öÖ]/g, 'o')
      .replace(/[şŞ]/g, 's')
      .replace(/[üÜ]/g, 'u')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isValidSectionName(str) {
    const s = clean(str);
    if (!s || s.length > 50 || s.length < 2) return false;
    const norm = cleanTurkish(s);
    if (/seciniz|bazli|listesi|girisi|yoklama|toplam|ogrenci|tarih|kriter| ders /i.test(norm)) return false;
    if (/^\d{11}$/.test(s) || /^\d+$/.test(s)) return false;
    // Must match either "5-A", "9/D", or "... Sınıf ... Şube ..."
    return /\b\d{1,2}\s*[-/]\s*[a-zA-ZçğıöşüÇĞİÖŞÜ]\b/.test(s) || /s[ıi]n[ıi]f|şube|sube/i.test(s);
  }

  function getPageDate() {
    try {
      // 1. Explicit e-okul text date input
      const eokulTxt = document.getElementById('Us_tarih1_txtTarihGiris');
      if (eokulTxt && eokulTxt.value) return clean(eokulTxt.value);

      // 2. Heading with "YYYY-MM-DD Tarihli Öğrenci Devamsızlık Listesi" or "DD/MM/YYYY Tarihli..."
      const bodyText = document.body ? (document.body.innerText || '') : '';
      const headingDateMatch = bodyText.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\s+Tarihli\s+(?:Öğrenci\s+)?Devamsızlık\s+Listesi/i);
      if (headingDateMatch) return headingDateMatch[1];

      // 3. Summary pane / key-value pair for "Tarih" on leaf/small elements (e.g. "Tarih: 2026-11-09" or label + value)
      const allLabels = document.querySelectorAll('span, div, label, p, dt, th, td');
      for (const el of allLabels) {
        if (el.children.length > 2) continue;
        const txt = clean(el.textContent);
        if (!txt || txt.length > 60) continue;

        const inlineMatch = txt.match(/^(?:devamsızlık\s+tarihi|tarih|date)\s*[:\s]+(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})$/i);
        if (inlineMatch) return inlineMatch[1];

        if (/^tarih\s*:?$/i.test(txt)) {
          const next = el.nextElementSibling;
          if (next) {
            const m = clean(next.textContent).match(/^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})$/);
            if (m) return m[1];
          }
          const parent = el.parentElement;
          if (parent && parent.children.length <= 3) {
            const pm = clean(parent.textContent).match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})/);
            if (pm) return pm[1];
          }
        }
      }

      // 4. Standard date inputs
      const dateInput = document.querySelector(
        'input#tarih, input[name="tarih"], input#Us_tarih1_txtTarihGiris, input[name*="txtTarihGiris"], input[id*="txtTarihGiris"], input[type="date"]'
      );
      if (dateInput && dateInput.value) return clean(dateInput.value);

      // 5. Any date inputs with formatted value
      const anyInputs = document.querySelectorAll('input');
      for (const inp of anyInputs) {
        if (inp.type === 'hidden') continue;
        const v = clean(inp.value);
        if (/^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})$/.test(v)) {
          return v;
        }
      }

      // 6. Existing fallbacks
      const dateSpan = document.querySelector('.tarih, [id*="lblTarih"], [name*="lblTarih"], .frmIc');
      if (dateSpan) {
        const m = dateSpan.textContent.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}-\d{2}-\d{2})/);
        if (m) return m[1];
      }
    } catch (err) {
      console.warn('[SplitSync Agent] getPageDate error:', err);
    }
    return '';
  }

  function isCellChecked(cell) {
    if (!cell) return false;
    // Native checkbox or radio
    const input = cell.querySelector('input[type="radio"], input[type="checkbox"]');
    if (input && input.checked) return true;

    // ARIA roles
    if (cell.getAttribute('role') === 'radio' && cell.getAttribute('aria-checked') === 'true') return true;
    if (cell.getAttribute('role') === 'checkbox' && cell.getAttribute('aria-checked') === 'true') return true;
    const aria = cell.querySelector('[role="radio"][aria-checked="true"], [role="checkbox"][aria-checked="true"]');
    if (aria) return true;

    // Component classes (Angular Material, PrimeNG, Vuetify, custom)
    if (/radio-checked|checkbox-checked|is-checked|\bchecked\b|\bselected\b/i.test(cell.className || '')) return true;
    const activeClass = cell.querySelector('.Mui-checked, .mat-radio-checked, .mat-mdc-radio-checked, .mat-checkbox-checked, .mat-mdc-checkbox-checked, .p-radiobutton-checked, .p-highlight, .is-checked, .checked, .selected, .active, [class*="radio-checked"], [class*="checkbox-checked"], [data-p-highlight="true"], [data-p-checked="true"]');
    if (activeClass) return true;

    // Icon representations
    const txt = clean(cell.textContent);
    if (/radio_button_checked|check_circle|^check$|^checked$/i.test(txt)) return true;

    return false;
  }

  // Layout tables (e.g. e-okul wraps #dgListem in nested <table>s) would otherwise be
  // scanned first and yield duplicate/garbled rows, so try innermost tables first.
  const TABLE_SELECTOR = 'table, mat-table, cdk-table, [role="table"], [role="grid"]';
  function dataTablesInnermostFirst() {
    const all = Array.from(document.querySelectorAll(TABLE_SELECTOR));
    const leaf = all.filter((t) => !t.querySelector(TABLE_SELECTOR));
    const outer = all.filter((t) => t.querySelector(TABLE_SELECTOR));
    return leaf.concat(outer);
  }

  function scanSourceStudents() {
    const students = [];
    const isStudentNo = (str) => /^\d{1,6}$/.test(str);
    const isTCNumber = (str) => /^\d{11}$/.test(str);

    // 1. Scan tables with header-based mapping (supporting standard table, mat-table, etc.)
    const tables = dataTablesInnermostFirst();
    for (const table of tables) {
      const headerRow = table.querySelector('thead tr, tr.mat-mdc-header-row, mat-header-row, cdk-header-row, [role="row"]:first-child, tr:first-child');
      const headerCells = headerRow ? Array.from(headerRow.querySelectorAll('th, td, mat-header-cell, cdk-header-cell, [role="columnheader"], .mat-mdc-header-cell')) : [];

      let colNo = -1;
      let colName = -1;
      let colTc = -1;
      let colTam = -1;
      let colSab = -1;
      let colOgl = -1;
      let colNob = -1;
      let colGec = -1;
      let colStatus = -1;

      headerCells.forEach((th, idx) => {
        const text = cleanTurkish(th.textContent);
        // NOTE: absence columns are checked first. "Nöbetçi" normalizes to "nobetci",
        // which contains "tc" and was previously captured by the T.C. column regex.
        if (/nobet/.test(text)) colNob = idx;
        else if (/tam\s*gun/.test(text)) colTam = idx;
        else if (/sabah/.test(text)) colSab = idx;
        else if (/ogle/.test(text)) colOgl = idx;
        else if (/^gec\b|\bgec$|gec\s*kal/.test(text)) colGec = idx;
        else if (/devamsizlik\s*durumu|^durum/.test(text)) colStatus = idx;
        else if (/okul\s*no|ogrenci\s*no|ogr\s*no|numara|\bno\b/.test(text) && !text.includes('kimlik') && !text.includes('sira')) colNo = idx;
        else if (/ad\s*soyad|adi\s*soyadi|ogrenci\s*adi|\bad\b|isim/.test(text)) colName = idx;
        else if (/^t\.?\s*c\.?(\s|$)|kimlik/.test(text)) colTc = idx;
      });

      let bodyRows = Array.from(table.querySelectorAll('tbody tr, tbody [role="row"]'));
      if (bodyRows.length === 0) {
        const allRows = Array.from(table.querySelectorAll('tr, mat-row, cdk-row, [mat-row], [role="row"]'));
        bodyRows = allRows.filter(r => !r.querySelector('th, mat-header-cell, cdk-header-cell, [role="columnheader"], .mat-mdc-header-cell'));
        if (bodyRows.length === allRows.length && allRows.length > 1) {
          bodyRows = allRows.slice(1);
        }
      }

      bodyRows.forEach((tr) => {
        // Skip header row if inside tbody
        if (tr === headerRow || (tr.querySelector('th') && !tr.querySelector('td'))) return;

        const cells = Array.from(tr.querySelectorAll('td, mat-cell, cdk-cell, [mat-cell], .mat-mdc-cell, [role="cell"], [role="gridcell"]'));
        if (cells.length < 2) return;

        let studentNo = '';
        let studentName = '';

        if (colNo >= 0 && cells[colNo]) studentNo = clean(cells[colNo].textContent);
        if (colName >= 0 && cells[colName]) studentName = clean(cells[colName].textContent);

        // Fallbacks for student number & name
        if (!studentNo) {
          const noEl = tr.querySelector('td.no, [data-no], .student-no');
          if (noEl) studentNo = clean(noEl.dataset?.no || noEl.textContent);
        }
        if (!studentName) {
          const nameEl = tr.querySelector('td.name, .student-name');
          if (nameEl) studentName = clean(nameEl.textContent);
        }

        // Automatic column detection fallback by examining cell text (require adjacent name so row index # is skipped)
        if (!studentNo || !studentName) {
          cells.forEach((td, cIdx) => {
            const txt = clean(td.textContent);
            if (!studentNo && isStudentNo(txt) && !isTCNumber(txt) && cells[cIdx + 1]) {
              const nextTxt = clean(cells[cIdx + 1].textContent);
              if (/[a-zA-ZğüşıöçĞÜŞİÖÇ]{2,}/.test(nextTxt) && !isTCNumber(nextTxt)) {
                studentNo = txt;
                if (!studentName) studentName = nextTxt;
              }
            }
          });
        }

        if (!studentNo) return;

        // Extract scores if present
        const scores = {};
        tr.querySelectorAll('[data-col]').forEach((el) => {
          if (!isVisibleEl(el)) return;
          const v = clean('value' in el ? String(el.value) : el.textContent);
          if (v !== '' && v !== '-') scores[el.getAttribute('data-col')] = v;
        });

        // Determine absence status
        let absence = null;

        // 1. From header-mapped columns
        if (colTam >= 0 && isCellChecked(cells[colTam])) absence = 'tamgun';
        else if (colSab >= 0 && isCellChecked(cells[colSab])) absence = 'sabah';
        else if (colOgl >= 0 && isCellChecked(cells[colOgl])) absence = 'oglen';
        else if (colNob >= 0 && isCellChecked(cells[colNob])) absence = 'nobet';
        else if (colGec >= 0 && isCellChecked(cells[colGec])) absence = 'gec';

        // 2. From standard checkbox classes / data attributes
        if (!absence) {
          const chkTam = tr.querySelector('.chk-tamgun, [data-type="tamgun"], input[id*="chkTamGun"], input[name*="chkTamGun"]');
          const chkSab = tr.querySelector('.chk-sabah, [data-type="sabah"], input[id*="chkYarimGunSabah"], input[name*="chkYarimGunSabah"]');
          const chkOgl = tr.querySelector('.chk-oglen, [data-type="oglen"], input[id*="chkYarimGunOglen"], input[name*="chkYarimGunOglen"]');
          const chkNob = tr.querySelector('.chk-nobet, [data-type="nobet"], input[id*="chkNobet"], input[name*="chkNobet"]');
          const chkGec = tr.querySelector('.chk-gec, [data-type="gec"], input[id*="chkGec"], input[name*="chkGec"]');

          if (chkTam && chkTam.checked) absence = 'tamgun';
          else if (chkSab && chkSab.checked) absence = 'sabah';
          else if (chkOgl && chkOgl.checked) absence = 'oglen';
          else if (chkNob && chkNob.checked) absence = 'nobet';
          else if (chkGec && chkGec.checked) absence = 'gec';
        }

        // 3. From radio inputs inside the row
        if (!absence) {
          const checkedRadios = tr.querySelectorAll('input[type="radio"]:checked, [role="radio"][aria-checked="true"]');
          checkedRadios.forEach((r) => {
            const nameOrId = (r.name || '' + r.id || '' + r.dataset?.type || '').toLowerCase();
            if (nameOrId.includes('tamgun') || nameOrId.includes('tam_gun')) absence = 'tamgun';
            else if (nameOrId.includes('sabah')) absence = 'sabah';
            else if (nameOrId.includes('oglen') || nameOrId.includes('öğlen')) absence = 'oglen';
            else if (nameOrId.includes('nobet') || nameOrId.includes('nöbet')) absence = 'nobet';
            else if (nameOrId.includes('gec') || nameOrId.includes('geç')) absence = 'gec';
          });
        }

        // 4. From the status text column ("Devamsızlık Durumu" chip)
        if (!absence && colStatus >= 0 && cells[colStatus]) {
          const st = cleanTurkish(cells[colStatus].textContent);
          if (/nobet/.test(st)) absence = 'nobet';
          else if (/tam\s*gun/.test(st)) absence = 'tamgun';
          else if (/sabah/.test(st)) absence = 'sabah';
          else if (/ogle/.test(st)) absence = 'oglen';
          else if (/^gec\b/.test(st)) absence = 'gec';
        }

        students.push({
          no: studentNo,
          name: studentName,
          scores,
          absence
        });
      });

      if (students.length > 0) break;
    }

    return students;
  }

  function scanTargetRows() {
    const rowsMap = new Map();
    document.querySelectorAll('input[id^="dgListem_txt"]').forEach((el) => {
      const m = el.id.match(/^dgListem_txt(Y\d|SZL\d|TPU)_(\d+)$/);
      if (!m || el.type === 'hidden') return;
      const idx = Number(m[2]);
      if (!rowsMap.has(idx)) rowsMap.set(idx, { index: idx, inputs: {} });
      rowsMap.get(idx).inputs[m[1]] = { id: el.id, name: el.name };
    });
    return [...rowsMap.values()].sort((a, b) => a.index - b.index);
  }

  function scanTargetAbsenceRows() {
    const rowsMap = new Map();

    const selector = [
      'input[id*="chkTamGun"]', 'input[name*="chkTamGun"]', 'input.chk-tamgun', 'input[data-type="tamgun"]',
      'input[id*="chkYarimGun"]', 'input[name*="chkYarimGun"]', 'input.chk-sabah', 'input[data-type="sabah"]',
      'input.chk-oglen', 'input[data-type="oglen"]',
      'input[id*="chkNobet"]', 'input[name*="chkNobet"]', 'input.chk-nobet', 'input[data-type="nobet"]',
      'input[id*="chkGec"]', 'input[name*="chkGec"]', 'input.chk-gec', 'input[data-type="gec"]'
    ].join(', ');

    document.querySelectorAll(selector).forEach((el) => {
      const fullStr = (el.id + ' ' + (el.name || '') + ' ' + (el.className || '') + ' ' + (el.dataset?.type || '')).toLowerCase();
      let type = null;
      if (fullStr.includes('tamgun') || fullStr.includes('tam_gun')) type = 'tamgun';
      else if (fullStr.includes('sabah') || fullStr.includes('yarimgunsabah')) type = 'sabah';
      else if (fullStr.includes('oglen') || fullStr.includes('öğlen') || fullStr.includes('yarimgunoglen')) type = 'oglen';
      else if (fullStr.includes('nobet') || fullStr.includes('nöbet')) type = 'nobet';
      else if (fullStr.includes('gec') || fullStr.includes('geç')) type = 'gec';

      if (!type) return;

      const tr = el.closest('tr');
      if (!tr) return;

      // Extract row index from ID/name (e.g. dgListem_chkTamGun_0 -> 0, or ctl02 -> 0)
      let idx = null;
      const idMatch = (el.id + ' ' + (el.name || '')).match(/(?:_|\$ctl)(\d+)/);
      if (idMatch) {
        idx = Number(idMatch[1]);
        if (idMatch[0].includes('ctl')) {
          idx = Math.max(0, idx - 2);
        }
      }

      if (idx === null || isNaN(idx)) {
        const table = tr.closest('table');
        const rows = table ? [...table.querySelectorAll('tr')].filter(r => r.querySelector('input[type="checkbox"]')) : [];
        idx = rows.indexOf(tr);
        if (idx < 0) idx = tr.rowIndex !== undefined ? tr.rowIndex - 1 : 0;
      }

      if (!rowsMap.has(idx)) {
        const tds = tr.querySelectorAll('td');
        let studentNo = '';
        let studentName = '';

        const noEl = tr.querySelector('td.no, [data-no]');
        const nameEl = tr.querySelector('td.name');
        if (noEl) studentNo = clean(noEl.dataset?.no || noEl.textContent);
        if (nameEl) studentName = clean(nameEl.textContent);

        if (!studentNo && tds.length > 0) {
          for (let i = 0; i < tds.length; i++) {
            const txt = clean(tds[i].textContent);
            if (/^\d{1,6}$/.test(txt) && i > 0) {
              studentNo = txt;
              if (tds[i + 1]) studentName = clean(tds[i + 1].textContent);
              break;
            }
          }
        }

        const hdnSecim = tr.querySelector('input[id*="hdnSecim"], input[name*="hdnSecim"]');

        rowsMap.set(idx, {
          index: idx,
          studentNo,
          studentName,
          inputs: {},
          hdnSecimId: hdnSecim ? hdnSecim.id : `dgListem_hdnSecim_${idx}`
        });
      }

      rowsMap.get(idx).inputs[type] = { id: el.id, name: el.name || el.id, type: type };
    });

    // Fallback: If no explicit named inputs found, inspect table rows with multiple checkboxes
    if (rowsMap.size === 0) {
      document.querySelectorAll('table').forEach(table => {
        const candidateRows = [...table.querySelectorAll('tr')].filter(r => r.querySelectorAll('input[type="checkbox"]').length >= 3);
        candidateRows.forEach((tr, trIdx) => {
          const chks = tr.querySelectorAll('input[type="checkbox"]');
          const types = ['tamgun', 'sabah', 'oglen', 'nobet', 'gec'];
          const tds = tr.querySelectorAll('td');
          let studentNo = '';
          let studentName = '';
          for (let i = 0; i < tds.length; i++) {
            const txt = clean(tds[i].textContent);
            if (/^\d{1,6}$/.test(txt) && i > 0) {
              studentNo = txt;
              if (tds[i + 1]) studentName = clean(tds[i + 1].textContent);
              break;
            }
          }
          const idx = trIdx;
          if (!rowsMap.has(idx)) {
            const hdn = tr.querySelector('input[id*="hdnSecim"], input[name*="hdnSecim"], input[type="hidden"]');
            rowsMap.set(idx, {
              index: idx,
              studentNo,
              studentName,
              inputs: {},
              hdnSecimId: hdn ? hdn.id : `dgListem_hdnSecim_${idx}`
            });
          }
          chks.forEach((chk, cIdx) => {
            if (types[cIdx]) {
              rowsMap.get(idx).inputs[types[cIdx]] = { id: chk.id, name: chk.name || chk.id, type: types[cIdx] };
            }
          });
        });
      });
    }

    // Fallback 2: Header-mapped attendance tables (Angular Material, PrimeNG, radio/checkbox/select tables)
    if (rowsMap.size === 0) {
      const isStudentNo = (str) => /^\d{1,6}$/.test(str);
      const isTCNumber = (str) => /^\d{11}$/.test(str);
      const tables = dataTablesInnermostFirst();

      for (const table of tables) {
        const headerRow = table.querySelector('thead tr, tr.mat-mdc-header-row, mat-header-row, cdk-header-row, [role="row"]:first-child, tr:first-child');
        const headerCells = headerRow ? Array.from(headerRow.querySelectorAll('th, td, mat-header-cell, cdk-header-cell, [role="columnheader"], .mat-mdc-header-cell')) : [];

        const colMap = { no: -1, name: -1, tamgun: -1, sabah: -1, oglen: -1, nobet: -1, gec: -1, present: -1, status: -1 };
        headerCells.forEach((th, idx) => {
          const text = cleanTurkish(th.textContent);
          if (/nobet/.test(text)) colMap.nobet = idx;
          else if (/tam\s*gun/.test(text)) colMap.tamgun = idx;
          else if (/sabah/.test(text)) colMap.sabah = idx;
          else if (/ogle/.test(text)) colMap.oglen = idx;
          else if (/^gec\b|\bgec$|gec\s*kal/.test(text)) colMap.gec = idx;
          else if (/^geldi\b|\bmevcut\b|^var$/.test(text)) colMap.present = idx;
          else if (/devamsizlik\s*durumu|^durum/.test(text)) colMap.status = idx;
          else if (/okul\s*no|ogrenci\s*no|ogr\s*no|numara|\bno\b/.test(text) && !text.includes('kimlik') && !text.includes('sira')) colMap.no = idx;
          else if (/ad\s*soyad|adi\s*soyadi|ogrenci\s*adi|\bad\b|isim/.test(text)) colMap.name = idx;
        });

        const hasInteractiveCols = (
          colMap.tamgun >= 0 || colMap.sabah >= 0 || colMap.oglen >= 0 ||
          colMap.nobet >= 0 || colMap.gec >= 0 || colMap.status >= 0
        );
        if (!hasInteractiveCols) continue;

        let bodyRows = Array.from(table.querySelectorAll('tbody tr, tbody [role="row"]'));
        if (bodyRows.length === 0) {
          const allRows = Array.from(table.querySelectorAll('tr, mat-row, cdk-row, [mat-row], [role="row"]'));
          bodyRows = allRows.filter(r => !r.querySelector('th, mat-header-cell, cdk-header-cell, [role="columnheader"], .mat-mdc-header-cell'));
          if (bodyRows.length === allRows.length && allRows.length > 1) {
            bodyRows = allRows.slice(1);
          }
        }

        let rowIdx = 0;
        bodyRows.forEach((tr) => {
          if (tr === headerRow || (tr.querySelector('th') && !tr.querySelector('td'))) return;
          const cells = Array.from(tr.querySelectorAll('td, mat-cell, cdk-cell, [mat-cell], .mat-mdc-cell, [role="cell"], [role="gridcell"]'));
          if (cells.length < 2) return;

          let studentNo = colMap.no >= 0 && cells[colMap.no] ? clean(cells[colMap.no].textContent) : '';
          let studentName = colMap.name >= 0 && cells[colMap.name] ? clean(cells[colMap.name].textContent) : '';

          if (!studentNo) {
            const noEl = tr.querySelector('td.no, [data-no], .student-no');
            if (noEl) studentNo = clean(noEl.dataset?.no || noEl.textContent);
          }
          if (!studentName) {
            const nameEl = tr.querySelector('td.name, .student-name');
            if (nameEl) studentName = clean(nameEl.textContent);
          }
          if (!studentNo || !studentName) {
            for (let cIdx = 0; cIdx < cells.length; cIdx++) {
              const txt = clean(cells[cIdx].textContent);
              if (!studentNo && isStudentNo(txt) && !isTCNumber(txt) && cells[cIdx + 1]) {
                const nextTxt = clean(cells[cIdx + 1].textContent);
                if (/[a-zA-ZğüşıöçĞÜŞİÖÇ]{2,}/.test(nextTxt) && !isTCNumber(nextTxt)) {
                  studentNo = txt;
                  if (!studentName) studentName = nextTxt;
                  break;
                }
              }
            }
          }
          if (!studentNo) return;

          const inputs = {};
          ['tamgun', 'sabah', 'oglen', 'nobet', 'gec', 'present'].forEach((t) => {
            const cIdx = colMap[t];
            if (cIdx >= 0 && cells[cIdx]) {
              const inp = cells[cIdx].querySelector('input[type="checkbox"], input[type="radio"]');
              if (inp) {
                inputs[t] = { id: inp.id || '', name: inp.name || inp.id || '', type: t };
              }
            }
          });

          rowsMap.set(rowIdx, {
            index: rowIdx,
            studentNo,
            studentName,
            inputs,
            mode: 'header-table',
            colMap,
            hdnSecimId: null
          });
          rowIdx++;
        });

        if (rowsMap.size > 0) break;
      }
    }

    return [...rowsMap.values()].sort((a, b) => a.index - b.index);
  }

  function applyItems(items) {
    let count = 0;
    (items || []).forEach((it) => {
      let el = null;
      if (it.selector) {
        try { el = document.querySelector(it.selector); } catch { el = null; }
      }
      if (!el && it.name) el = document.getElementsByName(it.name)[0] || document.getElementById(it.name);
      if (!el) return;

      if (el.type === 'checkbox') {
        el.checked = Boolean(it.value && it.value !== 'false' && it.value !== '0');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        setNativeValue(el, it.value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }

      el.style.backgroundColor = '#ecfdf5';
      el.style.outline = '2px solid #10b981';
      setTimeout(() => { el.style.outline = ''; }, 3000);
      count++;
    });
    return count;
  }

  function setInteractiveCellState(cell, shouldCheck) {
    if (!cell) return false;
    const currentlyChecked = isCellChecked(cell);
    const nativeInput = cell.querySelector('input[type="checkbox"], input[type="radio"]');

    if (nativeInput) {
      if (nativeInput.type === 'radio') {
        if (!shouldCheck) return false;
        if (!currentlyChecked) {
          const clickTarget = cell.querySelector('label, mat-radio-button, .mat-mdc-radio-button, .p-radiobutton-box') || nativeInput;
          clickTarget.click();
          if (!nativeInput.checked) {
            nativeInput.checked = true;
            nativeInput.dispatchEvent(new Event('change', { bubbles: true }));
            nativeInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
        return true;
      }
      if (currentlyChecked !== shouldCheck) {
        const clickTarget = cell.querySelector('label, mat-checkbox, .mat-mdc-checkbox, .p-checkbox-box') || nativeInput;
        clickTarget.click();
        if (nativeInput.checked !== shouldCheck) {
          nativeInput.checked = shouldCheck;
          nativeInput.dispatchEvent(new Event('change', { bubbles: true }));
          nativeInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      return true;
    }

    const customToggle = cell.querySelector('[role="radio"], [role="checkbox"], mat-radio-button, mat-checkbox, .p-radiobutton, .p-checkbox, button');
    if (customToggle) {
      const isRadio = customToggle.getAttribute('role') === 'radio' || /radio/i.test(customToggle.tagName + ' ' + (customToggle.className || ''));
      if (isRadio && !shouldCheck) return false;
      if (currentlyChecked !== shouldCheck) {
        customToggle.click();
      }
      return true;
    }

    return false;
  }

  function applyHeaderTableAbsenceItem(item) {
    const tables = dataTablesInnermostFirst();
    const isStudentNo = (str) => /^\d{1,6}$/.test(str);
    const isTCNumber = (str) => /^\d{11}$/.test(str);

    for (const table of tables) {
      const headerRow = table.querySelector('thead tr, tr.mat-mdc-header-row, mat-header-row, cdk-header-row, [role="row"]:first-child, tr:first-child');
      const headerCells = headerRow ? Array.from(headerRow.querySelectorAll('th, td, mat-header-cell, cdk-header-cell, [role="columnheader"], .mat-mdc-header-cell')) : [];

      const colMap = item.colMap || { no: -1, name: -1, tamgun: -1, sabah: -1, oglen: -1, nobet: -1, gec: -1, present: -1, status: -1 };
      if (!item.colMap) {
        headerCells.forEach((th, idx) => {
          const text = cleanTurkish(th.textContent);
          if (/nobet/.test(text)) colMap.nobet = idx;
          else if (/tam\s*gun/.test(text)) colMap.tamgun = idx;
          else if (/sabah/.test(text)) colMap.sabah = idx;
          else if (/ogle/.test(text)) colMap.oglen = idx;
          else if (/^gec\b|\bgec$|gec\s*kal/.test(text)) colMap.gec = idx;
          else if (/^geldi\b|\bmevcut\b|^var$/.test(text)) colMap.present = idx;
          else if (/devamsizlik\s*durumu|^durum/.test(text)) colMap.status = idx;
          else if (/okul\s*no|ogrenci\s*no|ogr\s*no|numara|\bno\b/.test(text) && !text.includes('kimlik') && !text.includes('sira')) colMap.no = idx;
        });
      }

      let bodyRows = Array.from(table.querySelectorAll('tbody tr, tbody [role="row"]'));
      if (bodyRows.length === 0) {
        const allRows = Array.from(table.querySelectorAll('tr, mat-row, cdk-row, [mat-row], [role="row"]'));
        bodyRows = allRows.filter(r => !r.querySelector('th, mat-header-cell, cdk-header-cell, [role="columnheader"], .mat-mdc-header-cell'));
        if (bodyRows.length === allRows.length && allRows.length > 1) bodyRows = allRows.slice(1);
      }

      const validRows = [];
      let matchedRow = null;
      for (const tr of bodyRows) {
        if (tr === headerRow || (tr.querySelector('th') && !tr.querySelector('td'))) continue;
        const cells = Array.from(tr.querySelectorAll('td, mat-cell, cdk-cell, [mat-cell], .mat-mdc-cell, [role="cell"], [role="gridcell"]'));
        if (cells.length < 2) continue;

        let studentNo = colMap.no >= 0 && cells[colMap.no] ? clean(cells[colMap.no].textContent) : '';
        if (!studentNo) {
          const noEl = tr.querySelector('td.no, [data-no], .student-no');
          if (noEl) studentNo = clean(noEl.dataset?.no || noEl.textContent);
        }
        if (!studentNo) {
          for (let cIdx = 0; cIdx < cells.length; cIdx++) {
            const txt = clean(cells[cIdx].textContent);
            if (isStudentNo(txt) && !isTCNumber(txt) && cells[cIdx + 1]) {
              const nextTxt = clean(cells[cIdx + 1].textContent);
              if (/[a-zA-ZğüşıöçĞÜŞİÖÇ]{2,}/.test(nextTxt) && !isTCNumber(nextTxt)) {
                studentNo = txt;
                break;
              }
            }
          }
        }
        if (!studentNo) continue;

        validRows.push({ tr, cells, studentNo });
        if (item.studentNo && studentNo === item.studentNo) {
          matchedRow = { tr, cells };
          break;
        }
      }

      if (!matchedRow && item.rowIndex !== undefined && validRows[item.rowIndex]) {
        matchedRow = validRows[item.rowIndex];
      }
      if (!matchedRow) continue;

      const { tr, cells } = matchedRow;
      const targetStatus = item.status; // 'tamgun' | 'sabah' | 'oglen' | 'nobet' | 'gec' | null
      let applied = false;

      // Option A: Native <select> status column
      if (colMap.status >= 0 && cells[colMap.status]) {
        const sel = cells[colMap.status].querySelector('select');
        if (sel && sel.options) {
          const statusRegexMap = {
            tamgun: /tam\s*gun/,
            sabah: /sabah/,
            oglen: /ogle/,
            nobet: /nobet/,
            gec: /^gec\b|\bgec$/,
            present: /geldi|mevcut|yok|devam|seciniz|^$/
          };
          const rx = statusRegexMap[targetStatus || 'present'];
          for (const opt of sel.options) {
            if (rx && rx.test(cleanTurkish(opt.textContent))) {
              sel.value = opt.value;
              sel.dispatchEvent(new Event('change', { bubbles: true }));
              sel.dispatchEvent(new Event('input', { bubbles: true }));
              applied = true;
              break;
            }
          }
        }
      }

      // Option B: Per-status interactive columns (checkbox / radio / Material / PrimeNG)
      const absenceTypes = ['tamgun', 'sabah', 'oglen', 'nobet', 'gec'];
      if (!applied) {
        if (targetStatus && colMap[targetStatus] >= 0 && cells[colMap[targetStatus]]) {
          // Uncheck other absence checkboxes first
          absenceTypes.forEach((t) => {
            if (t !== targetStatus && colMap[t] >= 0 && cells[colMap[t]]) {
              setInteractiveCellState(cells[colMap[t]], false);
            }
          });
          if (setInteractiveCellState(cells[colMap[targetStatus]], true)) {
            applied = true;
          }
        } else if (!targetStatus) {
          if (colMap.present >= 0 && cells[colMap.present]) {
            if (setInteractiveCellState(cells[colMap.present], true)) applied = true;
          }
          absenceTypes.forEach((t) => {
            if (colMap[t] >= 0 && cells[colMap[t]]) {
              if (setInteractiveCellState(cells[colMap[t]], false)) applied = true;
            }
          });
        }
      }

      if (applied) {
        tr.style.backgroundColor = '#ecfdf5';
        setTimeout(() => { tr.style.backgroundColor = ''; }, 3500);
        return true;
      }
    }
    return false;
  }

  function applyAbsenceItems(absenceItems) {
    let count = 0;
    const types = ['tamgun', 'sabah', 'oglen', 'nobet', 'gec'];
    const eokulNameMap = {
      tamgun: 'chkTamGun',
      sabah: 'chkYarimGunSabah',
      oglen: 'chkYarimGunOglen',
      nobet: 'chkNobet',
      gec: 'chkGec'
    };
    const eokulFnMap = {
      tamgun: 'secimKontrolTamGun',
      sabah: 'secimKontrolchkYarimGunSabah',
      oglen: 'secimKontrolchkchkYarimGunOglen',
      nobet: 'secimKontrolNobetci',
      gec: 'secimKontrolGec'
    };

    (absenceItems || []).forEach((item) => {
      if (item.mode === 'header-table') {
        if (applyHeaderTableAbsenceItem(item)) count++;
        return;
      }

      const targetStatus = item.status; // 'tamgun' | 'sabah' | 'oglen' | 'nobet' | 'gec' | null (present)
      let touchedAny = false;

      types.forEach((t) => {
        let el = null;
        if (item.inputs && item.inputs[t]) {
          el = (item.inputs[t].id ? document.getElementById(item.inputs[t].id) : null) ||
               (item.inputs[t].name ? document.querySelector(`[name="${item.inputs[t].name}"]`) : null);
        }
        if (!el && item.rowIndex !== undefined) {
          el = document.getElementById(`dgListem_${eokulNameMap[t]}_${item.rowIndex}`) ||
               document.querySelector(`input[id*="${eokulNameMap[t]}"][id*="${item.rowIndex}"]`) ||
               document.querySelector(`input[name*="${eokulNameMap[t]}"][name*="${item.rowIndex}"]`);
          if (!el) {
            const trs = [...document.querySelectorAll('table tr')].filter(r => r.querySelectorAll('input[type="checkbox"]').length >= 3);
            if (trs[item.rowIndex]) {
              const chks = trs[item.rowIndex].querySelectorAll('input[type="checkbox"]');
              const typeIdx = types.indexOf(t);
              if (chks[typeIdx]) el = chks[typeIdx];
            }
          }
        }
        if (!el && item.studentNo) {
          el = document.querySelector(`input[data-no="${item.studentNo}"][data-type="${t}"]`);
        }
        if (!el) return;

        touchedAny = true;
        const shouldCheck = (targetStatus === t);
        el.checked = shouldCheck;

        const tr = el.closest('tr');
        if (tr) {
          tr.style.backgroundColor = '#ecfdf5';
          setTimeout(() => { tr.style.backgroundColor = ''; }, 3500);
        }

        if (shouldCheck) {
          if (typeof el.onclick === 'function') {
            try { el.onclick(); } catch {}
          }
          const fnName = eokulFnMap[t];
          if (fnName && typeof window[fnName] === 'function') {
            try { window[fnName](el, el.id); } catch {}
          }
          el.style.outline = '2px solid #10b981';
          setTimeout(() => { el.style.outline = ''; }, 3500);
        }

        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });

      if (!touchedAny) {
        if (applyHeaderTableAbsenceItem(item)) count++;
        return;
      }

      // Update e-okul hdnSecim
      const hdnId = item.hdnSecimId || (item.rowIndex !== undefined ? `dgListem_hdnSecim_${item.rowIndex}` : null);
      const hdn = hdnId ? document.getElementById(hdnId) : null;
      if (hdn) {
        hdn.value = targetStatus ? '1' : '';
      }

      count++;
    });
    return count;
  }

  function getSelectedOptionText(selectEl) {
    if (!selectEl) return '';
    if (selectEl.selectedIndex >= 0 && selectEl.options && selectEl.options[selectEl.selectedIndex]) {
      return clean(selectEl.options[selectEl.selectedIndex].text);
    }
    return clean(selectEl.value);
  }

  function getPageContext() {
    let section = '';
    let course = '';
    let date = getPageDate();
    let detectedType = detectPageDataType();
    let studentCount = 0;

    try {
      const headings = document.querySelectorAll('h1, h2, h3, h4, h5, h6, .page-title, [id*="heading"], [class*="heading"], [class*="title"], [class*="header"]');

      // 1. Table data extraction for section (e-Okul #dgListem or any table with Sınıf/Şube column)
      const dgTable = document.getElementById('dgListem') || document.querySelector('table.frmList');
      if (dgTable && dgTable.rows && dgTable.rows.length > 1) {
        let secCol = 1;
        const ths = dgTable.rows[0].querySelectorAll('td, th');
        ths.forEach((th, idx) => {
          if (/sinif\s*\/?\s*sube/.test(cleanTurkish(th.textContent))) {
            secCol = idx;
          }
        });
        const firstRowCell = dgTable.rows[1].cells[secCol] || dgTable.rows[1].cells[1];
        if (firstRowCell) {
          const val = clean(firstRowCell.textContent);
          if (isValidSectionName(val)) {
            section = val;
          }
        }
      }

      // 2. Heading extraction across page text & heading elements (e.g. "2026-11-09 Tarihli Öğrenci Devamsızlık Listesi - 5-A")
      if (!section) {
        const bodyText = document.body ? (document.body.innerText || '') : '';
        const listHeadingMatch = bodyText.match(/(?:Sınıf Listesi|Öğrenci Devamsızlık Listesi|Devamsızlık Listesi)\s*-\s*([^\n\r]+?)(?:\s+\d+\s+adet|\s*$)/im);
        if (listHeadingMatch && isValidSectionName(listHeadingMatch[1])) {
          section = clean(listHeadingMatch[1]);
        }
      }
      if (!section) {
        for (const h of headings) {
          const txt = clean(h.textContent);
          const m = txt.match(/(?:Sınıf Listesi|Öğrenci Devamsızlık Listesi|Devamsızlık Listesi)\s*-\s*([A-Za-z0-9çğıöşüÇĞİÖŞÜ\.\/\s\(\)\-]+?)(?:\s+\d+\s+adet|\s*$)/i);
          if (m && isValidSectionName(m[1])) {
            section = clean(m[1]);
            break;
          }
        }
      }

      // 3. Summary pane / key-value pair for "Şube" or "Sınıf / Şube" (e.g. "Şube: 5-A" or "Şube" label + "5-A" value)
      if (!section) {
        const allLabels = document.querySelectorAll('span, div, label, p, dt, th, td');
        for (const el of allLabels) {
          if (el.children.length > 2) continue;
          const txt = clean(el.textContent);
          if (!txt || txt.length > 60) continue;

          const inlineMatch = txt.match(/^(?:şube|sube|sınıf\s*\/?\s*şube)\s*[:\s]+(.+?)$/i);
          if (inlineMatch && isValidSectionName(inlineMatch[1])) {
            section = clean(inlineMatch[1]);
            break;
          }

          if (/^(?:şube|sube|sınıf\s*\/?\s*şube)\s*:?$/i.test(txt)) {
            const next = el.nextElementSibling;
            if (next) {
              const v = clean(next.textContent);
              if (isValidSectionName(v)) {
                section = v;
                break;
              }
            }
            const parent = el.parentElement;
            if (parent && parent.children.length <= 3) {
              const valEl = parent.querySelector('.meta-value, .val, .value, strong, b, span:last-child, p:last-child, div:last-child');
              if (valEl && valEl !== el) {
                const v = clean(valEl.textContent);
                if (isValidSectionName(v)) {
                  section = v;
                  break;
                }
              }
            }
          }
        }
      }

      // 4. Section dropdown / select extraction (e-Okul & standard HTML)
      if (!section) {
        const secSelect = document.querySelector(
          'select#sinif-sube, select[name="sinif_sube"], select[id*="ddlSinifSube"], select[name*="ddlSinifSube"]'
        );
        if (secSelect) {
          const val = getSelectedOptionText(secSelect);
          if (isValidSectionName(val)) section = val;
        }
      }

      // 5. Custom select components (e.g. <mat-select>, [role="combobox"])
      if (!section) {
        const matSelects = document.querySelectorAll('mat-select, [role="combobox"], [role="listbox"], .custom-select');
        for (const ms of matSelects) {
          const ariaLabel = (ms.getAttribute('aria-label') || '').toLowerCase();
          const placeholder = (ms.getAttribute('placeholder') || '').toLowerCase();
          const prevLabel = (ms.previousElementSibling?.textContent || ms.closest('label, .form-group, .field')?.textContent || '').toLowerCase();
          if (ariaLabel.includes('şube') || placeholder.includes('şube') || prevLabel.includes('şube')) {
            const valText = clean(ms.querySelector('.mat-select-value-text, .selected-value, [class*="value"], span')?.textContent || ms.textContent);
            if (isValidSectionName(valText)) {
              section = valText;
              break;
            }
          }
        }
      }

      // Course extraction (e-Okul & notlar.html)
      const crsSelect = document.querySelector(
        'select#ders, select[name="ders"], select#ddlDersler, select[name*="ddlDersler"]'
      );
      if (crsSelect) {
        course = getSelectedOptionText(crsSelect);
      }
      if (!course) {
        const lblDers = document.getElementById('lblDersAdi');
        if (lblDers) course = clean(lblDers.textContent);
      }
      if (!course) {
        for (const h of headings) {
          const m = clean(h.textContent).match(/\(\s*([^\)]+)\s*\)$/);
          if (m) {
            course = clean(m[1]);
            break;
          }
        }
      }

      studentCount = Math.max(scanSourceStudents().length, scanTargetAbsenceRows().length);
    } catch (err) {
      console.warn('[SplitSync Agent] getPageContext error:', err);
    }

    return { section, course, date, detectedType, studentCount };
  }

  // Notify parent on select changes in real-time
  let notifyDebounceTimer = null;
  function notifyContextUpdate() {
    if (notifyDebounceTimer) clearTimeout(notifyDebounceTimer);
    notifyDebounceTimer = setTimeout(() => {
      try {
        const context = getPageContext();
        window.parent.postMessage({ type: 'SPLITSYNC_CONTEXT_UPDATE', role, context }, '*');
      } catch {}
    }, 150);
  }

  document.addEventListener('change', (e) => {
    if (e.target && e.target.matches('select, input, [role="radio"], [role="checkbox"]')) {
      notifyContextUpdate();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target && e.target.matches('input[type="date"], input#tarih, input[id*="Tarih"], input[name*="Tarih"]')) {
      notifyContextUpdate();
    }
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('mat-select, mat-option, [role="option"], .mat-radio-button, [role="radio"], button')) {
      notifyContextUpdate();
    }
  });

  document.addEventListener('tableDataChanged', () => notifyContextUpdate());

  // Observe DOM mutations including table data changes
  try {
    const spaObserver = new MutationObserver(() => {
      notifyContextUpdate();
    });
    const attachObserver = () => {
      if (document.body) {
        spaObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-checked', 'value', 'checked'] });
      }
      const dg = document.getElementById('dgListem') || document.querySelector('table');
      if (dg) {
        spaObserver.observe(dg, { childList: true, subtree: true, characterData: true });
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', attachObserver);
    } else {
      attachObserver();
    }
  } catch {}

  // Periodic heartbeat polling to guarantee context sync when table data or inputs change without events
  let lastContextSig = '';
  setInterval(() => {
    try {
      const cur = getPageContext();
      const sig = `${cur.section}|${cur.date}|${cur.course}|${cur.detectedType}|${cur.studentCount}`;
      if (sig !== lastContextSig) {
        lastContextSig = sig;
        window.parent.postMessage({ type: 'SPLITSYNC_CONTEXT_UPDATE', role, context: cur }, '*');
      }
    } catch {}
  }, 250);

  const SCORE_TYPE_TO_TARGET_MAP = {
    'sinav-1': 'chkS1',
    'sinav-2': 'chkS2',
    'sinav-3': 'chkS3',
    'sinav-4': 'chkS4',
    'sinav-5': 'chkS5',
    'sinav-6': 'chkS6',
    'perf-1': 'chkSZL1',
    'perf-2': 'chkSZL2',
    'perf-3': 'chkSZL3',
    'uyg-1': 'chkSZL4',
    'uyg-2': 'chkSZL5',
    'uyg-3': 'chkSZL6',
    'proje-1': 'chkTPU',
    'proje': 'chkTPU',
    'chks1': 'chkS1',
    'chks2': 'chkS2',
    'chks3': 'chkS3',
    'chks4': 'chkS4',
    'chks5': 'chkS5',
    'chks6': 'chkS6',
    'chkszl1': 'chkSZL1',
    'chkszl2': 'chkSZL2',
    'chkszl3': 'chkSZL3',
    'chkszl4': 'chkSZL4',
    'chkszl5': 'chkSZL5',
    'chkszl6': 'chkSZL6',
    'chktpu': 'chkTPU'
  };

  function scanSourceScoreTypes() {
    const checked = [];
    document.querySelectorAll('input[type="checkbox"][data-item]').forEach((chk) => {
      if (chk.checked && chk.getAttribute('data-item')) {
        checked.push(chk.getAttribute('data-item'));
      }
    });
    if (checked.length === 0) {
      document.querySelectorAll('input[type="checkbox"][id^="chk-"]').forEach((chk) => {
        if (chk.checked) {
          const id = chk.id.replace(/^chk-/, '');
          if (!checked.includes(id)) checked.push(id);
        }
      });
    }
    return checked;
  }

  function applyTargetScoreTypes(activeTypes) {
    if (!Array.isArray(activeTypes)) return { count: 0, activeCount: 0 };
    const activeNorm = activeTypes.map((t) => String(t).toLowerCase().trim());
    const checkedTargetIds = new Set();

    Object.entries(SCORE_TYPE_TO_TARGET_MAP).forEach(([sourceKey, targetId]) => {
      if (activeNorm.includes(sourceKey.toLowerCase())) {
        checkedTargetIds.add(targetId);
      }
    });

    let toggledCount = 0;
    const allTargetIds = [...new Set(Object.values(SCORE_TYPE_TO_TARGET_MAP))];

    allTargetIds.forEach((chkId) => {
      const chk = document.getElementById(chkId) || document.querySelector(`input[name="${chkId}"]`);
      if (!chk) return;
      const shouldBeChecked = checkedTargetIds.has(chkId);
      if (chk.checked !== shouldBeChecked) {
        chk.checked = shouldBeChecked;
        toggledCount++;
      }
      chk.dispatchEvent(new Event('change', { bubbles: true }));
      chk.dispatchEvent(new Event('input', { bubbles: true }));
    });

    return { count: toggledCount, activeCount: checkedTargetIds.size, activeIds: [...checkedTargetIds] };
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent && event.source !== window.top) return;
    const d = event.data;
    if (!d || typeof d !== 'object' || !d.reqId) return;
    let reply = null;
    try {
      if (d.type === 'SPLITSYNC_SCAN_SOURCE') {
        reply = {
          students: scanSourceStudents(),
          scoreTypes: scanSourceScoreTypes(),
          context: getPageContext()
        };
      } else if (d.type === 'SPLITSYNC_SCAN_TARGET') {
        reply = {
          rows: scanTargetRows(),
          absenceRows: scanTargetAbsenceRows(),
          context: getPageContext()
        };
      } else if (d.type === 'SPLITSYNC_GET_CONTEXT') {
        reply = { context: getPageContext() };
      } else if (d.type === 'SPLITSYNC_SYNC_SCORE_TYPES') {
        const result = applyTargetScoreTypes(d.scoreTypes || []);
        reply = { success: true, ...result };
      } else if (d.type === 'SPLITSYNC_APPLY_ABSENCE') {
        reply = { count: applyAbsenceItems(d.absenceItems || []) };
      } else if (d.type === 'SPLITSYNC_APPLY') {
        if (d.absenceItems) {
          reply = { count: applyAbsenceItems(d.absenceItems) };
        } else {
          reply = { count: applyItems(d.items) };
        }
      }
    } catch (err) {
      console.error('[SplitSync Agent] message handler error:', err);
      reply = { error: err.message, context: getPageContext() };
    }
    if (reply) {
      reply.type = 'SPLITSYNC_REPLY';
      reply.reqId = d.reqId;
      event.source.postMessage(reply, '*');
    }
  });

  // Notify parent on ready
  try {
    window.parent.postMessage({
      type: 'SPLITSYNC_FRAME_READY',
      role,
      href: window.location.href,
      context: getPageContext()
    }, '*');
  } catch {}
})();

