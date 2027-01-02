import { isSupabaseConfigured, supabase } from './supabaseClient.js';
import {
  MAX_CHAT_LENGTH,
  ROOM_CAPACITY,
  cameraLabel,
  canShareScreen,
  consentStatus,
  createPeerId,
  describeMediaError,
  describePeerState,
  describeRoomPhase,
  formatDuration,
  iceServers,
  iceRetryDelay,
  initials,
  isRoomMessage,
  nextCameraId,
  politeFor,
  presenterOf,
  readRoomId,
  roomChannelName,
  roomPhase,
  roomShareUrl,
  sanitizeName,
  shouldInitiate,
  showsVideo,
} from './liveRoomSignaling.js';
import {
  bytesLabel,
  createLessonRecorder,
  durationLabel,
  pickMimeType,
  recorderSupported,
} from './lessonRecorder.js';
import { ensureTracks, mostUsefulError, releaseTracks, trackOf, videoInputs } from './lessonMedia.js';
import { roomMode, zoomRoomSupported } from './zoomRoom.js';

// The bundler only inlines import.meta.env.VITE_* when each name is read
// statically. Handing the whole import.meta.env object to iceServers() ships an
// empty object instead, so the relay silently disappears from a production build.
const mediaEnv = {
  VITE_TURN_URL: import.meta.env?.VITE_TURN_URL,
  VITE_TURN_USERNAME: import.meta.env?.VITE_TURN_USERNAME,
  VITE_TURN_CREDENTIAL: import.meta.env?.VITE_TURN_CREDENTIAL,
};

const STYLE_ID = 'id-lesson-room-style';
const RETENTION_DAYS = 30;
const ROOT_ID = 'lesson-room-root';

const state = {
  phase: 'loading',
  room: null,
  roomId: '',
  panel: 'none',
  chat: [],
  joinedAt: 0,
  me: { id: createPeerId(), userId: '', name: 'Guest', mic: true, cam: true, screen: false, stream: null, error: '', pending: '' },
  peers: new Map(),
  screenTrack: null,
  screenStream: null,
  screenStopping: false,
  isHost: false,
  isTutor: false,
  isLearner: false,
  shareAsk: null,
  shareSource: '',
  browserNote: '',
  browserReason: '',
  hostRequest: null,
  devices: { video: [], audio: [] },
  deviceIds: storedDeviceIds(),
  pendingSince: 0,
  mediaRequest: null,
  channel: null,
  timer: 0,
  record: {
    ask: null,
    votes: [],
    active: false,
    auto: false,
    by: '',
    recordingId: '',
    startedAt: 0,
    consent: [],
    saving: 0,
    failed: 0,
    supported: true,
  },
};

