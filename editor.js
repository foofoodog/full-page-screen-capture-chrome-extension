(function(global) {
    'use strict';

    function AnnotationEditor(options) {
        this.baseCanvas = options.baseCanvas;
        this.baseCtx = this.baseCanvas ? this.baseCanvas.getContext('2d') : null;
        this.canvas = options.canvas;
        this.ctx = this.canvas.getContext('2d');
        this._renderPending = false;
        this.workspace = options.workspace;
        this.textOverlay = options.textOverlay;
        this.textInput = options.textInput;
        this.cropBar = options.cropBar;
        this.onStateChange = options.onStateChange || function() {};
        this.captureScale = options.captureScale || 1;
        this.captureDpr = options.captureDpr || (window.devicePixelRatio || 1);

        this.baseSource = null;
        this.annotations = [];
        this.undoStack = [];
        this.redoStack = [];

        this.tool = 'arrow';
        this.color = '#ff2d55';
        this.strokeSize = 4;
        this.fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
        this.fontSize = 24;
        this.textBg = false;
        this.dashed = false;
        this.fillMode = 'none';
        this.rulerUnit = 'in-mm';
        this.fillOnDelete = false;
        this.showGrid = false;
        this.gridSize = 20;
        this.snapToGrid = false;
        this.showAlignGuides = true;
        this.activeGuides = null;
        this.dragStartPt = null;
        this.dragStartAnn = null;
        this.dragStartBounds = null;
        this.stepCounter = 1;

        this.zoomMode = 'fit'; // 'fit' | 'custom'
        this.zoom = 1;

        this.isDrawing = false;
        this.draft = null;
        this.selectedIndices = [];
        this.nextGroupId = 1;
        this.marqueeRect = null;
        this.dragOffset = null;
        this.isDraggingSelection = false;
        this.resizeTarget = null;
        this.pendingTextPos = null;
        this.cropRect = null;
        this.cropTargetIndex = -1;
        this.cropDragMode = null;
        this.cropDragStart = null;
        this.spaceDown = false;
        this.isPanning = false;
        this.panStart = null;

        this._bindEvents();
    }

    AnnotationEditor.prototype.loadImage = function(img) {
        var base = document.createElement('canvas');
        base.width = img.naturalWidth || img.width;
        base.height = img.naturalHeight || img.height;
        base.getContext('2d').drawImage(img, 0, 0);

        this.baseSource = base;
        this.annotations = [];
        this.undoStack = [];
        this.redoStack = [];
        this.selectedIndices = [];
        this.marqueeRect = null;
        this.stepCounter = 1;
        this.cropRect = null;
        this.cropTargetIndex = -1;

        this.canvas.width = base.width;
        this.canvas.height = base.height;
        if (this.baseCanvas) {
            this.baseCanvas.width = base.width;
            this.baseCanvas.height = base.height;
        }
        this.workspace.style.display = 'inline-block';

        this.setZoomMode('fit');
        this._renderBase();
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.setTool = function(tool) {
        if (this.pendingTextPos) {
            this._commitText();
        }
        if (this.tool === 'crop' && tool !== 'crop') {
            this.cancelCrop();
        }

        var preselectCrop = null;
        var preselectTarget = -1;
        if (tool === 'crop' && this.selectedIndices.length === 1 && this.baseSource) {
            var idx = this.selectedIndices[0];
            var ann = this.annotations[idx];
            if (ann && ann.type === 'image') {
                preselectTarget = idx;
                preselectCrop = { x1: ann.x, y1: ann.y, x2: ann.x + ann.w, y2: ann.y + ann.h };
            } else if (ann) {
                var b = this._getBounds(ann);
                preselectCrop = {
                    x1: Math.max(0, b.x),
                    y1: Math.max(0, b.y),
                    x2: Math.min(this.baseSource.width, b.x + b.w),
                    y2: Math.min(this.baseSource.height, b.y + b.h)
                };
            }
        }

        this.tool = tool;
        this.selectedIndices = [];
        this.marqueeRect = null;
        this.canvas.className = 'tool-' + tool;
        this.canvas.style.cursor = '';

        if (preselectCrop) {
            this.cropTargetIndex = preselectTarget;
            this.cropRect = preselectCrop;
            this._showCropBar();
        }

        this.render();
        this._notify();
    };

    AnnotationEditor.prototype._applyToSelected = function(fn, filterFn) {
        var targets = [];
        for (var i = 0; i < this.selectedIndices.length; i++) {
            var idx = this.selectedIndices[i];
            var ann = this.annotations[idx];
            if (ann && (!filterFn || filterFn(ann))) {
                targets.push(ann);
            }
        }
        if (!targets.length) return false;
        this._pushUndo();
        for (var j = 0; j < targets.length; j++) {
            fn(targets[j]);
        }
        this.render();
        return true;
    };

    AnnotationEditor.prototype.setColor = function(color) {
        this.color = color;
        this._applyToSelected(function(ann) { ann.color = color; });
        if (this.pendingTextPos) {
            this.textInput.style.color = color;
        }
    };

    AnnotationEditor.prototype.setStrokeSize = function(size) {
        this.strokeSize = size;
        this._applyToSelected(function(ann) { ann.size = size; });
    };

    AnnotationEditor.prototype.setFontFamily = function(fontFamily) {
        this.fontFamily = fontFamily;
        this._applyToSelected(function(ann) { ann.fontFamily = fontFamily; }, function(ann) { return ann.type === 'text'; });
        if (this.pendingTextPos) {
            this.textInput.style.fontFamily = fontFamily;
        }
    };

    AnnotationEditor.prototype.setFontSize = function(fontSize) {
        this.fontSize = fontSize;
        this._applyToSelected(function(ann) { ann.fontSize = fontSize; }, function(ann) { return ann.type === 'text'; });
        if (this.pendingTextPos) {
            this.textInput.style.fontSize = Math.max(12, Math.round(fontSize * this.zoom)) + 'px';
        }
    };

    AnnotationEditor.prototype.setTextBg = function(textBg) {
        this.textBg = textBg;
        this._applyToSelected(function(ann) { ann.textBg = textBg; }, function(ann) { return ann.type === 'text'; });
        this._notify();
    };

    AnnotationEditor.prototype.setDashed = function(dashed) {
        this.dashed = dashed;
        this._applyToSelected(function(ann) { ann.dashed = dashed; });
        this._notify();
    };

    AnnotationEditor.prototype.setFillMode = function(fillMode) {
        this.fillMode = fillMode;
        this._applyToSelected(function(ann) { ann.fillMode = fillMode; });
        this._notify();
    };

    AnnotationEditor.prototype.setRulerUnit = function(unit) {
        this.rulerUnit = unit;
        this._applyToSelected(function(ann) { ann.unit = unit; }, function(ann) { return ann.type === 'ruler'; });
        this._notify();
    };

    AnnotationEditor.prototype.setFillOnDelete = function(fillOnDelete) {
        this.fillOnDelete = Boolean(fillOnDelete);
        this._notify();
    };

    AnnotationEditor.prototype.setGridOptions = function(opts) {
        if (typeof opts.showGrid === 'boolean') this.showGrid = opts.showGrid;
        if (typeof opts.gridSize === 'number') this.gridSize = Math.max(4, Math.min(200, opts.gridSize));
        if (typeof opts.snapToGrid === 'boolean') this.snapToGrid = opts.snapToGrid;
        if (typeof opts.showAlignGuides === 'boolean') this.showAlignGuides = opts.showAlignGuides;
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.addImageOverlay = function(img) {
        if (!this.baseSource) return;
        var w = img.naturalWidth || img.width;
        var h = img.naturalHeight || img.height;
        var maxW = this.baseSource.width * 0.8;
        if (w > maxW && maxW > 0) {
            var s = maxW / w;
            w = Math.round(w * s);
            h = Math.round(h * s);
        }

        var rect = this.canvas.getBoundingClientRect();
        var centerViewX = (window.innerWidth / 2 - rect.left) * (this.canvas.width / rect.width);
        var centerViewY = (window.innerHeight / 2 - rect.top) * (this.canvas.height / rect.height);
        var x = Math.max(0, Math.min(this.baseSource.width - w, Math.round(centerViewX - w / 2)));
        var y = Math.max(0, Math.min(this.baseSource.height - h, Math.round(centerViewY - h / 2)));

        this._pushUndo();
        this.annotations.push({
            type: 'image',
            x: x,
            y: y,
            w: w,
            h: h,
            size: 2,
            img: img
        });
        this.tool = 'select';
        this.selectedIndices = [this.annotations.length - 1];
        this.canvas.className = 'tool-select';
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.setZoomMode = function(mode, customZoom) {
        if (!this.baseSource) return;
        this.zoomMode = mode;
        if (mode === 'fit') {
            var maxWidth = Math.max(320, window.innerWidth - 48);
            this.zoom = Math.min(1, maxWidth / this.baseSource.width);
        } else if (typeof customZoom === 'number') {
            this.zoom = Math.max(0.15, Math.min(3, customZoom));
        }
        this._applyZoom();
        this._notify();
    };

    AnnotationEditor.prototype.adjustZoom = function(delta) {
        this.setZoomMode('custom', this.zoom + delta);
    };

    AnnotationEditor.prototype._applyZoom = function() {
        if (!this.baseSource) return;
        var displayW = Math.max(1, Math.round(this.baseSource.width * this.zoom));
        var displayH = Math.max(1, Math.round(this.baseSource.height * this.zoom));
        this.canvas.style.width = displayW + 'px';
        this.canvas.style.height = displayH + 'px';
        if (this.baseCanvas) {
            this.baseCanvas.style.width = displayW + 'px';
            this.baseCanvas.style.height = displayH + 'px';
        }
    };

    AnnotationEditor.prototype._renderBase = function() {
        if (!this.baseSource || !this.baseCanvas || !this.baseCtx) return;
        if (this.baseCanvas.width !== this.baseSource.width || this.baseCanvas.height !== this.baseSource.height) {
            this.baseCanvas.width = this.baseSource.width;
            this.baseCanvas.height = this.baseSource.height;
        }
        this.baseCtx.clearRect(0, 0, this.baseSource.width, this.baseSource.height);
        this.baseCtx.drawImage(this.baseSource, 0, 0);
    };

    AnnotationEditor.prototype._scheduleRender = function() {
        if (this._renderPending) return;
        var self = this;
        this._renderPending = true;
        window.requestAnimationFrame(function() {
            self._renderPending = false;
            self.render();
        });
    };

    AnnotationEditor.prototype._getImagePoint = function(e) {
        var rect = this.canvas.getBoundingClientRect();
        return {
            x: (e.clientX - rect.left) * (this.canvas.width / rect.width),
            y: (e.clientY - rect.top) * (this.canvas.height / rect.height)
        };
    };

    AnnotationEditor.prototype._cloneAnnotations = function(list) {
        return list.map(function(ann) {
            var copy = Object.assign({}, ann);
            if (ann.points) {
                copy.points = ann.points.map(function(p) {
                    return { x: p.x, y: p.y };
                });
            }
            return copy;
        });
    };

    AnnotationEditor.prototype._snapshot = function() {
        return {
            baseSource: this.baseSource,
            annotations: this._cloneAnnotations(this.annotations),
            stepCounter: this.stepCounter
        };
    };

    AnnotationEditor.prototype._pushUndo = function() {
        this.undoStack.push(this._snapshot());
        if (this.undoStack.length > 60) {
            this.undoStack.shift();
        }
        this.redoStack = [];
        this._notify();
    };

    AnnotationEditor.prototype.undo = function() {
        if (this.pendingTextPos) {
            this._cancelText();
            return;
        }
        if (!this.undoStack.length) return;
        this.redoStack.push(this._snapshot());
        var prev = this.undoStack.pop();
        this._restoreSnapshot(prev);
    };

    AnnotationEditor.prototype.redo = function() {
        if (!this.redoStack.length) return;
        this.undoStack.push(this._snapshot());
        var next = this.redoStack.pop();
        this._restoreSnapshot(next);
    };

    AnnotationEditor.prototype._restoreSnapshot = function(snap) {
        this.baseSource = snap.baseSource;
        this.annotations = snap.annotations;
        this.stepCounter = snap.stepCounter;
        this.selectedIndices = [];
        this.marqueeRect = null;
        this.cropRect = null;
        this.cropBar.style.display = 'none';
        if (this.canvas.width !== this.baseSource.width || this.canvas.height !== this.baseSource.height) {
            this.canvas.width = this.baseSource.width;
            this.canvas.height = this.baseSource.height;
            this.setZoomMode(this.zoomMode, this.zoom);
        }
        this._renderBase();
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.clearAll = function() {
        if (!this.annotations.length) return;
        this._pushUndo();
        this.annotations = [];
        this.selectedIndices = [];
        this.marqueeRect = null;
        this.stepCounter = 1;
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.deleteSelected = function() {
        if (!this.selectedIndices.length) return;
        this._pushUndo();
        var sorted = this.selectedIndices.slice().sort(function(a, b) { return b - a; });
        for (var i = 0; i < sorted.length; i++) {
            if (sorted[i] >= 0 && sorted[i] < this.annotations.length) {
                this.annotations.splice(sorted[i], 1);
            }
        }
        this.selectedIndices = [];
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype._canGroupSelection = function() {
        if (this.selectedIndices.length < 2) return false;
        var firstGid = null;
        for (var i = 0; i < this.selectedIndices.length; i++) {
            var a = this.annotations[this.selectedIndices[i]];
            if (!a || !a.groupId) return true;
            if (firstGid === null) firstGid = a.groupId;
            else if (a.groupId !== firstGid) return true;
        }
        return false;
    };

    AnnotationEditor.prototype.groupSelected = function() {
        if (!this._canGroupSelection()) return;
        this._pushUndo();
        var gid = 'g' + (this.nextGroupId++);
        for (var i = 0; i < this.selectedIndices.length; i++) {
            var ann = this.annotations[this.selectedIndices[i]];
            if (ann) ann.groupId = gid;
        }
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.ungroupSelected = function() {
        var hasGroup = false;
        for (var i = 0; i < this.selectedIndices.length; i++) {
            var ann = this.annotations[this.selectedIndices[i]];
            if (ann && ann.groupId) {
                hasGroup = true;
                break;
            }
        }
        if (!hasGroup) return;
        this._pushUndo();
        for (var j = 0; j < this.selectedIndices.length; j++) {
            var a = this.annotations[this.selectedIndices[j]];
            if (a) delete a.groupId;
        }
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.nudgeSelected = function(dx, dy) {
        if (!this.selectedIndices.length) return;
        this._pushUndo();
        for (var i = 0; i < this.selectedIndices.length; i++) {
            var ann = this.annotations[this.selectedIndices[i]];
            if (ann) this._moveAnnotation(ann, dx, dy);
        }
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.duplicateSelected = function(offsetX, offsetY) {
        if (!this.selectedIndices.length) return;
        var ox = typeof offsetX === 'number' ? offsetX : 20;
        var oy = typeof offsetY === 'number' ? offsetY : 20;
        this._pushUndo();

        var groupMap = {};
        var newIndices = [];
        for (var i = 0; i < this.selectedIndices.length; i++) {
            var orig = this.annotations[this.selectedIndices[i]];
            if (!orig) continue;
            var clone = this._cloneAnnotations([orig])[0];
            if (clone.groupId) {
                if (!groupMap[clone.groupId]) {
                    groupMap[clone.groupId] = 'g' + (this.nextGroupId++);
                }
                clone.groupId = groupMap[clone.groupId];
            }
            this._moveAnnotation(clone, ox, oy);
            this.annotations.push(clone);
            newIndices.push(this.annotations.length - 1);
        }

        this.selectedIndices = newIndices;
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.reorderSelected = function(direction) {
        if (!this.selectedIndices.length || this.annotations.length < 2) return;
        var selSet = {};
        for (var i = 0; i < this.selectedIndices.length; i++) {
            selSet[this.selectedIndices[i]] = true;
        }

        var nextList = this.annotations.slice();
        var moved = false;

        if (direction === 'front') {
            var restFront = [];
            var pickedFront = [];
            for (var fi = 0; fi < nextList.length; fi++) {
                if (selSet[fi]) pickedFront.push(nextList[fi]);
                else restFront.push(nextList[fi]);
            }
            nextList = restFront.concat(pickedFront);
            moved = true;
        } else if (direction === 'back') {
            var restBack = [];
            var pickedBack = [];
            for (var bi = 0; bi < nextList.length; bi++) {
                if (selSet[bi]) pickedBack.push(nextList[bi]);
                else restBack.push(nextList[bi]);
            }
            nextList = pickedBack.concat(restBack);
            moved = true;
        } else if (direction === 'forward') {
            for (var u = nextList.length - 2; u >= 0; u--) {
                if (selSet[u] && !selSet[u + 1]) {
                    var tmpF = nextList[u];
                    nextList[u] = nextList[u + 1];
                    nextList[u + 1] = tmpF;
                    delete selSet[u];
                    selSet[u + 1] = true;
                    moved = true;
                }
            }
        } else if (direction === 'backward') {
            for (var d = 1; d < nextList.length; d++) {
                if (selSet[d] && !selSet[d - 1]) {
                    var tmpB = nextList[d];
                    nextList[d] = nextList[d - 1];
                    nextList[d - 1] = tmpB;
                    delete selSet[d];
                    selSet[d - 1] = true;
                    moved = true;
                }
            }
        }

        if (!moved) return;
        this._pushUndo();
        var pickedRefs = [];
        for (var r = 0; r < this.selectedIndices.length; r++) {
            pickedRefs.push(this.annotations[this.selectedIndices[r]]);
        }
        this.annotations = nextList;
        var updatedIndices = [];
        for (var ni = 0; ni < this.annotations.length; ni++) {
            if (pickedRefs.indexOf(this.annotations[ni]) !== -1) {
                updatedIndices.push(ni);
            }
        }
        this.selectedIndices = updatedIndices;
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype._expandGroup = function(indices) {
        var set = {};
        var gids = {};
        for (var i = 0; i < indices.length; i++) {
            var idx = indices[i];
            if (idx >= 0 && idx < this.annotations.length) {
                set[idx] = true;
                if (this.annotations[idx].groupId) {
                    gids[this.annotations[idx].groupId] = true;
                }
            }
        }
        for (var j = 0; j < this.annotations.length; j++) {
            if (this.annotations[j].groupId && gids[this.annotations[j].groupId]) {
                set[j] = true;
            }
        }
        return Object.keys(set).map(Number).sort(function(a, b) { return a - b; });
    };

    AnnotationEditor.prototype._getSelectionBounds = function() {
        if (!this.selectedIndices.length) return null;
        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (var i = 0; i < this.selectedIndices.length; i++) {
            var ann = this.annotations[this.selectedIndices[i]];
            if (!ann) continue;
            var b = this._getBounds(ann);
            if (b.x < minX) minX = b.x;
            if (b.y < minY) minY = b.y;
            if (b.x + b.w > maxX) maxX = b.x + b.w;
            if (b.y + b.h > maxY) maxY = b.y + b.h;
        }
        if (minX === Infinity) return null;
        return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    };

    AnnotationEditor.prototype._bindEvents = function() {
        var self = this;

        window.addEventListener('resize', function() {
            if (self.zoomMode === 'fit') {
                self.setZoomMode('fit');
            }
        });

        window.addEventListener('keydown', function(e) {
            if ((e.key === 'Control' || e.key === 'Meta') && document.activeElement !== self.textInput && !e.repeat) {
                self.canvas.classList.add('pan-ready');
            }
        });

        window.addEventListener('keyup', function(e) {
            if (e.key === 'Control' || e.key === 'Meta') {
                self.isPanning = false;
                self.panStart = null;
                self.canvas.classList.remove('pan-ready');
                self.canvas.classList.remove('panning');
            }
        });

        window.addEventListener('blur', function() {
            self.isPanning = false;
            self.panStart = null;
            self.canvas.classList.remove('pan-ready');
            self.canvas.classList.remove('panning');
        });

        window.addEventListener('wheel', function(e) {
            if (!(e.ctrlKey || e.metaKey) || !self.baseSource) return;
            e.preventDefault();
            var prevZoom = self.zoom;
            var rect = self.canvas.getBoundingClientRect();
            var imgX = (e.clientX - rect.left) / prevZoom;
            var imgY = (e.clientY - rect.top) / prevZoom;

            var step = e.deltaY < 0 ? 0.12 : -0.12;
            self.setZoomMode('custom', prevZoom + step);

            var newRect = self.canvas.getBoundingClientRect();
            var targetClientX = newRect.left + imgX * self.zoom;
            var targetClientY = newRect.top + imgY * self.zoom;
            window.scrollBy(targetClientX - e.clientX, targetClientY - e.clientY);
        }, { passive: false });

        this.canvas.addEventListener('mousedown', function(e) {
            if (e.button !== 0 || !self.baseSource) return;
            e.preventDefault();
            if (e.ctrlKey || e.metaKey) {
                self.isPanning = true;
                self.panStart = {
                    x: e.clientX,
                    y: e.clientY,
                    sx: window.scrollX,
                    sy: window.scrollY
                };
                self.canvas.classList.add('panning');
                return;
            }
            self._onMouseDown(e);
        });

        window.addEventListener('mousemove', function(e) {
            if (self.isPanning && self.panStart) {
                window.scrollTo(
                    self.panStart.sx - (e.clientX - self.panStart.x),
                    self.panStart.sy - (e.clientY - self.panStart.y)
                );
                return;
            }
            if (!self.isDrawing && !self.isDraggingSelection) {
                if (self.tool === 'crop' && self.cropRect && self.baseSource && !self.spaceDown) {
                    var hit = self._hitTestCrop(self._getImagePoint(e));
                    self.canvas.style.cursor = hit ? hit.cursor : '';
                } else if (self.tool === 'select' && self.selectedIndices.length === 1 && self.baseSource && !(e.ctrlKey || e.metaKey)) {
                    var elHit = self._hitTestElementHandle(self._getImagePoint(e));
                    self.canvas.style.cursor = elHit ? elHit.cursor : '';
                } else if (self.canvas.style.cursor) {
                    self.canvas.style.cursor = '';
                }
                return;
            }
            self._onMouseMove(e);
        });

        window.addEventListener('mouseup', function(e) {
            if (self.isPanning) {
                self.isPanning = false;
                self.panStart = null;
                self.canvas.classList.remove('panning');
                return;
            }
            if (!self.isDrawing && !self.isDraggingSelection) return;
            self._onMouseUp(e);
        });

        this.textInput.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                self._cancelText();
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
                e.preventDefault();
                self._commitText();
            }
        });

        this.textInput.addEventListener('blur', function() {
            if (self.pendingTextPos) {
                self._commitText();
            }
        });
    };

    AnnotationEditor.prototype._onMouseDown = function(e) {
        if (this.pendingTextPos) {
            this._commitText();
            return;
        }

        var pt = this._getImagePoint(e);

        if (this.tool === 'select') {
            if (this.selectedIndices.length === 1) {
                var handleHit = this._hitTestElementHandle(pt);
                if (handleHit) {
                    var tIdx = this.selectedIndices[0];
                    var tAnn = this.annotations[tIdx];
                    this._pushUndo();
                    this.isDraggingSelection = true;
                    this.resizeTarget = {
                        index: tIdx,
                        mode: handleHit.id,
                        orig: this._cloneAnnotations([tAnn])[0]
                    };
                    this.render();
                    this._notify();
                    return;
                }
            }

            var hit = this._hitTest(pt.x, pt.y);
            var additive = e.shiftKey;
            if (hit >= 0) {
                var hitGroup = this._expandGroup([hit]);
                if (additive) {
                    var alreadySelected = this.selectedIndices.indexOf(hit) !== -1;
                    if (alreadySelected) {
                        this.selectedIndices = this.selectedIndices.filter(function(idx) {
                            return hitGroup.indexOf(idx) === -1;
                        });
                    } else {
                        this.selectedIndices = this._expandGroup(this.selectedIndices.concat(hitGroup));
                    }
                    this.render();
                    this._notify();
                    return;
                }
                if (this.selectedIndices.indexOf(hit) === -1) {
                    this.selectedIndices = hitGroup;
                }
                if (e.altKey) {
                    this.duplicateSelected(0, 0);
                } else {
                    this._pushUndo();
                }
                this.isDraggingSelection = true;
                this.dragOffset = { x: pt.x, y: pt.y };
                this.dragStartPt = { x: pt.x, y: pt.y };
                this.dragStartMap = {};
                for (var si = 0; si < this.selectedIndices.length; si++) {
                    var sIdx = this.selectedIndices[si];
                    if (this.annotations[sIdx]) {
                        this.dragStartMap[sIdx] = this._cloneAnnotations([this.annotations[sIdx]])[0];
                    }
                }
                this.dragStartBounds = this._getSelectionBounds();
                this.activeGuides = null;
            } else {
                if (!additive) {
                    this.selectedIndices = [];
                }
                this.marqueeRect = {
                    x1: pt.x,
                    y1: pt.y,
                    x2: pt.x,
                    y2: pt.y,
                    additive: additive,
                    baseSelection: this.selectedIndices.slice()
                };
                this.isDraggingSelection = true;
            }
            this.render();
            this._notify();
            return;
        }

        if (this.tool === 'text') {
            this._openTextInput(pt);
            return;
        }

        if (this.tool === 'step') {
            this._pushUndo();
            this.annotations.push({
                type: 'step',
                x: pt.x,
                y: pt.y,
                number: this.stepCounter++,
                color: this.color,
                size: this.strokeSize
            });
            this.render();
            this._notify();
            return;
        }

        if (this.tool === 'bucket') {
            this.bucketFill(pt.x, pt.y);
            return;
        }

        this.isDrawing = true;

        if (this.tool === 'eraser') {
            this._pushUndo();
            var erasedBase = document.createElement('canvas');
            erasedBase.width = this.baseSource.width;
            erasedBase.height = this.baseSource.height;
            var ectx = erasedBase.getContext('2d');
            ectx.drawImage(this.baseSource, 0, 0);
            ectx.strokeStyle = this.color;
            ectx.fillStyle = this.color;
            ectx.lineCap = 'round';
            ectx.lineJoin = 'round';
            ectx.lineWidth = Math.max(4, this.strokeSize * 2.5);
            ectx.beginPath();
            ectx.arc(pt.x, pt.y, ectx.lineWidth / 2, 0, Math.PI * 2);
            ectx.fill();

            this.baseSource = erasedBase;
            this.eraserCtx = ectx;
            this.eraserPrev = pt;
            this._renderBase();
            return;
        }

        if (this.tool === 'crop') {
            var cropHit = this.cropRect ? this._hitTestCrop(pt) : null;
            if (cropHit) {
                var normCr = this._normalizeRect(this.cropRect);
                this.cropRect = {
                    x1: normCr.x,
                    y1: normCr.y,
                    x2: normCr.x + normCr.w,
                    y2: normCr.y + normCr.h
                };
                this.cropDragMode = cropHit.mode;
                this.cropDragStart = {
                    pt: pt,
                    rect: Object.assign({}, this.cropRect)
                };
            } else {
                this.cropTargetIndex = -1;
                this.cropDragMode = 'new';
                this.cropDragStart = null;
                this.cropRect = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
                this.cropBar.style.display = 'none';
            }
            this.render();
            return;
        }

        if (this.tool === 'pencil' || this.tool === 'marker') {
            this.draft = {
                type: this.tool,
                color: this.color,
                size: this.strokeSize,
                points: [{ x: pt.x, y: pt.y }]
            };
        } else {
            this.draft = {
                type: this.tool,
                color: this.color,
                size: this.strokeSize,
                dashed: this.dashed,
                fillMode: this.fillMode,
                unit: this.rulerUnit,
                x1: pt.x,
                y1: pt.y,
                x2: pt.x,
                y2: pt.y
            };
        }
        this.render();
    };

    AnnotationEditor.prototype._onMouseMove = function(e) {
        var pt = this._getImagePoint(e);

        if (this.isDraggingSelection && this.resizeTarget) {
            var rt = this.resizeTarget;
            var orig = rt.orig;
            var resized = this._cloneAnnotations([orig])[0];
            var m = rt.mode;

            var gs = this.gridSize >= 2 ? this.gridSize : 20;

            if (orig.type === 'line' || orig.type === 'arrow' || orig.type === 'ruler') {
                var anchorX = m === 'p1' ? orig.x2 : orig.x1;
                var anchorY = m === 'p1' ? orig.y2 : orig.y1;
                var nx = pt.x;
                var ny = pt.y;
                if (e.shiftKey) {
                    var ang = Math.round(Math.atan2(ny - anchorY, nx - anchorX) / (Math.PI / 4)) * (Math.PI / 4);
                    var rlen = Math.hypot(nx - anchorX, ny - anchorY);
                    if (e.altKey) {
                        rlen = Math.max(gs, Math.round(rlen / gs) * gs);
                    }
                    nx = anchorX + Math.cos(ang) * rlen;
                    ny = anchorY + Math.sin(ang) * rlen;
                } else if (e.altKey) {
                    nx = Math.round(nx / gs) * gs;
                    ny = Math.round(ny / gs) * gs;
                }
                if (m === 'p1') { resized.x1 = nx; resized.y1 = ny; }
                else { resized.x2 = nx; resized.y2 = ny; }
            } else {
                var baseRect = orig.type === 'image'
                    ? { x: orig.x, y: orig.y, w: orig.w, h: orig.h }
                    : this._normalizeRect(orig);
                var x1 = baseRect.x, y1 = baseRect.y;
                var x2 = baseRect.x + baseRect.w, y2 = baseRect.y + baseRect.h;

                if (m.indexOf('w') !== -1) x1 = Math.min(x2 - 4, pt.x);
                if (m.indexOf('e') !== -1) x2 = Math.max(x1 + 4, pt.x);
                if (m.indexOf('n') !== -1) y1 = Math.min(y2 - 4, pt.y);
                if (m.indexOf('s') !== -1) y2 = Math.max(y1 + 4, pt.y);

                var nw = x2 - x1;
                var nh = y2 - y1;

                if (e.altKey) {
                    if (m.indexOf('w') !== -1 || m.indexOf('e') !== -1) {
                        nw = Math.max(gs, Math.round(nw / gs) * gs);
                    }
                    if (m.indexOf('n') !== -1 || m.indexOf('s') !== -1) {
                        nh = Math.max(gs, Math.round(nh / gs) * gs);
                    }
                }

                if (e.shiftKey && baseRect.w > 0 && baseRect.h > 0) {
                    var ratio = baseRect.w / baseRect.h;
                    if (m === 'n' || m === 's') {
                        nw = nh * ratio;
                    } else if (m === 'e' || m === 'w') {
                        nh = nw / ratio;
                    } else {
                        if (nw / nh > ratio) nh = nw / ratio;
                        else nw = nh * ratio;
                    }
                }

                if (m.indexOf('w') !== -1) x1 = x2 - nw;
                else x2 = x1 + nw;
                if (m.indexOf('n') !== -1) y1 = y2 - nh;
                else y2 = y1 + nh;

                if (orig.type === 'image') {
                    resized.x = x1; resized.y = y1; resized.w = nw; resized.h = nh;
                } else {
                    resized.x1 = x1; resized.y1 = y1; resized.x2 = x2; resized.y2 = y2;
                }
            }

            this.annotations[rt.index] = resized;
            this._scheduleRender();
            return;
        }

        if (this.isDraggingSelection && this.marqueeRect) {
            this.marqueeRect.x2 = pt.x;
            this.marqueeRect.y2 = pt.y;
            var mr = this._normalizeRect(this.marqueeRect);
            var hits = [];
            for (var mi = 0; mi < this.annotations.length; mi++) {
                var mb = this._getBounds(this.annotations[mi]);
                if (mr.x < mb.x + mb.w && mr.x + mr.w > mb.x && mr.y < mb.y + mb.h && mr.y + mr.h > mb.y) {
                    hits.push(mi);
                }
            }
            var combined = this.marqueeRect.additive ? this.marqueeRect.baseSelection.concat(hits) : hits;
            this.selectedIndices = this._expandGroup(combined);
            this._scheduleRender();
            return;
        }

        if (this.isDraggingSelection && this.selectedIndices.length && this.dragStartMap && this.dragStartBounds) {
            var rawDx = pt.x - this.dragStartPt.x;
            var rawDy = pt.y - this.dragStartPt.y;
            var sb = this.dragStartBounds;
            var targetX = sb.x + rawDx;
            var targetY = sb.y + rawDy;

            if (this.snapToGrid && this.gridSize >= 2) {
                targetX = Math.round(targetX / this.gridSize) * this.gridSize;
                targetY = Math.round(targetY / this.gridSize) * this.gridSize;
            }

            var guidesX = [];
            var guidesY = [];
            if (this.showAlignGuides) {
                var tol = 6 / (this.zoom || 1);
                var myX = [targetX, targetX + sb.w / 2, targetX + sb.w];
                var myY = [targetY, targetY + sb.h / 2, targetY + sb.h];
                var bestDx = null;
                var bestDy = null;

                for (var ai = 0; ai < this.annotations.length; ai++) {
                    if (this.selectedIndices.indexOf(ai) !== -1) continue;
                    var ob = this._getBounds(this.annotations[ai]);
                    var obX = [ob.x, ob.x + ob.w / 2, ob.x + ob.w];
                    var obY = [ob.y, ob.y + ob.h / 2, ob.y + ob.h];

                    for (var mx = 0; mx < 3; mx++) {
                        for (var ox = 0; ox < 3; ox++) {
                            var diffX = obX[ox] - myX[mx];
                            if (Math.abs(diffX) <= tol) {
                                if (bestDx === null || Math.abs(diffX) < Math.abs(bestDx)) {
                                    bestDx = diffX;
                                }
                                if (guidesX.indexOf(obX[ox]) === -1) guidesX.push(obX[ox]);
                            }
                        }
                    }
                    for (var my = 0; my < 3; my++) {
                        for (var oy = 0; oy < 3; oy++) {
                            var diffY = obY[oy] - myY[my];
                            if (Math.abs(diffY) <= tol) {
                                if (bestDy === null || Math.abs(diffY) < Math.abs(bestDy)) {
                                    bestDy = diffY;
                                }
                                if (guidesY.indexOf(obY[oy]) === -1) guidesY.push(obY[oy]);
                            }
                        }
                    }
                }

                if (!this.snapToGrid) {
                    if (bestDx !== null) targetX += bestDx;
                    if (bestDy !== null) targetY += bestDy;
                }
            }

            this.activeGuides = (guidesX.length || guidesY.length) ? { x: guidesX, y: guidesY } : null;
            var moveDx = targetX - sb.x;
            var moveDy = targetY - sb.y;
            for (var ki = 0; ki < this.selectedIndices.length; ki++) {
                var kIdx = this.selectedIndices[ki];
                if (this.dragStartMap[kIdx]) {
                    var moved = this._cloneAnnotations([this.dragStartMap[kIdx]])[0];
                    this._moveAnnotation(moved, moveDx, moveDy);
                    this.annotations[kIdx] = moved;
                }
            }
            this._scheduleRender();
            return;
        }

        if (!this.isDrawing) return;

        if (this.tool === 'eraser' && this.eraserCtx && this.eraserPrev) {
            this.eraserCtx.beginPath();
            this.eraserCtx.moveTo(this.eraserPrev.x, this.eraserPrev.y);
            this.eraserCtx.lineTo(pt.x, pt.y);
            this.eraserCtx.stroke();
            this.eraserPrev = pt;
            this._renderBase();
            return;
        }

        if (this.tool === 'crop' && this.cropRect) {
            var minX = 0, minY = 0;
            var maxX = this.baseSource.width, maxY = this.baseSource.height;
            if (this.cropTargetIndex >= 0 && this.annotations[this.cropTargetIndex] && this.annotations[this.cropTargetIndex].type === 'image') {
                var ta = this.annotations[this.cropTargetIndex];
                minX = ta.x;
                minY = ta.y;
                maxX = ta.x + ta.w;
                maxY = ta.y + ta.h;
            }
            var cx = Math.max(minX, Math.min(maxX, pt.x));
            var cy = Math.max(minY, Math.min(maxY, pt.y));
            var mode = this.cropDragMode || 'new';
            if (mode === 'new') {
                this.cropRect.x2 = cx;
                this.cropRect.y2 = cy;
            } else if (mode === 'move' && this.cropDragStart) {
                var sr = this.cropDragStart.rect;
                var rw = sr.x2 - sr.x1;
                var rh = sr.y2 - sr.y1;
                var dx = pt.x - this.cropDragStart.pt.x;
                var dy = pt.y - this.cropDragStart.pt.y;
                var nx1 = Math.max(0, Math.min(this.baseSource.width - rw, sr.x1 + dx));
                var ny1 = Math.max(0, Math.min(this.baseSource.height - rh, sr.y1 + dy));
                this.cropRect.x1 = nx1;
                this.cropRect.y1 = ny1;
                this.cropRect.x2 = nx1 + rw;
                this.cropRect.y2 = ny1 + rh;
            } else {
                if (mode.indexOf('w') !== -1) this.cropRect.x1 = cx;
                if (mode.indexOf('e') !== -1) this.cropRect.x2 = cx;
                if (mode.indexOf('n') !== -1) this.cropRect.y1 = cy;
                if (mode.indexOf('s') !== -1) this.cropRect.y2 = cy;
            }
            this.render();
            return;
        }

        if (!this.draft) return;

        if (this.draft.type === 'pencil' || this.draft.type === 'marker') {
            if (e.shiftKey) {
                var start = this.draft.points[0];
                var mdx = pt.x - start.x;
                var mdy = pt.y - start.y;
                var end = Math.abs(mdx) >= Math.abs(mdy)
                    ? { x: pt.x, y: start.y }
                    : { x: start.x, y: pt.y };
                this.draft.points = [start, end];
            } else {
                this.draft.points.push({ x: pt.x, y: pt.y });
            }
        } else {
            var x2 = pt.x;
            var y2 = pt.y;
            if (e.shiftKey) {
                var sdx = x2 - this.draft.x1;
                var sdy = y2 - this.draft.y1;
                if (this.draft.type === 'line' || this.draft.type === 'arrow' || this.draft.type === 'ruler') {
                    var angle = Math.round(Math.atan2(sdy, sdx) / (Math.PI / 4)) * (Math.PI / 4);
                    var len = Math.hypot(sdx, sdy);
                    x2 = this.draft.x1 + Math.cos(angle) * len;
                    y2 = this.draft.y1 + Math.sin(angle) * len;
                } else if (this.draft.type === 'rect' || this.draft.type === 'ellipse') {
                    var side = Math.max(Math.abs(sdx), Math.abs(sdy));
                    x2 = this.draft.x1 + (sdx >= 0 ? side : -side);
                    y2 = this.draft.y1 + (sdy >= 0 ? side : -side);
                }
            }
            this.draft.x2 = x2;
            this.draft.y2 = y2;
        }
        this._scheduleRender();
    };

    AnnotationEditor.prototype._onMouseUp = function() {
        if (this.isDraggingSelection) {
            this.isDraggingSelection = false;
            this.resizeTarget = null;
            this.marqueeRect = null;
            this.dragOffset = null;
            this.dragStartPt = null;
            this.dragStartMap = null;
            this.dragStartBounds = null;
            this.activeGuides = null;
            this.render();
            this._notify();
            return;
        }

        if (!this.isDrawing) return;
        this.isDrawing = false;

        if (this.tool === 'eraser') {
            this.eraserCtx = null;
            this.eraserPrev = null;
            this._notify();
            return;
        }

        if (this.tool === 'crop') {
            if (this.cropRect) {
                var norm = this._normalizeRect(this.cropRect);
                if (norm.w >= 10 && norm.h >= 10) {
                    this._showCropBar();
                } else {
                    this.cropRect = null;
                }
            }
            this.render();
            return;
        }

        if (!this.draft) return;

        var valid = true;
        if (this.draft.type === 'pencil' || this.draft.type === 'marker') {
            valid = this.draft.points.length >= 2;
        } else {
            valid = Math.hypot(this.draft.x2 - this.draft.x1, this.draft.y2 - this.draft.y1) >= 4;
        }

        if (valid) {
            this._pushUndo();
            this.annotations.push(this.draft);
        }
        this.draft = null;
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype._openTextInput = function(pt) {
        var self = this;
        this.pendingTextPos = pt;
        var displayFontSize = Math.max(12, Math.round(this.fontSize * this.zoom));

        var left = Math.min(Math.round(pt.x * this.zoom), Math.max(0, this.canvas.clientWidth - 160));
        var top = Math.min(Math.round(pt.y * this.zoom), Math.max(0, this.canvas.clientHeight - 40));

        this.textOverlay.style.left = left + 'px';
        this.textOverlay.style.top = top + 'px';
        this.textOverlay.style.display = 'block';

        this.textInput.value = '';
        this.textInput.style.color = this.color;
        this.textInput.style.fontSize = displayFontSize + 'px';
        this.textInput.style.fontFamily = this.fontFamily;
        window.requestAnimationFrame(function() {
            if (self.pendingTextPos) {
                self.textInput.focus();
            }
        });
    };

    AnnotationEditor.prototype._commitText = function() {
        if (!this.pendingTextPos) return;
        var text = this.textInput.value.trim();
        var pt = this.pendingTextPos;
        this.pendingTextPos = null;
        this.textOverlay.style.display = 'none';

        if (text) {
            this._pushUndo();
            this.annotations.push({
                type: 'text',
                x: pt.x,
                y: pt.y,
                text: text,
                color: this.color,
                size: this.strokeSize,
                fontSize: this.fontSize,
                fontFamily: this.fontFamily,
                textBg: this.textBg
            });
            this.render();
            this._notify();
        }
    };

    AnnotationEditor.prototype._cancelText = function() {
        this.pendingTextPos = null;
        this.textOverlay.style.display = 'none';
    };

    AnnotationEditor.prototype.applyCrop = function() {
        if (!this.cropRect || !this.baseSource) return;
        var r = this._normalizeRect(this.cropRect);

        if (this.cropTargetIndex >= 0 && this.annotations[this.cropTargetIndex] && this.annotations[this.cropTargetIndex].type === 'image') {
            var targetIdx = this.cropTargetIndex;
            var target = this.annotations[targetIdx];
            var tx = Math.max(target.x, r.x);
            var ty = Math.max(target.y, r.y);
            var tw = Math.min(target.x + target.w, r.x + r.w) - tx;
            var th = Math.min(target.y + target.h, r.y + r.h) - ty;
            if (tw < 4 || th < 4) {
                this.cancelCrop();
                return;
            }

            this._pushUndo();
            var srcW = target.img.naturalWidth || target.img.width;
            var srcH = target.img.naturalHeight || target.img.height;
            var sx = ((tx - target.x) / target.w) * srcW;
            var sy = ((ty - target.y) / target.h) * srcH;
            var sw = (tw / target.w) * srcW;
            var sh = (th / target.h) * srcH;

            var croppedEl = document.createElement('canvas');
            croppedEl.width = Math.max(1, Math.round(sw));
            croppedEl.height = Math.max(1, Math.round(sh));
            croppedEl.getContext('2d').drawImage(target.img, sx, sy, sw, sh, 0, 0, croppedEl.width, croppedEl.height);

            target.img = croppedEl;
            target.x = tx;
            target.y = ty;
            target.w = tw;
            target.h = th;

            this.cropRect = null;
            this.cropTargetIndex = -1;
            this.cropBar.style.display = 'none';
            this.tool = 'select';
            this.selectedIndices = [targetIdx];
            this.canvas.className = 'tool-select';
            this.canvas.style.cursor = '';
            this.render();
            this._notify();
            return;
        }

        var x = Math.max(0, Math.round(r.x));
        var y = Math.max(0, Math.round(r.y));
        var w = Math.min(this.baseSource.width - x, Math.round(r.w));
        var h = Math.min(this.baseSource.height - y, Math.round(r.h));
        if (w < 10 || h < 10) {
            this.cancelCrop();
            return;
        }

        this._pushUndo();

        var croppedBase = document.createElement('canvas');
        croppedBase.width = w;
        croppedBase.height = h;
        croppedBase.getContext('2d').drawImage(this.baseSource, x, y, w, h, 0, 0, w, h);

        this.baseSource = croppedBase;
        for (var i = 0; i < this.annotations.length; i++) {
            this._moveAnnotation(this.annotations[i], -x, -y);
        }

        this.cropRect = null;
        this.cropBar.style.display = 'none';
        this.canvas.width = w;
        this.canvas.height = h;
        this.setZoomMode(this.zoomMode, this.zoom);
        this._renderBase();
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype._showCropBar = function() {
        var isEl = this.cropTargetIndex >= 0;
        this.cropBar.classList.toggle('element-crop', isEl);
        var labelEl = this.cropBar.querySelector('#crop-bar-label');
        if (labelEl) {
            labelEl.textContent = isEl ? 'Element:' : 'Selection:';
        }
        this.cropBar.style.display = 'flex';
    };

    AnnotationEditor.prototype.cancelCrop = function() {
        this.cropRect = null;
        this.cropTargetIndex = -1;
        this.cropBar.style.display = 'none';
        this.canvas.style.cursor = '';
        this.render();
    };

    AnnotationEditor.prototype.deleteCropSelection = function() {
        if (!this.cropRect || !this.baseSource) return;
        var r = this._normalizeRect(this.cropRect);
        var x = Math.max(0, Math.round(r.x));
        var y = Math.max(0, Math.round(r.y));
        var w = Math.min(this.baseSource.width - x, Math.round(r.w));
        var h = Math.min(this.baseSource.height - y, Math.round(r.h));
        if (w < 2 || h < 2) {
            this.cancelCrop();
            return;
        }

        this._pushUndo();

        var clearedBase = document.createElement('canvas');
        clearedBase.width = this.baseSource.width;
        clearedBase.height = this.baseSource.height;
        var bctx = clearedBase.getContext('2d');
        bctx.drawImage(this.baseSource, 0, 0);
        if (this.fillOnDelete) {
            bctx.fillStyle = this.color;
            bctx.fillRect(x, y, w, h);
        } else {
            bctx.clearRect(x, y, w, h);
        }

        this.baseSource = clearedBase;
        this.cropRect = null;
        this.cropBar.style.display = 'none';
        this._renderBase();
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.cutCropToElement = function() {
        if (!this.cropRect || !this.baseSource) return;
        if (this.cropTargetIndex >= 0 && this.annotations[this.cropTargetIndex] && this.annotations[this.cropTargetIndex].type === 'image') {
            this.applyCrop();
            return;
        }
        var r = this._normalizeRect(this.cropRect);
        var x = Math.max(0, Math.round(r.x));
        var y = Math.max(0, Math.round(r.y));
        var w = Math.min(this.baseSource.width - x, Math.round(r.w));
        var h = Math.min(this.baseSource.height - y, Math.round(r.h));
        if (w < 2 || h < 2) {
            this.cancelCrop();
            return;
        }

        this._pushUndo();

        var cutCanvas = document.createElement('canvas');
        cutCanvas.width = w;
        cutCanvas.height = h;
        cutCanvas.getContext('2d').drawImage(this.baseSource, x, y, w, h, 0, 0, w, h);

        var clearedBase = document.createElement('canvas');
        clearedBase.width = this.baseSource.width;
        clearedBase.height = this.baseSource.height;
        var bctx = clearedBase.getContext('2d');
        bctx.drawImage(this.baseSource, 0, 0);
        if (this.fillOnDelete) {
            bctx.fillStyle = this.color;
            bctx.fillRect(x, y, w, h);
        } else {
            bctx.clearRect(x, y, w, h);
        }

        this.baseSource = clearedBase;
        this.annotations.push({
            type: 'image',
            x: x,
            y: y,
            w: w,
            h: h,
            size: 2,
            img: cutCanvas
        });

        this.cropRect = null;
        this.cropTargetIndex = -1;
        this.cropBar.style.display = 'none';
        this.tool = 'select';
        this.selectedIndices = [this.annotations.length - 1];
        this.canvas.className = 'tool-select';
        this.canvas.style.cursor = '';
        this._renderBase();
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype.bucketFill = function(startX, startY) {
        if (!this.baseSource) return;
        var w = this.baseSource.width;
        var h = this.baseSource.height;
        var sx = Math.max(0, Math.min(w - 1, Math.round(startX)));
        var sy = Math.max(0, Math.min(h - 1, Math.round(startY)));

        var hex = (this.color || '#000000').replace('#', '');
        if (hex.length === 3) {
            hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        }
        var fillR = parseInt(hex.slice(0, 2), 16) || 0;
        var fillG = parseInt(hex.slice(2, 4), 16) || 0;
        var fillB = parseInt(hex.slice(4, 6), 16) || 0;
        var fillA = 255;

        var filledBase = document.createElement('canvas');
        filledBase.width = w;
        filledBase.height = h;
        var fctx = filledBase.getContext('2d');
        fctx.drawImage(this.baseSource, 0, 0);

        var imgData = fctx.getImageData(0, 0, w, h);
        var data = imgData.data;
        var startIdx = (sy * w + sx) * 4;
        var sr = data[startIdx];
        var sg = data[startIdx + 1];
        var sb = data[startIdx + 2];
        var sa = data[startIdx + 3];

        if (sa === fillA && sr === fillR && sg === fillG && sb === fillB) {
            return;
        }

        var tol = 28;
        var visited = new Uint8Array(w * h);

        function matches(pIdx) {
            var o = pIdx * 4;
            if (sa === 0) {
                return data[o + 3] <= tol;
            }
            return (
                Math.abs(data[o] - sr) <= tol &&
                Math.abs(data[o + 1] - sg) <= tol &&
                Math.abs(data[o + 2] - sb) <= tol &&
                Math.abs(data[o + 3] - sa) <= tol
            );
        }

        var stack = [sx, sy];
        while (stack.length) {
            var y = stack.pop();
            var x = stack.pop();
            var idx = y * w + x;
            if (visited[idx] || !matches(idx)) continue;

            var left = x;
            while (left > 0 && !visited[y * w + (left - 1)] && matches(y * w + (left - 1))) {
                left--;
            }
            var right = x;
            while (right < w - 1 && !visited[y * w + (right + 1)] && matches(y * w + (right + 1))) {
                right++;
            }

            var spanAbove = false;
            var spanBelow = false;
            for (var cx = left; cx <= right; cx++) {
                var cIdx = y * w + cx;
                visited[cIdx] = 1;
                var o = cIdx * 4;
                data[o] = fillR;
                data[o + 1] = fillG;
                data[o + 2] = fillB;
                data[o + 3] = fillA;

                if (y > 0) {
                    var upIdx = (y - 1) * w + cx;
                    var upMatch = !visited[upIdx] && matches(upIdx);
                    if (!spanAbove && upMatch) {
                        stack.push(cx, y - 1);
                        spanAbove = true;
                    } else if (spanAbove && !upMatch) {
                        spanAbove = false;
                    }
                }
                if (y < h - 1) {
                    var dnIdx = (y + 1) * w + cx;
                    var dnMatch = !visited[dnIdx] && matches(dnIdx);
                    if (!spanBelow && dnMatch) {
                        stack.push(cx, y + 1);
                        spanBelow = true;
                    } else if (spanBelow && !dnMatch) {
                        spanBelow = false;
                    }
                }
            }
        }

        this._pushUndo();
        fctx.putImageData(imgData, 0, 0);
        this.baseSource = filledBase;
        this._renderBase();
        this.render();
        this._notify();
    };

    AnnotationEditor.prototype._fontSizeForStroke = function(size) {
        return Math.round(14 + size * 3.5);
    };

    AnnotationEditor.prototype._normalizeRect = function(r) {
        var x = Math.min(r.x1, r.x2);
        var y = Math.min(r.y1, r.y2);
        return {
            x: x,
            y: y,
            w: Math.abs(r.x2 - r.x1),
            h: Math.abs(r.y2 - r.y1)
        };
    };

    AnnotationEditor.prototype._moveAnnotation = function(ann, dx, dy) {
        if (ann.type === 'pencil' || ann.type === 'marker') {
            for (var i = 0; i < ann.points.length; i++) {
                ann.points[i].x += dx;
                ann.points[i].y += dy;
            }
        } else if (ann.type === 'text' || ann.type === 'step' || ann.type === 'image') {
            ann.x += dx;
            ann.y += dy;
        } else {
            ann.x1 += dx;
            ann.y1 += dy;
            ann.x2 += dx;
            ann.y2 += dy;
        }
    };

    AnnotationEditor.prototype._getBounds = function(ann) {
        var pad = Math.max(8, ann.size * 2);
        if (ann.type === 'pencil' || ann.type === 'marker') {
            var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (var i = 0; i < ann.points.length; i++) {
                var p = ann.points[i];
                if (p.x < minX) minX = p.x;
                if (p.y < minY) minY = p.y;
                if (p.x > maxX) maxX = p.x;
                if (p.y > maxY) maxY = p.y;
            }
            return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
        }
        if (ann.type === 'step') {
            var r = 14 + ann.size * 1.5;
            return { x: ann.x - r - 4, y: ann.y - r - 4, w: (r + 4) * 2, h: (r + 4) * 2 };
        }
        if (ann.type === 'image') {
            return { x: ann.x - 4, y: ann.y - 4, w: ann.w + 8, h: ann.h + 8 };
        }
        if (ann.type === 'text') {
            var fontSize = ann.fontSize || this._fontSizeForStroke(ann.size);
            var fontFamily = ann.fontFamily || "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
            var lines = ann.text.split('\n');
            this.ctx.save();
            this.ctx.font = '700 ' + fontSize + 'px ' + fontFamily;
            var maxW = 0;
            for (var j = 0; j < lines.length; j++) {
                maxW = Math.max(maxW, this.ctx.measureText(lines[j]).width);
            }
            this.ctx.restore();
            return {
                x: ann.x - 8,
                y: ann.y - 6,
                w: Math.max(28, maxW + 20),
                h: Math.max(28, lines.length * fontSize * 1.25 + 14)
            };
        }
        var nr = this._normalizeRect(ann);
        return { x: nr.x - pad, y: nr.y - pad, w: nr.w + pad * 2, h: nr.h + pad * 2 };
    };

    AnnotationEditor.prototype._hitTest = function(x, y) {
        for (var i = this.annotations.length - 1; i >= 0; i--) {
            var b = this._getBounds(this.annotations[i]);
            if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
                return i;
            }
        }
        return -1;
    };

    AnnotationEditor.prototype._getElementResizeHandles = function(ann) {
        if (!ann) return [];
        if (ann.type === 'line' || ann.type === 'arrow' || ann.type === 'ruler') {
            return [
                { id: 'p1', x: ann.x1, y: ann.y1, cursor: 'grab' },
                { id: 'p2', x: ann.x2, y: ann.y2, cursor: 'grab' }
            ];
        }
        if (ann.type === 'rect' || ann.type === 'ellipse' || ann.type === 'pixelate') {
            var nr = this._normalizeRect(ann);
            return this._getCropHandles(nr);
        }
        if (ann.type === 'image') {
            return this._getCropHandles({ x: ann.x, y: ann.y, w: ann.w, h: ann.h });
        }
        return [];
    };

    AnnotationEditor.prototype._hitTestElementHandle = function(pt) {
        if (this.selectedIndices.length !== 1) return null;
        var ann = this.annotations[this.selectedIndices[0]];
        var handles = this._getElementResizeHandles(ann);
        if (!handles.length) return null;
        var tol = 10 / (this.zoom || 1);
        for (var i = 0; i < handles.length; i++) {
            var h = handles[i];
            if (Math.abs(pt.x - h.x) <= tol && Math.abs(pt.y - h.y) <= tol) {
                return h;
            }
        }
        return null;
    };

    AnnotationEditor.prototype._getCropHandles = function(cr) {
        var mx = cr.x + cr.w / 2;
        var my = cr.y + cr.h / 2;
        return [
            { id: 'nw', x: cr.x, y: cr.y, cursor: 'nwse-resize' },
            { id: 'n',  x: mx,   y: cr.y, cursor: 'ns-resize' },
            { id: 'ne', x: cr.x + cr.w, y: cr.y, cursor: 'nesw-resize' },
            { id: 'e',  x: cr.x + cr.w, y: my,   cursor: 'ew-resize' },
            { id: 'se', x: cr.x + cr.w, y: cr.y + cr.h, cursor: 'nwse-resize' },
            { id: 's',  x: mx,   y: cr.y + cr.h, cursor: 'ns-resize' },
            { id: 'sw', x: cr.x, y: cr.y + cr.h, cursor: 'nesw-resize' },
            { id: 'w',  x: cr.x, y: my,   cursor: 'ew-resize' }
        ];
    };

    AnnotationEditor.prototype._hitTestCrop = function(pt) {
        if (!this.cropRect) return null;
        var cr = this._normalizeRect(this.cropRect);
        var tol = 10 / (this.zoom || 1);
        var handles = this._getCropHandles(cr);
        for (var i = 0; i < handles.length; i++) {
            var h = handles[i];
            if (Math.abs(pt.x - h.x) <= tol && Math.abs(pt.y - h.y) <= tol) {
                return { mode: h.id, cursor: h.cursor };
            }
        }
        if (pt.x >= cr.x && pt.x <= cr.x + cr.w && pt.y >= cr.y && pt.y <= cr.y + cr.h) {
            return { mode: 'move', cursor: 'move' };
        }
        return null;
    };

    AnnotationEditor.prototype.render = function(targetCtx, includeOverlays) {
        if (!this.baseSource) return;
        var ctx = targetCtx || this.ctx;
        var showOverlays = includeOverlays !== false;

        ctx.clearRect(0, 0, this.baseSource.width, this.baseSource.height);
        if (targetCtx || !this.baseCanvas) {
            ctx.drawImage(this.baseSource, 0, 0);
        }

        if (showOverlays && this.showGrid && this.gridSize >= 4) {
            ctx.save();
            ctx.strokeStyle = 'rgba(139, 92, 246, 0.25)';
            ctx.lineWidth = Math.max(1, 1 / (this.zoom || 1));
            ctx.beginPath();
            for (var gx = this.gridSize; gx < this.baseSource.width; gx += this.gridSize) {
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, this.baseSource.height);
            }
            for (var gy = this.gridSize; gy < this.baseSource.height; gy += this.gridSize) {
                ctx.moveTo(0, gy);
                ctx.lineTo(this.baseSource.width, gy);
            }
            ctx.stroke();
            ctx.restore();
        }

        for (var i = 0; i < this.annotations.length; i++) {
            this._drawAnnotation(ctx, this.annotations[i]);
        }

        if (showOverlays && this.draft) {
            this._drawAnnotation(ctx, this.draft);
        }

        if (showOverlays && this.activeGuides) {
            ctx.save();
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = Math.max(1, 1.5 / (this.zoom || 1));
            ctx.setLineDash([5 / (this.zoom || 1), 4 / (this.zoom || 1)]);
            ctx.beginPath();
            for (var gxi = 0; gxi < this.activeGuides.x.length; gxi++) {
                var vx = this.activeGuides.x[gxi];
                ctx.moveTo(vx, 0);
                ctx.lineTo(vx, this.baseSource.height);
            }
            for (var gyi = 0; gyi < this.activeGuides.y.length; gyi++) {
                var hy = this.activeGuides.y[gyi];
                ctx.moveTo(0, hy);
                ctx.lineTo(this.baseSource.width, hy);
            }
            ctx.stroke();
            ctx.restore();
        }

        if (showOverlays && this.selectedIndices.length) {
            ctx.save();
            ctx.strokeStyle = '#8b5cf6';
            ctx.lineWidth = Math.max(2, 2 / this.zoom);
            ctx.setLineDash([6 / this.zoom, 4 / this.zoom]);
            for (var si = 0; si < this.selectedIndices.length; si++) {
                var selAnn = this.annotations[this.selectedIndices[si]];
                if (!selAnn) continue;
                var b = this._getBounds(selAnn);
                ctx.strokeRect(b.x, b.y, b.w, b.h);
            }
            if (this.selectedIndices.length === 1 && this.tool === 'select') {
                var elHandles = this._getElementResizeHandles(this.annotations[this.selectedIndices[0]]);
                if (elHandles.length) {
                    var ehs = Math.max(6, 8 / this.zoom);
                    var ehalf = ehs / 2;
                    ctx.fillStyle = '#ffffff';
                    ctx.strokeStyle = '#7c3aed';
                    ctx.setLineDash([]);
                    ctx.lineWidth = Math.max(1.5, 1.5 / this.zoom);
                    for (var ehi = 0; ehi < elHandles.length; ehi++) {
                        var eh = elHandles[ehi];
                        ctx.fillRect(eh.x - ehalf, eh.y - ehalf, ehs, ehs);
                        ctx.strokeRect(eh.x - ehalf, eh.y - ehalf, ehs, ehs);
                    }
                }
            }
            if (this.selectedIndices.length > 1) {
                var gb = this._getSelectionBounds();
                if (gb) {
                    ctx.strokeStyle = '#a78bfa';
                    ctx.setLineDash([3 / this.zoom, 3 / this.zoom]);
                    ctx.strokeRect(gb.x - 4 / this.zoom, gb.y - 4 / this.zoom, gb.w + 8 / this.zoom, gb.h + 8 / this.zoom);
                }
            }
            ctx.restore();
        }

        if (showOverlays && this.marqueeRect) {
            var mr = this._normalizeRect(this.marqueeRect);
            ctx.save();
            ctx.fillStyle = 'rgba(139, 92, 246, 0.14)';
            ctx.strokeStyle = '#8b5cf6';
            ctx.lineWidth = Math.max(1.5, 1.5 / this.zoom);
            ctx.setLineDash([5 / this.zoom, 3 / this.zoom]);
            ctx.fillRect(mr.x, mr.y, mr.w, mr.h);
            ctx.strokeRect(mr.x, mr.y, mr.w, mr.h);
            ctx.restore();
        }

        if (showOverlays && this.cropRect) {
            var cr = this._normalizeRect(this.cropRect);
            ctx.save();
            ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
            ctx.beginPath();
            ctx.rect(0, 0, this.baseSource.width, this.baseSource.height);
            ctx.rect(cr.x, cr.y, cr.w, cr.h);
            ctx.fill('evenodd');

            ctx.strokeStyle = '#8b5cf6';
            ctx.lineWidth = Math.max(2, 2 / this.zoom);
            ctx.strokeRect(cr.x, cr.y, cr.w, cr.h);

            var handleSize = Math.max(6, 8 / this.zoom);
            var half = handleSize / 2;
            var handles = this._getCropHandles(cr);
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#7c3aed';
            ctx.lineWidth = Math.max(1.5, 1.5 / this.zoom);
            for (var hi = 0; hi < handles.length; hi++) {
                var hh = handles[hi];
                ctx.fillRect(hh.x - half, hh.y - half, handleSize, handleSize);
                ctx.strokeRect(hh.x - half, hh.y - half, handleSize, handleSize);
            }
            ctx.restore();
        }
    };

    AnnotationEditor.prototype._drawAnnotation = function(ctx, ann) {
        ctx.save();
        ctx.strokeStyle = ann.color;
        ctx.fillStyle = ann.color;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = ann.size;

        if (ann.dashed && (ann.type === 'line' || ann.type === 'arrow' || ann.type === 'rect' || ann.type === 'ellipse')) {
            ctx.setLineDash([Math.max(6, ann.size * 3), Math.max(4, ann.size * 2)]);
        }

        if (ann.type === 'pencil') {
            this._drawPath(ctx, ann.points);
        } else if (ann.type === 'marker') {
            ctx.globalAlpha = 0.35;
            ctx.lineWidth = ann.size * 3.5;
            this._drawPath(ctx, ann.points);
        } else if (ann.type === 'line') {
            ctx.beginPath();
            ctx.moveTo(ann.x1, ann.y1);
            ctx.lineTo(ann.x2, ann.y2);
            ctx.stroke();
        } else if (ann.type === 'arrow') {
            this._drawArrow(ctx, ann.x1, ann.y1, ann.x2, ann.y2, ann.size);
        } else if (ann.type === 'rect') {
            var r = this._normalizeRect(ann);
            if (ann.fillMode === 'solid') {
                ctx.fillRect(r.x, r.y, r.w, r.h);
            } else if (ann.fillMode === 'tint' || ann.filled) {
                ctx.save();
                ctx.globalAlpha = 0.22;
                ctx.fillRect(r.x, r.y, r.w, r.h);
                ctx.restore();
            }
            ctx.strokeRect(r.x, r.y, r.w, r.h);
        } else if (ann.type === 'ellipse') {
            var er = this._normalizeRect(ann);
            ctx.beginPath();
            ctx.ellipse(
                er.x + er.w / 2,
                er.y + er.h / 2,
                Math.max(1, er.w / 2),
                Math.max(1, er.h / 2),
                0, 0, Math.PI * 2
            );
            if (ann.fillMode === 'solid') {
                ctx.fill();
            } else if (ann.fillMode === 'tint' || ann.filled) {
                ctx.save();
                ctx.globalAlpha = 0.22;
                ctx.fill();
                ctx.restore();
            }
            ctx.stroke();
        } else if (ann.type === 'image' && ann.img) {
            ctx.drawImage(ann.img, ann.x, ann.y, ann.w, ann.h);
        } else if (ann.type === 'pixelate') {
            this._drawPixelate(ctx, ann);
        } else if (ann.type === 'text') {
            this._drawText(ctx, ann);
        } else if (ann.type === 'step') {
            this._drawStep(ctx, ann);
        } else if (ann.type === 'ruler') {
            this._drawRuler(ctx, ann);
        }

        ctx.restore();
    };

    AnnotationEditor.prototype._drawPath = function(ctx, points) {
        if (!points.length) return;
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (var i = 1; i < points.length; i++) {
            ctx.lineTo(points[i].x, points[i].y);
        }
        ctx.stroke();
    };

    AnnotationEditor.prototype._drawArrow = function(ctx, x1, y1, x2, y2, size) {
        var angle = Math.atan2(y2 - y1, x2 - x1);
        var headLen = Math.max(12, size * 3.6);
        var lineEndX = x2 - Math.cos(angle) * (headLen * 0.65);
        var lineEndY = y2 - Math.sin(angle) * (headLen * 0.65);

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(lineEndX, lineEndY);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
            x2 - headLen * Math.cos(angle - Math.PI / 6),
            y2 - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.lineTo(
            x2 - headLen * Math.cos(angle + Math.PI / 6),
            y2 - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.closePath();
        ctx.fill();
    };

    AnnotationEditor.prototype._drawPixelate = function(ctx, ann) {
        var r = this._normalizeRect(ann);
        var x = Math.max(0, Math.floor(r.x));
        var y = Math.max(0, Math.floor(r.y));
        var w = Math.min(this.baseSource.width - x, Math.ceil(r.w));
        var h = Math.min(this.baseSource.height - y, Math.ceil(r.h));
        if (w < 2 || h < 2) return;

        var blockSize = Math.max(8, Math.round(ann.size * 2.5));
        var smallW = Math.max(1, Math.floor(w / blockSize));
        var smallH = Math.max(1, Math.floor(h / blockSize));

        var tmp = document.createElement('canvas');
        tmp.width = smallW;
        tmp.height = smallH;
        var tctx = tmp.getContext('2d');
        tctx.drawImage(this.baseSource, x, y, w, h, 0, 0, smallW, smallH);

        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tmp, 0, 0, smallW, smallH, x, y, w, h);
    };

    AnnotationEditor.prototype._drawText = function(ctx, ann) {
        var fontSize = ann.fontSize || this._fontSizeForStroke(ann.size);
        var fontFamily = ann.fontFamily || "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
        ctx.font = '700 ' + fontSize + 'px ' + fontFamily;
        ctx.textBaseline = 'top';
        var lines = ann.text.split('\n');
        var lineHeight = fontSize * 1.25;

        if (ann.textBg) {
            var maxW = 0;
            for (var k = 0; k < lines.length; k++) {
                maxW = Math.max(maxW, ctx.measureText(lines[k]).width);
            }
            var padX = Math.max(8, Math.round(fontSize * 0.35));
            var padY = Math.max(5, Math.round(fontSize * 0.2));
            ctx.save();
            ctx.fillStyle = 'rgba(24, 24, 27, 0.85)';
            ctx.beginPath();
            if (ctx.roundRect) {
                ctx.roundRect(ann.x - padX, ann.y - padY, maxW + padX * 2, lines.length * lineHeight + padY * 1.5, 6);
            } else {
                ctx.rect(ann.x - padX, ann.y - padY, maxW + padX * 2, lines.length * lineHeight + padY * 1.5);
            }
            ctx.fill();
            ctx.restore();
        }

        ctx.lineWidth = Math.max(2, fontSize * 0.14);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
        for (var i = 0; i < lines.length; i++) {
            var ly = ann.y + i * lineHeight;
            if (!ann.textBg) {
                ctx.strokeText(lines[i], ann.x, ly);
            }
            ctx.fillText(lines[i], ann.x, ly);
        }
    };

    AnnotationEditor.prototype._drawStep = function(ctx, ann) {
        var radius = 14 + ann.size * 1.5;
        ctx.beginPath();
        ctx.arc(ann.x, ann.y, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 ' + Math.round(radius * 1.05) + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(ann.number), ann.x, ann.y + 1);
    };

    AnnotationEditor.prototype._drawRuler = function(ctx, ann) {
        var dx = ann.x2 - ann.x1;
        var dy = ann.y2 - ann.y1;
        var distPx = Math.hypot(dx, dy);
        if (distPx < 2) return;

        var ux = dx / distPx;
        var uy = dy / distPx;
        var nx = -uy;
        var ny = ux;

        var dpr = this.captureDpr || (window.devicePixelRatio || 1);
        var scale = this.captureScale || 1;
        var imgPerCss = dpr * scale;
        var pxPerInch = 96 * imgPerCss;
        var pxPerMm = pxPerInch / 25.4;
        var unit = ann.unit || 'in-mm';

        var lineW = Math.max(2, Math.min(4, ann.size * 0.6));
        ctx.lineWidth = lineW;

        // Main baseline
        ctx.beginPath();
        ctx.moveTo(ann.x1, ann.y1);
        ctx.lineTo(ann.x2, ann.y2);
        ctx.stroke();

        // End caps
        var capHalf = 10 * dpr;
        ctx.beginPath();
        ctx.moveTo(ann.x1 - nx * capHalf, ann.y1 - ny * capHalf);
        ctx.lineTo(ann.x1 + nx * capHalf, ann.y1 + ny * capHalf);
        ctx.moveTo(ann.x2 - nx * capHalf, ann.y2 - ny * capHalf);
        ctx.lineTo(ann.x2 + nx * capHalf, ann.y2 + ny * capHalf);
        ctx.stroke();

        ctx.lineWidth = Math.max(1, lineW * 0.55);
        var label;

        if (unit === 'px-pt') {
            var cssPx = distPx / imgPerCss;
            var pts = cssPx * 72 / 96;

            // 10px ticks on +normal side
            var pxStep = 10 * imgPerCss;
            var pxCount = Math.floor(distPx / pxStep);
            ctx.beginPath();
            for (var p = 1; p <= pxCount; p++) {
                var pPos = p * pxStep;
                var pLen = (p % 10 === 0) ? 10 * dpr : (p % 5 === 0 ? 7 * dpr : 4 * dpr);
                var px = ann.x1 + ux * pPos;
                var py = ann.y1 + uy * pPos;
                ctx.moveTo(px, py);
                ctx.lineTo(px + nx * pLen, py + ny * pLen);
            }
            ctx.stroke();

            // 10pt ticks on -normal side
            var ptStep = (10 * 96 / 72) * imgPerCss;
            var ptCount = Math.floor(distPx / ptStep);
            ctx.beginPath();
            for (var t = 1; t <= ptCount; t++) {
                var tPos = t * ptStep;
                var tLen = (t % 10 === 0) ? 10 * dpr : (t % 5 === 0 ? 7 * dpr : 4 * dpr);
                var qx = ann.x1 + ux * tPos;
                var qy = ann.y1 + uy * tPos;
                ctx.moveTo(qx, qy);
                ctx.lineTo(qx - nx * tLen, qy - ny * tLen);
            }
            ctx.stroke();

            label = Math.round(cssPx) + ' px  |  ' + pts.toFixed(1) + ' pt';
        } else {
            var inches = distPx / pxPerInch;
            var mm = distPx / pxPerMm;

            // 1/10-inch ticks on the +normal side
            var tenthInch = pxPerInch / 10;
            var tenthCount = Math.floor(distPx / tenthInch);
            ctx.beginPath();
            for (var i = 1; i <= tenthCount; i++) {
                var pos = i * tenthInch;
                var tickLen = (i % 10 === 0) ? 10 * dpr : (i % 5 === 0 ? 7 * dpr : 4 * dpr);
                var tx = ann.x1 + ux * pos;
                var ty = ann.y1 + uy * pos;
                ctx.moveTo(tx, ty);
                ctx.lineTo(tx + nx * tickLen, ty + ny * tickLen);
            }
            ctx.stroke();

            // Millimeter ticks on the -normal side
            var mmStep = pxPerMm >= 3 ? 1 : 2;
            var mmCount = Math.floor(distPx / pxPerMm);
            ctx.beginPath();
            for (var m = mmStep; m <= mmCount; m += mmStep) {
                var mPos = m * pxPerMm;
                var mLen = (m % 10 === 0) ? 10 * dpr : (m % 5 === 0 ? 7 * dpr : 4 * dpr);
                var mx = ann.x1 + ux * mPos;
                var my = ann.y1 + uy * mPos;
                ctx.moveTo(mx, my);
                ctx.lineTo(mx - nx * mLen, my - ny * mLen);
            }
            ctx.stroke();

            label = inches.toFixed(1) + ' in  |  ' + mm.toFixed(1) + ' mm';
        }

        // Measurement pill at midpoint
        var fontSize = Math.round(13 * dpr);
        ctx.font = '700 ' + fontSize + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        var textW = ctx.measureText(label).width;
        var padX = 8 * dpr;
        var padY = 5 * dpr;
        var boxW = textW + padX * 2;
        var boxH = fontSize + padY * 2;

        var midX = (ann.x1 + ann.x2) / 2;
        var midY = (ann.y1 + ann.y2) / 2 - (18 * dpr);
        if (midY - boxH / 2 < 4) {
            midY = (ann.y1 + ann.y2) / 2 + (18 * dpr) + boxH / 2;
        }
        var boxX = Math.max(4, Math.min(this.baseSource.width - boxW - 4, midX - boxW / 2));
        var boxY = Math.max(4, Math.min(this.baseSource.height - boxH - 4, midY - boxH / 2));

        ctx.fillStyle = 'rgba(24, 24, 27, 0.9)';
        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(boxX, boxY, boxW, boxH, 5 * dpr);
        } else {
            ctx.rect(boxX, boxY, boxW, boxH);
        }
        ctx.fill();

        ctx.lineWidth = Math.max(1.5, dpr);
        ctx.strokeStyle = ann.color;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, boxX + boxW / 2, boxY + boxH / 2 + 1);
    };

    AnnotationEditor.prototype.exportBlob = function() {
        var self = this;
        return new Promise(function(resolve, reject) {
            if (!self.baseSource) {
                reject(new Error('No image loaded'));
                return;
            }
            var out = document.createElement('canvas');
            out.width = self.baseSource.width;
            out.height = self.baseSource.height;
            self.render(out.getContext('2d'), false);
            out.toBlob(function(blob) {
                if (blob) resolve(blob);
                else reject(new Error('Failed to encode PNG'));
            }, 'image/png');
        });
    };

    AnnotationEditor.prototype.exportCropBlob = function() {
        var self = this;
        return new Promise(function(resolve, reject) {
            if (!self.baseSource || !self.cropRect) {
                reject(new Error('No crop selection'));
                return;
            }
            var r = self._normalizeRect(self.cropRect);
            var x = Math.max(0, Math.round(r.x));
            var y = Math.max(0, Math.round(r.y));
            var w = Math.min(self.baseSource.width - x, Math.round(r.w));
            var h = Math.min(self.baseSource.height - y, Math.round(r.h));
            if (w < 2 || h < 2) {
                reject(new Error('Selection too small'));
                return;
            }

            var full = document.createElement('canvas');
            full.width = self.baseSource.width;
            full.height = self.baseSource.height;
            self.render(full.getContext('2d'), false);

            var out = document.createElement('canvas');
            out.width = w;
            out.height = h;
            out.getContext('2d').drawImage(full, x, y, w, h, 0, 0, w, h);
            out.toBlob(function(blob) {
                if (blob) resolve(blob);
                else reject(new Error('Failed to encode PNG'));
            }, 'image/png');
        });
    };

    AnnotationEditor.prototype.exportSelectionBlob = function() {
        var self = this;
        return new Promise(function(resolve, reject) {
            if (!self.baseSource || !self.selectedIndices.length) {
                reject(new Error('No elements selected'));
                return;
            }
            var b = self._getSelectionBounds();
            if (!b || b.w < 1 || b.h < 1) {
                reject(new Error('Selection too small'));
                return;
            }
            var x = Math.floor(b.x);
            var y = Math.floor(b.y);
            var w = Math.max(1, Math.ceil(b.w));
            var h = Math.max(1, Math.ceil(b.h));

            var out = document.createElement('canvas');
            out.width = w;
            out.height = h;
            var octx = out.getContext('2d');
            octx.translate(-x, -y);

            var sorted = self.selectedIndices.slice().sort(function(a, c) { return a - c; });
            for (var i = 0; i < sorted.length; i++) {
                var ann = self.annotations[sorted[i]];
                if (ann) self._drawAnnotation(octx, ann);
            }

            out.toBlob(function(blob) {
                if (blob) resolve(blob);
                else reject(new Error('Failed to encode PNG'));
            }, 'image/png');
        });
    };

    AnnotationEditor.prototype._notify = function() {
        var canUngroup = false;
        for (var i = 0; i < this.selectedIndices.length; i++) {
            var a = this.annotations[this.selectedIndices[i]];
            if (a && a.groupId) {
                canUngroup = true;
                break;
            }
        }
        this.onStateChange({
            tool: this.tool,
            dashed: this.dashed,
            fillMode: this.fillMode,
            textBg: this.textBg,
            rulerUnit: this.rulerUnit,
            fillOnDelete: this.fillOnDelete,
            showGrid: this.showGrid,
            canUndo: this.undoStack.length > 0,
            canRedo: this.redoStack.length > 0,
            hasAnnotations: this.annotations.length > 0,
            hasSelection: this.selectedIndices.length > 0,
            canGroup: this._canGroupSelection(),
            canUngroup: canUngroup,
            zoom: this.zoom,
            zoomMode: this.zoomMode
        });
    };

    global.AnnotationEditor = AnnotationEditor;
})(window);
