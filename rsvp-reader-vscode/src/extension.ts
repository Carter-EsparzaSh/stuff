import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

let currentPanel: vscode.WebviewPanel | undefined = undefined;

export function activate(context: vscode.ExtensionContext) {
    // Command: Open Reader Panel
    context.subscriptions.push(
        vscode.commands.registerCommand('rsvp-reader.openReader', () => {
            createOrShowPanel(context);
        })
    );

    // Command: Read Current File
    context.subscriptions.push(
        vscode.commands.registerCommand('rsvp-reader.readCurrentFile', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                vscode.window.showWarningMessage('No active file to read');
                return;
            }

            const document = editor.document;
            const text = document.getText();
            const fileName = document.fileName.split(/[/\\]/).pop() || 'Untitled';

            if (!text.trim()) {
                vscode.window.showWarningMessage('File is empty');
                return;
            }

            createOrShowPanel(context);
            sendTextToPanel(text, fileName);
        })
    );

    // Command: Read Selection
    context.subscriptions.push(
        vscode.commands.registerCommand('rsvp-reader.readSelection', async () => {
            const editor = vscode.window.activeTextEditor;
            if (!editor) {
                vscode.window.showWarningMessage('No active editor');
                return;
            }

            const selection = editor.selection;
            const text = editor.document.getText(selection);

            if (!text.trim()) {
                vscode.window.showWarningMessage('No text selected');
                return;
            }

            createOrShowPanel(context);
            sendTextToPanel(text, 'Selection');
        })
    );

    // Command: Open PDF File
    context.subscriptions.push(
        vscode.commands.registerCommand('rsvp-reader.openPDF', async () => {
            const options: vscode.OpenDialogOptions = {
                canSelectMany: false,
                openLabel: 'Open PDF',
                filters: {
                    'PDF files': ['pdf'],
                    'Text files': ['txt'],
                    'All files': ['*']
                }
            };

            const fileUri = await vscode.window.showOpenDialog(options);
            if (fileUri && fileUri[0]) {
                const filePath = fileUri[0].fsPath;
                const fileName = path.basename(filePath);
                const ext = path.extname(filePath).toLowerCase();

                createOrShowPanel(context);

                if (ext === '.pdf') {
                    // Read PDF as base64 and send to webview
                    try {
                        const pdfBuffer = fs.readFileSync(filePath);
                        const base64 = pdfBuffer.toString('base64');
                        sendPDFToPanel(base64, fileName);
                    } catch (err) {
                        vscode.window.showErrorMessage(`Error reading PDF: ${err}`);
                    }
                } else {
                    // Read as text
                    try {
                        const text = fs.readFileSync(filePath, 'utf-8');
                        sendTextToPanel(text, fileName);
                    } catch (err) {
                        vscode.window.showErrorMessage(`Error reading file: ${err}`);
                    }
                }
            }
        })
    );
}

function createOrShowPanel(context: vscode.ExtensionContext) {
    const column = vscode.window.activeTextEditor
        ? vscode.window.activeTextEditor.viewColumn
        : undefined;

    if (currentPanel) {
        currentPanel.reveal(column);
        return;
    }

    currentPanel = vscode.window.createWebviewPanel(
        'rsvpReader',
        'RSVP Reader',
        column || vscode.ViewColumn.One,
        {
            enableScripts: true,
            retainContextWhenHidden: true
        }
    );

    currentPanel.webview.html = getWebviewContent();

    currentPanel.onDidDispose(
        () => {
            currentPanel = undefined;
        },
        null,
        context.subscriptions
    );

    // Handle messages from webview
    currentPanel.webview.onDidReceiveMessage(
        message => {
            switch (message.command) {
                case 'ready':
                    // Panel is ready
                    break;
                case 'error':
                    vscode.window.showErrorMessage(message.text);
                    break;
            }
        },
        undefined,
        context.subscriptions
    );
}

function sendTextToPanel(text: string, source: string) {
    if (currentPanel) {
        currentPanel.webview.postMessage({
            command: 'loadText',
            text: text,
            source: source
        });
    }
}

function sendPDFToPanel(base64: string, source: string) {
    if (currentPanel) {
        currentPanel.webview.postMessage({
            command: 'loadPDF',
            data: base64,
            source: source
        });
    }
}

