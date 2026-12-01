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

// Leer y decodificar el cuerpo JSON
$payload = json_decode(file_get_contents('php://input') ?: '', true);
if (!is_array($payload)) {
    http_response_code(400);
    exit(json_encode(['ok' => false, 'message' => 'JSON inválido.']));
}

// Validar el ID del registro y el nuevo estado permitido
$record_id      = isset($payload['id']) ? (int) $payload['id'] : 0;
$status         = trim((string) ($payload['status'] ?? ''));
$valid_statuses = ['Asistió', 'Retardo', 'No asistió'];

if ($record_id <= 0 || !in_array($status, $valid_statuses, true)) {
    http_response_code(422);
    exit(json_encode(['ok' => false, 'message' => 'ID o estado inválido.']));
}

try {
    $db = Database::getConnection();

    // Verificar que la columna status exista en la tabla
    if (!Database::hasAttendanceStatusColumn()) {
        http_response_code(409);
        exit(json_encode([
            'ok'      => false,
            'message' => 'Falta la columna status en attendance_logs. Ejecuta el SQL ALTER TABLE en phpMyAdmin.'
        ]));
    }

    // Confirmar que el registro de asistencia exista
    $stmt = $db->prepare('SELECT id FROM attendance_logs WHERE id = ? LIMIT 1');
    $stmt->bind_param('i', $record_id);
    $stmt->execute();
    $record_exists = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$record_exists) {
        http_response_code(404);
        exit(json_encode(['ok' => false, 'message' => 'Registro no encontrado.']));
    }

    // Actualizar el estado en la base de datos y devolver resultado JSON
    $stmt = $db->prepare('UPDATE attendance_logs SET status = ? WHERE id = ?');
    $stmt->bind_param('si', $status, $record_id);
    $stmt->execute();
    $stmt->close();

    echo json_encode([
        'ok'      => true,
        'id'      => $record_id,
        'status'  => $status,
        'message' => 'Estado actualizado correctamente.',
    ]);
} catch (\Throwable $error) {
    error_log('Error en update_status.php: ' . $error->getMessage());
    http_response_code(500);
    echo json_encode(['ok' => false, 'message' => 'Error interno del servidor.']);
}