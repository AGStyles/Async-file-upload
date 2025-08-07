<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type');

// Configuration
$config = [
    'upload_dir' => 'uploads/',
    'max_file_size' => 10 * 1024 * 1024, // 10MB
    'allowed_extensions' => [], // Empty array means all extensions allowed
    'allowed_mime_types' => [], // Empty array means all MIME types allowed
    'generate_unique_names' => true,
    'create_upload_dir' => true
];

class FileUploadHandler {
    private $config;
    private $response;

    public function __construct($config) {
        $this->config = $config;
        $this->response = [
            'success' => false,
            'message' => '',
            'data' => []
        ];
    }

    public function handleUpload() {
        try {
            // Check if request method is POST
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                throw new Exception('Only POST method is allowed');
            }

            // Handle different modes
            $mode = $_POST['mode'] ?? 'normal';
            
            switch ($mode) {
                case 'chunk':
                    return $this->handleChunkUpload();
                case 'finalize':
                    return $this->handleFinalizeUpload();
                case 'cleanup':
                    return $this->handleCleanupUpload();
                default:
                    return $this->handleNormalUpload();
            }

        } catch (Exception $e) {
            $this->response['success'] = false;
            $this->response['message'] = $e->getMessage();
            
            // Log error for debugging (in production, use proper logging)
            error_log('File upload error: ' . $e->getMessage());
        }

