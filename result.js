(async function() {
    var params = new URLSearchParams(window.location.search);
    var filename = params.get('file');
    var autoCopied = params.get('copied') === '1';
    var captureScale = parseFloat(params.get('scale')) || 1;
    var captureDpr = parseFloat(params.get('dpr')) || (window.devicePixelRatio || 1);

    var filenameEl = document.getElementById('filename');
    var copyBtn = document.getElementById('copy');
    var downloadBtn = document.getElementById('download');
    var copySelBtn = document.getElementById('copy-sel');
    var downloadSelBtn = document.getElementById('download-sel');
    var errorEl = document.getElementById('error');
    var workspace = document.getElementById('workspace');
    var baseCanvas = document.getElementById('base-canvas');
    var canvas = document.getElementById('editor-canvas');
    var textOverlay = document.getElementById('text-overlay');
    var textInput = document.getElementById('text-input');
    var cropBar = document.getElementById('crop-bar');

    if (window.chrome && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.get({
            showGrid: false,
            gridSize: 20,
            snapToGrid: false,
            showAlignGuides: true
        }, function(opts) {
            editor.setGridOptions({
                showGrid: opts.showGrid,
                gridSize: opts.gridSize,
                snapToGrid: opts.snapToGrid,
                showAlignGuides: opts.showAlignGuides
            });
        });
        chrome.storage.onChanged.addListener(function(changes, area) {
            if (area !== 'sync') return;
            var gridPatch = {};
            if (changes.showGrid) gridPatch.showGrid = changes.showGrid.newValue;
            if (changes.gridSize) gridPatch.gridSize = changes.gridSize.newValue;
            if (changes.snapToGrid) gridPatch.snapToGrid = changes.snapToGrid.newValue;
            if (changes.showAlignGuides) gridPatch.showAlignGuides = changes.showAlignGuides.newValue;
            if (Object.keys(gridPatch).length) {
                editor.setGridOptions(gridPatch);
            }
        });
    }

    var undoBtn = document.getElementById('undo-btn');
    var redoBtn = document.getElementById('redo-btn');
    var deleteBtn = document.getElementById('delete-btn');
    var groupBtn = document.getElementById('group-btn');
    var ungroupBtn = document.getElementById('ungroup-btn');
    var clearBtn = document.getElementById('clear-btn');
    var gridBtn = document.getElementById('grid-btn');
    var helpBtn = document.getElementById('help-btn');
    var optionsBtn = document.getElementById('options-btn');
    var helpModal = document.getElementById('help-modal');
    var helpHeader = document.getElementById('help-header');
    var helpClose = document.getElementById('help-close');
    var optionsModal = document.getElementById('options-modal');
    var optionsHeader = document.getElementById('options-header');
    var optionsClose = document.getElementById('options-close');
    var optAutoCopyEl = document.getElementById('opt-autoCopy');
    var optOpenResultTabEl = document.getElementById('opt-openResultTab');
    var optGridSizeEl = document.getElementById('opt-gridSize');
    var optSnapToGridEl = document.getElementById('opt-snapToGrid');
    var optShowAlignGuidesEl = document.getElementById('opt-showAlignGuides');
    var zoomFitBtn = document.getElementById('zoom-fit');
    var zoom100Btn = document.getElementById('zoom-100');
    var customColorInput = document.getElementById('custom-color');

    var popover = document.getElementById('tool-options-popover');
    var popoverTitle = document.getElementById('popover-title');
    var optShapeRow = document.getElementById('opt-shape-row');
    var optFontRow = document.getElementById('opt-font-row');
    var optFontSizeRow = document.getElementById('opt-fontsize-row');
    var optTextBgRow = document.getElementById('opt-textbg-row');
    var optRulerRow = document.getElementById('opt-ruler-row');
    var optCropRow = document.getElementById('opt-crop-row');

    var dashedBtn = document.getElementById('dashed-btn');
    var fillModeEl = document.getElementById('fill-mode');
    var fontFamilyEl = document.getElementById('font-family');
    var fontSizeEl = document.getElementById('font-size');
    var textBgBtn = document.getElementById('text-bg-btn');
    var rulerUnitEl = document.getElementById('ruler-unit');
    var fillOnDeleteBtn = document.getElementById('fill-on-delete-btn');

    var toolButtons = Array.prototype.slice.call(document.querySelectorAll('.tool-btn[data-tool]'));
    var swatchButtons = Array.prototype.slice.call(document.querySelectorAll('.swatch[data-color]'));
    var sizeButtons = Array.prototype.slice.call(document.querySelectorAll('.size-btn[data-size]'));

    var PREFS_KEY = 'annotatorPrefs';
    var prefs = {
        tool: 'arrow',
        color: '#ff2d55',
        strokeSize: 4,
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        fontSize: 24,
        textBg: false,
        dashed: false,
        fillMode: 'none',
        rulerUnit: 'in-mm',
        fillOnDelete: false
    };

    function loadPrefs() {
        return new Promise(function(resolve) {
            if (window.chrome && chrome.storage && chrome.storage.local) {
                chrome.storage.local.get(PREFS_KEY, function(res) {
                    if (res && res[PREFS_KEY]) {
                        Object.assign(prefs, res[PREFS_KEY]);
                    }
                    resolve();
                });
            } else {
                try {
                    var raw = window.localStorage.getItem(PREFS_KEY);
                    if (raw) Object.assign(prefs, JSON.parse(raw));
                } catch (e) {}
                resolve();
            }
        });
    }

    function savePrefs() {
        if (window.chrome && chrome.storage && chrome.storage.local) {
            var data = {};
            data[PREFS_KEY] = prefs;
            chrome.storage.local.set(data);
        } else {
            try {
                window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
            } catch (e) {}
        }
    }

    function showError(msg) {
        workspace.style.display = 'none';
        errorEl.textContent = msg;
        errorEl.style.display = 'block';
    }

    function flashCopyLabel(text, isSuccess) {
        copyBtn.title = text;
        copyBtn.classList.toggle('action-success', Boolean(isSuccess));
        window.setTimeout(function() {
            copyBtn.title = 'Copy Full Image (Ctrl+C)';
            copyBtn.classList.remove('action-success');
        }, 2000);
    }

    if (!filename) {
        showError('No screenshot file specified.');
        return;
    }

    document.title = filename;
    filenameEl.textContent = filename;

    var editor = new window.AnnotationEditor({
        baseCanvas: baseCanvas,
        canvas: canvas,
        workspace: workspace,
        textOverlay: textOverlay,
        textInput: textInput,
        cropBar: cropBar,
        captureScale: captureScale,
        captureDpr: captureDpr,
        onStateChange: function(state) {
            undoBtn.disabled = !state.canUndo;
            redoBtn.disabled = !state.canRedo;
            deleteBtn.disabled = !state.hasSelection;
            copySelBtn.disabled = !state.hasSelection;
            downloadSelBtn.disabled = !state.hasSelection;
            groupBtn.disabled = !state.canGroup;
            ungroupBtn.disabled = !state.canUngroup;
            clearBtn.disabled = !state.hasAnnotations;

            toolButtons.forEach(function(btn) {
                btn.classList.toggle('active', btn.getAttribute('data-tool') === state.tool);
            });

            dashedBtn.classList.toggle('active', Boolean(state.dashed));
            fillModeEl.value = state.fillMode || 'none';
            textBgBtn.classList.toggle('active', Boolean(state.textBg));
            textBgBtn.textContent = state.textBg ? 'On' : 'Off';
            fillOnDeleteBtn.classList.toggle('active', Boolean(state.fillOnDelete));
            fillOnDeleteBtn.textContent = state.fillOnDelete ? 'On' : 'Off';
            gridBtn.classList.toggle('active', Boolean(state.showGrid));

            zoomFitBtn.classList.toggle('active', state.zoomMode === 'fit');
            zoom100Btn.textContent = Math.round(state.zoom * 100) + '%';
            zoom100Btn.classList.toggle('active', state.zoomMode === 'custom' && Math.abs(state.zoom - 1) < 0.01);
        }
    });

    function selectTool(tool) {
        prefs.tool = tool;
        savePrefs();
        editor.setTool(tool);
    }

    function selectColor(color) {
        prefs.color = color;
        savePrefs();
        editor.setColor(color);
        customColorInput.value = color;
        swatchButtons.forEach(function(btn) {
            btn.classList.toggle('active', btn.getAttribute('data-color').toLowerCase() === color.toLowerCase());
        });
    }

    function selectSize(size) {
        prefs.strokeSize = size;
        savePrefs();
        editor.setStrokeSize(size);
        sizeButtons.forEach(function(btn) {
            btn.classList.toggle('active', Number(btn.getAttribute('data-size')) === size);
        });
    }

    var TOOL_NAMES = {
        line: 'Line Options',
        arrow: 'Arrow Options',
        rect: 'Rectangle Options',
        ellipse: 'Circle / Ellipse Options',
        text: 'Text Options',
        ruler: 'Ruler Options',
        crop: 'Crop Options'
    };

    function openToolOptions(tool, anchorBtn) {
        var hasShapeOpts = (tool === 'line' || tool === 'arrow' || tool === 'rect' || tool === 'ellipse');
        var hasFillOpt = (tool === 'rect' || tool === 'ellipse');
        var hasTextOpts = (tool === 'text');
        var hasRulerOpts = (tool === 'ruler');
        var hasCropOpts = (tool === 'crop');
        if (!hasShapeOpts && !hasTextOpts && !hasRulerOpts && !hasCropOpts) {
            closeToolOptions();
            return;
        }

        popoverTitle.textContent = TOOL_NAMES[tool] || 'Tool Options';
        optShapeRow.style.display = hasShapeOpts ? 'flex' : 'none';
        fillModeEl.style.display = hasFillOpt ? 'inline-block' : 'none';
        optFontRow.style.display = hasTextOpts ? 'flex' : 'none';
        optFontSizeRow.style.display = hasTextOpts ? 'flex' : 'none';
        optTextBgRow.style.display = hasTextOpts ? 'flex' : 'none';
        optRulerRow.style.display = hasRulerOpts ? 'flex' : 'none';
        optCropRow.style.display = hasCropOpts ? 'flex' : 'none';

        var rect = anchorBtn.getBoundingClientRect();
        popover.style.display = 'flex';
        var left = Math.min(rect.left, window.innerWidth - popover.offsetWidth - 12);
        popover.style.left = Math.max(8, left) + 'px';
        popover.style.top = (rect.bottom + 6) + 'px';
    }

    function closeToolOptions() {
        popover.style.display = 'none';
    }

    await loadPrefs();
    selectTool(prefs.tool);
    selectColor(prefs.color);
    selectSize(prefs.strokeSize);
    fontFamilyEl.value = prefs.fontFamily;
    fontSizeEl.value = String(prefs.fontSize);
    fillModeEl.value = prefs.fillMode || 'none';
    rulerUnitEl.value = prefs.rulerUnit;
    editor.setFontFamily(prefs.fontFamily);
    editor.setFontSize(prefs.fontSize);
    editor.setTextBg(prefs.textBg);
    editor.setDashed(prefs.dashed);
    editor.setFillMode(prefs.fillMode || 'none');
    editor.setRulerUnit(prefs.rulerUnit);
    editor.setFillOnDelete(prefs.fillOnDelete);

    toolButtons.forEach(function(btn) {
        var tool = btn.getAttribute('data-tool');
        btn.addEventListener('click', function() {
            closeToolOptions();
            selectTool(tool);
        });
        btn.addEventListener('contextmenu', function(e) {
            e.preventDefault();
            selectTool(tool);
            openToolOptions(tool, btn);
        });
    });

    document.addEventListener('mousedown', function(e) {
        if (popover.style.display === 'flex' && !popover.contains(e.target) && !e.target.closest('.tool-btn[data-tool]')) {
            closeToolOptions();
        }
    });

    dashedBtn.addEventListener('click', function() {
        prefs.dashed = !prefs.dashed;
        savePrefs();
        editor.setDashed(prefs.dashed);
    });

    fillModeEl.addEventListener('change', function() {
        prefs.fillMode = fillModeEl.value;
        savePrefs();
        editor.setFillMode(prefs.fillMode);
    });

    fontFamilyEl.addEventListener('change', function() {
        prefs.fontFamily = fontFamilyEl.value;
        savePrefs();
        editor.setFontFamily(prefs.fontFamily);
    });

    fontSizeEl.addEventListener('change', function() {
        prefs.fontSize = Number(fontSizeEl.value);
        savePrefs();
        editor.setFontSize(prefs.fontSize);
    });

    textBgBtn.addEventListener('click', function() {
        prefs.textBg = !prefs.textBg;
        savePrefs();
        editor.setTextBg(prefs.textBg);
    });

    rulerUnitEl.addEventListener('change', function() {
        prefs.rulerUnit = rulerUnitEl.value;
        savePrefs();
        editor.setRulerUnit(prefs.rulerUnit);
    });

    fillOnDeleteBtn.addEventListener('click', function() {
        prefs.fillOnDelete = !prefs.fillOnDelete;
        savePrefs();
        editor.setFillOnDelete(prefs.fillOnDelete);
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
    groupBtn.addEventListener('click', function() { editor.groupSelected(); });
    ungroupBtn.addEventListener('click', function() { editor.ungroupSelected(); });
    clearBtn.addEventListener('click', function() { editor.clearAll(); });

    function toggleGrid() {
        var next = !editor.showGrid;
        editor.setGridOptions({ showGrid: next });
        if (window.chrome && chrome.storage && chrome.storage.sync) {
            chrome.storage.sync.set({ showGrid: next });
        }
    }
    gridBtn.addEventListener('click', toggleGrid);

    function toggleHelp(force) {
        var open = typeof force === 'boolean' ? force : helpModal.style.display !== 'flex';
        helpModal.style.display = open ? 'flex' : 'none';
        helpBtn.classList.toggle('active', open);
    }

    function toggleOptions(force) {
        var open = typeof force === 'boolean' ? force : optionsModal.style.display !== 'flex';
        optionsModal.style.display = open ? 'flex' : 'none';
        optionsBtn.classList.toggle('active', open);
    }

    helpBtn.addEventListener('click', function() { toggleHelp(); });
    helpClose.addEventListener('click', function() { toggleHelp(false); });
    optionsBtn.addEventListener('click', function() { toggleOptions(); });
    optionsClose.addEventListener('click', function() { toggleOptions(false); });

    function makeModalDraggable(modal, header, closeEl) {
        var dragging = false;
        var startX = 0, startY = 0, origLeft = 0, origTop = 0;
        header.addEventListener('mousedown', function(e) {
            if (e.target === closeEl) return;
            e.preventDefault();
            var rect = modal.getBoundingClientRect();
            modal.style.left = rect.left + 'px';
            modal.style.top = rect.top + 'px';
            modal.style.right = 'auto';
            dragging = true;
            startX = e.clientX;
            startY = e.clientY;
            origLeft = rect.left;
            origTop = rect.top;
        });
        window.addEventListener('mousemove', function(e) {
            if (!dragging) return;
            var nx = Math.max(8, Math.min(window.innerWidth - modal.offsetWidth - 8, origLeft + (e.clientX - startX)));
            var ny = Math.max(8, Math.min(window.innerHeight - modal.offsetHeight - 8, origTop + (e.clientY - startY)));
            modal.style.left = nx + 'px';
            modal.style.top = ny + 'px';
        });
        window.addEventListener('mouseup', function() {
            dragging = false;
        });
    }

    makeModalDraggable(helpModal, helpHeader, helpClose);
    makeModalDraggable(optionsModal, optionsHeader, optionsClose);

    var OPT_DEFAULTS = {
        autoCopy: true,
        skipResultTab: false,
        gridSize: 20,
        snapToGrid: false,
        showAlignGuides: true
    };

    function syncOptionsUI(opts) {
        optAutoCopyEl.checked = opts.autoCopy;
        optOpenResultTabEl.checked = !opts.skipResultTab;
        if (!optAutoCopyEl.checked) {
            optOpenResultTabEl.checked = true;
            optOpenResultTabEl.disabled = true;
        } else {
            optOpenResultTabEl.disabled = false;
        }
        optGridSizeEl.value = opts.gridSize;
        optSnapToGridEl.checked = opts.snapToGrid;
        optShowAlignGuidesEl.checked = opts.showAlignGuides;
    }

    function saveEditorOptions() {
        if (!optAutoCopyEl.checked) {
            optOpenResultTabEl.checked = true;
            optOpenResultTabEl.disabled = true;
        } else {
            optOpenResultTabEl.disabled = false;
        }
        var parsedGrid = Math.max(4, Math.min(200, parseInt(optGridSizeEl.value, 10) || 20));
        var next = {
            autoCopy: optAutoCopyEl.checked,
            skipResultTab: !optOpenResultTabEl.checked,
            gridSize: parsedGrid,
            snapToGrid: optSnapToGridEl.checked,
            showAlignGuides: optShowAlignGuidesEl.checked
        };
        editor.setGridOptions({
            gridSize: next.gridSize,
            snapToGrid: next.snapToGrid,
            showAlignGuides: next.showAlignGuides
        });
        if (window.chrome && chrome.storage && chrome.storage.sync) {
            chrome.storage.sync.set(next);
        }
    }

    if (window.chrome && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.get(OPT_DEFAULTS, function(opts) {
            syncOptionsUI(opts);
        });
        chrome.storage.onChanged.addListener(function(changes, area) {
            if (area !== 'sync') return;
            chrome.storage.sync.get(OPT_DEFAULTS, syncOptionsUI);
        });
    } else {
        syncOptionsUI(OPT_DEFAULTS);
    }

    [optAutoCopyEl, optOpenResultTabEl, optGridSizeEl, optSnapToGridEl, optShowAlignGuidesEl].forEach(function(el) {
        el.addEventListener('change', saveEditorOptions);
    });

    document.getElementById('zoom-out').addEventListener('click', function() { editor.adjustZoom(-0.2); });
    document.getElementById('zoom-in').addEventListener('click', function() { editor.adjustZoom(0.2); });
    zoomFitBtn.addEventListener('click', function() { editor.setZoomMode('fit'); });
    zoom100Btn.addEventListener('click', function() { editor.setZoomMode('custom', 1); });

    async function copyCropSelection() {
        if (!navigator.clipboard || !window.ClipboardItem) {
            flashCopyLabel('Clipboard unsupported', false);
            return;
        }
        try {
            var blob = await editor.exportCropBlob();
            await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blob })
            ]);
            editor.cancelCrop();
            flashCopyLabel('Copied!', true);
        } catch (err) {
            flashCopyLabel('Copy failed', false);
        }
    }

    async function cutCropSelection() {
        if (!navigator.clipboard || !window.ClipboardItem) {
            flashCopyLabel('Clipboard unsupported', false);
            return;
        }
        try {
            var blob = await editor.exportCropBlob();
            await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blob })
            ]);
            editor.deleteCropSelection();
            flashCopyLabel('Cut!', true);
        } catch (err) {
            flashCopyLabel('Cut failed', false);
        }
    }

    document.getElementById('crop-apply').addEventListener('click', function() { editor.applyCrop(); });
    document.getElementById('crop-delete').addEventListener('click', function() { editor.deleteCropSelection(); });
    document.getElementById('crop-cancel').addEventListener('click', function() { editor.cancelCrop(); });
    document.getElementById('crop-copy').addEventListener('click', copyCropSelection);
    document.getElementById('crop-cut').addEventListener('click', cutCropSelection);
    document.getElementById('crop-float').addEventListener('click', function() { editor.cutCropToElement(); });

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

    async function copySelectedElements() {
        if (!navigator.clipboard || !window.ClipboardItem) {
            flashCopyLabel('Clipboard unsupported', false);
            return;
        }
        try {
            var blob = await editor.exportSelectionBlob();
            await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blob })
            ]);
            flashCopyLabel('Selection copied!', true);
        } catch (err) {
            flashCopyLabel('Copy failed', false);
        }
    }

    async function downloadSelectedElements() {
        try {
            var blob = await editor.exportSelectionBlob();
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = filename.replace(/\.png$/i, '') + '-selection.png';
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
        } catch (err) {
            showError('Could not export selection PNG: ' + (err && err.message ? err.message : err));
        }
    }

    copyBtn.addEventListener('click', copyAnnotatedImage);
    downloadBtn.addEventListener('click', downloadAnnotatedImage);
    copySelBtn.addEventListener('click', copySelectedElements);
    downloadSelBtn.addEventListener('click', downloadSelectedElements);

    window.addEventListener('paste', function(e) {
        if (document.activeElement === textInput) return;
        var items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        for (var i = 0; i < items.length; i++) {
            if (items[i].type && items[i].type.indexOf('image/') === 0) {
                var blob = items[i].getAsFile();
                if (!blob) continue;
                var url = URL.createObjectURL(blob);
                var pastedImg = new Image();
                pastedImg.onload = function() {
                    editor.addImageOverlay(pastedImg);
                    URL.revokeObjectURL(url);
                };
                pastedImg.onerror = function() {
                    URL.revokeObjectURL(url);
                };
                pastedImg.src = url;
                e.preventDefault();
                break;
            }
        }
    });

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
        x: 'crop',
        f: 'bucket',
        e: 'eraser'
    };

    window.addEventListener('keydown', function(e) {
        if (document.activeElement === textInput) return;

        var key = e.key.toLowerCase();
        var mod = e.ctrlKey || e.metaKey;

        if (e.key === 'Escape' && optionsModal.style.display === 'flex') {
            toggleOptions(false);
            return;
        }
        if (e.key === 'Escape' && helpModal.style.display === 'flex') {
            toggleHelp(false);
            return;
        }
        if (e.key === 'Escape' && popover.style.display === 'flex') {
            closeToolOptions();
            return;
        }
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
            if (e.shiftKey && editor.selectedIndices.length > 0) copySelectedElements();
            else if (editor.cropRect) copyCropSelection();
            else copyAnnotatedImage();
            return;
        }
        if (mod && key === 'x') {
            if (editor.cropRect) {
                e.preventDefault();
                if (e.shiftKey) editor.cutCropToElement();
                else cutCropSelection();
            }
            return;
        }
        if (mod && key === 's') {
            e.preventDefault();
            if (e.shiftKey && editor.selectedIndices.length > 0) downloadSelectedElements();
            else downloadAnnotatedImage();
            return;
        }
        if (mod && key === 'g') {
            e.preventDefault();
            if (e.shiftKey) editor.ungroupSelected();
            else editor.groupSelected();
            return;
        }
        if (mod && key === 'd') {
            if (editor.selectedIndices.length > 0) {
                e.preventDefault();
                editor.duplicateSelected();
            }
            return;
        }
        if (!mod && !e.altKey && !e.shiftKey && (e.key === '[' || e.key === ']')) {
            if (editor.selectedIndices.length > 0) {
                e.preventDefault();
                if (e.key === '[') editor.reorderSelected('backward');
                else editor.reorderSelected('forward');
            }
            return;
        }
        if (!mod && !e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            if (editor.selectedIndices.length > 0) {
                e.preventDefault();
                var step = e.shiftKey ? 10 : 1;
                if (e.key === 'ArrowUp') editor.nudgeSelected(0, -step);
                else if (e.key === 'ArrowDown') editor.nudgeSelected(0, step);
                else if (e.key === 'ArrowLeft') editor.nudgeSelected(-step, 0);
                else editor.nudgeSelected(step, 0);
            }
            return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (editor.cropRect) {
                e.preventDefault();
                editor.deleteCropSelection();
            } else if (editor.selectedIndices.length > 0) {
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
        if (!mod && !e.altKey && e.key === '?') {
            e.preventDefault();
            toggleHelp();
            return;
        }
        if (!mod && !e.altKey && key === 'g') {
            e.preventDefault();
            closeToolOptions();
            toggleGrid();
            return;
        }
        if (!mod && !e.altKey && SHORTCUT_TOOLS[key]) {
            e.preventDefault();
            closeToolOptions();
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
            downloadSelBtn.style.display = 'inline-flex';
            if (navigator.clipboard && window.ClipboardItem) {
                copyBtn.style.display = 'inline-flex';
                copySelBtn.style.display = 'inline-flex';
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
