<?php
header('Content-Type: text/event-stream');
header('Cache-Control: no-cache');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET');
header('Access-Control-Allow-Headers: Content-Type');

// Prevent timeout
set_time_limit(0);
ignore_user_abort(true);

// Session for tracking user-specific events
session_start();
$sessionId = session_id();

class UploadEventStream {
    private $sessionId;
    private $eventsFile;

    public function __construct($sessionId) {
        $this->sessionId = $sessionId;
        $this->eventsFile = 'uploads/events/' . $sessionId . '.json';
        $this->ensureEventsDirectory();
    }

    private function ensureEventsDirectory() {
        $dir = dirname($this->eventsFile);
        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }
    }

    public function sendEvent($event, $data = []) {
        $eventData = [
            'timestamp' => time(),
            'event' => $event,
            'data' => $data,
            'id' => uniqid()
        ];

        // Save event to file for persistence
        $this->saveEvent($eventData);

        // Send SSE format
        echo "id: " . $eventData['id'] . "\n";
        echo "event: " . $event . "\n";
        echo "data: " . json_encode($data) . "\n\n";
        
        if (ob_get_level()) {
            ob_flush();
        }
        flush();
    }

    private function saveEvent($eventData) {
        $events = $this->getStoredEvents();
        $events[] = $eventData;
        
        // Keep only last 100 events per session
        if (count($events) > 100) {
            $events = array_slice($events, -100);
        }
        
        file_put_contents($this->eventsFile, json_encode($events));
    }

    private function getStoredEvents() {
        if (!file_exists($this->eventsFile)) {
            return [];
        }
        
        $content = file_get_contents($this->eventsFile);
        return $content ? json_decode($content, true) : [];
    }

    public function streamEvents() {
        $lastEventTime = isset($_GET['lastEventTime']) ? (int)$_GET['lastEventTime'] : 0;
        
        // Send initial heartbeat
        $this->sendEvent('heartbeat', ['time' => time()]);
        
        while (true) {
            // Check for connection
            if (connection_aborted()) {
                break;
            }

            // Get recent events
            $events = $this->getStoredEvents();
            $newEvents = array_filter($events, function($event) use ($lastEventTime) {
                return $event['timestamp'] > $lastEventTime;
            });

            foreach ($newEvents as $event) {
                $this->sendEvent($event['event'], $event['data']);
                $lastEventTime = $event['timestamp'];
            }

            // Send periodic heartbeat
            if (time() % 30 === 0) {
                $this->sendEvent('heartbeat', ['time' => time()]);
            }

            sleep(1); // Check every second
        }
    }

    public static function notifyUploadProgress($sessionId, $uploadId, $progress, $message = '') {
        $stream = new self($sessionId);
        $stream->sendEvent('upload_progress', [
            'uploadId' => $uploadId,
            'progress' => $progress,
            'message' => $message
        ]);
    }

    public static function notifyUploadComplete($sessionId, $uploadId, $fileInfo) {
        $stream = new self($sessionId);
        $stream->sendEvent('upload_complete', [
            'uploadId' => $uploadId,
            'fileInfo' => $fileInfo
        ]);
    }

    public static function notifyUploadError($sessionId, $uploadId, $error) {
        $stream = new self($sessionId);
        $stream->sendEvent('upload_error', [
            'uploadId' => $uploadId,
            'error' => $error
        ]);
    }

    public static function cleanupOldEvents() {
        $eventsDir = 'uploads/events/';
        if (!is_dir($eventsDir)) {
            return;
        }

        $files = glob($eventsDir . '*.json');
        $cutoffTime = time() - (24 * 60 * 60); // 24 hours

        foreach ($files as $file) {
            if (filemtime($file) < $cutoffTime) {
                unlink($file);
            }
        }
    }
}

// Handle the request
$eventStream = new UploadEventStream($sessionId);

// Cleanup old events periodically
if (rand(1, 100) === 1) { // 1% chance
    UploadEventStream::cleanupOldEvents();
}

// Start streaming
$eventStream->streamEvents();
?>