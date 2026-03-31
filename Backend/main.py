"""
Mail Agent Pro — Backend v6
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
NEW SHEET FORMAT (v6):
  A = DATA              ← Free-text label (e.g. "Batch-1", "Jan-26") — user fills
  B = Website
  C = Email Address
  D = Email_Body        ← Approach mail ka body
  E = Subject           ← Ek hi subject, SARE mails mein use hoga
  F = Status            ← Auto-written by code
  G = Follow-up 1 Body  ← FU1 ka body
  H = Follow-up 2 Body  ← FU2 ka body
  I = Follow-up 3 Body  ← FU3 ka body
  J = Follow-up 4 Body  ← FU4 ka body (last follow-up)
  K = Last Sent         ← Auto-written by code
  L = Next Follow-up    ← Auto-written by code
  M = Sender ID         ← Auto-written (locked sender email)

STATUS FLOW:
  (empty) → Approached → Follow-up 1 → Follow-up 2
          → Follow-up 3 → Follow-up 4 → No Replies (thread closed)
  Replied     → SKIP (never touch again)
  No Replies  → SKIP (thread already closed)

BODY SELECTION LOGIC (v6):
  Status ""          → Send col D (Email_Body)   → new status: Approached
  Status Approached  → Send col G (FU1 Body)     → new status: Follow-up 1
  Status Follow-up 1 → Send col H (FU2 Body)     → new status: Follow-up 2
  Status Follow-up 2 → Send col I (FU3 Body)     → new status: Follow-up 3
  Status Follow-up 3 → Send col J (FU4 Body)     → new status: Follow-up 4
  Status Follow-up 4 → NO MAIL SENT, close thread → new status: No Replies

OTHER FEATURES:
  - DATA column (A): free label per row, stored in contact_status
  - Sender Lock: Approach sender locked per contact
  - Multi-Sheet: Same email + new sheet_id = fresh Approach
  - Smart Logs: CSV with Sender ID, Website, DATA label, Status, Follow-up Date
  - Thread ID stored in contact_status as backup
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"""

import os, time, random, csv, threading, json, smtplib, re, imaplib
import uuid
from email.utils import make_msgid
from email import message_from_bytes
from datetime import datetime, timedelta
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.mime.base import MIMEBase
from email import encoders
import base64
import pandas as pd
import uuid
import random
from fastapi.responses import Response
from database import (
    load_smtp_accounts, save_smtp_accounts,
    load_signatures, save_signatures,
    load_sender_profiles, save_sender_profiles,
    load_sheets_registry, save_sheets_registry,
    load_contacts, save_contacts,
    load_thread_map, save_thread_map,
    save_gmail_watch, load_gmail_watch,
    save_campaign, load_campaign,
    save_ab_test, load_ab_test,
    save_ab_assignment, load_ab_assignment,
    save_tracking_pixel, update_pixel_open,
    get_ab_results, get_db_connection,
    get_contact_by_email_and_sheet,   
    get_contact_sheet_ids             
)
from gmail_logic import GmailRotationManager
from fastapi import FastAPI, Form, UploadFile, File, HTTPException, Request as FastRequest
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
import uvicorn
from apscheduler.schedulers.background import BackgroundScheduler

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

for f in ["uploads", "credentials", "attachments", "scheduled_logs"]:
    if not os.path.exists(f): os.makedirs(f)

# ── File paths ──
THREAD_LOG           = "thread_map.json"
LOG_FILE             = "mail_logs.csv"
SCHEDULE_FILE        = "scheduled_jobs.json"
TEMPLATE_FILE        = "templates.json"
SMTP_FILE            = "smtp_accounts.json"
SIGNATURES_FILE      = "account_signatures.json"
CONTACT_STATUS_FILE  = "contact_status.json"
ACTIVE_SHEET_FILE    = "active_sheet.json"
SERVICE_ACCOUNT_FILE = "credentials/service_account.json"
# ── v7 New Files ──
SETTINGS_FILE        = "app_settings.json"          # Auto-followup toggle + config
SENDER_PROFILES_FILE = "sender_profiles.json"       # Per-sender performance data
SHEETS_REGISTRY_FILE = "sheets_registry.json"       # Multiple sheets manager

# ── Tracking Pixel Config ──
BASE_URL = os.getenv("BASE_URL", "http://localhost:8000")
PUBSUB_ENABLED = os.getenv("PUBSUB_ENABLED", "false").lower() == "true"

@app.get("/track-open/{pixel_id}")
def track_open(pixel_id: str):
    """
    Records an email open event and returns a 1x1 transparent GIF.
    """
    try:
        update_pixel_open(pixel_id)
    except Exception as e:
        print(f"[Tracking Error] {pixel_id}: {e}")

    # 1x1 transparent GIF
    pixel_data = base64.b64decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
    return Response(content=pixel_data, media_type="image/gif")

# ── Pub/Sub Config ──
GMAIL_TOPIC_NAME = os.getenv("GMAIL_TOPIC_NAME", "projects/YOUR_PROJECT/topics/YOUR_TOPIC")

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
#  SHEET COLUMN MAP (v6)
#  Index = 0-based list position when reading rows from API
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
COL = {
    "data_label":  0,   # A — free text label (Batch-1, Jan-26, etc.)
    "website":     1,   # B
    "email":       2,   # C
    "body":        3,   # D — Approach body
    "subject":     4,   # E — used for ALL mails
    "status":      5,   # F — auto
    "fu1_body":    6,   # G — Follow-up 1 body
    "fu2_body":    7,   # H — Follow-up 2 body
    "fu3_body":    8,   # I — Follow-up 3 body
    "fu4_body":    9,   # J — Follow-up 4 body
    "last_sent":   10,  # K — auto
    "next_fu":     11,  # L — auto
    "sender_id":   12,  # M — auto (locked sender)
}

