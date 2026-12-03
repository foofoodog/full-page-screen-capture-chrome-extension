(async function() {
    var params = new URLSearchParams(window.location.search);
    var filename = params.get('file');
    var autoCopied = params.get('copied') === '1';

    var filenameEl = document.getElementById('filename');
    var copyBtn = document.getElementById('copy');
    var downloadBtn = document.getElementById('download');
    var errorEl = document.getElementById('error');
    var workspace = document.getElementById('workspace');
    var canvas = document.getElementById('editor-canvas');
    var textOverlay = document.getElementById('text-overlay');
    var textInput = document.getElementById('text-input');
    var cropBar = document.getElementById('crop-bar');

    var undoBtn = document.getElementById('undo-btn');
    var redoBtn = document.getElementById('redo-btn');
    var deleteBtn = document.getElementById('delete-btn');
    var clearBtn = document.getElementById('clear-btn');
    var zoomFitBtn = document.getElementById('zoom-fit');
    var zoom100Btn = document.getElementById('zoom-100');
    var customColorInput = document.getElementById('custom-color');

    var toolButtons = Array.prototype.slice.call(document.querySelectorAll('.tool-btn[data-tool]'));
    var swatchButtons = Array.prototype.slice.call(document.querySelectorAll('.swatch[data-color]'));
    var sizeButtons = Array.prototype.slice.call(document.querySelectorAll('.size-btn[data-size]'));

    function showError(msg) {
        workspace.style.display = 'none';
        errorEl.textContent = msg;
        errorEl.style.display = 'block';
    }

    function flashCopyLabel(text, isSuccess) {
        copyBtn.textContent = text;
        copyBtn.classList.toggle('success', Boolean(isSuccess));
        window.setTimeout(function() {
            copyBtn.textContent = 'Copy Image';
            copyBtn.classList.remove('success');
        }, 2200);
    }

    if (!filename) {
        showError('No screenshot file specified.');
        return;
    }

    document.title = filename;
    filenameEl.textContent = filename;

    var editor = new window.AnnotationEditor({
        canvas: canvas,
        workspace: workspace,
        textOverlay: textOverlay,
        textInput: textInput,
        cropBar: cropBar,
        onStateChange: function(state) {
            undoBtn.disabled = !state.canUndo;
            redoBtn.disabled = !state.canRedo;
            deleteBtn.disabled = !state.hasSelection;
            clearBtn.disabled = !state.hasAnnotations;

            toolButtons.forEach(function(btn) {
                btn.classList.toggle('active', btn.getAttribute('data-tool') === state.tool);
            });

            zoomFitBtn.classList.toggle('active', state.zoomMode === 'fit');
            zoom100Btn.classList.toggle('active', state.zoomMode === 'custom' && Math.abs(state.zoom - 1) < 0.01);
        }
    });

    function selectTool(tool) {
        editor.setTool(tool);
    }

    function selectColor(color) {
        editor.setColor(color);
        customColorInput.value = color;
        swatchButtons.forEach(function(btn) {
            btn.classList.toggle('active', btn.getAttribute('data-color').toLowerCase() === color.toLowerCase());
        });
    }

    function selectSize(size) {
        editor.setStrokeSize(size);
        sizeButtons.forEach(function(btn) {
            btn.classList.toggle('active', Number(btn.getAttribute('data-size')) === size);
        });
    }

    toolButtons.forEach(function(btn) {
        btn.addEventListener('click', function() {
            selectTool(btn.getAttribute('data-tool'));
        });
    });

    swatchButtons.forEach(function(btn) {
        btn.addEventListener('click', function() {
            selectColor(btn.getAttribute('data-color'));
        });
    });

    customColorInput.addEventListener('input', function() {
        selectColor(customColorInput.value);
    });

    sizeButtons.forEach(function(btn) {
        btn.addEventListener('click', function() {
            selectSize(Number(btn.getAttribute('data-size')));
        });
    });

    undoBtn.addEventListener('click', function() { editor.undo(); });
    redoBtn.addEventListener('click', function() { editor.redo(); });
    deleteBtn.addEventListener('click', function() { editor.deleteSelected(); });
    clearBtn.addEventListener('click', function() { editor.clearAll(); });

    document.getElementById('zoom-out').addEventListener('click', function() { editor.adjustZoom(-0.2); });
    document.getElementById('zoom-in').addEventListener('click', function() { editor.adjustZoom(0.2); });
    zoomFitBtn.addEventListener('click', function() { editor.setZoomMode('fit'); });
    zoom100Btn.addEventListener('click', function() { editor.setZoomMode('custom', 1); });

    document.getElementById('crop-apply').addEventListener('click', function() { editor.applyCrop(); });
    document.getElementById('crop-cancel').addEventListener('click', function() { editor.cancelCrop(); });

    async function copyAnnotatedImage() {
        if (!navigator.clipboard || !window.ClipboardItem) {
            flashCopyLabel('Clipboard unsupported', false);
            return;
        }
        try {
            var blob = await editor.exportBlob();
            await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blob })
            ]);
            flashCopyLabel('Copied!', true);
        } catch (err) {
            flashCopyLabel('Copy failed', false);
        }
    }

    async function downloadAnnotatedImage() {
        try {
            var blob = await editor.exportBlob();
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
        } catch (err) {
            showError('Could not export PNG: ' + (err && err.message ? err.message : err));
        }
    }

    copyBtn.addEventListener('click', copyAnnotatedImage);
    downloadBtn.addEventListener('click', downloadAnnotatedImage);

    var SHORTCUT_TOOLS = {
        v: 'select',
        p: 'pencil',
        l: 'line',
        a: 'arrow',
        r: 'rect',
        c: 'ellipse',
        m: 'marker',
        t: 'text',
        b: 'pixelate',
        n: 'step',
        u: 'ruler',
        x: 'crop'
    };

    window.addEventListener('keydown', function(e) {
        if (document.activeElement === textInput) return;

        var key = e.key.toLowerCase();
        var mod = e.ctrlKey || e.metaKey;

        if (mod && key === 'z') {
            e.preventDefault();
            if (e.shiftKey) editor.redo();
            else editor.undo();
            return;
        }
        if (mod && key === 'y') {
            e.preventDefault();
            editor.redo();
            return;
        }
        if (mod && key === 'c') {
            e.preventDefault();
            copyAnnotatedImage();
            return;
        }
        if (mod && key === 's') {
            e.preventDefault();
            downloadAnnotatedImage();
            return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (editor.selectedIndex >= 0) {
                e.preventDefault();
                editor.deleteSelected();
            }
            return;
        }
        if (e.key === 'Enter' && editor.cropRect) {
            e.preventDefault();
            editor.applyCrop();
            return;
        }
        if (e.key === 'Escape' && editor.cropRect) {
            e.preventDefault();
            editor.cancelCrop();
            return;
        }
        if (!mod && !e.altKey && SHORTCUT_TOOLS[key]) {
            e.preventDefault();
            selectTool(SHORTCUT_TOOLS[key]);
        }
    });

    try {
        var root = await navigator.storage.getDirectory();
        var fileHandle = await root.getFileHandle(filename);
        var file = await fileHandle.getFile();
        var objectUrl = URL.createObjectURL(file);

        var img = new Image();
        img.onload = function() {
            editor.loadImage(img);
            URL.revokeObjectURL(objectUrl);
            downloadBtn.style.display = 'inline-flex';
            if (navigator.clipboard && window.ClipboardItem) {
                copyBtn.style.display = 'inline-flex';
                if (autoCopied) {
                    flashCopyLabel('Copied!', true);
                }
            }
        };
        img.onerror = function() {
            URL.revokeObjectURL(objectUrl);
            showError('Could not decode screenshot image.');
        };
        img.src = objectUrl;
    } catch (err) {
        showError('Could not load screenshot: ' + (err && err.message ? err.message : err));
    }
})();
