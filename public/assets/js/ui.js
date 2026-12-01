// Obtener la URL base del proyecto desde el atributo data-base-url
function getBaseUrl() {
  return document.body.dataset.baseUrl || '/ERPSC';
}

/* ─── Loading overlay ────────────────────────────────────────────────────── */

// Mostrar u ocultar el overlay de carga global
function setLoading(isLoading) {
  const loadingOverlay = document.getElementById('loading');
  if (!loadingOverlay) return;
  loadingOverlay.classList.toggle('d-none', !isLoading);
}

/* ─── Toasts de Bootstrap ────────────────────────────────────────────────── */

// Mostrar notificación temporal Bootstrap en la esquina inferior
function showToast(title, message, type = 'success') {
  const toastContainer = document.getElementById('toastContainer');
  if (!toastContainer) return;

  const toastColorClass = {
    success: 'text-bg-success',
    danger:  'text-bg-danger',
    warning: 'text-bg-warning'
  }[type] || 'text-bg-secondary';

  const toastElement = document.createElement('div');
  toastElement.className = `toast ${toastColorClass} border-0 mb-2`;
  toastElement.innerHTML = `
    <div class="d-flex">
      <div class="toast-body"><strong>${escapeHtml(title)}:</strong> ${escapeHtml(message)}</div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
    </div>
  `;
  toastContainer.appendChild(toastElement);
  const toastInstance = new bootstrap.Toast(toastElement, { delay: 3500 });
  toastInstance.show();
  toastElement.addEventListener('hidden.bs.toast', () => toastElement.remove());
}

/* ─── Beep de confirmación ───────────────────────────────────────────────── */

// Reproducir sonido corto de éxito o error usando Web Audio API
function playBeepSound(isSuccess = true) {
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator   = audioContext.createOscillator();
    oscillator.frequency.value = isSuccess ? 800 : 250;
    oscillator.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.15);
  } catch (error) { /* El navegador puede bloquear AudioContext sin interacción previa */ }
}

/* ─── Actualización de estado en servidor ────────────────────────────────── */

// Enviar al servidor el cambio de estado de un registro
if (typeof window.actualizarEstadoRegistro !== 'function') {
  window.actualizarEstadoRegistro = async function (recordId, newStatus) {
    try {
      const response = await fetch(`${getBaseUrl()}/api/attendance/update_status.php`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ id: Number(recordId), status: newStatus })
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        showToast('Error', result?.message || 'No se pudo actualizar el estado.', 'danger');
        return false;
      }
      showToast('Estado actualizado', `Nuevo estado: ${newStatus}`, 'success');
      return true;
    } catch (error) {
      console.error('[Estado] Error al actualizar:', error);
      showToast('Error', 'Error de conexión al actualizar el estado.', 'danger');
      return false;
    }
  };
}

/* ─── Tabla de marcajes recientes ────────────────────────────────────────── */

const ESTADOS_ASISTENCIA = ['Asistió', 'Retardo', 'No asistió'];

const BADGE_ESTADO_MAP = {
  'Asistió':    'bg-success',
  'Retardo':    'bg-warning text-dark',
  'No asistió': 'bg-danger'
};

// Generar badge de estado y selector editable cuando el registro tiene ID
function _crearBadgeEstado(record) {
  if (record.is_offline) {
    return '<span class="badge bg-warning text-dark">Offline</span>';
  }
  if (record.source === 'sync' && !record.status) {
    return '<span class="badge bg-info text-dark">Sync</span>';
  }

  const currentStatus   = record.status || 'Asistió';
  const badgeColorClass = BADGE_ESTADO_MAP[currentStatus] || 'bg-secondary';
  const badgeHtml       = `<span class="badge ${badgeColorClass} js-recent-status-badge">${escapeHtml(currentStatus)}</span>`;

  if (!record.id) {
    return badgeHtml;
  }

  const optionsHtml = ESTADOS_ASISTENCIA.map((statusOption) => {
    const selectedAttr = statusOption === currentStatus ? 'selected' : '';
    return `<option value="${statusOption}" ${selectedAttr}>${statusOption}</option>`;
  }).join('');

  return `
    <div class="d-flex align-items-center gap-1">
      ${badgeHtml}
      <select
        class="form-select form-select-sm py-0 px-1 js-recent-status-select"
        style="width: auto; font-size: 0.75rem;"
        data-id="${Number(record.id)}"
        data-prev="${escapeHtml(currentStatus)}"
        aria-label="Cambiar estado de asistencia"
      >${optionsHtml}</select>
    </div>
  `;
}

