'use strict';

function getFilename(contentURL) {
    var name = (contentURL || '').split('?')[0].split('#')[0];
    if (name) {
        name = name
            .replace(/^https?:\/\//, '')
            .replace(/[^A-z0-9]+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^[_\-]+/, '')
            .replace(/[_\-]+$/, '');
        name = '-' + name;
    } else {
        name = '';
    }
    return 'screencapture' + name + '-' + Date.now() + '.png';
}

function isValidUrl(url) {
    if (!url) return false;
    if (/^https?:\/\/chrome\.google\.com\/.*$/.test(url)) return false;
    if (/^https?:\/\/chromewebstore\.google\.com\/.*$/.test(url)) return false;
    return /^(https?|ftp|file):\/\/.+/.test(url);
}

async function saveBlobToOPFS(blob, filename) {
    var root = await navigator.storage.getDirectory();
    var fileHandle = await root.getFileHandle(filename, { create: true });
    var writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
}

function captureVisibleTab(tab) {
    if (!tab || !isValidUrl(tab.url)) return;

    function runCapture(restoreZoom) {
        var restored = false;
        function restore() {
            if (!restored && typeof restoreZoom === 'number') {
                restored = true;
                chrome.tabs.setZoom(tab.id, restoreZoom, function() {
                    void chrome.runtime.lastError;
                });
            }
        }

        chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }, function(dataURI) {
            restore();
            if (chrome.runtime.lastError || !dataURI) return;

            var filename = getFilename(tab.url);
            fetch(dataURI)
                .then(function(res) { return res.blob(); })
                .then(function(blob) {
                    return saveBlobToOPFS(blob, filename).then(function() {
                        var viewerUrl = chrome.runtime.getURL('result.html') + '?file=' + encodeURIComponent(filename);
                        if (tab.incognito) {
                            chrome.windows.create({ url: viewerUrl, incognito: false, focused: true });
                        } else {
                            chrome.tabs.create({
                                url: viewerUrl,
                                active: true,
                                windowId: tab.windowId,
                                openerTabId: tab.id,
                                index: tab.index + 1
                            });
                        }
                    });
                })
                .catch(function(err) {
                    console.error('Visible capture failed:', err);
                });
        });
    }

    if (chrome.tabs.getZoom && chrome.tabs.setZoom) {
        chrome.tabs.getZoom(tab.id, function(originalZoom) {
            if (chrome.runtime.lastError || typeof originalZoom !== 'number' || Math.abs(originalZoom - 1.0) < 0.001) {
                runCapture(null);
                return;
            }
            chrome.tabs.setZoom(tab.id, 1.0, function() {
                if (chrome.runtime.lastError) {
                    runCapture(null);
                    return;
                }
                setTimeout(function() {
                    runCapture(originalZoom);
                }, 120);
            });
        });
    } else {
        runCapture(null);
    }
}

chrome.commands.onCommand.addListener(function(command) {
    if (command !== 'capture_visible') return;
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
        if (tabs && tabs[0]) {
            captureVisibleTab(tabs[0]);
        }
    });
});
