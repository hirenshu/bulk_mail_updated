import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

const API_BASE = "http://127.0.0.1:8000";

/* ═══════════════════════════════════════════════
   GLOBAL STYLES
═══════════════════════════════════════════════ */
const fontLink = document.createElement('link');
fontLink.rel = 'stylesheet';
fontLink.href = 'https://fonts.googleapis.com/css2?family=Syne:wght@400;500;600;700;800&family=DM+Sans:wght@300;400;500;600;700&display=swap';
document.head.appendChild(fontLink);

const styleTag = document.createElement('style');
styleTag.textContent = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --orange: #F2652D;
    --orange-dark: #C94E1E;
    --orange-glow: rgba(242,101,45,0.35);
    --blue: #233662;
    --blue-mid: #2E4A82;
    --blue-light: #3B5EA6;
    --blue-glow: rgba(35,54,98,0.4);
  }

  /* ── Responsive Layout ── */
  @media (max-width: 900px) {
    .main-layout { flex-direction: column !important; overflow-y: auto !important; height: auto !important; }
    .left-col { flex: none !important; min-width: 0 !important; }
    .right-col { flex: none !important; max-width: 100% !important; width: 100% !important; min-width: 0 !important; overflow-y: visible !important; }
  }
  @media (max-width: 600px) {
    .header-inner { padding: 10px 12px !important; }
    .main-layout { padding: 10px !important; }
    .tab-btn { padding: 7px 8px !important; font-size: 11px !important; }
    .rec-tab { font-size: 11px !important; }
    .hdr-select { min-width: 130px !important; font-size: 12px !important; }
    .msg-header-row { flex-wrap: wrap !important; }
  }

  /* ── Dark Theme ── */
  .theme-dark {
    --bg: #0A0E1A;
    --bg2: #0F1526;
    --surface: rgba(255,255,255,0.04);
    --surface2: rgba(255,255,255,0.07);
    --border: rgba(255,255,255,0.08);
    --border2: rgba(255,255,255,0.14);
    --text: #F0F4FF;
    --text2: #8A9BBD;
    --text3: #5A6A8A;
    --input-bg: rgba(255,255,255,0.05);
    --shadow: rgba(0,0,0,0.6);
    --card-shadow: 0 8px 32px rgba(0,0,0,0.5);
    --glow-bg: rgba(242,101,45,0.06);
  }
  /* ── Light Theme ── */
  .theme-light {
    --bg: #F0F3FA;
    --bg2: #E4E9F4;
    --surface: rgba(255,255,255,0.80);
    --surface2: rgba(255,255,255,0.95);
    --border: rgba(35,54,98,0.10);
    --border2: rgba(35,54,98,0.18);
    --text: #1A2540;
    --text2: #4A5A7A;
    --text3: #8A9ABB;
    --input-bg: rgba(255,255,255,0.85);
    --shadow: rgba(35,54,98,0.2);
    --card-shadow: 0 8px 32px rgba(35,54,98,0.12);
    --glow-bg: rgba(242,101,45,0.04);
  }

  body, input, select, textarea, button {
    font-family: 'DM Sans', system-ui, sans-serif !important;
  }

  /* ── Animations ── */
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
  @keyframes slideUp { from{opacity:0;transform:translateY(20px) scale(0.97)} to{opacity:1;transform:none} }
  @keyframes fadeIn { from{opacity:0} to{opacity:1} }
  @keyframes shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
  @keyframes borderGlow {
    0%,100%{ box-shadow: 0 0 0 1px rgba(242,101,45,0.3), 0 0 12px rgba(242,101,45,0.1); }
    50%{ box-shadow: 0 0 0 1px rgba(242,101,45,0.7), 0 0 24px rgba(242,101,45,0.25); }
  }
  @keyframes logScroll { from{opacity:0;transform:translateX(-8px)} to{opacity:1;transform:none} }
  @keyframes float {
    0%,100%{transform:translateY(0px) rotate(-2deg)}
    50%{transform:translateY(-14px) rotate(2deg)}
  }
  @keyframes orb {
    0%{transform:translate(0,0) scale(1)}
    33%{transform:translate(40px,-30px) scale(1.08)}
    66%{transform:translate(-20px,20px) scale(0.95)}
    100%{transform:translate(0,0) scale(1)}
  }

  /* ── Background Orbs ── */
  .bg-orb { position:fixed; border-radius:50%; filter:blur(80px); pointer-events:none; z-index:0; }

  /* ── Glass Cards ── */
  .glass {
    background: var(--surface);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    border: 1px solid var(--border);
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
  }
  .glass:hover { border-color: var(--border2); }

  /* ── 3D Buttons ── */
  .btn-3d {
    position:relative; cursor:pointer; font-family:inherit;
    font-weight:700; letter-spacing:0.3px;
    transition:all 0.13s cubic-bezier(0.34,1.56,0.64,1) !important;
    transform:translateY(-2px); user-select:none; border:none; outline:none;
  }
  .btn-3d:hover:not(:disabled) { transform:translateY(-4px) !important; filter:brightness(1.1); }
  .btn-3d:active:not(:disabled) { transform:translateY(1px) !important; filter:brightness(0.9); }
  .btn-3d:disabled { opacity:0.4; cursor:not-allowed; transform:none !important; }

  .btn-orange {
    background: linear-gradient(145deg, #F2652D, #D44E1A); color: white;
    box-shadow: 0 4px 0 #8A2D0C, 0 8px 24px rgba(242,101,45,0.4), inset 0 1px 0 rgba(255,255,255,0.28);
  }
  .btn-orange:hover:not(:disabled) { box-shadow: 0 6px 0 #8A2D0C, 0 14px 32px rgba(242,101,45,0.55), inset 0 1px 0 rgba(255,255,255,0.28); }
  .btn-orange:active:not(:disabled) { box-shadow: 0 1px 0 #8A2D0C, 0 4px 10px rgba(242,101,45,0.3); }

  .btn-blue {
    background: linear-gradient(145deg, #2E4A82, #1A2D5A); color: white;
    box-shadow: 0 4px 0 #0D1833, 0 8px 24px rgba(35,54,98,0.45), inset 0 1px 0 rgba(255,255,255,0.18);
  }
  .btn-blue:hover:not(:disabled) { box-shadow: 0 6px 0 #0D1833, 0 14px 32px rgba(35,54,98,0.6), inset 0 1px 0 rgba(255,255,255,0.18); }
  .btn-blue:active:not(:disabled) { box-shadow: 0 1px 0 #0D1833; }

  .btn-green {
    background: linear-gradient(145deg, #10B981, #059669); color: white;
    box-shadow: 0 4px 0 #035E44, 0 8px 24px rgba(16,185,129,0.4), inset 0 1px 0 rgba(255,255,255,0.22);
  }
  .btn-green:hover:not(:disabled) { box-shadow: 0 6px 0 #035E44, 0 14px 32px rgba(16,185,129,0.5); }
  .btn-green:active:not(:disabled) { box-shadow: 0 1px 0 #035E44; }

  .btn-red {
    background: linear-gradient(145deg, #EF4444, #DC2626); color: white;
    box-shadow: 0 4px 0 #7F1D1D, 0 8px 24px rgba(239,68,68,0.4), inset 0 1px 0 rgba(255,255,255,0.22);
  }
  .btn-red:hover:not(:disabled) { box-shadow: 0 6px 0 #7F1D1D, 0 14px 32px rgba(239,68,68,0.5); }
  .btn-red:active:not(:disabled) { box-shadow: 0 1px 0 #7F1D1D; }

  .btn-ghost {
    background: var(--surface2); color: var(--text2);
    border: 1px solid var(--border2) !important;
    box-shadow: 0 3px 0 var(--shadow), 0 6px 16px rgba(0,0,0,0.08);
  }
  .btn-ghost:hover:not(:disabled) { box-shadow: 0 5px 0 var(--shadow), 0 10px 24px rgba(0,0,0,0.14); color: var(--text); }
  .btn-ghost:active:not(:disabled) { box-shadow: 0 1px 0 var(--shadow); }

  .btn-amber {
    background: linear-gradient(145deg, #F59E0B, #D97706); color: white;
    box-shadow: 0 4px 0 #784A00, 0 8px 24px rgba(245,158,11,0.4), inset 0 1px 0 rgba(255,255,255,0.22);
  }
  .btn-amber:hover:not(:disabled) { box-shadow: 0 6px 0 #784A00, 0 14px 32px rgba(245,158,11,0.5); }
  .btn-amber:active:not(:disabled) { box-shadow: 0 1px 0 #784A00; }

  /* ── Inputs ── */
  .g-input {
    width:100%; padding:10px 14px; border-radius:10px;
    border:1.5px solid var(--border2); background: var(--input-bg);
    color: var(--text); font-size:13.5px; font-weight:500;
    font-family:inherit; outline:none;
    transition: border-color 0.2s, box-shadow 0.2s; backdrop-filter: blur(8px);
  }
  .g-input::placeholder { color: var(--text3); }
  .g-input:focus { border-color: var(--orange) !important; box-shadow: 0 0 0 3px rgba(242,101,45,0.15), 0 2px 8px rgba(242,101,45,0.08); }

  .g-select {
    width:100%; padding:10px 14px; border-radius:10px;
    border:1.5px solid var(--border2); background: var(--input-bg);
    color: var(--text); font-size:13.5px; font-weight:500;
    font-family:inherit; outline:none; cursor:pointer;
    appearance:none; -webkit-appearance:none;
    background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='7' viewBox='0 0 12 7'%3E%3Cpath fill='%23F2652D' d='M0 0l6 7 6-7z'/%3E%3C/svg%3E");
    background-repeat:no-repeat; background-position:right 14px center;
    backdrop-filter: blur(8px); transition: border-color 0.2s, box-shadow 0.2s;
  }
  .g-select:focus { border-color: var(--orange) !important; box-shadow: 0 0 0 3px rgba(242,101,45,0.15); }
  .g-select option { background: #1A2540; color: white; }

  /* ── Section Header ── */
  .sec-title {
    font-size:13px; font-weight:800; text-transform:uppercase; color:#C9D1D9;
    display:flex; align-items:center; gap:8px; margin-bottom:14px;
  }
  .sec-title-dot { width:6px; height:6px; border-radius:50%; background:linear-gradient(135deg,#F2652D,#D44E1A); box-shadow:0 0 8px rgba(242,101,45,0.6); }

  /* ── Tab Buttons ── */
  .tab-btn {
    flex:1; padding:9px 6px; border-radius:9px; cursor:pointer; font-family:inherit;
    font-size:12px; font-weight:700; text-align:center; user-select:none;
    border:1.5px solid var(--border2); background:var(--surface); color:var(--text2);
    transition:all 0.14s ease;
  }
  .tab-btn:hover { color:var(--text); border-color:rgba(242,101,45,0.4); }
  .tab-btn.active {
    background:linear-gradient(145deg,#F2652D,#D44E1A); color:white; border-color:#F2652D;
    box-shadow:0 3px 0 #8A2D0C, 0 6px 18px rgba(242,101,45,0.38), inset 0 1px 0 rgba(255,255,255,0.22);
  }

  /* ── View Tab (Compose / Dashboard) ── */
  .view-tab {
    padding:9px 20px; border-radius:10px; cursor:pointer; font-family:inherit;
    font-size:13px; font-weight:700; border:1.5px solid var(--border2);
    background:var(--surface); color:var(--text2); transition:all 0.14s ease;
    display:flex; align-items:center; gap:7px;
  }
  .view-tab:hover { color:var(--text); border-color:rgba(242,101,45,0.4); }
  .view-tab.active {
    background:linear-gradient(145deg,#233662,#1A2D5A); color:white; border-color:#233662;
    box-shadow:0 3px 0 #0D1833, 0 6px 18px rgba(35,54,98,0.45);
  }

  /* ── Quill ── */
  .quill-wrap .ql-toolbar { border:none !important; border-bottom:1px solid var(--border2) !important; background:var(--surface); padding:6px 10px; }
  .quill-wrap .ql-container { border:none !important; background:transparent; font-family:'DM Sans',sans-serif !important; }
  .quill-wrap .ql-editor { min-height:200px; max-height:450px; overflow-y:auto; font-size:14px; color:var(--text); }
  .quill-wrap .ql-editor.ql-blank::before { color:var(--text3); font-style:normal; }
  .quill-wrap .ql-stroke { stroke: var(--text2) !important; }
  .quill-wrap .ql-fill { fill: var(--text2) !important; }
  .quill-wrap .ql-picker-label { color: var(--text2) !important; }
  .theme-dark .quill-wrap .ql-snow .ql-picker-options { background:#1A2540; border-color:var(--border2); }

  /* ── Scrollbar ── */
  ::-webkit-scrollbar { width:5px; height:5px; }
  ::-webkit-scrollbar-track { background:transparent; }
  ::-webkit-scrollbar-thumb { background:var(--border2); border-radius:10px; }

  /* ── Modal Anim ── */
  .modal-in { animation:slideUp 0.22s cubic-bezier(0.22,1,0.36,1); }

  /* ── Log Lines ── */
  .log-line { animation:logScroll 0.2s ease; }

  /* ── Recipient toggle ── */
  .rec-tab {
    flex:1; padding:10px 8px; border-radius:9px; cursor:pointer; font-family:inherit;
    font-size:12px; font-weight:700; text-align:center; user-select:none; transition:all 0.13s ease;
    border:1.5px solid var(--border2); background:var(--surface); color:var(--text2);
  }
  .rec-tab.active { background:linear-gradient(145deg,#233662,#1A2D5A); color:white; border-color:#233662; box-shadow:0 3px 0 #0D1833, 0 6px 18px rgba(35,54,98,0.45); }
  .rec-tab:hover:not(.active) { border-color:rgba(35,54,98,0.4); color:var(--text); }

  /* ── File Dropzone ── */
  .dropzone {
    display:block; padding:22px 16px; border:2px dashed var(--border2);
    border-radius:12px; text-align:center; cursor:pointer;
    background:var(--glow-bg); color:var(--text3); font-size:13px; font-weight:500;
    transition:all 0.18s ease;
  }
  .dropzone:hover { border-color:var(--orange); color:var(--orange); background:rgba(242,101,45,0.06); transform:translateY(-2px); }

  /* ── Progress bar ── */
  .prog-bar { background:var(--surface2); height:7px; border-radius:8px; overflow:hidden; }
  .prog-fill { height:100%; border-radius:8px; transition:width 0.4s ease; background:linear-gradient(90deg,#F2652D,#F59E0B); box-shadow:0 0 10px rgba(242,101,45,0.5); }

  /* ── Status badge ── */
  .badge { display:inline-flex; align-items:center; gap:5px; padding:3px 10px; border-radius:20px; font-size:10.5px; font-weight:700; }

  /* ── Toggle Switch ── */
  .toggle-wrap { display:flex; align-items:center; gap:10px; cursor:pointer; }
  .toggle-track { width:40px; height:22px; border-radius:11px; position:relative; transition:background 0.2s; flex-shrink:0; }
  .toggle-thumb { position:absolute; top:3px; width:16px; height:16px; border-radius:50%; background:white; transition:left 0.2s; box-shadow:0 2px 4px rgba(0,0,0,0.2); }

  /* ── sender select ── */
  .hdr-select {
    appearance:none; -webkit-appearance:none;
    background:rgba(255,255,255,0.12); color:white;
    border:1.5px solid rgba(255,255,255,0.25); border-radius:10px;
    padding:8px 32px 8px 14px; font-size:13px; font-weight:600;
    cursor:pointer; outline:none; min-width:200px; font-family:inherit;
    background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='%23ffffff' d='M0 0l5 6 5-6z'/%3E%3C/svg%3E");
    background-repeat:no-repeat; background-position:right 12px center;
    backdrop-filter:blur(8px);
    box-shadow:0 3px 0 rgba(0,0,0,0.25), 0 6px 14px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.15);
    transition:all 0.15s;
  }
  .hdr-select:hover { border-color:rgba(255,255,255,0.5); transform:translateY(-1px); }
  .hdr-select option { background:#1A2540; color:white; }

  /* ── Scheduled job item ── */
  .job-item { padding:10px 14px; border-radius:10px; border:1px solid var(--border2); background:var(--surface); display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:8px; }

  /* ── Stat Card ── */
  .stat-card {
    border-radius:16px; padding:20px; flex:1; min-width:140px;
    background:var(--surface); border:1px solid var(--border);
    transition:all 0.18s ease;
  }
  .stat-card:hover { border-color:var(--border2); transform:translateY(-2px); box-shadow:var(--card-shadow); }

  /* ── Data Table ── */
  .data-tbl { width:100%; border-collapse:collapse; font-size:12.5px; }
  .data-tbl th { padding:8px 12px; text-align:left; color:var(--text3); font-weight:700; font-size:10.5px; text-transform:uppercase; letter-spacing:1px; border-bottom:1px solid var(--border2); white-space:nowrap; }
  .data-tbl td { padding:9px 12px; color:var(--text2); border-bottom:1px solid var(--border); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:180px; }
  .data-tbl tr:last-child td { border-bottom:none; }
  .data-tbl tr:hover td { background:var(--surface2); }

  /* ── Forecast Bar ── */
  .fc-bar { background:linear-gradient(135deg,rgba(242,101,45,0.3),rgba(242,101,45,0.1)); border:1px solid rgba(242,101,45,0.2); border-radius:8px; transition:all 0.18s; cursor:default; }
  .fc-bar:hover { background:linear-gradient(135deg,rgba(242,101,45,0.5),rgba(242,101,45,0.2)); }

  /* ── Sig Code ── */
  .sig-code {
    width:100%; min-height:160px; padding:14px; border-radius:12px;
    border:1.5px solid var(--border2); background:var(--input-bg);
    color:var(--text); font-family:monospace !important; font-size:12.5px; line-height:1.6;
    resize:vertical; outline:none; margin-top:4px;
  }
  .sig-code:focus { border-color:var(--orange) !important; box-shadow:0 0 0 3px rgba(242,101,45,0.15); }

  /* ── Spin Ring ── */
  .spin-ring { display:inline-block; width:14px; height:14px; border:2px solid rgba(255,255,255,0.25); border-top-color:white; border-radius:50%; animation:spin 0.7s linear infinite; flex-shrink:0; }

  /* ── Pulse dot ── */
  .pulse-dot { width:10px; height:10px; border-radius:50%; background:#10B981; box-shadow:0 0 8px #10B981; animation:pulse 2s infinite; }

  /* ── Pulse dot orange ── */
  .pulse-dot-orange { width:8px; height:8px; border-radius:50%; background:#F2652D; animation:pulse 2s infinite; }
`;
document.head.appendChild(styleTag);

/* ── QUILL ── */
const QUILL_MODULES = {
  toolbar: [
    [{ header: [1,2,3,false] }],
    ['bold','italic','underline','strike'],
    [{ color: [] }, { background: [] }],
    [{ list: 'ordered' }, { list: 'bullet' }],
    ['link'],
    ['clean'],
  ],
};
const QUILL_FORMATS = ['header','bold','italic','underline','strike','color','background','list','bullet','link'];
const TEMPLATE_CATEGORIES = ['Outreach','Follow-up','Partnership','Guest Post','Custom'];

/* ═══════════════════════════════════════════════
   STATUS HELPERS
═══════════════════════════════════════════════ */
const STATUS_COLORS = {
  'Approached':  { bg:'rgba(59,130,246,0.15)', color:'#60A5FA', border:'rgba(59,130,246,0.3)' },
  'Follow-up 1': { bg:'rgba(245,158,11,0.15)', color:'#FCD34D', border:'rgba(245,158,11,0.3)' },
  'Follow-up 2': { bg:'rgba(249,115,22,0.15)', color:'#FB923C', border:'rgba(249,115,22,0.3)' },
  'Follow-up 3': { bg:'rgba(239,68,68,0.15)',  color:'#F87171', border:'rgba(239,68,68,0.3)'  },
  'Follow-up 4': { bg:'rgba(239,68,68,0.2)',   color:'#EF4444', border:'rgba(239,68,68,0.4)'  },
  'Replied':     { bg:'rgba(16,185,129,0.15)', color:'#34D399', border:'rgba(16,185,129,0.3)' },
  'No Replies':  { bg:'rgba(107,114,128,0.15)',color:'#9CA3AF', border:'rgba(107,114,128,0.3)' },
};
const statusBadge = (s) => {
  const c = STATUS_COLORS[s] || { bg:'rgba(255,255,255,0.08)', color:'var(--text3)', border:'var(--border2)' };
  return { background:c.bg, color:c.color, border:`1px solid ${c.border}`, borderRadius:20, padding:'3px 10px', fontSize:10.5, fontWeight:700, display:'inline-flex', alignItems:'center', gap:4 };
};

/* ═══════════════════════════════════════════════
   BG ORBS
═══════════════════════════════════════════════ */
function BgOrbs({ dark }) {
  return (
    <>
      <div className="bg-orb" style={{ width:600,height:600,top:-200,left:-150, background:dark?'rgba(35,54,98,0.4)':'rgba(35,54,98,0.12)', animation:'orb 18s ease-in-out infinite' }}/>
      <div className="bg-orb" style={{ width:500,height:500,bottom:-100,right:-100, background:dark?'rgba(242,101,45,0.18)':'rgba(242,101,45,0.08)', animation:'orb 24s ease-in-out infinite reverse' }}/>
      <div className="bg-orb" style={{ width:300,height:300,top:'40%',left:'50%', background:dark?'rgba(35,54,98,0.2)':'rgba(35,54,98,0.06)', animation:'orb 30s ease-in-out infinite 3s' }}/>
    </>
  );
}

/* ═══════════════════════════════════════════════
   TOGGLE SWITCH
═══════════════════════════════════════════════ */
function Toggle({ on, onChange, label }) {
  return (
    <div className="toggle-wrap" onClick={() => onChange(!on)}>
      <div className="toggle-track" style={{background: on ? '#F2652D' : 'rgba(255,255,255,0.15)'}}>
        <div className="toggle-thumb" style={{left: on ? '21px' : '3px'}}/>
      </div>
      {label && <span style={{color:'rgba(255,255,255,0.8)',fontSize:'12px',fontWeight:600}}>{label}</span>}
    </div>
  );
}

/* ═══════════════════════════════════════════════
   MODAL
═══════════════════════════════════════════════ */
function Modal({ onClose, width='480px', title, icon, children, accent }) {
  const bg = accent || 'linear-gradient(135deg,#233662,#1A2D5A)';
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);
  return (
    <div onClick={e => e.target === e.currentTarget && onClose()}
      style={{position:'fixed',inset:0,background:'rgba(5,10,25,0.82)',
        display:'flex',justifyContent:'center',alignItems:'center',zIndex:3000,
        backdropFilter:'blur(12px)',WebkitBackdropFilter:'blur(12px)',animation:'fadeIn 0.18s ease',
        padding:'20px 16px',overflowY:'auto'}}>
      <div className="modal-in glass" onClick={e=>e.stopPropagation()} style={{
        borderRadius:20,width,maxWidth:'calc(100vw - 32px)',maxHeight:'calc(100vh - 40px)',
        display:'flex',flexDirection:'column',overflow:'hidden',flexShrink:0,
        boxShadow:'0 40px 100px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.1)'}}>
        <div style={{background:bg,padding:'18px 22px',display:'flex',justifyContent:'space-between',alignItems:'center',flexShrink:0}}>
          <div style={{display:'flex',alignItems:'center',gap:10}}>
            {icon && <span style={{fontSize:20}}>{icon}</span>}
            <span style={{fontWeight:800,fontSize:15,color:'white',letterSpacing:0.3}}>{title}</span>
          </div>
          <button onClick={onClose} className="btn-3d" style={{background:'rgba(255,255,255,0.12)',border:'1px solid rgba(255,255,255,0.2)',width:32,height:32,borderRadius:'50%',cursor:'pointer',color:'white',fontSize:20,display:'flex',alignItems:'center',justifyContent:'center',boxShadow:'0 2px 0 rgba(0,0,0,0.3)',flexShrink:0}}>×</button>
        </div>
        <div style={{padding:'22px 24px',overflowY:'auto',flex:1}}>{children}</div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   SIGNATURE EDITOR
═══════════════════════════════════════════════ */
function SignatureModal({ accounts, accountSignatures, onSave, onClose }) {
  const [selectedAcc, setSelectedAcc] = useState(accounts[0] || '');
  const [htmlCode, setHtmlCode] = useState('');
  const [mode, setMode] = useState('html');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (selectedAcc && accountSignatures[selectedAcc]) setHtmlCode(accountSignatures[selectedAcc]);
    else setHtmlCode('');
  }, [selectedAcc]);
  const handleSave = async () => { setSaving(true); await onSave(selectedAcc, htmlCode); setSaving(false); };
  return (
    <Modal onClose={onClose} width="580px" title="Manage Signatures" icon="✍️" accent="linear-gradient(135deg,#F2652D,#C94E1E)">
      <div style={{marginBottom:14}}>
        <label style={{fontSize:11,fontWeight:700,color:'var(--text3)',textTransform:'uppercase',letterSpacing:1.5,display:'block',marginBottom:6}}>Account</label>
        <select className="g-select" value={selectedAcc} onChange={e=>setSelectedAcc(e.target.value)}>
          {accounts.map(a=><option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      <div style={{display:'flex',gap:6,marginBottom:12}}>
        {[['html','📝 HTML Code'],['preview','👁 Preview']].map(([v,l])=>(
          <button key={v} onClick={()=>setMode(v)} className="btn-3d btn-ghost"
            style={{flex:1,padding:'8px',fontSize:12,
              ...(mode===v?{background:'linear-gradient(145deg,#233662,#1A2D5A)',color:'white',borderColor:'#233662'}:{})}}>
            {l}
          </button>
        ))}
      </div>
      {mode==='html'
        ? <textarea className="sig-code" value={htmlCode} onChange={e=>setHtmlCode(e.target.value)} placeholder="Paste your HTML signature here..."/>
        : <div style={{padding:20,borderRadius:12,background:'white',minHeight:100,border:'1.5px solid var(--border2)'}}>
            {htmlCode.trim() ? <div dangerouslySetInnerHTML={{__html:htmlCode}}/> : <p style={{color:'#999',textAlign:'center',fontSize:13}}>Paste HTML code first to preview</p>}
          </div>
      }
      <div style={{display:'flex',gap:10,marginTop:16}}>
        <button onClick={handleSave} disabled={saving} className="btn-3d btn-orange" style={{flex:2,padding:'11px',borderRadius:10,fontSize:13}}>
          {saving ? <span style={{display:'flex',alignItems:'center',justifyContent:'center',gap:8}}><span className="spin-ring"/>Saving...</span> : '💾 Save Signature'}
        </button>
        <button onClick={onClose} className="btn-3d btn-ghost" style={{flex:1,padding:'11px',borderRadius:10,fontSize:13}}>Cancel</button>
      </div>
    </Modal>
  );
}

/* ═══════════════════════════════════════════════
   SENDER DROPDOWN (v6)
   Dropdown with checkboxes for multi-account selection
═══════════════════════════════════════════════ */
function SenderDropdown({ accounts, selected, onToggle, onSelectAll, onClearAll }) {
  const [open, setOpen] = useState(false);
  const ref = React.useRef(null);

  // Close on outside click
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Label shown in button
  const allSelected = selected.length === 0 || selected.length === accounts.length;
  const label = allSelected
    ? `📧 All Accounts (${accounts.length})`
    : selected.length === 1
      ? `📧 ${selected[0].split('@')[0]}@...`
      : `📧 ${selected.length} Accounts Selected`;

  return (
    <div ref={ref} style={{position:'relative',marginLeft:4}}>
      <span style={{color:'rgba(255,255,255,0.65)',fontSize:10.5,fontWeight:700,
        textTransform:'uppercase',letterSpacing:1.5,marginRight:6,whiteSpace:'nowrap'}}>From:</span>
      {/* Trigger button */}
      <button onClick={()=>setOpen(o=>!o)}
        style={{display:'inline-flex',alignItems:'center',gap:8,
          padding:'7px 14px',borderRadius:10,cursor:'pointer',
          background:'rgba(255,255,255,0.15)',color:'white',
          border:`1.5px solid ${open?'rgba(255,255,255,0.6)':'rgba(255,255,255,0.3)'}`,
          fontSize:13,fontWeight:600,fontFamily:'inherit',
          boxShadow:'0 3px 0 rgba(0,0,0,0.2)',transition:'all 0.15s',minWidth:180}}>
        <span style={{flex:1,textAlign:'left',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{label}</span>
        <span style={{fontSize:10,opacity:0.7,flexShrink:0}}>{open?'▲':'▼'}</span>
      </button>

      {/* Dropdown panel */}
      {open && (
        <div style={{position:'absolute',top:'calc(100% + 6px)',left:0,zIndex:9999,
          minWidth:260,borderRadius:14,overflow:'hidden',
          background:'var(--bg2,#0F1526)',border:'1.5px solid rgba(255,255,255,0.15)',
          boxShadow:'0 16px 48px rgba(0,0,0,0.6)',animation:'slideUp 0.15s ease'}}>
          {/* Header */}
          <div style={{padding:'10px 14px',borderBottom:'1px solid rgba(255,255,255,0.1)',
            display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <span style={{fontSize:11,color:'rgba(255,255,255,0.5)',fontWeight:700,textTransform:'uppercase',letterSpacing:1}}>
              Select Senders
            </span>
            <div style={{display:'flex',gap:6}}>
              <button onClick={()=>{onSelectAll();}}
                style={{padding:'2px 9px',borderRadius:6,fontSize:10.5,fontWeight:700,cursor:'pointer',
                  background:'rgba(16,185,129,0.15)',color:'#34D399',border:'1px solid rgba(16,185,129,0.25)'}}>
                All
              </button>
              <button onClick={()=>{onClearAll();}}
                style={{padding:'2px 9px',borderRadius:6,fontSize:10.5,fontWeight:700,cursor:'pointer',
                  background:'rgba(239,68,68,0.12)',color:'#F87171',border:'1px solid rgba(239,68,68,0.2)'}}>
                None
              </button>
            </div>
          </div>
          {/* Account list */}
          <div style={{maxHeight:240,overflowY:'auto',padding:'6px 0'}}>
            {accounts.map(acc => {
              const checked = selected.length===0 || selected.includes(acc);
              return (
                <div key={acc} onClick={()=>onToggle(acc)}
                  style={{display:'flex',alignItems:'center',gap:10,padding:'9px 14px',cursor:'pointer',
                    background:checked?'rgba(242,101,45,0.08)':'transparent',
                    transition:'background 0.12s'}}
                  onMouseEnter={e=>e.currentTarget.style.background=checked?'rgba(242,101,45,0.12)':'rgba(255,255,255,0.05)'}
                  onMouseLeave={e=>e.currentTarget.style.background=checked?'rgba(242,101,45,0.08)':'transparent'}>
                  {/* Checkbox */}
                  <div style={{width:16,height:16,borderRadius:4,flexShrink:0,
                    border:`2px solid ${checked?'#F2652D':'rgba(255,255,255,0.3)'}`,
                    background:checked?'#F2652D':'transparent',
                    display:'flex',alignItems:'center',justifyContent:'center',transition:'all 0.12s'}}>
                    {checked && <span style={{color:'white',fontSize:10,fontWeight:900,lineHeight:1}}>✓</span>}
                  </div>
                  {/* Email */}
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:12.5,fontWeight:600,color:'white',
                      overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{acc}</div>
                  </div>
                  {/* Active dot */}
                  {checked && <div style={{width:6,height:6,borderRadius:'50%',background:'#F2652D',flexShrink:0}}/>}
                </div>
              );
            })}
          </div>
          {/* Footer summary */}
          <div style={{padding:'8px 14px',borderTop:'1px solid rgba(255,255,255,0.08)',
            fontSize:11,color:'rgba(255,255,255,0.4)',textAlign:'center'}}>
            {selected.length===0
              ? `All ${accounts.length} accounts will rotate`
              : selected.length===1
                ? `Only ${selected[0].split('@')[0]} will send`
                : `${selected.length} accounts will rotate`}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════
   LOGIN SCREEN
═══════════════════════════════════════════════ */
function LoginScreen({ onLoginSuccess }) {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [status, setStatus] = useState('idle');
  const [err, setErr] = useState('');
  const connect = async () => {
    if (!email.trim()) { setErr('Email address required'); return; }
    if (!pass.trim()) { setErr('App Password required'); return; }
    setStatus('testing'); setErr('');
    try {
      const d = new FormData();
      d.append('email', email.trim()); d.append('app_password', pass.replace(/\s/g,''));
      const res = await axios.post(`${API_BASE}/add-smtp-account/`, d);
      if (res.data.status==='ok') { setStatus('success'); setTimeout(()=>onLoginSuccess(), 800); }
    } catch(e) { setStatus('error'); setErr(e.response?.data?.detail||'Connection failed'); }
  };
  return (
    <div className="theme-dark" style={{minHeight:'100vh',width:'100vw',display:'flex',justifyContent:'center',alignItems:'center',background:'#0A0E1A',position:'relative',overflow:'hidden'}}>
      <BgOrbs dark />
      <div style={{position:'relative',zIndex:1,width:420}}>
        <div style={{textAlign:'center',marginBottom:36}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:10,marginBottom:8}}>
            <span style={{fontSize:26,fontWeight:800,color:'white',letterSpacing:-0.5}}>Mail<span style={{color:'#F2652D'}}> Agent</span></span>
          </div>
        </div>
        <div className="glass" style={{borderRadius:20,padding:'30px 28px',boxShadow:'0 40px 80px rgba(0,0,0,0.6),0 0 0 1px rgba(255,255,255,0.06)'}}>
          <h2 style={{fontSize:18,fontWeight:800,color:'white',marginBottom:6}}>Connect Gmail Account</h2>
          <p style={{color:'rgba(255,255,255,0.4)',fontSize:12.5,marginBottom:22}}>Use App Password (not your regular password)</p>
          <input className="g-input" placeholder="your@gmail.com" value={email} onChange={e=>setEmail(e.target.value)} style={{marginBottom:12}} disabled={status==='testing'||status==='success'}/>
          <input className="g-input" placeholder="App Password (xxxx xxxx xxxx xxxx)" value={pass} onChange={e=>setPass(e.target.value)} style={{letterSpacing:2,marginBottom:16}} maxLength={19} disabled={status==='testing'||status==='success'}/>
          {err && <div style={{background:'rgba(239,68,68,0.12)',border:'1px solid rgba(239,68,68,0.3)',borderRadius:9,padding:'10px 14px',color:'#F87171',fontSize:13,marginBottom:14}}>{err}</div>}
          {status==='success' && <div style={{background:'rgba(16,185,129,0.12)',border:'1px solid rgba(16,185,129,0.3)',borderRadius:9,padding:'10px 14px',color:'#34D399',fontSize:13,marginBottom:14}}>✓ Connected! Loading dashboard...</div>}
          <button onClick={connect} disabled={status==='testing'||status==='success'} className="btn-3d btn-orange" style={{width:'100%',padding:'13px',borderRadius:12,fontSize:14}}>
            {status==='testing' ? <span style={{display:'flex',alignItems:'center',justifyContent:'center',gap:8}}><span className="spin-ring"/>Connecting...</span> : 'Connect & Launch →'}
          </button>
          <div style={{marginTop:20,padding:14,borderRadius:12,background:'rgba(242,101,45,0.06)',border:'1px solid rgba(242,101,45,0.15)'}}>
            <p style={{color:'rgba(255,255,255,0.5)',fontSize:10.5,fontWeight:700,textTransform:'uppercase',letterSpacing:1.5,marginBottom:8}}>How to get App Password</p>
            {['myaccount.google.com → Security','Enable 2-Step Verification','App Passwords → Mail → Generate','Paste 16-digit code above'].map((t,i)=>(
              <div key={i} style={{color:'rgba(255,255,255,0.4)',fontSize:12,display:'flex',gap:8,marginBottom:5}}>
                <span style={{color:'#F2652D',fontWeight:700}}>{i+1}.</span>{t}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   ADD ACCOUNT FORM
═══════════════════════════════════════════════ */
function AddAccountForm({ onDone }) {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [status, setStatus] = useState('idle');
  const [err, setErr] = useState('');
  const connect = async () => {
    if (!email.trim() || !pass.trim()) { setErr('Fill both fields'); return; }
    setStatus('testing'); setErr('');
    try {
      const d = new FormData();
      d.append('email', email.trim()); d.append('app_password', pass.replace(/\s/g,''));
      await axios.post(`${API_BASE}/add-smtp-account/`, d);
      setStatus('success'); setTimeout(onDone, 700);
    } catch(e) { setStatus('error'); setErr(e.response?.data?.detail||'Failed to connect'); }
  };
  return (
    <div>
      <input className="g-input" placeholder="Gmail Address" value={email} onChange={e=>setEmail(e.target.value)} style={{marginBottom:12}}/>
      <input className="g-input" placeholder="App Password" value={pass} onChange={e=>setPass(e.target.value)} style={{marginBottom:14,letterSpacing:2}}/>
      {err && <div style={{background:'rgba(239,68,68,0.1)',borderRadius:9,padding:'9px 13px',color:'#F87171',fontSize:12.5,marginBottom:12}}>{err}</div>}
      {status==='success' && <div style={{background:'rgba(16,185,129,0.1)',borderRadius:9,padding:'9px 13px',color:'#34D399',fontSize:12.5,marginBottom:12}}>✓ Account connected!</div>}
      <button onClick={connect} disabled={status==='testing'||status==='success'} className="btn-3d btn-orange" style={{width:'100%',padding:'12px',borderRadius:10,fontSize:13.5}}>
        {status==='testing' ? <span style={{display:'flex',alignItems:'center',justifyContent:'center',gap:8}}><span className="spin-ring"/>Testing...</span> : '+ Add Account'}
      </button>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   SENDER PROFILES COMPONENT  (v7 NEW)
═══════════════════════════════════════════════ */
function SenderProfiles({ onOpenSignature }) {
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    axios.get(`${API_BASE}/get-sender-profiles/`)
      .then(r => { setProfiles(r.data || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div style={{textAlign:'center',padding:'40px 0'}}>
      <div style={{width:36,height:36,border:'3px solid rgba(242,101,45,0.2)',borderTopColor:'#F2652D',
        borderRadius:'50%',animation:'spin 0.8s linear infinite',margin:'0 auto 10px'}}/>
      <p style={{color:'var(--text3)',fontSize:13}}>Profiles load ho rahi hain...</p>
    </div>
  );

  if (profiles.length === 0) return (
    <div style={{textAlign:'center',padding:'40px 0'}}>
      <div style={{fontSize:44,marginBottom:10}}>📭</div>
      <p style={{color:'var(--text3)',fontSize:14}}>Koi sender account nahi mila.</p>
      <p style={{color:'var(--text3)',fontSize:12,marginTop:6}}>Pehle ek SMTP account add karo.</p>
    </div>
  );

  const statBox = (label, value, color='var(--text)', bg='var(--surface2)') => (
    <div style={{flex:1,minWidth:80,background:bg,borderRadius:10,padding:'10px 12px',textAlign:'center',border:'1px solid var(--border2)'}}>
      <div style={{fontSize:20,fontWeight:800,color}}>{value}</div>
      <div style={{fontSize:10,color:'var(--text3)',fontWeight:600,marginTop:2,textTransform:'uppercase',letterSpacing:0.8}}>{label}</div>
    </div>
  );

  return (
    <div style={{animation:'fadeIn 0.2s ease'}}>
      {/* Summary row */}
      <div style={{display:'flex',gap:10,marginBottom:20,flexWrap:'wrap'}}>
        <div style={{flex:1,minWidth:140,background:'linear-gradient(135deg,rgba(242,101,45,0.12),rgba(242,101,45,0.04))',
          borderRadius:14,padding:'14px 18px',border:'1px solid rgba(242,101,45,0.2)'}}>
          <div style={{fontSize:28,fontWeight:800,color:'#F2652D'}}>{profiles.length}</div>
          <div style={{fontSize:11,color:'var(--text2)',marginTop:2}}>Total Sender IDs</div>
        </div>
        <div style={{flex:1,minWidth:140,background:'linear-gradient(135deg,rgba(16,185,129,0.1),rgba(16,185,129,0.02))',
          borderRadius:14,padding:'14px 18px',border:'1px solid rgba(16,185,129,0.2)'}}>
          <div style={{fontSize:28,fontWeight:800,color:'#34D399'}}>{profiles.filter(p=>p.is_active).length}</div>
          <div style={{fontSize:11,color:'var(--text2)',marginTop:2}}>Active Accounts</div>
        </div>
        <div style={{flex:1,minWidth:140,background:'linear-gradient(135deg,rgba(96,165,250,0.1),rgba(96,165,250,0.02))',
          borderRadius:14,padding:'14px 18px',border:'1px solid rgba(96,165,250,0.2)'}}>
          <div style={{fontSize:28,fontWeight:800,color:'#60A5FA'}}>{profiles.reduce((a,p)=>a+p.total_sent,0)}</div>
          <div style={{fontSize:11,color:'var(--text2)',marginTop:2}}>Total Mails Sent</div>
        </div>
        <div style={{flex:1,minWidth:140,background:'linear-gradient(135deg,rgba(245,158,11,0.1),rgba(245,158,11,0.02))',
          borderRadius:14,padding:'14px 18px',border:'1px solid rgba(245,158,11,0.2)'}}>
          <div style={{fontSize:28,fontWeight:800,color:'#FCD34D'}}>{profiles.reduce((a,p)=>a+p.replied_contacts,0)}</div>
          <div style={{fontSize:11,color:'var(--text2)',marginTop:2}}>Total Replies</div>
        </div>
      </div>

      {/* Per-sender cards */}
      {profiles.map((p, idx) => (
        <div key={p.email} style={{
          marginBottom:14,borderRadius:16,overflow:'hidden',
          border:`1px solid ${expanded===idx?'rgba(242,101,45,0.35)':'var(--border2)'}`,
          background:'var(--surface)',transition:'border-color 0.2s',
        }}>
          {/* Card header */}
          <div style={{padding:'14px 18px',display:'flex',alignItems:'center',gap:14,cursor:'pointer',
            background:expanded===idx?'rgba(242,101,45,0.04)':'transparent'}}
            onClick={()=>setExpanded(expanded===idx?null:idx)}>
            {/* Avatar */}
            <div style={{width:44,height:44,borderRadius:12,flexShrink:0,display:'flex',alignItems:'center',
              justifyContent:'center',fontSize:16,fontWeight:800,
              background:`linear-gradient(135deg,${p.is_active?'#F2652D':'#6B7280'},${p.is_active?'#C94E1E':'#4B5563'})`,
              color:'white',boxShadow:`0 4px 12px ${p.is_active?'rgba(242,101,45,0.3)':'rgba(0,0,0,0.2)'}`}}>
              {p.email.charAt(0).toUpperCase()}
            </div>
            {/* Email + status */}
            <div style={{flex:1,minWidth:0}}>
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:3}}>
                <span style={{fontSize:13.5,fontWeight:700,color:'var(--text)',
                  overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.email}</span>
                {p.is_active
                  ? <span style={{padding:'1px 8px',borderRadius:20,fontSize:9.5,fontWeight:800,
                      background:'rgba(16,185,129,0.15)',color:'#34D399',border:'1px solid rgba(16,185,129,0.25)',flexShrink:0}}>ACTIVE</span>
                  : <span style={{padding:'1px 8px',borderRadius:20,fontSize:9.5,fontWeight:800,
                      background:'rgba(107,114,128,0.15)',color:'#9CA3AF',flexShrink:0}}>INACTIVE</span>
                }
                {p.has_signature
                  ? <span style={{padding:'1px 8px',borderRadius:20,fontSize:9.5,fontWeight:800,
                      background:'rgba(96,165,250,0.15)',color:'#60A5FA',border:'1px solid rgba(96,165,250,0.25)',flexShrink:0}}>✍️ SIG</span>
                  : <span style={{padding:'1px 8px',borderRadius:20,fontSize:9.5,fontWeight:700,
                      background:'rgba(245,158,11,0.1)',color:'#FCD34D',flexShrink:0}}>No Sig</span>
                }
              </div>
              <div style={{fontSize:11,color:'var(--text3)'}}>
                Last: {p.last_activity ? p.last_activity.slice(0,16) : '—'}
                {p.first_activity && <span style={{marginLeft:12}}>First: {p.first_activity}</span>}
              </div>
            </div>
            {/* Quick stats */}
            <div style={{display:'flex',gap:12,alignItems:'center',flexShrink:0,flexWrap:'wrap'}}>
              <div style={{textAlign:'center'}}>
                <div style={{fontSize:18,fontWeight:800,color:'#F2652D'}}>{p.total_sent}</div>
                <div style={{fontSize:9.5,color:'var(--text3)'}}>Sent</div>
              </div>
              <div style={{textAlign:'center'}}>
                <div style={{fontSize:18,fontWeight:800,color:'#60A5FA'}}>{p.today_sent}</div>
                <div style={{fontSize:9.5,color:'var(--text3)'}}>Today</div>
              </div>
              <div style={{textAlign:'center'}}>
                <div style={{fontSize:18,fontWeight:800,color:'#34D399'}}>{p.replied_contacts}</div>
                <div style={{fontSize:9.5,color:'var(--text3)'}}>Replies</div>
              </div>
              <div style={{textAlign:'center'}}>
                <div style={{fontSize:18,fontWeight:800,color:'#FCD34D'}}>{p.reply_rate}%</div>
                <div style={{fontSize:9.5,color:'var(--text3)'}}>Rate</div>
              </div>
              <span style={{color:'var(--text3)',fontSize:16}}>{expanded===idx?'▲':'▼'}</span>
            </div>
          </div>

          {/* Expanded detail */}
          {expanded===idx && (
            <div style={{padding:'0 18px 18px',borderTop:'1px solid var(--border)'}}>
              {/* Stats row */}
              <div style={{display:'flex',gap:8,marginTop:14,flexWrap:'wrap'}}>
                {statBox('Total Sent', p.total_sent, '#F2652D')}
                {statBox('Today', p.today_sent, '#60A5FA')}
                {statBox('Success', p.success_count, '#34D399', 'rgba(16,185,129,0.07)')}
                {statBox('Failed', p.fail_count, '#F87171', 'rgba(239,68,68,0.07)')}
                {statBox('Contacts', p.total_contacts, 'var(--text)')}
                {statBox('Pending FU', p.pending_contacts, '#FCD34D', 'rgba(245,158,11,0.07)')}
                {statBox('Replied', p.replied_contacts, '#34D399')}
                {statBox('No Reply', p.noreply_contacts, '#9CA3AF')}
              </div>

              {/* Reply rate bar */}
              <div style={{marginTop:14}}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:5}}>
                  <span style={{fontSize:11,color:'var(--text3)',fontWeight:700}}>REPLY RATE</span>
                  <span style={{fontSize:12,fontWeight:800,color:'#34D399'}}>{p.reply_rate}%</span>
                </div>
                <div className="prog-bar">
                  <div className="prog-fill" style={{width:`${p.reply_rate}%`,background:'linear-gradient(90deg,#10B981,#34D399)'}}/>
                </div>
              </div>

              {/* Connected Sheets — show names if available */}
              {p.connected_sheets.length > 0 && (
                <div style={{marginTop:14}}>
                  <div style={{fontSize:10,color:'var(--text3)',fontWeight:700,textTransform:'uppercase',
                    letterSpacing:1,marginBottom:6}}>Connected Google Sheets ({p.connected_sheets.length})</div>
                  <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                    {(p.sheet_info||p.connected_sheets.map(s=>({id:s,name:s.slice(0,12)+'…'}))).map((s,i)=>(
                      <a key={i} href={`https://docs.google.com/spreadsheets/d/${s.id||s}`}
                        target="_blank" rel="noreferrer"
                        style={{padding:'4px 11px',borderRadius:8,fontSize:11,fontWeight:600,
                          background:'rgba(96,165,250,0.1)',color:'#60A5FA',
                          border:'1px solid rgba(96,165,250,0.2)',textDecoration:'none',
                          display:'inline-flex',alignItems:'center',gap:5}}>
                        📄 {s.name||s.id?.slice(0,12)+'…'||'Sheet'}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Signature preview */}
              <div style={{marginTop:14,display:'flex',alignItems:'center',gap:10}}>
                <div style={{flex:1}}>
                  <div style={{fontSize:10,color:'var(--text3)',fontWeight:700,textTransform:'uppercase',
                    letterSpacing:1,marginBottom:5}}>Signature</div>
                  {p.signature
                    ? <div style={{background:'white',borderRadius:8,padding:'10px 14px',fontSize:12,
                        border:'1px solid var(--border2)',maxHeight:80,overflowY:'auto',color:'#333'}}
                        dangerouslySetInnerHTML={{__html:p.signature}}/>
                    : <div style={{color:'var(--text3)',fontSize:12,fontStyle:'italic'}}>No signature set</div>
                  }
                </div>
                <button onClick={()=>onOpenSignature && onOpenSignature(p.email)}
                  className="btn-3d btn-blue"
                  style={{padding:'8px 14px',borderRadius:10,fontSize:12,flexShrink:0}}>
                  ✍️ {p.has_signature?'Edit Sig':'Add Sig'}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════
   DASHBOARD COMPONENT
═══════════════════════════════════════════════ */
function Dashboard({ onRefresh, onOpenSignature }) {
  const [stats, setStats]             = useState(null);
  const [forecast, setForecast]       = useState(null);
  const [scheduled, setScheduled]     = useState(null);
  const [fuSchedule, setFuSchedule]   = useState(null);   // v7: detailed followup schedule
  const [loading, setLoading]         = useState(true);
  const [selDay, setSelDay]           = useState(null);
  const [actFilter, setActFilter]     = useState('');
  const [fcExpanded, setFcExpanded]   = useState(null);
  const [activeTab, setActiveTab]     = useState('overview'); // 'overview' | 'followups' | 'senders'

  // Auto Scheduler state
  const [schEnabled, setSchEnabled]   = useState(false);
  const [schInterval, setSchInterval] = useState(5);
  const [schNextRun, setSchNextRun]   = useState(null);
  const [schLoading, setSchLoading]   = useState(false);
  const [schMsg, setSchMsg]           = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [sRes, fRes, scRes, schRes, fuRes] = await Promise.all([
        axios.get(`${API_BASE}/get-stats`),
        axios.get(`${API_BASE}/get-forecast`),
        axios.get(`${API_BASE}/get-scheduled-followups`),
        axios.get(`${API_BASE}/get-app-settings/`),
        axios.get(`${API_BASE}/get-followup-schedule`),
      ]);
      setStats(sRes.data);
      setForecast(fRes.data);
      setScheduled(scRes.data);
      setFuSchedule(fuRes.data);
      if (fRes.data?.forecast?.length > 0) setSelDay(fRes.data.forecast[0].date);
      setSchEnabled(schRes.data.auto_followup_enabled || false);
      setSchInterval(schRes.data.check_every_min || 5);
      setSchNextRun(schRes.data.scheduler_next_run);
    } catch(e) { console.error('Dashboard load error', e); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const iv = setInterval(() => {
      axios.get(`${API_BASE}/get-app-settings/`)
        .then(r => {
          setSchEnabled(r.data.auto_followup_enabled || false);
          setSchNextRun(r.data.scheduler_next_run);
        })
        .catch(() => {});
    }, 30000);
    return () => clearInterval(iv);
  }, []);

  const toggleScheduler = async () => {
    setSchLoading(true); setSchMsg('');
    const newEnabled = !schEnabled;
    try {
      const d = new FormData();
      d.append('auto_followup_enabled', newEnabled);
      d.append('check_every_min', schInterval);
      const res = await axios.post(`${API_BASE}/save-app-settings/`, d);
      setSchEnabled(newEnabled);
      setSchMsg(res.data.message || '');
      const st = await axios.get(`${API_BASE}/get-app-settings/`);
      setSchNextRun(st.data.scheduler_next_run);
    } catch(e) { setSchMsg('Error: ' + (e.response?.data?.detail || e.message)); }
    setSchLoading(false);
  };

  const triggerNow = async () => {
    setSchLoading(true); setSchMsg('');
    try {
      await axios.post(`${API_BASE}/trigger-auto-followup-now/`);
      setSchMsg('✓ Follow-up check shuru! 1-2 min mein result aayega.');
      setTimeout(load, 4000);
    } catch(e) { setSchMsg('Error: ' + (e.response?.data?.detail || e.message)); }
    setSchLoading(false);
  };

  if (loading) return (
    <div style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center'}}>
      <div style={{textAlign:'center'}}>
        <div style={{width:44,height:44,border:'3px solid rgba(242,101,45,0.2)',borderTopColor:'#F2652D',
          borderRadius:'50%',animation:'spin 0.8s linear infinite',margin:'0 auto 12px'}}/>
        <p style={{color:'var(--text3)',fontSize:13}}>Loading dashboard...</p>
      </div>
    </div>
  );

  const maxFc    = Math.max(...(forecast?.forecast?.map(d=>d.count)||[1]), 1);
  const selDayData = forecast?.forecast?.find(d=>d.date===selDay);
  const sbColors = ['#60A5FA','#FCD34D','#FB923C','#F87171','#EF4444','#34D399','#9CA3AF'];

  const filteredActivity = (stats?.recent_activities || []).filter(r =>
    !actFilter ||
    (r['Email']||'').toLowerCase().includes(actFilter.toLowerCase()) ||
    (r['Sender ID']||'').toLowerCase().includes(actFilter.toLowerCase()) ||
    (r['DATA Label']||'').toLowerCase().includes(actFilter.toLowerCase()) ||
    (r['Website']||'').toLowerCase().includes(actFilter.toLowerCase()) ||
    (r['Contact Status']||'').toLowerCase().includes(actFilter.toLowerCase())
  );

  const TABS = [
    { id:'overview',  label:'📊 Overview'   },
    { id:'followups', label:'📅 Follow-ups'  },
    { id:'senders',   label:'👤 Senders'     },
  ];

  return (
    <div style={{flex:1,overflowY:'auto',padding:'0 4px 20px',animation:'fadeIn 0.2s ease'}}>

      {/* ── Top bar ── */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16,gap:8,flexWrap:'wrap'}}>
        {/* Dashboard Tabs */}
        <div style={{display:'flex',gap:6}}>
          {TABS.map(t=>(
            <button key={t.id} onClick={()=>setActiveTab(t.id)}
              className="tab-btn" style={{
                flex:'none',padding:'8px 16px',fontSize:12.5,
                ...(activeTab===t.id ? {
                  background:'linear-gradient(145deg,#233662,#1A2D5A)',color:'white',
                  borderColor:'#233662',boxShadow:'0 3px 0 #0D1833,0 6px 18px rgba(35,54,98,0.45)'
                } : {})
              }}>
              {t.label}
            </button>
          ))}
        </div>
        <div style={{display:'flex',gap:8}}>
          <button onClick={load} className="btn-3d btn-ghost" style={{padding:'8px 16px',borderRadius:10,fontSize:12.5}}>🔄 Refresh</button>
          <button onClick={onRefresh} className="btn-3d btn-orange" style={{padding:'8px 16px',borderRadius:10,fontSize:12.5}}>✉️ New Campaign</button>
        </div>
      </div>

      {/* ═══════════════ OVERVIEW TAB ═══════════════ */}
      {activeTab==='overview' && (<>

      {/* ── Auto Scheduler Card ── */}
      <div className="glass" style={{borderRadius:16,padding:18,marginBottom:20,
        border: schEnabled ? '1px solid rgba(16,185,129,0.35)' : '1px solid var(--border)',
        background: schEnabled ? 'rgba(16,185,129,0.04)' : 'var(--surface)'}}>

        {/* Header row */}
        <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',flexWrap:'wrap',gap:12}}>
          <div style={{display:'flex',alignItems:'center',gap:12,flex:1}}>
            <div style={{width:44,height:44,borderRadius:12,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,
              background:schEnabled?'rgba(16,185,129,0.15)':'rgba(255,255,255,0.06)',
              border:`1px solid ${schEnabled?'rgba(16,185,129,0.3)':'var(--border2)'}`}}>
              <span style={{fontSize:22}}>{schEnabled?'🤖':'⏸'}</span>
            </div>
            <div style={{flex:1}}>
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4,flexWrap:'wrap'}}>
                <span style={{fontSize:13.5,fontWeight:800,color:'var(--text)'}}>Auto Follow-up Scheduler</span>
                <span style={{padding:'2px 10px',borderRadius:20,fontSize:10,fontWeight:800,
                  background:schEnabled?'rgba(16,185,129,0.15)':'rgba(107,114,128,0.15)',
                  color:schEnabled?'#34D399':'#9CA3AF',
                  border:`1px solid ${schEnabled?'rgba(16,185,129,0.3)':'rgba(107,114,128,0.3)'}`}}>
                  {schEnabled ? '● ACTIVE' : '○ OFF'}
                </span>
                {fuSchedule?.due_now_count > 0 && (
                  <span style={{padding:'2px 10px',borderRadius:20,fontSize:10,fontWeight:800,
                    background:'rgba(239,68,68,0.15)',color:'#F87171',border:'1px solid rgba(239,68,68,0.3)'}}>
                    ⚠️ {fuSchedule.due_now_count} Due NOW
                  </span>
                )}
              </div>
              {/* Explanation */}
              <div style={{fontSize:11.5,color:'var(--text3)',lineHeight:1.5}}>
                {schEnabled
                  ? <>Har <b style={{color:'var(--text)'}}>{schInterval} min</b> mein check hota hai
                    {schNextRun && <> · Next: <b style={{color:'#34D399'}}>{schNextRun.slice(0,16)}</b></>}
                    {fuSchedule?.due_now_count > 0
                      ? <span style={{color:'#F87171'}}> · {fuSchedule.due_now_count} contacts abhi due hain</span>
                      : <span style={{color:'var(--text3)'}}> · {fuSchedule?.upcoming_24h_count||0} contacts next 24h mein due</span>
                    }
                  </>
                  : <span>
                      <b style={{color:'#FCD34D'}}>Ye kya karta hai?</b> — Jab ON hota hai, background mein
                      har {schInterval} min mein check karta hai ki kaunse contacts ka follow-up time aa gaya.
                      Jo due hote hain, unhe automatically unke locked sender se next mail jaata hai.
                      Aapko kuch karna nahi padta.
                    </span>
                }
              </div>
            </div>
          </div>

          {/* Controls */}
          <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',flexShrink:0}}>
            <div style={{display:'flex',alignItems:'center',gap:5}}>
              <span style={{fontSize:11,color:'var(--text3)',whiteSpace:'nowrap'}}>Har</span>
              <input type="number" min="1" max="1440" value={schInterval}
                onChange={e=>setSchInterval(parseInt(e.target.value)||5)}
                style={{width:52,padding:'6px 8px',borderRadius:8,border:'1.5px solid var(--border2)',
                  background:'var(--input-bg)',color:'var(--text)',fontSize:13,textAlign:'center',fontFamily:'inherit',outline:'none'}}/>
              <span style={{fontSize:11,color:'var(--text3)',whiteSpace:'nowrap'}}>min</span>
            </div>
            <button onClick={toggleScheduler} disabled={schLoading}
              className={`btn-3d ${schEnabled?'btn-red':'btn-green'}`}
              style={{padding:'8px 18px',borderRadius:10,fontSize:12.5,minWidth:100}}>
              {schLoading ? '...' : schEnabled ? '⏹ Turn OFF' : '▶ Turn ON'}
            </button>
            {schEnabled && (
              <button onClick={triggerNow} disabled={schLoading}
                className="btn-3d btn-ghost" style={{padding:'8px 14px',borderRadius:10,fontSize:12}}>
                ⚡ Run Now
              </button>
            )}
          </div>
        </div>

        {schMsg && (
          <div style={{marginTop:10,padding:'8px 14px',borderRadius:9,fontSize:12.5,fontWeight:600,
            background:schMsg.startsWith('Error')?'rgba(239,68,68,0.1)':'rgba(16,185,129,0.1)',
            color:schMsg.startsWith('Error')?'#F87171':'#34D399',
            border:`1px solid ${schMsg.startsWith('Error')?'rgba(239,68,68,0.2)':'rgba(16,185,129,0.2)'}`}}>
            {schMsg}
          </div>
        )}

        {/* Due contacts preview — show when scheduler is ON and there are due contacts */}
        {schEnabled && fuSchedule && (fuSchedule.due_now_count > 0 || fuSchedule.upcoming_24h_count > 0) && (
          <div style={{marginTop:14,paddingTop:12,borderTop:'1px solid var(--border)'}}>
            <div style={{fontSize:11,fontWeight:700,color:'var(--text3)',textTransform:'uppercase',letterSpacing:1,marginBottom:8}}>
              Upcoming Follow-ups
            </div>
            <div style={{display:'flex',gap:10,marginBottom:10,flexWrap:'wrap'}}>
              {[
                {label:'⚠️ Overdue/Due Now', value:fuSchedule.due_now_count, color:'#F87171'},
                {label:'🕐 Next 24 hours',   value:fuSchedule.upcoming_24h_count, color:'#FCD34D'},
                {label:'📅 Later',           value:fuSchedule.future_count, color:'#60A5FA'},
              ].filter(s=>s.value>0).map((s,i)=>(
                <div key={i} style={{padding:'4px 12px',borderRadius:8,fontSize:11.5,fontWeight:700,
                  background:'var(--surface2)',border:'1px solid var(--border2)',color:s.color}}>
                  {s.label}: {s.value}
                </div>
              ))}
            </div>
            {/* First 5 due contacts */}
            <div style={{display:'flex',flexDirection:'column',gap:5}}>
              {(fuSchedule.contacts||[]).slice(0,5).map((c,i)=>(
                <div key={i} style={{display:'flex',alignItems:'center',gap:8,padding:'6px 10px',
                  borderRadius:8,background:'var(--surface2)',border:'1px solid var(--border)'}}>
                  <span style={{fontSize:11,color:c.status_label?.includes('⚠️')?'#F87171':'var(--text3)',
                    whiteSpace:'nowrap',flexShrink:0,minWidth:90}}>{c.status_label}</span>
                  <span style={{fontSize:12,fontWeight:600,color:'var(--text)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',flex:1}}>{c.email}</span>
                  <span style={statusBadge(c.next_mail)}>→ {c.next_mail}</span>
                  <span style={{fontSize:10.5,color:'var(--orange)',flexShrink:0}}>{c.locked_sender?.split('@')[0]}</span>
                </div>
              ))}
              {fuSchedule.total_pending > 5 && (
                <div style={{textAlign:'center',fontSize:11,color:'var(--text3)',paddingTop:4}}>
                  + {fuSchedule.total_pending - 5} more contacts
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Stats Cards ── */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(120px,1fr))',gap:10,marginBottom:16}}>
        {[
          {l:'Today Sent',  v:stats?.today_sent||0,     c:'#F2652D', bg:'rgba(242,101,45,0.08)'},
          {l:'Success',     v:stats?.today_success||0,  c:'#34D399', bg:'rgba(16,185,129,0.06)'},
          {l:'Failed',      v:stats?.today_failed||0,   c:'#F87171', bg:'rgba(239,68,68,0.06)'},
          {l:'All Time',    v:stats?.total_all_time||0, c:'#60A5FA', bg:'rgba(96,165,250,0.06)'},
          {l:'Pending FU',  v:forecast?.pending_total||0,c:'#FCD34D',bg:'rgba(245,158,11,0.06)'},
        ].map(s=>(
          <div key={s.l} className="glass" style={{borderRadius:14,padding:'14px 16px',background:s.bg,border:`1px solid ${s.c}22`}}>
            <div style={{fontSize:24,fontWeight:800,color:s.c}}>{s.v}</div>
            <div style={{fontSize:10.5,color:'var(--text3)',marginTop:2,fontWeight:600,textTransform:'uppercase',letterSpacing:0.8}}>{s.l}</div>
          </div>
        ))}
      </div>

      {/* ── 7-Day Forecast ── */}
      <div className="glass" style={{borderRadius:16,padding:18,marginBottom:16}}>
        <div className="sec-title" style={{marginBottom:14}}>
          <div className="sec-title-dot"/>7-DAY FOLLOW-UP FORECAST
          <span style={{marginLeft:'auto',fontSize:11,color:'var(--text3)',textTransform:'none',fontWeight:500}}>
            {forecast?.pending_total??0} total pending
          </span>
        </div>
        {/* Bar chart */}
        <div style={{display:'flex',gap:6,height:90,alignItems:'flex-end',marginBottom:14}}>
          {(forecast?.forecast||[]).map(day=>(
            <div key={day.date} onClick={()=>setSelDay(day.date)}
              style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',cursor:'pointer',gap:4}}>
              <div style={{fontSize:11,fontWeight:700,color:day.count>0?'var(--text2)':'var(--text3)'}}>{day.count||''}</div>
              <div style={{
                width:'100%',minHeight:4,borderRadius:6,transition:'all 0.2s',
                background:selDay===day.date?'#F2652D':day.count>0?'rgba(242,101,45,0.35)':'var(--border)',
                height:`${Math.max((day.count/maxFc)*72,day.count?8:4)}px`,
                boxShadow:selDay===day.date?'0 0 12px rgba(242,101,45,0.5)':'none',
              }}/>
              <div style={{fontSize:9.5,color:selDay===day.date?'var(--orange)':'var(--text3)',fontWeight:selDay===day.date?700:400,textAlign:'center',lineHeight:1.3,whiteSpace:'nowrap'}}>{day.label}</div>
            </div>
          ))}
        </div>
        {/* Selected day detail */}
        {selDayData && selDayData.count > 0 && (
          <div style={{borderTop:'1px solid var(--border)',paddingTop:14}}>
            <div style={{display:'flex',gap:16,flexWrap:'wrap',marginBottom:12}}>
              {Object.keys(selDayData.sender_breakdown||{}).length>0 && (
                <div>
                  <div style={{fontSize:10,color:'var(--text3)',fontWeight:700,textTransform:'uppercase',letterSpacing:1,marginBottom:6}}>By Sender</div>
                  <div style={{display:'flex',gap:5,flexWrap:'wrap'}}>
                    {Object.entries(selDayData.sender_breakdown).map(([s,c])=>(
                      <span key={s} style={{padding:'3px 9px',borderRadius:8,fontSize:11,fontWeight:700,
                        background:'rgba(242,101,45,0.1)',color:'var(--orange)',border:'1px solid rgba(242,101,45,0.2)'}}>
                        {s.split('@')[0]}: {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {Object.keys(selDayData.stage_breakdown||{}).length>0 && (
                <div>
                  <div style={{fontSize:10,color:'var(--text3)',fontWeight:700,textTransform:'uppercase',letterSpacing:1,marginBottom:6}}>By Stage</div>
                  <div style={{display:'flex',gap:5,flexWrap:'wrap'}}>
                    {Object.entries(selDayData.stage_breakdown).map(([st,c])=>(
                      <span key={st} style={{...statusBadge(st)}}>{st}: {c}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div style={{fontSize:10,color:'var(--text3)',fontWeight:700,textTransform:'uppercase',letterSpacing:1,marginBottom:8}}>
              {selDayData.label} — {selDayData.count} contact(s)
            </div>
            <div style={{maxHeight:180,overflowY:'auto'}}>
              <table className="data-tbl">
                <thead>
                  <tr><th>Email</th><th>Website</th><th>DATA</th><th>Current</th><th>Will Send</th><th>Sender</th><th>Due</th></tr>
                </thead>
                <tbody>
                  {selDayData.contacts.map((c,i)=>(
                    <tr key={i}>
                      <td style={{color:'var(--text)',fontWeight:500}}>{c.email}</td>
                      <td>{c.website||'—'}</td>
                      <td>{c.data_label?<span style={{padding:'1px 7px',borderRadius:5,fontSize:10,fontWeight:700,background:'rgba(242,101,45,0.1)',color:'var(--orange)'}}>{c.data_label}</span>:'—'}</td>
                      <td><span style={statusBadge(c.status)}>{c.status}</span></td>
                      <td><span style={{...statusBadge(c.next_status),fontSize:10}}>→ {c.next_status}</span></td>
                      <td style={{fontSize:11,color:'var(--orange)'}}>{c.sender?.split('@')[0]||'—'}</td>
                      <td style={{fontSize:10.5,color:c.is_overdue?'#F87171':'var(--text3)'}}>{c.due}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ── Status Breakdown ── */}
      <div className="glass" style={{borderRadius:16,padding:18,marginBottom:16}}>
        <div className="sec-title" style={{marginBottom:14}}><div className="sec-title-dot"/>OVERALL STATUS BREAKDOWN</div>
        {Object.keys(forecast?.status_summary||{}).length===0
          ? <div style={{textAlign:'center',color:'var(--text3)',fontSize:13,padding:'16px 0'}}>No active contacts</div>
          : (() => {
              const total = Object.values(forecast.status_summary).reduce((a,b)=>a+b,0)||1;
              return Object.entries(forecast.status_summary).map(([s,count],i)=>{
                const pct = Math.round((count/total)*100);
                return (
                  <div key={s} style={{marginBottom:10}}>
                    <div style={{display:'flex',justifyContent:'space-between',marginBottom:4}}>
                      <span style={statusBadge(s)}>{s}</span>
                      <span style={{color:'var(--text2)',fontSize:12,fontWeight:700}}>{count} <span style={{color:'var(--text3)'}}>({pct}%)</span></span>
                    </div>
                    <div className="prog-bar">
                      <div className="prog-fill" style={{width:`${pct}%`,background:sbColors[i%sbColors.length]}}/>
                    </div>
                  </div>
                );
              });
            })()
        }
      </div>

      {/* ── Sender Performance (mini) ── */}
      {(stats?.sender_stats||[]).length > 0 && (
        <div className="glass" style={{borderRadius:16,padding:18,marginBottom:16}}>
          <div className="sec-title" style={{marginBottom:14}}>
            <div className="sec-title-dot"/>SENDER PERFORMANCE
            <button onClick={()=>setActiveTab('senders')}
              style={{marginLeft:'auto',padding:'3px 10px',borderRadius:8,fontSize:11,fontWeight:700,cursor:'pointer',
                background:'rgba(242,101,45,0.1)',color:'var(--orange)',border:'1px solid rgba(242,101,45,0.2)'}}>
              Full Profiles →
            </button>
          </div>
          <table className="data-tbl">
            <thead><tr><th>Sender</th><th>Total</th><th>Today</th><th>Success</th><th>Failed</th></tr></thead>
            <tbody>
              {stats.sender_stats.slice(0,6).map((s,i)=>(
                <tr key={i}>
                  <td style={{color:'var(--orange)',fontWeight:600,fontSize:11}}>{s.sender.split('@')[0]}</td>
                  <td style={{fontWeight:700,color:'var(--text)'}}>{s.total}</td>
                  <td style={{color:'#60A5FA',fontWeight:600}}>{s.today}</td>
                  <td><span style={{color:'#34D399',fontWeight:700}}>{s.success}</span></td>
                  <td><span style={{color:s.failed>0?'#F87171':'var(--text3)',fontWeight:700}}>{s.failed}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Recent Activity ── */}
      <div className="glass" style={{borderRadius:16,padding:18}}>
        <div className="sec-title" style={{marginBottom:14}}>
          <div className="sec-title-dot"/>RECENT ACTIVITY
          <span style={{marginLeft:'auto',fontSize:11,color:'var(--text3)',textTransform:'none',fontWeight:500}}>Last 30 mails</span>
        </div>
        <input className="g-input" placeholder="🔍 Filter by email, sender, DATA label, website, status..."
          value={actFilter} onChange={e=>setActFilter(e.target.value)}
          style={{marginBottom:12,fontSize:12.5}}/>
        {filteredActivity.length===0
          ? <div style={{textAlign:'center',color:'var(--text3)',fontSize:13,padding:'20px 0'}}>
              <div style={{fontSize:36,marginBottom:8}}>📭</div>
              {actFilter ? 'No results for this filter' : 'No mail logs yet — run a campaign first'}
            </div>
          : <div style={{overflowX:'auto'}}>
              <table className="data-tbl">
                <thead>
                  <tr>
                    <th>Date &amp; Time</th><th>Sender</th><th>DATA</th>
                    <th>Website</th><th>Email</th><th>Send Status</th>
                    <th>Stage</th><th>Next F/U</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredActivity.map((r,i)=>{
                    const isFail = (r['Send Status']||'').toLowerCase().includes('fail') || (r['Send Status']||'').includes('SKIP');
                    return (
                      <tr key={i}>
                        <td style={{color:'var(--text3)',fontSize:11,whiteSpace:'nowrap'}}>{r['Date Sent']?.slice(0,16)||'—'}</td>
                        <td style={{fontSize:11,color:'var(--orange)',fontWeight:600,maxWidth:130}}>{r['Sender ID']?.split('@')[0]||'—'}</td>
                        <td>{r['DATA Label']?<span style={{padding:'1px 7px',borderRadius:5,fontSize:10,fontWeight:700,background:'rgba(242,101,45,0.1)',color:'var(--orange)',border:'1px solid rgba(242,101,45,0.2)'}}>{r['DATA Label']}</span>:<span style={{color:'var(--text3)'}}>—</span>}</td>
                        <td style={{fontSize:12}}>{r['Website']||'—'}</td>
                        <td style={{color:'var(--text)',fontWeight:500,fontSize:12}}>{r['Email']||'—'}</td>
                        <td>
                          <span style={{padding:'2px 9px',borderRadius:8,fontSize:10.5,fontWeight:700,
                            background:isFail?'rgba(239,68,68,0.15)':'rgba(16,185,129,0.15)',
                            color:isFail?'#F87171':'#34D399'}}>
                            {isFail?'✗':'✓'} {(r['Send Status']||'Success').slice(0,14)}
                          </span>
                        </td>
                        <td><span style={statusBadge(r['Contact Status'])}>{r['Contact Status']||'—'}</span></td>
                        <td style={{color:'var(--text3)',fontSize:11}}>{r['Follow-up Date']||'—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
        }
      </div>

      </>)}

      {/* ═══════════════ FOLLOW-UPS TAB ═══════════════ */}
      {activeTab==='followups' && (
        <div style={{animation:'fadeIn 0.2s ease'}}>
          {/* ── Upcoming Follow-ups (Pending) ── */}
          <div className="glass" style={{borderRadius:16,padding:18,marginBottom:16,
            border:'1px solid rgba(245,158,11,0.25)',background:'rgba(245,158,11,0.02)'}}>
            <div className="sec-title" style={{marginBottom:14}}>
              <div className="sec-title-dot" style={{background:'linear-gradient(135deg,#F59E0B,#D97706)'}}/>
              UPCOMING FOLLOW-UPS
              <span style={{marginLeft:'auto',fontSize:11,color:'var(--text3)',textTransform:'none',fontWeight:500}}>
                {scheduled?.total??0} pending · <b style={{color:'#EF4444'}}>{scheduled?.overdue??0}</b> overdue
              </span>
            </div>
            {(scheduled?.followups||[]).slice(0,50).length === 0
              ? <div style={{textAlign:'center',color:'var(--text3)',fontSize:13,padding:'24px 0'}}>
                  <div style={{fontSize:40,marginBottom:8}}>📭</div>No follow-ups pending
                </div>
              : <div style={{overflowX:'auto'}}>
                  <table className="data-tbl">
                    <thead>
                      <tr><th>Email</th><th>Website</th><th>DATA</th><th>Current</th><th>Next Mail</th><th>Sender</th><th>Scheduled At</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {(scheduled.followups||[]).slice(0,50).map((c,ci)=>(
                        <tr key={ci}>
                          <td style={{color:'var(--text)',fontWeight:500,fontSize:12}}>{c.email}</td>
                          <td style={{fontSize:12}}>{c.website||'—'}</td>
                          <td>{c.data_label?<span style={{padding:'1px 7px',borderRadius:5,fontSize:10,fontWeight:700,background:'rgba(242,101,45,0.1)',color:'var(--orange)'}}>{c.data_label}</span>:'—'}</td>
                          <td><span style={statusBadge(c.current_status)}>{c.current_status}</span></td>
                          <td><span style={{...statusBadge(c.next_status),fontSize:10}}>→ {c.next_status}</span></td>
                          <td style={{fontSize:11,color:'var(--orange)',fontWeight:600}}>{c.locked_sender?.split('@')[0]||'—'}</td>
                          <td style={{fontSize:10.5,color:c.is_overdue?'#F87171':'var(--text3)',fontWeight:c.is_overdue?700:400}}>
                            {c.is_overdue?'⚠️ ':''}{c.scheduled_at}
                          </td>
                          <td>
                            {c.is_overdue
                              ? <span style={{padding:'2px 8px',borderRadius:8,fontSize:10,fontWeight:700,background:'rgba(239,68,68,0.15)',color:'#F87171'}}>Overdue</span>
                              : <span style={{padding:'2px 8px',borderRadius:8,fontSize:10,fontWeight:700,background:'rgba(245,158,11,0.12)',color:'#FCD34D'}}>Pending</span>
                            }
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {(scheduled?.total||0) > 50 && (
                    <div style={{textAlign:'center',color:'var(--text3)',fontSize:12,padding:'10px 0'}}>
                      Showing 50 of {scheduled.total} contacts
                    </div>
                  )}
                </div>
            }
          </div>

          {/* ── Scheduled Jobs (by Sender) ── */}
          <div className="glass" style={{borderRadius:16,padding:18}}>
            <div className="sec-title" style={{marginBottom:14}}>
              <div className="sec-title-dot"/>SCHEDULED JOBS — SENDER WISE
            </div>
            {(scheduled?.by_sender||[]).length===0
              ? <div style={{textAlign:'center',color:'var(--text3)',fontSize:13,padding:'20px 0'}}>No follow-ups scheduled</div>
              : (scheduled.by_sender).map((grp,gi)=>(
                  <div key={gi} style={{marginBottom:14,border:'1px solid var(--border2)',borderRadius:12,overflow:'hidden'}}>
                    <div style={{padding:'10px 14px',background:'var(--surface2)',display:'flex',justifyContent:'space-between',alignItems:'center',cursor:'pointer'}}
                      onClick={()=>setFcExpanded(fcExpanded===gi?null:gi)}>
                      <div style={{display:'flex',alignItems:'center',gap:10}}>
                        <div style={{width:8,height:8,borderRadius:'50%',background:'#F2652D',flexShrink:0}}/>
                        <span style={{fontSize:13,fontWeight:700,color:'var(--text)'}}>{grp.sender}</span>
                      </div>
                      <div style={{display:'flex',gap:10,alignItems:'center'}}>
                        <span style={{padding:'2px 9px',borderRadius:20,fontSize:10.5,fontWeight:700,background:'rgba(245,158,11,0.15)',color:'#FCD34D'}}>{grp.total} pending</span>
                        {grp.overdue>0 && <span style={{padding:'2px 9px',borderRadius:20,fontSize:10.5,fontWeight:700,background:'rgba(239,68,68,0.15)',color:'#F87171'}}>⚠️ {grp.overdue} overdue</span>}
                        <span style={{color:'var(--text3)',fontSize:13}}>{fcExpanded===gi?'▲':'▼'}</span>
                      </div>
                    </div>
                    {fcExpanded===gi && (
                      <div style={{maxHeight:220,overflowY:'auto'}}>
                        <table className="data-tbl">
                          <thead><tr><th>Email</th><th>Website</th><th>DATA</th><th>Current</th><th>Next Mail</th><th>Scheduled At</th></tr></thead>
                          <tbody>
                            {grp.contacts.map((c,ci)=>(
                              <tr key={ci}>
                                <td style={{color:'var(--text)',fontWeight:500}}>{c.email}</td>
                                <td>{c.website||'—'}</td>
                                <td>{c.data_label?<span style={{padding:'1px 7px',borderRadius:5,fontSize:10,fontWeight:700,background:'rgba(242,101,45,0.1)',color:'var(--orange)'}}>{c.data_label}</span>:'—'}</td>
                                <td><span style={statusBadge(c.current_status)}>{c.current_status}</span></td>
                                <td><span style={{...statusBadge(c.next_status),fontSize:10}}>→ {c.next_status}</span></td>
                                <td style={{fontSize:10.5,color:c.is_overdue?'#F87171':'var(--text3)',fontWeight:c.is_overdue?700:400}}>
                                  {c.is_overdue?'⚠️ ':''}{c.scheduled_at}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))
            }
          </div>
        </div>
      )}

      {/* ═══════════════ SENDERS TAB ═══════════════ */}
      {activeTab==='senders' && (
        <div style={{animation:'fadeIn 0.2s ease'}}>
          <div className="glass" style={{borderRadius:16,padding:18}}>
            <div className="sec-title" style={{marginBottom:16}}>
              <div className="sec-title-dot"/>SENDER PROFILES & PERFORMANCE
            </div>
            <SenderProfiles onOpenSignature={onOpenSignature}/>
          </div>
        </div>
      )}

    </div>
  );
}

/* ═══════════════════════════════════════════════
   MAIN APP
═══════════════════════════════════════════════ */
/* ═══════════════════════════════════════════════
   FOLLOW-UP TAB COMPONENT
═══════════════════════════════════════════════ */
function FollowUpTab() {
  const [data, setData]     = useState(null);
  const [loading, setLoading] = useState(true);
  const [migRunning, setMigRunning] = useState(false);
  const [migMsg, setMigMsg]   = useState('');
  const [days, setDays]       = useState(2);
  const [time, setTime]       = useState('09:00');

  const load = () => {
    setLoading(true);
    axios.get(`${API_BASE}/get-followup-schedule`)
      .then(r => setData(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const runMigration = async () => {
    setMigRunning(true); setMigMsg('');
    try {
      const d = new FormData();
      d.append('default_days', days);
      d.append('default_time', time);
      d.append('use_sheet_dates', true);
      const res = await axios.post(`${API_BASE}/migrate-followup-dates/`, d);
      setMigMsg(res.data.message || 'Done');
      load();
    } catch(e) {
      setMigMsg('Error: ' + (e.response?.data?.detail || e.message));
    }
    setMigRunning(false);
  };

  const triggerNow = async () => {
    await axios.post(`${API_BASE}/trigger-auto-followup-now/`);
    setTimeout(load, 3000);
  };

  if (loading) return <div style={{textAlign:'center',padding:40,color:'var(--text3)'}}>Loading...</div>;

  const contacts = data?.contacts || [];
  const due      = contacts.filter(c=>c.status_label?.includes('⚠️'));
  const upcoming = contacts.filter(c=>c.status_label?.includes('🕐'));
  const notSet   = contacts.filter(c=>c.status_label?.includes('❓'));

  return (
    <div style={{animation:'fadeIn 0.2s ease'}}>

      {/* Scheduler Status */}
      <div className="glass" style={{borderRadius:16,padding:18,marginBottom:16,
        border: data?.scheduler_enabled ? '1px solid rgba(16,185,129,0.3)' : '1px solid var(--border)'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:12}}>
          <div style={{display:'flex',alignItems:'center',gap:12}}>
            <span style={{fontSize:24}}>{data?.scheduler_enabled?'🤖':'⏸'}</span>
            <div>
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:3}}>
                <span style={{fontWeight:800,fontSize:13,color:'var(--text)'}}>Auto Follow-up Scheduler</span>
                <span style={{padding:'2px 9px',borderRadius:20,fontSize:10,fontWeight:800,
                  background:data?.scheduler_enabled?'rgba(16,185,129,0.15)':'rgba(107,114,128,0.15)',
                  color:data?.scheduler_enabled?'#34D399':'#9CA3AF'}}>
                  {data?.scheduler_enabled?'● ACTIVE':'○ OFF'}
                </span>
              </div>
              <div style={{fontSize:11.5,color:'var(--text3)'}}>
                {data?.explanation?.slice(0,120)}...
              </div>
            </div>
          </div>
          <div style={{display:'flex',gap:8}}>
            <button onClick={triggerNow} className="btn-3d btn-green" style={{padding:'8px 16px',borderRadius:10,fontSize:12.5}}>⚡ Run Now</button>
            <button onClick={load} className="btn-3d btn-ghost" style={{padding:'8px 14px',borderRadius:10,fontSize:12.5}}>🔄</button>
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div style={{display:'flex',gap:12,marginBottom:16,flexWrap:'wrap'}}>
        {[
          {l:'Total Pending', v:data?.total_pending||0, c:'#F59E0B'},
          {l:'⚠️ Overdue',    v:due.length, c:'#F87171'},
          {l:'🕐 Next 24h',   v:upcoming.length, c:'#60A5FA'},
          {l:'❓ No Date Set', v:notSet.length, c:'#9CA3AF'},
        ].map((s,i)=>(
          <div key={i} className="glass" style={{borderRadius:14,padding:'14px 18px',flex:1,minWidth:100,border:`1px solid ${s.c}22`}}>
            <div style={{fontSize:22,fontWeight:800,color:s.c}}>{s.v}</div>
            <div style={{fontSize:10.5,color:'var(--text3)',marginTop:2,fontWeight:600}}>{s.l}</div>
          </div>
        ))}
      </div>

      {/* Migration panel — shown when contacts have no date set */}
      {notSet.length > 0 && (
        <div className="glass" style={{borderRadius:16,padding:18,marginBottom:16,border:'1px solid rgba(245,158,11,0.3)'}}>
          <div style={{fontSize:13,fontWeight:800,color:'#FCD34D',marginBottom:6}}>⚠️ {notSet.length} contacts have no follow-up date</div>
          <div style={{fontSize:12,color:'var(--text3)',marginBottom:12}}>
            Google Sheet ki L column se dates padh kar set kar do. Already set contacts skip honge.
          </div>
          <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
            <span style={{fontSize:12,color:'var(--text3)'}}>Default days:</span>
            <input type="number" value={days} onChange={e=>setDays(parseInt(e.target.value)||2)}
              style={{width:60,padding:'6px 8px',borderRadius:8,border:'1.5px solid var(--border2)',background:'var(--input-bg)',color:'var(--text)',fontSize:13,textAlign:'center',fontFamily:'inherit',outline:'none'}}/>
            <span style={{fontSize:12,color:'var(--text3)'}}>At time:</span>
            <input type="time" value={time} onChange={e=>setTime(e.target.value)}
              style={{padding:'6px 10px',borderRadius:8,border:'1.5px solid var(--border2)',background:'var(--input-bg)',color:'var(--text)',fontSize:13,fontFamily:'inherit',outline:'none'}}/>
            <button onClick={runMigration} disabled={migRunning} className="btn-3d btn-amber" style={{padding:'8px 16px',borderRadius:10,fontSize:13}}>
              {migRunning?'Running...':'🔄 Set Dates from Sheet'}
            </button>
          </div>
          {migMsg && <div style={{marginTop:10,fontSize:12.5,fontWeight:600,padding:'8px 12px',borderRadius:9,
            background:migMsg.startsWith('Error')?'rgba(239,68,68,0.1)':'rgba(16,185,129,0.1)',
            color:migMsg.startsWith('Error')?'#F87171':'#34D399'}}>{migMsg}</div>}
        </div>
      )}

      {/* Contacts table */}
      <div className="glass" style={{borderRadius:16,padding:18}}>
        <div className="sec-title" style={{marginBottom:14}}><div className="sec-title-dot"/>ALL PENDING FOLLOW-UPS</div>
        {contacts.length===0
          ? <div style={{textAlign:'center',padding:'30px 0',color:'var(--text3)'}}>No pending follow-ups</div>
          : <div style={{overflowX:'auto',maxHeight:480,overflowY:'auto'}}>
              <table className="data-tbl">
                <thead><tr><th>Status</th><th>Email</th><th>Website</th><th>DATA</th><th>Current</th><th>Next Mail</th><th>Sender</th><th>Scheduled At</th></tr></thead>
                <tbody>
                  {contacts.map((c,i)=>(
                    <tr key={i}>
                      <td><span style={{fontSize:11,color:c.status_label?.includes('⚠️')?'#F87171':c.status_label?.includes('🕐')?'#60A5FA':'#9CA3AF',fontWeight:700,whiteSpace:'nowrap'}}>{c.status_label}</span></td>
                      <td style={{color:'var(--text)',fontWeight:500}}>{c.email}</td>
                      <td>{c.website||'—'}</td>
                      <td>{c.data_label?<span style={{padding:'1px 7px',borderRadius:5,fontSize:10,fontWeight:700,background:'rgba(242,101,45,0.1)',color:'var(--orange)'}}>{c.data_label}</span>:'—'}</td>
                      <td><span style={statusBadge(c.current_status)}>{c.current_status}</span></td>
                      <td><span style={{...statusBadge(c.next_mail),fontSize:10}}>→ {c.next_mail}</span></td>
                      <td style={{fontSize:11,color:'var(--orange)'}}>{c.locked_sender?.split('@')[0]||'—'}</td>
                      <td style={{fontSize:11,color:'var(--text3)',whiteSpace:'nowrap'}}>{c.scheduled_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
        }
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   SHEETS TAB — Multiple Sheets Manager  (v8)
═══════════════════════════════════════════════ */
function SheetsTab() {
  const [sheets, setSheets]       = useState([]);
  const [loading, setLoading]     = useState(true);
  const [showAdd, setShowAdd]     = useState(false);
  const [addUrl, setAddUrl]       = useState('');
  const [addTab, setAddTab]       = useState('Sheet1');
  const [addLabel, setAddLabel]   = useState('');
  const [addLoading, setAddLoading] = useState(false);
  const [addMsg, setAddMsg]       = useState('');
  const [refreshing, setRefreshing] = useState({});
  const [scanMsg, setScanMsg]     = useState('');
  const [scanLoading, setScanLoading] = useState(false);
  // Auto reply scan settings
  const [scanEnabled, setScanEnabled]   = useState(false);
  const [scanHours, setScanHours]       = useState(2);
  const [scanNextRun, setScanNextRun]   = useState(null);
  const [settLoading, setSettLoading]   = useState(false);
  const [settMsg, setSettMsg]           = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [shRes, stRes] = await Promise.all([
        axios.get(`${API_BASE}/get-sheets-registry/`),
        axios.get(`${API_BASE}/get-app-settings/`),
      ]);
      setSheets(shRes.data.sheets || []);
      setScanEnabled(stRes.data.reply_scan_enabled || false);
      setScanHours(stRes.data.reply_scan_every_hours || 2);
      setScanNextRun(stRes.data.reply_scan_next_run || null);
    } catch(e) { console.error(e); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const addSheet = async () => {
    if (!addUrl.trim()) { setAddMsg('Sheet URL required'); return; }
    setAddLoading(true); setAddMsg('');
    try {
      const d = new FormData();
      d.append('sheet_url', addUrl.trim());
      d.append('sheet_name', addTab.trim() || 'Sheet1');
      d.append('label', addLabel.trim());
      const res = await axios.post(`${API_BASE}/add-sheet-to-registry/`, d);
      setAddMsg(res.data.message || '✅ Added!');
      setAddUrl(''); setAddTab('Sheet1'); setAddLabel('');
      setShowAdd(false);
      load();
    } catch(e) {
      setAddMsg('❌ ' + (e.response?.data?.detail || e.message));
    }
    setAddLoading(false);
  };

  const refreshSheet = async (sheetId) => {
    setRefreshing(r => ({...r, [sheetId]: true}));
    try {
      await axios.post(`${API_BASE}/refresh-sheet/${sheetId}/`);
      load();
    } catch(e) { alert('Refresh failed: ' + (e.response?.data?.detail || e.message)); }
    setRefreshing(r => ({...r, [sheetId]: false}));
  };

  const removeSheet = async (sheetId, label) => {
    if (!window.confirm(`Remove "${label}" from registry?`)) return;
    try {
      await axios.delete(`${API_BASE}/remove-sheet/${sheetId}/`);
      load();
    } catch(e) { alert('Remove failed'); }
  };

  const scanAllReplies = async () => {
    setScanLoading(true); setScanMsg('');
    try {
      const res = await axios.post(`${API_BASE}/scan-replies-all-sheets/`);
      setScanMsg(res.data.message || 'Done');
      if (res.data.new_replies > 0) load();
    } catch(e) { setScanMsg('❌ ' + (e.response?.data?.detail || e.message)); }
    setScanLoading(false);
  };

  const saveSettings = async () => {
    setSettLoading(true); setSettMsg('');
    try {
      const settings = await axios.get(`${API_BASE}/get-app-settings/`);
      const d = new FormData();
      d.append('auto_followup_enabled',  settings.data.auto_followup_enabled || false);
      d.append('check_every_min',        settings.data.check_every_min || 5);
      d.append('reply_scan_enabled',     scanEnabled);
      d.append('reply_scan_every_hours', scanHours);
      const res = await axios.post(`${API_BASE}/save-app-settings/`, d);
      setSettMsg(res.data.message || 'Saved');
      load();
    } catch(e) { setSettMsg('❌ Error'); }
    setSettLoading(false);
  };

  // Status color helper
  const statusColor = (key) => ({
    replied:    '#34D399',
    fu1:        '#FCD34D',
    fu2:        '#FB923C',
    fu3:        '#F87171',
    fu4:        '#EF4444',
    approached: '#60A5FA',
    new:        '#9CA3AF',
    no_replies: '#6B7280',
  })[key] || '#9CA3AF';

  if (loading) return (
    <div style={{textAlign:'center',padding:40,color:'var(--text3)'}}>
      <div style={{width:36,height:36,border:'3px solid rgba(242,101,45,0.2)',borderTopColor:'#F2652D',
        borderRadius:'50%',animation:'spin 0.8s linear infinite',margin:'0 auto 10px'}}/>
      Loading sheets...
    </div>
  );

  return (
    <div style={{animation:'fadeIn 0.2s ease'}}>

      {/* ── Header row ── */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:20,flexWrap:'wrap',gap:10}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:800,color:'var(--text)',marginBottom:4}}>🗂️ Sheets Manager</h2>
          <p style={{fontSize:12,color:'var(--text3)'}}>Sari Google Sheets ek jagah manage karo</p>
        </div>
        <div style={{display:'flex',gap:8}}>
          <button onClick={load} className="btn-3d btn-ghost" style={{padding:'8px 14px',borderRadius:10,fontSize:12.5}}>🔄 Refresh</button>
          <button onClick={()=>setShowAdd(s=>!s)} className="btn-3d btn-orange" style={{padding:'8px 16px',borderRadius:10,fontSize:13,fontWeight:700}}>
            {showAdd ? '✕ Cancel' : '+ Add Sheet'}
          </button>
        </div>
      </div>

      {/* ── Add Sheet Form ── */}
      {showAdd && (
        <div className="glass" style={{borderRadius:16,padding:18,marginBottom:20,border:'1px solid rgba(242,101,45,0.3)'}}>
          <div className="sec-title" style={{marginBottom:14}}><div className="sec-title-dot"/>ADD NEW SHEET</div>
          <div style={{display:'flex',flexDirection:'column',gap:10}}>
            <input className="g-input" placeholder="Google Sheet URL or ID"
              value={addUrl} onChange={e=>setAddUrl(e.target.value)}/>
            <div style={{display:'flex',gap:8}}>
              <input className="g-input" placeholder="Tab name (e.g. Sheet1, hir)"
                value={addTab} onChange={e=>setAddTab(e.target.value)} style={{flex:1}}/>
              <input className="g-input" placeholder="Label (e.g. Batch-Jan)"
                value={addLabel} onChange={e=>setAddLabel(e.target.value)} style={{flex:1}}/>
            </div>
            <button onClick={addSheet} disabled={addLoading} className="btn-3d btn-orange"
              style={{padding:'11px',borderRadius:11,fontSize:13,fontWeight:700}}>
              {addLoading ? <span style={{display:'flex',alignItems:'center',justifyContent:'center',gap:8}}><span className="spin-ring"/>Loading...</span> : '📥 Fetch & Add Sheet'}
            </button>
            {addMsg && <div style={{fontSize:12.5,fontWeight:600,padding:'8px 12px',borderRadius:9,
              background:addMsg.startsWith('❌')?'rgba(239,68,68,0.1)':'rgba(16,185,129,0.1)',
              color:addMsg.startsWith('❌')?'#F87171':'#34D399'}}>{addMsg}</div>}
          </div>
        </div>
      )}

      {/* ── Auto Reply Scanner Card ── */}
      <div className="glass" style={{borderRadius:16,padding:18,marginBottom:20,
        border:scanEnabled?'1px solid rgba(96,165,250,0.35)':'1px solid var(--border)'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:12}}>
          <div style={{display:'flex',alignItems:'center',gap:12}}>
            <span style={{fontSize:22}}>{scanEnabled?'🔍':'📭'}</span>
            <div>
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:3}}>
                <span style={{fontWeight:800,fontSize:13,color:'var(--text)'}}>Auto Reply Scanner</span>
                <span style={{padding:'2px 9px',borderRadius:20,fontSize:10,fontWeight:800,
                  background:scanEnabled?'rgba(96,165,250,0.15)':'rgba(107,114,128,0.15)',
                  color:scanEnabled?'#60A5FA':'#9CA3AF'}}>
                  {scanEnabled?'● ACTIVE':'○ OFF'}
                </span>
              </div>
              <div style={{fontSize:11.5,color:'var(--text3)'}}>
                {scanEnabled
                  ? `Har ${scanHours}h mein automatically sari sheets scan hogi${scanNextRun?` · Next: ${scanNextRun.slice(0,16)}`:''}`
                  : 'Manual scan band karo — automatic reply detection enable karo'}
              </div>
            </div>
          </div>
          <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
            <div style={{display:'flex',alignItems:'center',gap:5}}>
              <span style={{fontSize:11,color:'var(--text3)',whiteSpace:'nowrap'}}>Har</span>
              <input type="number" min="1" max="24" value={scanHours}
                onChange={e=>setScanHours(parseInt(e.target.value)||2)}
                style={{width:52,padding:'6px 8px',borderRadius:8,border:'1.5px solid var(--border2)',
                  background:'var(--input-bg)',color:'var(--text)',fontSize:13,textAlign:'center',fontFamily:'inherit',outline:'none'}}/>
              <span style={{fontSize:11,color:'var(--text3)',whiteSpace:'nowrap'}}>hours</span>
            </div>
            <button onClick={()=>{setScanEnabled(s=>!s);}} className={`btn-3d ${scanEnabled?'btn-red':'btn-blue'}`}
              style={{padding:'8px 16px',borderRadius:10,fontSize:12.5}}>
              {scanEnabled?'⏹ Turn OFF':'▶ Turn ON'}
            </button>
            <button onClick={saveSettings} disabled={settLoading} className="btn-3d btn-ghost"
              style={{padding:'8px 14px',borderRadius:10,fontSize:12.5}}>
              {settLoading?'...':'💾 Save'}
            </button>
            <button onClick={scanAllReplies} disabled={scanLoading} className="btn-3d btn-green"
              style={{padding:'8px 14px',borderRadius:10,fontSize:12.5}}>
              {scanLoading?<span style={{display:'flex',alignItems:'center',gap:6}}><span className="spin-ring"/>Scanning...</span>:'🔍 Scan Now'}
            </button>
          </div>
        </div>
        {(settMsg||scanMsg) && (
          <div style={{marginTop:10,padding:'8px 12px',borderRadius:9,fontSize:12.5,fontWeight:600,
            background:'rgba(16,185,129,0.1)',color:'#34D399',border:'1px solid rgba(16,185,129,0.2)'}}>
            {settMsg||scanMsg}
          </div>
        )}
      </div>

      {/* ── Combined Summary ── */}
      {sheets.length > 0 && (
        <div style={{display:'flex',gap:12,marginBottom:20,flexWrap:'wrap'}}>
          {[
            {l:'Total Sheets',  v:sheets.length, c:'#F2652D'},
            {l:'Total Contacts',v:sheets.reduce((a,s)=>a+(s.stats?.total||0),0), c:'#60A5FA'},
            {l:'Total Replied', v:sheets.reduce((a,s)=>a+(s.stats?.replied||0),0), c:'#34D399'},
            {l:'Total Pending', v:sheets.reduce((a,s)=>a+(s.stats?.pending||0),0), c:'#FCD34D'},
          ].map((s,i)=>(
            <div key={i} className="glass" style={{borderRadius:14,padding:'14px 18px',flex:1,minWidth:120,border:`1px solid ${s.c}22`}}>
              <div style={{fontSize:24,fontWeight:800,color:s.c}}>{s.v}</div>
              <div style={{fontSize:10.5,color:'var(--text3)',marginTop:2,fontWeight:600}}>{s.l}</div>
            </div>
          ))}
        </div>
      )}

      {/* ── Sheet Cards ── */}
      {sheets.length === 0 ? (
        <div className="glass" style={{borderRadius:16,padding:40,textAlign:'center'}}>
          <div style={{fontSize:44,marginBottom:12}}>🗂️</div>
          <p style={{fontSize:15,fontWeight:700,color:'var(--text)',marginBottom:8}}>No sheets added yet</p>
          <p style={{fontSize:13,color:'var(--text3)',marginBottom:20}}>+ Add Sheet button se apni Google Sheet add karo</p>
          <button onClick={()=>setShowAdd(true)} className="btn-3d btn-orange"
            style={{padding:'12px 24px',borderRadius:12,fontSize:14,fontWeight:700}}>
            + Add Your First Sheet
          </button>
        </div>
      ) : (
        <div style={{display:'flex',flexDirection:'column',gap:14}}>
          {sheets.map((sheet, i) => {
            const st = sheet.stats || {};
            const sent = (st.total||0) - (st.new||0);
            const replyRate = sent > 0 ? Math.round((st.replied||0)/sent*100) : 0;
            const maxBar = Math.max(st.approached||0, st.fu1||0, st.fu2||0, st.fu3||0, st.replied||0, 1);

            return (
              <div key={sheet.sheet_id} className="glass" style={{borderRadius:16,overflow:'hidden',
                border:'1px solid var(--border2)',transition:'border-color 0.2s'}}
                onMouseEnter={e=>e.currentTarget.style.borderColor='rgba(242,101,45,0.4)'}
                onMouseLeave={e=>e.currentTarget.style.borderColor='var(--border2)'}>

                {/* Card Header */}
                <div style={{padding:'14px 18px',borderBottom:'1px solid var(--border)',
                  display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:10}}>
                  <div style={{display:'flex',alignItems:'center',gap:12}}>
                    <div style={{width:40,height:40,borderRadius:10,flexShrink:0,display:'flex',alignItems:'center',
                      justifyContent:'center',fontSize:18,
                      background:'linear-gradient(135deg,rgba(242,101,45,0.15),rgba(242,101,45,0.05))',
                      border:'1px solid rgba(242,101,45,0.2)'}}>
                      📊
                    </div>
                    <div>
                      <div style={{fontSize:14,fontWeight:800,color:'var(--text)',marginBottom:2}}>{sheet.label}</div>
                      <div style={{fontSize:11,color:'var(--text3)'}}>
                        Tab: <b style={{color:'var(--text2)'}}>{sheet.tab}</b>
                        <span style={{margin:'0 8px'}}>·</span>
                        Added: {sheet.added_at?.slice(0,10)}
                        <span style={{margin:'0 8px'}}>·</span>
                        Last fetch: {sheet.last_fetched?.slice(0,16)}
                      </div>
                    </div>
                  </div>
                  {/* Actions */}
                  <div style={{display:'flex',gap:6,alignItems:'center'}}>
                    <a href={sheet.url} target="_blank" rel="noreferrer"
                      style={{padding:'5px 11px',borderRadius:8,fontSize:11.5,fontWeight:700,
                        background:'rgba(96,165,250,0.1)',color:'#60A5FA',border:'1px solid rgba(96,165,250,0.2)',
                        textDecoration:'none',display:'inline-flex',alignItems:'center',gap:4}}>
                      🔗 Open
                    </a>
                    <button onClick={()=>refreshSheet(sheet.sheet_id)} disabled={refreshing[sheet.sheet_id]}
                      style={{padding:'5px 11px',borderRadius:8,fontSize:11.5,fontWeight:700,cursor:'pointer',
                        background:'rgba(16,185,129,0.1)',color:'#34D399',border:'1px solid rgba(16,185,129,0.2)'}}>
                      {refreshing[sheet.sheet_id]?'..':'🔄 Refresh'}
                    </button>
                    <button onClick={()=>removeSheet(sheet.sheet_id, sheet.label)}
                      style={{padding:'5px 10px',borderRadius:8,fontSize:11.5,fontWeight:700,cursor:'pointer',
                        background:'rgba(239,68,68,0.08)',color:'#F87171',border:'1px solid rgba(239,68,68,0.2)'}}>
                      ✕
                    </button>
                  </div>
                </div>

                {/* Stats Body */}
                <div style={{padding:'14px 18px'}}>
                  {/* Quick stat row */}
                  <div style={{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap'}}>
                    {[
                      {l:'Total',    v:st.total||0,     c:'var(--text)'},
                      {l:'Sent',     v:sent,            c:'#60A5FA'},
                      {l:'Pending',  v:st.pending||0,   c:'#FCD34D'},
                      {l:'Replied',  v:st.replied||0,   c:'#34D399'},
                      {l:'No Reply', v:st.no_replies||0,c:'#9CA3AF'},
                      {l:'Rate',     v:replyRate+'%',   c:'#34D399'},
                    ].map((m,j)=>(
                      <div key={j} style={{textAlign:'center',padding:'8px 12px',borderRadius:10,
                        background:'var(--surface2)',border:'1px solid var(--border)',minWidth:70}}>
                        <div style={{fontSize:18,fontWeight:800,color:m.c}}>{m.v}</div>
                        <div style={{fontSize:9.5,color:'var(--text3)',fontWeight:600,textTransform:'uppercase',letterSpacing:0.5}}>{m.l}</div>
                      </div>
                    ))}
                  </div>

                  {/* Stage progress bars */}
                  <div style={{display:'flex',flexDirection:'column',gap:6}}>
                    {[
                      {key:'approached', label:'Approached'},
                      {key:'fu1',        label:'Follow-up 1'},
                      {key:'fu2',        label:'Follow-up 2'},
                      {key:'fu3',        label:'Follow-up 3'},
                      {key:'fu4',        label:'Follow-up 4'},
                      {key:'replied',    label:'Replied'},
                    ].filter(row => (st[row.key]||0) > 0).map(row=>(
                      <div key={row.key} style={{display:'flex',alignItems:'center',gap:10}}>
                        <div style={{width:90,fontSize:11,color:'var(--text3)',flexShrink:0,fontWeight:600}}>{row.label}</div>
                        <div style={{flex:1,background:'var(--surface2)',height:8,borderRadius:6,overflow:'hidden'}}>
                          <div style={{
                            height:'100%',borderRadius:6,
                            width:`${Math.round((st[row.key]||0)/Math.max(st.total,1)*100)}%`,
                            background:statusColor(row.key),
                            transition:'width 0.4s ease',
                          }}/>
                        </div>
                        <div style={{width:30,fontSize:11,fontWeight:700,color:statusColor(row.key),textAlign:'right',flexShrink:0}}>
                          {st[row.key]||0}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [darkMode, setDarkMode]                       = useState(true);
  const [isAuthenticated, setIsAuthenticated]         = useState(false);
  const [checkingAuth, setCheckingAuth]               = useState(true);
  const [activeView, setActiveView]                   = useState('compose');  // 'compose' | 'dashboard'
  const [formData, setFormData] = useState({
    subject:'', body:'', website_val:'', single_email:'', cc:'', bcc:'',
    minD:10, maxD:25, thread_opt:'same', editorMode:'editor',
    sender_name:'', campaign_name:'', followup_days:2, followup_unit:'days',
    followup_time:'09:00', signature:''
  });
  const [scheduleTime, setScheduleTime]               = useState('');
  const [attachment, setAttachment]                   = useState(null);
  const [progress, setProgress]                       = useState({sent:0,total:0,status:'idle',current_count:0,current_email:''});
  const [activeAccounts, setActiveAccounts]           = useState([]);
  const [accountSignatures, setAccountSignatures]     = useState({});
  const [selectedSigAccount, setSelectedSigAccount]   = useState('');
  const [uploadMode, setUploadMode]                   = useState('single');
  const [fileData, setFileData]                       = useState([]);
  const [sheetUrl, setSheetUrl]                       = useState('');
  const [sheetName, setSheetName]                     = useState('Sheet1');
  const [sheetStatus, setSheetStatus]                 = useState('idle');
  const [sheetMsg, setSheetMsg]                       = useState('');
  const [serviceAccountEmail, setServiceAccountEmail] = useState(null);
  const [scheduledJobs, setScheduledJobs]             = useState([]);
  const [templates, setTemplates]                     = useState({});
  const [scanStatus, setScanStatus]                   = useState('idle');
  const [scanResult, setScanResult]                   = useState(null);
  const [selectedSenders, setSelectedSenders]         = useState([]);  // v6: multi-checkbox
  const [liveLogs, setLiveLogs]                       = useState([]);

  // Modals
  const [showSigModal, setShowSigModal]               = useState(false);
  const [showAddAccount, setShowAddAccount]           = useState(false);
  const [showRecipientsModal, setShowRecipientsModal] = useState(false);
  const [showEmailPreview, setShowEmailPreview]       = useState(false);
  const [showSuccessPopup, setShowSuccessPopup]       = useState(false);
  const [showJobsModal, setShowJobsModal]             = useState(false);
  const [showStartChoice, setShowStartChoice]         = useState(false);
  const [showScanPopup, setShowScanPopup]             = useState(false);
  const [showTemplateManager, setShowTemplateManager] = useState(false);
  const [showSaveTpl, setShowSaveTpl]                 = useState(false);
  const [newTplName, setNewTplName]                   = useState('');
  const [newTplCategory, setNewTplCategory]           = useState('Outreach');
  const [showLogsPanel, setShowLogsPanel]             = useState(false);

  const logsRef = useRef(null);

  useEffect(() => {
    axios.get(`${API_BASE}/get-smtp-accounts/`)
      .then(res=>{ if(res.data.accounts?.length>0){ setActiveAccounts(res.data.accounts); setIsAuthenticated(true); }})
      .catch(()=>{}).finally(()=>setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchTemplates(); fetchAccounts(); checkServiceAccount();
    const iv = setInterval(()=>{
      fetchAccountsOnly();
      if (progress.status==='running') {
        axios.get(`${API_BASE}/get-progress/`).then(res=>{
          setProgress(res.data);
          if (res.data.current_email && res.data.current_email !== 'Starting...') {
            setLiveLogs(prev=>{
              const last = prev[prev.length-1]||'';
              const newLine = `✓ [${res.data.current_count}/${res.data.total}] ${res.data.current_email}`;
              if (last === newLine) return prev;
              return [...prev.slice(-49), newLine];
            });
          }
          if (res.data.status==='completed') {
            setShowSuccessPopup(true);
            setProgress(p=>({...p,status:'idle'}));
          }
          if (res.data.status==='stopped') {
            setProgress(p=>({...p,status:'idle'}));
            setLiveLogs(prev=>[...prev, `⛔ Campaign stopped.`]);
          }
        }).catch(()=>{});
      }
    }, 2000);
    return ()=>clearInterval(iv);
  }, [isAuthenticated, progress.status]);

  useEffect(() => {
    if (logsRef.current) logsRef.current.scrollTop = logsRef.current.scrollHeight;
  }, [liveLogs]);

  const fetchAccounts = () =>
    axios.get(`${API_BASE}/get-smtp-accounts/`).then(r=>{
      const accs=r.data.accounts||[];
      setActiveAccounts(accs); setAccountSignatures(r.data.signatures||{});
      setSelectedSigAccount(prev=>prev||accs[0]||'');
    }).catch(()=>{});
  const fetchAccountsOnly = () =>
    axios.get(`${API_BASE}/get-smtp-accounts/`).then(r=>setActiveAccounts(r.data.accounts||[])).catch(()=>{});
  const fetchJobs      = ()=>axios.get(`${API_BASE}/get-scheduled-jobs/`).then(r=>setScheduledJobs(r.data)).catch(()=>{});
  const fetchTemplates = ()=>axios.get(`${API_BASE}/get-templates/`).then(r=>setTemplates(r.data)).catch(()=>{});
  const checkServiceAccount = ()=>axios.get(`${API_BASE}/check-service-account/`)
    .then(r=>{ if(r.data.exists) setServiceAccountEmail(r.data.email); }).catch(()=>{});

  const handleLogout = async ()=>{
    if (!window.confirm('Logout? All accounts will be removed.')) return;
    for (const acc of activeAccounts) {
      const d=new FormData(); d.append('email',acc);
      await axios.post(`${API_BASE}/remove-smtp-account/`,d).catch(()=>{});
    }
    setActiveAccounts([]); setIsAuthenticated(false);
  };

  const fetchSheet = async ()=>{
    if (!sheetUrl.trim()){ setSheetMsg('Enter Sheet URL'); setSheetStatus('error'); return; }
    setSheetStatus('loading'); setSheetMsg('');
    try {
      const d=new FormData(); d.append('sheet_url',sheetUrl.trim()); d.append('sheet_name',sheetName||'Sheet1');
      const res=await axios.post(`${API_BASE}/fetch-sheet/`,d);
      setFileData(res.data.preview_data); setSheetStatus('loaded');
      setSheetMsg(`✓ ${res.data.total} contacts loaded`);
    } catch(e){ setSheetStatus('error'); setSheetMsg(e.response?.data?.detail||'Fetch failed'); }
  };

  const handleScanReplies = async ()=>{
    if (!sheetUrl.trim()){ setSheetMsg('Enter Sheet URL first'); setSheetStatus('error'); return; }
    setScanStatus('scanning');
    try {
      const d=new FormData(); d.append('sheet_url',sheetUrl.trim()); d.append('sheet_name',sheetName||'Sheet1');
      const res=await axios.post(`${API_BASE}/scan-replies/`,d);
      setScanResult(res.data); setScanStatus('done'); setShowScanPopup(true);
      if(res.data.new_replies>0) fetchSheet();
    } catch(e){ setScanResult({new_replies:0,message:'Scan failed',reply_details:[]}); setScanStatus('done'); setShowScanPopup(true); }
  };

  const resetUI = ()=>{
    setProgress({sent:0,total:0,status:'idle',current_count:0,current_email:''});
    setFormData({subject:'',body:'',website_val:'',single_email:'',cc:'',bcc:'',
      minD:10,maxD:25,thread_opt:'same',editorMode:'editor',sender_name:'',campaign_name:'',
      followup_days:2,followup_unit:'days',followup_time:'09:00',signature:''});
    setFileData([]); setAttachment(null); setScheduleTime(''); setShowSuccessPopup(false); setLiveLogs([]);
  };

  const downloadLogs = ()=>{ window.location.href=`${API_BASE}/download-logs/`; setTimeout(resetUI,1500); };

  const saveTemplate = async ()=>{
    if (!newTplName.trim()){ alert('Enter template name'); return; }
    const d=new FormData();
    d.append('name',newTplName.trim()); d.append('subject',formData.subject);
    d.append('body',formData.body); d.append('category',newTplCategory);
    await axios.post(`${API_BASE}/save-template/`,d);
    fetchTemplates(); setNewTplName(''); setShowSaveTpl(false);
  };

  const deleteTemplate = async (name)=>{
    if (!window.confirm(`Delete "${name}"?`)) return;
    await axios.get(`${API_BASE}/delete-template/${name}`);
    fetchTemplates();
  };

  const loadTemplate = (name)=>{
    if (name && templates[name]) setFormData({...formData,subject:templates[name].subject,body:templates[name].body});
    setShowTemplateManager(false);
  };

  const handleAction = async (isSchedule)=>{
    const isSheetMode = uploadMode==='sheet';

    // v5: For sheet mode, bodies live in contact_status — validation is server-side.
    // For non-sheet modes, require subject+body in form.
    if (!isSheetMode && (!formData.subject||!formData.body)){
      alert('Subject and Body required!'); return;
    }
    if (isSchedule && !scheduleTime){ alert('Select schedule time'); return; }
    setShowStartChoice(false);

    let recs = uploadMode==='single'
      ? [{email: formData.single_email, website: formData.website_val}]
      : fileData;
    if (recs.length===0){ alert('Recipients empty!'); return; }
    if (uploadMode==='single' && !formData.single_email.trim()){
      alert('Target email required!'); return;
    }

    // v6: selected_sender = comma-separated list OR empty for all
    const activeSenders = selectedSenders.length > 0 ? selectedSenders : activeAccounts;
    const activeSig = accountSignatures[activeSenders[0]] || '';

    const d = new FormData();
    d.append('subject',           formData.subject      || '');
    d.append('body',              formData.body         || '');
    d.append('cc',                formData.cc           || '');
    d.append('bcc',               formData.bcc          || '');
    d.append('thread_opt',        formData.thread_opt   || 'same');
    d.append('sender_name',       formData.sender_name  || '');
    d.append('minD',              parseInt(formData.minD)  || 10);
    d.append('maxD',              parseInt(formData.maxD)  || 25);
    d.append('followup_days',     parseInt(formData.followup_days) || 2);
    d.append('followup_unit',     formData.followup_unit || 'days');
    d.append('followup_time',     formData.followup_time || '09:00');
    d.append('signature_html',    activeSig);
    d.append('recipients_json',   JSON.stringify(recs));
    // Pass as comma-separated string — backend parses this
    d.append('selected_senders',  selectedSenders.join(','));
    // Legacy single sender field (for backward compat)
    d.append('selected_sender',   activeSenders.length === 1 ? activeSenders[0] : '');
    if(isSchedule){
      d.append('schedule_time',  scheduleTime);
      d.append('campaign_name',  formData.campaign_name || 'Untitled');
    }
    if(attachment) d.append('file_attachment', attachment);

    try {
      await axios.post(`${API_BASE}/start-campaign/`, d);
      if(isSchedule){
        alert('Campaign Scheduled!'); fetchJobs(); setScheduleTime('');
      } else {
        setProgress(p=>({...p, status:'running', total:recs.length, sent:0}));
        setShowLogsPanel(true);
        setLiveLogs([`🚀 Campaign started — ${recs.length} recipient(s) queued`]);
      }
    } catch(e){
      const msg = e.response?.data?.detail || e.message || 'Failed to start campaign';
      alert('❌ Error: ' + msg);
    }
  };

  const getPreviewData = useCallback(()=>{
    let web=uploadMode==='single'?formData.website_val:(fileData[0]?.website||'Domain.com');
    return {sub:formData.subject.replace(/{website}/g,web),body:formData.body.replace(/{website}/g,web)};
  },[formData,uploadMode,fileData]);

  // v6: toggle a sender in/out of selectedSenders list
  const toggleSender = (acc) => {
    setSelectedSenders(prev =>
      prev.includes(acc) ? prev.filter(s => s !== acc) : [...prev, acc]
    );
  };
  const selectAllSenders  = () => setSelectedSenders([...activeAccounts]);
  const clearAllSenders   = () => setSelectedSenders([]);

  const saveSig = async (acc, html) => {
    try {
      const d=new FormData(); d.append('email', acc); d.append('signature', html);
      await axios.post(`${API_BASE}/save-signature/`, d);
      setAccountSignatures(prev=>({...prev,[acc]:html}));
      alert(`✅ Signature saved for ${acc}`);
    } catch(e) { alert('Error saving signature: ' + (e.response?.data?.detail || e.message)); }
  };

  const pct = progress.total>0?(progress.current_count/progress.total)*100:0;
  const templatesByCategory = React.useMemo(() =>
    Object.entries(templates).reduce((acc,[name,tpl])=>{
      const cat=tpl.category||'Custom'; if(!acc[cat]) acc[cat]=[]; acc[cat].push({name,...tpl}); return acc;
    },{}),
  [templates]);

  if (checkingAuth) return (
    <div className="theme-dark" style={{minHeight:'100vh',width:'100vw',background:'#0A0E1A',display:'flex',justifyContent:'center',alignItems:'center',position:'relative',overflow:'hidden'}}>
      <BgOrbs dark />
      <div style={{position:'relative',zIndex:1,textAlign:'center'}}>
        <div style={{width:50,height:50,border:'3px solid rgba(242,101,45,0.2)',borderTopColor:'#F2652D',borderRadius:'50%',animation:'spin 0.8s linear infinite',margin:'0 auto 16px'}}/>
        <p style={{color:'rgba(255,255,255,0.4)',fontSize:13,letterSpacing:2,fontWeight:600}}>LOADING</p>
      </div>
    </div>
  );

  if (!isAuthenticated) return <LoginScreen onLoginSuccess={()=>{fetchAccounts();setIsAuthenticated(true);}}/>;


  const theme = darkMode ? 'theme-dark' : 'theme-light';
  const lbl = (txt) => (
    <label style={{fontSize:11,fontWeight:700,color:'var(--text3)',textTransform:'uppercase',letterSpacing:1.5,display:'block',marginBottom:6}}>{txt}</label>
  );

  // 4 main sidebar tabs
  const SIDEBAR_TABS = [
    { id:'overview',  icon:'', label:'Overview'  },
    { id:'compose',   icon:'', label:'Compose'   },
    { id:'sheets',    icon:'', label:'Sheets'    },
    { id:'sender',    icon:'', label:'Sender'    },
    { id:'followup',  icon:'', label:'Follow-up' },
  ];

  return (
    <div className={theme} style={{height:'100vh',width:'100vw',background:'var(--bg)',fontFamily:'DM Sans,sans-serif',position:'relative',overflow:'hidden',display:'flex',flexDirection:'column'}}>
      <BgOrbs dark={darkMode}/>

      {/* ══════ HEADER ══════ */}
      <header style={{position:'relative',zIndex:10,flexShrink:0,
        background:'linear-gradient(135deg,#F2652D 0%,#C94E1E 100%)',
        boxShadow:'0 4px 24px rgba(242,101,45,0.4),inset 0 1px 0 rgba(255,255,255,0.2)'}}>
        <div className="header-inner" style={{maxWidth:1600,margin:'0 auto',padding:'11px 22px',display:'flex',alignItems:'center',gap:14,width:'100%'}}>
          <div style={{display:'flex',alignItems:'center',gap:10}}>
            <div style={{marginLeft:40}} className="pulse-dot"/>
            <span style={{fontSize:19,fontWeight:800,color:'white',letterSpacing:-0.4,}}>Mail<span style={{color:'rgba(255,255,255,0.75)'}}> Agent</span></span>
          </div>
          <div style={{marginLeft:'auto',display:'flex',gap:8,alignItems:'center'}}>
            <button onClick={()=>setShowAddAccount(true)} className="btn-3d"
              style={{background:'rgba(255,255,255,0.18)',color:'white',border:'1.5px solid rgba(255,255,255,0.35)',
                padding:'7px 15px',borderRadius:9,fontSize:12.5,fontWeight:700,boxShadow:'0 3px 0 rgba(0,0,0,0.2)',cursor:'pointer'}}>
              + Add Account
            </button>
            <button onClick={handleLogout} className="btn-3d"
              style={{background:'rgba(0,0,0,0.2)',color:'rgba(255,255,255,0.8)',border:'1px solid rgba(255,255,255,0.18)',
                padding:'7px 14px',borderRadius:9,fontSize:12.5,boxShadow:'0 3px 0 rgba(0,0,0,0.3)',cursor:'pointer'}}>
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* ══════ APP BODY: Sidebar + Content ══════ */}
      <div style={{flex:1,display:'flex',minHeight:0,position:'relative',zIndex:1}}>

        {/* ── SIDEBAR ── */}
        <aside style={{width:120,flexShrink:0,display:'flex',flexDirection:'column',
          borderRight:'1px solid var(--border)',
          background:'var(--surface)',backdropFilter:'blur(20px)',
          padding:'10px 10px',gap:5,
          margin:'20px 5px 15px 75px',
          borderRadius:10}}>

          {SIDEBAR_TABS.map(t=>(
            <button key={t.id} onClick={()=>setActiveView(t.id)}
              style={{display:'flex',flexDirection:'column',alignItems:'center',gap:5,
                padding:'15px 8px',borderRadius:8,cursor:'pointer',border:'none',
                fontFamily:'inherit',fontSize:12,fontWeight:700,
                transition:'all 0.14s ease',
                background: activeView===t.id
                  ? 'linear-gradient(145deg,#F2652D,#D44E1A)'
                  : 'transparent',
                color: activeView===t.id ? 'white' : 'var(--text3)',
                boxShadow: activeView===t.id
                  ? '0 3px 0 #8A2D0C,0 6px 18px rgba(242,101,45,0.35),inset 0 1px 0 rgba(255,255,255,0.22)'
                  : 'none',
                transform: activeView===t.id ? 'translateY(-1px)' : 'none',
              }}>
              <span style={{fontSize:20}}>{t.icon}</span>
              {t.label}
            </button>
          ))}

          {/* Spacer */}
          <div style={{flex:1}}/>

          {/* Dark Mode Toggle at bottom */}
          <div style={{padding:'10px 4px',borderTop:'1px solid var(--border)',marginTop:8}}>
            {/* <div style={{fontSize:10,color:'var(--text3)',fontWeight:700,textTransform:'uppercase',letterSpacing:1,textAlign:'center',marginBottom:8}}>Theme</div> */}
            <div onClick={()=>setDarkMode(d=>!d)}
              style={{display:'flex',alignItems:'center',justifyContent:'center',gap:8,cursor:'pointer',
                padding:'8px',borderRadius:10,background:'var(--surface2)',border:'1px solid var(--border2)'}}>
              <span style={{fontSize:16}}>{darkMode?'🌙':'☀️'}</span>
              <span style={{fontSize:11,fontWeight:700,color:'var(--text2)'}}>{darkMode?'Dark':'Light'}</span>
            </div>
          </div>
        </aside>

        {/* ══════ MAIN CONTENT ══════ */}
        <main style={{flex:1,minHeight:0,overflow:'hidden',display:'flex',flexDirection:'column'}}>

          {/* ── OVERVIEW TAB ── */}
          {activeView==='overview' && (
            <div style={{flex:1,overflowY:'auto',padding:'20px'}}>
              <Dashboard
                onRefresh={()=>setActiveView('compose')}
                onOpenSignature={(email)=>{setSelectedSigAccount(email);setActiveView('sender');}}
              />
            </div>
          )}

          {/* ── COMPOSE TAB ── */}
          {activeView==='compose' && (
            <div style={{flex:1,display:'flex',gap:16,padding:'16px',minHeight:0,overflow:'hidden'}}>

              {/* Left: MESSAGE */}
              <div style={{flex:'0.8',display:'flex',flexDirection:'column',gap:14,overflow:'hidden',minWidth:0}}>
                <div className="glass" style={{borderRadius:10,padding:'22px',flex:1,display:'flex',flexDirection:'column',boxShadow:'var(--card-shadow)',overflow:'hidden'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:14,flexWrap:'wrap',gap:8}}>
                    <div className="sec-title" style={{marginBottom:0}}><div className="sec-title-dot"/>MESSAGE</div>
                    <div style={{display:'flex',gap:12,alignItems:'center'}}>
                      {[['editor','Editor'],['html','HTML']].map(([m,l])=>(
                        <button key={m} onClick={()=>setFormData({...formData,editorMode:m})}
                          className={`tab-btn${formData.editorMode===m?' active':''}`} style={{padding:'7px 13px',fontSize:13,borderRadius:5}}>{l}</button>
                      ))}
                      <button onClick={()=>setShowTemplateManager(true)}
                        className={`tab-btn${formData.editorMode==='template'?' active':''}`} style={{padding:'7px 13px',fontSize:12,borderRadius:5}}>
                        Templates{Object.keys(templates).length>0?``:''}
                      </button>
                      <button onClick={()=>setShowSaveTpl(true)} className="btn-3d btn-green" style={{padding:'7px 12px',borderRadius:5,fontSize:12,marginLeft:2}}>💾 Save</button>
                    </div>
                  </div>
                  <input className="g-input" placeholder="Default Subject Line  (use {website} as variable)"
                    value={formData.subject} onChange={e=>setFormData({...formData,subject:e.target.value})} style={{marginBottom:12}}/>
                  <div style={{flex:1,border:'1.5px solid var(--border2)',borderRadius:12,overflow:'hidden',marginBottom:12,background:'var(--input-bg)',backdropFilter:'blur(10px)'}}>
                    {formData.editorMode==='editor' && (
                      <div className="quill-wrap" style={{height:'100%',display:'flex',flexDirection:'column'}}>
                        <ReactQuill theme="snow" value={formData.body} onChange={v=>setFormData({...formData,body:v})}
                          modules={QUILL_MODULES} formats={QUILL_FORMATS} style={{flex:1}}/>
                      </div>
                    )}
                    {formData.editorMode==='html' && (
                      <textarea className="sig-code" value={formData.body} onChange={e=>setFormData({...formData,body:e.target.value})}
                        placeholder="<p>Write your HTML email here...</p>"
                        style={{minHeight:510,width:'100%',background:'transparent',color:'var(--text)',border:'none',borderRadius:12,fontFamily:'monospace'}}/>
                    )}
                  </div>
                  <div style={{display:'flex',gap:8,alignItems:'stretch'}}>
                    <label className="dropzone" style={{flex:1,padding:'10px 14px',display:'flex',alignItems:'center',gap:8,textAlign:'left',minWidth:0}}>
                      <span style={{fontSize:16,flexShrink:0}}>📎</span>
                      <span style={{fontWeight:600,fontSize:12.5,color:'var(--text2)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                        {attachment ? attachment.name.slice(0,22)+(attachment.name.length>22?'…':'') : 'Attach File'}
                      </span>
                      {attachment && <span onClick={e=>{e.preventDefault();setAttachment(null);}} style={{marginLeft:'auto',color:'#F87171',fontSize:17,cursor:'pointer',lineHeight:1,flexShrink:0}}>×</span>}
                      <input type="file" style={{display:'none'}} onChange={e=>setAttachment(e.target.files[0])}/>
                    </label>
                    <button onClick={()=>setShowEmailPreview(true)} className="btn-3d btn-blue" style={{padding:'10px 16px',borderRadius:11,fontSize:12.5,whiteSpace:'nowrap',flexShrink:0}}>👁 Preview</button>
                  </div>
                </div>
              </div>

              {/* Right: RECIPIENTS + CONFIG + LOGS + LAUNCH */}
              <div style={{flex:1,display:'flex',flexDirection:'column',gap:12,overflowY:'auto',minWidth:0,maxWidth:400,margin: '1px 55px 0px 10px'}}>

                {/* RECIPIENTS */}
                <div className="glass" style={{borderRadius:18,padding:'16px',boxShadow:'var(--card-shadow)'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
                    <div className="sec-title" style={{marginBottom:0}}><div className="sec-title-dot"/>RECIPIENTS</div>
                    {fileData.length>0 && (
                      <button onClick={()=>setShowRecipientsModal(true)} className="btn-3d btn-ghost" style={{padding:'5px 12px',borderRadius:8,fontSize:11.5}}>👁 View {fileData.length}</button>
                    )}
                  </div>
                  <div style={{display:'flex',gap:7,marginBottom:12}}>
                    {[['single','Single'],['bulk','Bulk'],['sheet','📊 Sheet']].map(([m,l])=>(
                      <div key={m} className={`rec-tab${uploadMode===m?' active':''}`} onClick={()=>setUploadMode(m)}>{l}</div>
                    ))}
                  </div>
                  {uploadMode==='single' && (
                    <div style={{display:'flex',flexDirection:'column',gap:10}}>
                      <input className="g-input" placeholder="Target Email" value={formData.single_email} onChange={e=>setFormData({...formData,single_email:e.target.value})}/>
                      <input className="g-input" placeholder="Website Name {website}" value={formData.website_val} onChange={e=>setFormData({...formData,website_val:e.target.value})}/>
                    </div>
                  )}
                  {uploadMode==='bulk' && (
                    <>
                      <input type="file" id="f-up" style={{display:'none'}} onChange={async e=>{
                        const fd=new FormData(); fd.append('file',e.target.files[0]);
                        const res=await axios.post(`${API_BASE}/preview-contacts/`,fd);
                        setFileData(res.data.preview_data);
                      }}/>
                      <label htmlFor="f-up" className="dropzone">
                        <span style={{fontSize:28,display:'block',marginBottom:6}}>📂</span>
                        Upload CSV / Excel
                        {fileData.length>0 && <span style={{display:'block',marginTop:5,color:'#34D399',fontSize:12,fontWeight:700}}>✓ {fileData.length} contacts loaded</span>}
                      </label>
                    </>
                  )}
                  {uploadMode==='sheet' && (
                    <div style={{display:'flex',flexDirection:'column',gap:10}}>
                      {serviceAccountEmail ? (
                        <div style={{background:'rgba(16,185,129,0.08)',border:'1px solid rgba(16,185,129,0.2)',borderRadius:10,padding:'10px 13px',display:'flex',gap:10,alignItems:'flex-start'}}>
                          <div style={{width:8,height:8,borderRadius:'50%',background:'#10B981',flexShrink:0,marginTop:4}}/>
                          <div>
                            <div style={{fontSize:10,color:'var(--text3)',marginBottom:3,fontWeight:700,textTransform:'uppercase',letterSpacing:1}}>Share Sheet as Editor:</div>
                            <div style={{fontSize:11.5,color:'#34D399',wordBreak:'break-all'}}>{serviceAccountEmail}</div>
                          </div>
                        </div>
                      ) : (
                        <div style={{background:'rgba(239,68,68,0.08)',border:'1px solid rgba(239,68,68,0.2)',borderRadius:10,padding:'10px 13px',fontSize:12,color:'#F87171'}}>⚠️ service_account.json not found</div>
                      )}
                      <input className="g-input" placeholder="Google Sheets URL or Sheet ID" value={sheetUrl} onChange={e=>setSheetUrl(e.target.value)}/>
                      <input className="g-input" placeholder="Sheet tab name (e.g. Sheet1, hir)"
                        value={sheetName} onChange={e=>setSheetName(e.target.value)}/>
                      <div style={{display:'flex',gap:8}}>
                        <button onClick={fetchSheet} disabled={sheetStatus==='loading'} className="btn-3d btn-blue" style={{flex:1,padding:'10px',borderRadius:10,fontSize:12.5}}>
                          {sheetStatus==='loading'?<span style={{display:'flex',alignItems:'center',justifyContent:'center',gap:6}}><span className="spin-ring"/>Loading...</span>:'📥 Fetch Data'}
                        </button>
                        <button onClick={handleScanReplies} disabled={scanStatus==='scanning'} className="btn-3d btn-green" style={{flex:1,padding:'10px',borderRadius:10,fontSize:12.5}}>
                          {scanStatus==='scanning'?<span style={{display:'flex',alignItems:'center',justifyContent:'center',gap:6}}><span className="spin-ring" style={{borderTopColor:'white'}}/>Scanning...</span>:'🔍 Scan Replies'}
                        </button>
                      </div>
                      {sheetMsg && <div style={{fontSize:12.5,fontWeight:600,padding:'8px 12px',borderRadius:9,
                        background:sheetStatus==='error'?'rgba(239,68,68,0.1)':'rgba(16,185,129,0.1)',
                        color:sheetStatus==='error'?'#F87171':'#34D399',
                        border:`1px solid ${sheetStatus==='error'?'rgba(239,68,68,0.2)':'rgba(16,185,129,0.2)'}`}}>{sheetMsg}</div>}
                    </div>
                  )}
                </div>

                {/* CONFIG */}
                <div className="glass" style={{borderRadius:18,padding:'16px',boxShadow:'var(--card-shadow)'}}>
                  <div className="sec-title" style={{marginBottom:12}}><div className="sec-title-dot"/>CONFIG</div>
                  <div style={{display:'flex',flexDirection:'column',gap:10}}>
                    <input className="g-input" placeholder="Display Name (e.g. Link Publishers)" value={formData.sender_name} onChange={e=>setFormData({...formData,sender_name:e.target.value})}/>
                    <div style={{display:'flex',gap:8}}>
                      <input className="g-input" placeholder="CC" value={formData.cc} onChange={e=>setFormData({...formData,cc:e.target.value})} style={{flex:1}}/>
                      <input className="g-input" placeholder="BCC" value={formData.bcc} onChange={e=>setFormData({...formData,bcc:e.target.value})} style={{flex:1}}/>
                    </div>
                    <div style={{display:'flex',gap:8,alignItems:'center',padding:'10px 12px',background:'var(--surface2)',borderRadius:10,border:'1px solid var(--border2)'}}>
                      <span style={{fontSize:12,color:'var(--text3)',fontWeight:600,whiteSpace:'nowrap'}}>⏱ Delay (sec):</span>
                      <input type="number" className="g-input" value={formData.minD} onChange={e=>setFormData({...formData,minD:e.target.value})} style={{width:64,textAlign:'center',padding:'7px 6px',flex:'none'}}/>
                      <span style={{color:'var(--text3)',fontSize:13}}>–</span>
                      <input type="number" className="g-input" value={formData.maxD} onChange={e=>setFormData({...formData,maxD:e.target.value})} style={{width:64,textAlign:'center',padding:'7px 6px',flex:'none'}}/>
                      <select className="g-select" value={formData.thread_opt} onChange={e=>setFormData({...formData,thread_opt:e.target.value})} style={{flex:1,fontSize:12}}>
                        <option value="same">🔗 Same Thread</option>
                        <option value="new">🆕 New Thread</option>
                      </select>
                    </div>
                    <div style={{background:'var(--surface2)',borderRadius:10,border:'1px solid var(--border2)',padding:'10px 12px'}}>
                      <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:formData.followup_unit==='days'?8:0}}>
                        <span style={{fontSize:12,color:'var(--text3)',fontWeight:600,whiteSpace:'nowrap'}}>📅 Follow-up after:</span>
                        <input type="number" min="1" max="9999" className="g-input" value={formData.followup_days}
                          onChange={e=>setFormData({...formData,followup_days:e.target.value})}
                          style={{width:64,textAlign:'center',padding:'7px 6px',flex:'none'}}/>
                        <select className="g-select" value={formData.followup_unit}
                          onChange={e=>setFormData({...formData,followup_unit:e.target.value})} style={{flex:1,fontSize:12}}>
                          <option value="days">Days</option>
                          <option value="minutes">Minutes (test)</option>
                        </select>
                      </div>
                      {formData.followup_unit==='days' && (
                        <div style={{display:'flex',alignItems:'center',gap:8}}>
                          <span style={{fontSize:12,color:'var(--text3)',fontWeight:600,whiteSpace:'nowrap'}}>🕐 At time:</span>
                          <input type="time" className="g-input" value={formData.followup_time}
                            onChange={e=>setFormData({...formData,followup_time:e.target.value})}
                            style={{flex:1,padding:'7px 10px'}}/>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* LIVE LOGS */}
                <div className="glass" style={{borderRadius:18,padding:'14px 16px',boxShadow:'var(--card-shadow)'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}>
                    <div className="sec-title" style={{marginBottom:0}}><div className="sec-title-dot"/>LIVE LOGS</div>
                    {progress.status==='running' && <div style={{display:'flex',alignItems:'center',gap:6}}>
                      <div className="pulse-dot-orange" style={{width:7,height:7}}/>
                      <span style={{fontSize:11,color:'var(--orange)',fontWeight:700}}>RUNNING</span>
                    </div>}
                  </div>
                  {progress.status==='running' && (
                    <div style={{marginBottom:8}}>
                      <div style={{display:'flex',justifyContent:'space-between',marginBottom:4}}>
                        <span style={{fontSize:11,color:'var(--text3)'}}>{progress.current_email}</span>
                        <span style={{fontSize:11,color:'var(--orange)',fontWeight:700}}>{progress.current_count}/{progress.total}</span>
                      </div>
                      <div className="prog-bar"><div className="prog-fill" style={{width:`${pct}%`}}/></div>
                    </div>
                  )}
                  <div style={{minHeight:72,maxHeight:120,overflowY:'auto',background:'var(--surface2)',borderRadius:10,padding:'8px 10px',border:'1px solid var(--border)'}}>
                    {liveLogs.length===0
                      ? <span style={{color:'var(--text3)',fontSize:12}}>Logs will appear here when campaign runs...</span>
                      : liveLogs.map((l,i)=>(
                          <div key={i} className="log-line" style={{fontSize:11.5,color:l.includes('✓')?'#34D399':l.includes('✗')||l.includes('❌')?'#F87171':'var(--text2)',marginBottom:3,fontFamily:'monospace'}}>{l}</div>
                        ))
                    }
                  </div>
                </div>

                {/* LAUNCH CAMPAIGN BUTTON */}
                <div style={{display:'flex',gap:8}}>
                  <button onClick={()=>setShowStartChoice(true)} disabled={progress.status==='running'}
                    className="btn-3d btn-orange" style={{flex:2,padding:'14px',borderRadius:13,fontSize:15,fontWeight:800}}>
                    {progress.status==='running'
                      ? <span style={{display:'flex',alignItems:'center',justifyContent:'center',gap:8}}><span className="spin-ring"/>Sending...</span>
                      : '🚀 Launch Campaign'}
                  </button>
                  <button onClick={()=>{fetchJobs();setShowJobsModal(true);}} className="btn-3d btn-blue"
                    style={{flex:1,padding:'14px',borderRadius:13,fontSize:13}}>
                    📋 Jobs {scheduledJobs.length>0?`(${scheduledJobs.length})`:''}
                  </button>
                </div>

                {progress.status==='running' && (
                  <button onClick={()=>axios.get(`${API_BASE}/stop-campaign/`).then(()=>setProgress(p=>({...p,status:'stopped'})))}
                    className="btn-3d btn-red" style={{width:'100%',padding:'10px',borderRadius:11,fontSize:13}}>
                    ⏹ Stop Campaign
                  </button>
                )}
                {progress.status==='completed' && (
                  <button onClick={()=>{setShowSuccessPopup(true);}} className="btn-3d btn-green" style={{width:'100%',padding:'10px',borderRadius:11,fontSize:13}}>
                    ✅ Campaign Complete — View Results
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ── SHEETS TAB ── */}
          {activeView==='sheets' && (
            <div style={{flex:1,overflowY:'auto',padding:'20px'}}>
              <SheetsTab />
            </div>
          )}

          {/* ── SENDER TAB ── */}
          {activeView==='sender' && (
            <div style={{flex:1,overflowY:'auto',padding:'20px'}}>
              <SenderProfiles onOpenSignature={(email)=>{setSelectedSigAccount(email);setShowSigModal(true);}}/>
            </div>
          )}

          {/* ── FOLLOW-UP TAB ── */}
          {activeView==='followup' && (
            <div style={{flex:1,overflowY:'auto',padding:'20px'}}>
              <FollowUpTab />
            </div>
          )}

        </main>
      </div>

      {/* ══════ LAUNCH CAMPAIGN MODAL (Sender Select) ══════ */}
      {showStartChoice && (
        <Modal onClose={()=>setShowStartChoice(false)} title="Launch Campaign" icon="🚀" width="500px">
          <div style={{display:'flex',flexDirection:'column',gap:16}}>
            {/* Sender Selection */}
            <div>
              <div style={{fontSize:12,fontWeight:700,color:'var(--text3)',textTransform:'uppercase',letterSpacing:1,marginBottom:10}}>
                Select Sender Accounts
              </div>
              {/* Select All / None */}
              <div style={{display:'flex',gap:6,marginBottom:10}}>
                <button onClick={selectAllSenders} style={{padding:'4px 12px',borderRadius:7,fontSize:11.5,fontWeight:700,cursor:'pointer',
                  background:'rgba(16,185,129,0.12)',color:'#34D399',border:'1px solid rgba(16,185,129,0.25)'}}>All</button>
                <button onClick={clearAllSenders} style={{padding:'4px 12px',borderRadius:7,fontSize:11.5,fontWeight:700,cursor:'pointer',
                  background:'rgba(239,68,68,0.1)',color:'#F87171',border:'1px solid rgba(239,68,68,0.2)'}}>None</button>
                <span style={{marginLeft:'auto',fontSize:12,color:'var(--text3)'}}>
                  {selectedSenders.length===0?`All ${activeAccounts.length} will rotate`:
                   selectedSenders.length===1?`Only ${selectedSenders[0].split('@')[0]} will send`:
                   `${selectedSenders.length} accounts will rotate`}
                </span>
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:6,maxHeight:240,overflowY:'auto'}}>
                {activeAccounts.map(acc=>{
                  const checked = selectedSenders.length===0 || selectedSenders.includes(acc);
                  const hasSig = !!accountSignatures[acc];
                  return (
                    <div key={acc} onClick={()=>toggleSender(acc)}
                      style={{display:'flex',alignItems:'center',gap:10,padding:'10px 14px',borderRadius:10,cursor:'pointer',
                        border:`1.5px solid ${checked?'rgba(242,101,45,0.4)':'var(--border2)'}`,
                        background:checked?'rgba(242,101,45,0.06)':'var(--surface)',transition:'all 0.13s'}}>
                      <div style={{width:18,height:18,borderRadius:5,border:`2px solid ${checked?'#F2652D':'rgba(255,255,255,0.3)'}`,
                        background:checked?'#F2652D':'transparent',
                        display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                        {checked && <span style={{color:'white',fontSize:11,fontWeight:900}}>✓</span>}
                      </div>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:13,fontWeight:600,color:'var(--text)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{acc}</div>
                      </div>
                      {hasSig
                        ? <span style={{fontSize:10,padding:'2px 7px',borderRadius:5,background:'rgba(96,165,250,0.1)',color:'#60A5FA',fontWeight:700}}>✍️ SIG</span>
                        : <span style={{fontSize:10,padding:'2px 7px',borderRadius:5,background:'rgba(107,114,128,0.1)',color:'#9CA3AF',fontWeight:600}}>No Sig</span>}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Send Now / Schedule */}
            <div style={{display:'flex',gap:10,borderTop:'1px solid var(--border)',paddingTop:14}}>
              <button onClick={()=>handleAction(false)} className="btn-3d btn-orange" style={{flex:2,padding:'13px',borderRadius:11,fontSize:14,fontWeight:800}}>
                🚀 Send Now
              </button>
              <div style={{flex:1,display:'flex',flexDirection:'column',gap:6}}>
                <input type="datetime-local" className="g-input"
                  value={scheduleTime} onChange={e=>setScheduleTime(e.target.value)}
                  style={{padding:'9px 10px',fontSize:12}}/>
                <button onClick={()=>handleAction(true)} disabled={!scheduleTime} className="btn-3d btn-blue"
                  style={{padding:'9px',borderRadius:9,fontSize:12,fontWeight:700}}>
                  📅 Schedule
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* ══════ MODALS (same as before) ══════ */}
      {showSigModal && activeAccounts.length>0 && (
        <SignatureModal accounts={activeAccounts} accountSignatures={accountSignatures} onSave={saveSig} onClose={()=>setShowSigModal(false)}/>
      )}

      {showAddAccount && (
        <Modal onClose={()=>setShowAddAccount(false)} title="Add Gmail Account" icon="📧">
          <AddAccountForm onDone={()=>{setShowAddAccount(false);fetchAccounts();setIsAuthenticated(true);}}/>
        </Modal>
      )}

      {showTemplateManager && (
        <Modal onClose={()=>setShowTemplateManager(false)} title="Templates" icon="📋" width="600px">
          {Object.keys(templates).length===0 ? (
            <div style={{textAlign:'center',padding:'30px 0'}}>
              <div style={{fontSize:40,marginBottom:10}}>📋</div>
              <p style={{color:'var(--text3)'}}>No templates saved yet</p>
            </div>
          ) : (
            <>
              {Object.entries(Object.entries(templates).reduce((acc,[name,tpl])=>{
                const cat=tpl.category||'Custom'; if(!acc[cat]) acc[cat]=[]; acc[cat].push({name,...tpl}); return acc;
              },{})).map(([cat,tpls])=>(
                <div key={cat} style={{marginBottom:20}}>
                  <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:12}}>
                    <div style={{height:1,flex:1,background:'var(--border2)'}}/>
                    <span style={{fontSize:10,fontWeight:800,color:'var(--text3)',textTransform:'uppercase',letterSpacing:2,flexShrink:0}}>{cat}</span>
                    <div style={{height:1,flex:1,background:'var(--border2)'}}/>
                  </div>
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
                    {tpls.map(tpl=>(
                      <div key={tpl.name}
                        onClick={()=>{ setFormData(prev=>({...prev,subject:templates[tpl.name]?.subject||prev.subject,body:templates[tpl.name]?.body||prev.body,editorMode:'editor'})); setShowTemplateManager(false); }}
                        style={{padding:'14px',borderRadius:12,cursor:'pointer',border:'1.5px solid var(--border2)',background:'var(--surface)',transition:'all 0.14s ease',position:'relative'}}
                        onMouseEnter={e=>{e.currentTarget.style.borderColor='rgba(242,101,45,0.5)';e.currentTarget.style.transform='translateY(-2px)';}}
                        onMouseLeave={e=>{e.currentTarget.style.borderColor='var(--border2)';e.currentTarget.style.transform='none';}}>
                        <button onClick={e=>{e.stopPropagation();(async()=>{if(!window.confirm(`Delete "${tpl.name}"?`))return;await axios.get(`${API_BASE}/delete-template/${tpl.name}`);fetchTemplates();})();}}
                          style={{position:'absolute',top:8,right:8,background:'rgba(239,68,68,0.1)',border:'1px solid rgba(239,68,68,0.2)',color:'#F87171',borderRadius:6,padding:'2px 7px',cursor:'pointer',fontSize:11}}>✕</button>
                        <div style={{width:36,height:36,borderRadius:10,marginBottom:10,background:'linear-gradient(135deg,rgba(242,101,45,0.15),rgba(242,101,45,0.05))',border:'1px solid rgba(242,101,45,0.2)',display:'flex',alignItems:'center',justifyContent:'center'}}><span style={{fontSize:18}}>✉️</span></div>
                        <div style={{fontWeight:700,fontSize:13,color:'var(--text)',marginBottom:5,paddingRight:20,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{tpl.name}</div>
                        <div style={{fontSize:11.5,color:'var(--text3)',overflow:'hidden',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',lineHeight:1.5}}>{tpl.subject||'(No subject)'}</div>
                        <div style={{marginTop:10,fontSize:11,color:'var(--orange)',fontWeight:700}}>Load template →</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <button onClick={()=>{setShowTemplateManager(false);setShowSaveTpl(true);}} className="btn-3d btn-ghost" style={{width:'100%',padding:'11px',borderRadius:10,fontSize:13,marginTop:6}}>+ Save New Template</button>
            </>
          )}
        </Modal>
      )}

      {showSaveTpl && (
        <Modal onClose={()=>setShowSaveTpl(false)} title="Save Template" icon="💾" width="400px">
          <input className="g-input" placeholder="Template name" value={newTplName} onChange={e=>setNewTplName(e.target.value)} style={{marginBottom:12}}/>
          <select className="g-select" value={newTplCategory} onChange={e=>setNewTplCategory(e.target.value)} style={{marginBottom:16}}>
            {TEMPLATE_CATEGORIES.map(c=><option key={c} value={c}>{c}</option>)}
          </select>
          <button onClick={async()=>{
            if(!newTplName.trim()){alert('Enter template name');return;}
            const d=new FormData();d.append('name',newTplName.trim());d.append('subject',formData.subject);d.append('body',formData.body);d.append('category',newTplCategory);
            await axios.post(`${API_BASE}/save-template/`,d);fetchTemplates();setNewTplName('');setShowSaveTpl(false);
          }} className="btn-3d btn-orange" style={{width:'100%',padding:'12px',borderRadius:10,fontSize:13}}>Save Template</button>
        </Modal>
      )}

      {showRecipientsModal && (
        <Modal onClose={()=>setShowRecipientsModal(false)} title={`Recipients (${fileData.length})`} icon="👥" width="700px">
          {fileData.some(r=>r.data_label) && (
            <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:14,padding:'10px 12px',background:'var(--surface2)',borderRadius:10,border:'1px solid var(--border2)'}}>
              <span style={{fontSize:11,color:'var(--text3)',fontWeight:700,textTransform:'uppercase',letterSpacing:1,marginRight:4}}>DATA Labels:</span>
              {[...new Set(fileData.map(r=>r.data_label).filter(Boolean))].map(lbl=>(
                <span key={lbl} style={{padding:'2px 10px',borderRadius:20,fontSize:11,fontWeight:700,background:'rgba(242,101,45,0.12)',color:'var(--orange)',border:'1px solid rgba(242,101,45,0.25)'}}>{lbl} ({fileData.filter(r=>r.data_label===lbl).length})</span>
              ))}
            </div>
          )}
          <div style={{overflowX:'auto'}}>
            <table className="data-tbl">
              <thead><tr>{['DATA','Email','Website','Status','Next Mail','Bodies Ready'].map(h=><th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {fileData.slice(0,100).map((row,i)=>{
                  const nextMail={'':'Approach','Approached':'FU1','Follow-up 1':'FU2','Follow-up 2':'FU3','Follow-up 3':'FU4','Follow-up 4':'Close','Replied':'Skip','No Replies':'Skip'}[row.status||'']||'—';
                  const isSkip=['Replied','No Replies'].includes(row.status);
                  return (
                    <tr key={i} style={{opacity:isSkip?0.45:1}}>
                      <td>{row.data_label?<span style={{padding:'1px 7px',borderRadius:5,fontSize:10,fontWeight:700,background:'rgba(242,101,45,0.1)',color:'var(--orange)'}}>{row.data_label}</span>:'—'}</td>
                      <td style={{color:'var(--text)',fontWeight:500}}>{row.email}</td>
                      <td>{row.website||'—'}</td>
                      <td><span style={statusBadge(row.status)}>{row.status||'New'}</span></td>
                      <td><span style={{fontSize:11,fontWeight:700,color:isSkip?'var(--text3)':'#60A5FA'}}>{isSkip?'⛔':''} {nextMail}</span></td>
                      <td style={{fontSize:11}}>{[row.has_approach&&'Approach',row.has_fu1&&'FU1',row.has_fu2&&'FU2',row.has_fu3&&'FU3',row.has_fu4&&'FU4'].filter(Boolean).map((b,j)=>(
                        <span key={j} style={{marginRight:3,padding:'1px 5px',borderRadius:4,fontSize:10,background:'rgba(16,185,129,0.12)',color:'#34D399'}}>{b}</span>
                      ))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {showEmailPreview && (
        <Modal onClose={()=>setShowEmailPreview(false)} title="Email Preview" icon="👁" width="700px">
          {(()=>{const {sub,body}=getPreviewData(); return(
            <>
              <div style={{background:'var(--surface2)',borderRadius:10,padding:'12px 16px',border:'1px solid var(--border2)',marginBottom:14}}>
                <span style={{fontSize:11,color:'var(--text3)',fontWeight:700,textTransform:'uppercase',letterSpacing:1}}>Subject: </span>
                <span style={{fontSize:14,fontWeight:700,color:'var(--text)'}}>{sub||'(no subject)'}</span>
              </div>
              <div style={{background:'white',borderRadius:12,padding:'20px',border:'1px solid var(--border2)',color:'#222',minHeight:200}}
                dangerouslySetInnerHTML={{__html:body||'<p style="color:#999">(no body)</p>'}}/>
            </>
          );})()}
        </Modal>
      )}

      {showJobsModal && (
        <Modal onClose={()=>setShowJobsModal(false)} title="Scheduled Jobs" icon="📋" width="560px">
          {scheduledJobs.length===0 ? (
            <div style={{textAlign:'center',padding:40,color:'var(--text3)'}}>
              <div style={{fontSize:40,marginBottom:10}}>📭</div>
              <p style={{fontSize:14}}>No scheduled jobs</p>
            </div>
          ) : scheduledJobs.map((job,i)=>(
            <div key={job.id||i} className="job-item">
              <div>
                <div style={{fontWeight:700,fontSize:13,color:'var(--text)',marginBottom:3}}>{job.campaign_name||job.email||'Campaign'}</div>
                <div style={{fontSize:11.5,color:'var(--text3)'}}>{job.scheduled_at||job.time} · {job.next_status||''}</div>
              </div>
              {job.job_type!=='auto' && job.log_file && (
                <button onClick={()=>{ window.location.href=`${API_BASE}/download-scheduled-log/${job.id}`; setTimeout(()=>axios.get(`${API_BASE}/clear-job/${job.id}`).then(fetchJobs),2000); }}
                  className="btn-3d btn-amber" style={{padding:'6px 13px',borderRadius:8,fontSize:12}}>↓ Log</button>
              )}
              {job.job_type==='auto' && job.status==='pending' && (
                <button onClick={()=>axios.post(`${API_BASE}/cancel-followup-job/${job.id}`).then(fetchJobs)}
                  style={{padding:'5px 11px',borderRadius:7,fontSize:11,fontWeight:700,cursor:'pointer',background:'rgba(239,68,68,0.1)',color:'#F87171',border:'1px solid rgba(239,68,68,0.25)'}}>Cancel</button>
              )}
            </div>
          ))}
        </Modal>
      )}

      {showScanPopup && scanResult && (
        <Modal onClose={()=>{setShowScanPopup(false);setScanStatus('idle');}} title="Scan Results" icon="🔍" accent="linear-gradient(135deg,#10B981,#059669)">
          {scanResult.new_replies>0 ? (
            <>
              <div style={{background:'rgba(16,185,129,0.1)',border:'1px solid rgba(16,185,129,0.25)',borderRadius:14,padding:'18px',display:'flex',alignItems:'center',gap:16,marginBottom:18}}>
                <div style={{width:60,height:60,borderRadius:'50%',background:'rgba(16,185,129,0.15)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,border:'2px solid rgba(16,185,129,0.3)'}}>
                  <span style={{fontWeight:800,fontSize:22,color:'#34D399'}}>{scanResult.new_replies}</span>
                </div>
                <div>
                  <div style={{color:'#34D399',fontWeight:800,fontSize:15,marginBottom:3}}>New Replies Found!</div>
                  <div style={{color:'var(--text3)',fontSize:12}}>Sheet updated with "Replied" status ✓</div>
                </div>
              </div>
              <table className="data-tbl">
                <thead><tr><th>Email</th><th>Website</th><th>Status</th></tr></thead>
                <tbody>{(scanResult.reply_details||[]).map((d,i)=>(
                  <tr key={i}><td>{d.email}</td><td>{d.website||'—'}</td><td><span style={statusBadge('Replied')}>Replied</span></td></tr>
                ))}</tbody>
              </table>
            </>
          ) : (
            <div style={{textAlign:'center',padding:40}}>
              <div style={{fontSize:44,marginBottom:10}}>📭</div>
              <p style={{color:'var(--text2)',fontSize:14,fontWeight:500}}>{scanResult.message||'No new replies found'}</p>
            </div>
          )}
          <button onClick={()=>{setShowScanPopup(false);setScanStatus('idle');}} className="btn-3d btn-green" style={{width:'100%',padding:'12px',borderRadius:11,fontSize:13,marginTop:16}}>Got it ✓</button>
        </Modal>
      )}

      {showSuccessPopup && (
        <Modal onClose={resetUI} title="Campaign Complete!" icon="🎉" accent="linear-gradient(135deg,#10B981,#059669)" width="400px">
          <div style={{textAlign:'center',padding:'20px 0'}}>
            <div style={{fontSize:60,marginBottom:12}}>🎉</div>
            <p style={{color:'var(--text)',fontSize:15,fontWeight:700,marginBottom:8}}>All emails sent!</p>
            <p style={{color:'var(--text3)',fontSize:13,marginBottom:22}}>{progress.total} emails delivered</p>
            <div style={{display:'flex',gap:10}}>
              <button onClick={downloadLogs} className="btn-3d btn-orange" style={{flex:1,padding:'12px',borderRadius:10,fontSize:13}}>↓ Download Logs</button>
              <button onClick={()=>{resetUI();setActiveView('overview');}} className="btn-3d btn-blue" style={{flex:1,padding:'12px',borderRadius:10,fontSize:13}}>📊 Dashboard</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}