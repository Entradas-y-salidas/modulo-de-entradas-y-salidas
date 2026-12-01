<?php
 
declare(strict_types=1);
 
require_once dirname(__DIR__, 2) . '/src/Infrastructure/Database.php';
 
use Erspc\Shared\Infrastructure\Database;
 
// Permitir únicamente peticiones GET
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(405);
    exit(json_encode(['ok' => false, 'message' => 'Usa GET.']));
}

// Leer filtros recibidos por query string
$date_from      = trim((string) ($_GET['date_from'] ?? ''));
$date_to        = trim((string) ($_GET['date_to'] ?? ''));
$status         = trim((string) ($_GET['status'] ?? ''));
$export         = strtolower(trim((string) ($_GET['export'] ?? '')));
$valid_statuses = ['Asistió', 'Retardo', 'No asistió'];

// Validar formato de fechas, rango y estado permitido
if ($date_from !== '') {
    $parsed_date = DateTimeImmutable::createFromFormat('Y-m-d', $date_from);
    if (!$parsed_date || $parsed_date->format('Y-m-d') !== $date_from) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(422);
        exit(json_encode(['ok' => false, 'message' => 'Fecha inicio inválida.']));
    }
}

if ($date_to !== '') {
    $parsed_date = DateTimeImmutable::createFromFormat('Y-m-d', $date_to);
    if (!$parsed_date || $parsed_date->format('Y-m-d') !== $date_to) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(422);
        exit(json_encode(['ok' => false, 'message' => 'Fecha fin inválida.']));
    }
}

if ($date_from !== '' && $date_to !== '' && $date_from > $date_to) {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(422);
    exit(json_encode(['ok' => false, 'message' => 'La fecha de inicio no puede ser mayor que la fecha fin.']));
}

if ($status !== '' && !in_array($status, $valid_statuses, true)) {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(422);
    exit(json_encode(['ok' => false, 'message' => 'Estado inválido.']));
}

try {
    // Preparar conexión y expresión de estado según el esquema disponible
    $db                = Database::getConnection();
    $has_status_column = Database::hasAttendanceStatusColumn();
    $status_sql        = $has_status_column
        ? 'al.status'
        : "CASE WHEN ae.code = 'entrada' AND TIME(al.checked_at) >= '07:00:00' THEN 'Retardo' ELSE 'Asistió' END";

    // Construir cláusula WHERE dinámica con los filtros activos
    $conditions  = [];
    $param_types = '';
    $params      = [];

    if ($date_from !== '') {
        $conditions[] = 'al.checked_at >= ?';
        $param_types .= 's';
        $params[]     = $date_from . ' 00:00:00';
    }

    if ($date_to !== '') {
        $conditions[] = 'al.checked_at <= ?';
        $param_types .= 's';
        $params[]     = $date_to . ' 23:59:59';
    }

    if ($status !== '') {
        $conditions[] = "($status_sql) = ?";
        $param_types .= 's';
        $params[]     = $status;
    }

    $where_sql = $conditions ? ('WHERE ' . implode(' AND ', $conditions)) : '';

    // Consultar registros filtrados de asistencia
    $sql = "SELECT
                al.id,
                u.e_number,
                u.full_name,
                ae.code AS event_type,
                ae.label AS event_label,
                al.checked_at,
                DATE_FORMAT(al.checked_at, '%Y-%m-%d') AS check_date,
                DATE_FORMAT(al.checked_at, '%H:%i:%s') AS check_time,
                al.source,
                ($status_sql) AS status
            FROM attendance_logs al
            INNER JOIN users u ON u.id = al.user_id
            INNER JOIN attendance_events ae ON ae.id = al.event_id
            $where_sql
            ORDER BY al.checked_at DESC, al.id DESC";

    $stmt = $db->prepare($sql);
    if ($param_types !== '') {
        $stmt->bind_param($param_types, ...$params);
    }
    $stmt->execute();
    $records = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
    $stmt->close();

    // Calcular resumen total y conteo por estado
    $summary = [
        'Asistió'    => 0,
        'Retardo'    => 0,
        'No asistió' => 0,
        'total'      => count($records),
    ];

    foreach ($records as $record) {
        $record_status = $record['status'] ?? 'Asistió';
        if (isset($summary[$record_status])) {
            $summary[$record_status]++;
        }
    }

    // Devolver resumen y listado de registros en JSON
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok'           => true,
        'schema_ready' => $has_status_column,
        'summary'      => $summary,
        'records'      => $records,
    ]);
} catch (\Throwable $error) {
    error_log('Error en report.php: ' . $error->getMessage());
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(500);
    echo json_encode([
        'ok'      => false,
        'message' => 'Error al generar el reporte de asistencia.',
    ]);
}
 
