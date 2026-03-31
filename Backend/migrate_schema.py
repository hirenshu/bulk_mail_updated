import sqlite3
import os

DB_PATH = "mail_agent.db"

def add_column_if_not_exists(cursor, table, column, col_def):
    try:
        cursor.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")
        print(f"✅ Added column {column} to {table}")
    except sqlite3.OperationalError as e:
        if "duplicate column name" in str(e):
            print(f"ℹ️ Column {column} already exists in {table}")
        else:
            print(f"❌ Error adding {column} to {table}: {e}")

def migrate():
    if not os.path.exists(DB_PATH):
        print("Database file not found. Run init_db() first.")
        return

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # 1. contacts table – missing columns
    add_column_if_not_exists(cursor, "contacts", "ab_test_id", "TEXT")
    add_column_if_not_exists(cursor, "contacts", "ab_variant", "TEXT")

    # 2. sender_profiles table – missing health columns
    add_column_if_not_exists(cursor, "sender_profiles", "hard_bounce_count", "INTEGER DEFAULT 0")
    add_column_if_not_exists(cursor, "sender_profiles", "soft_bounce_count", "INTEGER DEFAULT 0")
    add_column_if_not_exists(cursor, "sender_profiles", "spam_complaint_count", "INTEGER DEFAULT 0")

    # 3. Also ensure other potential missing columns (connected_sheets already exists? We added earlier, but safe)
    add_column_if_not_exists(cursor, "sender_profiles", "connected_sheets", "TEXT")  # JSON string
    add_column_if_not_exists(cursor, "sender_profiles", "first_activity", "TEXT")
    add_column_if_not_exists(cursor, "sender_profiles", "last_activity", "TEXT")

    # 4. campaigns, ab_tests, tracking_pixels tables – they are created fresh if missing, but just in case
    # They already exist? If not, we can create them using init_db. But init_db only runs when database is created.
    # To be safe, we call init_db once more (it will not overwrite existing tables).
    from database import init_db
    init_db()   # this will create any missing tables (but won't drop existing)
    print("✅ All tables and columns are now up to date.")

    conn.commit()
    conn.close()
    print("Migration completed.")

if __name__ == "__main__":
    migrate()