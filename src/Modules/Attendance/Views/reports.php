<?php
$baseUrl = $baseUrl ?? '/ERPSC';
?>
<style>
@media print {
  .navbar-uttn,
  #sidebarMenu,
  footer,
  .no-print {
    display: none !important;
  }
  #app-content {
    padding: 0 !important;
    margin: 0 !important;
  }
  .card-uttn {
    box-shadow: none !important;
    border-color: #dee2e6 !important;
  }
}
</style>

<!-- ── Filtros del reporte ── -->
<div class="card card-uttn mb-4 no-print">
  <div class="card-header d-flex justify-content-between align-items-center">
    <span class="fw-semibold text-uttn-primary">
      <i class="bi bi-funnel me-1"></i>Filtros de reporte
    </span>
    <button type="button" id="btnDownloadPdf" class="btn btn-outline-secondary btn-sm">
      <i class="bi bi-file-earmark-pdf me-1"></i>Descargar PDF
    </button>
  </div>
  <div class="card-body">
    <form id="reportFilterForm" class="row g-3 align-items-end">
      <div class="col-md-3">
        <label for="reportDateFrom" class="form-label small fw-semibold text-muted mb-1">
          Fecha inicio
        </label>
        <input type="date" id="reportDateFrom" class="form-control form-control-sm">
      </div>
      <div class="col-md-3">
        <label for="reportDateTo" class="form-label small fw-semibold text-muted mb-1">
          Fecha fin
        </label>
        <input type="date" id="reportDateTo" class="form-control form-control-sm">
      </div>
      <div class="col-md-3">
        <label for="reportStatus" class="form-label small fw-semibold text-muted mb-1">
          Estado
        </label>
        <select id="reportStatus" class="form-select form-select-sm">
          <option value="">Todos</option>
          <option value="Asistió">Asistió</option>
          <option value="Retardo">Retardo</option>
          <option value="No asistió">No asistió</option>
        </select>
      </div>
      <div class="col-md-3 d-flex gap-2">
        <button type="submit" class="btn btn-uttn-primary btn-sm flex-grow-1">
          <i class="bi bi-search me-1"></i>Generar
        </button>
        <button type="button" id="btnResetFilters" class="btn btn-outline-secondary btn-sm">
          Limpiar
        </button>
      </div>
    </form>
  </div>
</div>

<!-- ── Resultados (ocultos al inicio; visibles al generar) ── -->
<div id="reportResultsSection" style="display: none;">

  <!-- ── Resumen por estado ── -->
  <div class="row g-3 mb-4">
    <div class="col-6 col-md-3">
      <div class="card card-uttn h-100">
        <div class="card-body py-3">
          <div class="small text-muted fw-semibold">Total registros</div>
          <div id="summaryTotal" class="fs-4 fw-bold text-dark">0</div>
        </div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="card card-uttn h-100">
        <div class="card-body py-3">
          <div class="small text-muted fw-semibold">Asistió</div>
          <div id="summaryAsistio" class="fs-4 fw-bold text-success">0</div>
        </div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="card card-uttn h-100">
        <div class="card-body py-3">
          <div class="small text-muted fw-semibold">Retardo</div>
          <div id="summaryRetardo" class="fs-4 fw-bold text-warning">0</div>
        </div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="card card-uttn h-100">
        <div class="card-body py-3">
          <div class="small text-muted fw-semibold">No asistió</div>
          <div id="summaryNoAsistio" class="fs-4 fw-bold text-danger">0</div>
        </div>
      </div>
    </div>
  </div>

  <!-- ── Listado detallado ── -->
  <div class="card card-uttn">
    <div class="card-header d-flex justify-content-between align-items-center">
      <span class="fw-semibold text-uttn-primary">
        <i class="bi bi-table me-1"></i>Detalle de asistencias
      </span>
      <span id="reportPeriodLabel" class="small text-muted">Todos los registros</span>
    </div>
    <div class="card-body p-0">
      <div class="table-responsive">
        <table class="table table-sm table-hover table-uttn mb-0">
          <thead>
            <tr>
              <th class="ps-3">Matrícula</th>
              <th>Nombre</th>
              <th>Evento</th>
              <th>Fecha</th>
              <th>Hora</th>
              <th>Origen</th>
              <th class="pe-3">Estado</th>
            </tr>
          </thead>
          <tbody id="reportRecordsBody">
            <tr>
              <td colspan="7" class="text-center text-muted py-4">Cargando registros...</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>

</div>

<div id="toastContainer" class="toast-container position-fixed bottom-0 end-0 p-3 no-print"></div>

<script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script>
<script src="<?= htmlspecialchars($baseUrl, ENT_QUOTES, 'UTF-8') ?>/public/assets/js/reports.js"></script>