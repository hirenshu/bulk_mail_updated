import sqlite3
import threading
import json
import os
from contextlib import contextmanager
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(__file__), "mail_agent.db")
db_lock = threading.Lock()

def get_contact_by_email_and_sheet(email: str, sheet_id: str):
    """Return contact dict for the specific email and sheet_id, or None."""
    with get_db_connection() as conn:
        row = conn.execute(
            "SELECT * FROM contacts WHERE email = ? AND sheet_id = ?",
            (email, sheet_id)
        ).fetchone()
        return dict(row) if row else None

def get_contact_sheet_ids(email: str) -> list:
    """Return list of sheet_ids for the given email."""
    with get_db_connection() as conn:
        rows = conn.execute(
            "SELECT sheet_id FROM contacts WHERE email = ?", (email,)
        ).fetchall()
        return [row["sheet_id"] for row in rows]



def init_db():
    """Initialize the database with WAL mode and create tables."""
    with db_lock:
        conn = sqlite3.connect(DB_PATH)
        conn.execute("PRAGMA journal_mode=WAL;")
        cursor = conn.cursor()

        # smtp_accounts table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS smtp_accounts (
                email TEXT PRIMARY KEY,
                app_password TEXT NOT NULL
            )
        """)

        # signatures table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS signatures (
                email TEXT PRIMARY KEY,
                signature TEXT
            )
        """)

        # sender_profiles table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS sender_profiles (
                email TEXT PRIMARY KEY,
                total_sent INTEGER DEFAULT 0,
                today_sent INTEGER DEFAULT 0,
                today_date TEXT,
                success_count INTEGER DEFAULT 0,
                fail_count INTEGER DEFAULT 0,
                hard_bounce_count INTEGER DEFAULT 0,
                soft_bounce_count INTEGER DEFAULT 0,
                spam_complaint_count INTEGER DEFAULT 0,
                connected_sheets TEXT, -- JSON stringified list
                first_activity TEXT,
                last_activity TEXT
            )
        """)

        # sheets_registry table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS sheets_registry (
                sheet_id TEXT PRIMARY KEY,
                url TEXT,
                tab TEXT,
                label TEXT,
                added_at TEXT,
                last_fetched TEXT,
                contacts_loaded INTEGER DEFAULT 0
            )
        """)

        # contacts table (formerly contact_status.json)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS contacts (
                email TEXT,
                sheet_id TEXT,
                status TEXT DEFAULT '',
                last_sent TEXT,
                next_followup_dt TEXT,
                row INTEGER,
                sheet_name TEXT,
                website TEXT,
                locked_sender TEXT,
                thread_id TEXT,
                data_label TEXT,
                approach_body TEXT,
                subject TEXT,
                fu1_body TEXT,
                fu2_body TEXT,
                fu3_body TEXT,
                fu4_body TEXT,
                ab_test_id TEXT,
                ab_variant TEXT,
                PRIMARY KEY (email, sheet_id)
            )
        """)

        # thread_map table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS thread_map (
                email TEXT PRIMARY KEY,
                first_msg_id TEXT,
                all_msg_ids TEXT, -- JSON stringified list
                website TEXT
            )
        """)

        # gmail_watches table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS gmail_watches (
                email TEXT PRIMARY KEY,
                history_id TEXT,
                expiry INTEGER
            )
        """)

        # campaigns table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS campaigns (
                id TEXT PRIMARY KEY,
                name TEXT,
                subject TEXT,
                body TEXT,
                cc TEXT,
                bcc TEXT,
                min_delay INTEGER,
                max_delay INTEGER,
                thread_opt TEXT,
                sender_name TEXT,
                selected_sender TEXT,
                selected_senders_str TEXT,
                followup_days INTEGER,
                followup_unit TEXT,
                followup_time TEXT,
                signature_html TEXT,
                status TEXT,
                created_at TEXT
            )
        """)

        # ab_tests table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS ab_tests (
                id TEXT PRIMARY KEY,
                campaign_id TEXT,
                name TEXT,
                variant_a_subject TEXT,
                variant_a_body TEXT,
                variant_b_subject TEXT,
                variant_b_body TEXT,
                distribution TEXT, -- JSON: {"A": 50, "B": 50}
                created_at TEXT,
                FOREIGN KEY (campaign_id) REFERENCES campaigns (id)
            )
        """)

        # ab_assignments table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS ab_assignments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                test_id TEXT,
                recipient_email TEXT,
                variant TEXT, -- 'A' or 'B'
                assigned_at TEXT,
                FOREIGN KEY (test_id) REFERENCES ab_tests (id)
            )
        """)

        # tracking_pixels table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS tracking_pixels (
                pixel_id TEXT PRIMARY KEY,
                campaign_id TEXT,
                test_id TEXT, -- NULL for non-A/B
                variant TEXT, -- NULL for non-A/B
                recipient_email TEXT,
                opened_at TEXT, -- NULL until opened
                created_at TEXT,
                FOREIGN KEY (campaign_id) REFERENCES campaigns (id),
                FOREIGN KEY (test_id) REFERENCES ab_tests (id)
            )
        """)

        conn.commit()
        conn.close()

@contextmanager
def get_db_connection():
    """Thread-safe database connection context manager."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()