// Insertar o actualizar una fila en la tabla de marcajes recientes
function actualizarTablaRecientes(record) {
  const tableBody = document.getElementById('recentChecksBody');
  const emptyRow  = document.getElementById('emptyChecksRow');
  if (!tableBody || !record) return;

  if (emptyRow) emptyRow.remove();

  const eventLabel      = record.event_label || record.event_type || '';
  const statusBadgeHtml = _crearBadgeEstado(record);
  const rowCellsHtml    = `
    <td>${escapeHtml(record.e_number || '')}</td>
    <td>${escapeHtml(eventLabel)}</td>
    <td>${escapeHtml(record.check_time || '')}</td>
    <td>${statusBadgeHtml}</td>
  `;

  if (record.client_uuid) {
    const existingRow = tableBody.querySelector(`tr[data-uuid="${CSS.escape(record.client_uuid)}"]`);
    if (existingRow) {
      existingRow.innerHTML = rowCellsHtml;
      return;
    }
  }

  const row = document.createElement('tr');
  if (record.client_uuid) {
    row.dataset.uuid = record.client_uuid;
  }
  row.innerHTML = rowCellsHtml;
  tableBody.prepend(row);

  while (tableBody.rows.length > 15) {
    tableBody.lastElementChild.remove();
  }
}

// Cargar los últimos marcajes registrados desde el servidor al iniciar
async function cargarMarcajesRecientes() {
  const tableBody = document.getElementById('recentChecksBody');
  if (!tableBody || !navigator.onLine) return;

  try {
    const response = await fetch(`${getBaseUrl()}/api/attendance/recent.php?limit=10`);
    const result   = await response.json();

    if (!result.ok || !Array.isArray(result.records) || result.records.length === 0) {
      return;
    }

    for (let index = result.records.length - 1; index >= 0; index--) {
      const record = result.records[index];
      actualizarTablaRecientes({
        id:          record.id,
        e_number:    record.e_number,
        event_type:  record.event_type,
        event_label: record.event_label,
        check_time:  record.check_time,
        status:      record.status,
        source:      record.source,
        client_uuid: record.client_uuid,
        is_offline:  false
      });
    }
  } catch (error) {
    console.warn('[Recientes] No se pudieron cargar los registros previos:', error);
  }
}

/* ─── Escape HTML (seguridad XSS) ───────────────────────────────────────── */

// Escapar caracteres HTML para evitar inyección XSS
function escapeHtml(value) {
  return String(value)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&#039;');
}

/* ─── Badge de estado de red ─────────────────────────────────────────────── */

// Actualizar el indicador visual de conexión en línea / sin conexión
function updateNetworkBadge() {
  const networkBadge = document.getElementById('networkStatusBadge');
  if (!networkBadge) return;
  if (navigator.onLine) {
    networkBadge.className   = 'badge bg-success ms-auto';
    networkBadge.textContent = 'En línea';
  } else {
    networkBadge.className   = 'badge bg-warning text-dark ms-auto';
    networkBadge.textContent = 'Sin conexión';
  }
}

/* ─── Inicialización ─────────────────────────────────────────────────────── */

// Inicializar indicadores de red, tabla reciente, cambio de estado, menú y reloj
document.addEventListener('DOMContentLoaded', () => {
  updateNetworkBadge();
  window.addEventListener('online',  updateNetworkBadge);
  window.addEventListener('offline', updateNetworkBadge);

  cargarMarcajesRecientes();

  // Escuchar cambios de estado en los marcajes recientes
  document.getElementById('recentChecksBody')?.addEventListener('change', async (event) => {
    const statusSelect = event.target.closest('.js-recent-status-select');
    if (!statusSelect) return;

    const recordId       = Number(statusSelect.dataset.id);
    const newStatus      = statusSelect.value;
    const previousStatus = statusSelect.dataset.prev || 'Asistió';

    statusSelect.disabled = true;
    const wasUpdated = await window.actualizarEstadoRegistro(recordId, newStatus);
    statusSelect.disabled = false;

    if (wasUpdated) {
      statusSelect.dataset.prev = newStatus;
      const statusBadge = statusSelect.closest('td')?.querySelector('.js-recent-status-badge');
      if (statusBadge) {
        statusBadge.className = `badge ${BADGE_ESTADO_MAP[newStatus] || 'bg-secondary'} js-recent-status-badge`;
        statusBadge.textContent = newStatus;
      }
    } else {
      statusSelect.value = previousStatus;
    }
  });

  // Alternar visibilidad del menú lateral
  const menuButton  = document.getElementById('btnToggleMenu');
  const sidebarMenu = document.getElementById('sidebarMenu');
  if (menuButton && sidebarMenu) {
    menuButton.addEventListener('click', () => sidebarMenu.classList.toggle('collapsed'));
  }

  // Actualizar reloj en tiempo real
  const clockElement = document.getElementById('liveClock');
  if (clockElement) {
    const updateClock = () => {
      clockElement.textContent = new Date().toLocaleTimeString('es-MX', { hour12: false });
    };
    updateClock();
    setInterval(updateClock, 1000);
  }
});