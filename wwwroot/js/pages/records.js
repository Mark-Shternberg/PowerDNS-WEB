// ========================= LOCALIZATION =========================
const fmt = (s, ...args) => s.replace(/{(\d+)}/g, (m, i) => (args[i] ?? m));

// ========================= FORM VALIDATION =========================
(() => {
  'use strict';
  const forms = document.querySelectorAll('.needs-validation');
  Array.from(forms).forEach(form => {
    form.addEventListener('submit', evt => {
      if (!form.checkValidity()) { evt.preventDefault(); evt.stopPropagation(); }
      form.classList.add('was-validated');
    }, false);
  });
})();

// ========================= ADD RECORD FORM =========================
function toggleAddRequired() {
  const t = document.getElementById('recordType').value;
  const show = id => document.getElementById(id).classList.remove('d-none');
  const hide = id => document.getElementById(id).classList.add('d-none');

  // hide all optional
  ['txtField','nsField','httpsSvcbField','mxPriorityField','srvPriorityField','srvWeightField','srvPortField'].forEach(hide);
  const val = document.getElementById('recordValue');
  const help = document.getElementById('helpGeneric');
  val.required = false;
  document.getElementById('txtValue').required = false;
  document.getElementById('nsTarget').required = false;
  document.getElementById('httpsValue').required = false;
  ['mxPriority','srvPriority','srvWeight','srvPort'].forEach(id => document.getElementById(id).required = false);
  document.getElementById('valueField').classList.remove('d-none');
  help.classList.add('d-none');

  if (t === 'TXT') { show('txtField'); document.getElementById('txtValue').required = true; document.getElementById('valueField').classList.add('d-none'); }
  else if (t === 'NS') { show('nsField'); document.getElementById('nsTarget').required = true; document.getElementById('valueField').classList.add('d-none'); help.classList.remove('d-none'); }
  else if (t === 'HTTPS') { show('httpsSvcbField'); document.getElementById('httpsValue').required = true; document.getElementById('valueField').classList.add('d-none'); }
  else if (t === 'MX') { show('mxPriorityField'); val.required = true; help.classList.remove('d-none'); }
  else if (t === 'SRV') { ['srvPriorityField','srvWeightField','srvPortField'].forEach(show); val.required = true; help.classList.remove('d-none'); }
  else { val.required = true; if (t==='CNAME' || t==='AAAA' || t==='A') help.classList.remove('d-none'); }
  document.querySelectorAll('#recordValue, #txtValue, #nsTarget, #httpsValue, #mxPriority, #srvPriority, #srvWeight, #srvPort').forEach(input => {
    input.disabled = !!input.closest('.d-none');
    input.setCustomValidity('');
  });
}
if (document.getElementById('recordType')) toggleAddRequired();

