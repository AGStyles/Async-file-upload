class FileUploader {
    constructor() {
        this.selectedFiles = [];
        this.uploadEndpoint = 'upload.php';
        this.maxFileSize = 10 * 1024 * 1024; // 10MB
        this.allowedTypes = []; // Empty means all types allowed
        this.chunkSize = 1024 * 1024; // 1MB chunks
        this.useChunkedUpload = true;
        
        // Queue management
        this.uploadQueue = [];
        this.currentUpload = null;
        this.isPaused = false;
        this.isUploading = false;
        
        // Real-time notifications
        this.eventSource = null;
        this.notificationsEnabled = true;
        
        this.initializeElements();
        this.setupEventListeners();
        this.initializeNotifications();
    }

    initializeElements() {
        this.fileInput = document.getElementById('fileInput');
        this.uploadArea = document.querySelector('.upload-area');
        this.uploadBtn = document.getElementById('uploadBtn');
        this.pauseBtn = document.getElementById('pauseBtn');
        this.cancelBtn = document.getElementById('cancelBtn');
        this.progressContainer = document.getElementById('progressContainer');
        this.progressFill = document.getElementById('progressFill');
        this.progressText = document.getElementById('progressText');
        this.fileList = document.getElementById('fileList');
        this.message = document.getElementById('message');
    }

    setupEventListeners() {
        // File input change event
        this.fileInput.addEventListener('change', (e) => {
            this.handleFileSelection(e.target.files);
        });

        // Upload button click event
        this.uploadBtn.addEventListener('click', () => {
            this.startUploadQueue();
        });

        // Pause button click event
        this.pauseBtn.addEventListener('click', () => {
            this.togglePause();
        });

        // Cancel button click event
        this.cancelBtn.addEventListener('click', () => {
            this.cancelAllUploads();
        });

        // Drag and drop events
        this.uploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            this.uploadArea.classList.add('dragover');
        });

        this.uploadArea.addEventListener('dragleave', (e) => {
            e.preventDefault();
            this.uploadArea.classList.remove('dragover');
        });

        this.uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            this.uploadArea.classList.remove('dragover');
            this.handleFileSelection(e.dataTransfer.files);
        });

        // Prevent default drag behaviors on document
        document.addEventListener('dragover', (e) => e.preventDefault());
        document.addEventListener('drop', (e) => e.preventDefault());
    }

    handleFileSelection(files) {
        const validFiles = Array.from(files).filter(file => this.validateFile(file));
        
        if (validFiles.length === 0) {
            this.showMessage('No valid files selected.', 'error');
            return;
        }

        this.selectedFiles = validFiles;
        this.displaySelectedFiles();
        this.uploadBtn.disabled = false;
        this.hideMessage();
    }

    validateFile(file) {
        // Check file size
        if (file.size > this.maxFileSize) {
            this.showMessage(`File "${file.name}" is too large. Maximum size is ${this.formatFileSize(this.maxFileSize)}.`, 'error');
            return false;
        }

        // Check file type if restrictions are set
        if (this.allowedTypes.length > 0) {
            const fileExtension = file.name.split('.').pop().toLowerCase();
            if (!this.allowedTypes.includes(fileExtension)) {
                this.showMessage(`File type "${fileExtension}" is not allowed.`, 'error');
                return false;
            }
        }

        return true;
    }

    displaySelectedFiles() {
        this.fileList.innerHTML = '';
        
        this.selectedFiles.forEach((file, index) => {
            const fileItem = document.createElement('div');
            fileItem.className = 'file-item';
            
            const isImage = file.type.startsWith('image/');
            const previewHtml = isImage ? `<div class="file-preview" id="preview-${index}"></div>` : '';
            
            fileItem.innerHTML = `
                ${previewHtml}
                <div class="file-info">
                    <div class="file-name">${file.name}</div>
                    <div class="file-size">${this.formatFileSize(file.size)}</div>
                    <div class="file-type">${file.type || 'Unknown'}</div>
                </div>
                <div class="file-actions">
                    <button class="remove-file-btn" onclick="fileUploader.removeFile(${index})" title="Remove file">✕</button>
                </div>
                <div class="file-status status-pending">Pending</div>
            `;
            
            this.fileList.appendChild(fileItem);
            
            // Generate preview for images
            if (isImage) {
                this.generateImagePreview(file, `preview-${index}`);
            }
        });
    }

    generateImagePreview(file, previewId) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const previewElement = document.getElementById(previewId);
            if (previewElement) {
                previewElement.innerHTML = `<img src="${e.target.result}" alt="Preview" class="preview-image">`;
            }
        };
        reader.readAsDataURL(file);
    }

    removeFile(index) {
        this.selectedFiles.splice(index, 1);
        this.displaySelectedFiles();
        
        if (this.selectedFiles.length === 0) {
            this.uploadBtn.disabled = true;
            this.fileInput.value = '';
        }
    }

    startUploadQueue() {
        if (this.selectedFiles.length === 0) {
            this.showMessage('No files selected.', 'error');
            return;
        }

        if (this.isUploading) {
            this.showMessage('Upload already in progress.', 'error');
            return;
        }

        // Prepare upload queue
        this.uploadQueue = this.selectedFiles.map((file, index) => ({
            file,
            index,
            status: 'pending',
            progress: 0,
            uploadId: null
        }));

        this.isUploading = true;
        this.isPaused = false;
        this.currentUpload = null;

        // Update UI
        this.uploadBtn.disabled = true;
        this.pauseBtn.disabled = false;
        this.cancelBtn.disabled = false;
        this.showProgress();

        // Start processing queue
        this.processUploadQueue();
    }

    async processUploadQueue() {
        while (this.uploadQueue.length > 0 && this.isUploading) {
            if (this.isPaused) {
                await this.waitForResume();
            }

            if (!this.isUploading) break;

            const uploadItem = this.uploadQueue.shift();
            this.currentUpload = uploadItem;

            const fileItem = this.fileList.children[uploadItem.index];
            const statusElement = fileItem.querySelector('.file-status');

            try {
                uploadItem.status = 'uploading';
                statusElement.className = 'file-status status-uploading';
                statusElement.textContent = 'Uploading...';

                const result = await this.uploadSingleFile(uploadItem.file, (progress) => {
                    uploadItem.progress = progress;
                    this.updateQueueProgress();
                });

                if (result.success) {
                    uploadItem.status = 'completed';
                    statusElement.className = 'file-status status-success';
                    statusElement.textContent = 'Success';
                    
                    // Add to history
                    this.addToHistory(result.data);
                } else {
                    uploadItem.status = 'failed';
                    statusElement.className = 'file-status status-error';
                    statusElement.textContent = result.message || 'Error';
                }
            } catch (error) {
                uploadItem.status = 'failed';
                statusElement.className = 'file-status status-error';
                statusElement.textContent = 'Failed';
                console.error('Upload error:', error);
            }

            this.currentUpload = null;
        }

        this.handleQueueCompletion();
    }

    async waitForResume() {
        return new Promise((resolve) => {
            const checkPause = () => {
                if (!this.isPaused || !this.isUploading) {
                    resolve();
                } else {
                    setTimeout(checkPause, 100);
                }
            };
            checkPause();
        });
    }

    togglePause() {
        if (!this.isUploading) return;

        this.isPaused = !this.isPaused;
        
        if (this.isPaused) {
            this.pauseBtn.textContent = 'Resume';
            this.showMessage('Upload paused. Click Resume to continue.', 'info');
        } else {
            this.pauseBtn.textContent = 'Pause';
            this.hideMessage();
        }
    }

    async cancelAllUploads() {
        this.isUploading = false;
        this.isPaused = false;

        // Cancel current upload if any
        if (this.currentUpload) {
            if (this.currentUpload.uploadId) {
                await this.cleanupFailedUpload(this.currentUpload.uploadId);
            }
        }

        // Mark all pending uploads as cancelled
        this.uploadQueue.forEach(item => {
            const fileItem = this.fileList.children[item.index];
            const statusElement = fileItem.querySelector('.file-status');
            statusElement.className = 'file-status status-error';
            statusElement.textContent = 'Cancelled';
        });

        this.uploadQueue = [];
        this.currentUpload = null;

        // Update UI
        this.uploadBtn.disabled = false;
        this.pauseBtn.disabled = true;
        this.cancelBtn.disabled = true;
        this.pauseBtn.textContent = 'Pause';
        this.hideProgress();
        this.showMessage('All uploads cancelled.', 'error');
    }

    updateQueueProgress() {
        const totalFiles = this.selectedFiles.length;
        const completedFiles = totalFiles - this.uploadQueue.length - (this.currentUpload ? 1 : 0);
        const currentProgress = this.currentUpload ? this.currentUpload.progress : 0;
        
        const overallProgress = ((completedFiles + currentProgress) / totalFiles) * 100;
        this.updateProgress(overallProgress);
    }

    handleQueueCompletion() {
        this.isUploading = false;
        this.isPaused = false;
        this.currentUpload = null;

        // Count successful uploads
        const completedUploads = Array.from(this.fileList.children).filter(item => 
            item.querySelector('.file-status').classList.contains('status-success')
        ).length;

        this.hideProgress();

        if (completedUploads === this.selectedFiles.length) {
            this.showMessage(`All ${this.selectedFiles.length} file(s) uploaded successfully!`, 'success');
        } else if (completedUploads > 0) {
            this.showMessage(`${completedUploads} of ${this.selectedFiles.length} file(s) uploaded successfully.`, 'success');
        } else {
            this.showMessage('No files were uploaded successfully.', 'error');
        }

        // Update UI
        this.uploadBtn.disabled = false;
        this.pauseBtn.disabled = true;
        this.cancelBtn.disabled = true;
        this.pauseBtn.textContent = 'Pause';

        // Reset form after successful upload
        if (completedUploads > 0) {
            setTimeout(() => {
                this.resetForm();
            }, 3000);
        }
    }

    uploadSingleFile(file, progressCallback) {
        // Use chunked upload for large files
        if (this.useChunkedUpload && file.size > this.chunkSize) {
            return this.uploadFileInChunks(file, progressCallback);
        } else {
            return this.uploadFileDirectly(file, progressCallback);
        }
    }

    uploadFileDirectly(file, progressCallback) {
        return new Promise((resolve, reject) => {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('uploadTime', new Date().toISOString());

            const xhr = new XMLHttpRequest();

            // Track upload progress
            xhr.upload.addEventListener('progress', (e) => {
                if (e.lengthComputable) {
                    const progress = (e.loaded / e.total);
                    progressCallback(progress);
                }
            });

            xhr.addEventListener('load', () => {
                if (xhr.status === 200) {
                    try {
                        const response = JSON.parse(xhr.responseText);
                        resolve(response);
                    } catch (error) {
                        resolve({ success: false, message: 'Invalid server response' });
                    }
                } else {
                    resolve({ success: false, message: `Server error: ${xhr.status}` });
                }
            });

            xhr.addEventListener('error', () => {
                reject(new Error('Network error occurred'));
            });

            xhr.addEventListener('timeout', () => {
                reject(new Error('Upload timeout'));
            });

            xhr.open('POST', this.uploadEndpoint);
            xhr.timeout = 30000; // 30 seconds timeout
            xhr.send(formData);
        });
    }

    async uploadFileInChunks(file, progressCallback) {
        const totalChunks = Math.ceil(file.size / this.chunkSize);
        const uploadId = this.generateUploadId();
        let uploadedBytes = 0;

        try {
            for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
                const start = chunkIndex * this.chunkSize;
                const end = Math.min(start + this.chunkSize, file.size);
                const chunk = file.slice(start, end);

                const chunkResult = await this.uploadChunk(chunk, {
                    uploadId,
                    chunkIndex,
                    totalChunks,
                    fileName: file.name,
                    fileSize: file.size,
                    start,
                    end
                });

                if (!chunkResult.success) {
                    throw new Error(chunkResult.message || 'Chunk upload failed');
                }

                uploadedBytes += chunk.size;
                const progress = uploadedBytes / file.size;
                progressCallback(progress);
            }

            // Finalize the upload
            const finalResult = await this.finalizeChunkedUpload(uploadId, file.name, file.size);
            return finalResult;

        } catch (error) {
            // Cleanup failed upload
            await this.cleanupFailedUpload(uploadId);
            throw error;
        }
    }

    uploadChunk(chunk, metadata) {
        return new Promise((resolve, reject) => {
            const formData = new FormData();
            formData.append('chunk', chunk);
            formData.append('uploadId', metadata.uploadId);
            formData.append('chunkIndex', metadata.chunkIndex);
            formData.append('totalChunks', metadata.totalChunks);
            formData.append('fileName', metadata.fileName);
            formData.append('fileSize', metadata.fileSize);
            formData.append('start', metadata.start);
            formData.append('end', metadata.end);
            formData.append('mode', 'chunk');

            const xhr = new XMLHttpRequest();

            xhr.addEventListener('load', () => {
                if (xhr.status === 200) {
                    try {
                        const response = JSON.parse(xhr.responseText);
                        resolve(response);
                    } catch (error) {
                        resolve({ success: false, message: 'Invalid server response' });
                    }
                } else {
                    resolve({ success: false, message: `Server error: ${xhr.status}` });
                }
            });

            xhr.addEventListener('error', () => {
                reject(new Error('Network error occurred'));
            });

            xhr.addEventListener('timeout', () => {
                reject(new Error('Chunk upload timeout'));
            });

            xhr.open('POST', this.uploadEndpoint);
            xhr.timeout = 30000;
            xhr.send(formData);
        });
    }

    finalizeChunkedUpload(uploadId, fileName, fileSize) {
        return new Promise((resolve, reject) => {
            const formData = new FormData();
            formData.append('mode', 'finalize');
            formData.append('uploadId', uploadId);
            formData.append('fileName', fileName);
            formData.append('fileSize', fileSize);

            const xhr = new XMLHttpRequest();

            xhr.addEventListener('load', () => {
                if (xhr.status === 200) {
                    try {
                        const response = JSON.parse(xhr.responseText);
                        resolve(response);
                    } catch (error) {
                        resolve({ success: false, message: 'Invalid server response' });
                    }
                } else {
                    resolve({ success: false, message: `Server error: ${xhr.status}` });
                }
            });

            xhr.addEventListener('error', () => {
                reject(new Error('Network error occurred'));
            });

            xhr.open('POST', this.uploadEndpoint);
            xhr.send(formData);
        });
    }

    async cleanupFailedUpload(uploadId) {
        try {
            const formData = new FormData();
            formData.append('mode', 'cleanup');
            formData.append('uploadId', uploadId);

            await fetch(this.uploadEndpoint, {
                method: 'POST',
                body: formData
            });
        } catch (error) {
            console.error('Failed to cleanup upload:', error);
        }
    }

    generateUploadId() {
        return 'upload_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    handleUploadCompletion(successfulUploads, totalFiles) {
        this.hideProgress();
        
        if (successfulUploads === totalFiles) {
            this.showMessage(`All ${totalFiles} file(s) uploaded successfully!`, 'success');
        } else if (successfulUploads > 0) {
            this.showMessage(`${successfulUploads} of ${totalFiles} file(s) uploaded successfully.`, 'success');
        } else {
            this.showMessage('No files were uploaded successfully.', 'error');
        }

        this.uploadBtn.disabled = false;
        this.uploadBtn.textContent = 'Upload Files';
        
        // Reset form after successful upload
        if (successfulUploads > 0) {
            setTimeout(() => {
                this.resetForm();
            }, 3000);
        }
    }

    resetForm() {
        this.selectedFiles = [];
        this.fileInput.value = '';
        this.fileList.innerHTML = '';
        this.uploadBtn.disabled = true;
        this.hideMessage();
        this.hideProgress();
    }

    showProgress() {
        this.progressContainer.style.display = 'block';
        this.updateProgress(0);
    }

    hideProgress() {
        this.progressContainer.style.display = 'none';
    }

    updateProgress(percentage) {
        const rounded = Math.round(percentage);
        this.progressFill.style.width = `${rounded}%`;
        this.progressText.textContent = `${rounded}%`;
    }

    showMessage(text, type) {
        this.message.textContent = text;
        this.message.className = `message ${type}`;
        this.message.style.display = 'block';
    }

    hideMessage() {
        this.message.style.display = 'none';
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    // Public methods for customization
    setUploadEndpoint(endpoint) {
        this.uploadEndpoint = endpoint;
    }

    setMaxFileSize(sizeInBytes) {
        this.maxFileSize = sizeInBytes;
    }

    setAllowedTypes(types) {
        this.allowedTypes = types;
    }

    // History management
    addToHistory(fileInfo) {
        const historyKey = 'fileUploadHistory';
        const history = JSON.parse(localStorage.getItem(historyKey) || '[]');
        
        const historyItem = {
            id: Date.now() + Math.random(),
            ...fileInfo,
            uploadDate: new Date().toISOString()
        };
        
        history.unshift(historyItem); // Add to beginning
        
        // Keep only last 1000 items
        if (history.length > 1000) {
            history.splice(1000);
        }
        
        localStorage.setItem(historyKey, JSON.stringify(history));
    }

    // Real-time notifications
    initializeNotifications() {
        if (!this.notificationsEnabled || typeof EventSource === 'undefined') {
            return;
        }

        try {
            this.eventSource = new EventSource('events.php');
            
            this.eventSource.addEventListener('upload_progress', (event) => {
                const data = JSON.parse(event.data);
                this.handleUploadProgressNotification(data);
            });

            this.eventSource.addEventListener('upload_complete', (event) => {
                const data = JSON.parse(event.data);
                this.handleUploadCompleteNotification(data);
            });

            this.eventSource.addEventListener('upload_error', (event) => {
                const data = JSON.parse(event.data);
                this.handleUploadErrorNotification(data);
            });

            this.eventSource.addEventListener('heartbeat', (event) => {
                // Keep connection alive
            });

            this.eventSource.onerror = (event) => {
                console.warn('EventSource connection error:', event);
                // Attempt to reconnect after a delay
                setTimeout(() => {
                    if (this.eventSource.readyState === EventSource.CLOSED) {
                        this.initializeNotifications();
                    }
                }, 5000);
            };

        } catch (error) {
            console.warn('Failed to initialize real-time notifications:', error);
            this.notificationsEnabled = false;
        }
    }

    handleUploadProgressNotification(data) {
        // Show toast notification for progress updates
        this.showToast(`Upload progress: ${Math.round(data.progress * 100)}%`, 'info', 2000);
    }

    handleUploadCompleteNotification(data) {
        this.showToast(`File "${data.fileInfo.original_name}" uploaded successfully!`, 'success', 4000);
        
        // Play success sound (if available)
        this.playNotificationSound('success');
    }

    handleUploadErrorNotification(data) {
        this.showToast(`Upload error: ${data.error}`, 'error', 5000);
        
        // Play error sound (if available)
        this.playNotificationSound('error');
    }

    showToast(message, type = 'info', duration = 3000) {
        // Create toast element
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        
        // Add to page
        document.body.appendChild(toast);
        
        // Animate in
        setTimeout(() => toast.classList.add('toast-show'), 100);
        
        // Remove after duration
        setTimeout(() => {
            toast.classList.remove('toast-show');
            setTimeout(() => document.body.removeChild(toast), 300);
        }, duration);
    }

    playNotificationSound(type) {
        try {
            // Create audio context for notification sounds
            const audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            
            // Different frequencies for different notification types
            const frequencies = {
                'success': [523.25, 659.25, 783.99], // C5, E5, G5
                'error': [220, 185, 165], // A3, F#3, E3
                'info': [440, 554.37] // A4, C#5
            };
            
            const freq = frequencies[type] || frequencies['info'];
            
            oscillator.frequency.setValueAtTime(freq[0], audioContext.currentTime);
            gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
            
            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.5);
            
        } catch (error) {
            // Silently fail if audio is not supported
        }
    }

    cleanup() {
        if (this.eventSource) {
            this.eventSource.close();
        }
    }
}

// Initialize the file uploader when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.fileUploader = new FileUploader();
    
    // Example of how to customize settings:
    // fileUploader.setMaxFileSize(5 * 1024 * 1024); // 5MB
    // fileUploader.setAllowedTypes(['jpg', 'jpeg', 'png', 'gif', 'pdf']);
}); 