# Sheet write columns for auto-fields
COL_LETTER = {
    "status":    "F",
    "last_sent": "K",
    "next_fu":   "L",
    "sender_id": "M",
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
#  STATUS CHAIN & BODY SELECTION MAP
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
STATUS_CHAIN = [
    "Approached",
    "Follow-up 1",
    "Follow-up 2",
    "Follow-up 3",
    "Follow-up 4",
    "No Replies",   # Terminal — thread closed, no more mails
]

# Maps current status → which contact_status key holds the body to send
#   key in contact_status dict    →  which col was read from sheet
STATUS_TO_BODY_KEY = {
    "":           "approach_body",   # col C
    "Approached": "fu1_body",        # col F
    "Follow-up 1":"fu2_body",        # col G
    "Follow-up 2":"fu3_body",        # col H
    "Follow-up 3":"fu4_body",        # col I
}

# Statuses that mean "never send again"
CLOSED_STATUSES = {"No Replies", "Replied"}

# Daily limit for Gmail SMTP (safety cap)
DAILY_LIMIT = 500

# Smart Log CSV columns (v6)
LOG_HEADERS = [
    "Date Sent", "Sender ID", "DATA Label", "Website", "Email",
    "Send Status", "Contact Status", "Follow-up Date"
]

progress   = {"sent": 0, "total": 0, "status": "idle", "current_count": 0, "current_email": ""}
stop_event = threading.Event()
scheduler  = BackgroundScheduler()
scheduler.start()

# ═══════════════════════════════════════════════
#  HELPERS
# ═══════════════════════════════════════════════

def load_json(path, default):
    if os.path.exists(path):
        try:
            with open(path, 'r') as f:
                return json.load(f)
        except:
            pass
    return default

def save_json(path, data):
    with open(path, 'w') as f:
        json.dump(data, f, indent=4)

# ── v7: App Settings ──────────────────────────────────
def load_app_settings() -> dict:
    return load_json(SETTINGS_FILE, {
        "auto_followup_enabled":  False,
        "check_every_min":        5,
        "reply_scan_enabled":     False,    # v8: auto reply scanner
        "reply_scan_every_hours": 2,        # v8: scan every N hours
    })

def save_app_settings(data: dict):
    save_json(SETTINGS_FILE, data)

# ── v7: Sender Profile Tracker ───────────────────────
def update_sender_profile(sender_email: str, send_status: str,
                           sheet_id: str = "", website: str = "",
                           is_hard_bounce: bool = False,
                           is_soft_bounce: bool = False,
                           is_spam: bool = False):
    """
    Called after every mail send attempt or background detection.
    Builds per-sender performance data in SQLite.
    """
    if not sender_email:
        return
    profiles = load_sender_profiles()
    today    = datetime.now().strftime('%Y-%m-%d')

    if sender_email not in profiles:
        profiles[sender_email] = {
            "email":                sender_email,
            "total_sent":           0,
            "today_sent":           0,
            "today_date":           today,
            "success_count":        0,
            "fail_count":           0,
            "hard_bounce_count":    0,
            "soft_bounce_count":    0,
            "spam_complaint_count": 0,
            "connected_sheets":     [],
            "first_activity":       today,
            "last_activity":        "",
        }

    p = profiles[sender_email]

    # Reset today counter if it's a new calendar day
    if p.get("today_date", "") != today:
        p["today_sent"] = 0
        p["today_date"] = today

    is_success = (
        "fail" not in send_status.lower()
        and "skip" not in send_status.lower()
        and "error" not in send_status.lower()
        and not is_hard_bounce and not is_soft_bounce and not is_spam
    )

    if is_success:
        p["total_sent"]   = p.get("total_sent",   0) + 1
        p["success_count"]= p.get("success_count",0) + 1
        p["today_sent"]   = p.get("today_sent",   0) + 1
    else:
        p["fail_count"]   = p.get("fail_count",   0) + 1
        if is_hard_bounce:
            p["hard_bounce_count"] = p.get("hard_bounce_count", 0) + 1
        if is_soft_bounce:
            p["soft_bounce_count"] = p.get("soft_bounce_count", 0) + 1
        if is_spam:
            p["spam_complaint_count"] = p.get("spam_complaint_count", 0) + 1

    p["last_activity"] = datetime.now().strftime('%Y-%m-%d %H:%M:%S')

    if sheet_id and sheet_id not in p.get("connected_sheets", []):
        p.setdefault("connected_sheets", []).append(sheet_id)

    profiles[sender_email] = p
    save_sender_profiles(profiles)

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
#  SHEETS REGISTRY HELPERS  (v8 — Multiple Sheets Manager)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

# (load_sheets_registry and save_sheets_registry are now imported from database)

def get_sheet_stats(sheet_id: str, sheet_name: str) -> dict:
    """
    Ek specific sheet ke contacts ka live stats SQLite se nikalo.
    Returns counts: total, approached, fu1, fu2, fu3, fu4, replied, no_replies, pending
    """
    contact_status = load_contacts()
    contacts = [
        info for info in contact_status.values()
        if info.get("sheet_id") == sheet_id
        and (not sheet_name or info.get("sheet_name") == sheet_name)
    ]

    stats = {
        "total":      len(contacts),
        "new":        sum(1 for c in contacts if c.get("status","") == ""),
        "approached": sum(1 for c in contacts if c.get("status") == "Approached"),
        "fu1":        sum(1 for c in contacts if c.get("status") == "Follow-up 1"),
        "fu2":        sum(1 for c in contacts if c.get("status") == "Follow-up 2"),
        "fu3":        sum(1 for c in contacts if c.get("status") == "Follow-up 3"),
        "fu4":        sum(1 for c in contacts if c.get("status") == "Follow-up 4"),
        "replied":    sum(1 for c in contacts if c.get("status") == "Replied"),
        "no_replies": sum(1 for c in contacts if c.get("status") == "No Replies"),
    }
    stats["pending"] = (
        stats["approached"] + stats["fu1"] + stats["fu2"] +
        stats["fu3"] + stats["fu4"]
    )
    stats["reply_rate"] = round(
        stats["replied"] / max(stats["total"] - stats["new"], 1) * 100, 1
    ) if stats["total"] > stats["new"] else 0.0
    return stats


@app.get("/get-sheets-registry/")
def get_sheets_registry_api():
    """All registered sheets + live stats for each."""
    sheets = load_sheets_registry()
    result = []
    for s in sheets:
        stats = get_sheet_stats(s["sheet_id"], s.get("tab", ""))
        result.append({**s, "stats": stats})
    return {"sheets": result, "total": len(result)}


@app.post("/add-sheet-to-registry/")
def add_sheet_to_registry(
    sheet_url:  str = Form(...),
    sheet_name: str = Form("Sheet1"),
    label:      str = Form(""),        # user-friendly name e.g. "Batch-Jan"
):
    """
    Google Sheet ko registry mein add karo + fetch kar ke contacts load karo.
    """
    try:
        sheet_id = extract_sheet_id(sheet_url)
    except Exception:
        raise HTTPException(400, detail="Invalid sheet URL")

    sheets = load_sheets_registry()

    # Check duplicate
    for s in sheets:
        if s["sheet_id"] == sheet_id and s.get("tab") == sheet_name:
            raise HTTPException(400, detail="Ye sheet already registered hai.")

    # Fetch sheet data
    try:
        svc = get_sheets_service()
        ensure_sheet_headers(sheet_id, sheet_name)
        result = svc.spreadsheets().values().get(
            spreadsheetId=sheet_id,
            range=f"{sheet_name}!A2:M10000"
        ).execute()
        rows = result.get("values", [])
    except HttpError as e:
        code = e.resp.status
        if code == 403:
            raise HTTPException(403, detail="Access denied. Sheet ko service account se Editor access do.")
        raise HTTPException(400, detail=f"Sheet fetch failed: {e}")

    # Load contacts into contact_status
    contact_status = load_contacts()
    loaded = 0
    for idx, r in enumerate(rows):
        data_label = safe_col(r, COL["data_label"])
        website    = safe_col(r, COL["website"])
        email      = safe_col(r, COL["email"]).lower()
        body       = safe_col(r, COL["body"])
        subject    = safe_col(r, COL["subject"])
        status     = safe_col(r, COL["status"])
        fu1_body   = safe_col(r, COL["fu1_body"])
        fu2_body   = safe_col(r, COL["fu2_body"])
        fu3_body   = safe_col(r, COL["fu3_body"])
        fu4_body   = safe_col(r, COL["fu4_body"])
        sheet_sender = safe_col(r, COL["sender_id"])

        if not email or "@" not in email:
            continue

        row_num = idx + 2
        if email not in contact_status:
            contact_status[email] = {
                "status": status or "",
                "last_sent": safe_col(r, COL["last_sent"]),
                "row": row_num,
                "sheet_id": sheet_id,
                "sheet_name": sheet_name,
                "website": website,
                "data_label": data_label,
                "approach_body": body,
                "subject": subject,
                "fu1_body": fu1_body,
                "fu2_body": fu2_body,
                "fu3_body": fu3_body,
                "fu4_body": fu4_body,
                "locked_sender": sheet_sender,
                "thread_id": "",
            }
        else:
            contact_status[email].update({
                "row": row_num,
                "sheet_id": sheet_id,
                "sheet_name": sheet_name,
                "website": website,
                "data_label": data_label,
                "approach_body": body,
                "subject": subject,
                "fu1_body": fu1_body,
                "fu2_body": fu2_body,
                "fu3_body": fu3_body,
                "fu4_body": fu4_body,
            })
            if sheet_sender and not contact_status[email].get("locked_sender"):
                contact_status[email]["locked_sender"] = sheet_sender
            if status:
                contact_status[email]["status"] = status
        loaded += 1

    save_contacts(contact_status)

    # Register the sheet
    now_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    sheets.append({
        "sheet_id":    sheet_id,
        "url":         sheet_url,
        "tab":         sheet_name,
        "label":       label or sheet_name,
        "added_at":    now_str,
        "last_fetched": now_str,
        "contacts_loaded": loaded,
    })
    save_sheets_registry(sheets)

    # Update active_sheet (last fetched is active)
    save_json(ACTIVE_SHEET_FILE, {
        "sheet_id": sheet_id,
        "sheet_name": sheet_name,
    })

    return {
        "status": "added",
        "sheet_id": sheet_id,
        "label": label or sheet_name,
        "contacts_loaded": loaded,
        "message": f"✅ '{label or sheet_name}' — {loaded} contacts loaded!"
    }


@app.post("/refresh-sheet/{sheet_id}/")
def refresh_sheet(sheet_id: str, tab: str = "Sheet1"):
    """Re-fetch ek sheet ka data — bodies aur status refresh karo."""
    sheets = load_sheets_registry()
    sheet_entry = next((s for s in sheets if s["sheet_id"] == sheet_id), None)
    if not sheet_entry:
        raise HTTPException(404, detail="Sheet not found in registry")

    tab = sheet_entry.get("tab", tab)
    try:
        svc = get_sheets_service()
        result = svc.spreadsheets().values().get(
            spreadsheetId=sheet_id,
            range=f"{tab}!A2:M10000"
        ).execute()
        rows = result.get("values", [])
    except HttpError as e:
        raise HTTPException(400, detail=f"Refresh failed: {e}")

    contact_status = load_contacts()
    refreshed = 0
    for idx, r in enumerate(rows):
        email = safe_col(r, COL["email"]).lower()
        if not email or "@" not in email:
            continue
        if email in contact_status:
            contact_status[email].update({
                "approach_body": safe_col(r, COL["body"]),
                "subject":       safe_col(r, COL["subject"]),
                "fu1_body":      safe_col(r, COL["fu1_body"]),
                "fu2_body":      safe_col(r, COL["fu2_body"]),
                "fu3_body":      safe_col(r, COL["fu3_body"]),
                "fu4_body":      safe_col(r, COL["fu4_body"]),
                "data_label":    safe_col(r, COL["data_label"]),
                "website":       safe_col(r, COL["website"]),
                "row":           idx + 2,
            })
            refreshed += 1

    save_contacts(contact_status)

    # Update last_fetched
    for s in sheets:
        if s["sheet_id"] == sheet_id:
            s["last_fetched"] = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            s["contacts_loaded"] = refreshed
    save_sheets_registry(sheets)

    return {"status": "refreshed", "refreshed": refreshed}


@app.delete("/remove-sheet/{sheet_id}/")
def remove_sheet_from_registry(sheet_id: str):
    """Sheet ko registry se remove karo (contacts data rahega)."""
    sheets = load_sheets_registry()
    before = len(sheets)
    sheets = [s for s in sheets if s["sheet_id"] != sheet_id]
    if len(sheets) == before:
        raise HTTPException(404, detail="Sheet not found")
    save_sheets_registry(sheets)
    return {"status": "removed"}


@app.post("/scan-replies-all-sheets/")
def scan_replies_all_sheets():
    """
    Sari registered sheets ke contacts ke liye reply scan karo.
    Auto-scanner version — no sheet URL needed.
    """
    smtp_accounts  = load_smtp_accounts()
    contact_status = load_contacts()
    thread_map     = load_thread_map()

    to_check = [
        em for em, info in contact_status.items()
        if info.get("status") not in CLOSED_STATUSES
        and info.get("status") != ""
    ]

    if not to_check:
        return {"new_replies": 0, "message": "No active contacts to check."}

    all_details = []
    for smtp_email, app_pass in smtp_accounts.items():
        found = imap_scan_replies(smtp_email, app_pass, to_check, contact_status, thread_map)
        all_details.extend(found)

    # Deduplicate
    seen_set, unique_details = set(), []
    for d in all_details:
        if d["email"] not in seen_set:
            seen_set.add(d["email"])
            unique_details.append(d)

    new_replies = [d for d in unique_details
                   if contact_status.get(d["email"], {}).get("status") != "Replied"]

    sheets = load_sheets_registry()
    active_sheet = load_json(ACTIVE_SHEET_FILE, {})

    for detail in new_replies:
        em   = detail["email"]
        info = contact_status.get(em, {})
        row           = info.get("row")
        sheet_id      = info.get("sheet_id") or active_sheet.get("sheet_id")
        sname         = info.get("sheet_name") or active_sheet.get("sheet_name", "Sheet1")
        locked_sender = info.get("locked_sender", "")

        contact_status[em]["status"] = "Replied"
        contact_status[em]["next_followup_dt"] = ""  # clear schedule

        if row and sheet_id:
            update_sheet_row(sheet_id, sname, int(row),
                             "Replied", info.get("last_sent", ""), "—",
                             sender_id=locked_sender)

    save_contacts(contact_status)
    return {
        "new_replies": len(new_replies),
        "replied_emails": [d["email"] for d in new_replies],
        "message": f"{len(new_replies)} naye replies mile!" if new_replies else "Koi nayi reply nahi mili."
    }


def next_status(current: str) -> str:
    """
    Status chain advance karo.
    Replied / No Replies = never change.
    Unknown / empty = "Approached" (first mail).
    """
    if current in CLOSED_STATUSES:
        return current
    try:
        idx = STATUS_CHAIN.index(current)
        return STATUS_CHAIN[min(idx + 1, len(STATUS_CHAIN) - 1)]
    except ValueError:
        return STATUS_CHAIN[0]   # empty / unknown → Approached

def plain_to_html(text: str) -> str:
    """Plain text ko styled HTML mein convert karo."""
    if not text:
        return text
    if any(tag in text.lower() for tag in ['<p>', '<br', '<div>', '<html>', '<span>']):
        return (
            f'<div style="font-family:Verdana,Geneva,sans-serif;'
            f'font-size:14px;line-height:1.8;color:#222;">{text}</div>'
        )
    html = text.replace('\r\n', '\n').replace('\r', '\n').replace('\n', '<br>\n')
    return (
        f'<div style="font-family:Verdana,Geneva,sans-serif;'
        f'font-size:14px;line-height:1.8;color:#222;">{html}</div>'
    )

def safe_col(row: list, idx: int, default: str = "") -> str:
    """Row list se safe value lo."""
    try:
        return str(row[idx]).strip() if len(row) > idx else default
    except:
        return default

# ═══════════════════════════════════════════════
#  SMTP ACCOUNT MANAGEMENT
# ═══════════════════════════════════════════════

@app.get("/get-smtp-accounts/")
def get_smtp_accounts():
    return {
        "accounts":   list(load_smtp_accounts().keys()),
        "signatures": load_signatures()
    }

@app.post("/save-signature/")
def save_signature(email: str = Form(...), signature: str = Form("")):
    sigs = load_signatures()
    sigs[email] = signature
    save_signatures(sigs)
    return {"status": "saved", "email": email}

@app.get("/get-signature/{email}")
def get_signature(email: str):
    return {"email": email, "signature": load_signatures().get(email, "")}

@app.post("/add-smtp-account/")
def add_smtp_account(email: str = Form(...), app_password: str = Form(...)):
    clean_pass = app_password.replace(" ", "").strip()
    try:
        with smtplib.SMTP_SSL('smtp.gmail.com', 465, timeout=10) as s:
            s.login(email, clean_pass)
    except smtplib.SMTPAuthenticationError:
        raise HTTPException(400, detail="Authentication failed. App Password galat hai ya 2-Step Verification enabled nahi hai.")
    except Exception as e:
        raise HTTPException(400, detail=f"Connection failed: {str(e)}")
    accounts = load_smtp_accounts()
    accounts[email] = clean_pass
    save_smtp_accounts(accounts)
    return {"status": "ok", "email": email}

@app.post("/remove-smtp-account/")
def remove_smtp_account(email: str = Form(...)):
    accounts = load_smtp_accounts()
    accounts.pop(email, None)
    save_smtp_accounts(accounts)
    sigs = load_signatures()
    sigs.pop(email, None)
    save_signatures(sigs)
    return {"status": "removed"}

# ═══════════════════════════════════════════════
#  GOOGLE SHEETS
# ═══════════════════════════════════════════════

def extract_sheet_id(url_or_id: str) -> str:
    match = re.search(r'/spreadsheets/d/([a-zA-Z0-9-_]+)', url_or_id)
    return match.group(1) if match else url_or_id.strip()

def get_sheets_service():
    if not os.path.exists(SERVICE_ACCOUNT_FILE):
        raise HTTPException(400, detail="service_account.json nahi mila.")
    creds = service_account.Credentials.from_service_account_file(
        SERVICE_ACCOUNT_FILE,
        scopes=["https://www.googleapis.com/auth/spreadsheets"]
    )
    return build('sheets', 'v4', credentials=creds)

def ensure_sheet_headers(sheet_id: str, sheet_name: str):
    """
    v6 Sheet headers:
    A=DATA, B=Website, C=Email Address, D=Email_Body, E=Subject,
    F=Status, G=Follow-up 1, H=Follow-up 2, I=Follow-up 3, J=Follow-up 4,
    K=Last Sent, L=Next Follow-up, M=Sender ID
    """
    EXPECTED = [
        "DATA",
        "Website", "Email Address", "Email_Body", "Subject",
        "Status",
        "Follow-up 1", "Follow-up 2", "Follow-up 3", "Follow-up 4",
        "Last Sent", "Next Follow-up", "Sender ID"
    ]
    try:
        svc    = get_sheets_service()
        result = svc.spreadsheets().values().get(
            spreadsheetId=sheet_id,
            range=f"{sheet_name}!A1:M1"
        ).execute()
        existing = result.get('values', [[]])[0] if result.get('values') else []

        updates = []
        for i, header in enumerate(EXPECTED):
            col_letter = chr(ord('A') + i)
            if i >= len(existing) or not existing[i]:
                updates.append({
                    "range":  f"{sheet_name}!{col_letter}1",
                    "values": [[header]]
                })

        if updates:
            svc.spreadsheets().values().batchUpdate(
                spreadsheetId=sheet_id,
                body={"valueInputOption": "RAW", "data": updates}
            ).execute()
            print(f"[Headers v6] Written: {[u['values'][0][0] for u in updates]}")
        else:
            print("[Headers v6] All headers present.")

    except Exception as e:
        print(f"[Header write error]: {e}")

def update_sheet_row(sheet_id: str, sheet_name: str, row: int,
                     status: str, last_sent: str, next_followup: str,
                     sender_id: str = "") -> bool:
    """
    v6: Write to F(Status), K(Last Sent), L(Next Follow-up), M(Sender ID).
    DATA column (A) is never touched — user fills that manually.
    """
    try:
        svc = get_sheets_service()
        data = [
            {"range": f"{sheet_name}!F{row}", "values": [[status]]},
            {"range": f"{sheet_name}!K{row}", "values": [[last_sent]]},
            {"range": f"{sheet_name}!L{row}", "values": [[next_followup]]},
        ]
        if sender_id:
            data.append({"range": f"{sheet_name}!M{row}", "values": [[sender_id]]})

        svc.spreadsheets().values().batchUpdate(
            spreadsheetId=sheet_id,
            body={"valueInputOption": "RAW", "data": data}
        ).execute()
        print(f"[Sheet OK v6] Row {row} → Status={status} | Sender={sender_id or '-'}")
        return True
    except Exception as e:
        print(f"[Sheet ERROR] Row {row}: {type(e).__name__}: {e}")
        return False

@app.post("/fetch-sheet/")
def fetch_sheet(sheet_url: str = Form(...), sheet_name: str = Form("Sheet1")):
    """
    v6: Reads A:M (13 columns including DATA label).
    Stores all bodies + data_label per contact in contact_status.
    """
    try:
        sheet_id = extract_sheet_id(sheet_url)
        svc      = get_sheets_service()
        ensure_sheet_headers(sheet_id, sheet_name)

        result = svc.spreadsheets().values().get(
            spreadsheetId=sheet_id,
            range=f"{sheet_name}!A2:M10000"
        ).execute()
        rows = result.get('values', [])

        if not rows:
            return {"preview_data": [], "total": 0, "message": "Sheet mein koi data nahi mila"}

        preview_data   = []
        contact_status = load_contacts()
        row_map        = {}

        for idx, r in enumerate(rows):
            row_num    = idx + 2
            data_label = safe_col(r, COL["data_label"])  # A — user's free label
            website    = safe_col(r, COL["website"])      # B
            email      = safe_col(r, COL["email"]).lower()# C
            body       = safe_col(r, COL["body"])         # D — Approach body
            subject    = safe_col(r, COL["subject"])      # E — subject for all mails
            status     = safe_col(r, COL["status"])       # F — auto
            fu1_body   = safe_col(r, COL["fu1_body"])     # G
            fu2_body   = safe_col(r, COL["fu2_body"])     # H
            fu3_body   = safe_col(r, COL["fu3_body"])     # I
            fu4_body   = safe_col(r, COL["fu4_body"])     # J
            # K, L auto-written; M=sender_id read-only here
            sheet_sender = safe_col(r, COL["sender_id"]) # M

            if not email or "@" not in email:
                continue

            row_map[email] = row_num

            if email not in contact_status:
                contact_status[email] = {
                    "status":        status or "",
                    "last_sent":     safe_col(r, COL["last_sent"]),
                    "row":           row_num,
                    "sheet_id":      sheet_id,
                    "sheet_name":    sheet_name,
                    "website":       website,
                    "data_label":    data_label,   # v6: free label
                    "approach_body": body,
                    "subject":       subject,
                    "fu1_body":      fu1_body,
                    "fu2_body":      fu2_body,
                    "fu3_body":      fu3_body,
                    "fu4_body":      fu4_body,
                    "locked_sender": sheet_sender,
                    "thread_id":     "",
                }
            else:
                # Always refresh from sheet on every fetch
                contact_status[email].update({
                    "row":           row_num,
                    "sheet_id":      sheet_id,
                    "sheet_name":    sheet_name,
                    "website":       website,
                    "data_label":    data_label,   # v6: always refresh label
                    "approach_body": body,
                    "subject":       subject,
                    "fu1_body":      fu1_body,
                    "fu2_body":      fu2_body,
                    "fu3_body":      fu3_body,
                    "fu4_body":      fu4_body,
                })
                if sheet_sender and not contact_status[email].get("locked_sender"):
                    contact_status[email]["locked_sender"] = sheet_sender
                if status:
                    contact_status[email]["status"] = status

            cur_st      = contact_status[email].get("status") or status or ""
            active_bkey = STATUS_TO_BODY_KEY.get(cur_st, "approach_body")
            active_body = contact_status[email].get(active_bkey, "") or body

            preview_data.append({
                "email":         email,
                "website":       website,
                "data_label":    data_label,   # v6
                "status":        cur_st,
                "row":           row_num,
                "subject":       subject,
                "sheet_id":      sheet_id,
                "has_approach":  bool(body),
                "has_fu1":       bool(fu1_body),
                "has_fu2":       bool(fu2_body),
                "has_fu3":       bool(fu3_body),
                "has_fu4":       bool(fu4_body),
                "locked_sender": contact_status[email].get("locked_sender", ""),
                # Legacy compat fields
                "email_body":    active_body,
                "subject_line":  subject,
                "approach_body": body,
                "fu1_body":      fu1_body,
                "fu2_body":      fu2_body,
                "fu3_body":      fu3_body,
                "fu4_body":      fu4_body,
            })

        save_contacts(contact_status)
        save_json(ACTIVE_SHEET_FILE, {
            "sheet_id":   sheet_id,
            "sheet_name": sheet_name,
            "row_map":    row_map,
        })
        print(f"[Sheet Fetch OK v6] {len(preview_data)} contacts | sheet_id={sheet_id}")
        return {
            "preview_data": preview_data,
            "total":        len(preview_data),
            "sheet_id":     sheet_id
        }

    except HttpError as e:
        code = e.resp.status
        if code == 403:
            raise HTTPException(403, detail="Access denied. Sheet ko service account se EDITOR access do.")
        elif code == 404:
            raise HTTPException(404, detail="Sheet nahi mili. URL ya ID check karo.")
        raise HTTPException(400, detail=f"Google API error: {str(e)}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(400, detail=f"Sheet fetch failed: {str(e)}")

@app.get("/check-service-account/")
def check_service_account():
    if not os.path.exists(SERVICE_ACCOUNT_FILE):
        return {"exists": False, "email": None}
    try:
        with open(SERVICE_ACCOUNT_FILE, 'r') as f:
            data = json.load(f)
        return {"exists": True, "email": data.get("client_email", "Unknown")}
    except:
        return {"exists": False, "email": None}

# ═══════════════════════════════════════════════
#  GMAIL PUB/SUB WEBHOOK
# ═══════════════════════════════════════════════

@app.post("/gmail-push/")
async def gmail_push(request: FastRequest):
    if not PUBSUB_ENABLED:
        return {"status": "disabled"}
    """
    Handle push notifications from Gmail via Google Pub/Sub.
    """
    try:
        body = await request.json()
        
        # 1. Webhook Verification (Google sends a challenge sometimes)
        if "challenge" in body:
            return {"challenge": body["challenge"]}

        # 2. Process Pub/Sub Message
        message = body.get("message", {})
        data_b64 = message.get("data")
        if not data_b64:
            return {"status": "no data"}

        # Decode base64 data
        data_json = json.loads(base64.urlsafe_b64decode(data_b64).decode())
        email_address = data_json.get("emailAddress")
        history_id = data_json.get("historyId")

        if not email_address or not history_id:
            return {"status": "missing fields"}

        print(f"[Gmail Push] Notification for {email_address} | historyId: {history_id}")

        # 3. Check history and process new messages
        process_gmail_history(email_address, history_id)

        return {"status": "ok"}
    except Exception as e:
        print(f"[Gmail Push ERROR]: {e}")
        return {"status": "error", "message": str(e)}

def process_gmail_history(email: str, current_history_id: str):
    if not PUBSUB_ENABLED:
        return
    """
    Fetch history from Gmail API and check for new replies.
    """
    manager = GmailRotationManager("credentials/", "tokens/")
    
    # Load last stored historyId
    watch_data = load_gmail_watch(email)
    if not watch_data:
        # Initial watch setup if missing
        save_gmail_watch(email, current_history_id, int(time.time()) + 7*24*3600)
        return

    start_history_id = watch_data.get("history_id")
    if not start_history_id or start_history_id == current_history_id:
        return

    history = manager.get_history(email, start_history_id)
    if not history or "history" not in history:
        # Update historyId even if no changes found
        save_gmail_watch(email, current_history_id, watch_data.get("expiry"))
        return

    # Process history records
    new_replies = []
    contact_status = load_contacts()
    thread_map = load_thread_map()
    
    # Map msgid to email for quick lookup (similar to imap_scan_replies)
    msgid_to_email = {}
    for em, data in thread_map.items():
        for mid in data.get("all_msg_ids", []):
            msgid_to_email[mid.strip()] = em

    for h in history["history"]:
        messages_added = h.get("messagesAdded", [])
        for msg_item in messages_added:
            msg_id = msg_item.get("message", {}).get("id")
            if not msg_id: continue
            
            # Fetch full message details
            full_msg = manager.get_message_details(email, msg_id)
            if not full_msg: continue
            
            # Extract headers
            headers = full_msg.get("payload", {}).get("headers", [])
            header_dict = {h["name"].lower(): h["value"] for h in headers}
            
            # Spam Check
            is_spam = (
                header_dict.get('x-spam-flag', '').lower() == 'yes'
                or header_dict.get('x-spam-status', '').lower().startswith('yes')
                or 'spam' in header_dict.get('x-feedback-loop', '').lower()
            )

            from_email = header_dict.get("from", "").lower()
            in_reply_to = header_dict.get("in-reply-to", "").strip()
            references = header_dict.get("references", "").strip()
            
            # Check if it's a reply to one of our threads
            target_contact = None
            if in_reply_to in msgid_to_email:
                target_contact = msgid_to_email[in_reply_to]
            elif references:
                for ref in references.split():
                    if ref.strip() in msgid_to_email:
                        target_contact = msgid_to_email[ref.strip()]
                        break
            
            if target_contact and target_contact in contact_status:
                info = contact_status[target_contact]
                
                if is_spam:
                    print(f"[Gmail Pub/Sub SPAM] {target_contact} marked as spam.")
                    locked_sender = info.get("locked_sender")
                    if locked_sender:
                        update_sender_profile(locked_sender, "Spam Complaint", is_spam=True)
                
                if info.get("status") != "Replied":
                    new_replies.append({
                        "email": target_contact,
                        "from": from_email,
                        "msg_id": msg_id,
                        "is_spam": is_spam
                    })

    # Update database and sheets for new replies
    if new_replies:
        active_sheet = load_json(ACTIVE_SHEET_FILE, {})
        for reply in new_replies:
            em = reply["email"]
            info = contact_status[em]
            
            info["status"] = "Replied" if not reply.get("is_spam") else "Spam Complaint"
            info["next_followup_dt"] = ""
            
            row = info.get("row")
            sheet_id = info.get("sheet_id") or active_sheet.get("sheet_id")
            sname = info.get("sheet_name") or active_sheet.get("sheet_name", "Sheet1")
            locked_sender = info.get("locked_sender", "")
            
            if row and sheet_id:
                update_sheet_row(sheet_id, sname, int(row),
                                 info["status"], info.get("last_sent", ""), "—",
                                 sender_id=locked_sender)
            
            print(f"[Real-time Reply] {em} replied via {email}")

        save_contacts(contact_status)

    # Update stored historyId to the latest one from notification
    save_gmail_watch(email, current_history_id, watch_data.get("expiry"))

@app.post("/setup-all-watches/")
def setup_all_watches_endpoint():   # नाम बदला
    if not PUBSUB_ENABLED:
        return {"status": "disabled", "message": "Pub/Sub is disabled"}
    """
    Setup Pub/Sub watches for all SMTP accounts.
    """
    return _setup_all_watches_impl()

def _setup_all_watches_impl():
    smtp_accounts = load_smtp_accounts()
    if not smtp_accounts:
        return {"status": "error", "message": "No accounts to watch."}

    manager = GmailRotationManager("credentials/", "tokens/")
    results = {}
    
    for email in smtp_accounts.keys():
        res = manager.watch_account(email, GMAIL_TOPIC_NAME)
        if res:
            # Store in DB
            save_gmail_watch(email, res.get("historyId"), int(res.get("expiration", 0)) // 1000)
            results[email] = "Success"
        else:
            results[email] = "Failed"
            
    return {"status": "completed", "results": results}

# ═══════════════════════════════════════════════
#  IMAP — Reply Scanner
# ═══════════════════════════════════════════════

def imap_scan_replies(smtp_email: str, app_password: str,
                      target_emails: list,
                      contact_status_map: dict,
                      thread_map: dict) -> list:
    """
    Inbox mein genuine replies dhundo.
    Returns list of {email, website, subject}.
    """
    msgid_to_email = {}
    for em, data in thread_map.items():
        for mid in data.get("all_msg_ids", []):
            msgid_to_email[mid.strip()] = em

    results     = []
    seen_emails = set()

    try:
        mail = imaplib.IMAP4_SSL('imap.gmail.com', 993)
        mail.login(smtp_email, app_password)
        mail.select('INBOX')

        for target in target_emails:
            if target in seen_emails:
                continue
            try:
                _, data = mail.search(None, f'FROM "{target}"')
                if not data or not data[0]:
                    continue

                for num in reversed(data[0].split()):
                    try:
                        _, msg_data = mail.fetch(num, '(RFC822)')
                        if not msg_data or not msg_data[0]:
                            continue

                        parsed   = message_from_bytes(msg_data[0][1])
                        
                        # ── Spam detection ──
                        is_spam = (
                            parsed.get('X-Spam-Flag', '').lower() == 'yes'
                            or parsed.get('X-Spam-Status', '').lower().startswith('yes')
                            or 'spam' in parsed.get('X-Feedback-Loop', '').lower()
                        )
                        
                        if is_spam:
                            print(f"[SPAM DETECTED] {target} marked as spam.")
                            # Update sender profile with spam complaint
                            # We need to know who sent this. We'll use locked_sender from contact_status
                            contact_info = contact_status_map.get(target, {})
                            sender_email = contact_info.get("locked_sender")
                            if sender_email:
                                update_sender_profile(sender_email, "Spam Complaint", is_spam=True)
                            
                            # Treat spam as a reply to stop follow-ups
                            results.append({"email": target, "website": contact_info.get("website", ""), "subject": "SPAM COMPLAINT"})
                            seen_emails.add(target)
                            continue

                        in_reply = parsed.get('In-Reply-To', '').strip()
                        refs     = parsed.get('References', '').strip()
                        subj     = parsed.get('Subject', '(no subject)')

                        if not in_reply and not refs:
                            print(f"[NOT A REPLY] {target} — No threading headers.")
                            continue

                        # Auto-reply filter
                        is_auto = (
                            parsed.get('Auto-Submitted', '').lower() in
                                ('auto-replied', 'auto-generated', 'auto-notified')
                            or parsed.get('X-Autoreply', '').lower() == 'yes'
                            or parsed.get('X-Autorespond', '') != ''
                            or 'auto-reply' in parsed.get('Precedence', '').lower()
                            or 'bulk'       in parsed.get('Precedence', '').lower()
                            or parsed.get('X-Auto-Response-Suppress', '') != ''
                        )
                        auto_patterns = [
                            'out of office', 'automatic reply', 'auto reply',
                            'auto-reply', 'vacation', 'away from office',
                            'autoreply', 'i am away', 'i am out',
                            "i'm out", "i'm away", 'on leave', 'maternity leave',
                        ]
                        if not is_auto:
                            is_auto = any(p in subj.lower() for p in auto_patterns)
                        if is_auto:
                            print(f"[Auto-Reply SKIP] {target} — {subj}")
                            continue

                        all_refs = set()
                        if in_reply: all_refs.add(in_reply)
                        if refs:     all_refs.update(refs.split())

                        matched = None
                        for ref in all_refs:
                            if ref.strip() in msgid_to_email:
                                matched = msgid_to_email[ref.strip()]
                                break
                        if not matched:
                            if target in contact_status_map:
                                matched = target
                                print(f"[Reply UNTHREADED] {target}")
                            else:
                                print(f"[Reply SKIP] {target} — unknown contact")
                                continue

                        website = (
                            contact_status_map.get(matched, {}).get("website")
                            or thread_map.get(matched, {}).get("website")
                            or contact_status_map.get(target, {}).get("website")
                            or ""
                        )
                        results.append({"email": target, "website": website, "subject": subj})
                        seen_emails.add(target)
                        break

                    except Exception:
                        continue

            except Exception as se:
                print(f"[IMAP search error {target}]: {se}")
                continue

        mail.logout()
    except Exception as e:
        print(f"[IMAP scan error {smtp_email}]: {e}")

    return results


@app.post("/scan-replies/")
def scan_replies(sheet_url: str = Form(...), sheet_name: str = Form("Sheet1")):
    """
    Gmail inbox scan karo replies ke liye.
    Replied contacts ka sheet status + local status update karo.
    """
    smtp_accounts  = load_smtp_accounts()
    contact_status = load_contacts()
    thread_map     = load_thread_map()
    active_sheet   = load_json(ACTIVE_SHEET_FILE, {})

    if not smtp_accounts:
        raise HTTPException(400, detail="Koi SMTP account connected nahi hai.")

    current_sheet_id = extract_sheet_id(sheet_url.strip()) if sheet_url.strip() else None

    # Only check contacts that are active (not already closed)
    if current_sheet_id:
        to_check = [
            em for em, info in contact_status.items()
            if info.get("sheet_id") == current_sheet_id
            and info.get("status") not in CLOSED_STATUSES
            and info.get("status") != ""
        ]
    else:
        to_check = [
            em for em, info in contact_status.items()
            if info.get("status") not in CLOSED_STATUSES
            and info.get("status") != ""
        ]

    if not to_check:
        return {
            "new_replies":    0,
            "replied_emails": [],
            "reply_details":  [],
            "total_checked":  0,
            "message":        "Check karne ke liye koi active contact nahi.",
        }

    all_details = []
    for smtp_email, app_pass in smtp_accounts.items():
        found = imap_scan_replies(smtp_email, app_pass, to_check, contact_status, thread_map)
        all_details.extend(found)

    # Deduplicate
    seen_set, unique_details = set(), []
    for d in all_details:
        if d["email"] not in seen_set:
            seen_set.add(d["email"])
            unique_details.append(d)

    new_replies = [d for d in unique_details
                   if contact_status.get(d["email"], {}).get("status") != "Replied"]

    for detail in new_replies:
        em   = detail["email"]
        info = contact_status.get(em, {})
        row           = info.get("row")
        sheet_id      = info.get("sheet_id") or current_sheet_id or active_sheet.get("sheet_id")
        sname         = info.get("sheet_name") or sheet_name or active_sheet.get("sheet_name", "Sheet1")
        locked_sender = info.get("locked_sender", "")

        if em not in contact_status:
            contact_status[em] = {}
        contact_status[em]["status"] = "Replied"

        if row and sheet_id:
            update_sheet_row(sheet_id, sname, int(row),
                             "Replied", info.get("last_sent", ""), "—",
                             sender_id=locked_sender)
        else:
            print(f"[Reply sheet skip] {em}: row={row}")

    save_contacts(contact_status)

    return {
        "new_replies":    len(new_replies),
        "replied_emails": [d["email"] for d in new_replies],
        "reply_details":  new_replies,
        "total_checked":  len(to_check),
        "message": f"{len(new_replies)} naye replies mile!" if new_replies else "Koi nayi reply nahi mili.",
    }

# ═══════════════════════════════════════════════
#  TEMPLATE HANDLERS
# ═══════════════════════════════════════════════

def get_templates():
    return load_json(TEMPLATE_FILE, {})

@app.get("/get-templates/")
def api_get_templates():
    return get_templates()

@app.post("/save-template/")
def save_template(name: str = Form(...), subject: str = Form(...),
                  body: str = Form(...), category: str = Form("Custom")):
    templates = get_templates()
    templates[name] = {"subject": subject, "body": body, "category": category}
    save_json(TEMPLATE_FILE, templates)
    return {"status": "saved"}

@app.get("/delete-template/{name}")
def delete_template(name: str):
    templates = get_templates()
    if name in templates:
        del templates[name]
        save_json(TEMPLATE_FILE, templates)
        return {"status": "deleted"}
    return {"error": "not found"}

# ═══════════════════════════════════════════════
#  SCHEDULED JOBS
# ═══════════════════════════════════════════════

def get_jobs():    return load_json(SCHEDULE_FILE, [])
def save_jobs(j):  save_json(SCHEDULE_FILE, j)

# ═══════════════════════════════════════════════
#  SMTP SEND HELPER
# ═══════════════════════════════════════════════

def send_via_smtp(smtp_email: str, app_password: str, msg: MIMEMultipart):
    """
    Sends an email via SMTP with retry logic and exponential backoff.
    Categorizes errors into hard and soft bounces for health tracking.
    """
    max_retries = 3
    delay = 2
    
    for attempt in range(max_retries):
        try:
            with smtplib.SMTP_SSL('smtp.gmail.com', 465, timeout=30) as server:
                server.login(smtp_email, app_password)
                server.send_message(msg)
            return {"status": "success"}  # Success!
        except (smtplib.SMTPConnectError, smtplib.SMTPServerDisconnected, 
                ConnectionRefusedError, ConnectionResetError, TimeoutError) as e:
            # Transient network or server issues – retry
            if attempt < max_retries - 1:
                print(f"[SMTP Retry] Attempt {attempt + 1} failed for {smtp_email}: {e}. Retrying in {delay}s...")
                time.sleep(delay)
                delay *= 2
            else:
                print(f"[SMTP Error] All {max_retries} attempts failed for {smtp_email}: {e}")
                return {"status": "soft_bounce", "error": str(e)}
        except smtplib.SMTPRecipientsRefused as e:
            print(f"[SMTP Hard Bounce] Recipients refused for {smtp_email}: {e}")
            return {"status": "hard_bounce", "error": str(e)}
        except smtplib.SMTPDataError as e:
            # 5xx errors are usually hard bounces
            if 500 <= e.smtp_code <= 599:
                print(f"[SMTP Hard Bounce] Data error {e.smtp_code} for {smtp_email}: {e}")
                return {"status": "hard_bounce", "error": str(e)}
            print(f"[SMTP Data Error] {e.smtp_code} for {smtp_email}: {e}")
            return {"status": "fail", "error": str(e)}
        except smtplib.SMTPAuthenticationError as e:
            print(f"[SMTP Auth Error] Authentication failed for {smtp_email}: {e}")
            return {"status": "fail", "error": "Auth Error"}
        except Exception as e:
            print(f"[SMTP Error] Permanent failure for {smtp_email}: {e}")
            return {"status": "fail", "error": str(e)}

# ═══════════════════════════════════════════════
#  MAIL WORKER  (v5 — core logic)
# ═══════════════════════════════════════════════

def compute_next_followup_dt(value: int, unit: str, followup_time: str = "09:00") -> tuple:
    """
    Returns (date_str_for_sheet, iso_datetime_for_storage).
    unit: 'days' or 'minutes' (minutes = testing mode).
    followup_time: 'HH:MM' — exact time of day for follow-up (days mode only).
    """
    if unit == "minutes":
        dt = datetime.now() + timedelta(minutes=int(value))
    else:
        base_date = (datetime.now() + timedelta(days=int(value))).date()
        try:
            hh, mm = map(int, followup_time.split(":"))
        except Exception:
            hh, mm = 9, 0
        dt = datetime.combine(base_date, datetime.min.time().replace(hour=hh, minute=mm))
    return dt.strftime('%Y-%m-%d'), dt.strftime('%Y-%m-%d %H:%M:%S')


def mail_worker(subject_default, body_default, recipients, cc, bcc,
                min_d, max_d, thread_opt, attachment_path,
                sender_name=None, custom_log=None,
                selected_sender="", followup_days=2, signature_html="",
                followup_unit="days", selected_senders_str="",
                followup_time="09:00", campaign_id=None, ab_test_id=None):
    """
    v6 Smart Mail Worker.
    v7: Added A/B testing and open tracking support.
    """
    global progress

    smtp_accounts = load_smtp_accounts()
    if not smtp_accounts:
        progress["status"] = "failed"
        return

    # ── Build default_accounts: used for NEW contacts (no sender lock yet) ──
    if selected_senders_str.strip():
        parsed = [s.strip() for s in selected_senders_str.split(",") if s.strip()]
        valid  = [(s, smtp_accounts[s]) for s in parsed if s in smtp_accounts]
        default_accounts = valid if valid else list(smtp_accounts.items())
        print(f"[Sender] Selected {len(default_accounts)} account(s): {[s for s,_ in default_accounts]}")
    elif selected_sender and selected_sender in smtp_accounts:
        default_accounts = [(selected_sender, smtp_accounts[selected_sender])]
        print(f"[Sender] Fixed single: {selected_sender}")
    else:
        default_accounts = list(smtp_accounts.items())
        print(f"[Sender] Rotation across all {len(default_accounts)} accounts")

    active_log     = custom_log if custom_log else LOG_FILE
    active_sheet   = load_json(ACTIVE_SHEET_FILE, {})
    contact_status = load_contacts()           # ← यह पूरे कैम्पेन के लिए डिक्शनरी है
    all_signatures = load_signatures()         # ← यह सिग्नेचर के लिए जरूरी था
    ab_test = load_ab_test(ab_test_id) if ab_test_id else None

    # ── Log file setup with header migration ──
    if not os.path.exists(active_log):
        with open(active_log, 'w', newline='', encoding='utf-8-sig') as f:
            csv.writer(f).writerow(LOG_HEADERS)
    else:
        try:
            with open(active_log, 'r', newline='', encoding='utf-8-sig') as f:
                existing_headers = next(csv.reader(f), [])
            if existing_headers != LOG_HEADERS:
                old_path = active_log.replace(".csv", "_old.csv")
                os.rename(active_log, old_path)
                with open(active_log, 'w', newline='', encoding='utf-8-sig') as f:
                    csv.writer(f).writerow(LOG_HEADERS)
                print(f"[Log Migration] Old log → {old_path}")
        except Exception as e:
            print(f"[Log header check error]: {e}")

    for i, row in enumerate(recipients):
        if stop_event.is_set():
            break

        target = str(row.get('email', '')).strip().lower()
        web    = str(row.get('website', '')).strip()

        if not target or "@" not in target:
            continue

        # ─────────────────────────────────────────────────
        #  MULTI-SHEET CHECK (Corrected)
        #  Get the sheet_id from the row (sent from frontend)
        # ─────────────────────────────────────────────────
        row_sid = row.get("sheet_id") or active_sheet.get("sheet_id", "")
        existing = {}
        if row_sid:
         contact_row = get_contact_by_email_and_sheet(target, row_sid)
        if contact_row:
         existing = contact_row
        print(f"[DEBUG] target={target}, row_sid={row_sid}, existing exists: {bool(existing)}")
        existing_sid = existing.get("sheet_id", "")
        is_new_sheet = bool(existing_sid) and bool(row_sid) and existing_sid != row_sid

        if is_new_sheet:
            print(f"[Multi-Sheet] {target} — New sheet ({row_sid}). Fresh Approach.")
            current_status  = ""
            locked_sender   = ""
        else:
            current_status  = existing.get("status", "")
            locked_sender   = existing.get("locked_sender", "")

        # ─────────────────────────────────────────────────
        #  SKIP CHECK
        # ─────────────────────────────────────────────────
        if current_status in CLOSED_STATUSES:
            print(f"[SKIP] {target} — Status '{current_status}'. Thread closed.")
            continue

        # ─────────────────────────────────────────────────
        #  THREAD CLOSE: Follow-up 4 already sent
        # ─────────────────────────────────────────────────
        if current_status == "Follow-up 4":
            print(f"[CLOSE THREAD] {target} — Follow-up 4 already sent. Marking 'No Replies'.")
            today      = datetime.now().strftime('%Y-%m-%d')
            sheet_row  = row.get("row") or existing.get("row")
            sheet_id   = existing.get("sheet_id") or row_sid or active_sheet.get("sheet_id")
            sname      = existing.get("sheet_name") or active_sheet.get("sheet_name", "Sheet1")

            contact_status[target] = {
                "status":     "No Replies",
                "last_sent":  existing.get("last_sent", today),
                "row":        sheet_row,
                "sheet_id":   sheet_id,
                "sheet_name": sname,
                "website":    web or existing.get("website", ""),
                # keep other fields from existing if needed
                "data_label": existing.get("data_label", row.get("data_label", "")),
                "approach_body": existing.get("approach_body", row.get("approach_body", "")),
                "subject": existing.get("subject", row.get("subject", "")),
                "fu1_body": existing.get("fu1_body", row.get("fu1_body", "")),
                "fu2_body": existing.get("fu2_body", row.get("fu2_body", "")),
                "fu3_body": existing.get("fu3_body", row.get("fu3_body", "")),
                "fu4_body": existing.get("fu4_body", row.get("fu4_body", "")),
                "locked_sender": existing.get("locked_sender", ""),
                "thread_id": existing.get("thread_id", ""),
            }
            save_contacts(contact_status)

            if sheet_row and sheet_id:
                update_sheet_row(sheet_id, sname, int(sheet_row),
                                 "No Replies",
                                 existing.get("last_sent", today), "—",
                                 sender_id=existing.get("locked_sender", ""))

            # Log the close action
            with open(active_log, 'a', newline='', encoding='utf-8-sig') as f:
                csv.writer(f).writerow([
                    datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                    existing.get("locked_sender", ""),
                    existing.get("data_label", ""),
                    web or existing.get("website", ""),
                    target, "Thread Closed", "No Replies", "—"
                ])
            progress.update({"sent": i+1, "current_count": i+1, "current_email": target})
            continue

        # ─────────────────────────────────────────────────
        #  FOLLOW-UP DATE CHECK
        # ─────────────────────────────────────────────────
        if current_status != "" and current_status not in CLOSED_STATUSES:
            nfd = existing.get("next_followup_dt", "")
            if nfd:
                due_dt = None
                try:
                    due_dt = datetime.strptime(nfd, '%Y-%m-%d %H:%M:%S')
                except ValueError:
                    try:
                        due_dt = datetime.strptime(nfd, '%Y-%m-%d')
                    except ValueError:
                        pass
                if due_dt and datetime.now() < due_dt:
                    print(f"[SKIP] {target} - Follow-up date not reached (due: {nfd})")
                    with open(active_log, 'a', newline='', encoding='utf-8-sig') as f:
                        csv.writer(f).writerow([
                            datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                            existing.get("locked_sender", ""),
                            existing.get("data_label", ""),
                            web or existing.get("website", ""),
                            target,
                            "SKIP: Follow-up date not reached",
                            current_status,
                            nfd
                        ])
                    progress.update({"sent": i+1, "current_count": i+1, "current_email": target})
                    continue

        # ─────────────────────────────────────────────────
        #  A/B VARIANT ASSIGNMENT
        # ─────────────────────────────────────────────────
        current_variant = None
        if ab_test:
            assignment = load_ab_assignment(ab_test_id, target)
            if assignment:
                current_variant = assignment["variant"]
            else:
                dist = ab_test.get("distribution", {"A": 50, "B": 50})
                current_variant = random.choices(["A", "B"], weights=[dist.get("A", 50), dist.get("B", 50)])[0]
                save_ab_assignment(ab_test_id, target, current_variant)

            if target not in contact_status:
                contact_status[target] = {}
            contact_status[target].update({
                "ab_test_id": ab_test_id,
                "ab_variant": current_variant
            })
            save_contacts(contact_status)

        # ─────────────────────────────────────────────────
        #  BODY SELECTION
        # ─────────────────────────────────────────────────
        body_key = STATUS_TO_BODY_KEY.get(current_status)
        if body_key is None:
            print(f"[SKIP] {target} — Unknown status '{current_status}'. Skipping.")
            continue

        contact_data = contact_status.get(target, {})

        if ab_test and current_status == "":
            if current_variant == "A":
                selected_body = ab_test.get("variant_a_body") or body_default.strip()
                selected_subject = ab_test.get("variant_a_subject") or subject_default.strip()
            else:
                selected_body = ab_test.get("variant_b_body") or body_default.strip()
                selected_subject = ab_test.get("variant_b_subject") or subject_default.strip()
        else:
            selected_body = (
                (contact_data.get(body_key) or "").strip()
                or (row.get(body_key) or "").strip()
                or body_default.strip()
            )
            selected_subject = (
                (contact_data.get("subject") or "").strip()
                or (row.get("subject") or "").strip()
                or subject_default.strip()
            )

        if not selected_body:
            print(f"[SKIP] {target} — Body missing for status '{current_status}' "
                  f"(body_key='{body_key}'). Sheet mein fill karo.")
            continue
        if not selected_subject:
            print(f"[SKIP] {target} — Subject missing.")
            continue

        # Convert to HTML
        selected_body = plain_to_html(selected_body)
        selected_body = selected_body.replace("{website}", web)
        selected_subject = selected_subject.replace("{website}", web)

        # ─────────────────────────────────────────────────
        #  OPEN TRACKING PIXEL
        # ─────────────────────────────────────────────────
        pixel_id = str(uuid.uuid4())
        save_tracking_pixel(pixel_id, campaign_id, ab_test_id, current_variant, target)
        pixel_url = f"{BASE_URL}/track-open/{pixel_id}"
        pixel_html = f'<img src="{pixel_url}" width="1" height="1" style="display:none;" />'
        selected_body += pixel_html

        # Human-readable label for logs
        stage_label = {
            "": "Approach",
            "Approached": "Follow-up 1",
            "Follow-up 1": "Follow-up 2",
            "Follow-up 2": "Follow-up 3",
            "Follow-up 3": "Follow-up 4",
        }.get(current_status, current_status)
        print(f"[Stage] {target} → Sending: {stage_label}")

        # ─────────────────────────────────────────────────
        #  SENDER SELECTION & LIMIT CHECK
        # ─────────────────────────────────────────────────
        profiles = load_sender_profiles()
        today_str = datetime.now().strftime('%Y-%m-%d')
        smtp_email, smtp_pass = None, None

        if locked_sender:
            if locked_sender in smtp_accounts:
                p = profiles.get(locked_sender, {})
                if p.get("today_date") != today_str:
                    p["today_sent"] = 0
                if p.get("today_sent", 0) >= DAILY_LIMIT:
                    print(f"[LIMIT] {locked_sender} hit cap ({DAILY_LIMIT}). Skipping {target}.")
                    with open(active_log, 'a', newline='', encoding='utf-8-sig') as f:
                        csv.writer(f).writerow([
                            datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                            locked_sender,
                            existing.get("data_label", ""),
                            web, target,
                            f"SKIP: sender {locked_sender} daily limit reached",
                            current_status, ""
                        ])
                    progress.update({"sent": i+1, "current_count": i+1, "current_email": target})
                    continue
                smtp_email = locked_sender
                smtp_pass = smtp_accounts[locked_sender]
                print(f"[Sender LOCK] {target} → {smtp_email}")
            else:
                print(f"[Sender ERROR] {target} — Locked sender '{locked_sender}' deleted. Skipping.")
                with open(active_log, 'a', newline='', encoding='utf-8-sig') as f:
                    csv.writer(f).writerow([
                        datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                        locked_sender,
                        existing.get("data_label", ""),
                        web, target,
                        "SKIP: locked sender deleted",
                        current_status, ""
                    ])
                progress.update({"sent": i+1, "current_count": i+1, "current_email": target})
                continue
        else:
            available = []
            for semail, spass in default_accounts:
                p = profiles.get(semail, {})
                if p.get("today_date") != today_str:
                    p["today_sent"] = 0
                if p.get("today_sent", 0) < DAILY_LIMIT:
                    available.append((semail, spass))
            if not available:
                print(f"[FATAL] All rotation accounts hit limit ({DAILY_LIMIT}). Pausing campaign.")
                progress["status"] = "paused: daily limit reached"
                break
            smtp_email, smtp_pass = available[i % len(available)]
            print(f"[Sender NEW] {target} → {smtp_email} (will be locked)")

        # ─────────────────────────────────────────────────
        #  SIGNATURE
        # ─────────────────────────────────────────────────
        sig_text = (all_signatures.get(smtp_email, "") or signature_html or "").strip()
        if sig_text:
            selected_body += (
                f'<div style="margin-top:20px;padding-top:12px;'
                f'border-top:1px solid #e0e0e0;font-family:Verdana,Geneva,sans-serif;'
                f'font-size:13px;color:#444;">{sig_text}</div>'
            )

        # ─────────────────────────────────────────────────
        #  BUILD & SEND
        # ─────────────────────────────────────────────────
        send_status = "Success"
        new_contact_status = current_status
        is_hard_bounce = False
        is_soft_bounce = False

        try:
            msg = MIMEMultipart()
            msg['to'] = target
            msg['from'] = f"{sender_name} <{smtp_email}>" if sender_name else smtp_email
            if cc: msg['cc'] = cc
            if bcc: msg['bcc'] = bcc

            domain = smtp_email.split('@')[-1] if '@' in smtp_email else 'gmail.com'
            new_msg_id = make_msgid(domain=domain)
            msg['Message-ID'] = new_msg_id
            msg['subject'] = selected_subject

            if thread_opt == "same":
                thread_map = load_thread_map()
                if target in thread_map:
                    all_ids = thread_map[target].get("all_msg_ids", [])
                    if all_ids:
                        last_id = all_ids[-1].strip()
                        msg['In-Reply-To'] = last_id
                        msg['References'] = " ".join(m.strip() for m in all_ids)
                        print(f"[Thread SAME] {target} → In-Reply-To: {last_id}")
            else:
                msg['X-New-Thread'] = str(uuid.uuid4())

            msg.attach(MIMEText(selected_body, 'html'))

            if attachment_path and os.path.exists(attachment_path):
                with open(attachment_path, "rb") as att:
                    part = MIMEBase("application", "octet-stream")
                    part.set_payload(att.read())
                    encoders.encode_base64(part)
                    part.add_header("Content-Disposition",
                                    f"attachment; filename={os.path.basename(attachment_path)}")
                    msg.attach(part)

            # SEND
            res = send_via_smtp(smtp_email, smtp_pass, msg)
            if res["status"] != "success":
                send_status = f"Failed: {res.get('error', 'Unknown Error')}"
                if res["status"] == "hard_bounce":
                    is_hard_bounce = True
                elif res["status"] == "soft_bounce":
                    is_soft_bounce = True
                if is_hard_bounce:
                    new_contact_status = "Hard Bounce"
                else:
                    new_contact_status = existing.get("status", "—")
                print(f"[SMTP FAIL] {target} | {res['status']} | error={res.get('error')}")
            else:
                print(f"[SMTP OK] {target} | {stage_label} | sender={smtp_email}")
                actual_msg_id = new_msg_id
                thread_map = load_thread_map()
                if thread_opt == "same" and target in thread_map:
                    thread_map[target]["all_msg_ids"].append(actual_msg_id)
                    thread_map[target]["website"] = web
                else:
                    thread_map[target] = {
                        "first_msg_id": actual_msg_id,
                        "all_msg_ids": [actual_msg_id],
                        "website": web,
                    }
                save_thread_map(thread_map)
                base_for_next = "" if is_new_sheet else current_status
                new_contact_status = next_status(base_for_next)

            today = datetime.now().strftime('%Y-%m-%d')
            followup_d, followup_dt = compute_next_followup_dt(followup_days, followup_unit, followup_time)

            sheet_row = row.get("row") or (existing.get("row") if not is_new_sheet else None)
            sheet_id = (existing.get("sheet_id") if not is_new_sheet else row_sid) or active_sheet.get("sheet_id")
            sname = (existing.get("sheet_name") if not is_new_sheet else None) or active_sheet.get("sheet_name", "Sheet1")

            if target not in contact_status:
                contact_status[target] = {}

            # Sender Lock: set on first send, never overwrite
            existing_lock = contact_status[target].get("locked_sender", "")
            if not existing_lock or is_new_sheet:
                contact_status[target]["locked_sender"] = smtp_email
                print(f"[Sender LOCK SET] {target} → {smtp_email}")

            # thread_id backup
            if not contact_status[target].get("thread_id") or is_new_sheet:
                contact_status[target]["thread_id"] = actual_msg_id if res["status"] == "success" else ""

            contact_status[target].update({
                "status": new_contact_status,
                "last_sent": today if res["status"] == "success" else existing.get("last_sent"),
                "next_followup_dt": followup_dt if res["status"] == "success" else "",
                "row": sheet_row,
                "sheet_id": sheet_id,
                "sheet_name": sname,
                "website": web or existing.get("website", ""),
                "data_label": existing.get("data_label", row.get("data_label", "")),
                "approach_body": existing.get("approach_body", row.get("approach_body", "")),
                "subject": existing.get("subject", row.get("subject", "")),
                "fu1_body": existing.get("fu1_body", row.get("fu1_body", "")),
                "fu2_body": existing.get("fu2_body", row.get("fu2_body", "")),
                "fu3_body": existing.get("fu3_body", row.get("fu3_body", "")),
                "fu4_body": existing.get("fu4_body", row.get("fu4_body", "")),
                "ab_test_id": ab_test_id,
                "ab_variant": current_variant,
            })
            save_contacts(contact_status)

            # Write to Google Sheet
            locked_to_write = contact_status[target].get("locked_sender", smtp_email)
            if sheet_row and sheet_id:
                st_to_write = new_contact_status
                fu_to_write = followup_d if res["status"] == "success" else "—"
                ok = update_sheet_row(sheet_id, sname, int(sheet_row),
                                      st_to_write,
                                      today if res["status"] == "success" else existing.get("last_sent", ""),
                                      fu_to_write,
                                      sender_id=locked_to_write)
                if not ok:
                    print(f"  ↳ Sheet write failed for {target}")
            else:
                print(f"[Sheet SKIP] {target}: sheet_row={sheet_row}, sheet_id={sheet_id}")

        except Exception as e:
            send_status = f"Error: {str(e)[:100]}"
            new_contact_status = existing.get("status", "—")
            print(f"[WORKER CRITICAL ERROR] {target}: {e}")

        # Smart Log
        followup_date, _ = compute_next_followup_dt(followup_days, followup_unit, followup_time)
        with open(active_log, 'a', newline='', encoding='utf-8-sig') as f:
            csv.writer(f).writerow([
                datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
                smtp_email,
                existing.get("data_label", row.get("data_label", "")),
                web or existing.get("website", ""),
                target,
                send_status,
                new_contact_status,
                followup_date if send_status == "Success" else "—"
            ])

        # Update Sender Profile
        update_sender_profile(
            smtp_email,
            send_status,
            sheet_id=contact_status.get(target, {}).get("sheet_id", ""),
            website=web or existing.get("website", ""),
            is_hard_bounce=is_hard_bounce,
            is_soft_bounce=is_soft_bounce
        )

        progress.update({"sent": i+1, "current_count": i+1, "current_email": target})
        time.sleep(random.randint(int(min_d), int(max_d)))

    if not stop_event.is_set():
        progress["status"] = "completed"

# ═══════════════════════════════════════════════
#  CAMPAIGN ENDPOINTS
# ═══════════════════════════════════════════════

AUTO_FOLLOWUP_FILE = "auto_followup_config.json"

def run_scheduled_campaign(job_id):
    jobs     = get_jobs()
    job_data = next((j for j in jobs if j['id'] == job_id), None)
    if not job_data:
        return
    unique_log = f"scheduled_logs/log_{job_id}.csv"
    mail_worker(
        job_data['subject'], job_data['body'], job_data['recipients'],
        job_data['cc'], job_data['bcc'], job_data['minD'], job_data['maxD'],
        job_data['thread_opt'], job_data.get('attachment'), job_data.get('sender_name'),
        custom_log=unique_log, selected_sender=job_data.get('selected_sender', ''),
        followup_days=job_data.get('followup_days', 2),
        followup_unit=job_data.get('followup_unit', 'days'),
        followup_time=job_data.get('followup_time', '09:00'),
        signature_html=job_data.get('signature_html', ''),
        campaign_id=job_data.get('campaign_id'),
        ab_test_id=job_data.get('ab_test_id')
    )
    updated = get_jobs()
    for j in updated:
        if j['id'] == job_id:
            j['status']   = 'completed'
            j['log_file'] = unique_log
    save_jobs(updated)

@app.post("/start-campaign/")
async def start(
    subject: str = Form(""), body: str = Form(""), recipients_json: str = Form(...),
    cc: str = Form(""), bcc: str = Form(""), minD: int = Form(10), maxD: int = Form(40),
    thread_opt: str = Form("same"), sender_name: str = Form(""),
    schedule_time: str = Form(None), campaign_name: str = Form(None),
    selected_sender: str = Form(""),          # legacy single (kept for compat)
    selected_senders: str = Form(""),         # v6 NEW: comma-separated list
    followup_days: int = Form(2),
    followup_unit: str = Form("days"),
    followup_time: str = Form("09:00"),   # v7: time of day for follow-up (HH:MM)
    signature_html: str = Form(""),
    file_attachment: UploadFile = File(None),
    # v8 A/B Testing Parameters
    ab_test_name:      str = Form(None),
    variant_a_subject: str = Form(None),
    variant_a_body:    str = Form(None),
    variant_b_subject: str = Form(None),
    variant_b_body:    str = Form(None),
    ab_distribution:   str = Form("50,50")
):
    att_path = None
    if file_attachment:
        os.makedirs("attachments", exist_ok=True)
        att_path = f"attachments/{file_attachment.filename}"
        with open(att_path, "wb") as f:
            f.write(await file_attachment.read())

    # ── Resolve final sender list ──
    smtp_accounts = load_smtp_accounts()
    if selected_senders.strip():
        parsed = [s.strip() for s in selected_senders.split(",") if s.strip()]
        valid  = [s for s in parsed if s in smtp_accounts]
        final_sender = valid[0] if len(valid) == 1 else ""
        final_senders_str = ",".join(valid)
    elif selected_sender.strip() and selected_sender in smtp_accounts:
        final_sender = selected_sender
        final_senders_str = selected_sender
    else:
        final_sender = ""
        final_senders_str = ""

    try:
        recs = json.loads(recipients_json)
    except Exception:
        raise HTTPException(400, detail="recipients_json parse nahi ho saka.")

    if not recs:
        raise HTTPException(400, detail="Koi recipient nahi mila.")

    # Create Campaign & A/B Test Record
    campaign_id = str(uuid.uuid4())
    save_campaign({
        "id": campaign_id,
        "name": campaign_name or f"Campaign {datetime.now().strftime('%Y-%m-%d %H:%M')}",
        "subject": subject,
        "body": body,
        "cc": cc, "bcc": bcc,
        "min_delay": minD, "max_delay": maxD,
        "thread_opt": thread_opt,
        "sender_name": sender_name,
        "selected_sender": final_sender,
        "selected_senders_str": final_senders_str,
        "followup_days": followup_days,
        "followup_unit": followup_unit,
        "followup_time": followup_time,
        "signature_html": signature_html,
        "status": "running"
    })

    ab_test_id = None
    if ab_test_name:
        ab_test_id = str(uuid.uuid4())
        dist_parts = ab_distribution.split(",")
        dist = {"A": int(dist_parts[0]), "B": int(dist_parts[1])} if len(dist_parts) == 2 else {"A": 50, "B": 50}
        save_ab_test({
            "id": ab_test_id,
            "campaign_id": campaign_id,
            "name": ab_test_name,
            "variant_a_subject": variant_a_subject or subject,
            "variant_a_body": variant_a_body or body,
            "variant_b_subject": variant_b_subject or subject,
            "variant_b_body": variant_b_body or body,
            "distribution": dist
        })

    # ── v5 Validation: Check contact_status for approach_body ──
    # Bodies come from sheet columns (stored in contact_status), not row fields.
    # Only block if truly nothing found anywhere.
    contact_status_check = load_contacts()
    missing_rows = []
    for r in recs:
        em  = str(r.get('email', '')).strip().lower()
        cs  = contact_status_check.get(em, {})
        cur = cs.get("status", "")
        # Skip closed contacts — they won't be mailed anyway
        if cur in CLOSED_STATUSES:
            continue
        bkey = STATUS_TO_BODY_KEY.get(cur, "approach_body")
        has_body = (
            cs.get(bkey, "").strip()
            or r.get(bkey, "").strip()
            or r.get("email_body", "").strip()   # legacy field
            or body.strip()
        )
        has_subj = (
            cs.get("subject", "").strip()
            or r.get("subject", "").strip()
            or r.get("subject_line", "").strip()  # legacy field
            or subject.strip()
        )
        if not has_body or not has_subj:
            missing_rows.append(em)

    if missing_rows:
        raise HTTPException(
            400,
            detail=(
                f"{len(missing_rows)} contact(s) ke liye body/subject nahi mila: "
                f"{', '.join(missing_rows[:5])}{'...' if len(missing_rows) > 5 else ''}. "
                "Sheet ke C(Email_Body) aur D(Subject) columns fill karo, ya Default Template bharo."
            )
        )

    if schedule_time:
        job_id = f"job_{int(time.time())}"
        jobs   = get_jobs()
        jobs.append({
            "id":            job_id,
            "campaign_id":   campaign_id,
            "ab_test_id":    ab_test_id,
            "campaign_name": campaign_name or "Untitled",
            "subject":       subject,
            "body":          body,
            "recipients":    recs,
            "cc": cc, "bcc": bcc,
            "minD": minD, "maxD": maxD,
            "thread_opt":      thread_opt,
            "sender_name":     sender_name,
            "attachment":      att_path,
            "time":            schedule_time,
            "status":          "pending",
            "selected_sender": final_sender,
            "selected_senders_str": final_senders_str,
            "followup_days":   followup_days,
            "followup_unit":   followup_unit,
            "followup_time":   followup_time,
            "signature_html":  signature_html,
        })
        save_jobs(jobs)
        run_date = datetime.fromisoformat(schedule_time.replace("Z", "+00:00"))
        scheduler.add_job(run_scheduled_campaign, 'date',
                          run_date=run_date, args=[job_id], id=job_id)
        return {"status": "scheduled", "campaign_id": campaign_id, "ab_test_id": ab_test_id}
    else:
        # ── Save campaign config for auto-followup scheduler to reuse ──
        save_json(AUTO_FOLLOWUP_FILE, {
            "subject":              subject,
            "body":                 body,
            "cc":                   cc,
            "bcc":                  bcc,
            "minD":                 minD,
            "maxD":                 maxD,
            "thread_opt":           thread_opt,
            "sender_name":          sender_name,
            "selected_sender":      final_sender,
            "selected_senders_str": final_senders_str,
            "followup_days":        followup_days,
            "followup_unit":        followup_unit,
            "followup_time":        followup_time,
            "signature_html":       signature_html,
            "campaign_id":          campaign_id,
            "ab_test_id":           ab_test_id
        })

        global progress
        stop_event.clear()
        progress = {"sent": 0, "total": len(recs), "status": "running",
                    "current_count": 0, "current_email": "Starting..."}
        threading.Thread(
            target=mail_worker,
            args=(subject, body, recs, cc, bcc, minD, maxD,
                  thread_opt, att_path, sender_name),
            kwargs={"selected_sender":      final_sender,
                    "selected_senders_str": final_senders_str,
                    "followup_days":        followup_days,
                    "followup_unit":        followup_unit,
                    "followup_time":        followup_time,
                    "signature_html":       signature_html,
                    "campaign_id":          campaign_id,
                    "ab_test_id":           ab_test_id},
            daemon=True
        ).start()
        return {"status": "started", "campaign_id": campaign_id, "ab_test_id": ab_test_id}


# ═══════════════════════════════════════════════
#  AUTO FOLLOW-UP SCHEDULER  (v5 NEW)
# ═══════════════════════════════════════════════

_auto_followup_job_id = "auto_followup_check"
AUTO_FU_LOCK_FILE     = "auto_followup.lock"

def _auto_followup_worker():
    """
    Background job: check contact_status for contacts whose
    next_followup_dt has passed and send their next follow-up.
    Uses saved config from AUTO_FOLLOWUP_FILE.
    
    Includes a file-based lock to prevent overlapping runs.
    """
    # ── Concurrency Control: Acquire Lock ──
    if os.path.exists(AUTO_FU_LOCK_FILE):
        # Stale lock check (e.g., 30 mins)
        if (time.time() - os.path.getmtime(AUTO_FU_LOCK_FILE)) > 1800:
            print("[AutoFU] Stale lock found. Removing...")
            try: os.remove(AUTO_FU_LOCK_FILE)
            except: pass
        else:
            print("[AutoFU] Job already running. Skipping.")
            return

    try:
        with open(AUTO_FU_LOCK_FILE, "w") as f:
            f.write(str(os.getpid()))
    except Exception as e:
        print(f"[AutoFU] Lock creation failed: {e}")
        return

    try:
        # ── v7: Check if auto follow-up is enabled in settings ──
        settings = load_app_settings()
        if not settings.get("auto_followup_enabled", False):
            print("[AutoFU] Disabled in app settings. Skipping run.")
            return

        config = load_json(AUTO_FOLLOWUP_FILE, {})
        if not config:
            print("[AutoFU] No config found. Run a campaign first.")
            return

        contact_status = load_contacts()
        now_str        = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        now_dt         = datetime.now()

        due_contacts = []
        for email, info in contact_status.items():
            cur = info.get("status", "")
            if cur in CLOSED_STATUSES or cur == "":
                continue   # skip closed / not-yet-approached
            # Is next follow-up due?
            nfd = info.get("next_followup_dt", "")
            if not nfd:
                continue
            try:
                nfd_dt = datetime.strptime(nfd, '%Y-%m-%d %H:%M:%S')
            except ValueError:
                try:
                    nfd_dt = datetime.strptime(nfd, '%Y-%m-%d')
                except ValueError:
                    continue
            if now_dt >= nfd_dt:
                due_contacts.append({
                    "email":      email,
                    "website":    info.get("website", ""),
                    "row":        info.get("row"),
                    "sheet_id":   info.get("sheet_id", ""),
                    "sheet_name": info.get("sheet_name", "Sheet1"),
                    "status":     cur,
                })

        if not due_contacts:
            print(f"[AutoFU] {now_str} — No contacts due for follow-up.")
            return

        print(f"[AutoFU] {now_str} — {len(due_contacts)} contact(s) due. Sending follow-ups...")

        mail_worker(
            subject_default      = config.get("subject", ""),
            body_default         = config.get("body", ""),
            recipients           = due_contacts,
            cc                   = config.get("cc", ""),
            bcc                  = config.get("bcc", ""),
            min_d                = config.get("minD", 10),
            max_d                = config.get("maxD", 40),
            thread_opt           = config.get("thread_opt", "same"),
            attachment_path      = None,
            sender_name          = config.get("sender_name", ""),
            custom_log           = "scheduled_logs/auto_followup_log.csv",
            selected_sender      = config.get("selected_sender", ""),
            selected_senders_str = config.get("selected_senders_str", ""),
            followup_days        = config.get("followup_days", 2),
            followup_unit        = config.get("followup_unit", "days"),
            followup_time        = config.get("followup_time", "09:00"),
            signature_html       = config.get("signature_html", ""),
            campaign_id          = config.get("campaign_id"),
            ab_test_id           = config.get("ab_test_id"),
        )
    finally:
        # ── Release Lock ──
        try: os.remove(AUTO_FU_LOCK_FILE)
        except: pass


@app.post("/setup-auto-followup/")
def setup_auto_followup(
    enabled:          bool = Form(False),
    check_every_min:  int  = Form(60),     # how often to check (minutes)
):
    """
    Enable/disable the automatic follow-up scheduler.
    - enabled=true  → starts a recurring APScheduler job
    - enabled=false → stops the job

    The follow-up timing (days/minutes) is taken from the last
    campaign config (saved automatically when you press Send Now).

    For TESTING: set followup_unit='minutes' in your campaign,
    then set check_every_min=10.
    """
    global _auto_followup_job_id

    # Stop existing job if any
    try:
        if scheduler.get_job(_auto_followup_job_id):
            scheduler.remove_job(_auto_followup_job_id)
            print(f"[AutoFU] Removed existing job.")
    except Exception:
        pass

    if enabled:
        scheduler.add_job(
            _auto_followup_worker,
            trigger='interval',
            minutes=check_every_min,
            id=_auto_followup_job_id,
            replace_existing=True,
        )
        print(f"[AutoFU] Started — checking every {check_every_min} min.")
        return {
            "status":          "started",
            "check_every_min": check_every_min,
            "message":         f"Auto follow-up checker har {check_every_min} minute mein run hoga."
        }
    else:
        return {"status": "stopped", "message": "Auto follow-up scheduler band kar diya."}


@app.get("/auto-followup-status/")
def auto_followup_status():
    """Current auto-followup scheduler status + config."""
    job    = scheduler.get_job(_auto_followup_job_id)
    config = load_json(AUTO_FOLLOWUP_FILE, {})
    return {
        "enabled":        job is not None,
        "next_run":       str(job.next_run_time) if job else None,
        "campaign_config": {
            "followup_days":  config.get("followup_days", 2),
            "followup_unit":  config.get("followup_unit", "days"),
            "thread_opt":     config.get("thread_opt", "same"),
            "selected_sender":config.get("selected_sender", ""),
        }
    }


# ═══════════════════════════════════════════════
#  v7 — APP SETTINGS (Auto Follow-up toggle persist)
# ═══════════════════════════════════════════════

@app.get("/get-app-settings/")
def get_app_settings_api():
    """Return persistent app settings + live scheduler status."""
    settings  = load_app_settings()
    fu_job    = scheduler.get_job(_auto_followup_job_id)
    scan_job  = scheduler.get_job(_auto_reply_scan_job_id)
    settings["scheduler_running"]      = fu_job is not None
    settings["scheduler_next_run"]     = str(fu_job.next_run_time) if fu_job else None
    settings["reply_scan_running"]     = scan_job is not None
    settings["reply_scan_next_run"]    = str(scan_job.next_run_time) if scan_job else None
    return settings


_auto_reply_scan_job_id = "auto_reply_scan"

@app.post("/save-app-settings/")
def save_app_settings_api(
    auto_followup_enabled:  bool = Form(False),
    check_every_min:        int  = Form(5),
    reply_scan_enabled:     bool = Form(False),
    reply_scan_every_hours: int  = Form(2),
):
    """
    Save persistent settings + start/stop background schedulers.
    v8: Also controls auto reply scanner.
    """
    settings = load_app_settings()
    settings["auto_followup_enabled"]  = auto_followup_enabled
    settings["check_every_min"]        = check_every_min
    settings["reply_scan_enabled"]     = reply_scan_enabled
    settings["reply_scan_every_hours"] = reply_scan_every_hours
    save_app_settings(settings)

    # ── Auto Follow-up Scheduler ──
    try:
        if scheduler.get_job(_auto_followup_job_id):
            scheduler.remove_job(_auto_followup_job_id)
    except Exception:
        pass
    if auto_followup_enabled:
        scheduler.add_job(
            _auto_followup_worker,
            trigger='interval',
            minutes=check_every_min,
            id=_auto_followup_job_id,
            replace_existing=True,
        )
        print(f"[Settings v8] Auto follow-up ENABLED — every {check_every_min} min.")

    # ── Auto Reply Scanner ──
    try:
        if scheduler.get_job(_auto_reply_scan_job_id):
            scheduler.remove_job(_auto_reply_scan_job_id)
    except Exception:
        pass
    if reply_scan_enabled:
        scheduler.add_job(
            lambda: scan_replies_all_sheets(),
            trigger='interval',
            hours=reply_scan_every_hours,
            id=_auto_reply_scan_job_id,
            replace_existing=True,
        )
        print(f"[Settings v8] Auto reply scan ENABLED — every {reply_scan_every_hours}h.")

    return {
        "status":  "saved",
        "message": (
            f"Follow-up: {'ON' if auto_followup_enabled else 'OFF'} "
            f"({check_every_min} min) | "
            f"Reply scan: {'ON' if reply_scan_enabled else 'OFF'} "
            f"({reply_scan_every_hours}h)"
        ),
    }


# ═══════════════════════════════════════════════
#  v7 — SENDER PROFILES
# ═══════════════════════════════════════════════

@app.get("/get-sender-profiles/")
def get_sender_profiles():
    """
    Per-sender performance — v7.5 Enhanced with Health Metrics.
    Primary data source: SQLite (accurate counters for health).
    Secondary: mail_logs.csv (for activity timeline).
    """
    profiles       = load_sender_profiles() # This loads from SQLite
    signatures     = load_signatures()
    contact_status = load_contacts()
    smtp_accounts  = load_smtp_accounts()
    
    # Map for contact counts
    sender_contacts = {}
    for email, info in contact_status.items():
        sender = info.get("locked_sender", "")
        if not sender: continue
        if sender not in sender_contacts: sender_contacts[sender] = []
        sender_contacts[sender].append(info)

    result = []
    for email, p in profiles.items():
        contacts   = sender_contacts.get(email, [])
        total_c    = len(contacts)
        replied_c  = sum(1 for c in contacts if c.get("status") == "Replied")
        pending_c  = sum(1 for c in contacts if c.get("status") not in CLOSED_STATUSES and c.get("status") != "")
        noreply_c  = sum(1 for c in contacts if c.get("status") == "No Replies")
        
        # Calculate rates
        total_sent = p.get("total_sent", 0)
        hard_b     = p.get("hard_bounce_count", 0)
        soft_b     = p.get("soft_bounce_count", 0)
        spam_c     = p.get("spam_complaint_count", 0)
        
        bounce_rate = round(((hard_b + soft_b) / max(total_sent, 1)) * 100, 2)
        spam_rate   = round((spam_c / max(total_sent, 1)) * 100, 2)
        reply_rate  = round((replied_c / max(total_c, 1)) * 100, 1) if total_c > 0 else 0.0

        # Sheet info with names
        sheet_info = []
        connected_sheets = p.get("connected_sheets", [])
        for sid in connected_sheets:
            sname = next(
                (info.get("sheet_name", "") for _, info in contact_status.items()
                 if info.get("sheet_id") == sid and info.get("locked_sender") == email), ""
            )
            sheet_info.append({"id": sid, "name": sname or sid[:20] + "…"})

        result.append({
            "email":                email,
            "is_active":            email in smtp_accounts,
            "total_sent":           total_sent,
            "today_sent":           p.get("today_sent", 0),
            "success_count":        p.get("success_count", 0),
            "fail_count":           p.get("fail_count", 0),
            "hard_bounce_count":    hard_b,
            "soft_bounce_count":    soft_b,
            "spam_complaint_count": spam_c,
            "bounce_rate":          bounce_rate,
            "spam_rate":            spam_rate,
            "connected_sheets":     connected_sheets,
            "sheet_info":           sheet_info,
            "first_activity":       p.get("first_activity"),
            "last_activity":        p.get("last_activity"),
            "signature":            signatures.get(email, ""),
            "has_signature":        bool(signatures.get(email, "").strip()),
            "total_contacts":       total_c,
            "replied_contacts":     replied_c,
            "pending_contacts":     pending_c,
            "noreply_contacts":     noreply_c,
            "reply_rate":           reply_rate,
        })

    # Include accounts not yet in profiles
    for email in smtp_accounts:
        if email not in profiles:
            result.append({
                "email": email, "is_active": True, "total_sent": 0, "today_sent": 0,
                "success_count": 0, "fail_count": 0, "hard_bounce_count": 0,
                "soft_bounce_count": 0, "spam_complaint_count": 0,
                "bounce_rate": 0.0, "spam_rate": 0.0, "connected_sheets": [], "sheet_info": [],
                "first_activity": "", "last_activity": "", "signature": signatures.get(email, ""),
                "has_signature": bool(signatures.get(email, "").strip()),
                "total_contacts": 0, "replied_contacts": 0, "pending_contacts": 0,
                "noreply_contacts": 0, "reply_rate": 0.0
            })

    result.sort(key=lambda x: (-x["total_sent"], x["email"]))
    return result


@app.get("/get-sender-health/{email}")
def get_sender_health(email: str):
    """
    Detailed health metrics for a specific sender.
    """
    profiles = load_sender_profiles()
    if email not in profiles:
        raise HTTPException(404, detail="Sender profile not found")
        
    p = profiles[email]
    total_sent = p.get("total_sent", 0)
    hard_b = p.get("hard_bounce_count", 0)
    soft_b = p.get("soft_bounce_count", 0)
    spam_c = p.get("spam_complaint_count", 0)
    
    bounce_rate = (hard_b + soft_b) / max(total_sent, 1)
    spam_rate = spam_c / max(total_sent, 1)
    
    # Health score calculation (0-100)
    # Penalize heavily for spam (1 spam = -10 points)
    # Penalize for hard bounces (1 hard bounce = -5 points)
    # Soft bounces (1 soft bounce = -1 point)
    score = 100 - (spam_c * 10) - (hard_b * 5) - (soft_b * 1)
    score = max(0, min(100, score))
    
    status = "Healthy"
    if score < 70: status = "At Risk"
    if score < 40: status = "Poor"
    if score < 10: status = "Critical"

    return {
        "email": email,
        "health_score": score,
        "health_status": status,
        "metrics": {
            "total_sent": total_sent,
            "success": p.get("success_count", 0),
            "failed": p.get("fail_count", 0),
            "hard_bounces": hard_b,
            "soft_bounces": soft_b,
            "spam_complaints": spam_c,
            "bounce_rate": round(bounce_rate * 100, 2),
            "spam_rate": round(spam_rate * 100, 2)
        },
        "recommendations": [
            "Reduce sending volume" if score < 70 else "Volume is fine",
            "Verify email addresses before sending" if hard_b > 0 else "Address quality is good",
            "Improve content to avoid spam filters" if spam_c > 0 else "Content quality is good"
        ]
    }


@app.post("/trigger-auto-followup-now/")
def trigger_auto_followup_now():
    """
    Manually trigger an auto-followup check right now (for testing).
    Does NOT wait for the scheduler interval.
    """
    threading.Thread(target=_auto_followup_worker, daemon=True).start()
    return {"status": "triggered", "message": "Auto follow-up check abhi start ho gaya."}


@app.get("/get-scheduled-jobs/")
def list_jobs():
    return get_jobs()

@app.get("/download-scheduled-log/{job_id}")
def download_sch_log(job_id: str):
    jobs = get_jobs()
    job  = next((j for j in jobs if j['id'] == job_id), None)
    if job and 'log_file' in job and os.path.exists(job['log_file']):
        return FileResponse(job['log_file'], media_type='text/csv',
                            filename=f"{job['campaign_name']}_log.csv")
    raise HTTPException(404, detail="Log not found")

@app.get("/clear-job/{job_id}")
def clear_job(job_id: str):
    save_jobs([j for j in get_jobs() if j['id'] != job_id])
    return {"status": "cleared"}

@app.get("/get-progress/")
def get_prog():
    return progress

@app.get("/stop-campaign/")
def stop():
    stop_event.set()
    progress["status"] = "stopped"
    return {"status": "stopped"}

@app.get("/download-logs/")
def download_main():
    if os.path.exists(LOG_FILE):
        return FileResponse(LOG_FILE, media_type='text/csv',
                            filename=f"mail_logs_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv")
    raise HTTPException(404, detail="No logs found")

@app.post("/preview-contacts/")
async def preview(file: UploadFile = File(...)):
    path = f"uploads/{file.filename}"
    with open(path, "wb") as b:
        b.write(await file.read())
    df = pd.read_csv(path) if path.endswith('.csv') else pd.read_excel(path)
    df = df.fillna("")
    return {"preview_data": [
        {
            "website": str(r[df.columns[0]]) if len(df.columns) > 0 else "",
            "email":   str(r[df.columns[1]]) if len(df.columns) > 1 else "",
        }
        for _, r in df.iterrows()
    ]}

@app.get("/get-contact-status/")
def get_contact_status(sheet_id: str = ""):
    contact_status = load_contacts()
    if sheet_id:
        return {k: v for k, v in contact_status.items()
                if v.get("sheet_id") == sheet_id}
    return contact_status

@app.get("/get-ab-results/{test_id}")
def get_ab_test_results(test_id: str):
    """
    Returns statistics for a specific A/B test.
    """
    results = get_ab_results(test_id)
    contact_status = load_contacts()
    
    # Replies per variant
    replies = {"A": 0, "B": 0}
    for info in contact_status.values():
        if info.get("ab_test_id") == test_id and info.get("status") == "Replied":
            variant = info.get("ab_variant")
            if variant in replies:
                replies[variant] += 1
                
    results["replies"] = replies
    return results

@app.get("/get-campaign-stats/{campaign_id}")
def get_campaign_stats(campaign_id: str):
    """
    Returns overall stats for a campaign, including A/B results if applicable.
    """
    campaign = load_campaign(campaign_id)
    if not campaign:
        raise HTTPException(404, detail="Campaign not found")
        
    # Find A/B test for this campaign
    with get_db_connection() as conn:
        ab_test = conn.execute("SELECT id FROM ab_tests WHERE campaign_id = ?", (campaign_id,)).fetchone()
    
    ab_results = None
    if ab_test:
        ab_results = get_ab_test_results(ab_test["id"])
        
    # Overall stats from contacts
    contact_status = load_contacts()
    # Note: This is a bit inefficient for many contacts, but works for now.
    # In a production app, we'd use a SQL query.
    campaign_contacts = [v for v in contact_status.values() if v.get("sheet_id") in campaign.get("connected_sheets", [])]
    
    total = len(campaign_contacts)
    replied = sum(1 for c in campaign_contacts if c.get("status") == "Replied")
    
    return {
        "campaign": campaign,
        "total_contacts": total,
        "replied_contacts": replied,
        "reply_rate": (replied / total * 100) if total > 0 else 0,
        "ab_test_results": ab_results
    }

@app.get("/status-summary/")
def status_summary(sheet_id: str = ""):
    contact_status = load_contacts()
    data    = [v for v in contact_status.values()
               if not sheet_id or v.get("sheet_id") == sheet_id]
    summary = {}
    for s in STATUS_CHAIN + ["Replied", "No Replies", ""]:
        count = sum(1 for d in data if d.get("status", "") == s)
        if count:
            summary[s or "Not Started"] = count
    return {"summary": summary, "total": len(data)}


# ═══════════════════════════════════════════════
#  REPORTING & DASHBOARD ENDPOINTS  (v6)
# ═══════════════════════════════════════════════

def _read_all_logs() -> list:
    """
    mail_logs.csv se saari rows read karo.
    Multiple encodings try karta hai — Windows mein special chars handle karta hai.
    """
    rows = []
    if not os.path.exists(LOG_FILE):
        return rows

    # Try encodings in order — utf-8-sig handles BOM, latin-1 handles Windows special chars
    for enc in ('utf-8-sig', 'utf-8', 'latin-1', 'cp1252'):
        try:
            with open(LOG_FILE, 'r', newline='', encoding=enc) as f:
                reader = csv.DictReader(f)
                rows = [dict(row) for row in reader]
            print(f"[Stats] CSV read OK with encoding={enc}, rows={len(rows)}")
            return rows
        except UnicodeDecodeError:
            continue
        except Exception as e:
            print(f"[Stats] CSV read error ({enc}): {e}")
            break
    return rows


def _parse_nfd(nfd: str):
    """next_followup_dt string ko datetime object mein parse karo. None on failure."""
    for fmt in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%d'):
        try:
            return datetime.strptime(nfd[:len(fmt)].strip(), fmt)
        except (ValueError, TypeError):
            continue
    return None


@app.get("/get-stats")
def get_stats():
    """
    Dashboard — Daily Stats + Sender-wise Breakdown
    Returns:
      - today_sent, today_success, today_failed
      - total_all_time
      - sender_stats: per-sender sent count, today count, success/fail
      - recent_activities: last 30 rows (newest first)
    """
    today_str  = datetime.now().strftime('%Y-%m-%d')
    all_rows   = _read_all_logs()

    today_sent = 0; today_success = 0; today_failed = 0
    sender_map = {}   # sender_email → {total, today, success, failed}

    for r in all_rows:
        sender  = r.get("Sender ID", "").strip()
        status  = r.get("Send Status", "").strip().lower()
        is_fail = "fail" in status or "skip" in status
        date_col = r.get("Date Sent", "")
        is_today = date_col.startswith(today_str)

        # Per-sender aggregation
        if sender:
            if sender not in sender_map:
                sender_map[sender] = {"total": 0, "today": 0, "success": 0, "failed": 0}
            sender_map[sender]["total"] += 1
            if is_today:
                sender_map[sender]["today"] += 1
            if is_fail:
                sender_map[sender]["failed"] += 1
            else:
                sender_map[sender]["success"] += 1

        # Overall today counts
        if is_today:
            today_sent += 1
            if is_fail: today_failed += 1
            else:        today_success += 1

    # Sort sender_map by total desc
    sender_stats = [
        {"sender": s, **v}
        for s, v in sorted(sender_map.items(), key=lambda x: -x[1]["total"])
    ]

    return {
        "today_sent":        today_sent,
        "today_success":     today_success,
        "today_failed":      today_failed,
        "total_all_time":    len(all_rows),
        "sender_stats":      sender_stats,
        "recent_activities": all_rows[-30:][::-1],   # last 30, newest first
    }


@app.get("/get-forecast")
def get_forecast():
    """
    Dashboard — 7-Day Follow-up Forecast (v6)
    Each day bucket now includes:
      - count, contacts list
      - sender_breakdown: {sender: count}
      - stage_breakdown:  {status: count}
    Also returns:
      - sender_pending: per-sender pending follow-up counts
      - status_summary: overall stage distribution
    """
    contact_status = load_contacts()
    now   = datetime.now()
    today = now.date()

    # Build 8-day buckets (today + 7 days)
    buckets = {}
    for i in range(8):
        d = (today + timedelta(days=i)).strftime('%Y-%m-%d')
        buckets[d] = []

    pending_total   = 0
    status_summary  = {}
    sender_pending  = {}   # sender → count of pending follow-ups

    for email, info in contact_status.items():
        cur    = info.get("status", "")
        sender = info.get("locked_sender", "Unknown")

        if cur in CLOSED_STATUSES or cur == "":
            continue

        # Overall status distribution
        status_summary[cur] = status_summary.get(cur, 0) + 1

        # Sender pending count
        sender_pending[sender] = sender_pending.get(sender, 0) + 1

        nfd = info.get("next_followup_dt", "")
        if not nfd:
            ls = info.get("last_sent", "")
            if ls:
                try:
                    nfd = (datetime.strptime(ls, '%Y-%m-%d') + timedelta(days=2)).strftime('%Y-%m-%d %H:%M:%S')
                except ValueError:
                    nfd = ""
        if not nfd:
            continue

        nfd_dt = _parse_nfd(nfd)
        if not nfd_dt:
            continue
        nfd_date = nfd_dt.date()

        contact_entry = {
            "email":    email,
            "website":  info.get("website", ""),
            "data_label": info.get("data_label", ""),
            "status":   cur,
            "next_status": next_status(cur),
            "due":      nfd[:16],
            "sender":   sender,
            "is_overdue": nfd_dt < now,
        }

        bucket_key = nfd_date.strftime('%Y-%m-%d')
        if bucket_key in buckets:
            buckets[bucket_key].append(contact_entry)
            pending_total += 1
        elif nfd_date < today:
            # Overdue → goes into today
            today_key = today.strftime('%Y-%m-%d')
            buckets[today_key].append({**contact_entry, "due": nfd[:16] + " ⚠️"})
            pending_total += 1

    # Build forecast list with breakdowns
    forecast = []
    for d, contacts in sorted(buckets.items()):
        # Per-sender breakdown for this day
        s_breakdown = {}
        for c in contacts:
            s = c["sender"] or "Unknown"
            s_breakdown[s] = s_breakdown.get(s, 0) + 1

        # Per-stage breakdown for this day
        st_breakdown = {}
        for c in contacts:
            st = c["next_status"]
            st_breakdown[st] = st_breakdown.get(st, 0) + 1

        forecast.append({
            "date":             d,
            "label":            "Today"    if d == today.strftime('%Y-%m-%d')
                                else "Tomorrow" if d == (today + timedelta(days=1)).strftime('%Y-%m-%d')
                                else datetime.strptime(d, '%Y-%m-%d').strftime('%a, %d %b'),
            "count":            len(contacts),
            "contacts":         contacts[:15],   # max 15 per day
            "sender_breakdown": s_breakdown,
            "stage_breakdown":  st_breakdown,
        })

    # Sort sender_pending by count desc
    sender_pending_list = [
        {"sender": s, "pending": c}
        for s, c in sorted(sender_pending.items(), key=lambda x: -x[1])
    ]

    return {
        "forecast":           forecast,
        "pending_total":      pending_total,
        "status_summary":     status_summary,
        "sender_pending":     sender_pending_list,
        "generated_at":       now.strftime('%Y-%m-%d %H:%M:%S'),
    }


@app.get("/get-followup-schedule")
def get_followup_schedule():
    """
    Returns all pending follow-ups with exact scheduled date+time.
    Explains what Auto Follow-up Scheduler does.
    """
    contact_status = load_contacts()
    smtp_accounts  = load_smtp_accounts()
    now            = datetime.now()
    settings       = load_app_settings()
    job            = scheduler.get_job(_auto_followup_job_id)

    all_pending  = []
    due_now      = []
    upcoming_24h = []
    future       = []

    for email, info in contact_status.items():
        cur = info.get("status", "")
        if cur in CLOSED_STATUSES or cur == "":
            continue
        nfd    = info.get("next_followup_dt", "")
        nfd_dt = _parse_nfd(nfd) if nfd else None
        sender = info.get("locked_sender", "")
        entry  = {
            "email":          email,
            "website":        info.get("website", ""),
            "data_label":     info.get("data_label", ""),
            "current_status": cur,
            "next_mail":      next_status(cur),
            "scheduled_at":   nfd_dt.strftime("%Y-%m-%d %H:%M") if nfd_dt else "Not set",
            "locked_sender":  sender,
            "sender_active":  sender in smtp_accounts,
            "has_body":       bool(info.get(STATUS_TO_BODY_KEY.get(cur, "approach_body"), "")),
        }
        if nfd_dt:
            delta = (nfd_dt - now).total_seconds()
            if delta <= 0:
                entry["status_label"] = "⚠️ Overdue"
                due_now.append(entry)
            elif delta <= 86400:
                entry["status_label"] = f"🕐 In {int(delta//3600)}h {int((delta%3600)//60)}m"
                upcoming_24h.append(entry)
            else:
                days = int(delta // 86400)
                entry["status_label"] = f"📅 In {days} day{'s' if days>1 else ''}"
                future.append(entry)
        else:
            entry["status_label"] = "❓ No date set"
            all_pending.append(entry)

    all_contacts = due_now + upcoming_24h + future + all_pending
    return {
        "scheduler_enabled":  settings.get("auto_followup_enabled", False),
        "check_every_min":    settings.get("check_every_min", 5),
        "next_check":         str(job.next_run_time)[:16] if job else "Not running",
        "due_now_count":      len(due_now),
        "upcoming_24h_count": len(upcoming_24h),
        "future_count":       len(future),
        "total_pending":      len(all_contacts),
        "contacts":           all_contacts,
        "explanation": (
            f"Auto Follow-up Scheduler background mein chalta hai. "
            f"Har {settings.get('check_every_min', 5)} minute mein check karta hai ki kaunse "
            "contacts ka next_followup_dt aa gaya hai. "
            "Jo contacts due ho jaate hain unhe automatically unke locked sender se "
            "next follow-up mail jaata hai. Aapko kuch manually nahi karna."
        ),
    }


@app.get("/get-scheduled-followups")
def get_scheduled_followups():
    """
    v6: All pending follow-ups with full details.
    Grouped by sender for easy scheduler visibility.
    """
    contact_status = load_contacts()
    now = datetime.now()

    result = []
    for email, info in contact_status.items():
        cur = info.get("status", "")
        if cur in CLOSED_STATUSES or cur == "":
            continue

        nfd    = info.get("next_followup_dt", "")
        nfd_dt = _parse_nfd(nfd) if nfd else None

        is_overdue = (nfd_dt < now) if nfd_dt else False

        result.append({
            "email":          email,
            "website":        info.get("website", ""),
            "data_label":     info.get("data_label", ""),
            "current_status": cur,
            "next_status":    next_status(cur),
            "scheduled_at":   nfd[:16] if nfd else "—",
            "locked_sender":  info.get("locked_sender", ""),
            "is_overdue":     is_overdue,
            "has_body":       bool(info.get(
                STATUS_TO_BODY_KEY.get(cur, "approach_body"), ""
            )),
        })

    # Sort: overdue first, then by scheduled time
    result.sort(key=lambda x: (not x["is_overdue"], x["scheduled_at"]))

    # Group by sender
    by_sender = {}
    for r in result:
        s = r["locked_sender"] or "Unknown"
        if s not in by_sender:
            by_sender[s] = {"sender": s, "total": 0, "overdue": 0, "contacts": []}
        by_sender[s]["total"]   += 1
        by_sender[s]["overdue"] += int(r["is_overdue"])
        by_sender[s]["contacts"].append(r)

    return {
        "followups":  result,
        "total":      len(result),
        "overdue":    sum(1 for r in result if r["is_overdue"]),
        "by_sender":  list(by_sender.values()),
    }

# ═══════════════════════════════════════════════
#  SERVE FRONTEND (React build from ./static)
# ═══════════════════════════════════════════════

STATIC_DIR = os.path.join(os.path.dirname(__file__), "static")

# API route prefixes — ye kabhi static se serve nahi honge
_API_PREFIXES = (
    "/get-", "/post-", "/add-", "/save-", "/remove-", "/refresh-",
    "/fetch-", "/scan-", "/start-", "/stop-", "/trigger-", "/setup-",
    "/auto-", "/check-", "/delete-", "/download-", "/clear-",
    "/status-", "/preview-", "/migrate-",
)

if os.path.isdir(STATIC_DIR):
    app.mount("/static",
              StaticFiles(directory=os.path.join(STATIC_DIR, "static")),
              name="static-assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str):
        # Never serve static for API-like paths
        if any(("/" + full_path).startswith(p) for p in _API_PREFIXES):
            from fastapi import Response
            return Response(status_code=404, content="Not found")
        file_path = os.path.join(STATIC_DIR, full_path)
        if full_path and os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(STATIC_DIR, "index.html"))



@app.on_event("startup")
def startup_event():
    if PUBSUB_ENABLED:
        threading.Thread(target=_setup_all_watches_impl, daemon=True).start()

if __name__ == "__main__":
    # ── v7: Restore auto follow-up scheduler state from saved settings ──
    def _restore_scheduler_on_startup():
        settings = load_app_settings()
        # ── Auto Follow-up ──
        if settings.get("auto_followup_enabled", False):
            interval = settings.get("check_every_min", 5)
            try:
                scheduler.add_job(
                    _auto_followup_worker,
                    trigger='interval',
                    minutes=interval,
                    id=_auto_followup_job_id,
                    replace_existing=True,
                )
                print(f"[Startup v8] Auto follow-up restored — every {interval} min.")
            except Exception as e:
                print(f"[Startup v8] Follow-up restore failed: {e}")
        else:
            print("[Startup v8] Auto follow-up: OFF")

        # ── Auto Reply Scanner ──
        if settings.get("reply_scan_enabled", False):
            hours = settings.get("reply_scan_every_hours", 2)
            try:
                scheduler.add_job(
                    lambda: scan_replies_all_sheets(),
                    trigger='interval',
                    hours=hours,
                    id=_auto_reply_scan_job_id,
                    replace_existing=True,
                )
                print(f"[Startup v8] Auto reply scan restored — every {hours}h.")
            except Exception as e:
                print(f"[Startup v8] Reply scan restore failed: {e}")
        else:
            print("[Startup v8] Auto reply scan: OFF")

    _restore_scheduler_on_startup()
    uvicorn.run(app, host="127.0.0.1", port=8000)