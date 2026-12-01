/**
 * sync-worker.js
 * Gestión de cola offline con IndexedDB y sincronización al servidor.
 *
 * Base de datos local : erpsc_offline_db  (versión 1)
 * Store               : pending_logs      (keyPath: 'client_uuid')
 */

const OFFLINE_DB_NAME    = 'erpsc_offline_db';
const OFFLINE_DB_VERSION = 1;
const STORE_NAME         = 'pending_logs';

// Construir URL del endpoint para sincronizar marcajes
function getSyncApiEndpoint() {
  const baseUrl = typeof getBaseUrl === 'function' ? getBaseUrl() : '/ERPSC';
  return `${String(baseUrl).replace(/\/+$/, '')}/api/attendance/register.php`;
}

/* ─── Apertura de IndexedDB ──────────────────────────────────────────────── */

// Abrir la base de datos local y crear el store si no existe
function abrirDB() {
  return new Promise((resolve, reject) => {
    const openRequest = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);

    openRequest.onupgradeneeded = (event) => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'client_uuid' });
      }
    };

    openRequest.onsuccess = (event) => resolve(event.target.result);
    openRequest.onerror   = (event) => reject(event.target.error);
  });
}

/* ─── Operaciones sobre el store ─────────────────────────────────────────── */

// Guardar un registro pendiente en IndexedDB
async function guardarOffline(record) {
  try {
    const database = await abrirDB();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      const putRequest  = transaction.objectStore(STORE_NAME).put(record);
      putRequest.onsuccess   = () => resolve();
      putRequest.onerror     = (event) => reject(event.target.error);
      transaction.oncomplete = () => database.close();
    });
  } catch (error) {
    console.error('[OfflineDB] Error al guardar:', error);
  }
}

// Leer todos los registros pendientes almacenados localmente
async function obtenerPendientes() {
  try {
    const database = await abrirDB();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const getRequest  = transaction.objectStore(STORE_NAME).getAll();
      getRequest.onsuccess   = (event) => resolve(event.target.result || []);
      getRequest.onerror     = (event) => reject(event.target.error);
      transaction.oncomplete = () => database.close();
    });
  } catch (error) {
    console.error('[OfflineDB] Error al leer pendientes:', error);
    return [];
  }
}

// Eliminar un registro sincronizado de IndexedDB por su UUID
async function eliminarPendiente(clientUuid) {
  try {
    const database = await abrirDB();
    return new Promise((resolve, reject) => {
      const transaction   = database.transaction(STORE_NAME, 'readwrite');
      const deleteRequest = transaction.objectStore(STORE_NAME).delete(clientUuid);
      deleteRequest.onsuccess = () => resolve();
      deleteRequest.onerror   = (event) => reject(event.target.error);
      transaction.oncomplete  = () => database.close();
    });
  } catch (error) {
    console.error('[OfflineDB] Error al eliminar:', error);
  }
}

/* ─── Contador de cola en pantalla ───────────────────────────────────────── */

// Actualizar el badge visual con la cantidad de registros en cola
async function actualizarContadorCola() {
  const queueBadge = document.getElementById('offlineQueueBadge');
  if (!queueBadge) return;

  const pendingRecords = await obtenerPendientes();
  const pendingCount   = pendingRecords.length;

  queueBadge.textContent = `Cola: ${pendingCount}`;
  queueBadge.className = pendingCount > 0 ? 'badge bg-warning text-dark' : 'badge bg-secondary';
}

/* ─── Sincronización ─────────────────────────────────────────────────────── */

// Enviar todos los registros pendientes al servidor cuando haya conexión
async function sincronizarAhora() {
  if (!navigator.onLine) {
    if (typeof showToast === 'function') {
      showToast('Sin conexión', 'No hay red disponible para sincronizar.', 'warning');
    }
    return;
  }

  const pendingRecords = await obtenerPendientes();
  if (pendingRecords.length === 0) return;

  let syncedCount = 0;
  let failedCount = 0;
  const apiUrl    = getSyncApiEndpoint();

  for (const pendingRecord of pendingRecords) {
    try {
      const syncPayload = { ...pendingRecord, source: 'sync' };

      const response = await fetch(apiUrl, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(syncPayload)
      });

      const result = await response.json();

      // Si se guardó o ya existía en BD, eliminarlo de la cola y actualizar tabla
      if (result.ok || result.duplicate) {
        await eliminarPendiente(pendingRecord.client_uuid);
        syncedCount++;

        if (typeof actualizarTablaRecientes === 'function') {
          const localTime = pendingRecord.timestamp
            ? new Date(pendingRecord.timestamp).toLocaleTimeString('es-MX', { hour12: false })
            : new Date().toLocaleTimeString('es-MX', { hour12: false });

          actualizarTablaRecientes({
            id:          result.log_id || null,
            e_number:    result.user?.e_number || pendingRecord.e_number,
            event_type:  result.event?.code    || pendingRecord.event_type,
            event_label: result.event?.label   || pendingRecord.event_type,
            check_time:  result.check_time     || localTime,
            status:      result.status         || 'Asistió',
            source:      'sync',
            client_uuid: pendingRecord.client_uuid,
            is_offline:  false
          });
        }
      } else {
        console.warn('[Sync] El servidor rechazó:', result.message, pendingRecord);
        failedCount++;
      }
    } catch (error) {
      console.error('[Sync] Error de red en registro:', error);
      failedCount++;
      break;
    }
  }

  await actualizarContadorCola();

  if (typeof showToast === 'function') {
    if (syncedCount > 0) {
      showToast('Sincronizado', `${syncedCount} registro(s) enviado(s).`, 'success');
    }
    if (failedCount > 0) {
      showToast('Sync parcial', `${failedCount} registro(s) no se pudieron enviar.`, 'warning');
    }
  }
}

/* ─── Inicialización y eventos ───────────────────────────────────────────── */

// Inicializar contador de cola y eventos de sincronización automática
document.addEventListener('DOMContentLoaded', () => {
  actualizarContadorCola();

  document.getElementById('btnSyncNow')?.addEventListener('click', sincronizarAhora);

  window.addEventListener('online', () => {
    if (typeof showToast === 'function') {
      showToast('Conexión restaurada', 'Sincronizando registros offline…', 'success');
    }
    sincronizarAhora();
  });
});