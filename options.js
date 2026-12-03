var DEFAULT_OPTIONS = {
    autoCopy: true,
    skipResultTab: false,
    showHintBar: true,
    showGrid: false,
    gridSize: 20,
    snapToGrid: false,
    showAlignGuides: true
};

var autoCopyEl = document.getElementById('autoCopy');
var openResultTabEl = document.getElementById('openResultTab');
var showHintBarEl = document.getElementById('showHintBar');
var showGridEl = document.getElementById('showGrid');
var gridSizeEl = document.getElementById('gridSize');
var snapToGridEl = document.getElementById('snapToGrid');
var showAlignGuidesEl = document.getElementById('showAlignGuides');
var statusEl = document.getElementById('status');

function updateCheckboxStates() {
    if (!autoCopyEl.checked) {
        openResultTabEl.checked = true;
        openResultTabEl.disabled = true;
    } else {
        openResultTabEl.disabled = false;
    }
}

function saveOptions() {
    updateCheckboxStates();
    var parsedGrid = Math.max(4, Math.min(200, parseInt(gridSizeEl.value, 10) || 20));
    chrome.storage.sync.set({
        autoCopy: autoCopyEl.checked,
        skipResultTab: !openResultTabEl.checked,
        showHintBar: showHintBarEl.checked,
        showGrid: showGridEl.checked,
        gridSize: parsedGrid,
        snapToGrid: snapToGridEl.checked,
        showAlignGuides: showAlignGuidesEl.checked
    }, function() {
        statusEl.textContent = 'Saved.';
        window.setTimeout(function() {
            statusEl.textContent = '';
        }, 1500);
    });
}

chrome.storage.sync.get(DEFAULT_OPTIONS, function(options) {
    autoCopyEl.checked = options.autoCopy;
    openResultTabEl.checked = !options.skipResultTab;
    showHintBarEl.checked = options.showHintBar;
    showGridEl.checked = options.showGrid;
    gridSizeEl.value = options.gridSize;
    snapToGridEl.checked = options.snapToGrid;
    showAlignGuidesEl.checked = options.showAlignGuides;
    updateCheckboxStates();
});

autoCopyEl.addEventListener('change', saveOptions);
openResultTabEl.addEventListener('change', saveOptions);
showHintBarEl.addEventListener('change', saveOptions);
showGridEl.addEventListener('change', saveOptions);
gridSizeEl.addEventListener('change', saveOptions);
snapToGridEl.addEventListener('change', saveOptions);
showAlignGuidesEl.addEventListener('change', saveOptions);