        return $this->response;
    }

    private function handleNormalUpload() {
        // Check if file was uploaded
        if (!isset($_FILES['file'])) {
            throw new Exception('No file was uploaded');
        }

        $file = $_FILES['file'];

        // Validate file upload
        $this->validateFileUpload($file);

        // Create upload directory if it doesn't exist
        $this->createUploadDirectory();

        // Process and save the file
        $savedFile = $this->saveFile($file);

        $this->response['success'] = true;
        $this->response['message'] = 'File uploaded successfully';
        $this->response['data'] = $savedFile;

        return $this->response;
    }

    private function handleChunkUpload() {
        // Validate chunk upload parameters
        $requiredParams = ['uploadId', 'chunkIndex', 'totalChunks', 'fileName', 'fileSize'];
        foreach ($requiredParams as $param) {
            if (!isset($_POST[$param])) {
                throw new Exception("Missing parameter: {$param}");
            }
        }

        if (!isset($_FILES['chunk'])) {
            throw new Exception('No chunk was uploaded');
        }

        $uploadId = $_POST['uploadId'];
        $chunkIndex = (int)$_POST['chunkIndex'];
        $totalChunks = (int)$_POST['totalChunks'];
        $fileName = $_POST['fileName'];
        $fileSize = (int)$_POST['fileSize'];

        // Create temp directory for chunks
        $tempDir = $this->config['upload_dir'] . 'temp/' . $uploadId . '/';
        if (!is_dir($tempDir)) {
            if (!mkdir($tempDir, 0755, true)) {
                throw new Exception('Failed to create temporary directory');
            }
        }

        // Save chunk
        $chunkFile = $tempDir . 'chunk_' . str_pad($chunkIndex, 6, '0', STR_PAD_LEFT);
        if (!move_uploaded_file($_FILES['chunk']['tmp_name'], $chunkFile)) {
            throw new Exception('Failed to save chunk');
        }

        $this->response['success'] = true;
        $this->response['message'] = 'Chunk uploaded successfully';
        $this->response['data'] = [
            'chunkIndex' => $chunkIndex,
            'totalChunks' => $totalChunks,
            'uploaded' => $chunkIndex + 1
        ];

        return $this->response;
    }

    private function handleFinalizeUpload() {
        $uploadId = $_POST['uploadId'] ?? null;
        $fileName = $_POST['fileName'] ?? null;
        $fileSize = (int)($_POST['fileSize'] ?? 0);

        if (!$uploadId || !$fileName) {
            throw new Exception('Missing upload parameters');
        }

        $tempDir = $this->config['upload_dir'] . 'temp/' . $uploadId . '/';
        if (!is_dir($tempDir)) {
            throw new Exception('Upload session not found');
        }

        // Get all chunk files
        $chunkFiles = glob($tempDir . 'chunk_*');
        if (empty($chunkFiles)) {
            throw new Exception('No chunks found');
        }

        // Sort chunks by filename
        sort($chunkFiles);

        // Create final file
        $finalFile = $this->generateFinalFilePath($fileName);
        $finalHandle = fopen($finalFile, 'wb');
        
        if (!$finalHandle) {
            throw new Exception('Failed to create final file');
        }

        // Combine chunks
        foreach ($chunkFiles as $chunkFile) {
            $chunkHandle = fopen($chunkFile, 'rb');
            if ($chunkHandle) {
                while (!feof($chunkHandle)) {
                    fwrite($finalHandle, fread($chunkHandle, 8192));
                }
                fclose($chunkHandle);
            }
        }
        fclose($finalHandle);

        // Verify file size
        if (filesize($finalFile) !== $fileSize) {
            unlink($finalFile);
            throw new Exception('File size mismatch after combining chunks');
        }

        // Validate the final file
        $tempFileArray = [
            'name' => $fileName,
            'tmp_name' => $finalFile,
            'size' => $fileSize,
            'error' => UPLOAD_ERR_OK
        ];

        $this->validateFinalFile($tempFileArray);

        // Cleanup temp directory
        $this->cleanupTempDirectory($tempDir);

        // Set proper permissions
        chmod($finalFile, 0644);

        // Return file information
        $fileInfo = [
            'original_name' => $fileName,
            'saved_name' => basename($finalFile),
            'file_path' => $finalFile,
            'file_size' => $fileSize,
            'mime_type' => mime_content_type($finalFile),
            'upload_time' => date('Y-m-d H:i:s'),
            'file_url' => $this->getFileUrl(basename($finalFile))
        ];

        $this->response['success'] = true;
        $this->response['message'] = 'File uploaded successfully';
        $this->response['data'] = $fileInfo;

        return $this->response;
    }

    private function handleCleanupUpload() {
        $uploadId = $_POST['uploadId'] ?? null;
        
        if (!$uploadId) {
            throw new Exception('Missing upload ID');
        }

        $tempDir = $this->config['upload_dir'] . 'temp/' . $uploadId . '/';
        $this->cleanupTempDirectory($tempDir);

        $this->response['success'] = true;
        $this->response['message'] = 'Upload cleaned up successfully';

        return $this->response;
    }

    private function generateFinalFilePath($fileName) {
        $originalName = basename($fileName);
        $fileExtension = pathinfo($originalName, PATHINFO_EXTENSION);
        $baseName = pathinfo($originalName, PATHINFO_FILENAME);

        if ($this->config['generate_unique_names']) {
            $uniqueName = $this->generateUniqueFilename($baseName, $fileExtension);
        } else {
            $uniqueName = $this->getAvailableFilename($originalName);
        }

        return $this->config['upload_dir'] . $uniqueName;
    }

    private function validateFinalFile($fileArray) {
        // Basic validation for the combined file
        $fileExtension = strtolower(pathinfo($fileArray['name'], PATHINFO_EXTENSION));
        
        // Check file extension
        if (!empty($this->config['allowed_extensions'])) {
            if (!in_array($fileExtension, $this->config['allowed_extensions'])) {
                throw new Exception('File extension not allowed');
            }
        }

        // Check MIME type
        if (!empty($this->config['allowed_mime_types'])) {
            $mimeType = mime_content_type($fileArray['tmp_name']);
            if (!in_array($mimeType, $this->config['allowed_mime_types'])) {
                throw new Exception('File type not allowed');
            }
        }

        // Run security checks on the final file
        $this->performSecurityChecks($fileArray);
    }

    private function cleanupTempDirectory($tempDir) {
        if (is_dir($tempDir)) {
            $files = glob($tempDir . '*');
            foreach ($files as $file) {
                if (is_file($file)) {
                    unlink($file);
                }
            }
            rmdir($tempDir);
        }
    }

    private function validateFileUpload($file) {
        // Check for upload errors
        if ($file['error'] !== UPLOAD_ERR_OK) {
            $errorMessages = [
                UPLOAD_ERR_INI_SIZE => 'File exceeds upload_max_filesize directive',
                UPLOAD_ERR_FORM_SIZE => 'File exceeds MAX_FILE_SIZE directive',
                UPLOAD_ERR_PARTIAL => 'File was only partially uploaded',
                UPLOAD_ERR_NO_FILE => 'No file was uploaded',
                UPLOAD_ERR_NO_TMP_DIR => 'Missing temporary folder',
                UPLOAD_ERR_CANT_WRITE => 'Failed to write file to disk',
                UPLOAD_ERR_EXTENSION => 'Upload stopped by extension'
            ];
            
            $message = isset($errorMessages[$file['error']]) 
                ? $errorMessages[$file['error']] 
                : 'Unknown upload error';
                
            throw new Exception($message);
        }

        // Check file size
        if ($file['size'] > $this->config['max_file_size']) {
            $maxSizeMB = round($this->config['max_file_size'] / (1024 * 1024), 2);
            throw new Exception("File size exceeds maximum allowed size of {$maxSizeMB}MB");
        }

        // Check if file is actually uploaded
        if (!is_uploaded_file($file['tmp_name'])) {
            throw new Exception('Invalid file upload');
        }

        // Validate file extension
        if (!empty($this->config['allowed_extensions'])) {
            $fileExtension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
            if (!in_array($fileExtension, $this->config['allowed_extensions'])) {
                $allowedStr = implode(', ', $this->config['allowed_extensions']);
                throw new Exception("File extension not allowed. Allowed: {$allowedStr}");
            }
        }

        // Validate MIME type
        if (!empty($this->config['allowed_mime_types'])) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mimeType = finfo_file($finfo, $file['tmp_name']);
            finfo_close($finfo);

            if (!in_array($mimeType, $this->config['allowed_mime_types'])) {
                throw new Exception('File type not allowed');
            }
        }

        // Additional security checks
        $this->performSecurityChecks($file);
    }

    private function performSecurityChecks($file) {
        // Check for potentially dangerous file extensions
        $dangerousExtensions = [
            'php', 'php3', 'php4', 'php5', 'phtml', 'exe', 'bat', 'com', 'cmd', 
            'scr', 'vbs', 'js', 'jar', 'sh', 'py', 'pl', 'rb', 'asp', 'aspx',
            'jsp', 'cgi', 'htaccess', 'htpasswd'
        ];
        
        $fileExtension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        if (in_array($fileExtension, $dangerousExtensions)) {
            throw new Exception('File type potentially dangerous and not allowed');
        }

        // Check file content for malicious content
        $fileContent = file_get_contents($file['tmp_name']);
        $dangerousPatterns = [
            '/<\?php/i',
            '/<\?=/i',
            '/<script/i',
            '/javascript:/i',
            '/vbscript:/i',
            '/onload=/i',
            '/onerror=/i',
            '/eval\(/i',
            '/base64_decode/i'
        ];
        
        foreach ($dangerousPatterns as $pattern) {
            if (preg_match($pattern, $fileContent)) {
                throw new Exception('File contains potentially dangerous content');
            }
        }

        // Check for double extensions (e.g., file.jpg.php)
        $fileName = strtolower($file['name']);
        foreach ($dangerousExtensions as $ext) {
            if (strpos($fileName, ".{$ext}.") !== false) {
                throw new Exception('File has potentially dangerous double extension');
            }
        }

        // Validate file signature/magic numbers for common file types
        $this->validateFileSignature($file);
    }

    private function validateFileSignature($file) {
        $fileContent = file_get_contents($file['tmp_name']);
        $fileExtension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        
        // Common file signatures (magic numbers)
        $signatures = [
            'jpg' => ['\xFF\xD8\xFF'],
            'jpeg' => ['\xFF\xD8\xFF'],
            'png' => ['\x89\x50\x4E\x47\x0D\x0A\x1A\x0A'],
            'gif' => ['\x47\x49\x46\x38\x37\x61', '\x47\x49\x46\x38\x39\x61'],
            'pdf' => ['\x25\x50\x44\x46'],
            'zip' => ['\x50\x4B\x03\x04', '\x50\x4B\x05\x06', '\x50\x4B\x07\x08'],
            'rar' => ['\x52\x61\x72\x21\x1A\x07'],
            'doc' => ['\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1'],
            'docx' => ['\x50\x4B\x03\x04'],
            'xls' => ['\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1'],
            'xlsx' => ['\x50\x4B\x03\x04']
        ];

        if (isset($signatures[$fileExtension])) {
            $validSignature = false;
            foreach ($signatures[$fileExtension] as $signature) {
                if (substr($fileContent, 0, strlen($signature)) === $signature) {
                    $validSignature = true;
                    break;
                }
            }
            
            if (!$validSignature) {
                // Add a warning to the response and log the issue, but do not block the upload
                $expected = implode(' or ', array_map(function($sig) {
                    return strtoupper(bin2hex($sig));
                }, $signatures[$fileExtension]));
                $actual = strtoupper(bin2hex(substr($fileContent, 0, 8)));
                $warningMsg = "File signature does not match the file extension. Expected: $expected, Found: $actual";
                $this->response['warning'] = $warningMsg;
                error_log('Warning: ' . $warningMsg . ' for file ' . $file['name']);
                // Optionally, you could set a flag or take other action here
            }
        }
    }

    private function createUploadDirectory() {
        if ($this->config['create_upload_dir'] && !is_dir($this->config['upload_dir'])) {
            if (!mkdir($this->config['upload_dir'], 0755, true)) {
                throw new Exception('Failed to create upload directory');
            }
        }

        if (!is_writable($this->config['upload_dir'])) {
            throw new Exception('Upload directory is not writable');
        }
    }

    private function saveFile($file) {
        $originalName = basename($file['name']);
        $fileExtension = pathinfo($originalName, PATHINFO_EXTENSION);
        $baseName = pathinfo($originalName, PATHINFO_FILENAME);

        // Generate unique filename if configured
        if ($this->config['generate_unique_names']) {
            $uniqueName = $this->generateUniqueFilename($baseName, $fileExtension);
        } else {
            $uniqueName = $this->getAvailableFilename($originalName);
        }

        $targetPath = $this->config['upload_dir'] . $uniqueName;

        // Move uploaded file to target location
        if (!move_uploaded_file($file['tmp_name'], $targetPath)) {
            throw new Exception('Failed to save uploaded file');
        }

        // Set proper file permissions
        chmod($targetPath, 0644);

        // Return file information
        return [
            'original_name' => $originalName,
            'saved_name' => $uniqueName,
            'file_path' => $targetPath,
            'file_size' => $file['size'],
            'mime_type' => mime_content_type($targetPath),
            'upload_time' => date('Y-m-d H:i:s'),
            'file_url' => $this->getFileUrl($uniqueName)
        ];
    }

    private function generateUniqueFilename($baseName, $extension) {
        $timestamp = time();
        $randomString = bin2hex(random_bytes(8));
        $sanitizedBaseName = preg_replace('/[^a-zA-Z0-9_-]/', '_', $baseName);
        
        return "{$sanitizedBaseName}_{$timestamp}_{$randomString}.{$extension}";
    }

    private function getAvailableFilename($originalName) {
        $targetPath = $this->config['upload_dir'] . $originalName;
        
        if (!file_exists($targetPath)) {
            return $originalName;
        }

        $fileExtension = pathinfo($originalName, PATHINFO_EXTENSION);
        $baseName = pathinfo($originalName, PATHINFO_FILENAME);
        $counter = 1;

        do {
            $newName = "{$baseName}_{$counter}.{$fileExtension}";
            $targetPath = $this->config['upload_dir'] . $newName;
            $counter++;
        } while (file_exists($targetPath));

        return $newName;
    }

    private function getFileUrl($filename) {
        $protocol = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on' ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'];
        $requestUri = $_SERVER['REQUEST_URI'];
        $currentDir = dirname($requestUri);
        
        return "{$protocol}://{$host}{$currentDir}/{$this->config['upload_dir']}{$filename}";
    }
}

// Initialize and handle the upload
$uploader = new FileUploadHandler($config);
$result = $uploader->handleUpload();

// Return JSON response
echo json_encode($result);
exit;
?> 