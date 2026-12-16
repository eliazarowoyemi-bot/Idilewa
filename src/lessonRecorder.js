const RECORDING_MIME_TYPES = [
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm',
];

export const SEGMENT_MS = 120_000;
export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;
export const FRAME_MS = 66;

export function pickMimeType(isSupported) {
  for (const type of RECORDING_MIME_TYPES) {
    if (isSupported(type)) return type;
  }
  return '';
}

// Gallery layout for the recording canvas: 1, 2, 3-4, 5-6, then a 3x3 grid.
export function gridFor(count) {
  const total = Math.max(1, Math.min(9, Number(count) || 1));
  if (total === 1) return { columns: 1, rows: 1 };
  if (total === 2) return { columns: 2, rows: 1 };
  if (total <= 4) return { columns: 2, rows: 2 };
  if (total <= 6) return { columns: 3, rows: 2 };
  return { columns: 3, rows: 3 };
}

export function tileBox(index, count, width, height, gap = 12) {
  const { columns, rows } = gridFor(count);
  const cellWidth = (width - gap * (columns + 1)) / columns;
  const cellHeight = (height - gap * (rows + 1)) / rows;
  const column = index % columns;
  const row = Math.floor(index / columns);
  return {
    x: gap + column * (cellWidth + gap),
    y: gap + row * (cellHeight + gap),
    width: cellWidth,
    height: cellHeight,
  };
}

export function bytesLabel(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function durationLabel(totalSeconds) {
  const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

export function recorderSupported(scope = globalThis) {
  return Boolean(scope?.MediaRecorder && scope?.HTMLCanvasElement && typeof scope.MediaRecorder.isTypeSupported === 'function');
}

function drawCover(context, video, box) {
  const sourceWidth = video.videoWidth || 0;
  const sourceHeight = video.videoHeight || 0;
  if (!sourceWidth || !sourceHeight) return false;
  const scale = Math.max(box.width / sourceWidth, box.height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  context.drawImage(
    video,
    box.x + (box.width - drawWidth) / 2,
    box.y + (box.height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
  return true;
}

function paintTile(context, tile, box) {
  context.save();
  context.fillStyle = '#0f2a20';
  context.fillRect(box.x, box.y, box.width, box.height);
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();

  const video = tile?.video;
  const drewVideo = video && video.readyState >= 2 && !video.paused ? drawCover(context, video, box) : false;
  if (!drewVideo) {
    context.fillStyle = '#1b4332';
    context.fillRect(box.x, box.y, box.width, box.height);
    context.fillStyle = '#f8fafc';
    context.font = '600 64px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(tile?.initials || '?', box.x + box.width / 2, box.y + box.height / 2);
  }

  const label = tile?.name || '';
  if (label) {
    const labelHeight = 42;
    context.fillStyle = 'rgba(15, 42, 32, 0.72)';
    context.fillRect(box.x, box.y + box.height - labelHeight, box.width, labelHeight);
    context.fillStyle = '#f8fafc';
    context.font = '600 22px system-ui, sans-serif';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillText(label, box.x + 16, box.y + box.height - labelHeight / 2);
  }
  context.restore();
}

// Records the lesson gallery plus everyone's microphone into rotating webm parts.
export function createLessonRecorder({
  canvas,
  getTiles,
  getAudioStreams,
  onSegment,
  onError = () => {},
  segmentMs = SEGMENT_MS,
  mimeType = '',
}) {
  let recorder = null;
  let capture = null;
  let mixedStream = null;
  let audioContext = null;
  let frameTimer = null;
  let partTimer = null;
  let index = 0;
  let active = false;
  let partStartedAt = 0;

  const context = canvas.getContext('2d');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  function paint() {
    if (!context) return;
    context.fillStyle = '#0b1f18';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const tiles = typeof getTiles === 'function' ? getTiles() : [];
    const list = Array.isArray(tiles) ? tiles.slice(0, 9) : [];
    list.forEach((tile, position) => {
      paintTile(context, tile, tileBox(position, list.length, canvas.width, canvas.height));
    });
  }

  function mixAudio() {
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) return null;
    audioContext = new AudioContextClass();
    if (audioContext.state === 'suspended') void audioContext.resume().catch(() => {});
    const destination = audioContext.createMediaStreamDestination();
    const streams = typeof getAudioStreams === 'function' ? getAudioStreams() : [];
    for (const stream of Array.isArray(streams) ? streams : []) {
      if (!stream || !stream.getAudioTracks().length) continue;
      try {
        const source = audioContext.createMediaStreamSource(stream);
        source.connect(destination);
      } catch (_) {
        // A muted or already-consumed stream cannot be mixed; the rest still records.
      }
    }
    return destination.stream;
  }

  // A suspended audio graph never emits samples, which stalls the muxer and
  // leaves an empty part. Record the picture on its own until audio can flow.
  function recordingStream() {
    const videoTracks = capture ? capture.getVideoTracks() : [];
    const audioTracks = audioContext?.state === 'running' && mixedStream
      ? mixedStream.getAudioTracks()
      : [];
    return new MediaStream([...videoTracks, ...audioTracks]);
  }

  function startPart() {
    index += 1;
    partStartedAt = Date.now();
    const chunks = [];
    if (audioContext?.state === 'suspended') void audioContext.resume().catch(() => {});
    try {
      recorder = new MediaRecorder(recordingStream(), {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 900_000,
        audioBitsPerSecond: 96_000,
      });
    } catch (error) {
      onError(error);
      stop();
      return;
    }
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      const type = recorder?.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunks, { type });
      const part = {
        index,
        blob,
        mimeType: type,
        startedAt: new Date(partStartedAt).toISOString(),
        endedAt: new Date().toISOString(),
        durationSeconds: Math.round((Date.now() - partStartedAt) / 1000),
      };
      if (blob.size > 0) onSegment(part);
      if (active) startPart();
      else cleanup();
    };
    recorder.start(1000);
    partTimer = setTimeout(() => {
      if (recorder && recorder.state === 'recording') recorder.stop();
    }, segmentMs);
  }

  function cleanup() {
    if (frameTimer) clearInterval(frameTimer);
    frameTimer = null;
    if (partTimer) clearTimeout(partTimer);
    partTimer = null;
    if (capture) capture.getVideoTracks().forEach((track) => track.stop());
    capture = null;
    if (mixedStream) mixedStream.getAudioTracks().forEach((track) => track.stop());
    mixedStream = null;
    if (audioContext) void audioContext.close().catch(() => {});
    audioContext = null;
    recorder = null;
  }

  function start() {
    if (active || typeof canvas?.captureStream !== 'function') return false;
    active = true;
    index = 0;
    paint();
    capture = canvas.captureStream(15);
    mixedStream = mixAudio();
    frameTimer = setInterval(paint, FRAME_MS);
    startPart();
    return true;
  }

  function stop() {
    active = false;
    if (partTimer) clearTimeout(partTimer);
    partTimer = null;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else cleanup();
  }

  return {
    start,
    stop,
    paint,
    get index() {
      return index;
    },
    get active() {
      return active;
    },
  };
}
