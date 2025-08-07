# Asynchronous File Upload System

A modern, responsive file upload system using AJAX and PHP with drag-and-drop functionality, progress tracking, and comprehensive error handling.

## Features

### Frontend (JavaScript/HTML)
- ✅ **Drag and Drop Support** - Intuitive file selection
- ✅ **Multiple File Upload** - Upload several files simultaneously  
- ✅ **Real-time Progress Tracking** - Visual progress bars and percentage
- ✅ **File Validation** - Client-side validation for size and type
- ✅ **Responsive Design** - Modern, mobile-friendly interface
- ✅ **Status Indicators** - Clear upload status for each file
- ✅ **Error Handling** - Detailed error messages and recovery
- ✅ **Auto Form Reset** - Clears form after successful upload
- ✅ **Image Previews** - Thumbnail previews for uploaded images
- ✅ **Upload Queue Management** - Pause, resume, and cancel uploads
- ✅ **Chunked Upload Support** - Large file uploads with resumable chunks
- ✅ **Upload History** - Track and manage uploaded files
- ✅ **Real-time Notifications** - Server-sent events for live updates
- ✅ **Toast Notifications** - Non-intrusive progress notifications
- ✅ **Audio Feedback** - Optional sound notifications

### Backend (PHP)
- ✅ **Secure File Handling** - Protection against malicious uploads
- ✅ **File Type Validation** - Configurable allowed extensions and MIME types
- ✅ **Size Limitations** - Configurable maximum file size
- ✅ **Unique Naming** - Prevents file conflicts with timestamps and random strings
- ✅ **Directory Management** - Automatic upload directory creation
- ✅ **JSON Responses** - Structured API responses
- ✅ **Error Logging** - Comprehensive error tracking
- ✅ **Enhanced Security** - Advanced malware detection and file signature validation
- ✅ **Chunked Upload Support** - Server-side chunk assembly and validation
- ✅ **Real-time Events** - Server-sent events for live upload notifications
- ✅ **Session Management** - Per-user upload tracking and cleanup

## Quick Start

### Prerequisites
- Web server with PHP 7.4+ support
- Write permissions for upload directory

### Installation

1. **Clone or download the files** to your web server directory
2. **Ensure proper permissions** for the upload directory:
   ```bash
   chmod 755 uploads/  # Will be created automatically if it doesn't exist
   ```
3. **Open `index.html`** in your web browser
4. **Start uploading files!**

## File Structure

```
async-file-upload/
├── index.html          # Main upload interface
├── upload.js           # JavaScript AJAX functionality
├── upload.php          # PHP backend handler
├── history.html        # Upload history interface
├── history.js          # Upload history management
├── events.php          # Server-sent events for real-time notifications
├── uploads/            # Upload directory (created automatically)
│   ├── temp/           # Temporary directory for chunked uploads
│   └── events/         # Event storage for real-time notifications
└── README.md           # This documentation
```

## Configuration

### JavaScript Configuration

You can customize the uploader behavior by modifying settings after initialization:

```javascript
// In upload.js or after DOM loaded
document.addEventListener('DOMContentLoaded', () => {
    window.fileUploader = new FileUploader();
    
    // Customize settings
    fileUploader.setMaxFileSize(5 * 1024 * 1024); // 5MB limit
    fileUploader.setAllowedTypes(['jpg', 'jpeg', 'png', 'gif', 'pdf']);
    fileUploader.setUploadEndpoint('custom-upload.php');
});
```

### PHP Configuration

Edit the `$config` array in `upload.php`:

```php
$config = [
    'upload_dir' => 'uploads/',                    // Upload directory
    'max_file_size' => 10 * 1024 * 1024,         // 10MB max size
    'allowed_extensions' => ['jpg', 'png', 'pdf'], // Allowed file types
    'allowed_mime_types' => [                      // Allowed MIME types
        'image/jpeg',
        'image/png', 
        'application/pdf'
    ],
    'generate_unique_names' => true,               // Generate unique filenames
    'create_upload_dir' => true                    // Auto-create upload dir
];
```

## API Response Format

The PHP backend returns JSON responses in this format:

