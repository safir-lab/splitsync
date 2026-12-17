// options/options.js - Settings & Field Mappings controller with Student Grading Preset

document.addEventListener('DOMContentLoaded', async () => {
  const tr = (key, params) => (typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t(key, params) : key);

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
      }
    });
  });

  const defaultLeftUrlInput = document.getElementById('defaultLeftUrl');
  const defaultRightUrlInput = document.getElementById('defaultRightUrl');
  const mappingsTableBody = document.getElementById('mappingsTableBody');
  const addMappingBtn = document.getElementById('addMappingBtn');
  const loadPresetMappingsBtn = document.getElementById('loadPresetMappingsBtn');
  const loadStudentPresetBtn = document.getElementById('loadStudentPresetBtn');
  const prefAutoFill = document.getElementById('prefAutoFill');
  const prefFloatingWidgets = document.getElementById('prefFloatingWidgets');
  const saveTopBtn = document.getElementById('saveTopBtn');
  const saveBottomBtn = document.getElementById('saveBottomBtn');
  const saveAlert = document.getElementById('saveAlert');

  // Predefined Student Grading Preset (10 students)
  const STUDENT_GRADING_MAPPINGS = [];
  for (let i = 1; i <= 10; i++) {
    STUDENT_GRADING_MAPPINGS.push({
      sourceKey: `student_${i}_name`,
      sourceSelector: `#student-${i}-name`,
      sourceAttr: 'textContent',
      targetSelector: `input[name="student_name_${i}"]`
    });
    STUDENT_GRADING_MAPPINGS.push({
      sourceKey: `student_${i}_average`,
      sourceSelector: `#student-${i}-average`,
      sourceAttr: 'textContent',
      targetSelector: `input[name="grade_${i}"]`
    });
  }

  // Predefined Support Ticket Demo Preset
  const DEMO_MAPPINGS = [
    { sourceKey: 'fullName', sourceSelector: '#customer-name', sourceAttr: 'textContent', targetSelector: 'input[name="full_name"]' },
    { sourceKey: 'email', sourceSelector: '#customer-email', sourceAttr: 'textContent', targetSelector: 'input[name="email"]' },
    { sourceKey: 'phone', sourceSelector: '#customer-phone', sourceAttr: 'textContent', targetSelector: 'input[name="phone"]' },
    { sourceKey: 'company', sourceSelector: '#customer-company', sourceAttr: 'textContent', targetSelector: 'input[name="company"]' },
    { sourceKey: 'ticketId', sourceSelector: '#ticket-id', sourceAttr: 'textContent', targetSelector: 'input[name="ticket_reference"]' },
    { sourceKey: 'priority', sourceSelector: '#ticket-priority', sourceAttr: 'textContent', targetSelector: 'select[name="priority"]' },
    { sourceKey: 'issue', sourceSelector: '#ticket-issue', sourceAttr: 'textContent', targetSelector: 'textarea[name="issue_description"]' }
  ];

  function renderMappingRow(mapping = {}) {
    const trEl = document.createElement('tr');
    trEl.className = 'mapping-row';

    trEl.innerHTML = `
      <td>
        <input type="text" class="table-input field-key" placeholder="student_1_name" value="${mapping.sourceKey || ''}">
      </td>
      <td>
        <input type="text" class="table-input source-sel" placeholder="#student-1-name" value="${mapping.sourceSelector || ''}">
      </td>
      <td>
        <select class="table-select source-attr">
          <option value="textContent" data-i18n="optionsAttrText" ${mapping.sourceAttr === 'textContent' || !mapping.sourceAttr ? 'selected' : ''}>${tr('optionsAttrText')}</option>
          <option value="value" data-i18n="optionsAttrValue" ${mapping.sourceAttr === 'value' ? 'selected' : ''}>${tr('optionsAttrValue')}</option>
        </select>
      </td>
      <td>
        <input type="text" class="table-input target-sel" placeholder="input[name='student_name_1']" value="${mapping.targetSelector || ''}">
      </td>
      <td style="text-align: center;">
        <button type="button" class="btn-delete" data-i18n-title="optionsDeleteRuleTitle" title="${tr('optionsDeleteRuleTitle')}">✕</button>
      </td>
    `;

    trEl.querySelector('.btn-delete').addEventListener('click', () => {
      trEl.remove();
    });

    mappingsTableBody.appendChild(trEl);
  }

  // Load existing config
  const defaults = {
    leftUrl: '',
    rightUrl: '',
    fieldMappings: STUDENT_GRADING_MAPPINGS,
    autoFillOnLoad: false,
    showFloatingWidgets: true,
    highlightFilled: true
  };

  const config = await chrome.storage.sync.get(defaults);

  defaultLeftUrlInput.value = config.leftUrl;
  defaultRightUrlInput.value = config.rightUrl;
  prefAutoFill.checked = config.autoFillOnLoad;
  prefFloatingWidgets.checked = config.showFloatingWidgets;

  const mappingsToRender = config.fieldMappings && config.fieldMappings.length > 0
    ? config.fieldMappings
    : STUDENT_GRADING_MAPPINGS;

  mappingsToRender.forEach((m) => renderMappingRow(m));

  addMappingBtn.addEventListener('click', () => {
    renderMappingRow();
  });

  if (loadStudentPresetBtn) {
    loadStudentPresetBtn.addEventListener('click', () => {
      mappingsTableBody.innerHTML = '';
      STUDENT_GRADING_MAPPINGS.forEach((m) => renderMappingRow(m));
      defaultLeftUrlInput.value = '';
      defaultRightUrlInput.value = '';
      showSaveNotification(tr('optionsStudentPresetLoadedToast'));
    });
  }

  loadPresetMappingsBtn.addEventListener('click', () => {
    mappingsTableBody.innerHTML = '';
    DEMO_MAPPINGS.forEach((m) => renderMappingRow(m));
    showSaveNotification(tr('optionsTicketPresetLoadedToast'));
  });

  function getTableMappings() {
    const rows = mappingsTableBody.querySelectorAll('.mapping-row');
    const result = [];
    rows.forEach((row) => {
      const key = row.querySelector('.field-key').value.trim();
      const sourceSelector = row.querySelector('.source-sel').value.trim();
      const sourceAttr = row.querySelector('.source-attr').value;
      const targetSelector = row.querySelector('.target-sel').value.trim();

      if (key && sourceSelector && targetSelector) {
        result.push({ sourceKey: key, sourceSelector, sourceAttr, targetSelector });
      }
    });
    return result;
  }

  function showSaveNotification(text) {
    const msg = text || tr('optionsSavedToast');
    saveAlert.textContent = '✅ ' + msg;
    saveAlert.className = 'save-alert show';
    setTimeout(() => {
      saveAlert.className = 'save-alert';
    }, 3500);
  }

  async function handleSave() {
    const updated = {
      leftUrl: defaultLeftUrlInput.value.trim(),
      rightUrl: defaultRightUrlInput.value.trim(),
      fieldMappings: getTableMappings(),
      autoFillOnLoad: prefAutoFill.checked,
      showFloatingWidgets: prefFloatingWidgets.checked
    };

    await chrome.storage.sync.set(updated);
    showSaveNotification();
  }

  saveTopBtn.addEventListener('click', handleSave);
  saveBottomBtn.addEventListener('click', handleSave);
});
