var DEFAULT_OPTIONS = {
    autoCopy: true,
    skipResultTab: false,
    showHintBar: true
};

var autoCopyEl = document.getElementById('autoCopy');
var openResultTabEl = document.getElementById('openResultTab');
var showHintBarEl = document.getElementById('showHintBar');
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
    chrome.storage.sync.set({
        autoCopy: autoCopyEl.checked,
        skipResultTab: !openResultTabEl.checked,
        showHintBar: showHintBarEl.checked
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
    updateCheckboxStates();
});

autoCopyEl.addEventListener('change', saveOptions);
openResultTabEl.addEventListener('change', saveOptions);
showHintBarEl.addEventListener('change', saveOptions);