const ICONS = {
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  micOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M4 4l16 16"/></svg>',
  cam: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="12" height="12" rx="3"/><path d="M15 11l6-3v8l-6-3z"/></svg>',
  camOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="12" height="12" rx="3"/><path d="M15 11l6-3v8l-6-3zM3 3l18 18"/></svg>',
  camFlip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9a8 8 0 0 1 13-3l3 3M20 15a8 8 0 0 1-13 3l-3-3"/><path d="M20 4v5h-5M4 20v-5h5"/></svg>',
  screen: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  people: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 6a3 3 0 0 1 0 6M18 20a5 5 0 0 0-2-4"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/></svg>',
  leave: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg>',
  record: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6"/></svg>',
  stopRecord: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function root() {
  return document.getElementById(ROOT_ID);
}

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    :root{--id-forest:#1b4332;--id-clay:#b08968;--id-ink:#0F172A;--id-muted:#475569;--id-canvas:#FAFAF9;--id-card:#FFFFFF;--id-well:#F3F4F6;--id-line:rgba(15,23,42,0.08);--id-ease:cubic-bezier(0.22,1,0.36,1)}
    html,body{margin:0;padding:0;background:var(--id-canvas);color:var(--id-ink);-webkit-text-size-adjust:100%;text-size-adjust:100%}
    body{font-family:"Nunito", sans-serif;line-height:1.5;-webkit-tap-highlight-color:transparent}
    button{font:inherit;color:inherit;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
    .room-root{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;box-sizing:border-box}
    .room-root [hidden]{display:none!important}
    .room-top{display:flex;align-items:center;gap:12px;padding:14px 20px;background:var(--id-card);border-bottom:1px solid var(--id-line);position:sticky;top:0;z-index:5;flex-wrap:wrap}
    .room-mark{width:38px;height:38px;border-radius:12px;background:var(--id-forest);color:#fff;display:grid;place-items:center;font-weight:700;flex:none}
    .room-brand{display:flex;flex-direction:column;min-width:0}
    .room-brand strong{font-size:16px;letter-spacing:-0.02em;line-height:1.2}
    .room-brand small{font-size:12px;color:var(--id-muted)}
    .room-meta{display:flex;align-items:center;gap:8px;margin-left:auto;flex-wrap:wrap}
    .room-pill{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:9999px;background:var(--id-well);color:var(--id-muted);font-size:12.5px;font-weight:650;white-space:nowrap}
    .room-pill .dot{width:8px;height:8px;border-radius:9999px;background:var(--id-clay)}
    .room-pill.is-open{background:#ecfdf3;color:#14532d}
    .room-pill.is-open .dot{background:#15803d;animation:roomPulse 1.8s var(--id-ease) infinite}
    .room-pill.is-ended{background:var(--id-well);color:var(--id-muted)}
    .room-rec{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:9999px;background:#fef3f2;color:#912018;font-size:12.5px;font-weight:700;white-space:nowrap}
    .room-rec .dot{width:8px;height:8px;border-radius:9999px;background:#b42318;animation:roomPulse 1.6s var(--id-ease) infinite}
    .room-rec b{font-variant-numeric:tabular-nums;font-weight:700}
    .ctrl.is-rec{border-color:#fecdca;background:#fef3f2;color:#912018}
    .record-ask{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;margin:0 16px 12px;padding:16px 18px;border:1px solid #fecdca;border-radius:16px;background:#fffbfa;box-shadow:0 1px 2px rgba(0,0,0,.04),0 4px 12px rgba(0,0,0,.03)}
    .record-ask-text{flex:1 1 260px;min-width:0}
    .record-ask-text strong{display:block;font-size:15px;letter-spacing:-0.01em;color:var(--id-ink)}
    .record-ask-text p{margin:6px 0 0;font-size:13.5px;line-height:1.5;color:var(--id-muted)}
    .record-ask-actions{display:flex;gap:8px;flex-wrap:wrap}
    @media (max-width:560px){.record-ask{margin:0 12px 10px;padding:14px}.record-ask-actions{width:100%}.record-ask-actions .btn{flex:1 1 auto}}
    .room-timer{font-variant-numeric:tabular-nums;font-weight:650;font-size:13px;color:var(--id-forest);background:#ecfdf3;border-radius:9999px;padding:6px 12px}
    .room-body{flex:1;display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;padding:16px 20px 20px;box-sizing:border-box;max-width:1440px;width:100%;margin:0 auto}
    .room-body.no-panel{grid-template-columns:minmax(0,1fr)}
    .stage{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:12px;align-content:start;min-width:0;position:relative}
    .stage[data-count="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
    .stage[data-count="3"],.stage[data-count="4"]{grid-template-columns:repeat(2,minmax(0,1fr))}
    .stage[data-count="5"],.stage[data-count="6"]{grid-template-columns:repeat(3,minmax(0,1fr))}
    .stage.has-peers .tile.is-self{position:absolute;right:12px;bottom:12px;width:min(26%,180px);aspect-ratio:3/4;min-height:0;z-index:3;border:1px solid rgba(255,255,255,0.16);box-shadow:0 8px 28px rgba(0,0,0,0.32)}
    /* A phone camera is tall: keep the small self-view tall too, and aim the crop at the face so head, neck and shoulders stay in frame. */
    .stage.has-peers .tile.is-self video{object-fit:cover;object-position:center 30%}
    .stage.has-peers .tile.is-self .tile-bar{left:6px;right:6px;bottom:6px;padding:4px 7px;font-size:11px;background:rgba(6,24,15,0.55)}
    .stage.has-peers .tile.is-self .tile-avatar span{width:38px;height:38px;font-size:13px}
    .stage.has-peers .tile.is-self .tile-status{display:none}
    .stage.is-presenting .tile.is-self{position:static;width:auto}
    .tile{position:relative;background:#0d2318;border-radius:18px;overflow:hidden;aspect-ratio:16/9;display:grid;place-items:center;min-height:180px;box-shadow:0 1px 2px rgba(0,0,0,0.04),0 4px 12px rgba(0,0,0,0.03)}
    .tile video{position:relative;z-index:1;width:100%;height:100%;object-fit:cover;display:block;background:#0d2318}
    /* A shared screen is the lesson: full width, uncropped, with the faces below. */
    .stage.is-presenting{grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr))}
    .stage.is-presenting .tile.is-screen{grid-column:1/-1;grid-row:1;aspect-ratio:auto;min-height:clamp(220px,52vh,660px);background:#08150f}
    .tile.is-screen video{object-fit:contain}
    .tile.is-screen .tile-bar{background:rgba(6,24,15,0.72)}
    .present-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:12px 20px 0;padding:11px 14px;border-radius:14px;border:1px solid #bbf7d0;background:#ecfdf3;color:#14532d;font-size:13.5px;font-weight:650;line-height:1.4}
    .present-bar span:not(.present-dot){flex:1 1 220px;min-width:0}
    .present-bar .btn{flex:none;min-height:44px;padding:0 16px;border-radius:9999px;border:1px solid rgba(20,83,45,0.2);background:#fff;color:#14532d;font-weight:750}
    .present-dot{width:9px;height:9px;border-radius:9999px;background:#15803d;animation:roomPulse 1.8s var(--id-ease) infinite;flex:none}
    @media (max-width:900px){.present-bar{margin:10px 12px 0;padding:10px 12px;font-size:13px}.stage.is-presenting .tile.is-screen{min-height:clamp(180px,38vh,420px)}}
    .tile.is-hidden video{display:none}
    /* Initials are the fallback for a tile with no picture: never cover a live camera. */
    .tile:not(.is-hidden) .tile-avatar{display:none}
    .tile-avatar{position:absolute;inset:0;z-index:0;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%,#1b4332,#0d2318 70%)}
    .tile-avatar span{width:74px;height:74px;border-radius:9999px;background:rgba(255,255,255,0.12);color:#fff;display:grid;place-items:center;font-size:24px;font-weight:700;letter-spacing:-0.02em}
    .tile-bar{position:absolute;z-index:2;left:10px;right:10px;bottom:10px;display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:12px;background:rgba(6,24,15,0.62);color:#fff;font-size:12.5px;font-weight:600;backdrop-filter:blur(6px)}
    .tile-bar .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .tile-badges{margin-left:auto;display:flex;align-items:center;gap:6px;flex:none}
    .tile-badges svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;opacity:.9}
    .tile-status{position:absolute;z-index:2;top:10px;left:10px;font-size:11.5px;font-weight:650;letter-spacing:0.02em;padding:4px 9px;border-radius:9999px;background:rgba(6,24,15,0.62);color:#fff}
    .tile-needs-tap{position:absolute;inset:0;z-index:3;display:grid;place-items:center;background:rgba(6,24,15,0.55);color:#fff;font-size:14px;font-weight:650;border:0;cursor:pointer}
    .room-side{background:var(--id-card);border:1px solid var(--id-line);border-radius:20px;display:flex;flex-direction:column;min-height:0;max-height:calc(100dvh - 150px);overflow:hidden}
    .room-side h2{margin:0;padding:16px 18px 10px;font-size:15px;letter-spacing:-0.02em}
    .room-side-body{overflow:auto;padding:0 18px 16px;flex:1}
    .person-row{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--id-line);font-size:14px}
    .person-row:last-child{border-bottom:0}
    .person-avatar{width:34px;height:34px;border-radius:9999px;background:var(--id-well);color:var(--id-forest);display:grid;place-items:center;font-size:12px;font-weight:700;flex:none}
    .person-state{display:block;font-size:12px;color:var(--id-muted);line-height:1.3}
    .person-row .badges{margin-left:auto;display:flex;gap:6px;color:var(--id-muted)}
    .person-row .badges svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .chat-list{display:flex;flex-direction:column;gap:10px}
    .chat-item{background:var(--id-well);border-radius:14px;padding:9px 12px;font-size:14px;overflow-wrap:anywhere}
    .chat-item.mine{background:#e8f6ec}
    .chat-item b{display:block;font-size:11.5px;text-transform:uppercase;letter-spacing:0.05em;color:var(--id-muted);margin-bottom:3px}
    .chat-form{display:flex;gap:8px;padding:12px 18px 16px;border-top:1px solid var(--id-line)}
    .chat-form input{flex:1;min-width:0;height:44px;border-radius:12px;border:1px solid var(--id-line);background:var(--id-canvas);padding:0 12px;font-size:16px;color:var(--id-ink)}
    .chat-form input:focus-visible{outline:2px solid rgba(27,67,50,0.35);outline-offset:1px}
    .chat-form button{height:44px;padding:0 16px;border-radius:12px;border:0;background:var(--id-forest);color:#fff;font-weight:650;cursor:pointer}
    .controls{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:var(--id-card);border-top:1px solid var(--id-line);position:sticky;bottom:0;z-index:4}
    .ctrl{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;min-width:48px;padding:0 16px;border-radius:9999px;border:1px solid var(--id-line);background:var(--id-card);color:var(--id-ink);font-size:14px;font-weight:650;cursor:pointer;transition:background 150ms var(--id-ease),border-color 150ms var(--id-ease),transform 150ms var(--id-ease)}
    .ctrl svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .ctrl:hover{background:var(--id-well)}
    .ctrl:active{transform:scale(0.98)}
    .ctrl:focus-visible{outline:2px solid rgba(27,67,50,0.35);outline-offset:2px}
    .ctrl.is-off{background:#fef2f2;border-color:#fecaca;color:#991b1b}
    .ctrl.is-on{background:#ecfdf3;border-color:#bbf7d0;color:#14532d}
    .ctrl.danger{background:#991b1b;border-color:#991b1b;color:#fff}
    .ctrl.danger:hover{background:#7f1d1d}
    .ctrl .label{display:inline}
    .room-card{width:100%;max-width:520px;margin:48px auto;background:var(--id-card);border:1px solid var(--id-line);border-radius:20px;box-shadow:0 1px 2px rgba(0,0,0,0.04),0 4px 12px rgba(0,0,0,0.03);padding:24px;box-sizing:border-box}
    .room-card h1{margin:0 0 8px;font-size:24px;letter-spacing:-0.02em;line-height:1.25}
    .room-card p{margin:0 0 14px;color:var(--id-muted);font-size:15px}
    .room-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:8px}
    .device-row{display:flex;gap:10px;flex-wrap:wrap;margin-top:10px;flex:1 1 100%;min-width:0}
    .device-row label{flex:1 1 160px;min-width:0;display:grid;gap:6px;font-size:13px;font-weight:650;color:var(--id-muted);overflow:hidden}
    .device-row select{min-height:46px;width:100%;min-width:0;max-width:100%;text-overflow:ellipsis;border-radius:12px;border:1px solid var(--id-line);background:var(--id-card);color:var(--id-ink);padding:0 12px;font-size:16px}
    .device-row select:focus-visible{outline:2px solid rgba(27,67,50,0.35);outline-offset:2px}
    .room-host-banner{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:0 auto 14px;max-width:1080px;padding:12px 16px;border-radius:14px;border:1px solid rgba(27,67,50,0.18);background:rgba(27,67,50,0.06);color:var(--id-ink)}
    .room-host-banner p{margin:0;font-size:14px;line-height:1.45}
    .room-host-banner .btn{min-height:44px;padding:0 18px}
    @media (max-width:520px){.room-host-banner{align-items:stretch}.room-host-banner .btn{width:100%}}
    .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 20px;border-radius:12px;border:1px solid var(--id-line);background:var(--id-card);color:var(--id-ink);font-size:15px;font-weight:650;text-decoration:none;cursor:pointer;transition:transform 150ms var(--id-ease),background 150ms var(--id-ease)}
    .btn.primary{background:var(--id-forest);border-color:var(--id-forest);color:#fff}
    .btn:active{transform:scale(0.98)}
    .btn:focus-visible{outline:2px solid rgba(27,67,50,0.35);outline-offset:2px}
    .prejoin{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,0.9fr);gap:20px;max-width:1080px;margin:24px auto;padding:0 20px;box-sizing:border-box;width:100%}
    .preview{position:relative;background:#0d2318;border-radius:20px;overflow:hidden;aspect-ratio:16/9;display:grid;place-items:center}
    .preview video{width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}
    .preview .preview-off{position:absolute;inset:0;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%,#1b4332,#0d2318 70%);color:#cde7d6;font-size:14px;font-weight:600}
    .prejoin-side{background:var(--id-card);border:1px solid var(--id-line);border-radius:20px;padding:22px;box-sizing:border-box}
    .prejoin-side h1{margin:0 0 6px;font-size:22px;letter-spacing:-0.02em;line-height:1.25}
    .prejoin-side .sub{margin:0 0 16px;color:var(--id-muted);font-size:14.5px}
    .field{display:grid;gap:6px;margin:0 0 14px;font-size:13px;font-weight:650;color:var(--id-muted)}
    .field input{height:46px;border-radius:12px;border:1px solid var(--id-line);background:var(--id-canvas);padding:0 12px;font-size:16px;color:var(--id-ink);font-weight:500}
    .field input:focus-visible{outline:2px solid rgba(27,67,50,0.35);outline-offset:1px}
    .prejoin-toggles{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}
    .hint{margin:0 0 14px;font-size:13.5px;color:var(--id-muted)}
    .hint.warn{color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:10px 12px}
    .note{margin:14px 0 0;font-size:12.5px;color:var(--id-muted)}
    .room-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(88px + env(safe-area-inset-bottom));background:var(--id-forest);color:#fff;padding:11px 18px;border-radius:12px;font-size:14px;font-weight:600;z-index:20;max-width:calc(100vw - 32px);box-sizing:border-box}
    .room-media-notice{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:12px 20px 0;padding:12px 16px;border:1px solid #fde68a;border-radius:14px;background:#fffbeb;color:#92400e;font-size:13.5px;line-height:1.45;min-width:0;overflow-wrap:anywhere}
    .room-media-notice span{flex:1 1 240px;min-width:0}
    .room-media-notice .btn{min-height:40px;padding:0 14px;font-size:13.5px;background:#fff;border-color:#fcd34d;color:#7c2d12}
    .ctrl[disabled]{opacity:.65;cursor:progress}
    @media (max-width:560px){.room-media-notice{margin:10px 12px 0;padding:11px 13px}}
    @keyframes roomPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(.8)}}
    @media (max-width:900px){.room-body{grid-template-columns:minmax(0,1fr);padding:12px}.room-side{max-height:44dvh}.prejoin{grid-template-columns:minmax(0,1fr);gap:14px;padding:0 12px;margin:12px auto}.prejoin-side{padding:18px}}
    @media (max-width:560px){.room-top{padding:10px 12px;gap:8px}.room-brand small{display:none}.room-timer{font-size:12px;padding:5px 10px}.ctrl .label{display:none}.ctrl{padding:0 14px}.stage{grid-template-columns:minmax(0,1fr)}.tile{min-height:160px}.room-card{margin:16px auto;padding:18px}}
    @media (max-width:820px){.stage[data-count]{grid-template-columns:minmax(0,1fr)}.stage.has-peers .tile.is-self{top:10px;right:10px;bottom:auto;width:min(38%,140px);aspect-ratio:3/4}}
    @media (max-width:560px){
      .stage{grid-template-columns:minmax(0,1fr);gap:10px}
      .tile{border-radius:16px}
      /* On a phone the person you are talking to gets the screen, not a strip. */
      /* A 16:9 ratio plus a tall minimum would push the tile wider than the phone. */
      .stage.has-peers .tile:not(.is-self){aspect-ratio:auto;min-height:clamp(240px,52dvh,520px);max-width:100%}
      .controls{gap:10px;padding:10px 12px calc(10px + env(safe-area-inset-bottom))}
      .ctrl{width:48px;min-height:48px;padding:0;border-radius:9999px;justify-content:center}
      .ctrl .label{display:none}
      .tile-bar{left:8px;right:8px;bottom:8px;font-size:12px}
      /* My own corner card stays a picture, without a name bar squeezed to dots. */
      .stage.has-peers .tile.is-self .tile-bar{display:none}
      .room-media-notice{margin:8px 10px 0;padding:10px 12px;gap:8px}
      .device-row{gap:8px}
      .device-row label{flex:1 1 120px;font-size:12px}
      .device-row select{min-height:44px;padding:0 8px}
    }
    /* A shared screen always owns the big tile, including on a phone where my
       own tile otherwise floats in a small corner. */
    .stage.is-presenting .tile.is-screen{position:relative;inset:auto;top:auto;right:auto;bottom:auto;width:auto;max-width:100%;z-index:1}
    @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
  `;
  document.head.appendChild(style);
}

function toast(message) {
  document.querySelector('.room-toast')?.remove();
  const node = document.createElement('div');
  node.className = 'room-toast';
  node.setAttribute('role', 'status');
  node.textContent = message;
  document.body.appendChild(node);
  window.setTimeout(() => node.remove(), 3200);
}

async function sessionToken() {
  if (!isSupabaseConfigured || !supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  } catch (_) {
    return '';
  }
}

async function fetchRoom(roomId, token) {
  const response = await fetch(`/api/dashboard/lesson-room?room=${encodeURIComponent(roomId)}`, {
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.room) {
    throw new Error(payload?.error || 'This lesson room was not found.');
  }
  return payload.room;
}

async function loadRoom(roomId) {
  // The room decides who owns the screen from a real session, not from the
  // browser's word, so the token travels with the request.
  let room = await fetchRoom(roomId, await sessionToken());
  if (room?.isHost !== true && isSupabaseConfigured && supabase) {
    // The browser can hold a session the server no longer accepts. One refresh
    // is cheaper than the tutor losing the screen for the whole lesson.
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session) {
        await supabase.auth.refreshSession();
        room = await fetchRoom(roomId, await sessionToken());
      }
    } catch (_) {
      // Keep the first answer when the refresh cannot be made.
    }
  }
  state.isHost = room?.isHost === true;
  state.isTutor = room?.isTutor === true;
  state.isLearner = room?.isLearner === true;
  return room;
}

/**
 * A session can arrive after the room was loaded — a slow token refresh, a
 * sign-in in another tab — and the tutor would then spend the lesson without
 * the screen control. Ask once more, quietly, when that happens.
 */
async function refreshHost() {
  if (state.isHost || !state.roomId || state.hostRequest) return state.hostRequest;
  state.hostRequest = (async () => {
    try {
      const room = await fetchRoom(state.roomId, await sessionToken());
      const wasTutor = state.isTutor;
      state.isTutor = room?.isTutor === true;
      state.isLearner = room?.isLearner === true;
      if (room?.isHost !== true) {
        // A tutor account that is signed in but not the lesson owner still gets
        // the reason and the tutor controls, never a dead greyed control.
        if (state.isTutor && !wasTutor) {
          if (state.phase === 'live') renderRoom();
          else if (state.phase === 'prejoin') renderPrejoin(state.me.error);
        }
        return;
      }
      state.isHost = true;
      if (state.phase === 'live') {
        renderRoom();
        toast('You are the tutor for this lesson. Share your screen with the child when you are ready.');
      } else if (state.phase === 'prejoin') {
        renderPrejoin(state.me.error);
      }
    } catch (_) {
      // The room still works without a confirmed host; it just has no screen.
    } finally {
      state.hostRequest = null;
    }
  })();
  return state.hostRequest;
}

async function suggestedName() {
  if (!isSupabaseConfigured || !supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    const user = data?.session?.user;
    if (!user) return '';
    const meta = user.user_metadata || {};
    return sanitizeName(meta.full_name || meta.name || meta.display_name || user.email || '', '');
  } catch (_) {
    return '';
  }
}

function roomHeader() {
  const room = state.room || {};
  const phase = roomPhase(room);
  return `
    <header class="room-top">
      <div class="room-mark" aria-hidden="true">Ì</div>
      <div class="room-brand">
        <strong>${escapeHtml(room.topic || 'Idilewa lesson')}</strong>
        <small>${escapeHtml(room.learnerName ? `Lesson with ${room.learnerName}` : 'Idilewa live room')}</small>
      </div>
      <div class="room-meta">
        <span class="room-pill ${phase === 'open' ? 'is-open' : phase === 'ended' ? 'is-ended' : ''}"><span class="dot"></span>${escapeHtml(describeRoomPhase(phase))}</span>
        <span class="room-timer" id="roomTimer">00:00</span>
        <span id="roomRecSlot">${recordingPill()}</span>
      </div>
    </header>`;
}

function tileFor(id) {
  return document.querySelector(`[data-tile="${id}"]`);
}

function ensureTile(id, name, local) {
  const stage = document.getElementById('roomStage');
  if (!stage) return null;
  const existing = tileFor(id);
  if (existing) return existing;
  const tile = document.createElement('div');
  tile.className = 'tile is-hidden';
  tile.dataset.tile = id;
  tile.innerHTML = `
    <video autoplay playsinline ${local ? 'muted' : ''}></video>
    <div class="tile-avatar" aria-hidden="true"><span>${escapeHtml(initials(name))}</span></div>
    <span class="tile-status"></span>
    <div class="tile-bar"><span class="name"></span><span class="tile-badges"></span></div>`;
  stage.appendChild(tile);
  return tile;
}

function badgeMarkup(peer) {
  return `${peer.mic ? ICONS.mic : ICONS.micOff}${peer.cam ? ICONS.cam : ICONS.camOff}${peer.screen ? ICONS.screen : ''}`;
}

function applyTile(id, { name, stream, mic, cam, screen = false, status, local }) {
  const tile = ensureTile(id, name, local);
  if (!tile) return;
  const video = tile.querySelector('video');
  const hasVideoTrack = Boolean(stream) && stream.getVideoTracks().length > 0;
  // A shared screen is not a camera: it plays even when the camera is off, which
  // is exactly how a tutor presents a worksheet.
  const showVideo = showsVideo({ cam, screen, hasVideoTrack });
  if (stream && video.srcObject !== stream) {
    video.srcObject = stream;
    video.play().catch(() => {
      if (tile.querySelector('.tile-needs-tap')) return;
      const tap = document.createElement('button');
      tap.type = 'button';
      tap.className = 'tile-needs-tap';
      tap.textContent = hasVideoTrack ? 'Tap to start video' : 'Tap to start audio';
      tap.addEventListener('click', () => { video.play().catch(() => {}); tap.remove(); }, { once: true });
      tile.appendChild(tap);
    });
  }
  if (!stream) {
    video.srcObject = null;
    tile.querySelector('.tile-needs-tap')?.remove();
  }
  tile.classList.toggle('is-hidden', !showVideo);
  tile.classList.toggle('is-self', Boolean(local));
  tile.querySelector('.name').textContent = name;
  tile.querySelector('.tile-avatar span').textContent = initials(name);
  tile.querySelector('.tile-badges').innerHTML = badgeMarkup({ mic, cam, screen });
  const statusNode = tile.querySelector('.tile-status');
  statusNode.textContent = status || '';
  statusNode.style.display = status ? '' : 'none';
}

function syncStage() {
  if (!document.getElementById('roomStage')) return;
  const camLive = Boolean(trackOf(state.me.stream, 'video')) && state.me.cam;
  // While I share, my own tile plays the screen I am sending: seeing it is how I
  // know the room really received it.
  const mine = state.screenStream || (camLive ? state.me.stream : null);
  applyTile(state.me.id, {
    name: `${state.me.name} (you)`,
    stream: mine,
    mic: Boolean(trackOf(state.me.stream, 'audio')) && state.me.mic,
    cam: camLive,
    screen: Boolean(state.me.screen),
    status: state.me.pending ? 'Starting your devices…' : '',
    local: true,
  });
  for (const peer of state.peers.values()) {
    applyTile(peer.id, {
      name: peer.name,
      stream: peer.stream,
      mic: peer.mic,
      cam: peer.cam,
      screen: Boolean(peer.screen),
      status: peer.connectionState === 'connected' ? '' : describePeerState(peer.connectionState),
      local: false,
    });
  }
  for (const tile of [...document.querySelectorAll('.tile')]) {
    const id = tile.dataset.tile;
    if (id === state.me.id) continue;
    if (!state.peers.has(id)) tile.remove();
  }
  const stage = document.getElementById('roomStage');
  if (stage) {
    const hasPeers = state.peers.size > 0;
    // With someone else here my own tile floats, the way a call app shows it.
    stage.classList.toggle('has-peers', hasPeers);
    const tiles = stage.querySelectorAll('.tile').length;
    stage.dataset.count = String(hasPeers ? Math.max(1, tiles - 1) : tiles || 1);
  }
  layoutPresentation();
  renderPanel();
}

/**
 * The shared screen is the lesson while it lasts, so it takes the full width and
 * the faces move underneath it. Nobody has to hunt for which tile is the board.
 */
function layoutPresentation() {
  const stage = document.getElementById('roomStage');
  if (!stage) return;
  const presenting = presenterOf(
    { id: state.me.id, screen: Boolean(state.me.screen) },
    [...state.peers.values()],
  );
  stage.classList.toggle('is-presenting', Boolean(presenting));
  for (const tile of stage.querySelectorAll('.tile')) {
    const isPresenter = Boolean(presenting) && tile.dataset.tile === presenting;
    tile.classList.toggle('is-screen', isPresenter);
    if (isPresenter && stage.firstElementChild !== tile) stage.prepend(tile);
  }
  const bar = document.getElementById('roomPresenter');
  if (bar) {
    const html = presenterBanner(presenting);
    if (bar.dataset.who !== presenting) {
      bar.dataset.who = presenting;
      bar.innerHTML = html;
    }
  }
}

function presenterBanner(presenting) {
  if (!presenting) return '';
  const mine = presenting === state.me.id;
  return `<div class="present-bar" role="status">
      <span class="present-dot" aria-hidden="true"></span>
      <span>${mine
        ? 'You are sharing your screen. Everyone in the room can see it.'
        : `${escapeHtml(nameOf(presenting))} is sharing a screen. It is on the big screen below.`}</span>
      ${mine ? '<button type="button" class="btn ghost" data-room-action="screen">Stop sharing</button>' : ''}
    </div>`;
}

function personRow(name, { mic, cam, me, status }) {
  return `<div class="person-row">
    <span class="person-avatar" aria-hidden="true">${escapeHtml(initials(name))}</span>
    <span>${escapeHtml(name)}${me ? ' (you)' : ''}${status ? `<small class="person-state">${escapeHtml(status)}</small>` : ''}</span>
    <span class="badges">${mic ? ICONS.mic : ICONS.micOff}${cam ? ICONS.cam : ICONS.camOff}</span>
  </div>`;
}

/**
 * A call that cannot connect is a network problem, not a broken button. Say so
 * once, in plain words, with the one thing that usually fixes it.
 */
function blockedNotice() {
  const blocked = [...state.peers.values()].filter((peer) => peer.connectionState === 'failed');
  if (!blocked.length) return '';
  const names = blocked.map((peer) => peer.name).join(', ');
  return `<div class="room-media-notice" role="status">
      <span>We could not reach ${escapeHtml(names)}. A strict Wi-Fi or work network can block video. Try mobile data, then press Reconnect.</span>
      <button type="button" class="btn" data-room-action="reconnect">Reconnect</button>
    </div>`;
}

function renderPanel() {
  const panel = document.getElementById('roomPanel');
  const body = document.getElementById('roomBody');
  if (!panel || !body) return;
  const open = state.panel !== 'none';
  panel.hidden = !open;
  body.classList.toggle('no-panel', !open);
  if (!open) return;
  if (state.panel === 'people') {
    const peers = [...state.peers.values()];
    panel.innerHTML = `
      <h2>In this lesson · ${peers.length + 1}</h2>
      <div class="room-side-body">
        ${personRow(state.me.name, { ...liveMediaState(), me: true })}
        ${peers.map((peer) => personRow(peer.name, {
          mic: peer.mic,
          cam: peer.cam,
          status: peer.connectionState === 'connected' ? '' : describePeerState(peer.connectionState),
        })).join('')}
        ${peers.length ? '' : '<p class="hint" style="padding-top:12px">Waiting for the others to join. Copy the room link to invite them.</p>'}
        ${peers.length + 1 > ROOM_CAPACITY ? `<p class="hint warn">This room is busy. Up to ${ROOM_CAPACITY} people join smoothly.</p>` : ''}
      </div>`;
    return;
  }
  panel.innerHTML = `
    <h2>Lesson chat</h2>
    <div class="room-side-body">
      <div class="chat-list" id="roomChat">
        ${state.chat.length ? state.chat.map((item) => `
          <div class="chat-item ${item.mine ? 'mine' : ''}"><b>${escapeHtml(item.name)}</b>${escapeHtml(item.text)}</div>`).join('')
        : '<p class="hint">Messages here are only for this lesson. They are not saved.</p>'}
      </div>
    </div>
    <form class="chat-form" id="roomChatForm">
      <input id="roomChatInput" name="message" maxlength="${MAX_CHAT_LENGTH}" placeholder="Message the room" autocomplete="off" aria-label="Message the room" />
      <button type="submit">Send</button>
    </form>`;
  document.getElementById('roomChatForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = document.getElementById('roomChatInput');
    const text = String(input?.value || '').trim().slice(0, MAX_CHAT_LENGTH);
    if (!text) return;
    input.value = '';
    state.chat.push({ name: state.me.name, text, mine: true });
    sendSignal({ type: 'chat', text });
    renderPanel();
  });
}

/**
 * The tutor should not have to guess where the screen button lives, and a phone
 * cannot share a screen at all, so say that before the lesson starts.
 */
function hostHint() {
  if (!state.isHost) return '';
  if (shareMode() === 'none') {
    return '<p class="note">You are the tutor for this lesson. The camera and microphone work on this device. Screen sharing needs a browser that can capture the screen, so open this room in Chrome, Edge or Safari on a computer to share your screen with the child.</p>';
  }
  return `<div class="room-host-actions">
      <p class="note">You are the tutor for this lesson. Share a worksheet, a book page or your whole screen with the child so they can follow along.</p>
      <button type="button" class="btn" data-room-action="join-share">Join and share screen with child</button>
    </div>`;
}

/**
 * The tutor should never have to hunt for the screen control once the lesson is
 * live, so the host gets a named banner with the action inside it.
 */
function hostScreenBanner() {
  if (state.phase !== 'live') return '';
  if (!state.isHost) {
    // A signed-in tutor whose account the room did not tie to this lesson can
    // still present, so say that plainly instead of hiding the control.
    if (!state.isTutor) return '';
    return `<div class="room-host-banner" role="status">
        <p><strong>You are signed in as a tutor, not the tutor who created this lesson.</strong> You can still share your screen, and the lesson's tutor can share theirs.</p>
        <button type="button" class="btn primary" data-room-action="screen">Share screen</button>
      </div>`;
  }
  if (state.me.screen) {
    return `<div class="room-host-banner" role="status">
        <p><strong>You are sharing your screen.</strong> Everyone in the room can see it.</p>
        <button type="button" class="btn" data-room-action="screen">Stop sharing</button>
      </div>`;
  }
  if (shareMode() === 'none') {
    // The button still carries its name for the tutor, and it explains the one
    // thing that is missing: a browser that can capture the screen.
    return `<div class="room-host-banner" role="status">
        <p><strong>You are the tutor for this lesson.</strong> Screen sharing needs a laptop or desktop. Open this room on a computer to share your screen with the child.</p>
        <button type="button" class="btn primary" data-room-action="screen-explain">Share screen with child</button>
      </div>`;
  }
  return `<div class="room-host-banner" role="status">
      <p><strong>You are the tutor for this lesson.</strong> Share your screen with the child so they can follow along.</p>
      <button type="button" class="btn primary" data-room-action="screen">Share screen with child</button>
      <button type="button" class="btn" data-room-action="ask-share">Ask child to share</button>
    </div>`;
}

/**
 * The tutor can ask the child to present their work. The request is a signal, not
 * a command: the child sees a banner and chooses whether to share.
 */
function shareAskBanner() {
  if (state.phase !== 'live') return '';
  const ask = state.shareAsk;
  if (!ask || ask.from === state.me.id || state.me.screen) return '';
  return `<div class="room-host-banner" role="status">
      <p><strong>${escapeHtml(nameOf(ask.from))} asked you to share your screen.</strong> Everyone in the room will see it.</p>
      <button type="button" class="btn primary" data-room-action="screen">Share screen</button>
      <button type="button" class="btn" data-room-action="share-dismiss">Not now</button>
    </div>`;
}

function refreshShareAsk() {
  const slot = document.getElementById('roomShareAsk');
  if (slot) slot.innerHTML = shareAskBanner();
}

/** Screen sharing is a browser feature on computers, not on most phones. */
const DEVICE_STORE = 'idilewa-room-devices';

function storedDeviceIds() {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(DEVICE_STORE) || '{}');
    return {
      video: typeof saved?.video === 'string' ? saved.video : '',
      audio: typeof saved?.audio === 'string' ? saved.audio : '',
    };
  } catch (_) {
    return { video: '', audio: '' };
  }
}

function rememberDevice(kind, deviceId) {
  state.deviceIds = { ...state.deviceIds, [kind]: deviceId };
  try {
    globalThis.localStorage?.setItem(DEVICE_STORE, JSON.stringify(state.deviceIds));
  } catch (_) {
    /* a private window simply forgets the choice */
  }
}

/**
 * Labels only exist after permission, so this runs at boot, after every capture
 * and whenever the machine gains or loses a device.
 */
async function listDevices() {
  const media = globalThis.navigator?.mediaDevices;
  if (!media?.enumerateDevices) return;
  try {
    const all = await media.enumerateDevices();
    state.devices = {
      video: videoInputs(all),
      audio: (all || []).filter((device) => device?.kind === 'audioinput'),
    };
    renderDeviceRows();
  } catch (_) {
    /* a browser that will not list devices still gets the default one */
  }
}

function deviceRow() {
  const cameras = state.devices.video;
  const mics = state.devices.audio;
  const pick = (kind, list, label) => {
    if (list.length < 2) return '';
    const chosen = state.deviceIds[kind] || list[0].deviceId;
    const options = list.map((device, index) => {
      // A phone shows "Front camera" and "Back camera"; a laptop shows the name
      // the driver gave, which is the only thing that tells two webcams apart.
      const name = kind === 'video'
        ? cameraLabel(device, index)
        : device.label || `${label} ${index + 1}`;
      return `<option value="${escapeHtml(device.deviceId)}"${device.deviceId === chosen ? ' selected' : ''}>${escapeHtml(name)}</option>`;
    }).join('');
    return `<label>${label}<select data-room-device="${kind}" aria-label="Choose your ${label.toLowerCase()}">${options}</select></label>`;
  };
  const row = `${pick('video', cameras, 'Camera')}${pick('audio', mics, 'Microphone')}`;
  return row ? `<div class="device-row">${row}</div>` : '';
}

function renderDeviceRows() {
  for (const row of document.querySelectorAll('[data-device-slot]')) {
    row.innerHTML = deviceRow();
  }
}

/**
 * Switching a device mid-lesson replaces one track and keeps the call alive.
 * This is the escape hatch when the machine's default camera is a virtual or
 * infrared one that answers but shows nothing.
 */
async function switchDevice(kind, deviceId) {
  if (!kind || !deviceId) return;
  rememberDevice(kind, deviceId);
  const stale = trackOf(state.me.stream, kind);
  if (stale) {
    try { stale.stop(); } catch (_) { /* already gone */ }
    try { state.me.stream?.removeTrack?.(stale); } catch (_) { /* older streams */ }
  }
  if (kind === 'video') state.me.cam = true;
  else state.me.mic = true;
  toast(kind === 'video' ? 'Switching camera…' : 'Switching microphone…');
  await requestMedia([kind]);
  broadcastMedia();
  renderMediaUi();
}

function screenSupported() {
  // Capture only exists in a secure context, and a browser without it must say
  // so rather than hide the reason behind a dead button.
  if (globalThis.isSecureContext === false) return false;
  return Boolean(globalThis.navigator?.mediaDevices?.getDisplayMedia);
}

/** A phone or tablet cannot capture its screen in most browsers, but its camera
 * can still show a worksheet or a page of work, so it can present too. */
function cameraShareSupported() {
  if (globalThis.isSecureContext === false) return false;
  return Boolean(globalThis.navigator?.mediaDevices?.getUserMedia);
}

/** How this device can present: 'screen', 'camera' or 'none'. */
function shareMode() {
  if (screenSupported()) return 'screen';
  if (cameraShareSupported()) return 'camera';
  return 'none';
}

function shareActionLabel() {
  if (state.me.screen) return 'Stop sharing';
  if (state.isHost) return 'Share screen with child';
  if (state.isLearner) return 'Share screen with tutor';
  return 'Share screen';
}

function noShareReason() {
  return 'Screen sharing is not available in this browser. Open this room in Chrome, Edge or Safari on a computer, or update your browser.';
}

/**
 * One press moves the call to the next lens. The old track is stopped and a new
 * one replaces it on every open sender, so nobody renegotiates or reloads, and
 * the tile the learner is watching keeps playing.
 */
async function switchCamera() {
  if (mediaBusy('camera')) {
    toast('Your camera is still starting. Give it a moment.');
    return;
  }
  if (state.devices.video.length < 2) await listDevices();
  const current = state.deviceIds.video
    || trackOf(state.me.stream, 'video')?.getSettings?.().deviceId
    || '';
  const next = nextCameraId(state.devices.video, current);
  if (!next || next === current) {
    toast('Only one camera was found on this device.');
    return;
  }
  await switchDevice('video', next);
}

/**
 * Everyone in the lesson can present: the tutor shares the worksheet and the
 * child shares their work. The label names the other person in the room.
 */
function shareControlMarkup() {
  const supported = canShareScreen({ supported: shareMode() !== 'none' });
  const sharing = Boolean(state.me.screen);
  const label = shareActionLabel();
  if (supported) {
    return `<button type="button" class="ctrl ${sharing ? 'is-on' : ''}" data-room-action="screen" aria-pressed="${sharing}" aria-label="${label}" title="${sharing ? 'Stop sharing your screen' : label}">${ICONS.screen}<span class="label">${label}</span></button>`;
  }
  // Every participant sees the control by name. A tap explains what is missing —
  // a browser with screen capture — instead of a dead grey button.
  const reason = noShareReason();
  return `<button type="button" class="ctrl" data-room-action="screen-explain" title="${reason}" aria-label="${reason}">${ICONS.screen}<span class="label">Share screen</span></button>`;
}

function controlsMarkup() {
  const busyCam = state.me.pending.includes('video');
  const busyMic = state.me.pending.includes('audio');
  const camLive = Boolean(trackOf(state.me.stream, 'video'));
  const micLive = Boolean(trackOf(state.me.stream, 'audio'));
  const camLabel = busyCam ? 'Starting camera…' : camLive && state.me.cam ? 'Stop video' : 'Start video';
  const micLabel = busyMic ? 'Starting microphone…' : micLive && state.me.mic ? 'Mute' : 'Unmute';
  // A second lens is a phone or a laptop with a webcam: either way one press
  // flips it, without hunting through the device list.
  const flip = state.devices.video.length > 1
    ? `<button type="button" class="ctrl" data-room-action="cam-flip" ${busyCam ? 'disabled' : ''} title="Switch to the other camera">${ICONS.camFlip}<span class="label">Switch camera</span></button>`
    : '';
  return `
    <button type="button" class="ctrl ${micLive && state.me.mic ? 'is-on' : 'is-off'}" data-room-action="mic" aria-pressed="${state.me.mic}" ${busyMic ? 'disabled' : ''}>${micLive && state.me.mic ? ICONS.mic : ICONS.micOff}<span class="label">${micLabel}</span></button>
    <button type="button" class="ctrl ${camLive && state.me.cam ? 'is-on' : 'is-off'}" data-room-action="cam" aria-pressed="${state.me.cam}" ${busyCam ? 'disabled' : ''}>${camLive && state.me.cam ? ICONS.cam : ICONS.camOff}<span class="label">${camLabel}</span></button>
    ${flip}
    ${shareControlMarkup()}
    <button type="button" class="ctrl ${state.panel === 'people' ? 'is-on' : ''}" data-room-action="people" aria-pressed="${state.panel === 'people'}">${ICONS.people}<span class="label">People</span></button>
    <button type="button" class="ctrl ${state.panel === 'chat' ? 'is-on' : ''}" data-room-action="chat" aria-pressed="${state.panel === 'chat'}">${ICONS.chat}<span class="label">Chat</span></button>
    <button type="button" class="ctrl ${state.record.active ? 'is-rec' : ''}" data-room-action="record" aria-pressed="${state.record.active}">${state.record.active ? ICONS.stopRecord : ICONS.record}<span class="label">${state.record.active ? 'Stop rec' : 'Record'}</span></button>
    <button type="button" class="ctrl" data-room-action="invite">${ICONS.link}<span class="label">Copy link</span></button>
    <button type="button" class="ctrl danger" data-room-action="leave">${ICONS.leave}<span class="label">Leave</span></button>`;
}

function renderRoom() {
  const node = root();
  if (!node) return;
  node.innerHTML = `
    <div class="room-root">
      ${roomHeader()}
      ${mediaNotice()}
      ${blockedNotice()}
      ${hostScreenBanner()}
      <div id="roomShareAsk">${shareAskBanner()}</div>
      <div id="roomPresenter"></div>
      <div class="room-body no-panel" id="roomBody">
        <div class="stage" id="roomStage" aria-label="Lesson participants"></div>
        <aside class="room-side" id="roomPanel" aria-label="Lesson panel" hidden></aside>
      </div>
      <div id="roomConsent">${consentCard()}</div>
      <div class="controls" role="toolbar" aria-label="Lesson controls">${controlsMarkup()}</div>
    </div>`;
  syncStage();
}

/**
 * A refused camera must never look like a working one. The message stays on
 * screen with the one action that fixes it.
 */
function mediaNotice() {
  if (!state.me.error) return '';
  const missing = ['audio', 'video'].filter((kind) => !trackOf(state.me.stream, kind));
  const retry = missing.length
    ? `<button type="button" class="btn" data-room-action="retry-media">Try again</button>`
    : '';
  return `<div class="room-media-notice" role="status">
      <span>${escapeHtml(state.me.error)}</span>
      ${retry}
      <div data-device-slot="room">${deviceRow()}</div>
    </div>`;
}

function attachPreview() {
  const video = document.getElementById('previewVideo');
  const off = document.getElementById('previewOff');
  if (!video) return;
  const stream = state.me.stream;
  const show = Boolean(trackOf(stream, 'video')) && state.me.cam;
  video.srcObject = show ? stream : null;
  if (show) video.play().catch(() => {});
  if (off) {
    off.hidden = show;
    off.textContent = state.me.pending.includes('video') ? 'Starting your camera…' : 'Camera is off';
  }
  video.style.visibility = show ? 'visible' : 'hidden';
}

/**
 * Why this lesson is in the browser room, plus the way back to the meeting for
 * a tutor who wants the full room (or wants to join a child who is here).
 */
function browserNoteMarkup() {
  if (!state.browserNote) return '';
  const back = state.isHost && state.room?.zoom?.enabled
    ? `<a class="btn" style="min-height:40px;padding:0 14px;margin-left:10px" href="/lesson-room?room=${encodeURIComponent(state.roomId)}&mode=zoom">Open the meeting room</a>`
    : '';
  return `<p class="hint" role="status">${escapeHtml(state.browserNote)}${back}</p>`;
}

function renderPrejoin(hint = '') {
  const room = state.room || {};
  const node = root();
  if (!node) return;
  node.innerHTML = `
    <div class="room-root">
      ${roomHeader()}
      <div class="prejoin">
        <div class="preview">
          <video id="previewVideo" autoplay playsinline muted></video>
          <div class="preview-off" id="previewOff" hidden>Camera is off</div>
        </div>
        <div class="prejoin-side">
          <h1>Join the lesson</h1>
          <p class="sub">${escapeHtml(room.learnerName ? `Lesson with ${room.learnerName}` : 'Your Idilewa lesson')}${room.durationMinutes ? ` · ${Number(room.durationMinutes)} minutes` : ''}</p>
          <label class="field">Your name<input id="roomNameInput" maxlength="40" autocomplete="name" value="${escapeHtml(state.me.name === 'Guest' ? '' : state.me.name)}" placeholder="How others will see you" /></label>
          <div class="prejoin-toggles">
            <button type="button" class="ctrl ${state.me.mic ? 'is-on' : 'is-off'}" data-room-action="preview-mic" aria-pressed="${state.me.mic}" ${state.me.pending.includes('audio') ? 'disabled' : ''}>${state.me.mic ? ICONS.mic : ICONS.micOff}<span class="label">${state.me.pending.includes('audio') ? 'Starting microphone…' : state.me.mic ? 'Microphone on' : 'Microphone off'}</span></button>
            <button type="button" class="ctrl ${state.me.cam ? 'is-on' : 'is-off'}" data-room-action="preview-cam" aria-pressed="${state.me.cam}" ${state.me.pending.includes('video') ? 'disabled' : ''}>${state.me.cam ? ICONS.cam : ICONS.camOff}<span class="label">${state.me.pending.includes('video') ? 'Starting camera…' : state.me.cam ? 'Camera on' : 'Camera off'}</span></button>
          </div>
          <div data-device-slot="prejoin">${deviceRow()}</div>
          ${browserNoteMarkup()}
          ${hint ? `<p class="hint warn">${escapeHtml(hint)}<button type="button" class="btn" data-room-action="retry-media" style="min-height:40px;padding:0 14px;margin-left:10px">Try again</button></p>` : ''}
          <div class="room-actions">
            <button type="button" class="btn primary" data-room-action="join">Join lesson</button>
            <a class="btn" href="/">Back to Idilewa</a>
          </div>
          <p class="note">This lesson runs inside Idilewa. Nothing opens outside idilewa.com. A lesson can be recorded only when everyone in it agrees.</p>
          ${hostHint()}
        </div>
      </div>
    </div>`;
  attachPreview();
}

function renderNotice({ title, message, actions = '' }) {
  const node = root();
  if (!node) return;
  node.innerHTML = `
    <div class="room-root">
      ${state.room ? roomHeader() : ''}
      <div class="room-card">
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(message)}</p>
        <div class="room-actions">${actions}<a class="btn" href="/">Back to Idilewa</a></div>
      </div>
    </div>`;
}

function showError(message) {
  state.phase = 'error';
  renderNotice({
    title: 'This room is not open',
    message: message || 'The lesson room could not be opened.',
    actions: '<button type="button" class="btn primary" data-room-action="reload">Try again</button>',
  });
}

function showLeft() {
  state.phase = 'left';
  renderNotice({
    title: 'You left the lesson',
    message: 'The room stays open for the others. You can come back at any time.',
    actions: `<button type="button" class="btn primary" data-room-action="rejoin">Rejoin lesson</button>
      <button type="button" class="btn ghost" data-room-action="watch-recording">Lesson recordings</button>`,
  });
}

// Long enough for a real permission prompt, short enough that a request the
// browser never answers cannot own the buttons for the rest of the lesson.
const MEDIA_WAIT_MS = 15000;

/**
 * A capture request that never settled used to leave `pending` set forever, so
 * the camera, microphone and screen buttons all returned before doing anything.
 * That is the "I click the camera and nothing happens" report.
 */
function mediaBusy(what = 'camera') {
  if (!state.me.pending) return false;
  if (Date.now() - state.pendingSince <= MEDIA_WAIT_MS) return true;
  state.me.pending = '';
  state.pendingSince = 0;
  state.me.error = `Your ${what} did not start. Try again.`;
  renderMediaUi();
  return false;
}

/**
 * Asks the browser for whichever device is still missing and wires the result
 * into the live call. Called at join, from the pre-join preview, and again every
 * time someone switches a device back on after it was off or had failed.
 * Two callers share one request: two captures in flight make the second hang
 * behind the first permission prompt.
 */
async function requestMedia(kinds = ['audio', 'video']) {
  if (state.mediaRequest) return state.mediaRequest;
  state.mediaRequest = runMediaRequest(kinds).finally(() => { state.mediaRequest = null; });
  return state.mediaRequest;
}

async function runMediaRequest(kinds = ['audio', 'video']) {
  const want = kinds.filter((kind) => (kind === 'video' ? state.me.cam : state.me.mic));
  if (!want.length) return state.me.stream;
  if (!navigator.mediaDevices?.getUserMedia) {
    state.me.error = 'This browser cannot share a camera or microphone.';
    return state.me.stream;
  }
  state.me.pending = want.join('+');
  state.pendingSince = Date.now();
  refreshMediaButtons();
  let failure = '';
  try {
    const { stream, added, errors } = await ensureTracks({
      stream: state.me.stream,
      want,
      getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
      deviceIds: state.deviceIds,
      devices: state.devices.video,
    });
    state.me.stream = stream;
    // A camera that only answered on the second or third try is a success, so
    // the warning is for the device that is still missing, not for the tries.
    const stillMissing = want.filter((kind) => !trackOf(stream, kind));
    state.me.error = stillMissing.length && errors.length
      ? describeMediaError(mostUsefulError(errors))
      : '';
    failure = state.me.error;
    for (const kind of Object.keys(added)) {
      const track = added[kind];
      track.enabled = true;
      watchTrack(kind, track);
      await sendTrackToPeers(kind, track);
    }
    // A refused device keeps its switch on, so the next try asks again instead
    // of leaving the room muted with no way back.
    if (Object.keys(added).length) {
      broadcastMedia();
      void listDevices();
    }
  } finally {
    state.me.pending = '';
    state.pendingSince = 0;
  }
  renderMediaUi();
  if (failure) toast(failure);
  return state.me.stream;
}

/** Hands a track that arrived late to every call already open. */
async function sendTrackToPeers(kind, track) {
  // While a screen is shared it owns the video sender; the camera waits.
  if (kind === 'video' && state.me.screen) return;
  for (const peer of state.peers.values()) {
    const sender = kind === 'video' ? peer.videoSender : peer.audioSender;
    if (!sender) continue;
    try {
      await sender.replaceTrack(track);
    } catch (_) {
      /* a peer that left mid-swap needs nothing */
    }
  }
}

/**
 * A camera can be taken away mid-lesson: another app grabs it, the tablet locks,
 * a headset is unplugged. Say so and switch that device off instead of leaving a
 * frozen tile that looks like the lesson is still running.
 */
function watchTrack(kind, track) {
  track.addEventListener?.('ended', () => {
    if (kind === 'video') state.me.cam = false;
    else state.me.mic = false;
    state.me.error = kind === 'video'
      ? 'Your camera stopped. Start it again when you are ready.'
      : 'Your microphone stopped. Start it again when you are ready.';
    broadcastMedia();
    renderMediaUi();
    toast(state.me.error);
  });
}

function captureDraftName() {
  const input = document.getElementById('roomNameInput');
  if (!input) return;
  state.me.name = sanitizeName(input.value, state.me.name);
}

/** Rebuild every call that gave up, without making anyone rejoin the room. */
function reconnectPeers() {
  const stuck = [...state.peers.keys()].filter((id) => state.peers.get(id)?.connectionState !== 'connected');
  for (const id of stuck) resetPeer(id);
  if (!stuck.length) syncStage();
}

/** The one action offered with a media warning: ask for the missing devices again. */
async function retryMedia() {
  state.me.error = '';
  const want = [];
  if (!trackOf(state.me.stream, 'audio')) {
    state.me.mic = true;
    want.push('audio');
  }
  if (!trackOf(state.me.stream, 'video')) {
    state.me.cam = true;
    want.push('video');
  }
  if (!want.length) {
    renderMediaUi();
    return;
  }
  await requestMedia(want);
  broadcastMedia();
}

/**
 * The "Starting camera…" state only touches the buttons, so a lesson in progress
 * never has its tiles rebuilt just because a device is warming up.
 */
function refreshMediaButtons() {
  if (state.phase === 'prejoin') {
    captureDraftName();
    renderPrejoin(state.me.error);
    return;
  }
  const bar = document.querySelector('.controls');
  if (bar) bar.innerHTML = controlsMarkup();
}

function renderMediaUi() {
  if (state.phase === 'prejoin') {
    captureDraftName();
    renderPrejoin(state.me.error);
    return;
  }
  if (state.phase === 'live') {
    renderRoom();
    return;
  }
  syncStage();
}


function sendSignal(payload) {
  const channel = state.channel;
  if (!channel) return;
  void channel.send({ type: 'broadcast', event: 'signal', payload: { ...payload, from: state.me.id } });
}

/**
 * What other people see has to match what the room really carries: a switch
 * that is on while no track exists would show a camera icon over an empty tile.
 */
function liveMediaState() {
  return {
    mic: Boolean(trackOf(state.me.stream, 'audio')) && state.me.mic,
    cam: Boolean(trackOf(state.me.stream, 'video')) && state.me.cam,
    screen: state.me.screen,
  };
}

function broadcastMedia() {
  const live = liveMediaState();
  sendSignal({ type: 'media', ...live });
  // A person who joins later never sees that message, so presence carries the
  // same answer: without it a learner joining mid-presentation would hide the
  // screen tile behind an avatar.
  const channel = state.channel;
  if (channel) void channel.track({ name: state.me.name, ...live }).catch(() => {});
}

function peerEntry(id, extra = {}) {
  const existing = state.peers.get(id);
  if (existing) {
    if (extra.name) existing.name = extra.name;
    return existing;
  }
  const entry = {
    id,
    name: 'Learner',
    mic: true,
    cam: true,
    screen: false,
    stream: null,
    connectionState: 'connecting',
    pendingIce: [],
    retries: 0,
    retryTimer: 0,
    ...extra,
  };
  state.peers.set(id, entry);
  return entry;
}

function clearPeerTimer(entry) {
  if (entry?.retryTimer) window.clearTimeout(entry.retryTimer);
  if (entry) entry.retryTimer = 0;
}

/**
 * A call that has not connected is not always dead: a network can drop the
 * first few attempts and still allow the next one. The peer that started the
 * call offers again with fresh network candidates, a few times, then stops and
 * says so.
 */
function scheduleIceRetry(id) {
  const entry = state.peers.get(id);
  if (!entry || !entry.pc) return;
  if (entry.pc.connectionState === 'connected') return;
  if (!shouldInitiate(state.me.id, id)) return;
  const delay = iceRetryDelay(entry.retries);
  if (!delay) {
    entry.connectionState = 'failed';
    syncStage();
    return;
  }
  clearPeerTimer(entry);
  entry.retryTimer = window.setTimeout(() => {
    const current = state.peers.get(id);
    if (!current || current.pc?.connectionState === 'connected') return;
    current.retries += 1;
    void offerTo(id, { iceRestart: true });
  }, delay);
}

function peerConnection(id) {
  const entry = peerEntry(id);
  if (entry.pc) return entry.pc;
  const pc = new RTCPeerConnection({ iceServers: iceServers(mediaEnv) });
  entry.pc = pc;
  const audioTrack = state.me.stream?.getAudioTracks()[0] || null;
  const videoTrack = state.me.stream?.getVideoTracks()[0] || null;
  entry.audioSender = audioTrack
    ? pc.addTrack(audioTrack, state.me.stream)
    : pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
  entry.videoSender = videoTrack
    ? pc.addTrack(videoTrack, state.me.stream)
    : pc.addTransceiver('video', { direction: 'sendrecv' }).sender;
  if (state.screenTrack) {
    void entry.videoSender.replaceTrack(state.screenTrack)
      .then(() => tuneScreenSender(entry.videoSender))
      .catch(() => {});
  }

  pc.onicecandidate = (event) => {
    if (!event.candidate) return;
    sendSignal({ type: 'ice', to: id, candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate });
  };
  pc.ontrack = (event) => {
    // Sound and picture can arrive in separate events, and a browser may hand
    // back a fresh stream each time. Keep one stream per peer so a later track
    // never replaces the one already playing.
    const incoming = event.streams && event.streams[0] ? event.streams[0] : null;
    if (!entry.stream) entry.stream = incoming || new MediaStream();
    if (incoming && incoming !== entry.stream) {
      for (const track of incoming.getTracks()) {
        if (!entry.stream.getTracks().includes(track)) entry.stream.addTrack(track);
      }
    }
    if (!entry.stream.getTracks().includes(event.track)) entry.stream.addTrack(event.track);
    const refresh = () => syncStage();
    event.track.addEventListener?.('mute', refresh);
    event.track.addEventListener?.('unmute', refresh);
    syncStage();
  };
  pc.onconnectionstatechange = () => {
    entry.connectionState = pc.connectionState;
    if (pc.connectionState === 'connected') {
      entry.retries = 0;
      clearPeerTimer(entry);
    } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      scheduleIceRetry(id);
    }
    syncStage();
  };
  return pc;
}

async function offerTo(id, { iceRestart = false } = {}) {
  const pc = peerConnection(id);
  if (pc.signalingState !== 'stable') return;
  try {
    const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
    await pc.setLocalDescription(offer);
    sendSignal({ type: 'offer', to: id, sdp: pc.localDescription });
    scheduleIceRetry(id);
  } catch (_) {
    /* the retry timer asks again */
  }
}

/** Rebuild a call that wedged half-negotiated, keeping the person on screen. */
function resetPeer(id) {
  const entry = state.peers.get(id);
  if (!entry) return;
  clearPeerTimer(entry);
  try { entry.pc?.close(); } catch (_) { /* already closed */ }
  entry.pc = null;
  entry.audioSender = null;
  entry.videoSender = null;
  entry.pendingIce = [];
  entry.stream = null;
  entry.connectionState = 'connecting';
  entry.retries = 0;
  if (shouldInitiate(state.me.id, id)) {
    window.setTimeout(() => { void offerTo(id, { iceRestart: true }); }, 400);
  }
  syncStage();
}

async function flushIce(peer) {
  const queued = peer.pendingIce || [];
  peer.pendingIce = [];
  for (const candidate of queued) {
    try {
      await peer.pc.addIceCandidate(candidate);
    } catch (_) { /* a stale candidate is safe to ignore */ }
  }
}

function dropPeer(id) {
  const peer = state.peers.get(id);
  if (!peer) return;
  clearPeerTimer(peer);
  try { peer.pc?.close(); } catch (_) { /* already closed */ }
  state.peers.delete(id);
  syncStage();
}

async function handleSignal(message) {
  if (!message || message.from === state.me.id) return;
  if (message.to && message.to !== state.me.id) return;
  if (!isRoomMessage(message)) return;
  const from = message.from;

  if (message.type === 'chat') {
    state.chat.push({ name: state.peers.get(from)?.name || 'Guest', text: message.text, mine: false });
    if (state.panel === 'chat') renderPanel();
    return;
  }
  if (message.type === 'media') {
    const peer = state.peers.get(from);
    if (!peer) return;
    peer.mic = message.mic;
    peer.cam = message.cam;
    peer.screen = message.screen;
    syncStage();
    return;
  }
  if (message.type === 'share-ask') {
    if (message.from === state.me.id) return;
    state.shareAsk = { from, at: Date.now() };
    refreshShareAsk();
    toast(`${nameOf(from)} asked you to share your screen.`);
    return;
  }
  if (message.type === 'record-ask') {
    state.record.votes = [];
    state.record.ask = { id: String(message.askId), by: from, at: Date.now() };
    refreshRecordingUi();
    toast('A recording was requested for this lesson.');
    return;
  }
  if (message.type === 'record-vote') {
    const ask = state.record.ask;
    if (!ask || ask.id !== String(message.askId) || ask.by !== state.me.id) return;
    state.record.votes = state.record.votes.filter((vote) => vote.peerId !== from);
    state.record.votes.push({
      peerId: from,
      agree: message.agree === true,
      userId: String(message.userId || ''),
      name: sanitizeName(message.name || '', state.peers.get(from)?.name || 'Guest'),
      at: new Date().toISOString(),
    });
    maybeStartRecording();
    return;
  }
  if (message.type === 'record-start') {
    state.record.active = true;
    state.record.by = from;
    state.record.startedAt = Date.now();
    state.record.ask = null;
    refreshRecordingUi();
    toast('This lesson is being recorded.');
    return;
  }
  if (message.type === 'record-stop') {
    const wasActive = state.record.active;
    state.record.active = false;
    state.record.ask = null;
    state.record.votes = [];
    refreshRecordingUi();
    if (wasActive) toast('Recording stopped.');
    return;
  }
  if (message.type === 'bye') {
    dropPeer(from);
    return;
  }
  if (message.type === 'hello') {
    const announced = sanitizeName(message.name, '');
    peerEntry(from, announced ? { name: announced } : {});
    // Answer with what the room is carrying right now, so a newcomer knows a
    // screen is already being shared.
    sendSignal({ type: 'media', ...liveMediaState(), to: from });
    syncStage();
    if (shouldInitiate(state.me.id, from)) void offerTo(from);
    if (state.record.active && state.record.by === state.me.id && !state.record.auto) {
      stopRecording(true, 'Someone joined, so recording stopped. Everyone needs to agree again.');
    }
    maybeAutoRecord();
    return;
  }
  if (message.type === 'offer') {
    peerEntry(from);
    const pc = peerConnection(from);
    try {
      if (pc.signalingState !== 'stable') {
        // Both sides offered at once. The one that did not start the call
        // drops its own offer; the other keeps theirs, so nobody answers twice.
        if (!politeFor(state.me.id, from)) return;
        await pc.setLocalDescription({ type: 'rollback' });
      }
      await pc.setRemoteDescription(message.sdp);
      await flushIce(state.peers.get(from));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal({ type: 'answer', to: from, sdp: pc.localDescription });
      syncStage();
    } catch (_) {
      // A half-applied description wedges the call, so start that one again.
      resetPeer(from);
    }
    return;
  }
  if (message.type === 'answer') {
    const peer = state.peers.get(from);
    if (!peer?.pc || peer.pc.signalingState !== 'have-local-offer') return;
    try {
      await peer.pc.setRemoteDescription(message.sdp);
      await flushIce(peer);
      syncStage();
    } catch (_) {
      resetPeer(from);
    }
    return;
  }
  if (message.type === 'ice') {
    const peer = state.peers.get(from);
    if (!peer) return;
    if (!peer.pc?.remoteDescription) {
      peer.pendingIce.push(message.candidate);
      return;
    }
    try {
      await peer.pc.addIceCandidate(message.candidate);
    } catch (_) { /* a stale candidate is safe to ignore */ }
  }
}

async function connectChannel() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('The live room service is not available right now.');
  }
  const channel = supabase.channel(roomChannelName(state.roomId), {
    config: { presence: { key: state.me.id }, broadcast: { self: false } },
  });
  state.channel = channel;

  channel.on('presence', { event: 'sync' }, () => {
    const present = channel.presenceState();
    for (const id of Object.keys(present)) {
      if (id === state.me.id) continue;
      const meta = Array.isArray(present[id]) ? present[id][0] : null;
      const announced = sanitizeName(meta?.name, '');
      const peer = peerEntry(id, announced ? { name: announced } : {});
      if (meta) {
        peer.mic = meta.mic !== false;
        peer.cam = meta.cam !== false;
        peer.screen = Boolean(meta.screen);
      }
      if (!peer.pc && shouldInitiate(state.me.id, id)) void offerTo(id);
    }
    for (const id of [...state.peers.keys()]) {
      if (!present[id]) dropPeer(id);
    }
    syncStage();
    maybeAutoRecord();
  });
  channel.on('broadcast', { event: 'signal' }, ({ payload }) => { void handleSignal(payload); });

  await new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('The lesson room could not connect. Check your connection and try again.'));
    }, 15000);
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        window.clearTimeout(timer);
        resolve();
        return;
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        window.clearTimeout(timer);
        reject(new Error('The lesson room could not connect. Check your connection and try again.'));
      }
    });
  });

  await channel.track({ name: state.me.name, ...liveMediaState() });
  sendSignal({ type: 'hello', name: state.me.name });
}

function startTimer() {
  window.clearInterval(state.timer);
  state.timer = window.setInterval(() => {
    const node = document.getElementById('roomTimer');
    if (node) node.textContent = formatDuration((Date.now() - state.joinedAt) / 1000);
    const recTimer = document.getElementById('roomRecTimer');
    if (recTimer && state.record.active) {
      recTimer.textContent = durationLabel((Date.now() - state.record.startedAt) / 1000);
    }
  }, 1000);
}

/**
 * A tutor who pressed the lobby button expects the screen picker to open once
 * the lesson is live, not to have to find the control again.
 */
async function joinThenShare() {
  // Open the picker first, while the click still counts as a user gesture, then
  // join and share the chosen screen.
  const picked = await pickScreenSource();
  await join();
  if (state.phase !== 'live') {
    stopDisplay(picked?.display);
    return;
  }
  if (picked) await beginScreenShare(picked);
}

async function join() {
  const input = document.getElementById('roomNameInput');
  state.me.name = sanitizeName(input?.value || state.me.name, 'Guest');
  const button = document.querySelector('[data-room-action="join"]');
  if (button) {
    button.disabled = true;
    button.textContent = 'Joining…';
  }
  state.phase = 'joining';
  try {
    // A phone that is still asking about the camera must not keep the room
    // waiting: join now, and hand the picture over when it arrives.
    await Promise.race([requestMedia(['audio', 'video']), new Promise((resolve) => { window.setTimeout(resolve, 8000); })]);
    await connectChannel();
    state.phase = 'live';
    state.joinedAt = Date.now();
    renderRoom();
    startTimer();
    maybeAutoRecord();
    if (state.me.error) toast(state.me.error);
  } catch (error) {
    state.phase = 'prejoin';
    renderPrejoin(state.me.error);
    toast(error instanceof Error ? error.message : 'The lesson room could not be opened.');
  }
}

async function toggleMic() {
  if (mediaBusy('microphone')) {
    toast('Your microphone is still starting. Give it a moment.');
    return;
  }
  const track = trackOf(state.me.stream, 'audio');
  // No microphone yet: the button means "start it", not "mute nothing".
  if (!track) {
    state.me.mic = true;
    state.me.error = '';
    renderRoom();
    await requestMedia(['audio']);
    broadcastMedia();
    return;
  }
  state.me.mic = !state.me.mic;
  track.enabled = state.me.mic;
  if (state.me.mic) state.me.error = '';
  broadcastMedia();
  renderRoom();
}

async function toggleCam() {
  if (mediaBusy('camera')) {
    toast('Your camera is still starting. Give it a moment.');
    return;
  }
  const track = trackOf(state.me.stream, 'video');
  // No camera yet: the button means "start it", not "hide nothing".
  if (!track) {
    state.me.cam = true;
    state.me.error = '';
    renderRoom();
    await requestMedia(['video']);
    broadcastMedia();
    return;
  }
  state.me.cam = !state.me.cam;
  track.enabled = state.me.cam;
  if (state.me.cam) state.me.error = '';
  broadcastMedia();
  renderRoom();
}

/**
 * The share ends on our button, on the browser's own "Stop sharing" bar, or when
 * the shared window is closed; all three arrive here. The learner must not be
 * left staring at the last frame of the screen, so the camera goes back on every
 * open sender, re-opened first if it was switched off while presenting.
 */
async function stopScreen({ announce = true } = {}) {
  if (state.screenStopping) return;
  if (!state.screenStream && !state.me.screen) return;
  state.screenStopping = true;
  try {
    const display = state.screenStream;
    state.screenTrack = null;
    state.screenStream = null;
    // Cleared before the camera is handed back: sendTrackToPeers() gives the
    // video sender to the camera only once the screen no longer owns it.
    state.me.screen = false;
    display?.getTracks?.().forEach((item) => { try { item.stop(); } catch (_) { /* already gone */ } });

    // Hand the video sender back to the camera when one is live. No camera is
    // not a reason to force one on: the tile returns to the person's initials.
    const camera = trackOf(state.me.stream, 'video');
    if (camera) camera.enabled = true;
    state.shareSource = '';

    for (const peer of state.peers.values()) {
      if (!peer.videoSender) continue;
      try {
        await peer.videoSender.replaceTrack(camera || null);
      } catch (_) {
        /* a peer that left mid-swap needs nothing */
      }
    }
    broadcastMedia();
    renderRoom();
    if (announce) toast(camera ? 'Screen sharing stopped. Back to your camera.' : 'Screen sharing stopped.');
  } finally {
    state.screenStopping = false;
  }
}

function tuneScreenTrack(track) {
  // Text has to stay readable for a learner reading along.
  try { track.contentHint = 'detail'; } catch (_) { /* older browsers ignore it */ }
  // Whole-screen capture can be 4K or larger. Cap the size for a smooth call,
  // but never wait for it: a browser that stalls on applyConstraints must not
  // stop the share from starting. The sender caps in tuneScreenSender already
  // bound the bitrate and frame rate.
  try {
    const pending = track.applyConstraints?.({
      width: { max: 1920 },
      height: { max: 1080 },
      frameRate: { max: 20 },
    });
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch (_) { /* some browsers ignore constraints on screen tracks */ }
}

async function tuneScreenSender(sender) {
  if (!sender) return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || !params.encodings.length) params.encodings = [{}];
    params.encodings[0].maxBitrate = 2_500_000;
    params.encodings[0].maxFramerate = 20;
    await sender.setParameters(params);
  } catch (_) { /* the default sender settings still work */ }
  // A fresh keyframe lets the other side paint the new source at once, including
  // when the whole screen replaced a single window mid-share.
  try {
    if (typeof sender.generateKeyFrame === 'function') await sender.generateKeyFrame();
  } catch (_) { /* optional browser helper */ }
}

function stopDisplay(display) {
  display?.getTracks?.().forEach((item) => { try { item.stop(); } catch (_) { /* already gone */ } });
}

/**
 * Asks the browser for the screen to share. This has to run directly inside the
 * click so the browser still counts it as a user gesture; waiting for the room
 * to connect first can outlast that window and make the share silently fail.
 */
async function pickScreenSource() {
  const mode = shareMode();
  if (mode === 'none') {
    toast(noShareReason());
    return null;
  }
  state.shareAsk = null;
  refreshShareAsk();
  let display = null;
  let source = mode;
  if (mode === 'screen') {
    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        // Only ask for a frame rate. Hard size hints on the picker are what made
        // "Entire Screen" fail to show; the size is capped on the track instead.
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      });
    } catch (error) {
      const name = String(error?.name || '');
      // Closing the picker is a decision, not a failure. A browser that says it
      // cannot capture the screen hands over to the camera instead.
      if (name === 'AbortError') return null;
      if (cameraShareSupported() && /NotSupported|TypeError/i.test(name)) {
        source = 'camera';
      } else {
        // Never swallow the refusal: a blocked permission and a closed picker
        // both used to end here with no message at all.
        toast(name === 'NotAllowedError'
          ? 'Screen sharing did not start. Pick a screen or window and press Share, or allow screen sharing in your browser, then try again.'
          : 'The screen could not be shared. Try again and pick a window or your whole screen.');
        return null;
      }
    }
  }
  if (!display) {
    // A phone or tablet shows the page with the rear camera. The stream is a
    // separate capture, so the person's own camera tile is not disturbed.
    try {
      display = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (error) {
      if (error?.name !== 'NotAllowedError' && error?.name !== 'AbortError') {
        toast('The camera could not be opened to share your page. Try again.');
      }
      return null;
    }
    source = 'camera';
  }
  const track = display?.getVideoTracks?.()[0];
  if (!track || track.readyState === 'ended') {
    display?.getTracks?.().forEach((item) => { try { item.stop(); } catch (_) { /* already gone */ } });
    toast('No screen was chosen, so nothing is shared yet.');
    return null;
  }
  return { display, track, source };
}

/** Starts the share at once, then hands the screen track to every open call. */
async function beginScreenShare({ display, track, source }) {
  tuneScreenTrack(track);
  state.screenStream = display;
  state.screenTrack = track;
  state.shareSource = source;
  state.me.screen = true;
  // The browser's own "Stop sharing" bar ends the track without telling us;
  // the ended event is how the room learns to hand the camera back.
  track.addEventListener('ended', () => { void stopScreen(); });
  // Show it locally and tell the room before touching the senders: a slow or
  // stalled sender must not hold the share back.
  broadcastMedia();
  renderRoom();
  for (const peer of state.peers.values()) {
    if (!peer.videoSender) continue;
    void peer.videoSender.replaceTrack(track)
      .then(() => tuneScreenSender(peer.videoSender))
      .catch(() => { /* a peer that left mid-swap needs nothing */ });
  }
  toast(source === 'camera'
    ? 'This device cannot capture the screen, so your camera is showing your page. Everyone in the room can see it.'
    : 'You are sharing your screen. Everyone in the room can see it.');
}

async function toggleScreen() {
  if (state.me.screen) {
    void stopScreen();
    return;
  }
  const picked = await pickScreenSource();
  if (!picked) return;
  await beginScreenShare(picked);
}

function leave({ silent = false } = {}) {
  stopRecording(true, '');
  sendSignal({ type: 'bye' });
  for (const peer of state.peers.values()) {
    clearPeerTimer(peer);
    try { peer.pc?.close(); } catch (_) { /* already closed */ }
  }
  state.peers.clear();
  window.clearInterval(state.timer);
  const channel = state.channel;
  state.channel = null;
  if (channel) {
    void channel.untrack().finally(() => { if (supabase) void supabase.removeChannel(channel); });
  }
  if (state.screenStream) state.screenStream.getTracks().forEach((track) => track.stop());
  else state.screenTrack?.stop();
  state.screenTrack = null;
  state.screenStream = null;
  releaseTracks(state.me.stream);
  state.me.stream = null;
  state.me.screen = false;
  state.shareSource = '';
  state.shareAsk = null;
  state.me.pending = '';
  if (!silent) showLeft();
}

function togglePanel(panel) {
  state.panel = state.panel === panel ? 'none' : panel;
  const controls = document.querySelector('.controls');
  if (controls) controls.innerHTML = controlsMarkup();
  renderPanel();
}

async function copyInvite() {
  const link = roomShareUrl(window.location.origin, state.roomId);
  try {
    await navigator.clipboard.writeText(link);
    toast('Room link copied. It opens inside Idilewa.');
  } catch (_) {
    toast(link);
  }
}


let recorder = null;

function peerIdsInRoom() {
  return [state.me.id, ...state.peers.keys()];
}

function nameOf(peerId) {
  if (peerId === state.me.id) return state.me.name;
  return state.peers.get(peerId)?.name || 'Someone';
}

function recordingPill() {
  if (!state.record.active) return '';
  const elapsed = durationLabel((Date.now() - state.record.startedAt) / 1000);
  return `<span class="room-rec" role="status"><span class="dot" aria-hidden="true"></span>Recording <b id="roomRecTimer">${elapsed}</b></span>`;
}

function consentCard() {
  const ask = state.record.ask;
  if (!ask) return '';
  const mine = ask.by === state.me.id;
  const status = consentStatus(state.record.votes, peerIdsInRoom());
  const waiting = status.waiting.length;
  if (mine) {
    return `<div class="record-ask" role="status">
      <div class="record-ask-text">
        <strong>Waiting for everyone to agree</strong>
        <p>${waiting === 1 ? 'One person has not answered yet.' : `${waiting} people have not answered yet.`} Nothing is recorded until everyone says yes.</p>
      </div>
      <div class="record-ask-actions">
        <button type="button" class="btn ghost" data-room-action="record-cancel">Cancel</button>
      </div>
    </div>`;
  }
  return `<div class="record-ask" role="dialog" aria-labelledby="recordAskTitle">
    <div class="record-ask-text">
      <strong id="recordAskTitle">${escapeHtml(nameOf(ask.by))} would like to record this lesson</strong>
      <p>Recording helps keep lessons safe and helps teaching improve. Only the tutor, the learner and their guardian can watch it, and it is deleted after ${RETENTION_DAYS} days.</p>
    </div>
    <div class="record-ask-actions">
      <button type="button" class="btn primary" data-room-action="consent-yes">I agree</button>
      <button type="button" class="btn ghost" data-room-action="consent-no">No, not now</button>
    </div>
  </div>`;
}

function refreshRecordingUi() {
  const slot = document.getElementById('roomRecSlot');
  if (slot) slot.innerHTML = recordingPill();
  const consent = document.getElementById('roomConsent');
  if (consent) consent.innerHTML = consentCard();
  const controls = document.querySelector('.controls');
  if (controls) controls.innerHTML = controlsMarkup();
}

async function sessionAccessToken() {
  if (!isSupabaseConfigured || !supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (session?.user?.id) {
      state.me.userId = session.user.id;
      void refreshHost();
    }
    return session?.access_token || '';
  } catch (_) {
    return '';
  }
}

function recordingTiles() {
  const tiles = [{
    video: document.querySelector(`[data-tile="${state.me.id}"] video`),
    name: state.me.name,
    initials: initials(state.me.name),
  }];
  for (const peer of state.peers.values()) {
    tiles.push({
      video: document.querySelector(`[data-tile="${peer.id}"] video`),
      name: peer.name,
      initials: initials(peer.name),
    });
  }
  return tiles;
}

function recordingStreams() {
  const streams = [];
  if (state.me.stream) streams.push(state.me.stream);
  for (const peer of state.peers.values()) if (peer.stream) streams.push(peer.stream);
  return streams;
}

function askToRecord() {
  const askId = createPeerId();
  state.record.votes = [{
    peerId: state.me.id,
    agree: true,
    userId: state.me.userId,
    name: state.me.name,
    at: new Date().toISOString(),
  }];
  state.record.ask = { id: askId, by: state.me.id, at: Date.now() };
  sendSignal({ type: 'record-ask', askId });
  refreshRecordingUi();
  maybeStartRecording();
  window.setTimeout(() => {
    if (state.record.ask?.id === askId && !state.record.active) {
      cancelAsk('Nobody answered, so nothing was recorded.');
    }
  }, 60_000);
}

async function voteRecording(agree) {
  const ask = state.record.ask;
  if (!ask) return;
  state.record.ask = null;
  if (agree) await sessionAccessToken();
  sendSignal({
    type: 'record-vote',
    askId: ask.id,
    agree,
    userId: agree ? state.me.userId : '',
    name: state.me.name,
  });
  refreshRecordingUi();
  if (!agree) toast('Nothing will be recorded. Your answer went to the room.');
}

function maybeStartRecording() {
  const ask = state.record.ask;
  if (!ask || ask.by !== state.me.id) return;
  const status = consentStatus(state.record.votes, peerIdsInRoom());
  if (status.refused.length) {
    cancelAsk('Recording needs everyone to agree, so nothing was recorded.');
    return;
  }
  if (status.unsigned.length) {
    cancelAsk('Everyone has to be signed in before a lesson can be recorded.');
    return;
  }
  if (!status.ready) {
    refreshRecordingUi();
    return;
  }
  state.record.consent = state.record.votes
    .filter((vote) => vote.agree && vote.userId)
    .map((vote) => ({ id: vote.userId, name: vote.name || '', agreedAt: vote.at || new Date().toISOString() }));
  state.record.auto = false;
  state.record.ask = null;
  void startRecording();
}

function cancelAsk(message) {
  const ask = state.record.ask;
  state.record.ask = null;
  state.record.votes = [];
  if (ask) sendSignal({ type: 'record-stop' });
  refreshRecordingUi();
  if (message) toast(message);
}

async function startRecording() {
  const mimeType = pickMimeType((type) => window.MediaRecorder?.isTypeSupported?.(type));
  if (!mimeType) {
    toast('This browser cannot record a lesson. Try Chrome or Edge.');
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-recording-canvas', '');
  canvas.style.display = 'none';
  document.body.appendChild(canvas);

  state.record.active = true;
  state.record.by = state.me.id;
  state.record.startedAt = Date.now();
  state.record.recordingId = globalThis.crypto?.randomUUID?.() || createPeerId();
  state.record.failed = 0;

  recorder = createLessonRecorder({
    canvas,
    getTiles: recordingTiles,
    getAudioStreams: recordingStreams,
    mimeType,
    onSegment: (part) => { void saveSegment(part); },
    onError: () => {
      toast('Recording stopped. This device could not keep up.');
      stopRecording(true, '');
    },
  });

  if (!recorder.start()) {
    recorder = null;
    state.record.active = false;
    canvas.remove();
    toast('Recording could not start on this device.');
    refreshRecordingUi();
    return;
  }
  sendSignal({ type: 'record-start', recordingId: state.record.recordingId, auto: state.record.auto === true });
  refreshRecordingUi();
  toast(state.record.auto
    ? 'Recording started. This lesson is being recorded for safeguarding.'
    : 'Recording started. Everyone in the lesson agreed.');
}

function stopRecording(announce = true, message = 'Recording stopped. Saved parts are kept privately for 30 days.') {
  const wasActive = state.record.active;
  state.record.active = false;
  state.record.auto = false;
  state.record.ask = null;
  state.record.votes = [];
  if (recorder) {
    recorder.stop();
    recorder = null;
  }
  document.querySelectorAll('canvas[data-recording-canvas]').forEach((node) => node.remove());
  if (announce && wasActive) sendSignal({ type: 'record-stop' });
  refreshRecordingUi();
  if (wasActive && message) toast(message);
}

async function postRecording(token, body) {
  const response = await fetch('/api/lesson-recordings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    throw new Error(payload?.error || 'The recording could not be saved.');
  }
  return payload;
}

async function saveSegment(part) {
  const token = await sessionAccessToken();
  if (!token) return;
  state.record.saving += 1;
  const base = {
    meetingId: state.roomId,
    recordingId: state.record.recordingId,
    index: part.index,
    consent: state.record.consent,
    auto: true,
    mimeType: part.mimeType,
    sizeBytes: part.blob.size,
  };
  try {
    const created = await postRecording(token, { action: 'create', ...base });
    if (created.recordingId) state.record.recordingId = created.recordingId;
    // The bucket stores webm only, so the codec detail stays in the metadata.
    const { error } = await supabase.storage
      .from('lesson-recordings')
      .uploadToSignedUrl(created.path, created.token, part.blob, { contentType: 'video/webm' });
    if (error) throw error;
    await postRecording(token, {
      action: 'complete',
      ...base,
      recordingId: created.recordingId || base.recordingId,
      durationSeconds: part.durationSeconds,
      startedAt: part.startedAt,
      endedAt: part.endedAt,
    });
    toast(`Part ${part.index} saved · ${bytesLabel(part.blob.size)}`);
  } catch (error) {
    state.record.failed += 1;
    toast(`Part ${part.index} could not be saved. Keep the room open and check the connection.`);
  } finally {
    state.record.saving -= 1;
  }
}

async function onRecordClick() {
  if (state.record.active) {
    stopRecording(true);
    return;
  }
  const token = await sessionAccessToken();
  if (!token) {
    toast('Sign in as the tutor or learner to record this lesson.');
    return;
  }
  if (!state.record.supported) {
    toast('This browser cannot record a lesson. Try Chrome or Edge.');
    return;
  }
  if (!state.peers.size) {
    toast('Wait for the other person to join before recording.');
    return;
  }
  // The room records the lesson itself as soon as both sides are present, with
  // no consent prompt. The old ask helpers stay available for manual runs.
  state.record.auto = true;
  state.record.consent = [];
  state.record.ask = null;
  state.record.votes = [];
  void startRecording();
}

function autoRecordReady() {
  if (state.phase !== 'live') return false;
  if (!state.record.supported) return false;
  if (state.record.active) return false;
  if (!state.isHost && !state.isTutor) return false;
  if (!state.peers.size) return false;
  return true;
}

/** Start the safeguarding recording as soon as the tutor and learner are both here. */
function maybeAutoRecord() {
  if (!autoRecordReady()) return;
  state.record.auto = true;
  state.record.consent = [];
  void startRecording();
}

function onAction(action) {
  switch (action) {
    case 'join': void join(); break;
    case 'mic': void toggleMic(); break;
    case 'cam': void toggleCam(); break;
    case 'cam-flip': void switchCamera(); break;
    case 'retry-media': void retryMedia(); break;
    case 'reconnect': reconnectPeers(); break;
    case 'screen': void toggleScreen(); break;
    case 'join-share': void joinThenShare(); break;
    case 'ask-share': {
      if (!state.isHost) break;
      sendSignal({ type: 'share-ask' });
      toast('Asked the child to share their screen.');
      break;
    }
    case 'share-dismiss': {
      state.shareAsk = null;
      refreshShareAsk();
      break;
    }
    case 'screen-explain': {
      toast(noShareReason());
      break;
    }
    case 'people': togglePanel('people'); break;
    case 'chat': togglePanel('chat'); break;
    case 'invite': void copyInvite(); break;
    case 'record': void onRecordClick(); break;
    case 'record-cancel': cancelAsk('Recording request cancelled.'); break;
    case 'consent-yes': void voteRecording(true); break;
    case 'consent-no': void voteRecording(false); break;
    case 'watch-recording': window.location.assign(`/lesson-recordings?meeting=${encodeURIComponent(state.roomId)}`); break;
    case 'leave': leave(); break;
    case 'rejoin': void boot(); break;
    case 'reload': window.location.reload(); break;
    case 'preview-mic': {
      if (state.me.pending) break;
      state.me.mic = !state.me.mic;
      const track = trackOf(state.me.stream, 'audio');
      if (track) track.enabled = state.me.mic;
      if (state.me.mic && !track) void requestMedia(['audio']);
      else renderMediaUi();
      break;
    }
    case 'preview-cam': {
      if (state.me.pending) break;
      state.me.cam = !state.me.cam;
      const track = trackOf(state.me.stream, 'video');
      if (track) track.enabled = state.me.cam;
      if (state.me.cam && !track) void requestMedia(['video']);
      else renderMediaUi();
      break;
    }
    default: break;
  }
}

function bind() {
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-room-action]') : null;
    if (!target) return;
    event.preventDefault();
    onAction(target.dataset.roomAction);
  });
  // A chosen camera or microphone is a decision, so it travels with a change
  // event rather than a click and it is remembered for the next lesson.
  document.addEventListener('change', (event) => {
    const select = event.target instanceof Element ? event.target.closest('[data-room-device]') : null;
    if (!select) return;
    void switchDevice(select.dataset.roomDevice, select.value);
  });
  navigator.mediaDevices?.addEventListener?.('devicechange', () => { void listDevices(); });
  window.addEventListener('pagehide', () => leave({ silent: true }));
}

async function boot() {
  injectStyle();
  state.record.supported = recorderSupported();
  void listDevices();
  const node = root();
  if (!node) return;
  state.roomId = readRoomId(window.location.search);
  if (!state.roomId) {
    showError('Open the lesson room link your tutor sent you.');
    return;
  }
  state.phase = 'loading';
  node.innerHTML = '<div class="room-card"><h1>Opening your lesson room…</h1><p>One moment.</p></div>';
  try {
    state.room = await loadRoom(state.roomId);
  } catch (error) {
    showError(error instanceof Error ? error.message : 'This lesson room could not be opened.');
    return;
  }
  if (state.room.endedAt) {
    state.phase = 'ended';
    renderNotice({
      title: 'This lesson has ended',
      message: 'The tutor closed this room. Ask them for a new lesson time if you need to continue.',
    });
    return;
  }
  // The lesson itself runs in the embedded Zoom meeting: Zoom draws the room,
  // and this page stays idilewa.com from the first tap to the last. The
  // in-browser room below is the fallback for a deployment without the Meeting
  // SDK credentials, and for any browser the SDK cannot run in — a lesson a
  // child can open with their own camera and microphone beats a dead card.
  if (state.room.zoom?.enabled && roomMode(window.location.search) !== 'browser') {
    const support = zoomRoomSupported({
      userAgent: navigator.userAgent || '',
      hasWebRTC: typeof window.RTCPeerConnection === 'function',
      isWebView: inAppBrowser(),
    });
    if (support.supported) {
      let handedOver = false;
      try {
        const { mountZoomRoom } = await import('./zoomMeetingRoom.js');
        await mountZoomRoom({
          room: state.roomId,
          root: node,
          onUnavailable: ({ reason }) => {
            handedOver = true;
            startBrowserRoom(reason);
          },
        });
        return;
      } catch (error) {
        if (await recoverStalePage()) return;
        console.warn('[lesson-room] The meeting bundle could not be loaded; using the browser room.', error);
        if (!handedOver) startBrowserRoom('chunk');
        return;
      }
    }
    startBrowserRoom(support.reason);
    return;
  }
  startBrowserRoom(roomMode(window.location.search) === 'browser' ? 'chosen' : '');
}

/**
 * A page left open across a deploy asks for a bundle name that no longer
 * exists, which is the "Failed to fetch" a child sees days after a lesson was
 * booked. One reload with a fresh URL fixes it, once, without a loop.
 */
async function recoverStalePage() {
  const key = 'idilewa-lesson-room-reload';
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, '1');
  } catch {
    return false;
  }
  const url = new URL(window.location.href);
  url.searchParams.set('r', String(Date.now()));
  window.location.replace(url.toString());
  return true;
}

/** An in-app browser: a link opened from a message rather than a real browser. */
function inAppBrowser() {
  return /; wv\)|WebView|FBAN|FBAV|Instagram|Line\/|Snapchat|MicroMessenger/i.test(navigator.userAgent || '');
}

/**
 * The reason the lesson is in the browser room, in words a parent or a child
 * can act on. An empty reason is the ordinary path: no meeting was configured.
 */
function browserRoomNote(reason) {
  switch (reason) {
    case 'webview':
      return 'This link opened inside another app, so the meeting could not start. Your camera and microphone work here. For the full lesson room, open idilewa.com in Chrome or Safari.';
    case 'no-webrtc':
      return 'This browser cannot use a camera or microphone, so the lesson cannot run here. Open idilewa.com in Chrome, Edge, Firefox or Safari.';
    case 'sdk':
      return 'The meeting could not start in this browser, so your lesson is open here instead. Your camera and microphone work in this room.';
    case 'session':
      return 'The meeting server could not be reached from this browser, so your lesson is open here instead. Your camera and microphone work in this room.';
    case 'chunk':
      return 'Part of the page did not load, so your lesson is open in the browser room. Your camera and microphone work here.';
    case 'chosen':
      return 'You opened the browser room for this lesson. Your camera and microphone work here, and your tutor can join you from their lesson page.';
    default:
      return '';
  }
}

/**
 * The built-in room: WebRTC between the people in the lesson, with the
 * browser's own camera and microphone. It needs no meeting server, which is why
 * it is the answer when the embedded meeting cannot run.
 */
async function startBrowserRoom(reason = '') {
  state.browserNote = browserRoomNote(reason);
  state.browserReason = reason;
  state.me.name = (await suggestedName()) || 'Guest';
  void sessionAccessToken();
  state.phase = 'prejoin';
  renderPrejoin();
  void requestMedia(['audio', 'video']);
}

bind();
void boot();