# ── Campaigns CRUD ────────────────────────────────────

def save_campaign(campaign_data: dict):
    with db_lock, get_db_connection() as conn:
        conn.execute("""
            INSERT INTO campaigns (
                id, name, subject, body, cc, bcc, min_delay, max_delay, 
                thread_opt, sender_name, selected_sender, selected_senders_str,
                followup_days, followup_unit, followup_time, signature_html, 
                status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                status=excluded.status
        """, (
            campaign_data["id"], campaign_data["name"], campaign_data["subject"],
            campaign_data["body"], campaign_data.get("cc", ""), campaign_data.get("bcc", ""),
            campaign_data.get("min_delay", 1), campaign_data.get("max_delay", 5),
            campaign_data.get("thread_opt", "new"), campaign_data.get("sender_name", ""),
            campaign_data.get("selected_sender", ""), campaign_data.get("selected_senders_str", ""),
            campaign_data.get("followup_days", 3), campaign_data.get("followup_unit", "days"),
            campaign_data.get("followup_time", "10:00"), campaign_data.get("signature_html", ""),
            campaign_data.get("status", "pending"), campaign_data.get("created_at", datetime.now().strftime('%Y-%m-%d %H:%M:%S'))
        ))
        conn.commit()

def load_campaign(campaign_id: str):
    with get_db_connection() as conn:
        row = conn.execute("SELECT * FROM campaigns WHERE id = ?", (campaign_id,)).fetchone()
        return dict(row) if row else None

# ── A/B Tests CRUD ────────────────────────────────────

