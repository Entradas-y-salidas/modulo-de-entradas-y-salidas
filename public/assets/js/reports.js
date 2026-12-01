// Construir parámetros de consulta desde los filtros del formulario
function _obtenerParamsReporte() {
  const queryParams = new URLSearchParams();
  const dateFrom    = document.getElementById('reportDateFrom')?.value || '';
  const dateTo      = document.getElementById('reportDateTo')?.value || '';
  const status      = document.getElementById('reportStatus')?.value || '';

  if (dateFrom) queryParams.set('date_from', dateFrom);
  if (dateTo)   queryParams.set('date_to', dateTo);
  if (status)   queryParams.set('status', status);

  return queryParams;
}

// Consultar registros y resumen del reporte en la API
async function _obtenerDatosReporte() {
  const queryParams = _obtenerParamsReporte();
  const queryString = queryParams.toString();
  const requestUrl  = `${getBaseUrl()}/api/attendance/report.php${queryString ? `?${queryString}` : ''}`;

  const response = await fetch(requestUrl);
  const data     = await response.json();

  if (!response.ok || !data.ok) {
    throw new Error(data?.message || 'No se pudo cargar el reporte.');
  }

  return {
    params:  queryParams,
    summary: data.summary || { total: 0, 'Asistió': 0, 'Retardo': 0, 'No asistió': 0 },
    records: Array.isArray(data.records) ? data.records : []
  };
}

// Armar el HTML del reporte para generar el documento PDF
function _construirElementoPdf({ params, summary, records }) {
  const dateFrom = params.get('date_from');
  const dateTo   = params.get('date_to');
  const status   = params.get('status');

  const filtersText = [
    (dateFrom && dateTo) ? `Del ${dateFrom} al ${dateTo}` : (dateFrom ? `Desde ${dateFrom}` : (dateTo ? `Hasta ${dateTo}` : 'Todas las fechas')),
    status ? `Estado: ${status}` : 'Estado: Todos'
  ].join(' · ');

  const rowsHtml = records.length > 0
    ? records.map((record) => `
        <tr>
          <td>${escapeHtml(record.e_number || '')}</td>
          <td>${escapeHtml(record.full_name || '')}</td>
          <td>${escapeHtml(record.event_label || record.event_type || '')}</td>
          <td>${escapeHtml(record.check_date || '')}</td>
          <td>${escapeHtml(record.check_time || '')}</td>
          <td>${escapeHtml(record.source || '')}</td>
          <td>${escapeHtml(record.status || 'Asistió')}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="7" style="text-align:center;">Sin registros para el filtro seleccionado.</td></tr>';

  const container = document.createElement('div');
  container.innerHTML = `
    <style>
      .pdf-wrap { font-family: Arial, sans-serif; color: #212529; padding: 6px; }
      .pdf-wrap h4 { margin: 0 0 4px; }
      .pdf-meta { margin: 0 0 10px; font-size: 12px; color: #555; }
      .pdf-summary { margin: 0 0 12px; font-size: 12px; }
      .pdf-table { width: 100%; border-collapse: collapse; font-size: 11px; }
      .pdf-table th, .pdf-table td { padding: 5px 7px; border: 1px solid #dee2e6; text-align: left; }
      .pdf-table thead th { background: #f1f3f5; }
    </style>
    <div class="pdf-wrap">
      <h4>Reporte de Asistencia</h4>
      <p class="pdf-meta">${escapeHtml(filtersText)}</p>
      <p class="pdf-summary">
        <strong>Total:</strong> ${Number(summary.total ?? 0)} |
        <strong>Asistió:</strong> ${Number(summary['Asistió'] ?? 0)} |
        <strong>Retardo:</strong> ${Number(summary['Retardo'] ?? 0)} |
        <strong>No asistió:</strong> ${Number(summary['No asistió'] ?? 0)}
      </p>
      <table class="pdf-table">
        <thead>
          <tr>
            <th>Matrícula</th>
            <th>Nombre</th>
            <th>Evento</th>
            <th>Fecha</th>
            <th>Hora</th>
            <th>Origen</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;

  return container;
}

// Generar y descargar el archivo PDF del reporte actual
async function descargarReportePDF() {
  if (typeof html2pdf === 'undefined') {
    showToast?.('Error', 'No se cargó la librería para generar PDF.', 'danger');
    return;
  }

  try {
    setLoading?.(true);

    const reportData = await _obtenerDatosReporte();
    const dateFrom   = reportData.params.get('date_from');
    const dateTo     = reportData.params.get('date_to');
    const dateLabel  = (dateFrom && dateTo) ? `${dateFrom}_a_${dateTo}` : (dateFrom || dateTo || new Date().toISOString().slice(0, 10));
    const fileName   = `reporte_asistencia_${dateLabel}.pdf`;

    await html2pdf().set({
      margin:      10,
      filename:    fileName,
      image:       { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF:       { unit: 'mm', format: 'letter', orientation: 'landscape' }
    }).from(_construirElementoPdf(reportData)).save();

    showToast?.('PDF generado', `Se descargó ${fileName}`, 'success');
  } catch (error) {
    console.error('[Reportes] Error al generar PDF:', error);
    showToast?.('Error', error?.message || 'No se pudo descargar el archivo PDF.', 'danger');
  } finally {
    setLoading?.(false);
  }
}

// Inicializar eventos del formulario de filtros y descarga PDF
document.addEventListener('DOMContentLoaded', () => {
  const filterForm = document.getElementById('reportFilterForm');
  if (!filterForm) return;

  filterForm.addEventListener('submit', (event) => {
    event.preventDefault();
    descargarReportePDF();
  });

  document.getElementById('btnResetFilters')?.addEventListener('click', () => {
    filterForm.reset();
  });

  document.getElementById('btnDownloadPdf')?.addEventListener('click', descargarReportePDF);
});