// Group preferences survive the redirect after a record operation.
(() => {
    const workspace = document.getElementById('recordWorkspace');
    const groups = Array.from(workspace.querySelectorAll('.record-group'), element => ({
        element,
        key: element.dataset.group,
        count: element.querySelector('[data-count]'),
        rows: Array.from(element.querySelectorAll('.zone-record'), row => ({
            row,
            searchable: [row.dataset.name, row.dataset.type, row.querySelector('code').textContent].join(' ').toLowerCase()
        }))
    }));
    const filter = document.getElementById('searchRecords');
    const clear = document.getElementById('clearSearch');
    const noMatches = document.getElementById('recordNoMatches');
    const editor = document.getElementById('recordEditor');
    const key = 'powerdns-web:records:' + JSON.stringify([workspace.dataset.user ?? '', workspace.dataset.zone.toLowerCase()]);

    let preferences;
    let resume;
    try { preferences = JSON.parse(localStorage.getItem(key)); } catch {}
    try {
        resume = JSON.parse(sessionStorage.getItem(key));
        sessionStorage.removeItem(key);
    } catch {}
    const opened = new Set(Array.isArray(preferences?.open) ? preferences.open : groups.filter(group => group.element.open).map(group => group.key));
    const closedWhileFiltering = new Set(Array.isArray(resume?.closed) ? resume.closed : []);
    if (editor) editor.open = preferences?.editorOpen ?? !matchMedia('(max-width: 767px)').matches;
    if (typeof resume?.query === 'string') filter.value = resume.query;

    const save = () => {
        try {
            localStorage.setItem(key, JSON.stringify({ open: [...opened], editorOpen: editor?.open }));
        } catch {}
    };
    editor?.querySelector('summary').addEventListener('click', event => {
        event.preventDefault();
        editor.open = !editor.open;
        save();
    });
    const query = () => filter.value.trim().toLowerCase();

    function render() {
        const term = query();
        let hasMatches = false;
        clear.hidden = !filter.value;
        for (const group of groups) {
            let count = 0;
            for (const { row, searchable } of group.rows) {
                row.hidden = term !== '' && !searchable.includes(term);
                if (!row.hidden) count++;
            }
            group.count.textContent = count;
            group.element.hidden = count === 0;
            group.element.open = term ? count !== 0 && !closedWhileFiltering.has(group.key) : opened.has(group.key);
            hasMatches ||= count !== 0;
        }
        noMatches.hidden = !term || hasMatches || groups.length === 0;
        document.getElementById('btnExpandAll').disabled = !hasMatches;
        document.getElementById('btnCollapseAll').disabled = !hasMatches;
    }

    for (const group of groups) {
        group.element.querySelector('summary').addEventListener('click', event => {
            event.preventDefault();
            if (query()) {
                if (group.element.open) closedWhileFiltering.add(group.key);
                else closedWhileFiltering.delete(group.key);
            } else {
                if (group.element.open) opened.delete(group.key);
                else opened.add(group.key);
                save();
            }
            group.element.open = !group.element.open;
        });
    }

    function setAll(expand) {
        if (query()) {
            closedWhileFiltering.clear();
            if (!expand) groups.forEach(group => closedWhileFiltering.add(group.key));
        } else {
            opened.clear();
            if (expand) groups.forEach(group => opened.add(group.key));
            save();
        }
        render();
    }

    document.getElementById('btnExpandAll').addEventListener('click', () => setAll(true));
    document.getElementById('btnCollapseAll').addEventListener('click', () => setAll(false));

    const updateFilter = () => {
        closedWhileFiltering.clear();
        render();
    };
    filter.addEventListener('input', updateFilter);
    clear.addEventListener('click', () => {
        filter.value = '';
        updateFilter();
        filter.focus();
    });
    filter.addEventListener('keydown', event => {
        if (event.key === 'Escape' && filter.value) {
            event.preventDefault();
            clear.click();
        }
    });

    document.addEventListener('submit', event => {
        if (event.defaultPrevented || !event.target.matches('[data-record-form]')) return;
        try {
            sessionStorage.setItem(key, JSON.stringify({ query: filter.value, closed: [...closedWhileFiltering], scroll: window.scrollY }));
        } catch {}
    });

    render();
    if (Number.isFinite(resume?.scroll) && resume.scroll > 0) {
        requestAnimationFrame(() => window.scrollTo(0, resume.scroll));
    }
})();

// Copy buttons
document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-copy');
    if (!btn) return;
    try {
        await navigator.clipboard.writeText(btn.getAttribute('data-value'));
        showToast('success', window.i18n.CopySuccess);
    } catch {
        showToast('danger', window.i18n.CopyFail);
    }
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-record-action]');
  if (!button || button.disabled) return;
  const d = button.dataset;
  if (d.recordAction === 'edit') openEdit(d.name, d.type, d.value, d.ttl, button);
  else openDelete(d.name, d.type, d.value, button);
});

