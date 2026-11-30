(async function() {
    var params = new URLSearchParams(window.location.search);
    var filename = params.get('file');
    var autoCopied = params.get('copied') === '1';
    var filenameEl = document.getElementById('filename');
    var copyBtn = document.getElementById('copy');
    var downloadEl = document.getElementById('download');
    var imgEl = document.getElementById('capture');
    var errorEl = document.getElementById('error');

    function showError(msg) {
        imgEl.style.display = 'none';
        errorEl.textContent = msg;
        errorEl.style.display = 'block';
    }

    function flashCopyLabel(text) {
        copyBtn.textContent = text;
        window.setTimeout(function() {
            copyBtn.textContent = 'Copy Image';
        }, 2500);
    }

    if (!filename) {
        showError('No screenshot file specified.');
        return;
    }

    document.title = filename;
    filenameEl.textContent = filename;

    try {
        var root = await navigator.storage.getDirectory();
        var fileHandle = await root.getFileHandle(filename);
        var file = await fileHandle.getFile();
        var objectUrl = URL.createObjectURL(file);

        imgEl.src = objectUrl;
        downloadEl.href = objectUrl;
        downloadEl.download = filename;
        downloadEl.style.display = 'inline-block';

        if (navigator.clipboard && window.ClipboardItem) {
            copyBtn.style.display = 'inline-block';
            if (autoCopied) {
                flashCopyLabel('Copied to clipboard');
            }
            copyBtn.addEventListener('click', async function() {
                try {
                    await navigator.clipboard.write([
                        new ClipboardItem({ 'image/png': file })
                    ]);
                    flashCopyLabel('Copied to clipboard');
                } catch (err) {
                    flashCopyLabel('Copy failed');
                }
            });
        }
    } catch (err) {
        showError('Could not load screenshot: ' + (err && err.message ? err.message : err));
    }
})();
