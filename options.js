var DEFAULT_OPTIONS = {
    autoCopy: true,
    skipResultTab: false,
    showHintBar: true
};

var autoCopyEl = document.getElementById('autoCopy');
var skipResultTabEl = document.getElementById('skipResultTab');
var showHintBarEl = document.getElementById('showHintBar');
var statusEl = document.getElementById('status');

function updateCheckboxStates() {
    if (!autoCopyEl.checked) {
        skipResultTabEl.checked = false;
        skipResultTabEl.disabled = true;
    } else {
        skipResultTabEl.disabled = false;
    }
}

function saveOptions() {
    updateCheckboxStates();
    chrome.storage.sync.set({
        autoCopy: autoCopyEl.checked,
        skipResultTab: skipResultTabEl.checked,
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
    skipResultTabEl.checked = options.skipResultTab;
    showHintBarEl.checked = options.showHintBar;
    updateCheckboxStates();
});

autoCopyEl.addEventListener('change', saveOptions);
skipResultTabEl.addEventListener('change', saveOptions);
showHintBarEl.addEventListener('change', saveOptions);
