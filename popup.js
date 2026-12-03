// Copyright (c) 2012,2013 Peter Coles - http://mrcoles.com/ - All rights reserved.
// Use of this source code is governed by the MIT License found in LICENSE


//
// State fields
//

var currentTab, // result of chrome.tabs.query of current active tab
    resultWindowId; // window id for putting resulting images


//
// Utility methods
//

function $(id) { return document.getElementById(id); }
function show(id) { $(id).style.display = 'block'; }
function hide(id) { $(id).style.display = 'none'; }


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


//
// Capture Handlers
//


var DEFAULT_OPTIONS = {
    autoCopy: true,
    skipResultTab: false
};


async function copyBlobToClipboard(blob) {
    if (!blob || !navigator.clipboard || !window.ClipboardItem) {
        return false;
    }
    try {
        await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob })
        ]);
        return true;
    } catch (err) {
        console.warn('Clipboard copy failed:', err);
        return false;
    }
}


async function handleBlobs(blobs, filename, options) {
    if (!blobs || !blobs.length) {
        show('uh-oh');
        return;
    }

    var copied = false;
    if (options.autoCopy && blobs.length === 1) {
        copied = await copyBlobToClipboard(blobs[0]);
    }

    function buildResultSuffix(isCopied) {
        var suffix = isCopied ? '&copied=1' : '';
        if (blobs.captureMeta) {
            suffix += '&dpr=' + encodeURIComponent((blobs.captureMeta.dpr || 1).toFixed(4));
            if (blobs.captureMeta.scale && blobs.captureMeta.scale !== 1) {
                suffix += '&scale=' + encodeURIComponent(blobs.captureMeta.scale.toFixed(6));
            }
        }
        return suffix;
    }

    if (options.skipResultTab && copied) {
        hide('loading');
        show('copied');
        var annotateBtn = $('open-annotator');
        if (annotateBtn) {
            annotateBtn.onclick = function() {
                CaptureAPI.saveBlobs(blobs, filename, function(filenames) {
                    if (!filenames || !filenames.length) {
                        show('uh-oh');
                        return;
                    }
                    _displayCapture([filenames[0] + buildResultSuffix(true)]);
                }, errorHandler);
            };
        }
        return;
    }

    CaptureAPI.saveBlobs(blobs, filename, function(filenames) {
        if (!filenames || !filenames.length) {
            show('uh-oh');
            return;
        }
        filenames = [filenames[0] + buildResultSuffix(copied)];
        _displayCapture(filenames);
    }, errorHandler);
}


function _displayCapture(filenames, index) {
    index = index || 0;

    var filename = filenames[index];
    var last = index === filenames.length - 1;

    if (currentTab.incognito && index === 0) {
        // cannot access file system in incognito, so open in non-incognito
        // window and add any additional tabs to that window.
        //
        // we have to be careful with focused too, because that will close
        // the popup.
        chrome.windows.create({
            url: filename,
            incognito: false,
            focused: last
        }, function(win) {
            resultWindowId = win.id;
        });
    } else {
        chrome.tabs.create({
            url: filename,
            active: last,
            windowId: resultWindowId,
            openerTabId: currentTab.id,
            index: (currentTab.incognito ? 0 : currentTab.index) + 1 + index
        });
    }

    if (!last) {
        _displayCapture(filenames, index + 1);
    }
}


function errorHandler(reason) {
    if (reason === 'invalid url') {
        show('invalid');
    } else {
        show('uh-oh');
    }
}


function progress(complete) {
    if (complete === 0) {
        // Page capture has just been initiated.
        show('loading');
    }
    else {
        var pct = parseInt(complete * 100, 10) + '%';
        $('bar').style.width = pct;
        if ($('percent')) {
            $('percent').textContent = pct;
        }
    }
}


function splitnotifier(count) {
    if (count) {
        $('screenshot-count').innerText = count;
    }
    show('split-image');
}


//
// start doing stuff immediately! - including error cases
//

chrome.storage.sync.get(DEFAULT_OPTIONS, function(options) {
    var subtitleEl = $('loading-subtitle');
    if (subtitleEl) {
        subtitleEl.textContent = (options.autoCopy && options.skipResultTab)
            ? 'Scrolling and stitching the page. It will be copied to your clipboard when finished.'
            : 'Scrolling and stitching the page. The editor will open automatically when finished.';
    }

    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
        var tab = tabs && tabs[0];
        if (!tab) {
            errorHandler('invalid url');
            return;
        }
        currentTab = tab; // used in later calls to get tab info

        var filename = getFilename(tab.url);

        function startCapture(restoreZoom) {
            var restored = false;
            var finished = false;
            function restore() {
                if (!restored && typeof restoreZoom === 'number') {
                    restored = true;
                    chrome.tabs.setZoom(tab.id, restoreZoom, function() {
                        void chrome.runtime.lastError;
                    });
                }
            }

            var visibleBtn = $('capture-visible-btn');
            if (visibleBtn) {
                visibleBtn.onclick = function() {
                    if (finished) return;
                    finished = true;
                    chrome.tabs.captureVisibleTab(null, { format: 'png' }, function(dataURI) {
                        restore();
                        if (chrome.runtime.lastError || !dataURI) {
                            errorHandler(chrome.runtime.lastError ? chrome.runtime.lastError.message : 'captureVisibleTab failed');
                            return;
                        }
                        fetch(dataURI).then(function(r) { return r.blob(); }).then(function(blob) {
                            handleBlobs([blob], filename, options);
                        }).catch(errorHandler);
                    });
                };
            }

            CaptureAPI.captureToBlobs(
                tab,
                function(blobs) {
                    if (finished) return;
                    finished = true;
                    restore();
                    handleBlobs(blobs, filename, options);
                },
                function(reason) {
                    if (finished) return;
                    finished = true;
                    restore();
                    errorHandler(reason);
                },
                progress,
                splitnotifier
            );
        }

        if (chrome.tabs.getZoom && chrome.tabs.setZoom) {
            chrome.tabs.getZoom(tab.id, function(originalZoom) {
                if (chrome.runtime.lastError || typeof originalZoom !== 'number' || Math.abs(originalZoom - 1.0) < 0.001) {
                    startCapture(null);
                    return;
                }
                chrome.tabs.setZoom(tab.id, 1.0, function() {
                    if (chrome.runtime.lastError) {
                        startCapture(null);
                        return;
                    }
                    window.setTimeout(function() {
                        startCapture(originalZoom);
                    }, 120);
                });
            });
        } else {
            startCapture(null);
        }
    });
});
