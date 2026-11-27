/**
 * MisLRC - Motor de Creación y Sincronización Avanzada de Archivos LRC
 * Basado en las funcionalidades de LRCreator con diseño nativo de MisLRC.
 */

(function () {
  'use strict';

  // Estado de la aplicación
  const state = {
    audioLoaded: false,
    audioFile: null,
    audioUrl: null,
    metadata: {
      title: '',
      artist: ''
    },
    stanzas: [], // Array de { number: 1, lines: [ { id, globalIndex, stanzaIndex, text, time } ] }
    activeLineGlobalIndex: 0
  };

  // Elementos DOM
  const audioFileInput = document.getElementById('audioFileInput');
  const audioDropZone = document.getElementById('audioDropZone');
  const audioFileName = document.getElementById('audioFileName');
  const audioElement = document.getElementById('audioElement');
  const playerBar = document.getElementById('playerBar');

  const playPauseBtn = document.getElementById('playPauseBtn');
  const playPauseIcon = document.getElementById('playPauseIcon');
  const rewind3sBtn = document.getElementById('rewind3sBtn');
  const rewind5sBtn = document.getElementById('rewind5sBtn');
  const forward3sBtn = document.getElementById('forward3sBtn');
  const currentTimeLabel = document.getElementById('currentTimeLabel');
  const durationTimeLabel = document.getElementById('durationTimeLabel');
  const scrubberTrack = document.getElementById('scrubberTrack');
  const scrubberFill = document.getElementById('scrubberFill');
  const rateButtons = document.querySelectorAll('.btn-rate');

  // Metadatos
  const songTitle = document.getElementById('songTitle');
  const songArtist = document.getElementById('songArtist');
  const editMetaBtn = document.getElementById('editMetaBtn');
  const searchLyricsBtn = document.getElementById('searchLyricsBtn');

  // Letra y sincronización
  const lyricsFileInput = document.getElementById('lyricsFileInput');
  const clearLyricsBtn = document.getElementById('clearLyricsBtn');
  const rawLyricsInput = document.getElementById('rawLyricsInput');
  const processLyricsBtn = document.getElementById('processLyricsBtn');

  const syncActiveLineBtn = document.getElementById('syncActiveLineBtn');
  const prevLineBtn = document.getElementById('prevLineBtn');
  const nextLineBtn = document.getElementById('nextLineBtn');
  const clearAllTimestampsBtn = document.getElementById('clearAllTimestampsBtn');
  const stanzasContainer = document.getElementById('stanzasContainer');
  const lrcPreview = document.getElementById('lrcPreview');

  // Exportar y Guardar
  const downloadLrcBtn = document.getElementById('downloadLrcBtn');
  const downloadTxtBtn = document.getElementById('downloadTxtBtn');
  const btnSaveToDb = document.getElementById('btnSaveToDb');
  const saveFeedback = document.getElementById('saveFeedback');

  // Modal Metadatos
  const metaModal = document.getElementById('metaModal');
  const inputEditTitle = document.getElementById('inputEditTitle');
  const inputEditArtist = document.getElementById('inputEditArtist');
  const cancelEditMetaBtn = document.getElementById('cancelEditMetaBtn');
  const saveEditMetaBtn = document.getElementById('saveEditMetaBtn');

  // =========================================================================
  // Funciones de formato de tiempo
  // =========================================================================
  function formatTime(seconds, includeHundredths = true) {
    if (isNaN(seconds) || seconds === null || seconds < 0) {
      return includeHundredths ? '00:00.00' : '00:00';
    }
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');

    if (includeHundredths) {
      const hundredths = Math.floor((seconds % 1) * 100);
      const xx = String(hundredths).padStart(2, '0');
      return `${mm}:${ss}.${xx}`;
    }
    return `${mm}:${ss}`;
  }

  function formatTimeLRC(seconds) {
    if (seconds === null || isNaN(seconds)) return '';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const hundredths = Math.floor((seconds % 1) * 100);
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    const xx = String(hundredths).padStart(2, '0');
    return `[${mm}:${ss}.${xx}]`;
  }

  function getAllLinesFlattened() {
    const list = [];
    state.stanzas.forEach(s => {
      s.lines.forEach(l => list.push(l));
    });
    return list;
  }

  // =========================================================================
  // Extracción de metadatos de audio (ID3, Vorbis, M4A, WAV)
  // =========================================================================
  function readAudioMetadata(file) {
    return new Promise((resolve) => {
      const headerSlice = file.slice(0, Math.min(file.size, 512 * 1024));
      const reader = new FileReader();

      reader.onload = function (e) {
        const buffer = e.target.result;
        const view = new DataView(buffer);
        let meta = { title: '', artist: '' };

        // 1. ID3v2 (MP3)
        meta = parseID3v2(view, buffer);

        // 2. FLAC Vorbis
        if (!meta.title && !meta.artist) {
          meta = parseFLAC(view);
        }

        // 3. M4A / MP4
        if (!meta.title && !meta.artist) {
          meta = parseM4A(view);
        }

        // 4. WAV INFO
        if (!meta.title && !meta.artist) {
          meta = parseWAV(view);
        }

        // 5. ID3v1 (últimos 128 bytes)
        if ((!meta.title || !meta.artist) && file.size >= 128) {
          const tailReader = new FileReader();
          const tailSlice = file.slice(file.size - 128, file.size);
          tailReader.onload = function (te) {
            const tailView = new DataView(te.target.result);
            const v1 = parseID3v1(tailView);
            if (!meta.title && v1.title) meta.title = v1.title;
            if (!meta.artist && v1.artist) meta.artist = v1.artist;
            resolveWithFallbacks(meta, file, resolve);
          };
          tailReader.onerror = function () {
            resolveWithFallbacks(meta, file, resolve);
          };
          tailReader.readAsArrayBuffer(tailSlice);
          return;
        }

        resolveWithFallbacks(meta, file, resolve);
      };

      reader.onerror = function () {
        resolveWithFallbacks({ title: '', artist: '' }, file, resolve);
      };

      reader.readAsArrayBuffer(headerSlice);
    });
  }

  function parseID3v2(view, buffer) {
    let title = '';
    let artist = '';
    if (buffer.byteLength < 10) return { title, artist };

    if (view.getUint8(0) !== 0x49 || view.getUint8(1) !== 0x44 || view.getUint8(2) !== 0x33) {
      return { title, artist };
    }

    const majorVersion = view.getUint8(3);
    const flags = view.getUint8(5);
    const tagSize = ((view.getUint8(6) & 0x7f) << 21) |
                    ((view.getUint8(7) & 0x7f) << 14) |
                    ((view.getUint8(8) & 0x7f) << 7) |
                    (view.getUint8(9) & 0x7f);

    let offset = 10;
    if (flags & 0x40 && offset + 4 <= buffer.byteLength) {
      const extSize = majorVersion === 4
        ? ((view.getUint8(offset) & 0x7f) << 21) | ((view.getUint8(offset + 1) & 0x7f) << 14) | ((view.getUint8(offset + 2) & 0x7f) << 7) | (view.getUint8(offset + 3) & 0x7f)
        : view.getUint32(offset);
      offset += (majorVersion === 4 ? extSize : extSize + 4);
    }

    const maxEnd = Math.min(buffer.byteLength, 10 + tagSize);

    while (offset + (majorVersion === 2 ? 6 : 10) <= maxEnd) {
      let frameId = '';
      let frameSize = 0;

      if (majorVersion === 2) {
        frameId = String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2));
        frameSize = (view.getUint8(offset + 3) << 16) | (view.getUint8(offset + 4) << 8) | view.getUint8(offset + 5);
        offset += 6;
      } else {
        for (let i = 0; i < 4; i++) {
          const code = view.getUint8(offset + i);
          if (code >= 32 && code <= 126) frameId += String.fromCharCode(code);
        }
        if (majorVersion === 4) {
          frameSize = ((view.getUint8(offset + 4) & 0x7f) << 21) |
                      ((view.getUint8(offset + 5) & 0x7f) << 14) |
                      ((view.getUint8(offset + 6) & 0x7f) << 7) |
                      (view.getUint8(offset + 7) & 0x7f);
        } else {
          frameSize = view.getUint32(offset + 4);
        }
        offset += 10;
      }

      if (!frameId || frameId.charCodeAt(0) === 0 || frameSize <= 0 || offset + frameSize > buffer.byteLength) {
        break;
      }

      if (frameId === 'TIT2' || frameId === 'TT2') {
        const text = decodeTextFrame(view, offset, frameSize);
        if (text && !title) title = text;
      } else if (frameId === 'TPE1' || frameId === 'TP1') {
        const text = decodeTextFrame(view, offset, frameSize);
        if (text && !artist) artist = text;
      }

      offset += frameSize;
    }

    return { title, artist };
  }

  function decodeTextFrame(view, offset, size) {
    if (size <= 1) return '';
    const encoding = view.getUint8(offset);
    const data = new Uint8Array(view.buffer, view.byteOffset + offset + 1, size - 1);
    try {
      let decoder;
      if (encoding === 0) decoder = new TextDecoder('iso-8859-1');
      else if (encoding === 1) decoder = new TextDecoder('utf-16');
      else if (encoding === 2) decoder = new TextDecoder('utf-16be');
      else decoder = new TextDecoder('utf-8');

      return decoder.decode(data).replace(/\0+$/, '').replace(/^\0+/, '').trim();
    } catch (e) {
      return '';
    }
  }

  function parseID3v1(view) {
    let title = '';
    let artist = '';
    if (view.byteLength < 128) return { title, artist };
    const tag = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2));
    if (tag === 'TAG') {
      try {
        const rawTitle = new Uint8Array(view.buffer, view.byteOffset + 3, 30);
        const rawArtist = new Uint8Array(view.buffer, view.byteOffset + 33, 30);
        title = new TextDecoder('iso-8859-1').decode(rawTitle).replace(/\0+$/, '').trim();
        artist = new TextDecoder('iso-8859-1').decode(rawArtist).replace(/\0+$/, '').trim();
      } catch (e) {}
    }
    return { title, artist };
  }

  function parseFLAC(view) {
    let title = '';
    let artist = '';
    if (view.byteLength < 4) return { title, artist };
    const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    if (magic !== 'fLaC') return { title, artist };

    let offset = 4;
    let isLast = false;
    while (offset + 4 < view.byteLength && !isLast) {
      const header = view.getUint8(offset);
      isLast = (header & 0x80) !== 0;
      const blockType = header & 0x7f;
      const blockSize = (view.getUint8(offset + 1) << 16) | (view.getUint8(offset + 2) << 8) | view.getUint8(offset + 3);
      offset += 4;

      if (blockType === 4 && offset + blockSize <= view.byteLength) {
        let cur = offset;
        const vendorLen = view.getUint32(cur, true);
        cur += 4 + vendorLen;
        if (cur + 4 <= offset + blockSize) {
          const count = view.getUint32(cur, true);
          cur += 4;
          for (let i = 0; i < count; i++) {
            if (cur + 4 > offset + blockSize) break;
            const len = view.getUint32(cur, true);
            cur += 4;
            if (cur + len > offset + blockSize) break;
            const comment = new TextDecoder('utf-8').decode(new Uint8Array(view.buffer, view.byteOffset + cur, len));
            const eq = comment.indexOf('=');
            if (eq !== -1) {
              const k = comment.slice(0, eq).toUpperCase();
              const v = comment.slice(eq + 1).trim();
              if (k === 'TITLE' && !title) title = v;
              if (k === 'ARTIST' && !artist) artist = v;
            }
            cur += len;
          }
        }
      }
      offset += blockSize;
    }
    return { title, artist };
  }

  function parseM4A(view) {
    let title = '';
    let artist = '';
    const buffer = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    const searchAtom = (tagStr) => {
      const tagBytes = [tagStr.charCodeAt(0), tagStr.charCodeAt(1), tagStr.charCodeAt(2), tagStr.charCodeAt(3)];
      for (let i = 0; i < buffer.length - 16; i++) {
        if (buffer[i] === tagBytes[0] && buffer[i + 1] === tagBytes[1] && buffer[i + 2] === tagBytes[2] && buffer[i + 3] === tagBytes[3]) {
          for (let j = i + 4; j < Math.min(i + 120, buffer.length - 12); j++) {
            if (buffer[j] === 0x64 && buffer[j + 1] === 0x61 && buffer[j + 2] === 0x74 && buffer[j + 3] === 0x61) {
              const dataLen = (buffer[j - 4] << 24) | (buffer[j - 3] << 16) | (buffer[j - 2] << 8) | buffer[j - 1];
              const textOffset = j + 12;
              const textLen = Math.max(0, dataLen - 16);
              if (textOffset + textLen <= buffer.length) {
                return new TextDecoder('utf-8').decode(buffer.slice(textOffset, textOffset + textLen)).trim();
              }
            }
          }
        }
      }
      return '';
    };

    title = searchAtom('\xa9nam');
    artist = searchAtom('\xa9ART');
    return { title, artist };
  }

  function parseWAV(view) {
    let title = '';
    let artist = '';
    if (view.byteLength < 12) return { title, artist };
    const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
    if (riff !== 'RIFF' || wave !== 'WAVE') return { title, artist };

    let offset = 12;
    while (offset + 8 < view.byteLength) {
      const chunkId = String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
      const chunkSize = view.getUint32(offset + 4, true);
      offset += 8;

      if (chunkId === 'LIST' && offset + 4 <= view.byteLength) {
        const listType = String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
        if (listType === 'INFO') {
          let cur = offset + 4;
          const end = Math.min(offset + chunkSize, view.byteLength);
          while (cur + 8 < end) {
            const subId = String.fromCharCode(view.getUint8(cur), view.getUint8(cur + 1), view.getUint8(cur + 2), view.getUint8(cur + 3));
            const subSize = view.getUint32(cur + 4, true);
            cur += 8;
            if (cur + subSize <= end) {
              const text = new TextDecoder('utf-8').decode(new Uint8Array(view.buffer, view.byteOffset + cur, subSize)).replace(/\0+$/, '').trim();
              if (subId === 'INAM' && !title) title = text;
              if (subId === 'IART' && !artist) artist = text;
            }
            cur += subSize + (subSize % 2);
          }
        }
      }
      offset += chunkSize + (chunkSize % 2);
    }
    return { title, artist };
  }

  function resolveWithFallbacks(meta, file, resolve) {
    let { title, artist } = meta;

    if (!title || !artist) {
      let clean = file.name.replace(/\.[^/.]+$/, '');
      clean = clean.replace(/^[0-9]+[\s.\-_]+/, '');

      if (clean.includes(' - ')) {
        const parts = clean.split(' - ');
        if (!artist && !title) {
          artist = parts[0].trim();
          title = parts.slice(1).join(' - ').trim();
        } else if (!title) {
          title = parts[1].trim();
        } else if (!artist) {
          artist = parts[0].trim();
        }
      } else if (clean.includes('_')) {
        const parts = clean.split('_');
        if (!artist && !title && parts.length >= 2) {
          artist = parts[0].trim();
          title = parts.slice(1).join(' ').trim();
        }
      }

      if (!title) title = clean.trim() || 'Canción Desconocida';
      if (!artist) artist = 'Artista Desconocido';
    }

    resolve({ title, artist });
  }

  // =========================================================================
  // Manejo de Carga de Audio
  // =========================================================================
  audioFileInput.addEventListener('change', async function (e) {
    const file = e.target.files[0];
    if (!file) return;

    state.audioFile = file;
    audioFileName.textContent = file.name;
    audioDropZone.classList.add('loaded');

    // Extraer metadatos
    songTitle.textContent = 'Leyendo metadatos...';
    songArtist.textContent = 'Analizando archivo';
    const meta = await readAudioMetadata(file);
    state.metadata = meta;

    songTitle.textContent = meta.title;
    songArtist.textContent = meta.artist;
    editMetaBtn.style.display = 'inline-flex';

    // Habilitar botón de buscar letra en Google
    searchLyricsBtn.disabled = false;
    searchLyricsBtn.title = `Buscar letra de "${meta.title} - ${meta.artist}" en Google`;

    // Cargar fuente de audio
    if (state.audioUrl) {
      URL.revokeObjectURL(state.audioUrl);
    }
    state.audioUrl = URL.createObjectURL(file);
    audioElement.src = state.audioUrl;
    audioElement.load();

    // Desbloquear reproductor
    state.audioLoaded = true;
    playerBar.style.opacity = '1';
    playerBar.style.pointerEvents = 'auto';

    updateLrcPreview();
  });

  // Botón Buscar Letra en Google
  searchLyricsBtn.addEventListener('click', function () {
    const title = state.metadata.title.trim() || 'Canción';
    const artist = state.metadata.artist.trim() || '';
    const query = artist ? `Letra de ${title} - ${artist}` : `Letra de ${title}`;
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    window.open(searchUrl, '_blank', 'noopener,noreferrer');
  });

  // Editar Metadatos Manualmente
  editMetaBtn.addEventListener('click', function () {
    inputEditTitle.value = state.metadata.title;
    inputEditArtist.value = state.metadata.artist;
    metaModal.classList.remove('hidden');
  });

  cancelEditMetaBtn.addEventListener('click', function () {
    metaModal.classList.add('hidden');
  });

  saveEditMetaBtn.addEventListener('click', function () {
    const newTitle = inputEditTitle.value.trim() || 'Canción Desconocida';
    const newArtist = inputEditArtist.value.trim() || 'Artista Desconocido';
    state.metadata.title = newTitle;
    state.metadata.artist = newArtist;
    songTitle.textContent = newTitle;
    songArtist.textContent = newArtist;
    searchLyricsBtn.title = `Buscar letra de "${newTitle} - ${newArtist}" en Google`;
    metaModal.classList.add('hidden');
    updateLrcPreview();
  });

  // =========================================================================
  // Controles de Reproducción y Scrubber
  // =========================================================================
  playPauseBtn.addEventListener('click', togglePlayPause);

  function togglePlayPause() {
    if (!state.audioLoaded) return;
    if (audioElement.paused) {
      audioElement.play();
    } else {
      audioElement.pause();
    }
  }

  audioElement.addEventListener('play', function () {
    playPauseIcon.textContent = '⏸';
  });

  audioElement.addEventListener('pause', function () {
    playPauseIcon.textContent = '▶';
  });

  audioElement.addEventListener('timeupdate', function () {
    const current = audioElement.currentTime;
    const duration = audioElement.duration || 0;
    currentTimeLabel.textContent = formatTime(current, true);

    if (duration > 0) {
      const pct = (current / duration) * 100;
      scrubberFill.style.width = `${pct}%`;
    }
  });

  audioElement.addEventListener('loadedmetadata', function () {
    durationTimeLabel.textContent = formatTime(audioElement.duration, true);
  });

  scrubberTrack.addEventListener('click', function (e) {
    if (!state.audioLoaded || !audioElement.duration) return;
    const rect = scrubberTrack.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    audioElement.currentTime = ratio * audioElement.duration;
  });

  rewind3sBtn.addEventListener('click', function () {
    if (!state.audioLoaded) return;
    audioElement.currentTime = Math.max(0, audioElement.currentTime - 3);
  });

  rewind5sBtn.addEventListener('click', function () {
    if (!state.audioLoaded) return;
    audioElement.currentTime = Math.max(0, audioElement.currentTime - 5);
  });

  forward3sBtn.addEventListener('click', function () {
    if (!state.audioLoaded) return;
    audioElement.currentTime = Math.min(audioElement.duration || 0, audioElement.currentTime + 3);
  });

  rateButtons.forEach(btn => {
    btn.addEventListener('click', function () {
      rateButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const rate = parseFloat(btn.getAttribute('data-rate'));
      audioElement.playbackRate = rate;
    });
  });

  // =========================================================================
  // Procesamiento y Carga de Letras
  // =========================================================================
  processLyricsBtn.addEventListener('click', function () {
    const raw = rawLyricsInput.value;
    if (!raw.trim()) {
      alert('Por favor, escribe o pega la letra antes de procesar.');
      return;
    }
    parseAndLoadLyrics(raw);
  });

  clearLyricsBtn.addEventListener('click', function () {
    if (confirm('¿Deseas vaciar el texto de la letra?')) {
      rawLyricsInput.value = '';
    }
  });

  lyricsFileInput.addEventListener('change', function (e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (event) {
      const content = event.target.result;
      rawLyricsInput.value = content;

      // Extraer metadatos si vienen etiquetas [ti:...] o [ar:...]
      const titleMatch = content.match(/\[ti:(.*?)\]/i);
      const artistMatch = content.match(/\[ar:(.*?)\]/i);
      if (titleMatch && titleMatch[1].trim() && (!state.metadata.title || state.metadata.title === 'Canción Desconocida')) {
        state.metadata.title = titleMatch[1].trim();
        songTitle.textContent = state.metadata.title;
      }
      if (artistMatch && artistMatch[1].trim() && (!state.metadata.artist || state.metadata.artist === 'Artista Desconocido')) {
        state.metadata.artist = artistMatch[1].trim();
        songArtist.textContent = state.metadata.artist;
      }

      parseAndLoadLyrics(content);
    };
    reader.readAsText(file);
    lyricsFileInput.value = '';
  });

  function parseAndLoadLyrics(text) {
    const rawStanzas = text.split(/\r?\n\s*\r?\n/);
    const parsedStanzas = [];
    let lineCounter = 1;

    rawStanzas.forEach((stanzaBlock, stanzaIndex) => {
      const rawLines = stanzaBlock.split(/\r?\n/);
      const lines = [];

      rawLines.forEach(lineStr => {
        const trimmed = lineStr.trim();
        if (trimmed.length > 0) {
          let time = null;
          let cleanText = trimmed;
          const match = trimmed.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
          if (match) {
            const min = parseInt(match[1], 10);
            const sec = parseInt(match[2], 10);
            const ms = match[3] ? parseFloat('0.' + match[3]) : 0;
            time = min * 60 + sec + ms;
            cleanText = match[4].trim();
          }

          lines.push({
            id: `line_${lineCounter}`,
            globalIndex: lineCounter - 1,
            stanzaIndex: stanzaIndex + 1,
            text: cleanText,
            time: time
          });
          lineCounter++;
        }
      });

      if (lines.length > 0) {
        parsedStanzas.push({
          number: stanzaIndex + 1,
          lines: lines
        });
      }
    });

    state.stanzas = parsedStanzas;
    state.activeLineGlobalIndex = 0;
    renderStanzas();
    updateLrcPreview();
  }

  // =========================================================================
  // Renderizado de Estrofas y Filas de Versos
  // =========================================================================
  function renderStanzas() {
    stanzasContainer.innerHTML = '';

    if (state.stanzas.length === 0) {
      stanzasContainer.innerHTML = `
        <div style="padding:2.5rem 1rem; text-align:center; color:var(--muted); font-size:0.9rem;">
          Aún no has cargado estrofas. Escribe o pega la letra en el Paso 2 y pulsa <strong>"Separar en Estrofas"</strong>.
        </div>
      `;
      return;
    }

    state.stanzas.forEach((stanza) => {
      const card = document.createElement('div');
      card.className = 'stanza-card';

      const cardHeader = document.createElement('div');
      cardHeader.className = 'stanza-header';
      cardHeader.innerHTML = `
        <span class="stanza-badge">ESTROFA ${String(stanza.number).padStart(2, '0')}</span>
        <span style="font-size:0.75rem; color:var(--muted);">${stanza.lines.length} verso${stanza.lines.length === 1 ? '' : 's'}</span>
      `;
      card.appendChild(cardHeader);

      const linesList = document.createElement('div');
      linesList.className = 'stanza-lines-list';

      stanza.lines.forEach((line, lineIdx) => {
        const row = document.createElement('div');
        row.className = 'lyric-line-row';
        row.id = `dom_${line.id}`;
        if (line.globalIndex === state.activeLineGlobalIndex) {
          row.classList.add('active-line');
        }

        // Número de índice
        const indexSpan = document.createElement('span');
        indexSpan.className = 'line-index';
        indexSpan.textContent = line.globalIndex + 1;
        row.appendChild(indexSpan);

        // Badge de marca de tiempo (Click para saltar y escuchar)
        const timeBadge = document.createElement('button');
        timeBadge.type = 'button';
        timeBadge.className = 'line-time-badge';
        timeBadge.title = 'Haz clic para reproducir este verso';
        if (line.time !== null) {
          timeBadge.textContent = formatTimeLRC(line.time);
          timeBadge.classList.add('has-time');
        } else {
          timeBadge.textContent = '[ --:--.-- ]';
        }

        timeBadge.addEventListener('click', function (e) {
          e.stopPropagation();
          if (line.time !== null && state.audioLoaded) {
            audioElement.currentTime = line.time;
            if (audioElement.paused) audioElement.play();
          }
          setActiveLine(line.globalIndex);
        });
        row.appendChild(timeBadge);

        // Campo de texto editable
        const textInput = document.createElement('input');
        textInput.type = 'text';
        textInput.className = 'line-text-input';
        textInput.value = line.text;
        textInput.placeholder = 'Escribe el verso aquí...';
        textInput.addEventListener('input', function () {
          line.text = textInput.value;
          syncRawLyricsFromStanzas();
          updateLrcPreview();
        });
        textInput.addEventListener('focus', function () {
          setActiveLine(line.globalIndex);
        });
        row.appendChild(textInput);

        // Menú desplegable ≡
        const menuContainer = document.createElement('div');
        menuContainer.className = 'verb-menu-container';

        const menuTrigger = document.createElement('button');
        menuTrigger.type = 'button';
        menuTrigger.className = 'btn-verb-menu';
        menuTrigger.textContent = '≡';
        menuTrigger.title = 'Opciones del verso (Añadir arriba, abajo, eliminar)';

        const dropdown = document.createElement('div');
        dropdown.className = 'verb-dropdown';

        // 1. Añadir arriba
        const itemAddUp = document.createElement('button');
        itemAddUp.type = 'button';
        itemAddUp.className = 'verb-dropdown-item';
        itemAddUp.innerHTML = '<span>➕⬆</span> Añadir arriba';
        itemAddUp.addEventListener('click', function (e) {
          e.stopPropagation();
          closeAllVerbMenus();
          insertLine(stanza, lineIdx, 'above');
        });
        dropdown.appendChild(itemAddUp);

        // 2. Añadir abajo
        const itemAddDown = document.createElement('button');
        itemAddDown.type = 'button';
        itemAddDown.className = 'verb-dropdown-item';
        itemAddDown.innerHTML = '<span>➕⬇</span> Añadir abajo';
        itemAddDown.addEventListener('click', function (e) {
          e.stopPropagation();
          closeAllVerbMenus();
          insertLine(stanza, lineIdx, 'below');
        });
        dropdown.appendChild(itemAddDown);

        // 3. Eliminar verso
        const itemDelete = document.createElement('button');
        itemDelete.type = 'button';
        itemDelete.className = 'verb-dropdown-item danger';
        itemDelete.innerHTML = '<span>🗑</span> Eliminar verso';
        itemDelete.addEventListener('click', function (e) {
          e.stopPropagation();
          closeAllVerbMenus();
          deleteLine(stanza, lineIdx);
        });
        dropdown.appendChild(itemDelete);

        menuTrigger.addEventListener('click', function (e) {
          e.stopPropagation();
          const isOpen = dropdown.classList.contains('show');
          closeAllVerbMenus();
          if (!isOpen) {
            dropdown.classList.add('show');
            menuTrigger.classList.add('active');
          }
        });

        menuContainer.appendChild(menuTrigger);
        menuContainer.appendChild(dropdown);
        row.appendChild(menuContainer);

        // Acciones rápidas de tiempo
        const actionsGroup = document.createElement('div');
        actionsGroup.className = 'line-actions';

        // ⏱ Asignar tiempo actual
        const stampBtn = document.createElement('button');
        stampBtn.type = 'button';
        stampBtn.className = 'btn-line-action';
        stampBtn.innerHTML = '⏱';
        stampBtn.title = 'Asignar tiempo actual del audio a este verso';
        stampBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          stampLineWithTime(line, audioElement.currentTime);
          setActiveLine(line.globalIndex + 1);
        });
        actionsGroup.appendChild(stampBtn);

        // -0.1s
        const minusBtn = document.createElement('button');
        minusBtn.type = 'button';
        minusBtn.className = 'btn-line-action';
        minusBtn.textContent = '-.1s';
        minusBtn.title = 'Retrasar marca 0.1s';
        minusBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          if (line.time !== null) {
            stampLineWithTime(line, Math.max(0, line.time - 0.1));
          }
        });
        actionsGroup.appendChild(minusBtn);

        // +0.1s
        const plusBtn = document.createElement('button');
        plusBtn.type = 'button';
        plusBtn.className = 'btn-line-action';
        plusBtn.textContent = '+.1s';
        plusBtn.title = 'Adelantar marca 0.1s';
        plusBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          if (line.time !== null) {
            stampLineWithTime(line, line.time + 0.1);
          }
        });
        actionsGroup.appendChild(plusBtn);

        // ⏪ Escuchar 1.5s antes
        const listenBtn = document.createElement('button');
        listenBtn.type = 'button';
        listenBtn.className = 'btn-line-action';
        listenBtn.innerHTML = '⏪';
        listenBtn.title = 'Escuchar 1.5s antes de esta marca para verificar';
        listenBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          if (line.time !== null && state.audioLoaded) {
            audioElement.currentTime = Math.max(0, line.time - 1.5);
            if (audioElement.paused) audioElement.play();
          }
          setActiveLine(line.globalIndex);
        });
        actionsGroup.appendChild(listenBtn);

        // ✖ Borrar marca
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-line-action btn-del';
        delBtn.innerHTML = '✖';
        delBtn.title = 'Borrar marca de tiempo de este verso';
        delBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          line.time = null;
          timeBadge.textContent = '[ --:--.-- ]';
          timeBadge.classList.remove('has-time');
          updateLrcPreview();
        });
        actionsGroup.appendChild(delBtn);

        row.appendChild(actionsGroup);
        linesList.appendChild(row);
      });

      card.appendChild(linesList);
      stanzasContainer.appendChild(card);
    });

    scrollActiveLineIntoView();
  }

  // =========================================================================
  // Manejo de Inserción y Eliminación de Líneas
  // =========================================================================
  function insertLine(stanza, lineIndexInStanza, position) {
    const insertIdx = position === 'above' ? lineIndexInStanza : lineIndexInStanza + 1;
    const newLineId = `line_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const newLine = {
      id: newLineId,
      globalIndex: 0,
      stanzaIndex: stanza.number,
      text: '',
      time: null
    };

    stanza.lines.splice(insertIdx, 0, newLine);
    recalculateIndices();

    const allLines = getAllLinesFlattened();
    const newGlobalIdx = allLines.findIndex(l => l.id === newLineId);
    if (newGlobalIdx !== -1) {
      state.activeLineGlobalIndex = newGlobalIdx;
    }

    renderStanzas();
    syncRawLyricsFromStanzas();
    updateLrcPreview();

    setTimeout(() => {
      const row = document.getElementById(`dom_${newLineId}`);
      if (row) {
        const input = row.querySelector('.line-text-input');
        if (input) input.focus();
      }
    }, 50);
  }

  function deleteLine(stanza, lineIndexInStanza) {
    stanza.lines.splice(lineIndexInStanza, 1);

    if (stanza.lines.length === 0) {
      const sIdx = state.stanzas.indexOf(stanza);
      if (sIdx !== -1) {
        state.stanzas.splice(sIdx, 1);
        state.stanzas.forEach((s, idx) => {
          s.number = idx + 1;
          s.lines.forEach(l => l.stanzaIndex = s.number);
        });
      }
    }

    recalculateIndices();

    const allLines = getAllLinesFlattened();
    if (state.activeLineGlobalIndex >= allLines.length) {
      state.activeLineGlobalIndex = Math.max(0, allLines.length - 1);
    }

    renderStanzas();
    syncRawLyricsFromStanzas();
    updateLrcPreview();
  }

  function recalculateIndices() {
    let counter = 0;
    state.stanzas.forEach(s => {
      s.lines.forEach(l => {
        l.globalIndex = counter++;
      });
    });
  }

  function syncRawLyricsFromStanzas() {
    if (state.stanzas.length === 0) {
      rawLyricsInput.value = '';
      return;
    }
    const text = state.stanzas.map(s => {
      return s.lines.map(l => {
        const timeTag = l.time !== null ? formatTimeLRC(l.time) : '';
        return `${timeTag}${l.text}`;
      }).join('\n');
    }).join('\n\n');
    rawLyricsInput.value = text;
  }

  function stampLineWithTime(line, seconds) {
    line.time = seconds;
    const row = document.getElementById(`dom_${line.id}`);
    if (row) {
      const badge = row.querySelector('.line-time-badge');
      if (badge) {
        badge.textContent = formatTimeLRC(seconds);
        badge.classList.add('has-time');
      }
    }
    updateLrcPreview();
  }

  function setActiveLine(globalIndex) {
    const allLines = getAllLinesFlattened();
    if (allLines.length === 0) return;

    const oldRow = document.querySelector('.lyric-line-row.active-line');
    if (oldRow) oldRow.classList.remove('active-line');

    state.activeLineGlobalIndex = Math.max(0, Math.min(allLines.length - 1, globalIndex));
    const targetLine = allLines[state.activeLineGlobalIndex];
    if (targetLine) {
      const targetRow = document.getElementById(`dom_${targetLine.id}`);
      if (targetRow) {
        targetRow.classList.add('active-line');
        scrollActiveLineIntoView();
      }
    }
  }

  function scrollActiveLineIntoView() {
    const activeRow = document.querySelector('.lyric-line-row.active-line');
    if (activeRow) {
      activeRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function closeAllVerbMenus() {
    document.querySelectorAll('.verb-dropdown.show').forEach(m => m.classList.remove('show'));
    document.querySelectorAll('.btn-verb-menu.active').forEach(b => b.classList.remove('active'));
  }

  window.addEventListener('click', function (e) {
    if (!e.target.closest('.verb-menu-container')) {
      closeAllVerbMenus();
    }
  });

  // =========================================================================
  // Acciones de Sincronización y Atajos de Teclado
  // =========================================================================
  syncActiveLineBtn.addEventListener('click', triggerSyncActiveLine);

  function triggerSyncActiveLine() {
    if (!state.audioLoaded) {
      alert('Debes cargar una canción en el Paso 1 antes de sincronizar.');
      return;
    }

    const allLines = getAllLinesFlattened();
    if (allLines.length === 0) {
      alert('Debes cargar la letra primero en el Paso 2.');
      return;
    }

    if (audioElement.paused) {
      audioElement.play();
    }

    const currentLine = allLines[state.activeLineGlobalIndex];
    if (currentLine) {
      stampLineWithTime(currentLine, audioElement.currentTime);

      if (state.activeLineGlobalIndex < allLines.length - 1) {
        setActiveLine(state.activeLineGlobalIndex + 1);
      }
    }
  }

  prevLineBtn.addEventListener('click', function () {
    setActiveLine(state.activeLineGlobalIndex - 1);
  });

  nextLineBtn.addEventListener('click', function () {
    setActiveLine(state.activeLineGlobalIndex + 1);
  });

  clearAllTimestampsBtn.addEventListener('click', function () {
    if (confirm('¿Estás seguro de que deseas borrar TODAS las marcas de tiempo?')) {
      const allLines = getAllLinesFlattened();
      allLines.forEach(l => l.time = null);
      renderStanzas();
      updateLrcPreview();
    }
  });

  // Atajos globales
  window.addEventListener('keydown', function (e) {
    const tag = e.target.tagName.toLowerCase();
    if (tag === 'textarea' || (tag === 'input' && e.target.type === 'text')) {
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      triggerSyncActiveLine();
    } else if (e.code === 'ArrowUp') {
      e.preventDefault();
      setActiveLine(state.activeLineGlobalIndex - 1);
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      setActiveLine(state.activeLineGlobalIndex + 1);
    }
  });

  // =========================================================================
  // Vista Previa LRC en Tiempo Real
  // =========================================================================
  function buildLrcContent() {
    const title = state.metadata.title.trim() || 'Canción';
    const artist = state.metadata.artist.trim() || 'Artista';

    let content = `[ti:${title}]\n[ar:${artist}]\n[by:MisLRC]\n\n`;

    state.stanzas.forEach((stanza, sIdx) => {
      stanza.lines.forEach((line) => {
        const timeTag = line.time !== null ? formatTimeLRC(line.time) : '[00:00.00]';
        content += `${timeTag}${line.text}\n`;
      });
      if (sIdx < state.stanzas.length - 1) {
        content += '\n';
      }
    });

    return content;
  }

  function updateLrcPreview() {
    if (state.stanzas.length === 0) {
      const title = state.metadata.title.trim() || 'Canción';
      const artist = state.metadata.artist.trim() || 'Artista';
      lrcPreview.textContent = `[ti:${title}]\n[ar:${artist}]\n[by:MisLRC]\n\n(Las líneas sincronizadas aparecerán aquí en tiempo real)`;
      return;
    }
    lrcPreview.textContent = buildLrcContent();
  }

  // =========================================================================
  // Descarga y Subida a Base de Datos
  // =========================================================================
  downloadLrcBtn.addEventListener('click', function () {
    const allLines = getAllLinesFlattened();
    if (allLines.length === 0) {
      alert('No hay letra cargada para descargar.');
      return;
    }
    const title = state.metadata.title.trim() || 'Cancion';
    const artist = state.metadata.artist.trim() || 'Artista';
    const filename = `${artist} - ${title}.lrc`.replace(/[\\/:*?"<>|]/g, '_');
    triggerFileDownload(filename, buildLrcContent(), 'text/plain;charset=utf-8');
  });

  downloadTxtBtn.addEventListener('click', function () {
    const allLines = getAllLinesFlattened();
    if (allLines.length === 0) {
      alert('No hay letra cargada para descargar.');
      return;
    }
    const title = state.metadata.title.trim() || 'Cancion';
    const artist = state.metadata.artist.trim() || 'Artista';

    let content = `Título: ${title}\nArtista: ${artist}\nGenerado con MisLRC\n\n`;
    state.stanzas.forEach((stanza, sIdx) => {
      content += `[Estrofa ${stanza.number}]\n`;
      stanza.lines.forEach((line) => {
        const timeTag = line.time !== null ? formatTimeLRC(line.time) + ' ' : '';
        content += `${timeTag}${line.text}\n`;
      });
      if (sIdx < state.stanzas.length - 1) {
        content += '\n';
      }
    });

    const filename = `${artist} - ${title}.txt`.replace(/[\\/:*?"<>|]/g, '_');
    triggerFileDownload(filename, content, 'text/plain;charset=utf-8');
  });

  function triggerFileDownload(filename, text, mimeType) {
    const blob = new Blob([text], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // Subir a la Base de Datos de MisLRC
  btnSaveToDb.addEventListener('click', async function () {
    const allLines = getAllLinesFlattened();
    if (allLines.length === 0) {
      saveFeedback.textContent = 'Carga y sincroniza la letra antes de subir.';
      return;
    }

    if (!IS_AUTHENTICATED) {
      saveFeedback.innerHTML = `Debes <a href="${LOGIN_URL}" style="color:var(--accent); text-decoration:underline;">iniciar sesión</a> para subir letras a la base de datos. (Puedes descargar el archivo libremente sin iniciar sesión).`;
      return;
    }

    const title = state.metadata.title.trim() || 'Canción';
    const artist = state.metadata.artist.trim() || 'Artista';
    const fileNameLrc = `${artist} - ${title}.lrc`.replace(/[\\/:*?"<>|]/g, '_');

    btnSaveToDb.disabled = true;
    saveFeedback.textContent = 'Subiendo a MisLRC...';

    const formData = new FormData();
    formData.append('nombre', fileNameLrc);
    formData.append('contenido', buildLrcContent());

    try {
      const response = await fetch(GUARDAR_URL, {
        method: 'POST',
        body: formData,
        headers: { 'X-CSRFToken': CSRF }
      });

      if (response.status === 401) {
        saveFeedback.innerHTML = `Debes <a href="${LOGIN_URL}" style="color:var(--accent); text-decoration:underline;">iniciar sesión</a> para subir.`;
        btnSaveToDb.disabled = false;
      } else if (response.ok) {
        saveFeedback.textContent = '¡Letra subida exitosamente a la base de datos de MisLRC!';
        btnSaveToDb.textContent = '✓ Subido';
      } else {
        saveFeedback.textContent = 'Ocurrió un error al intentar subir la letra.';
        btnSaveToDb.disabled = false;
      }
    } catch (err) {
      saveFeedback.textContent = 'Error de conexión al subir.';
      btnSaveToDb.disabled = false;
    }
  });

})();
