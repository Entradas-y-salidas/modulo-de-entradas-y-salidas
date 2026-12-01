let mediaStream = null;
let isScanning  = false;

// Construir URL del endpoint de registro de asistencia
function resolveApiUrl() {
  const baseUrl = typeof getBaseUrl === 'function' ? getBaseUrl() : '/ERPSC';
  return `${String(baseUrl).replace(/\/+$/, '')}/api/attendance/register.php`;
}

// Iniciar la cámara y mostrar el video en el lector QR
async function startCamera() {
  if (isScanning) return;
  const scannerBox = document.getElementById('qr-reader');
  if (!scannerBox) return;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    scannerBox.textContent = 'Tu navegador no soporta acceso a la cámara.';
    return;
  }

  try {
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false
      });
    } catch (_) {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false
      });
    }

    const videoElement = document.createElement('video');
    videoElement.autoplay = true;
    videoElement.playsInline = true;
    videoElement.muted = true;
    videoElement.style.width = '100%';
    videoElement.style.height = '100%';
    videoElement.style.objectFit = 'cover';
    videoElement.srcObject = mediaStream;

    scannerBox.innerHTML = '';
    scannerBox.appendChild(videoElement);
    isScanning = true;
  } catch (error) {
    scannerBox.textContent = 'Error al abrir la cámara: ' + error.message;
    console.error(error);
  }
}

// Detener la cámara y restaurar el estado del visor
async function stopCamera() {
  if (!isScanning && !mediaStream) return;
  try {
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }
    isScanning = false;
    const scannerBox = document.getElementById('qr-reader');
    if (scannerBox) scannerBox.textContent = 'Cámara detenida';
  } catch (error) {
    console.error(error);
  }
}

/* ─── Registro de marcaje (online / offline) ─────────────────────────────── */

// Generar identificador único para evitar registros duplicados
function generarUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const randomValue = (Math.random() * 16) | 0;
    return (char === 'x' ? randomValue : (randomValue & 0x3) | 0x8).toString(16);
  });
}

// Enviar el marcaje al servidor o guardarlo en cola local si falla la conexión
async function registrarMarcaje(employeeNumber, eventType, source) {
  const clientUuid   = generarUUID();
  const now          = new Date();
  const isoTimestamp = now.toISOString();
  const localTime    = now.toLocaleTimeString('es-MX', { hour12: false });

  const attendancePayload = {
    e_number:    employeeNumber,
    event_type:  eventType,
    source:      source,
    client_uuid: clientUuid,
    timestamp:   isoTimestamp
  };

  // Guardar en cola offline si no hay conexión
  if (!navigator.onLine) {
    await _guardarOfflineYNotificar(attendancePayload, localTime);
    return;
  }

  let responseData;
  try {
    const response = await fetch(resolveApiUrl(), {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(attendancePayload)
    });

    const responseText = await response.text();
    try {
      responseData = JSON.parse(responseText);
    } catch (parseError) {
      console.error('[Registro] Respuesta no-JSON de register.php:', responseText);
      await _guardarOfflineYNotificar(attendancePayload, localTime);
      return;
    }
  } catch (error) {
    console.warn('[Registro] fetch falló, guardando offline:', error);
    await _guardarOfflineYNotificar(attendancePayload, localTime);
    return;
  }

  // Actualizar tabla reciente y mostrar notificación según la respuesta
  if (responseData.ok) {
    if (typeof actualizarTablaRecientes === 'function') {
      actualizarTablaRecientes({
        id:          responseData.log_id || null,
        e_number:    responseData.user?.e_number || employeeNumber,
        event_type:  responseData.event?.code    || eventType,
        event_label: responseData.event?.label   || eventType,
        check_time:  responseData.check_time     || localTime,
        status:      responseData.status         || 'Asistió',
        source:      source,
        client_uuid: clientUuid,
        is_offline:  false
      });
    }
    if (typeof playBeepSound === 'function') playBeepSound(true);
    if (typeof showToast === 'function') {
      const employeeName = responseData.user?.full_name || employeeNumber;
      const statusText   = responseData.status ? ` (${responseData.status})` : '';
      showToast('Marcaje OK', `${employeeName} → ${responseData.event?.label || eventType}${statusText}`, 'success');
    }
  } else {
    if (typeof playBeepSound === 'function') playBeepSound(false);
    if (typeof showToast === 'function') {
      showToast('Error', responseData.message || 'No se pudo registrar.', 'danger');
    }
  }
}

// Almacenar marcaje pendiente en IndexedDB y notificar al usuario
async function _guardarOfflineYNotificar(attendancePayload, localTime) {
  if (typeof guardarOffline === 'function') {
    await guardarOffline(attendancePayload);
  }
  if (typeof actualizarTablaRecientes === 'function') {
    actualizarTablaRecientes({
      e_number:    attendancePayload.e_number,
      event_type:  attendancePayload.event_type,
      check_time:  localTime || new Date().toLocaleTimeString('es-MX', { hour12: false }),
      source:      attendancePayload.source,
      client_uuid: attendancePayload.client_uuid,
      is_offline:  true
    });
  }
  if (typeof actualizarContadorCola === 'function') {
    await actualizarContadorCola();
  }
  if (typeof playBeepSound === 'function') playBeepSound(false);
  if (typeof showToast === 'function') {
    showToast(
      'Sin conexión',
      `Guardado local: ${attendancePayload.e_number} (${attendancePayload.event_type})`,
      'warning'
    );
  }
}

/* ─── Inicialización ─────────────────────────────────────────────────────── */

// Conectar botones de cámara y formulario de registro manual al cargar la vista
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnStartCamera')?.addEventListener('click', startCamera);
  document.getElementById('btnStopCamera')?.addEventListener('click', stopCamera);

  document.getElementById('manualCheckForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const employeeInput  = document.getElementById('manualEmployeeNumber');
    const employeeNumber = employeeInput?.value.trim();
    if (!employeeNumber) return;
    registrarMarcaje(employeeNumber, document.getElementById('selectEvent')?.value || 'entrada', 'manual');
    employeeInput.value = '';
  });
});