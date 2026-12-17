// splitview/splitview.js - In-Tab Split View; panes are loaded by URL and accessed through a postMessage bridge (content/split-agent.js)

document.addEventListener('DOMContentLoaded', async () => {
  const leftUrlInput = document.getElementById('leftUrlInput');
  const rightUrlInput = document.getElementById('rightUrlInput');
  const leftGoBtn = document.getElementById('leftGoBtn');
  const rightGoBtn = document.getElementById('rightGoBtn');
  const leftReloadBtn = document.getElementById('leftReloadBtn');
  const rightReloadBtn = document.getElementById('rightReloadBtn');
  const leftFrame = document.getElementById('leftFrame');
  const rightFrame = document.getElementById('rightFrame');
  const leftPane = document.getElementById('leftPane');
  const splitDivider = document.getElementById('splitDivider');
  const splitViewport = document.getElementById('splitViewport');
  const resizeOverlay = document.getElementById('resizeOverlay');
  const mapFieldsBtn = document.getElementById('mapFieldsBtn');
  const syncLeftToRightBtn = document.getElementById('syncLeftToRightBtn');
  const syncRightToLeftBtn = document.getElementById('syncRightToLeftBtn');
  const ratioBtns = document.querySelectorAll('.ratio-btn');
  const workspaceToast = document.getElementById('workspaceToast');

  // Modal elements
  const mappingModal = document.getElementById('mappingModal');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const cancelModalBtn = document.getElementById('cancelModalBtn');
  const applySyncBtn = document.getElementById('applySyncBtn');
  const inferredTableBody = document.getElementById('inferredTableBody');
  const inferredBadge = document.getElementById('inferredBadge');
  const saveInferredAsDefault = document.getElementById('saveInferredAsDefault');
  const contextStatusPill = document.getElementById('contextStatusPill');
  const typeBtns = document.querySelectorAll('.type-btn');
  const typeAutoBtn = document.getElementById('typeAutoBtn');

  let leftContext = { section: '', course: '', date: '', detectedType: 'unknown' };
  let rightContext = { section: '', course: '', date: '', detectedType: 'unknown' };
  let isContextOk = false;
  let transferMode = 'absence'; // Only absence transfer is active
  let activeTransferType = 'absence';
  let currentSyncDirection = 'ltr'; // 'ltr' (Left -> Right) | 'rtl' (Right -> Left)

  // Initialize Language (defaults to browser language)
  if (typeof SplitSyncI18n !== 'undefined') {
    await SplitSyncI18n.initLanguage();
  }

  // Language switcher buttons
  const langBtns = document.querySelectorAll('.lang-btn');
  langBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const selected = btn.getAttribute('data-lang');
      if (typeof SplitSyncI18n !== 'undefined') {
        await SplitSyncI18n.setLanguage(selected);
        checkContextMatch();
        if (mappingModal.classList.contains('show')) {
          renderMappingModal();
        }
        showToast(SplitSyncI18n.t('toastLanguageChanged'));
      }
    });
  });

  function clean(str) {
    return typeof str === 'string' ? str.replace(/\s+/g, ' ').trim() : '';
  }

  function formatUrl(url) {
    if (!url) return 'about:blank';
    const trimmed = url.trim();
    if (
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('file://') ||
      trimmed.startsWith('chrome-extension://') ||
      trimmed === 'about:blank'
    ) {
      return trimmed;
    }
    return 'https://' + trimmed;
  }

  function showToast(message, isError = false) {
    workspaceToast.textContent = (isError ? '⚠️ ' : '✅ ') + message;
    workspaceToast.style.borderColor = isError ? '#ef4444' : '#10b981';
    workspaceToast.style.color = isError ? '#ef4444' : '#10b981';
    workspaceToast.classList.add('show');
    setTimeout(() => {
      workspaceToast.classList.remove('show');
    }, 3500);
  }

  const configDefaults = await SplitSyncConfig.loadConfig();
  const DEFAULT_LEFT = configDefaults.leftUrl;
  const DEFAULT_RIGHT = configDefaults.rightUrl;

  const urlParams = new URLSearchParams(window.location.search);
  let leftUrl = formatUrl(urlParams.get('left') || DEFAULT_LEFT);
  let rightUrl = formatUrl(urlParams.get('right') || DEFAULT_RIGHT);

  leftUrlInput.value = leftUrl;
  rightUrlInput.value = rightUrl;

  // Load panes by real URL (srcdoc would inherit the extension CSP and block inline scripts)
  function loadLeft(url) {
    const formatted = formatUrl(url);
    leftUrlInput.value = formatted;
    leftFrame.src = formatted;
  }

  function loadRight(url) {
    const formatted = formatUrl(url);
    rightUrlInput.value = formatted;
    rightFrame.src = formatted;
  }

  loadLeft(leftUrl);
  loadRight(rightUrl);

  leftGoBtn.addEventListener('click', () => loadLeft(leftUrlInput.value));
  leftUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loadLeft(leftUrlInput.value);
  });
  leftReloadBtn.addEventListener('click', () => loadLeft(leftUrlInput.value));

  rightGoBtn.addEventListener('click', () => loadRight(rightUrlInput.value));
  rightUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loadRight(rightUrlInput.value);
  });
  rightReloadBtn.addEventListener('click', () => loadRight(rightUrlInput.value));

  // Draggable Split Divider
  let isDragging = false;
  splitDivider.addEventListener('mousedown', () => {
    isDragging = true;
    splitDivider.classList.add('dragging');
    resizeOverlay.classList.add('active');
    document.body.style.cursor = 'col-resize';
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const rect = splitViewport.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    let pct = (offsetX / rect.width) * 100;
    pct = Math.max(15, Math.min(85, pct));
    leftPane.style.width = `${pct}%`;
    ratioBtns.forEach((b) => b.classList.remove('active'));
  });

  window.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      splitDivider.classList.remove('dragging');
      resizeOverlay.classList.remove('active');
      document.body.style.cursor = '';
    }
  });

  ratioBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      ratioBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      leftPane.style.width = `${btn.getAttribute('data-ratio')}%`;
    });
  });

  // ========================================================
  // DOM EXTRACTION FROM FRAMES / FETCH
  // ========================================================
  // ========================================================
  // FRAME BRIDGE (postMessage <-> content/split-agent.js running inside each frame)
  // The panes are loaded by real URL (cross-origin), so the extension page cannot touch their
  // DOM directly. Using srcdoc instead is not an option either: srcdoc frames inherit the
  // extension-page CSP, which blocks every inline <script> of the loaded page.
  // ========================================================
  let reqCounter = 0;

  function askFrame(frame, type, payload = {}, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      const win = frame.contentWindow;
      if (!win) {
        reject(new Error('Pane is not available'));
        return;
      }
      const reqId = `req_${++reqCounter}`;
      const onMsg = (e) => {
        if (!e.data || e.data.reqId !== reqId) return;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        resolve(e.data);
      };
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        const errMsg = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('toastPaneUnavailable')
          : 'No response from pane - wait for it to finish loading or reload the extension.';
        reject(new Error(errMsg));
      }, timeoutMs);
      window.addEventListener('message', onMsg);
      win.postMessage({ type, reqId, ...payload }, '*');
    });
  }

  function escapeAttr(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function colLabel(colId) {
    const [grp, n] = colId.split('-');
    const hasI18n = typeof SplitSyncI18n !== 'undefined';
    const labels = {
      sinav: hasI18n ? SplitSyncI18n.t('grpExam') : 'Exam',
      perf: hasI18n ? SplitSyncI18n.t('grpPerf') : 'Perf.',
      uyg: hasI18n ? SplitSyncI18n.t('grpPrac') : 'Prac.',
      proje: hasI18n ? SplitSyncI18n.t('grpProj') : 'Project'
    };
    return grp === 'proje' ? labels.proje : `${n}. ${labels[grp] || grp}`;
  }

  // Left column id (notlar.html) -> right input key (e-Okul: dgListem_txt<KEY>_<row>)
  function targetKeyFor(colId) {
    const [grp, n] = colId.split('-');
    const k = Number(n);
    if (grp === 'sinav') return `Y${k}`;
    if (grp === 'perf') return `SZL${k}`;
    if (grp === 'uyg') return `SZL${k + 3}`;
    if (grp === 'proje') return 'TPU';
    return null;
  }

  // ========================================================
  // SECTION & COURSE CONTEXT MATCHING
  // ========================================================
  function cleanTurkish(str) {
    return String(str || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/[iİıI]/g, 'i')
      .replace(/[çÇ]/g, 'c')
      .replace(/[ğĞ]/g, 'g')
      .replace(/[öÖ]/g, 'o')
      .replace(/[şŞ]/g, 's')
      .replace(/[üÜ]/g, 'u')
      .replace(/[^a-z0-9]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function sectionsMatch(sec1, sec2) {
    if (!sec1 || !sec2) return false;
    const c1 = cleanTurkish(sec1);
    const c2 = cleanTurkish(sec2);
    if (c1 === c2) return true;

    // Helper to extract grade and branch from various formats:
    // e.g. "5-A", "9/D", "10-C", "5. Sınıf / A Şubesi", "AL - 9. Sınıf / D Şubesi (- )"
    const extractGradeBranch = (str) => {
      const dashMatch = str.match(/\b(\d{1,2})\s*[-/]\s*([a-zçğıöşü])\b/i);
      if (dashMatch) return { grade: dashMatch[1], branch: cleanTurkish(dashMatch[2]) };

      const grade = str.match(/(\d{1,2})\s*\.?\s*s[ıi]n[ıi]f/i)?.[1] || str.match(/\b(\d{1,2})\b/)?.[1];
      const branch = str.match(/([a-zçğıöşü])\s*şube/i)?.[1] || str.match(/\/\s*([a-zçğıöşü])\b/i);
      return { grade: grade || null, branch: branch ? cleanTurkish(branch) : null };
    };

    const p1 = extractGradeBranch(sec1);
    const p2 = extractGradeBranch(sec2);

    if (p1.grade && p2.grade && p1.branch && p2.branch) {
      return p1.grade === p2.grade && p1.branch === p2.branch;
    }

    return c1.includes(c2) || c2.includes(c1);
  }

  function coursesMatch(crs1, crs2) {
    if (!crs1 || !crs2) return false;
    const c1 = cleanTurkish(crs1);
    const c2 = cleanTurkish(crs2);
    if (c1 === c2) return true;
    return c1.includes(c2) || c2.includes(c1);
  }

  function normalizeDate(raw) {
    if (!raw) return '';
    const s = String(raw).trim();

    // 1. ISO format: YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD
    const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (isoMatch) {
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      return `${d}/${m}/${y}`;
    }

    // 2. DMY format: DD-MM-YYYY, DD.MM.YYYY, DD/MM/YYYY
    const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (dmyMatch) {
      const d = dmyMatch[1].padStart(2, '0');
      const m = dmyMatch[2].padStart(2, '0');
      const y = dmyMatch[3];
      return `${d}/${m}/${y}`;
    }

    // 3. Embedded DMY within text (e.g. "20/10/2026 Tarihli...")
    const embeddedDmy = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (embeddedDmy) {
      const d = embeddedDmy[1].padStart(2, '0');
      const m = embeddedDmy[2].padStart(2, '0');
      const y = embeddedDmy[3];
      return `${d}/${m}/${y}`;
    }

    // 4. Embedded YMD within text
    const embeddedYmd = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (embeddedYmd) {
      const y = embeddedYmd[1];
      const m = embeddedYmd[2].padStart(2, '0');
      const d = embeddedYmd[3].padStart(2, '0');
      return `${d}/${m}/${y}`;
    }

    return s;
  }

  function datesMatch(d1, d2) {
    if (!d1 || !d2) return false;
    const n1 = normalizeDate(d1);
    const n2 = normalizeDate(d2);
    if (!n1 || !n2) return false;
    return n1 === n2;
  }

  function isValidSectionName(str) {
    if (!str) return false;
    const s = cleanStr(str);
    if (s.length === 0 || s.length > 42) return false;
    const low = s.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
    if (/seçiniz|seciniz|tümü|tumu|hepsi|yoklama\s*listesi|devamsızlık\s*listesi|öğrenci\s*yoklama|ders\s*bazlı|günlük\s*yoklama|sınıf\s*listesi/i.test(low)) return false;
    if (/^(?:şube|sube|sınıf|sinif)\b/i.test(low) && !/\d/.test(low)) return false;
    return /\d/.test(s) || /^[A-ZÇĞİÖŞÜ0-9]{1,4}\s*[-/]\s*[A-ZÇĞİÖŞÜ0-9]{1,4}$/i.test(s) || /şubesi/i.test(low);
  }

  function getDirectContextFromDoc(doc) {
    if (!doc) return null;
    let section = '';
    let course = '';
    let date = '';
    let detectedType = 'unknown';

    const headings = doc.querySelectorAll('h1, h2, h3, h4, h5, h6, .page-title, [id*="heading"], [class*="heading"], [class*="title"], [class*="header"]');

    // 1. Date
    // A. Heading with "YYYY-MM-DD Tarihli Öğrenci Devamsızlık Listesi - 5-A"
    for (const h of headings) {
      const m = h.textContent.match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\s*tarihli/i);
      if (m) { date = m[1]; break; }
    }

    // B. Summary pane label "Tarih" across leaf/small elements
    if (!date) {
      const allLabels = doc.querySelectorAll('span, div, label, p, dt, th, td, li');
      for (const el of allLabels) {
        if (el.children.length > 2) continue;
        const txt = cleanStr(el.textContent);
        if (txt.length > 60) continue;
        const inlineMatch = txt.match(/^(?:seçilen\s*)?(?:tarih|date)\s*[:\s]+(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})$/i);
        if (inlineMatch) { date = inlineMatch[1]; break; }

        if (/^(?:seçilen\s*)?(?:tarih|date)\s*:?$/i.test(txt)) {
          const next = el.nextElementSibling;
          if (next) {
            const m = cleanStr(next.textContent).match(/^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})$/);
            if (m) { date = m[1]; break; }
          }
          const parent = el.parentElement;
          if (parent && parent.children.length <= 4) {
            const pm = cleanStr(parent.textContent).match(/(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})/);
            if (pm) { date = pm[1]; break; }
          }
        }
      }
    }

    // C. e-Okul date input & datepicker
    if (!date) {
      const eokulTxt = doc.getElementById('Us_tarih1_txtTarihGiris');
      if (eokulTxt && eokulTxt.value) date = cleanStr(eokulTxt.value);
    }

    if (!date) {
      const dateInput = doc.querySelector(
        'input#tarih, input[name="tarih"], input#Us_tarih1_txtTarihGiris, input[name*="txtTarihGiris"], input[id*="txtTarihGiris"], input[type="date"], input[matdatepicker]'
      );
      if (dateInput && dateInput.value) date = cleanStr(dateInput.value);
    }

    if (!date) {
      const dateSpan = doc.querySelector('.tarih, [id*="lblTarih"], [name*="lblTarih"], .frmIc');
      if (dateSpan) {
        const m = dateSpan.textContent.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}-\d{2}-\d{2})/);
        if (m) date = m[1];
      }
    }

    // 2. Section
    // A. Check table data for section (e.g. e-Okul #dgListem rows: column "Sınıf/Şube")
    const dgTable = doc.getElementById('dgListem') || doc.querySelector('table.frmList');
    if (dgTable && dgTable.rows && dgTable.rows.length > 1) {
      let secCol = 1;
      const ths = dgTable.rows[0].querySelectorAll('td, th');
      ths.forEach((th, idx) => {
        if (/s[ıi]n[ıi]f\s*\/?\s*şube/i.test(cleanStr(th.textContent))) {
          secCol = idx;
        }
      });
      const firstRowCell = dgTable.rows[1].cells[secCol] || dgTable.rows[1].cells[1];
      if (firstRowCell) {
        const val = cleanStr(firstRowCell.textContent);
        if (val && !/^\d{11}$/.test(val) && !/^\d+$/.test(val) && isValidSectionName(val)) {
          section = val;
        }
      }
    }

    // B. Headings (e.g. "2026-11-09 Tarihli Öğrenci Devamsızlık Listesi - 5-A")
    if (!section) {
      for (const h of headings) {
        const txt = cleanStr(h.textContent);
        const m = txt.match(/(?:Sınıf Listesi|Öğrenci Devamsızlık Listesi|Devamsızlık Listesi|Yoklama Listesi)\s*-\s*([A-Za-z0-9çğıöşüÇĞİÖŞÜ\.\/\s\(\)\-]+?)(?:\s+\d+\s+adet|\s+\(|\s*$)/i);
        if (m && isValidSectionName(m[1])) {
          section = cleanStr(m[1]);
          break;
        }
      }
    }

    // C. Summary pane label "Şube" or "Sınıf / Şube" on leaf/small elements
    if (!section) {
      const allLabels = doc.querySelectorAll('span, div, label, p, dt, th, td, li');
      for (const el of allLabels) {
        if (el.children.length > 2) continue;
        const txt = cleanStr(el.textContent);
        if (txt.length > 60) continue;
        const inlineMatch = txt.match(/^(?:seçilen\s*)?(?:şube|sube|sınıf\s*\/\s*şube|sinif\s*\/\s*sube)\s*:\s*(.+)$/i);
        if (inlineMatch && isValidSectionName(inlineMatch[1])) {
          section = cleanStr(inlineMatch[1]);
          break;
        }

        if (/^(?:seçilen\s*)?(?:şube|sube|sınıf\s*\/?\s*şube|sinif\s*\/?\s*sube)\s*:?$/i.test(txt)) {
          const next = el.nextElementSibling;
          if (next) {
            const v = cleanStr(next.textContent);
            if (isValidSectionName(v)) {
              section = v;
              break;
            }
          }
          const parent = el.parentElement;
          if (parent && parent.children.length <= 4) {
            const valEl = parent.querySelector('.meta-value, .val, .value, strong, b, span:last-child, p:last-child, div:last-child');
            if (valEl && valEl !== el) {
              const v = cleanStr(valEl.textContent);
              if (isValidSectionName(v)) {
                section = v;
                break;
              }
            }
          }
        }
      }
    }

    // D. Native select
    if (!section) {
      const secSelect = doc.querySelector(
        'select#sinif-sube, select[name="sinif_sube"], select[id*="ddlSinifSube"], select[name*="ddlSinifSube"]'
      );
      if (secSelect) {
        const raw = (secSelect.selectedIndex >= 0 && secSelect.options && secSelect.options[secSelect.selectedIndex])
          ? cleanStr(secSelect.options[secSelect.selectedIndex].text)
          : cleanStr(secSelect.value);
        if (isValidSectionName(raw)) section = raw;
      }
    }

    // E. Custom / Angular Material selects
    if (!section) {
      const matSelects = doc.querySelectorAll('mat-select, [role="combobox"], [role="listbox"], .custom-select');
      for (const ms of matSelects) {
        const ariaLabel = (ms.getAttribute('aria-label') || '').toLowerCase();
        const placeholder = (ms.getAttribute('placeholder') || '').toLowerCase();
        const prevLabel = (ms.previousElementSibling?.textContent || ms.closest('label, .form-group, .field, mat-form-field')?.textContent || '').toLowerCase();
        if (ariaLabel.includes('şube') || placeholder.includes('şube') || prevLabel.includes('şube') || prevLabel.includes('sınıf')) {
          const valText = cleanStr(ms.querySelector('.mat-select-value-text, .mat-mdc-select-value-text, .selected-value, [class*="value-text"], span')?.textContent || ms.textContent);
          if (isValidSectionName(valText)) {
            section = valText;
            break;
          }
        }
      }
    }

    // 3. Course
    const crsSelect = doc.querySelector(
      'select#ders, select[name="ders"], select#ddlDersler, select[name*="ddlDersler"]'
    );
    if (crsSelect) {
      if (crsSelect.selectedIndex >= 0 && crsSelect.options && crsSelect.options[crsSelect.selectedIndex]) {
        course = cleanStr(crsSelect.options[crsSelect.selectedIndex].text);
      } else {
        course = cleanStr(crsSelect.value);
      }
    }
    if (!course) {
      const lblDers = doc.getElementById('lblDersAdi');
      if (lblDers) course = cleanStr(lblDers.textContent);
    }
    if (!course) {
      for (const h of headings) {
        const m = cleanStr(h.textContent).match(/\(\s*([^\)]+)\s*\)$/);
        if (m) {
          course = cleanStr(m[1]);
          break;
        }
      }
    }

    // 4. Detect type
    const hasAbsenceInputs = Boolean(doc.querySelector('.chk-tamgun, input[id*="chkTamGun"], input[name*="chkTamGun"]'));
    const hasAbsenceHeaders = Array.from(doc.querySelectorAll('th, mat-header-cell, [role="columnheader"]')).some(th => {
      const t = cleanStr(th.textContent).toLowerCase();
      return /tam\s*g[üu]n|sabahtan\s*yar[ıi]m|yar[ıi]m\s*g[üu]n|n[öo]bet|ge[çc]/i.test(t);
    });
    const hasScores = Boolean(doc.querySelector('input.score-input, input[id*="txtPuan"], input[id*="chkS1"]'));

    if ((hasAbsenceInputs || hasAbsenceHeaders) && !hasScores) detectedType = 'absence';
    else if (hasScores && !hasAbsenceInputs && !hasAbsenceHeaders) detectedType = 'scores';

    return { section, course, date, detectedType };
  }

  function evaluateContextMatch(left, right) {
    let leftType = left.detectedType || 'unknown';
    let rightType = right.detectedType || 'unknown';

    // Fallback detection from URL bar inputs if not yet detected by frame
    const leftUrl = (leftUrlInput?.value || '').toLowerCase();
    const rightUrl = (rightUrlInput?.value || '').toLowerCase();
    if (leftType === 'unknown') {
      if (/yoklama|devams[ıi]zl[ıi]k|attendance|absence/.test(leftUrl)) leftType = 'absence';
      else if (/notlar|not[-_]giri[şs]i|grade|score/.test(leftUrl)) leftType = 'scores';
    }
    if (rightType === 'unknown') {
      if (/yoklama|devams[ıi]zl[ıi]k|attendance|absence/.test(rightUrl)) rightType = 'absence';
      else if (/notlar|not[-_]giri[şs]i|grade|score/.test(rightUrl)) rightType = 'scores';
    }

    // Force absence mode only (score sync is disabled)
    transferMode = 'absence';
    activeTransferType = 'absence';

    const hasLeftContext = Boolean(left.section || left.course || left.date || (left.detectedType && left.detectedType !== 'unknown'));
    const hasRightContext = Boolean(right.section || right.course || right.date || (right.detectedType && right.detectedType !== 'unknown'));

    const leftIsBlank = !leftUrlInput?.value || leftUrlInput.value === 'about:blank';
    const rightIsBlank = !rightUrlInput?.value || rightUrlInput.value === 'about:blank';

    if (leftIsBlank || rightIsBlank || !leftLoaded || !rightLoaded) {
      const loadingTxt = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('checkingContext') : 'Checking...';
      return {
        ok: false,
        reason: loadingTxt,
        label: loadingTxt
      };
    }

    // 1. Check data type compatibility between pages
    if (leftType !== 'unknown' && rightType !== 'unknown') {
      if (leftType === 'absence' && rightType === 'scores') {
        const leftName = typeof SplitSyncI18n !== 'undefined' && SplitSyncI18n.getLanguage() === 'tr' ? 'Devamsızlık' : 'Absence';
        const rightName = typeof SplitSyncI18n !== 'undefined' && SplitSyncI18n.getLanguage() === 'tr' ? 'Not Girişi' : 'Scores';
        const reason = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('errDataTypeMismatch', { leftType: leftName, rightType: rightName })
          : `Data type mismatch: Left is ${leftName}, Right is ${rightName}`;
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('typeMismatchLabel', { left: leftName, right: rightName }) : 'Type Mismatch'
        };
      }
      if (leftType === 'scores' && rightType === 'absence') {
        const leftName = typeof SplitSyncI18n !== 'undefined' && SplitSyncI18n.getLanguage() === 'tr' ? 'Not Girişi' : 'Scores';
        const rightName = typeof SplitSyncI18n !== 'undefined' && SplitSyncI18n.getLanguage() === 'tr' ? 'Devamsızlık' : 'Absence';
        const reason = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('errDataTypeMismatch', { leftType: leftName, rightType: rightName })
          : `Data type mismatch: Left is ${leftName}, Right is ${rightName}`;
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('typeMismatchLabel', { left: leftName, right: rightName }) : 'Type Mismatch'
        };
      }
    }

    // 2. Check user forced mode vs page types
    if (transferMode === 'scores' && (leftType === 'absence' || rightType === 'absence')) {
      const reason = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('errTypeScoresOnAbsence') : 'Selected mode is Scores, but pages contain Attendance data.';
      const label = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('modeMismatchLabel') : 'Mode Mismatch';
      return { ok: false, reason, label };
    }
    if (transferMode === 'absence' && (leftType === 'scores' || rightType === 'scores')) {
      const reason = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('errTypeAbsenceOnScores') : 'Selected mode is Absence, but pages contain Scores data.';
      const label = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('modeMismatchLabel') : 'Mode Mismatch';
      return { ok: false, reason, label };
    }

    const isTr = typeof SplitSyncI18n !== 'undefined' && SplitSyncI18n.getLanguage() === 'tr';

    // 3. Mode-specific checks
    if (activeTransferType === 'absence') {
      const typeTitle = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('typeAbsence') : 'Absence';
      const secMatch = sectionsMatch(left.section, right.section);
      const dtMatch = datesMatch(left.date, right.date);
      const leftDateNorm = normalizeDate(left.date);
      const rightDateNorm = normalizeDate(right.date);

      // Left pane has no students listed yet
      if (left.studentCount !== undefined && left.studentCount === 0) {
        const noListReason = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('noStudentListReason') : 'No student list loaded on the left pane yet. Please select a section and date.';
        const noListLabel = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('noStudentListLabel') : 'No Student List';
        return { ok: false, reason: noListReason, label: noListLabel };
      }

      // Section missing on both
      if (!left.section && !right.section) {
        const missingSec = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('errNotDetected') : 'Section could not be detected';
        return { ok: false, reason: missingSec, label: missingSec };
      }

      // Both section AND date mismatch
      if (!secMatch && (!dtMatch || !leftDateNorm || !rightDateNorm)) {
        const reason = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('errBothSectionDateMismatch', {
              leftSec: left.section || '?',
              rightSec: right.section || '?',
              leftDate: leftDateNorm || left.date || '?',
              rightDate: rightDateNorm || right.date || '?'
            })
          : `Section & Date mismatch: Left (${left.section || '?'}, ${leftDateNorm || '?'}) ≠ Right (${right.section || '?'}, ${rightDateNorm || '?'})`;
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('bothSectionDateMismatchLabel') : 'Section & Date Mismatch'
        };
      }

      // Section mismatch
      if (!secMatch) {
        const reason = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('errSectionMismatch', { left: left.section || '?', right: right.section || '?' })
          : `Section mismatch: Left (${left.section || 'None'}) ≠ Right (${right.section || 'None'})`;
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined'
            ? SplitSyncI18n.t('sectionMismatchLabel', { left: left.section || '?', right: right.section || '?' })
            : `Section Mismatch (${left.section || '?'} ≠ ${right.section || '?'})`
        };
      }

      // Date missing on both
      if (!leftDateNorm && !rightDateNorm) {
        const reason = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('errDateMissing') : 'Attendance date could not be detected on both pages';
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('dateNotDetectedLabel') : 'Date Not Detected'
        };
      }

      // Date mismatch (or missing on one)
      if (!dtMatch) {
        const reason = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('errDateMismatch', { left: leftDateNorm || left.date || '?', right: rightDateNorm || right.date || '?' })
          : `Dates do not match: Left (${leftDateNorm || left.date || '?'}) vs Right (${rightDateNorm || right.date || '?'})`;
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined'
            ? SplitSyncI18n.t('dateMismatchLabel', { left: leftDateNorm || left.date || '?', right: rightDateNorm || right.date || '?' })
            : `Date Mismatch (${leftDateNorm || '?'} ≠ ${rightDateNorm || '?'})`
        };
      }

      // Both section AND date MATCH!
      const canonicalDate = leftDateNorm || rightDateNorm;
      return {
        ok: true,
        reason: '',
        label: `${typeTitle} - ${left.section || right.section} (${canonicalDate})`
      };
    } else {
      // Scores validation (section + course)
      const secMatch = sectionsMatch(left.section, right.section);
      const crsMatch = coursesMatch(left.course, right.course);

      if (!left.section && !right.section) {
        const missingTxt = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('errNotDetected') : 'Section could not be detected';
        return { ok: false, reason: missingTxt, label: missingTxt };
      }

      if (!secMatch && !crsMatch) {
        const reason = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('errBothMismatch', {
              leftSec: left.section || '?',
              rightSec: right.section || '?',
              leftCrs: left.course || '?',
              rightCrs: right.course || '?'
            })
          : `Section & Course mismatch: Left (${left.section || '?'}, ${left.course || '?'}) ≠ Right (${right.section || '?'}, ${right.course || '?'})`;
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('bothSectionCourseMismatchLabel') : 'Section & Course Mismatch'
        };
      }

      if (!secMatch) {
        const reason = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('errSectionMismatch', { left: left.section || '?', right: right.section || '?' })
          : `Section mismatch: Left (${left.section || 'None'}) ≠ Right (${right.section || 'None'})`;
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined'
            ? SplitSyncI18n.t('sectionMismatchLabel', { left: left.section || '?', right: right.section || '?' })
            : `Section Mismatch (${left.section || '?'} ≠ ${right.section || '?'})`
        };
      }

      if (!crsMatch) {
        const reason = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('errCourseMismatch', { left: left.course || '?', right: right.course || '?' })
          : `Course mismatch: Left (${left.course || 'None'}) ≠ Right (${right.course || 'None'})`;
        return {
          ok: false,
          reason,
          label: typeof SplitSyncI18n !== 'undefined'
            ? SplitSyncI18n.t('courseMismatchLabel', { left: left.course || '?', right: right.course || '?' })
            : `Course Mismatch (${left.course || '?'} ≠ ${right.course || '?'})`
        };
      }

      return {
        ok: true,
        reason: '',
        label: `${left.course} - ${left.section}`
      };
    }
  }

  function updateContextUI(result) {
    isContextOk = result.ok;
    if (syncLeftToRightBtn) syncLeftToRightBtn.disabled = !result.ok;
    if (syncRightToLeftBtn) syncRightToLeftBtn.disabled = !result.ok;
    if (applySyncBtn) applySyncBtn.disabled = !result.ok;

    if (!contextStatusPill) return;

    if (result.ok) {
      contextStatusPill.className = 'context-pill match';
      let tooltip;
      if (activeTransferType === 'absence') {
        tooltip = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('matchedAbsenceTooltip', { label: result.label })
          : `Matched Section & Date: ${result.label}`;
      } else {
        tooltip = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('matchedTooltip', { label: result.label })
          : `Matched Section & Course: ${result.label}`;
      }
      contextStatusPill.title = tooltip;
      contextStatusPill.innerHTML = `<span class="context-icon">✓</span><span class="context-text">${escapeAttr(result.label)}</span>`;
      if (syncLeftToRightBtn) {
        syncLeftToRightBtn.title = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('syncLeftToRightTitle') : 'Transfer attendance from Left pane to Right pane';
      }
      if (syncRightToLeftBtn) {
        syncRightToLeftBtn.title = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('syncRightToLeftTitle') : 'Transfer attendance from Right pane to Left pane';
      }
      if (applySyncBtn) applySyncBtn.title = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('applySyncBtn') : 'Apply & Sync to Form';
    } else {
      contextStatusPill.className = 'context-pill mismatch';
      const tooltip = activeTransferType === 'absence'
        ? (typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('mismatchAbsenceTooltip', { reason: result.reason }) : `Section & Date Mismatch: ${result.reason}`)
        : (typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('mismatchTooltip', { reason: result.reason }) : `Section & Course Mismatch: ${result.reason}`);
      contextStatusPill.title = tooltip;
      const defaultMismatch = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('mismatchShort') : 'Mismatch';
      contextStatusPill.innerHTML = `<span class="context-icon">⚠️</span><span class="context-text">${escapeAttr(result.label || defaultMismatch)}</span>`;
      if (syncLeftToRightBtn) syncLeftToRightBtn.title = result.reason;
      if (syncRightToLeftBtn) syncRightToLeftBtn.title = result.reason;
      if (applySyncBtn) applySyncBtn.title = result.reason;
    }
  }

  let isCheckingContext = false;
  async function checkContextMatch() {
    if (isCheckingContext) return;
    isCheckingContext = true;
    try {
      const [leftRes, rightRes] = await Promise.all([
        askFrame(leftFrame, 'SPLITSYNC_GET_CONTEXT', {}, 800).catch(() => ({ context: leftContext })),
        askFrame(rightFrame, 'SPLITSYNC_GET_CONTEXT', {}, 800).catch(() => ({ context: rightContext }))
      ]);
      if (leftRes?.context) leftContext = { ...leftContext, ...leftRes.context };
      if (rightRes?.context) rightContext = { ...rightContext, ...rightRes.context };
    } catch {}

    // Direct DOM fallback if accessible - always fresh from live DOM
    try {
      if (leftFrame?.contentDocument) {
        const d = getDirectContextFromDoc(leftFrame.contentDocument);
        if (d) {
          leftContext.section = d.section;
          leftContext.course = d.course;
          leftContext.date = d.date;
          if (d.detectedType && d.detectedType !== 'unknown') leftContext.detectedType = d.detectedType;
        }
        const srcScan = scanSourceDirect(leftFrame);
        if (srcScan && Array.isArray(srcScan.students)) {
          leftContext.studentCount = srcScan.students.length;
        }
      }
    } catch {}
    try {
      if (rightFrame?.contentDocument) {
        const d = getDirectContextFromDoc(rightFrame.contentDocument);
        if (d) {
          rightContext.section = d.section;
          rightContext.course = d.course;
          rightContext.date = d.date;
          if (d.detectedType && d.detectedType !== 'unknown') rightContext.detectedType = d.detectedType;
        }
      }
    } catch {}

    const evalResult = evaluateContextMatch(leftContext, rightContext);
    updateContextUI(evalResult);
    isCheckingContext = false;
    return evalResult;
  }

  // ========================================================
  // AUTO-MAPPING (students are matched by row order)
  // ========================================================
  let currentInferredMappings = [];
  let currentRightInputs = [];

  function cleanStr(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  function isDirectCellChecked(cell) {
    if (!cell) return false;
    const input = cell.querySelector('input[type="radio"], input[type="checkbox"]');
    if (input && input.checked) return true;
    if (cell.getAttribute('role') === 'radio' && cell.getAttribute('aria-checked') === 'true') return true;
    if (cell.getAttribute('role') === 'checkbox' && cell.getAttribute('aria-checked') === 'true') return true;
    const aria = cell.querySelector('[role="radio"][aria-checked="true"], [role="checkbox"][aria-checked="true"]');
    if (aria) return true;
    const activeClass = cell.querySelector('.Mui-checked, .mat-radio-checked, .mat-mdc-radio-checked, .mat-checkbox-checked, .mat-mdc-checkbox-checked, .is-checked, .checked, .selected, .active, [class*="radio-checked"], [class*="checkbox-checked"]');
    if (activeClass) return true;
    const txt = cleanStr(cell.textContent);
    if (/radio_button_checked|check_circle|check|checked/i.test(txt)) return true;
    return false;
  }

  function scanSourceDirect(frame) {
    try {
      const doc = frame.contentDocument || frame.contentWindow?.document;
      if (!doc) return null;
      const students = [];
      const isStudentNo = (str) => /^\d{1,6}$/.test(str);
      const isTCNumber = (str) => /^\d{11}$/.test(str);

      const tableSel = 'table, mat-table, [role="table"]';
      const allTables = Array.from(doc.querySelectorAll(tableSel));
      // Innermost tables first so layout wrapper tables don't produce duplicate rows
      const tables = allTables.filter((t) => !t.querySelector(tableSel))
        .concat(allTables.filter((t) => t.querySelector(tableSel)));
      for (const table of tables) {
        const headerRow = table.querySelector('thead tr, tr.mat-mdc-header-row, mat-header-row, [role="row"]:first-child, tr:first-child');
        const headerCells = headerRow ? Array.from(headerRow.querySelectorAll('th, td, mat-header-cell, [role="columnheader"], .mat-mdc-header-cell')) : [];

        let colNo = -1;
        let colName = -1;
        let colTc = -1;
        let colTam = -1;
        let colSab = -1;
        let colOgl = -1;
        let colNob = -1;
        let colGec = -1;

        headerCells.forEach((th, idx) => {
          const text = cleanStr(th.textContent).replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
          if (/t\.?\s*c\.?|kimlik/i.test(text)) colTc = idx;
          else if (/okul\s*no|öğrenci\s*no|ogrenci\s*no|ogr\s*no|numara/i.test(text) && !text.includes('kimlik') && !text.includes('sıra')) colNo = idx;
          else if (/^(?:no|no\.)$/i.test(text) && colNo === -1) colNo = idx;
          else if (/ad\s*soyad|adı\s*soyadı|adi\s*soyadi|öğrenci\s*adı|ogrenci\s*adi|\bad\b|isim/i.test(text)) colName = idx;
          else if (/tam\s*g[üu]n/i.test(text)) colTam = idx;
          else if (/sabah/i.test(text)) colSab = idx;
          else if (/[öo][ğg]le/i.test(text)) colOgl = idx;
          else if (/n[öo]bet/i.test(text)) colNob = idx;
          else if (/ge[çc]/i.test(text)) colGec = idx;
        });

        let bodyRows = Array.from(table.querySelectorAll('tbody tr, tbody [role="row"]'));
        if (bodyRows.length === 0) {
          const allRows = Array.from(table.querySelectorAll('tr, mat-row, [mat-row], [role="row"]'));
          bodyRows = allRows.filter(r => !r.querySelector('th, mat-header-cell, [role="columnheader"], .mat-mdc-header-cell'));
          if (bodyRows.length === allRows.length && allRows.length > 1) {
            bodyRows = allRows.slice(1);
          }
        }

        bodyRows.forEach((tr) => {
          if (tr.querySelector('th') && !tr.querySelector('td')) return;

          const cells = Array.from(tr.querySelectorAll('td, mat-cell, [mat-cell], .mat-mdc-cell, [role="cell"]'));
          if (cells.length < 2) return;

          let studentNo = '';
          let studentName = '';

          if (colNo >= 0 && cells[colNo]) studentNo = cleanStr(cells[colNo].textContent);
          if (colName >= 0 && cells[colName]) studentName = cleanStr(cells[colName].textContent);

          if (!studentNo) {
            const noEl = tr.querySelector('td.no, [data-no], .student-no');
            if (noEl) studentNo = cleanStr(noEl.dataset?.no || noEl.textContent);
          }
          if (!studentName) {
            const nameEl = tr.querySelector('td.name, .student-name');
            if (nameEl) studentName = cleanStr(nameEl.textContent);
          }

          if (!studentNo || !studentName) {
            for (let cIdx = 0; cIdx < cells.length; cIdx++) {
              const txt = cleanStr(cells[cIdx].textContent);
              if (isStudentNo(txt) && !isTCNumber(txt)) {
                const nextCell = cells[cIdx + 1];
                const nextTxt = nextCell ? cleanStr(nextCell.textContent) : '';
                if (/[a-zA-ZğüşıöçĞÜŞİÖÇ]/.test(nextTxt) && !/^\d+$/.test(nextTxt) && nextTxt.length >= 2) {
                  if (!studentNo) studentNo = txt;
                  if (!studentName) studentName = nextTxt;
                  break;
                }
              }
            }
          }

          if (!studentNo) return;

          const scores = {};
          tr.querySelectorAll('[data-col]').forEach((el) => {
            const v = cleanStr('value' in el ? String(el.value) : el.textContent);
            if (v !== '' && v !== '-') scores[el.getAttribute('data-col')] = v;
          });

          let absence = null;
          if (colTam >= 0 && isDirectCellChecked(cells[colTam])) absence = 'tamgun';
          else if (colSab >= 0 && isDirectCellChecked(cells[colSab])) absence = 'sabah';
          else if (colOgl >= 0 && isDirectCellChecked(cells[colOgl])) absence = 'oglen';
          else if (colNob >= 0 && isDirectCellChecked(cells[colNob])) absence = 'nobet';
          else if (colGec >= 0 && isDirectCellChecked(cells[colGec])) absence = 'gec';

          if (!absence) {
            const chkTam = tr.querySelector('.chk-tamgun, [data-type="tamgun"], input[id*="chkTamGun"]');
            const chkSab = tr.querySelector('.chk-sabah, [data-type="sabah"], input[id*="chkYarimGunSabah"]');
            const chkOgl = tr.querySelector('.chk-oglen, [data-type="oglen"], input[id*="chkYarimGunOglen"]');
            const chkNob = tr.querySelector('.chk-nobet, [data-type="nobet"], input[id*="chkNobet"]');
            const chkGec = tr.querySelector('.chk-gec, [data-type="gec"], input[id*="chkGec"]');

            if (chkTam && chkTam.checked) absence = 'tamgun';
            else if (chkSab && chkSab.checked) absence = 'sabah';
            else if (chkOgl && chkOgl.checked) absence = 'oglen';
            else if (chkNob && chkNob.checked) absence = 'nobet';
            else if (chkGec && chkGec.checked) absence = 'gec';
          }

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

          students.push({
            no: studentNo,
            name: studentName,
            scores,
            absence
          });
        });

        if (students.length > 0) break;
      }
      return { students, scoreTypes: [] };
    } catch { return null; }
  }

  function parseAbsenceRowsFromDoc(doc) {
    if (!doc) return [];
    const rowsMap = new Map();
    const selector = [
      'input[id*="chkTamGun"]', 'input[name*="chkTamGun"]', 'input.chk-tamgun', 'input[data-type="tamgun"]',
      'input[id*="chkYarimGun"]', 'input[name*="chkYarimGun"]', 'input.chk-sabah', 'input[data-type="sabah"]',
      'input.chk-oglen', 'input[data-type="oglen"]',
      'input[id*="chkNobet"]', 'input[name*="chkNobet"]', 'input.chk-nobet', 'input[data-type="nobet"]',
      'input[id*="chkGec"]', 'input[name*="chkGec"]', 'input.chk-gec', 'input[data-type="gec"]'
    ].join(', ');

    doc.querySelectorAll(selector).forEach((el) => {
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
        if (noEl) studentNo = cleanStr(noEl.dataset?.no || noEl.textContent);
        if (nameEl) studentName = cleanStr(nameEl.textContent);

        if (!studentNo && tds.length > 0) {
          for (let i = 0; i < tds.length; i++) {
            const txt = cleanStr(tds[i].textContent);
            if (/^\d{1,6}$/.test(txt) && i > 0) {
              studentNo = txt;
              if (tds[i + 1]) studentName = cleanStr(tds[i + 1].textContent);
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

    if (rowsMap.size === 0) {
      doc.querySelectorAll('table').forEach(table => {
        const candidateRows = [...table.querySelectorAll('tr')].filter(r => r.querySelectorAll('input[type="checkbox"]').length >= 3);
        candidateRows.forEach((tr, trIdx) => {
          const chks = tr.querySelectorAll('input[type="checkbox"]');
          const types = ['tamgun', 'sabah', 'oglen', 'nobet', 'gec'];
          const tds = tr.querySelectorAll('td');
          let studentNo = '';
          let studentName = '';
          for (let i = 0; i < tds.length; i++) {
            const txt = cleanStr(tds[i].textContent);
            if (/^\d{1,6}$/.test(txt) && i > 0) {
              studentNo = txt;
              if (tds[i + 1]) studentName = cleanStr(tds[i + 1].textContent);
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

    return [...rowsMap.values()].sort((a, b) => a.index - b.index);
  }

  function scanTargetDirect(frame) {
    try {
      const doc = frame.contentDocument || frame.contentWindow?.document;
      if (!doc) return null;
      const rowsMap = new Map();
      doc.querySelectorAll('input[id^="dgListem_txt"]').forEach((el) => {
        const m = el.id.match(/^dgListem_txt(Y\d|SZL\d|TPU)_(\d+)$/);
        if (!m || el.type === 'hidden') return;
        const idx = Number(m[2]);
        if (!rowsMap.has(idx)) rowsMap.set(idx, { index: idx, inputs: {} });
        rowsMap.get(idx).inputs[m[1]] = { id: el.id, name: el.name };
      });
      const absenceRows = parseAbsenceRowsFromDoc(doc);
      return {
        rows: [...rowsMap.values()].sort((a, b) => a.index - b.index),
        absenceRows
      };
    } catch { return null; }
  }

  async function runFieldInference(direction = 'ltr') {
    currentSyncDirection = direction === 'rtl' ? 'rtl' : 'ltr';
    const isRtl = currentSyncDirection === 'rtl';
    const sourceFrame = isRtl ? rightFrame : leftFrame;

    const match = await checkContextMatch();
    if (!match.ok) {
      showToast(match.reason, true);
      return false;
    }

    let sourceData;
    try {
      sourceData = await askFrame(sourceFrame, 'SPLITSYNC_SCAN_SOURCE', {}, 1800);
      if (sourceData.context) {
        if (isRtl) rightContext = sourceData.context;
        else leftContext = sourceData.context;
      }
      updateContextUI(evaluateContextMatch(leftContext, rightContext));
    } catch (err) {
      sourceData = scanSourceDirect(sourceFrame);
      if (!sourceData) {
        showToast(err.message, true);
        return false;
      }
    }

    return await runAbsenceFieldInference(sourceData, currentSyncDirection);
  }

  async function runAbsenceFieldInference(sourceData, direction = 'ltr') {
    const isRtl = direction === 'rtl';
    const targetFrame = isRtl ? leftFrame : rightFrame;
    const targetUrlInputEl = isRtl ? leftUrlInput : rightUrlInput;

    let targetData = null;
    try {
      targetData = await askFrame(targetFrame, 'SPLITSYNC_SCAN_TARGET', {}, 2000);
      if (targetData.context) {
        if (isRtl) leftContext = targetData.context;
        else rightContext = targetData.context;
      }
      updateContextUI(evaluateContextMatch(leftContext, rightContext));
    } catch (err) {}

    // Check if targetData had absenceRows, else try direct iframe scan
    if (!targetData || !targetData.absenceRows || targetData.absenceRows.length === 0) {
      const direct = scanTargetDirect(targetFrame);
      if (direct && direct.absenceRows && direct.absenceRows.length > 0) {
        targetData = direct;
      }
    }

    // Secondary fallback: fetch target URL directly and parse DOM
    if (!targetData || !targetData.absenceRows || targetData.absenceRows.length === 0) {
      try {
        const targetUrl = targetUrlInputEl?.value;
        if (targetUrl && !targetUrl.startsWith('about:')) {
          const res = await fetch(targetUrl);
          if (res.ok) {
            const html = await res.text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const parsed = parseAbsenceRowsFromDoc(doc);
            if (parsed && parsed.length > 0) {
              targetData = targetData || {};
              targetData.absenceRows = parsed;
            }
          }
        }
      } catch {}
    }

    const students = sourceData.students || [];
    const targetRows = targetData?.absenceRows || [];

    if (students.length === 0) {
      const msgKey = isRtl ? 'toastNoStudentsRight' : 'toastNoStudents';
      const fallbackMsg = isRtl ? 'Right pane has no students yet.' : 'Left pane has no students yet.';
      const msg = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t(msgKey) : fallbackMsg;
      showToast(msg, true);
      return false;
    }
    if (targetRows.length === 0) {
      const msgKey = isRtl ? 'toastNoTargetAbsenceInputsLeft' : 'toastNoTargetAbsenceInputs';
      const fallbackMsg = isRtl ? 'Left pane attendance inputs not found.' : 'Right pane attendance inputs not found.';
      const msg = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t(msgKey) : fallbackMsg;
      showToast(msg, true);
      return false;
    }

    const hasI18n = typeof SplitSyncI18n !== 'undefined';
    const STATUS_MAP = {
      tamgun: hasI18n ? SplitSyncI18n.t('statusFull') : 'Full Day Absent',
      sabah: hasI18n ? SplitSyncI18n.t('statusMorn') : 'Morning Half Day Absent',
      oglen: hasI18n ? SplitSyncI18n.t('statusAfter') : 'Afternoon Half Day Absent',
      nobet: hasI18n ? SplitSyncI18n.t('statusGuard') : 'On Duty (Guard)',
      gec: hasI18n ? SplitSyncI18n.t('statusLate') : 'Late'
    };
    const presentLabel = hasI18n ? SplitSyncI18n.t('statusPresent') : 'Present (Attended)';

    currentRightInputs = [];
    targetRows.forEach((row) => {
      const rPrefix = hasI18n ? SplitSyncI18n.t('rowLabel', { num: row.index + 1 }) : `Row ${row.index + 1}`;
      currentRightInputs.push({
        name: `row_${row.index}`,
        label: `${rPrefix}: ${row.studentNo} ${row.studentName}`,
        selector: `#dgListem_chkTamGun_${row.index}`,
        rowIndex: row.index,
        studentNo: row.studentNo,
        studentName: row.studentName,
        inputs: row.inputs,
        mode: row.mode,
        colMap: row.colMap,
        hdnSecimId: row.hdnSecimId
      });
    });

    const rowForStudent = matchStudentsToRows(students, targetRows);
    const unmatchedCount = students.length - rowForStudent.size;

    currentInferredMappings = [];
    students.forEach((student, idx) => {
      const row = rowForStudent.get(idx);
      if (!row) return;

      const statusKey = student.absence;
      const statusLabel = statusKey ? (STATUS_MAP[statusKey] || statusKey) : presentLabel;

      currentInferredMappings.push({
        dataType: 'absence',
        direction: currentSyncDirection,
        studentNo: student.no,
        studentName: student.name,
        status: statusKey,
        targetRowIndex: row.index,
        targetStudentNo: row.studentNo,
        inputs: row.inputs,
        mode: row.mode,
        colMap: row.colMap,
        hdnSecimId: row.hdnSecimId,
        source: {
          key: `${student.no}|absence`,
          label: `${student.no} ${student.name}`,
          value: statusLabel,
          selector: ''
        },
        matchedTarget: currentRightInputs.find((ri) => ri.rowIndex === row.index),
        score: 1.0
      });
    });

    if (currentInferredMappings.length === 0) {
      showToast(hasI18n
        ? SplitSyncI18n.t('toastNoStudentMatch')
        : 'No students could be matched between the panes (by number or name).', true);
      return false;
    }
    if (unmatchedCount > 0) {
      showToast(hasI18n
        ? SplitSyncI18n.t('toastUnmatchedStudents', { count: unmatchedCount })
        : `${unmatchedCount} student(s) could not be matched by number or name and were skipped.`, true);
    }

    renderMappingModal();
    return true;
  }

  // Matches source students to target rows by identity, never by position
  // (unless the target exposes no identifiers at all). Each row is used once.
  // Priority: number + name, then name, then number.
  function matchStudentsToRows(students, targetRows) {
    const normNo = (v) => String(v || '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    const normName = (v) => cleanTurkish(v);

    const result = new Map(); // student index -> row
    const usedRows = new Set();
    const pending = new Set(students.map((_, i) => i));

    const pass = (isMatch) => {
      for (const i of [...pending]) {
        const s = students[i];
        const candidates = targetRows.filter((r) => !usedRows.has(r) && isMatch(s, r));
        if (candidates.length !== 1) continue; // ambiguous or none -> leave for later passes
        result.set(i, candidates[0]);
        usedRows.add(candidates[0]);
        pending.delete(i);
      }
    };

    pass((s, r) => normNo(s.no) && normNo(s.no) === normNo(r.studentNo) &&
                   normName(s.name) && normName(s.name) === normName(r.studentName));
    pass((s, r) => normName(s.name) && normName(s.name) === normName(r.studentName));
    pass((s, r) => normNo(s.no) && normNo(s.no) === normNo(r.studentNo));

    // Positional fallback only when the target has no usable identifiers.
    const targetHasIds = targetRows.some((r) => normNo(r.studentNo) || normName(r.studentName));
    if (!targetHasIds) {
      students.forEach((_, i) => {
        if (targetRows[i]) result.set(i, targetRows[i]);
      });
    }
    return result;
  }

  async function runScoreFieldInference(leftData) {
    const students = leftData.students || [];
    const sourceScoreTypes = leftData.scoreTypes || [];

    // Sync score type checkboxes to right pane
    let scoreTypesSynced = 0;
    try {
      const syncRes = await askFrame(rightFrame, 'SPLITSYNC_SYNC_SCORE_TYPES', { scoreTypes: sourceScoreTypes });
      scoreTypesSynced = syncRes?.activeCount || 0;
    } catch {}

    // Allow right frame DOM event listeners to render/enable columns
    await new Promise(r => setTimeout(r, 60));

    let rightData;
    try {
      rightData = await askFrame(rightFrame, 'SPLITSYNC_SCAN_TARGET', {}, 1800);
      if (rightData.context) rightContext = rightData.context;
      updateContextUI(evaluateContextMatch(leftContext, rightContext));
    } catch (err) {
      rightData = scanTargetDirect(rightFrame);
      if (!rightData) {
        showToast(err.message, true);
        return false;
      }
    }

    const rows = rightData.rows || [];

    if (students.length === 0) {
      if (scoreTypesSynced > 0) {
        const msg = typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('toastSyncedTypesOnly')
          : `Synced score types on right pane!`;
        showToast(msg);
        return true;
      }
      const noStudMsg = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('toastNoStudents') : 'Left pane has no students yet.';
      showToast(noStudMsg, true);
      return false;
    }
    if (rows.length === 0) {
      const noRowsMsg = typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('toastNoTargetInputs') : 'Right pane score inputs not found.';
      showToast(noRowsMsg, true);
      return false;
    }

    const hasI18n = typeof SplitSyncI18n !== 'undefined';
    currentRightInputs = [];
    rows.forEach((row) => {
      const rPrefix = hasI18n ? SplitSyncI18n.t('rowLabel', { num: row.index + 1 }) : `Row ${row.index + 1}`;
      Object.entries(row.inputs).forEach(([key, inp]) => {
        currentRightInputs.push({
          name: inp.name || inp.id,
          label: `${rPrefix} / ${key}`,
          selector: `#${inp.id}`,
          rowIndex: row.index,
          key
        });
      });
    });

    currentInferredMappings = [];
    students.forEach((student, idx) => {
      const row = rows[idx];
      if (!row) return;
      Object.entries(student.scores).forEach(([colId, value]) => {
        const key = targetKeyFor(colId);
        const inp = key && row.inputs[key];
        if (!inp) return;
        currentInferredMappings.push({
          dataType: 'scores',
          source: {
            key: `${student.no}|${colId}`,
            label: `${student.no} ${student.name} - ${colLabel(colId)}`,
            value: String(value),
            selector: ''
          },
          matchedTarget: currentRightInputs.find((ri) => ri.selector === `#${inp.id}`),
          score: 1.0
        });
      });
    });

    if (currentInferredMappings.length === 0) {
      if (scoreTypesSynced > 0) {
        showToast(hasI18n
          ? SplitSyncI18n.t('toastSyncedTypesNoScores', { count: scoreTypesSynced })
          : `Synced ${scoreTypesSynced} score type(s) on right pane. No active student scores to fill.`);
        return true;
      }
      showToast(hasI18n
        ? SplitSyncI18n.t('toastNoActiveScores')
        : 'No filled, active scores found in the left pane. Select a score type and enter scores.', true);
      return false;
    }

    renderMappingModal();
    return true;
  }

  function renderMappingModal() {
    inferredTableBody.innerHTML = '';
    let matchedCount = currentInferredMappings.length;
    const hasI18n = typeof SplitSyncI18n !== 'undefined';
    const exactLabel = hasI18n ? SplitSyncI18n.t('exactMatchChip') : 'Exact (100%)';
    const skipLabel = hasI18n ? SplitSyncI18n.t('skipOption') : '-- Skip / Do not populate --';

    currentInferredMappings.forEach((item, index) => {
      const tr = document.createElement('tr');
      const confidenceChip = `<span class="confidence-chip confidence-high">${exactLabel}</span>`;

      let targetOptions = `<option value="">${skipLabel}</option>`;
      currentRightInputs.forEach((ri) => {
        const isSelected = item.matchedTarget && (
          item.matchedTarget.selector === ri.selector ||
          item.matchedTarget.rowIndex === ri.rowIndex
        );
        const optLabel = ri.label || `${ri.name}`;
        targetOptions += `<option value="${escapeAttr(ri.selector)}" data-target-name="${escapeAttr(ri.name)}" ${isSelected ? 'selected' : ''}>${optLabel}</option>`;
      });

      tr.innerHTML = `
        <td>
          <span class="src-item-label">${item.source.label}</span>
          <span class="src-item-val" title="${item.source.value}">"${item.source.value}"</span>
        </td>
        <td style="text-align: center; color: #60a5fa; font-weight: bold;">➔</td>
        <td>
          <select class="target-select-dropdown" data-index="${index}">
            ${targetOptions}
          </select>
        </td>
        <td style="text-align: center;">
          ${confidenceChip}
        </td>
      `;

      inferredTableBody.appendChild(tr);
    });

    inferredBadge.textContent = hasI18n
      ? SplitSyncI18n.t('modalBadgeInferred', { count: matchedCount })
      : `${matchedCount} Fields Mapped`;
    mappingModal.classList.add('show');
  }

  function hideModal() {
    mappingModal.classList.remove('show');
  }

  closeModalBtn.addEventListener('click', hideModal);
  cancelModalBtn.addEventListener('click', hideModal);
  mappingModal.addEventListener('click', (e) => {
    if (e.target === mappingModal) hideModal();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideModal();
  });

  // ========================================================
  // INSTANTANEOUS FORM POPULATION (DIRECT DOM WRITING)
  // ========================================================
  async function populateRightForm(approvedMappings, extractedData) {
    const items = [];
    for (const m of approvedMappings) {
      const val = extractedData[m.sourceKey];
      if (val === undefined) continue;
      items.push({ selector: m.targetSelector || '', name: m.targetName || '', value: val });
    }

    try {
      const res = await askFrame(rightFrame, 'SPLITSYNC_APPLY', { items }, 2500);
      return res.count || 0;
    } catch (err) {
      // Direct DOM fallback
      try {
        const doc = rightFrame.contentDocument || rightFrame.contentWindow?.document;
        if (doc) {
          let count = 0;
          items.forEach((it) => {
            const el = (it.selector ? doc.querySelector(it.selector) : null) || (it.name ? doc.querySelector(`[name="${it.name}"]`) : null);
            if (!el) return;
            if (el.type === 'checkbox') {
              el.checked = Boolean(it.value && it.value !== 'false' && it.value !== '0');
            } else {
              el.value = it.value;
            }
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.style.backgroundColor = '#ecfdf5';
            el.style.outline = '2px solid #10b981';
            setTimeout(() => { el.style.outline = ''; }, 3000);
            count++;
          });
          return count;
        }
      } catch (innerErr) {}
      showToast(err.message, true);
      return 0;
    }
  }

  async function populateFormAbsence(targetFrame, absenceItems) {
    try {
      const res = await askFrame(targetFrame, 'SPLITSYNC_APPLY_ABSENCE', { absenceItems }, 2500);
      return res.count || 0;
    } catch (err) {
      // Direct DOM fallback
      try {
        const doc = targetFrame.contentDocument || targetFrame.contentWindow?.document;
        if (doc) {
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
            const targetStatus = item.status;
            let matchedTr = null;
            types.forEach((t) => {
              let el = null;
              if (item.inputs && item.inputs[t]) {
                el = (item.inputs[t].id ? doc.getElementById(item.inputs[t].id) : null) ||
                     (item.inputs[t].name ? doc.querySelector(`[name="${item.inputs[t].name}"]`) : null);
              }
              if (!el && item.rowIndex !== undefined) {
                el = doc.getElementById(`dgListem_${eokulNameMap[t]}_${item.rowIndex}`) ||
                     doc.querySelector(`input[id*="${eokulNameMap[t]}"][id*="${item.rowIndex}"]`) ||
                     doc.querySelector(`input[name*="${eokulNameMap[t]}"][name*="${item.rowIndex}"]`);
                if (!el) {
                  const trs = [...doc.querySelectorAll('table tr')].filter(r => r.querySelectorAll('input[type="checkbox"]').length >= 3);
                  if (trs[item.rowIndex]) {
                    const chks = trs[item.rowIndex].querySelectorAll('input[type="checkbox"]');
                    const typeIdx = types.indexOf(t);
                    if (chks[typeIdx]) el = chks[typeIdx];
                  }
                }
              }
              if (!el && item.studentNo) {
                el = doc.querySelector(`input[data-no="${item.studentNo}"][data-type="${t}"]`);
              }
              if (!el) return;
              if (!matchedTr) matchedTr = el.closest('tr');

              const shouldCheck = (targetStatus === t);
              el.checked = shouldCheck;

              if (shouldCheck) {
                if (typeof el.onclick === 'function') {
                  try { el.onclick(); } catch {}
                }
                const fnName = eokulFnMap[t];
                if (fnName && typeof targetFrame.contentWindow[fnName] === 'function') {
                  try { targetFrame.contentWindow[fnName](el, el.id); } catch {}
                }
                el.style.outline = '2px solid #10b981';
                setTimeout(() => { el.style.outline = ''; }, 3500);
              }

              el.dispatchEvent(new Event('change', { bubbles: true }));
              el.dispatchEvent(new Event('input', { bubbles: true }));
            });

            if (matchedTr) {
              matchedTr.style.backgroundColor = '#ecfdf5';
              setTimeout(() => { matchedTr.style.backgroundColor = ''; }, 3500);
            }

            const hdnId = item.hdnSecimId || (item.rowIndex !== undefined ? `dgListem_hdnSecim_${item.rowIndex}` : null);
            const hdn = hdnId ? doc.getElementById(hdnId) : null;
            if (hdn) {
              hdn.value = targetStatus ? '1' : '';
            }
            count++;
          });
          return count;
        }
      } catch (innerErr) {}
      showToast(err.message, true);
      return 0;
    }
  }

  // Apply & Sync handler
  applySyncBtn.addEventListener('click', async () => {
    const match = await checkContextMatch();
    if (!match.ok) {
      showToast(match.reason, true);
      return;
    }

    applySyncBtn.disabled = true;
    applySyncBtn.innerHTML = `<span>⏳ ${typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('syncing') : 'Syncing...'}</span>`;

    try {
      // Check if absence mapping
      if (currentInferredMappings[0]?.dataType === 'absence') {
        const rows = inferredTableBody.querySelectorAll('tr');
        const absenceItems = [];
        rows.forEach((row, i) => {
          const select = row.querySelector('.target-select-dropdown');
          const mappingItem = currentInferredMappings[i];
          if (!select.value || !mappingItem) return;
          // Honor the row the user picked in the dropdown (may differ from the inferred one)
          const chosen = currentRightInputs.find((ri) => ri.selector === select.value);
          if (!chosen) return;
          absenceItems.push({
            rowIndex: chosen.rowIndex,
            studentNo: chosen.studentNo,
            status: mappingItem.status,
            inputs: chosen.inputs,
            mode: chosen.mode,
            colMap: chosen.colMap,
            hdnSecimId: chosen.hdnSecimId
          });
        });

        if (absenceItems.length === 0) {
          showToast(typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('toastNoFieldsSelected') : 'No fields selected to populate.', true);
          hideModal();
          return;
        }

        const isRtl = currentSyncDirection === 'rtl';
        const targetFrame = isRtl ? leftFrame : rightFrame;
        const filled = await populateFormAbsence(targetFrame, absenceItems);
        const toastKey = isRtl ? 'toastSyncedAbsenceRtl' : 'toastSyncedAbsenceLtr';
        const fallbackMsg = isRtl
          ? `Transferred attendance for ${filled} students (Right → Left)!`
          : `Transferred attendance for ${filled} students (Left → Right)!`;
        showToast(typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t(toastKey, { count: filled })
          : fallbackMsg);
        hideModal();
        return;
      }

      // Existing Score mappings
      const rows = inferredTableBody.querySelectorAll('tr');
      const approvedMappings = [];
      const extractedData = {};

      rows.forEach((row, i) => {
        const select = row.querySelector('.target-select-dropdown');
        const targetSelector = select.value;
        const targetName = select.options[select.selectedIndex]?.getAttribute('data-target-name') || '';
        const mappingItem = currentInferredMappings[i];

        if ((targetSelector || targetName) && mappingItem) {
          approvedMappings.push({
            sourceKey: mappingItem.source.key,
            sourceSelector: mappingItem.source.selector,
            targetSelector: targetSelector,
            targetName: targetName
          });
          extractedData[mappingItem.source.key] = mappingItem.source.value;
        }
      });

      if (approvedMappings.length === 0) {
        showToast(typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('toastNoFieldsSelected') : 'No fields selected to populate.', true);
        hideModal();
        return;
      }

      if (saveInferredAsDefault.checked && typeof chrome !== 'undefined' && chrome.storage?.sync) {
        chrome.storage.sync.set({ fieldMappings: approvedMappings });
      }

      const filled = await populateRightForm(approvedMappings, extractedData);
      showToast(typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('toastPopulatedFields', { count: filled }) : `Successfully populated ${filled} form fields in right pane!`);
      hideModal();
    } catch (err) {
      showToast(typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('toastSyncError', { error: err.message }) : 'Sync error: ' + err.message, true);
    } finally {
      applySyncBtn.disabled = !isContextOk;
      applySyncBtn.innerHTML = `<span>${typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('applySyncBtn') : '⚡ Apply & Sync to Form'}</span>`;
    }
  });

  mapFieldsBtn.addEventListener('click', () => runFieldInference('ltr'));

  // Two-way Quick Sync handler for attendance (Left -> Right and Right -> Left)
  async function handleQuickSync(direction, triggerBtn) {
    if (!triggerBtn || triggerBtn.disabled) return;
    const isRtl = direction === 'rtl';
    const match = await checkContextMatch();
    if (!match.ok) {
      showToast(match.reason, true);
      return;
    }

    if (syncLeftToRightBtn) syncLeftToRightBtn.disabled = true;
    if (syncRightToLeftBtn) syncRightToLeftBtn.disabled = true;
    triggerBtn.innerHTML = `<span class="icon">⏳</span><span>${typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('syncing') : 'Syncing...'}</span>`;

    try {
      if (!(await runFieldInference(direction))) return;

      // Handle Absence Quick Sync
      if (activeTransferType === 'absence') {
        const absenceItems = currentInferredMappings.map(item => ({
          rowIndex: item.targetRowIndex,
          studentNo: item.targetStudentNo,
          status: item.status,
          inputs: item.inputs,
          mode: item.mode,
          colMap: item.colMap,
          hdnSecimId: item.hdnSecimId
        }));

        hideModal();
        const targetFrame = isRtl ? leftFrame : rightFrame;
        const filled = await populateFormAbsence(targetFrame, absenceItems);
        const toastKey = isRtl ? 'toastSyncedAbsenceRtl' : 'toastSyncedAbsenceLtr';
        const fallbackMsg = isRtl
          ? `Transferred attendance for ${filled} students (Right → Left)!`
          : `Transferred attendance for ${filled} students (Left → Right)!`;
        showToast(typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t(toastKey, { count: filled })
          : fallbackMsg);
        return;
      }

      // Handle Scores Quick Sync
      const approvedMappings = [];
      const extractedData = {};

      for (const item of currentInferredMappings) {
        if (item.matchedTarget) {
          approvedMappings.push({
            sourceKey: item.source.key,
            sourceSelector: item.source.selector,
            targetSelector: item.matchedTarget.selector,
            targetName: item.matchedTarget.name
          });
          extractedData[item.source.key] = item.source.value;
        }
      }

      hideModal();
      if (approvedMappings.length > 0) {
        const filled = await populateRightForm(approvedMappings, extractedData);
        showToast(typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('toastSyncedScoreTypes', { count: filled })
          : `Quick Sync: Synced score types & populated ${filled} student fields!`);
      } else {
        showToast(typeof SplitSyncI18n !== 'undefined'
          ? SplitSyncI18n.t('toastSyncedTypesOnly')
          : `Quick Sync: Synced score types on right pane!`);
      }
    } catch (err) {
      showToast(typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('toastSyncError', { error: err.message }) : 'Sync error: ' + err.message, true);
    } finally {
      const rightArrowSvg = '<svg class="btn-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="13 6 19 12 13 18"></polyline></svg>';
      const leftArrowSvg = '<svg class="btn-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="11 6 5 12 11 18"></polyline></svg>';
      if (syncLeftToRightBtn) {
        syncLeftToRightBtn.disabled = !isContextOk;
        syncLeftToRightBtn.innerHTML = `<span data-i18n="syncLeftToRight">${typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('syncLeftToRight') : 'Transfer Left to Right'}</span>${rightArrowSvg}`;
      }
      if (syncRightToLeftBtn) {
        syncRightToLeftBtn.disabled = !isContextOk;
        syncRightToLeftBtn.innerHTML = `${leftArrowSvg}<span data-i18n="syncRightToLeft">${typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t('syncRightToLeft') : 'Transfer Right to Left'}</span>`;
      }
    }
  }

  if (syncLeftToRightBtn) {
    syncLeftToRightBtn.addEventListener('click', () => handleQuickSync('ltr', syncLeftToRightBtn));
  }
  if (syncRightToLeftBtn) {
    syncRightToLeftBtn.addEventListener('click', () => handleQuickSync('rtl', syncRightToLeftBtn));
  }

  // Listen for real-time context updates from iframes
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'SPLITSYNC_CONTEXT_UPDATE') {
      if (e.source === leftFrame.contentWindow || e.data.role === 'left') {
        leftContext = e.data.context || leftContext;
      } else if (e.source === rightFrame.contentWindow || e.data.role === 'right') {
        rightContext = e.data.context || rightContext;
      }
      updateContextUI(evaluateContextMatch(leftContext, rightContext));
    } else if (e.data?.type === 'SPLITSYNC_FRAME_READY') {
      if (e.data.context) {
        if (e.source === leftFrame.contentWindow || e.data.role === 'left') {
          leftContext = e.data.context;
        } else if (e.source === rightFrame.contentWindow || e.data.role === 'right') {
          rightContext = e.data.context;
        }
        updateContextUI(evaluateContextMatch(leftContext, rightContext));
      }
    }
  });

  // Auto-Sync on Frame Load
  let leftLoaded = false;
  let rightLoaded = false;

  leftFrame.addEventListener('load', () => {
    leftLoaded = true;
    checkContextMatch();
  });

  rightFrame.addEventListener('load', () => {
    rightLoaded = true;
    checkContextMatch();
  });

  // Periodically check context in case iframe dropdowns or table rows change without a direct event
  setInterval(checkContextMatch, 600);
});


