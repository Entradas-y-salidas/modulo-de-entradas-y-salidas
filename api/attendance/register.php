<?php
 
declare(strict_types=1);
 
require_once dirname(__DIR__, 2) . '/src/Infrastructure/Database.php';
 
use Erspc\Shared\Infrastructure\Database;
 
header('Content-Type: application/json; charset=utf-8');
 
// Permitir únicamente peticiones POST
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    exit(json_encode(['ok' => false, 'message' => 'Usa POST.']));
}

// Leer y validar el cuerpo JSON de la petición
$payload = json_decode(file_get_contents('php://input') ?: '', true);
if (!is_array($payload)) {
    http_response_code(400);
    exit(json_encode(['ok' => false, 'message' => 'JSON inválido.']));
}

// Normalizar los campos recibidos
$employee_number = trim((string) ($payload['e_number']   ?? ''));
$event_code      = strtolower(trim((string) ($payload['event_type'] ?? 'entrada')));
$raw_source      = strtolower((string) ($payload['source'] ?? 'qr'));
$source          = in_array($raw_source, ['qr', 'manual', 'sync'], true) ? $raw_source : 'qr';
$client_uuid     = trim((string) ($payload['client_uuid'] ?? '')) ?: bin2hex(random_bytes(16));

// Validar campos obligatorios y formato de timestamp en modo sync
if ($employee_number === '' || !in_array($event_code, ['entrada', 'salida'], true)) {
    http_response_code(422);
    exit(json_encode(['ok' => false, 'message' => 'Datos incompletos o evento inválido.']));
}

if ($source === 'sync' && !empty($payload['timestamp'])) {
    try {
        new DateTimeImmutable((string) $payload['timestamp']);
    } catch (\Throwable $error) {
        http_response_code(422);
        exit(json_encode(['ok' => false, 'message' => 'Timestamp inválido.']));
    }
}

try {
    $db = Database::getConnection();

    // Calcular hora del servidor y estado de asistencia (retardo desde las 07:00)
    $time_row = $db->query(
        'SELECT NOW() AS server_now, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), NOW()) AS offset_sec'
    )->fetch_assoc();

    $offset_seconds = (int) ($time_row['offset_sec'] ?? 0);
    $offset_sign    = $offset_seconds >= 0 ? '+' : '-';
    $abs_seconds    = abs($offset_seconds);
    $offset_format  = sprintf('%s%02d:%02d', $offset_sign, intdiv($abs_seconds, 3600), intdiv($abs_seconds % 3600, 60));
    $server_tz      = new DateTimeZone($offset_format);
    $check_time     = new DateTimeImmutable((string) ($time_row['server_now'] ?? 'now'), $server_tz);

    if ($source === 'sync' && !empty($payload['timestamp'])) {
        $check_time = (new DateTimeImmutable((string) $payload['timestamp']))->setTimezone($server_tz);
    }

    $checked_at = $check_time->format('Y-m-d H:i:s');

    $status = 'Asistió';
    if ($event_code === 'entrada') {
        $status = ($check_time->format('H:i:s') < '07:00:00') ? 'Asistió' : 'Retardo';
    }

    // Buscar al usuario activo por matrícula
    $stmt = $db->prepare('SELECT id, full_name FROM users WHERE e_number = ? AND is_active = 1 LIMIT 1');
    $stmt->bind_param('s', $employee_number);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$user) {
        http_response_code(404);
        exit(json_encode(['ok' => false, 'message' => 'Usuario no encontrado o inactivo.']));
    }

    // Obtener el id del evento (entrada/salida) desde la tabla de catálogo
    $stmt = $db->prepare('SELECT id, label FROM attendance_events WHERE code = ? LIMIT 1');
    $stmt->bind_param('s', $event_code);
    $stmt->execute();
    $event = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$event) {
        http_response_code(400);
        exit(json_encode(['ok' => false, 'message' => 'Evento inválido.']));
    }

    $user_id  = (int) $user['id'];
    $event_id = (int) $event['id'];

    // Insertar el registro de asistencia de forma idempotente por client_uuid
    $has_status_column = Database::hasAttendanceStatusColumn();

    if ($has_status_column) {
        $stmt = $db->prepare(
            'INSERT IGNORE INTO attendance_logs (user_id, event_id, checked_at, client_uuid, source, status)
             VALUES (?, ?, ?, ?, ?, ?)'
        );
        $stmt->bind_param('iissss', $user_id, $event_id, $checked_at, $client_uuid, $source, $status);
    } else {
        $stmt = $db->prepare(
            'INSERT IGNORE INTO attendance_logs (user_id, event_id, checked_at, client_uuid, source)
             VALUES (?, ?, ?, ?, ?)'
        );
        $stmt->bind_param('iisss', $user_id, $event_id, $checked_at, $client_uuid, $source);
    }
    $stmt->execute();

    $inserted = $stmt->affected_rows > 0;
    $log_id   = $inserted ? (int) $db->insert_id : null;
    $stmt->close();

    // Responder con el detalle del marcaje registrado
    echo json_encode([
        'ok'          => true,
        'duplicate'   => !$inserted,
        'log_id'      => $log_id,
        'client_uuid' => $client_uuid,
        'user'        => ['e_number' => $employee_number, 'full_name' => $user['full_name']],
        'event'       => ['code' => $event_code, 'label' => $event['label']],
        'status'      => $status,
        'checked_at'  => $checked_at,
        'check_time'  => $check_time->format('H:i:s'),
        'message'     => $inserted ? 'Asistencia registrada.' : 'Ya sincronizado.'
    ]);
} catch (\Throwable $error) {
    error_log('Error en register.php: ' . $error->getMessage());
    http_response_code(500);
    echo json_encode(['ok' => false, 'message' => 'Error interno del servidor.']);
}
