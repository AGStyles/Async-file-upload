class UploadHistory {
    constructor() {
        this.historyKey = 'fileUploadHistory';
        this.currentPage = 1;
        this.itemsPerPage = 10;
        this.filteredHistory = [];
        
        this.initializeElements();
        this.setupEventListeners();
        this.loadHistory();
    }

    initializeElements() {
        this.searchBox = document.getElementById('searchBox');
        this.clearHistoryBtn = document.getElementById('clearHistoryBtn');
        this.historyList = document.getElementById('historyList');
        this.pagination = document.getElementById('pagination');
        this.totalFiles = document.getElementById('totalFiles');
        this.totalSize = document.getElementById('totalSize');
        this.todayUploads = document.getElementById('todayUploads');
    }

    setupEventListeners() {
        this.searchBox.addEventListener('input', (e) => {
            this.filterHistory(e.target.value);
        });

        this.clearHistoryBtn.addEventListener('click', () => {
            this.clearHistory();
        });
    }

    getHistory() {
        const history = localStorage.getItem(this.historyKey);
        return history ? JSON.parse(history) : [];
    }

    saveHistory(history) {
        localStorage.setItem(this.historyKey, JSON.stringify(history));
    }

    addToHistory(fileInfo) {
        const history = this.getHistory();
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
        
        this.saveHistory(history);
        this.loadHistory(); // Refresh display
    }

    loadHistory() {
        const history = this.getHistory();
        this.filteredHistory = history;
        this.updateStats(history);
        this.renderHistory();
        this.renderPagination();
    }

    filterHistory(searchTerm) {
        const history = this.getHistory();
        
        if (!searchTerm.trim()) {
            this.filteredHistory = history;
        } else {
            this.filteredHistory = history.filter(item =>
                item.original_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                item.mime_type.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }
        
        this.currentPage = 1;
        this.renderHistory();
        this.renderPagination();
    }

    updateStats(history) {
        const totalFiles = history.length;
        const totalBytes = history.reduce((sum, item) => sum + (item.file_size || 0), 0);
        const totalSizeMB = (totalBytes / (1024 * 1024)).toFixed(2);
        
        const today = new Date().toDateString();
        const todayUploads = history.filter(item => 
            new Date(item.uploadDate).toDateString() === today
        ).length;

        this.totalFiles.textContent = totalFiles;
        this.totalSize.textContent = totalSizeMB + ' MB';
        this.todayUploads.textContent = todayUploads;
    }

    renderHistory() {
        const startIndex = (this.currentPage - 1) * this.itemsPerPage;
        const endIndex = startIndex + this.itemsPerPage;
        const pageItems = this.filteredHistory.slice(startIndex, endIndex);

        if (pageItems.length === 0) {
            this.historyList.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">📂</div>
                    <h3>No uploads found</h3>
                    <p>No files match your search criteria</p>
                </div>
            `;
            return;
        }

        this.historyList.innerHTML = pageItems.map(item => {
            const uploadDate = new Date(item.uploadDate).toLocaleString();
            const fileSize = this.formatFileSize(item.file_size || 0);
            const fileIcon = this.getFileIcon(item.original_name);
            
            return `
                <div class="history-item">
                    <div class="file-icon">${fileIcon}</div>
                    <div class="file-details">
                        <h3>${item.original_name}</h3>
                        <div class="file-meta">${item.mime_type || 'Unknown type'}</div>
                    </div>
                    <div class="upload-date">${uploadDate}</div>
                    <div class="file-size">${fileSize}</div>
                    <div class="file-actions">
                        ${item.file_url ? `<button class="action-btn download-btn" onclick="uploadHistory.downloadFile('${item.file_url}', '${item.original_name}')">Download</button>` : ''}
                        <button class="action-btn delete-btn" onclick="uploadHistory.deleteHistoryItem('${item.id}')">Delete</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    renderPagination() {
        const totalPages = Math.ceil(this.filteredHistory.length / this.itemsPerPage);
        
        if (totalPages <= 1) {
            this.pagination.innerHTML = '';
            return;
        }

        const paginationHTML = [];
        
        // Previous button
        if (this.currentPage > 1) {
            paginationHTML.push(`<button class="page-btn" onclick="uploadHistory.goToPage(${this.currentPage - 1})">‹ Previous</button>`);
        }

        // Page numbers
        const startPage = Math.max(1, this.currentPage - 2);
        const endPage = Math.min(totalPages, this.currentPage + 2);

        if (startPage > 1) {
            paginationHTML.push(`<button class="page-btn" onclick="uploadHistory.goToPage(1)">1</button>`);
            if (startPage > 2) {
                paginationHTML.push(`<span class="page-btn">...</span>`);
            }
        }

        for (let i = startPage; i <= endPage; i++) {
            const activeClass = i === this.currentPage ? 'active' : '';
            paginationHTML.push(`<button class="page-btn ${activeClass}" onclick="uploadHistory.goToPage(${i})">${i}</button>`);
        }

        if (endPage < totalPages) {
            if (endPage < totalPages - 1) {
                paginationHTML.push(`<span class="page-btn">...</span>`);
            }
            paginationHTML.push(`<button class="page-btn" onclick="uploadHistory.goToPage(${totalPages})">${totalPages}</button>`);
        }

        // Next button
        if (this.currentPage < totalPages) {
            paginationHTML.push(`<button class="page-btn" onclick="uploadHistory.goToPage(${this.currentPage + 1})">Next ›</button>`);
        }

        this.pagination.innerHTML = paginationHTML.join('');
    }

    goToPage(page) {
        this.currentPage = page;
        this.renderHistory();
        this.renderPagination();
    }

    getFileIcon(filename) {
        const extension = filename.split('.').pop().toLowerCase();
        const iconMap = {
            'jpg': '🖼️', 'jpeg': '🖼️', 'png': '🖼️', 'gif': '🖼️', 'webp': '🖼️',
            'pdf': '📄', 'doc': '📄', 'docx': '📄', 'txt': '📄',
            'xls': '📊', 'xlsx': '📊', 'csv': '📊',
            'mp4': '🎥', 'avi': '🎥', 'mov': '🎥', 'mkv': '🎥',
            'mp3': '🎵', 'wav': '🎵', 'flac': '🎵',
            'zip': '📦', 'rar': '📦', '7z': '📦',
            'js': '💻', 'html': '💻', 'css': '💻', 'php': '💻'
        };
        
        return iconMap[extension] || '📁';
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    downloadFile(url, filename) {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    deleteHistoryItem(id) {
        if (!confirm('Are you sure you want to delete this item from history?')) {
            return;
        }

        const history = this.getHistory();
        const updatedHistory = history.filter(item => item.id != id);
        this.saveHistory(updatedHistory);
        this.loadHistory();
    }

    clearHistory() {
        if (!confirm('Are you sure you want to clear all upload history? This action cannot be undone.')) {
            return;
        }

        localStorage.removeItem(this.historyKey);
        this.loadHistory();
    }

    // Static method to add to history from main upload page
    static addUpload(fileInfo) {
        const history = new UploadHistory();
        history.addToHistory(fileInfo);
    }
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.uploadHistory = new UploadHistory();
});