// ========================= EDIT MODAL OPEN =========================
function openEdit(name, type, value, ttl, trigger) {
  const form = document.querySelector('#editRecordModal form');
  form.reset();
  form.classList.remove('was-validated');
  form.querySelectorAll('input, textarea').forEach(input => input.setCustomValidity(''));
  document.getElementById('editRecordContext').textContent = name + ' · ' + type;
  document.getElementById('editRecordName').value = name;
  document.getElementById('editRecordType').value = type;
  document.getElementById('editRecordOldValue').value = value;
  document.getElementById('editRecordTtl').value = ttl;

  ['editValueField','editTXTField','editMxPriorityField','editSrvPriorityField','editSrvWeightField','editSrvPortField','editSoaFields']
    .forEach(id => document.getElementById(id).classList.add('d-none'));

  document.getElementById('editRecordValue').value = value;
  document.getElementById('editValueField').classList.remove('d-none');

  if (type === 'TXT') {
    const chunks = Array.from(value.matchAll(/"((?:\\.|[^"\\])*)"/g));
    const t = chunks.length ? chunks.map(c => c[1].replace(/\\(["\\])/g, '$1')).join('') : value;
    document.getElementById('editTXTValue').value = t;
    document.getElementById('editTXTField').classList.remove('d-none');
    document.getElementById('editValueField').classList.add('d-none');
    form.closest('.modal').addEventListener('shown.bs.modal', () => autoResizeTextarea(document.getElementById('editTXTValue')), { once: true });
  } else if (type === 'MX') {
    const parts = value.split(' ');
    if (parts.length >= 2) {
      document.getElementById('editMxPriority').value = parts[0];
      document.getElementById('editRecordValue').value = parts.slice(1).join(' ');
    }
    document.getElementById('editMxPriorityField').classList.remove('d-none');
  } else if (type === 'SRV') {
    const p = value.split(' ');
    if (p.length >= 4) {
      document.getElementById('editSrvPriority').value = p[0];
      document.getElementById('editSrvWeight').value   = p[1];
      document.getElementById('editSrvPort').value     = p[2];
      document.getElementById('editRecordValue').value = p.slice(3).join(' ');
    }
    ['editSrvPriorityField','editSrvWeightField','editSrvPortField'].forEach(id => document.getElementById(id).classList.remove('d-none'));
  } else if (type === 'SOA') {
    const p = value.split(' ');
    if (p.length === 7) {
      document.getElementById('editSoaNs').value         = p[0];
      document.getElementById('editSoaEmail').value      = p[1];
      document.getElementById('editSoaRefresh').value    = p[3];
      document.getElementById('editSoaRetry').value      = p[4];
      document.getElementById('editSoaExpire').value     = p[5];
      document.getElementById('editSoaMinimumTtl').value = p[6];
    }
    document.getElementById('editSoaFields').classList.remove('d-none');
    document.getElementById('editValueField').classList.add('d-none');
  }

  document.getElementById('editRecordValue').disabled = type === 'TXT' || type === 'SOA';
  document.getElementById('editTXTValue').disabled = type !== 'TXT';
  document.querySelectorAll('#editRecordModal input[type="number"]').forEach(input => {
    input.disabled = !!input.closest('.d-none');
  });
  showRecordModal('editRecordModal', trigger);
}

// ========================= DELETE MODAL OPEN =========================
function openDelete(name, type, value, trigger) {
  document.getElementById('deleteText').textContent = fmt(window.i18n.DelConfirm, type, value, name);
  document.getElementById('deleteName').value  = name;
  document.getElementById('deleteType').value  = type;
  document.getElementById('deleteValue').value = value;
  showRecordModal('deleteRecordModal', trigger);
}

function showRecordModal(id, trigger) {
  const modal = document.getElementById(id);
  if (trigger) modal.addEventListener('hidden.bs.modal', () => trigger.focus(), { once: true });
  bootstrap.Modal.getOrCreateInstance(modal).show(trigger);
}

// helpers
function autoResizeTextarea(el){ el.style.height='auto'; el.style.height = el.scrollHeight + 'px'; }
