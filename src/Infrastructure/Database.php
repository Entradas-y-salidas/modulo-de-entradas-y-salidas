<?php

declare(strict_types=1);

namespace Erspc\Shared\Infrastructure;

use mysqli;
use RuntimeException;

final class Database
{
    // Instancia única de la conexión
    private static ?mysqli $connection = null;

    // Caché en memoria para saber si attendance_logs tiene la columna status
    private static ?bool $has_status_column = null;

    /**
     * Devuelve la conexión mysqli, creándola si aún no existe.
     *
     * @throws RuntimeException Si no se puede conectar a la BD.
     */
    public static function getConnection(): mysqli
    {
        // Reutilizar la conexión activa si ya fue creada
        if (self::$connection instanceof mysqli) {
            return self::$connection;
        }

        mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

        // Leer configuración de conexión desde variables de entorno
        $host     = getenv('ERSPC_DB_HOST') ?: 'localhost';
        $port     = (int) (getenv('ERSPC_DB_PORT') ?: 3306);
        $db_name  = getenv('ERSPC_DB_NAME') ?: 'erpsc_db';
        $user     = getenv('ERSPC_DB_USER') ?: 'root';
        $password = getenv('ERSPC_DB_PASS') ?: '';

        // Abrir conexión MySQLi con codificación utf8mb4
        try {
            $conn = new mysqli($host, $user, $password, $db_name, $port);
            $conn->set_charset('utf8mb4');
            self::$connection = $conn;
            return self::$connection;
        } catch (\Throwable $error) {
            error_log('Error de conexión MySQLi: ' . $error->getMessage());
            throw new RuntimeException('No se pudo conectar a la base de datos.');
        }
    }

    // Verifica si la tabla attendance_logs cuenta con la columna `status`
    public static function hasAttendanceStatusColumn(): bool
    {
        if (self::$has_status_column !== null) {
            return self::$has_status_column;
        }

        // Consultar INFORMATION_SCHEMA para detectar la columna status
        $conn = self::getConnection();
        $stmt = $conn->prepare(
            'SELECT 1
             FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = ?
               AND COLUMN_NAME = ?
             LIMIT 1'
        );

        $table_name  = 'attendance_logs';
        $column_name = 'status';
        $stmt->bind_param('ss', $table_name, $column_name);
        $stmt->execute();
        $result     = $stmt->get_result();
        $has_column = $result !== false && $result->num_rows > 0;
        $stmt->close();

        self::$has_status_column = $has_column;
        return $has_column;
    }
}