def save_ab_test(test_data: dict):
    with db_lock, get_db_connection() as conn:
        conn.execute("""
            INSERT INTO ab_tests (
                id, campaign_id, name, variant_a_subject, variant_a_body,
                variant_b_subject, variant_b_body, distribution, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            test_data["id"], test_data["campaign_id"], test_data["name"],
            test_data["variant_a_subject"], test_data["variant_a_body"],
            test_data["variant_b_subject"], test_data["variant_b_body"],
            json.dumps(test_data["distribution"]), test_data.get("created_at", datetime.now().strftime('%Y-%m-%d %H:%M:%S'))
        ))
        conn.commit()

def load_ab_test(test_id: str):
    with get_db_connection() as conn:
        row = conn.execute("SELECT * FROM ab_tests WHERE id = ?", (test_id,)).fetchone()
        if row:
            d = dict(row)
            d["distribution"] = json.loads(d["distribution"])
            return d
        return None

def save_ab_assignment(test_id: str, email: str, variant: str):
    with db_lock, get_db_connection() as conn:
        conn.execute("""
            INSERT INTO ab_assignments (test_id, recipient_email, variant, assigned_at)
            VALUES (?, ?, ?, ?)
        """, (test_id, email, variant, datetime.now().strftime('%Y-%m-%d %H:%M:%S')))
        conn.commit()

def load_ab_assignment(test_id: str, email: str):
    with get_db_connection() as conn:
        row = conn.execute("SELECT * FROM ab_assignments WHERE test_id = ? AND recipient_email = ?", (test_id, email)).fetchone()
        return dict(row) if row else None

# ── Tracking Pixels CRUD ──────────────────────────────

def save_tracking_pixel(pixel_id: str, campaign_id: str, test_id: str = None, variant: str = None, recipient_email: str = None):
    with db_lock, get_db_connection() as conn:
        conn.execute("""
            INSERT INTO tracking_pixels (pixel_id, campaign_id, test_id, variant, recipient_email, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (pixel_id, campaign_id, test_id, variant, recipient_email, datetime.now().strftime('%Y-%m-%d %H:%M:%S')))
        conn.commit()

def update_pixel_open(pixel_id: str):
    with db_lock, get_db_connection() as conn:
        conn.execute("UPDATE tracking_pixels SET opened_at = ? WHERE pixel_id = ?", (datetime.now().strftime('%Y-%m-%d %H:%M:%S'), pixel_id))
        conn.commit()

def get_ab_results(test_id: str):
    with get_db_connection() as conn:
        # Opens per variant
        opens = conn.execute("""
            SELECT variant, COUNT(*) as count 
            FROM tracking_pixels 
            WHERE test_id = ? AND opened_at IS NOT NULL 
            GROUP BY variant
        """, (test_id,)).fetchall()
        
        # Total assigned per variant
        assigned = conn.execute("""
            SELECT variant, COUNT(*) as count 
            FROM ab_assignments 
            WHERE test_id = ? 
            GROUP BY variant
        """, (test_id,)).fetchall()
        
        return {
            "opens": {row["variant"]: row["count"] for row in opens},
            "assigned": {row["variant"]: row["count"] for row in assigned}
        }

# ── SMTP Accounts CRUD ────────────────────────────────

def load_smtp_accounts() -> dict:
    with get_db_connection() as conn:
        rows = conn.execute("SELECT email, app_password FROM smtp_accounts").fetchall()
        return {row["email"]: row["app_password"] for row in rows}

def save_smtp_accounts(accounts: dict):
    with db_lock, get_db_connection() as conn:
        conn.execute("DELETE FROM smtp_accounts")
        for email, pwd in accounts.items():
            conn.execute("INSERT INTO smtp_accounts (email, app_password) VALUES (?, ?)", (email, pwd))
        conn.commit()

# ── Signatures CRUD ───────────────────────────────────

def load_signatures() -> dict:
    with get_db_connection() as conn:
        rows = conn.execute("SELECT email, signature FROM signatures").fetchall()
        return {row["email"]: row["signature"] for row in rows}

def save_signatures(sigs: dict):
    with db_lock, get_db_connection() as conn:
        conn.execute("DELETE FROM signatures")
        for email, sig in sigs.items():
            conn.execute("INSERT INTO signatures (email, signature) VALUES (?, ?)", (email, sig))
        conn.commit()

# ── Sender Profiles CRUD ──────────────────────────────

def load_sender_profiles() -> dict:
    with get_db_connection() as conn:
        rows = conn.execute("SELECT * FROM sender_profiles").fetchall()
        profiles = {}
        for row in rows:
            p = dict(row)
            p["connected_sheets"] = json.loads(p["connected_sheets"] or "[]")
            profiles[p["email"]] = p
        return profiles

def save_sender_profiles(profiles: dict):
    with db_lock, get_db_connection() as conn:
        conn.execute("DELETE FROM sender_profiles")
        for email, p in profiles.items():
            conn.execute("""
                INSERT INTO sender_profiles (
                    email, total_sent, today_sent, today_date, success_count, fail_count,
                    hard_bounce_count, soft_bounce_count, spam_complaint_count,
                    connected_sheets, first_activity, last_activity
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                email, p.get("total_sent", 0), p.get("today_sent", 0), p.get("today_date"),
                p.get("success_count", 0), p.get("fail_count", 0),
                p.get("hard_bounce_count", 0), p.get("soft_bounce_count", 0), p.get("spam_complaint_count", 0),
                json.dumps(p.get("connected_sheets", [])),
                p.get("first_activity"), p.get("last_activity")
            ))
        conn.commit()

# ── Sheets Registry CRUD ──────────────────────────────

def load_sheets_registry() -> list:
    with get_db_connection() as conn:
        rows = conn.execute("SELECT * FROM sheets_registry").fetchall()
        return [dict(row) for row in rows]

def save_sheets_registry(sheets: list):
    with db_lock, get_db_connection() as conn:
        conn.execute("DELETE FROM sheets_registry")
        for s in sheets:
            conn.execute("""
                INSERT INTO sheets_registry (
                    sheet_id, url, tab, label, added_at, last_fetched, contacts_loaded
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (
                s.get("sheet_id"), s.get("url"), s.get("tab"), s.get("label"),
                s.get("added_at"), s.get("last_fetched"), s.get("contacts_loaded", 0)
            ))
        conn.commit()

# ── Contacts CRUD (formerly contact_status.json) ──────

def load_contacts() -> dict:
    """Returns same dict structure as contact_status.json for backward compatibility."""
    with get_db_connection() as conn:
        rows = conn.execute("SELECT * FROM contacts").fetchall()
        contacts = {}
        for row in rows:
            c = dict(row)
            # contact_status.json used email as key, but now we have (email, sheet_id)
            # for backward compatibility in main.py, we might need to handle this.
            # However, the user requested load_contacts() to maintain backward compatibility.
            # If multiple sheet_ids exist for the same email, only the last one will be in the dict.
            # This is why the migration script needs to handle composite keys correctly.
            contacts[c["email"]] = c
        return contacts

def save_contacts(contacts_dict: dict):
    """Saves contacts from a dict, maintaining the (email, sheet_id) composite key if present."""
    with db_lock, get_db_connection() as conn:
        # We don't delete all contacts because it's a large table and we usually update/upsert.
        # But to match save_json(CONTACT_STATUS_FILE, contact_status), we'll do an upsert.
        for email, c in contacts_dict.items():
            sheet_id = c.get("sheet_id", "default")
            conn.execute("""
                INSERT INTO contacts (
                    email, sheet_id, status, last_sent, next_followup_dt, row,
                    sheet_name, website, locked_sender, thread_id, data_label,
                    approach_body, subject, fu1_body, fu2_body, fu3_body, fu4_body,
                    ab_test_id, ab_variant
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(email, sheet_id) DO UPDATE SET
                    status=excluded.status, last_sent=excluded.last_sent,
                    next_followup_dt=excluded.next_followup_dt, row=excluded.row,
                    sheet_name=excluded.sheet_name, website=excluded.website,
                    locked_sender=excluded.locked_sender, thread_id=excluded.thread_id,
                    data_label=excluded.data_label, approach_body=excluded.approach_body,
                    subject=excluded.subject, fu1_body=excluded.fu1_body,
                    fu2_body=excluded.fu2_body, fu3_body=excluded.fu3_body,
                    fu4_body=excluded.fu4_body, ab_test_id=excluded.ab_test_id,
                    ab_variant=excluded.ab_variant
            """, (
                email, sheet_id, c.get("status", ""), c.get("last_sent"),
                c.get("next_followup_dt"), c.get("row"), c.get("sheet_name"),
                c.get("website"), c.get("locked_sender"), c.get("thread_id"),
                c.get("data_label"), c.get("approach_body"), c.get("subject"),
                c.get("fu1_body"), c.get("fu2_body"), c.get("fu3_body"), c.get("fu4_body"),
                c.get("ab_test_id"), c.get("ab_variant")
            ))
        conn.commit()

# ── Thread Map CRUD ───────────────────────────────────

def load_thread_map() -> dict:
    with get_db_connection() as conn:
        rows = conn.execute("SELECT * FROM thread_map").fetchall()
        thread_map = {}
        for row in rows:
            t = dict(row)
            t["all_msg_ids"] = json.loads(t["all_msg_ids"] or "[]")
            thread_map[t["email"]] = t
        return thread_map

def save_thread_map(thread_map: dict):
    with db_lock, get_db_connection() as conn:
        conn.execute("DELETE FROM thread_map")
        for email, t in thread_map.items():
            conn.execute("""
                INSERT INTO thread_map (email, first_msg_id, all_msg_ids, website)
                VALUES (?, ?, ?, ?)
            """, (
                email, t.get("first_msg_id"),
                json.dumps(t.get("all_msg_ids", [])),
                t.get("website")
            ))
        conn.commit()

# ── Gmail Watches CRUD ────────────────────────────────

def save_gmail_watch(email: str, history_id: str, expiry: int):
    with db_lock, get_db_connection() as conn:
        conn.execute("""
            INSERT INTO gmail_watches (email, history_id, expiry)
            VALUES (?, ?, ?)
            ON CONFLICT(email) DO UPDATE SET
                history_id=excluded.history_id,
                expiry=excluded.expiry
        """, (email, history_id, expiry))
        conn.commit()

def load_gmail_watch(email: str):
    with get_db_connection() as conn:
        row = conn.execute("SELECT * FROM gmail_watches WHERE email = ?", (email,)).fetchone()
        return dict(row) if row else None

# Initialize database when this module is imported
init_db()