### Success Response
```json
{
    "success": true,
    "message": "File uploaded successfully",
    "data": {
        "original_name": "document.pdf",
        "saved_name": "document_1640995200_a1b2c3d4.pdf",
        "file_path": "uploads/document_1640995200_a1b2c3d4.pdf",
        "file_size": 1048576,
        "mime_type": "application/pdf",
        "upload_time": "2023-12-31 12:00:00",
        "file_url": "http://localhost/uploads/document_1640995200_a1b2c3d4.pdf"
    }
}
```

### Error Response
```json
{
    "success": false,
    "message": "File size exceeds maximum allowed size of 10MB",
    "data": []
}
```

## Customization Examples

### Restrict to Images Only
```javascript
fileUploader.setAllowedTypes(['jpg', 'jpeg', 'png', 'gif', 'webp']);
fileUploader.setMaxFileSize(2 * 1024 * 1024); // 2MB for images
```

### PHP Configuration for Images
```php
$config = [
    'upload_dir' => 'images/',
    'max_file_size' => 2 * 1024 * 1024,
    'allowed_extensions' => ['jpg', 'jpeg', 'png', 'gif', 'webp'],
    'allowed_mime_types' => [
        'image/jpeg',
        'image/png',
        'image/gif',
        'image/webp'
    ],
    'generate_unique_names' => true,
    'create_upload_dir' => true
];
```

### Document Upload System
```javascript
fileUploader.setAllowedTypes(['pdf', 'doc', 'docx', 'txt']);
fileUploader.setMaxFileSize(20 * 1024 * 1024); // 20MB for documents
```

## Security Features

### File Validation
- **Extension checking** - Validates file extensions
- **MIME type verification** - Checks actual file content type
- **Size limitations** - Prevents oversized uploads
- **Dangerous file blocking** - Blocks executable and script files

### Security Measures
- **File content scanning** - Basic checks for malicious content
- **Unique filename generation** - Prevents directory traversal
- **Upload directory isolation** - Files stored outside web root recommended
- **Proper file permissions** - Sets secure file permissions (644)

## Troubleshooting

### Common Issues

**"Upload directory is not writable"**
```bash
# Fix permissions
chmod 755 uploads/
chown www-data:www-data uploads/  # On Ubuntu/Debian
```

**"File exceeds upload_max_filesize directive"**
```php
// In php.ini
upload_max_filesize = 20M
post_max_size = 20M
max_file_uploads = 20
```

**CORS errors when testing locally**
- Ensure you're accessing via HTTP/HTTPS, not file:// protocol
- Use a local web server (XAMPP, WAMP, etc.)

**Files not uploading**
1. Check browser console for JavaScript errors
2. Verify PHP error logs
3. Ensure upload directory exists and is writable
4. Check PHP configuration limits

### Debug Mode

Enable error reporting in PHP for debugging:

```php
// Add to top of upload.php for debugging
error_reporting(E_ALL);
ini_set('display_errors', 1);
```

## Browser Compatibility

- ✅ Chrome 60+
- ✅ Firefox 60+  
- ✅ Safari 12+
- ✅ Edge 79+
- ✅ Mobile browsers (iOS Safari, Chrome Mobile)

## Advanced Usage

### Multiple Upload Endpoints

```javascript
// Switch endpoints based on file type
fileUploader.setUploadEndpoint('upload-images.php');
// or
fileUploader.setUploadEndpoint('upload-documents.php');
```

### Custom Validation

```javascript
// Add custom validation in upload.js
validateFile(file) {
    // Custom validation logic
    if (file.name.includes('temp')) {
        this.showMessage('Temporary files not allowed', 'error');
        return false;
    }
    return super.validateFile(file);
}
```

### Event Handling

```javascript
// Listen for upload events
document.addEventListener('fileUploadComplete', (e) => {
    console.log('Upload completed:', e.detail);
    // Custom handling
});
```

## License

This project is open source and available under the MIT License.

## Support

For issues and questions:
1. Check the troubleshooting section
2. Review browser console for errors
3. Check PHP error logs
4. Verify file permissions and server configuration 