function getWebviewContent(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' https://cdnjs.cloudflare.com; connect-src https://cdnjs.cloudflare.com;">
    <title>RSVP Reader</title>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: var(--vscode-font-family);
            background: var(--vscode-editor-background);
            color: var(--vscode-editor-foreground);
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            padding: 20px;
        }

        h1 {
            font-size: 1.8rem;
            margin-bottom: 5px;
            color: var(--vscode-textLink-foreground);
        }

        .subtitle {
            color: var(--vscode-descriptionForeground);
            margin-bottom: 20px;
            font-size: 0.9rem;
        }

        .source-info {
            background: var(--vscode-textBlockQuote-background);
            padding: 8px 15px;
            border-radius: 5px;
            margin-bottom: 15px;
            font-size: 0.85rem;
            border-left: 3px solid var(--vscode-textLink-foreground);
        }

        .container {
            display: flex;
            flex-direction: column;
            gap: 15px;
            flex: 1;
        }

        /* Loading indicator */
        .loading {
            display: none;
            align-items: center;
            justify-content: center;
            gap: 10px;
            padding: 15px;
            color: var(--vscode-textLink-foreground);
        }

        .loading.visible {
            display: flex;
        }

        .spinner {
            width: 20px;
            height: 20px;
            border: 2px solid var(--vscode-textBlockQuote-background);
            border-top-color: var(--vscode-textLink-foreground);
            border-radius: 50%;
            animation: spin 1s linear infinite;
        }

        @keyframes spin {
            to { transform: rotate(360deg); }
        }

        /* RSVP Display */
        .rsvp-display {
            background: #1e1e1e;
            border: 1px solid var(--vscode-input-border);
            border-radius: 10px;
            padding: 50px 30px;
            text-align: center;
            min-height: 220px;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            position: relative;
            cursor: pointer;
        }

        /* Focal point markers - top and bottom */
        .focal-marker {
            position: absolute;
            left: 50%;
            transform: translateX(-50%);
            width: 2px;
            height: 15px;
            background: #ff0000;
        }

        .focal-marker.top {
            top: 15px;
        }

        .focal-marker.bottom {
            bottom: 80px;
        }

        .rsvp-word {
            font-size: 4rem;
            font-weight: 700;
            letter-spacing: 3px;
            min-height: 80px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-family: 'Courier New', Courier, monospace;
            color: #ffffff;
        }

        /* ORP - The RED focal letter - KEY FEATURE OF RSVP */
        .rsvp-word .orp {
            color: #ff0000;
            font-weight: 900;
            text-shadow: 0 0 8px rgba(255, 0, 0, 0.4);
        }

        .progress-container {
            width: 100%;
            height: 5px;
            background: var(--vscode-progressBar-background);
            border-radius: 3px;
            margin-top: 25px;
            overflow: hidden;
        }

        .progress-bar {
            height: 100%;
            background: #ff0000;
            border-radius: 3px;
            transition: width 0.1s linear;
            width: 0%;
        }

        .word-counter {
            margin-top: 8px;
            color: var(--vscode-descriptionForeground);
            font-size: 0.85rem;
        }

        /* Controls */
        .controls {
            background: var(--vscode-input-background);
            border: 1px solid var(--vscode-input-border);
            border-radius: 10px;
            padding: 20px;
        }

        .wpm-control {
            margin-bottom: 20px;
        }

        .wpm-label {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 12px;
        }

        .wpm-value {
            background: var(--vscode-badge-background);
            color: var(--vscode-badge-foreground);
            padding: 5px 15px;
            border-radius: 15px;
            font-weight: 600;
        }

        .slider-container {
            display: flex;
            align-items: center;
            gap: 12px;
        }

        .slider-container span {
            color: var(--vscode-descriptionForeground);
            font-size: 0.85rem;
            min-width: 40px;
        }

        input[type="range"] {
            -webkit-appearance: none;
            flex: 1;
            height: 6px;
            border-radius: 3px;
            background: var(--vscode-scrollbarSlider-background);
            outline: none;
        }

        input[type="range"]::-webkit-slider-thumb {
            -webkit-appearance: none;
            width: 18px;
            height: 18px;
            border-radius: 50%;
            background: #ff0000;
            cursor: pointer;
        }

        input[type="range"]::-webkit-slider-thumb:hover {
            background: #ff3333;
        }

        .wpm-input-row {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-top: 12px;
            justify-content: center;
        }

        .wpm-input {
            width: 80px;
            padding: 6px 10px;
            border: 1px solid var(--vscode-input-border);
            border-radius: 5px;
            background: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            font-size: 1rem;
            text-align: center;
        }

        .wpm-input:focus {
            outline: 1px solid var(--vscode-focusBorder);
        }

        .playback-controls {
            display: flex;
            justify-content: center;
            gap: 10px;
            flex-wrap: wrap;
        }

        .btn {
            padding: 8px 18px;
            border: none;
            border-radius: 5px;
            font-size: 0.9rem;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 6px;
            font-family: inherit;
            transition: opacity 0.2s;
        }

        .btn-primary {
            background: #ff0000;
            color: #ffffff;
        }

        .btn-primary:hover {
            background: #cc0000;
        }

        .btn-secondary {
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
        }

        .btn-secondary:hover {
            background: var(--vscode-button-secondaryHoverBackground);
        }

        .btn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }

        /* Shortcuts */
        .shortcuts {
            margin-top: 15px;
            padding: 12px;
            background: var(--vscode-textBlockQuote-background);
            border-radius: 5px;
            font-size: 0.8rem;
            color: var(--vscode-descriptionForeground);
        }

        .shortcuts h4 {
            margin-bottom: 8px;
            color: var(--vscode-editor-foreground);
        }

        .shortcut-list {
            display: flex;
            flex-wrap: wrap;
            gap: 12px;
            justify-content: center;
        }

        kbd {
            background: var(--vscode-keybindingLabel-background);
            border: 1px solid var(--vscode-keybindingLabel-border);
            padding: 2px 6px;
            border-radius: 3px;
            font-family: monospace;
            font-size: 0.85em;
        }

        /* Instructions */
        .instructions {
            text-align: center;
            color: var(--vscode-descriptionForeground);
            padding: 20px;
        }

        .instructions p {
            margin-bottom: 10px;
        }

        .instructions code {
            background: var(--vscode-textCodeBlock-background);
            padding: 2px 6px;
            border-radius: 3px;
        }
    </style>
