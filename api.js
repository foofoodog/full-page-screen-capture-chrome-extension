
window.CaptureAPI = (function() {

    var MAX_PRIMARY_DIMENSION = 15000 * 2,
        MAX_SECONDARY_DIMENSION = 4000 * 2,
        MAX_AREA = MAX_PRIMARY_DIMENSION * MAX_SECONDARY_DIMENSION;


    //
    // URL Matching test - to verify we can talk to this URL
    //

    var matches = ['http://*/*', 'https://*/*', 'ftp://*/*', 'file://*/*'],
        noMatches = [
            /^https?:\/\/chrome\.google\.com\/.*$/,
            /^https?:\/\/chromewebstore\.google\.com\/.*$/
        ];

    function isValidUrl(url) {
        // couldn't find a better way to tell if executeScript
        // wouldn't work -- so just testing against known urls
        // for now...
        var r, i;
        for (i = noMatches.length - 1; i >= 0; i--) {
            if (noMatches[i].test(url)) {
                return false;
            }
        }
        for (i = matches.length - 1; i >= 0; i--) {
            r = new RegExp('^' + matches[i].replace(/\*/g, '.*') + '$');
            if (r.test(url)) {
                return true;
            }
        }
        return false;
    }


    function initiateCapture(tab, callback) {
        chrome.tabs.sendMessage(tab.id, {msg: 'scrollPage'}, function() {
            // We're done taking snapshots of all parts of the window. Display
            // the resulting full screenshot images in a new browser tab.
            callback();
        });
    }


    function capture(data, screenshots, sendResponse, splitnotifier, errback) {
        chrome.tabs.captureVisibleTab(
            null, {format: 'png'}, function(dataURI) {
                if (chrome.runtime.lastError || !dataURI) {
                    var msg = chrome.runtime.lastError
                        ? chrome.runtime.lastError.message
                        : 'captureVisibleTab returned empty dataURI';
                    console.error('captureVisibleTab failed:', msg);
                    sendResponse(false);
                    if (errback) {
                        errback(msg);
                    }
                    return;
                }
                var image = new Image();
                image.onload = function() {
                    data.image = {width: image.width, height: image.height};

                    // given device mode emulation or zooming, we may end up with
                    // a different sized image than expected, so let's adjust to
                    // match it!
                    if (data.windowWidth !== image.width) {
                        var scale = image.width / data.windowWidth;
                        data.x *= scale;
                        data.y *= scale;
                        data.totalWidth *= scale;
                        data.totalHeight *= scale;
                    }

                    // lazy initialization of screenshot canvases (since we need to wait
                    // for actual image size)
                    if (!screenshots.length) {
                        Array.prototype.push.apply(
                            screenshots,
                            _initScreenshots(data.totalWidth, data.totalHeight)
                        );
                        if (screenshots.length > 1 && splitnotifier) {
                            splitnotifier(screenshots.length);
                        }
                    }

                    // draw it on matching screenshot canvases
                    _filterScreenshots(
                        data.x, data.y, image.width, image.height, screenshots
                    ).forEach(function(screenshot) {
                        screenshot.ctx.drawImage(
                            image,
                            data.x - screenshot.left,
                            data.y - screenshot.top
                        );
                    });

                    // send back log data for debugging (but keep it truthy to
                    // indicate success)
                    sendResponse(JSON.stringify(data, null, 4) || true);
                };
                image.onerror = function() {
                    sendResponse(false);
                    if (errback) {
                        errback('Failed to load captured image');
                    }
                };
                image.src = dataURI;
            });
    }


    function _initScreenshots(totalWidth, totalHeight) {
        // Create and return an array of screenshot objects based
        // on the `totalWidth` and `totalHeight` of the final image.
        // We have to account for multiple canvases if too large,
        // because Chrome won't generate an image otherwise.
        //
        var badSize = (totalHeight > MAX_PRIMARY_DIMENSION ||
                       totalWidth > MAX_PRIMARY_DIMENSION ||
                       totalHeight * totalWidth > MAX_AREA),
            biggerWidth = totalWidth > totalHeight,
            maxWidth = (!badSize ? totalWidth :
                        (biggerWidth ? MAX_PRIMARY_DIMENSION : MAX_SECONDARY_DIMENSION)),
            maxHeight = (!badSize ? totalHeight :
                         (biggerWidth ? MAX_SECONDARY_DIMENSION : MAX_PRIMARY_DIMENSION)),
            numCols = Math.ceil(totalWidth / maxWidth),
            numRows = Math.ceil(totalHeight / maxHeight),
            row, col, canvas, left, top;

        var canvasIndex = 0;
        var result = [];

        for (row = 0; row < numRows; row++) {
            for (col = 0; col < numCols; col++) {
                canvas = document.createElement('canvas');
                canvas.width = (col == numCols - 1 ? totalWidth % maxWidth || maxWidth :
                                maxWidth);
                canvas.height = (row == numRows - 1 ? totalHeight % maxHeight || maxHeight :
                                 maxHeight);

                left = col * maxWidth;
                top = row * maxHeight;

                result.push({
                    canvas: canvas,
                    ctx: canvas.getContext('2d'),
                    index: canvasIndex,
                    left: left,
                    right: left + canvas.width,
                    top: top,
                    bottom: top + canvas.height
                });

                canvasIndex++;
            }
        }

        return result;
    }


    function _filterScreenshots(imgLeft, imgTop, imgWidth, imgHeight, screenshots) {
        // Filter down the screenshots to ones that match the location
        // of the given image.
        //
        var imgRight = imgLeft + imgWidth,
            imgBottom = imgTop + imgHeight;
        return screenshots.filter(function(screenshot) {
            return (imgLeft < screenshot.right &&
                    imgRight > screenshot.left &&
                    imgTop < screenshot.bottom &&
                    imgBottom > screenshot.top);
        });
    }


    function getBlobs(screenshots) {
        return screenshots.map(function(screenshot) {
            var dataURI = screenshot.canvas.toDataURL();

            // convert base64 to raw binary data held in a string
            // doesn't handle URLEncoded DataURIs
            var byteString = atob(dataURI.split(',')[1]);

            // separate out the mime component
            var mimeString = dataURI.split(',')[0].split(':')[1].split(';')[0];

            // write the bytes of the string to an ArrayBuffer
            var ab = new ArrayBuffer(byteString.length);
            var ia = new Uint8Array(ab);
            for (var i = 0; i < byteString.length; i++) {
                ia[i] = byteString.charCodeAt(i);
            }

            // create a blob for writing to a file
            var blob = new Blob([ab], {type: mimeString});
            return blob;
        });
    }


    async function _pruneOldFiles(root, maxAgeMs) {
        var now = Date.now();
        for await (var entry of root.values()) {
            if (entry.kind === 'file') {
                try {
                    var file = await entry.getFile();
                    if (now - file.lastModified > maxAgeMs) {
                        await root.removeEntry(entry.name);
                    }
                } catch (e) {
                    // ignore individual cleanup errors
                }
            }
        }
    }


    function saveBlob(blob, filename, index, callback, errback) {
        filename = _addFilenameSuffix(filename, index);

        (async function() {
            var root = await navigator.storage.getDirectory();
            await _pruneOldFiles(root, 10 * 60 * 1000);
            var fileHandle = await root.getFileHandle(filename, {create: true});
            var writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();

            var viewerUrl = (chrome.runtime.getURL('result.html') +
                             '?file=' + encodeURIComponent(filename));
            callback(viewerUrl);
        })().catch(errback);
    }


    function _addFilenameSuffix(filename, index) {
        if (!index) {
            return filename;
        }
        var sp = filename.split('.');
        var ext = sp.pop();
        return sp.join('.') + '-' + (index + 1) + '.' + ext;
    }


    function captureToBlobs(tab, callback, errback, progress, splitnotifier) {
        var loaded = false,
            screenshots = [],
            timeout = 3000,
            timedOut = false,
            noop = function() {};

        callback = callback || noop;
        errback = errback || noop;
        progress = progress || noop;

        if (!isValidUrl(tab.url)) {
            errback('invalid url');
            return;
        }

        function onMessage(request, sender, sendResponse) {
            if (request.msg === 'capture') {
                progress(request.complete);
                capture(request, screenshots, sendResponse, splitnotifier, function(err) {
                    chrome.runtime.onMessage.removeListener(onMessage);
                    errback(err);
                });

                // If you want to asynchronously use sendResponse, add return true;
                // to the onMessage event handler.
                return true;
            } else {
                console.error('Unknown message received from content script: ' + request.msg);
                chrome.runtime.onMessage.removeListener(onMessage);
                errback('internal error');
                return false;
            }
        }

        chrome.runtime.onMessage.addListener(onMessage);

        chrome.scripting.executeScript(
            {target: {tabId: tab.id}, files: ['page.js']},
            function() {
                if (chrome.runtime.lastError) {
                    loaded = true;
                    chrome.runtime.onMessage.removeListener(onMessage);
                    errback(chrome.runtime.lastError.message);
                    return;
                }
                if (timedOut) {
                    console.error('Timed out too early while waiting for ' +
                                  'chrome.scripting.executeScript. Try increasing the timeout.');
                } else {
                    loaded = true;
                    progress(0);

                    initiateCapture(tab, function() {
                        chrome.runtime.onMessage.removeListener(onMessage);
                        callback(getBlobs(screenshots));
                    });
                }
            }
        );

        window.setTimeout(function() {
            if (!loaded) {
                timedOut = true;
                chrome.runtime.onMessage.removeListener(onMessage);
                errback('execute timeout');
            }
        }, timeout);
    }


    function saveBlobs(blobs, filename, callback, errback) {
        var i = 0,
            len = blobs.length,
            filenames = [];

        (function doNext() {
            saveBlob(blobs[i], filename, i, function(url) {
                i++;
                filenames.push(url);
                i >= len ? callback(filenames, blobs) : doNext();
            }, errback);
        })();
    }


    function captureToFiles(tab, filename, callback, errback, progress, splitnotifier) {
        captureToBlobs(tab, function(blobs) {
            saveBlobs(blobs, filename, callback, errback);
        }, errback, progress, splitnotifier);
    }


    return {
        captureToBlobs: captureToBlobs,
        captureToFiles: captureToFiles,
        saveBlobs: saveBlobs
    };

})();
