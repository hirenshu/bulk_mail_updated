import json
import os
import sqlite3
from database import (
    DB_PATH, save_smtp_accounts, save_signatures,
    save_sender_profiles, save_sheets_registry,
    save_contacts, save_thread_map, init_db
)

# File paths
SMTP_FILE            = "smtp_accounts.json"
SIGNATURES_FILE      = "account_signatures.json"
SENDER_PROFILES_FILE = "sender_profiles.json"
SHEETS_REGISTRY_FILE = "sheets_registry.json"
CONTACT_STATUS_FILE  = "contact_status.json"
THREAD_LOG           = "thread_map.json"

def load_json(path, default):
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except:
            pass
    return default

def migrate():
    print("Starting migration from JSON to SQLite...")
    
    # Initialize DB
    init_db()

    # 1. Migrate SMTP accounts
    print("  - Migrating SMTP accounts...")
    smtp_accounts = load_json(SMTP_FILE, {})
    save_smtp_accounts(smtp_accounts)
    print(f"    - {len(smtp_accounts)} accounts migrated.")

    # 2. Migrate Signatures
    print("  - Migrating signatures...")
    signatures = load_json(SIGNATURES_FILE, {})
    save_signatures(signatures)
    print(f"    - {len(signatures)} signatures migrated.")

    # 3. Migrate Sender Profiles
    print("  - Migrating sender profiles...")
    sender_profiles = load_json(SENDER_PROFILES_FILE, {})
    save_sender_profiles(sender_profiles)
    print(f"    - {len(sender_profiles)} profiles migrated.")

    # 4. Migrate Sheets Registry
    print("  - Migrating sheets registry...")
    sheets_registry_data = load_json(SHEETS_REGISTRY_FILE, {"sheets": []})
    sheets_list = sheets_registry_data.get("sheets", [])
    save_sheets_registry(sheets_list)
    print(f"    - {len(sheets_list)} sheets migrated.")

    # 5. Migrate Contacts
    print("  - Migrating contacts...")
    contact_status = load_json(CONTACT_STATUS_FILE, {})
    # In SQLite, contacts have a composite key (email, sheet_id).
    # contact_status.json was a flat dictionary by email.
    # We'll insert them one by one.
    save_contacts(contact_status)
    print(f"    - {len(contact_status)} contacts migrated.")

    # 6. Migrate Thread Map
    print("  - Migrating thread map...")
    thread_map = load_json(THREAD_LOG, {})
    save_thread_map(thread_map)
    print(f"    - {len(thread_map)} thread mappings migrated.")

    print("\nMigration completed successfully!")

if __name__ == "__main__":
    migrate()