</head>
<body>
    <h1>RSVP Reader</h1>
    <p class="subtitle">Speed Reading for VS Code</p>

    <div class="container">
        <div class="source-info" id="sourceInfo">
            No text loaded - Use commands to load text or PDF
        </div>

        <!-- Loading indicator -->
        <div class="loading" id="loadingIndicator">
            <div class="spinner"></div>
            <span id="loadingText">Loading...</span>
        </div>

        <!-- RSVP Display -->
        <div class="rsvp-display" id="rsvpDisplay" title="Click to play/pause">
            <div class="focal-marker top"></div>
            <div class="focal-marker bottom"></div>
            <div class="rsvp-word" id="rsvpWord">Ready to read</div>
            <div class="progress-container">
                <div class="progress-bar" id="progressBar"></div>
            </div>
            <div class="word-counter" id="wordCounter">0 / 0 words</div>
        </div>

        <!-- Controls -->
        <div class="controls">
            <div class="wpm-control">
                <div class="wpm-label">
                    <span>Reading Speed</span>
                    <span class="wpm-value"><span id="wpmDisplay">300</span> WPM</span>
                </div>
                <div class="slider-container">
                    <span>50</span>
                    <input type="range" id="wpmSlider" min="50" max="1000" value="300" step="10">
                    <span>1000</span>
                </div>
                <div class="wpm-input-row">
                    <label for="wpmInput">Custom:</label>
                    <input type="number" id="wpmInput" class="wpm-input" min="10" max="2000" value="300">
                    <span>WPM</span>
                </div>
            </div>

            <div class="playback-controls">
                <button class="btn btn-secondary" id="prevBtn" disabled title="Previous word (Left Arrow)">
                    ⏮ Prev
                </button>
                <button class="btn btn-primary" id="playPauseBtn" disabled title="Play/Pause (Space)">
                    ▶ <span id="playPauseText">Play</span>
                </button>
                <button class="btn btn-secondary" id="nextBtn" disabled title="Next word (Right Arrow)">
                    Next ⏭
                </button>
                <button class="btn btn-secondary" id="resetBtn" disabled title="Reset (R)">
                    ↺ Reset
                </button>
            </div>
        </div>

        <!-- Instructions when no text loaded -->
        <div class="instructions" id="instructions">
            <p><strong>How to use:</strong></p>
            <p>1. Open a text file or select text in the editor</p>
            <p>2. Use <code>RSVP: Read Current File</code> or <code>RSVP: Read Selected Text</code></p>
            <p>3. Or use <code>RSVP: Open PDF File</code> to read a PDF</p>
            <p>4. Keyboard: <kbd>Ctrl+Alt+R</kbd> for file, <kbd>Ctrl+Shift+R</kbd> for selection</p>
        </div>

        <!-- Shortcuts -->
        <div class="shortcuts">
            <h4>Keyboard Shortcuts</h4>
            <div class="shortcut-list">
                <span><kbd>Space</kbd> Play/Pause</span>
                <span><kbd>←</kbd> Previous</span>
                <span><kbd>→</kbd> Next</span>
                <span><kbd>R</kbd> Reset</span>
                <span><kbd>↑</kbd> Faster</span>
                <span><kbd>↓</kbd> Slower</span>
            </div>
        </div>
    </div>

    <script>
        // Initialize PDF.js worker
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

        const vscode = acquireVsCodeApi();

        // State
        let words = [];
        let currentIndex = 0;
        let isPlaying = false;
        let intervalId = null;
        let wpm = 300;

        // DOM Elements
        const rsvpWord = document.getElementById('rsvpWord');
        const rsvpDisplay = document.getElementById('rsvpDisplay');
        const progressBar = document.getElementById('progressBar');
        const wordCounter = document.getElementById('wordCounter');
        const wpmSlider = document.getElementById('wpmSlider');
        const wpmInput = document.getElementById('wpmInput');
        const wpmDisplay = document.getElementById('wpmDisplay');
        const playPauseBtn = document.getElementById('playPauseBtn');
        const playPauseText = document.getElementById('playPauseText');
        const prevBtn = document.getElementById('prevBtn');
        const nextBtn = document.getElementById('nextBtn');
        const resetBtn = document.getElementById('resetBtn');
        const sourceInfo = document.getElementById('sourceInfo');
        const instructions = document.getElementById('instructions');
        const loadingIndicator = document.getElementById('loadingIndicator');
        const loadingText = document.getElementById('loadingText');

        function showLoading(text) {
            loadingText.textContent = text;
            loadingIndicator.classList.add('visible');
        }

        function hideLoading() {
            loadingIndicator.classList.remove('visible');
        }

        // Handle messages from extension
        window.addEventListener('message', async event => {
            const message = event.data;
            switch (message.command) {
                case 'loadText':
                    loadText(message.text, message.source);
                    break;
                case 'loadPDF':
                    await loadPDF(message.data, message.source);
                    break;
            }
        });

        async function loadPDF(base64Data, source) {
            showLoading('Loading PDF...');
            try {
                // Convert base64 to Uint8Array
                const binaryString = atob(base64Data);
                const bytes = new Uint8Array(binaryString.length);
                for (let i = 0; i < binaryString.length; i++) {
                    bytes[i] = binaryString.charCodeAt(i);
                }

                const pdf = await pdfjsLib.getDocument(bytes).promise;
                let fullText = '';
                const totalPages = pdf.numPages;

                for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
                    loadingText.textContent = 'Loading PDF... (page ' + pageNum + '/' + totalPages + ')';
                    const page = await pdf.getPage(pageNum);
                    const textContent = await page.getTextContent();
                    const pageText = textContent.items.map(item => item.str).join(' ');
                    fullText += pageText + ' ';
                }

                hideLoading();
                loadText(fullText, source);
            } catch (err) {
                hideLoading();
                sourceInfo.textContent = 'Error loading PDF: ' + err.message;
                vscode.postMessage({ command: 'error', text: 'Error loading PDF: ' + err.message });
            }
        }

        function loadText(text, source) {
            // Parse text into words
            words = text
                .replace(/[\\r\\n]+/g, ' ')
                .replace(/\\s+/g, ' ')
                .trim()
                .split(' ')
                .filter(word => word.length > 0);

            if (words.length === 0) {
                sourceInfo.textContent = 'No readable text found';
                return;
            }

            currentIndex = 0;
            sourceInfo.textContent = 'Source: ' + source + ' (' + words.length + ' words)';
            instructions.style.display = 'none';
            enableControls();
            updateDisplay();
        }

        function enableControls() {
            playPauseBtn.disabled = false;
            prevBtn.disabled = false;
            nextBtn.disabled = false;
            resetBtn.disabled = false;
        }

        function updateDisplay() {
            if (words.length === 0) {
                rsvpWord.textContent = 'Ready to read';
                return;
            }

            const word = words[currentIndex];
            rsvpWord.innerHTML = formatWordWithORP(word);

            // Update progress
            const progress = ((currentIndex + 1) / words.length) * 100;
            progressBar.style.width = progress + '%';
            wordCounter.textContent = (currentIndex + 1) + ' / ' + words.length + ' words';
        }

        // ORP - Optimal Recognition Point calculation
        // This determines which letter is shown in RED
        function getORPIndex(word) {
            const len = word.length;
            if (len <= 1) return 0;
            if (len <= 5) return 1;
            if (len <= 9) return 2;
            if (len <= 13) return 3;
            return 4;
        }

        function formatWordWithORP(word) {
            // Get the ORP index - this letter will be RED
            const orpIndex = getORPIndex(word);
            const before = word.substring(0, orpIndex);
            const orp = word.charAt(orpIndex);
            const after = word.substring(orpIndex + 1);
            // The ORP letter is bright RED - the key feature of RSVP
            return before + '<span class="orp">' + orp + '</span>' + after;
        }

        function play() {
            if (words.length === 0) return;

            isPlaying = true;
            playPauseText.textContent = 'Pause';
            playPauseBtn.innerHTML = '⏸ <span id="playPauseText">Pause</span>';

            const interval = 60000 / wpm;

            intervalId = setInterval(() => {
                currentIndex++;
                if (currentIndex >= words.length) {
                    pause();
                    currentIndex = words.length - 1;
                } else {
                    updateDisplay();
                }
            }, interval);
        }

        function pause() {
            isPlaying = false;
            playPauseText.textContent = 'Play';
            playPauseBtn.innerHTML = '▶ <span id="playPauseText">Play</span>';

            if (intervalId) {
                clearInterval(intervalId);
                intervalId = null;
            }
        }

        function togglePlayPause() {
            if (isPlaying) {
                pause();
            } else {
                if (currentIndex >= words.length - 1) {
                    currentIndex = 0;
                    updateDisplay();
                }
                play();
            }
        }

        function prev() {
            if (currentIndex > 0) {
                currentIndex--;
                updateDisplay();
            }
        }

        function next() {
            if (currentIndex < words.length - 1) {
                currentIndex++;
                updateDisplay();
            }
        }

        function reset() {
            pause();
            currentIndex = 0;
            updateDisplay();
        }

        function updateWPM(newWPM) {
            wpm = Math.max(10, Math.min(2000, newWPM));
            wpmSlider.value = Math.min(1000, wpm);
            wpmInput.value = wpm;
            wpmDisplay.textContent = wpm;

            if (isPlaying) {
                pause();
                play();
            }
        }

        // Event Listeners
        playPauseBtn.addEventListener('click', togglePlayPause);
        prevBtn.addEventListener('click', prev);
        nextBtn.addEventListener('click', next);
        resetBtn.addEventListener('click', reset);
        rsvpDisplay.addEventListener('click', () => {
            if (words.length > 0) togglePlayPause();
        });

        wpmSlider.addEventListener('input', (e) => {
            updateWPM(parseInt(e.target.value));
        });

        wpmInput.addEventListener('change', (e) => {
            updateWPM(parseInt(e.target.value) || 300);
        });

        wpmInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                updateWPM(parseInt(e.target.value) || 300);
                e.target.blur();
            }
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT') return;

            switch(e.key) {
                case ' ':
                    e.preventDefault();
                    togglePlayPause();
                    break;
                case 'ArrowLeft':
                    e.preventDefault();
                    prev();
                    break;
                case 'ArrowRight':
                    e.preventDefault();
                    next();
                    break;
                case 'r':
                case 'R':
                    e.preventDefault();
                    reset();
                    break;
                case 'ArrowUp':
                    e.preventDefault();
                    updateWPM(wpm + 25);
                    break;
                case 'ArrowDown':
                    e.preventDefault();
                    updateWPM(wpm - 25);
                    break;
            }
        });

        // Notify extension that webview is ready
        vscode.postMessage({ command: 'ready' });
    </script>
</body>
</html>`;
}

export function deactivate() {}
