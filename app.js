/*
  Input: User interactions, PDF file, converter.js
  Output: UI state management and file download
  Pos: Main application logic for UI interactions
  If this file is updated, you must update this header and the parent folder's README.md.
*/

(function() {
    'use strict';

    const uploadArea = document.getElementById('uploadArea');
    const fileInput = document.getElementById('fileInput');
    const fileInfo = document.getElementById('fileInfo');
    const fileName = document.getElementById('fileName');
    const fileSize = document.getElementById('fileSize');
    const removeFile = document.getElementById('removeFile');
    const optionsSection = document.getElementById('optionsSection');
    const bookTitle = document.getElementById('bookTitle');
    const bookAuthor = document.getElementById('bookAuthor');
    const progressSection = document.getElementById('progressSection');
    const progressFill = document.getElementById('progressFill');
    const progressText = document.getElementById('progressText');
    const convertBtn = document.getElementById('convertBtn');
    const resultSection = document.getElementById('resultSection');
    const downloadBtn = document.getElementById('downloadBtn');
    const errorSection = document.getElementById('errorSection');
    const errorText = document.getElementById('errorText');
    const retryBtn = document.getElementById('retryBtn');

    let selectedFile = null;
    let convertedBlob = null;
    let outputFileName = 'converted.mobi';

    function formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function showFileInfo(file) {
        fileName.textContent = file.name;
        fileSize.textContent = formatFileSize(file.size);
        fileInfo.style.display = 'flex';
        optionsSection.style.display = 'block';
        convertBtn.disabled = false;

        const baseName = file.name.replace(/\.pdf$/i, '');
        bookTitle.value = baseName;
        outputFileName = baseName + '.mobi';
    }

    function hideFileInfo() {
        fileInfo.style.display = 'none';
        optionsSection.style.display = 'none';
        convertBtn.disabled = true;
        selectedFile = null;
        bookTitle.value = '';
        bookAuthor.value = '';
    }

    function showProgress(text, percent) {
        progressSection.style.display = 'block';
        progressText.textContent = text;
        progressFill.style.width = percent + '%';
    }

    function hideProgress() {
        progressSection.style.display = 'none';
        progressFill.style.width = '0%';
    }

    function showResult() {
        resultSection.style.display = 'block';
        errorSection.style.display = 'none';
    }

    function showError(message) {
        errorSection.style.display = 'block';
        resultSection.style.display = 'none';
        errorText.textContent = message;
    }

    function hideResults() {
        resultSection.style.display = 'none';
        errorSection.style.display = 'none';
    }

    function resetUI() {
        hideFileInfo();
        hideProgress();
        hideResults();
        uploadArea.style.display = 'block';
    }

    uploadArea.addEventListener('click', () => {
        fileInput.click();
    });

    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('drag-over');
    });

    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('drag-over');
    });

    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('drag-over');

        const files = e.dataTransfer.files;
        if (files.length > 0 && files[0].type === 'application/pdf') {
            selectedFile = files[0];
            showFileInfo(selectedFile);
            uploadArea.style.display = 'none';
        } else {
            showError('请选择 PDF 文件');
        }
    });

    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            selectedFile = file;
            showFileInfo(selectedFile);
            uploadArea.style.display = 'none';
        }
    });

    removeFile.addEventListener('click', () => {
        resetUI();
        fileInput.value = '';
    });

    convertBtn.addEventListener('click', async () => {
        if (!selectedFile) return;

        hideResults();
        convertBtn.disabled = true;

        try {
            const arrayBuffer = await selectedFile.arrayBuffer();

            const converter = new PDFToMOBIConverter();

            const title = bookTitle.value || selectedFile.name.replace(/\.pdf$/i, '');
            const author = bookAuthor.value || 'Unknown';

            if (bookTitle.value) {
                outputFileName = bookTitle.value.replace(/[<>:"/\\|?*]/g, '_') + '.mobi';
            }

            convertedBlob = await converter.convert(
                arrayBuffer,
                title,
                author,
                showProgress
            );

            hideProgress();
            showResult();

        } catch (error) {
            console.error('Conversion error:', error);
            hideProgress();
            showError('转换失败: ' + (error.message || '未知错误'));
        }

        convertBtn.disabled = false;
    });

    downloadBtn.addEventListener('click', () => {
        if (!convertedBlob) return;

        const url = URL.createObjectURL(convertedBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = outputFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });

    retryBtn.addEventListener('click', () => {
        hideResults();
        if (selectedFile) {
            convertBtn.disabled = false;
        }
    });
})();
