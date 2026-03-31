import os
import pickle
from googleapiclient.discovery import build
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
import base64
import json

class GmailRotationManager:
    def __init__(self, creds_folder, tokens_folder):
        self.creds_folder = creds_folder
        self.tokens_folder = tokens_folder
        self.services = []
        self._email_service_map = {} # email -> service
        if not os.path.exists(self.tokens_folder):
            os.makedirs(self.tokens_folder)
        self.load_accounts()

    def authenticate_account(self, creds_path, token_path):
        creds = None
        SCOPES = [
            'https://www.googleapis.com/auth/gmail.send',
            'https://www.googleapis.com/auth/gmail.readonly'
        ]

        if os.path.exists(token_path):
            with open(token_path, 'rb') as token:
                creds = pickle.load(token)

        if not creds or not creds.valid:
            if creds and creds.expired and creds.refresh_token:
                creds.refresh(Request())
            else:
                flow = InstalledAppFlow.from_client_secrets_file(creds_path, SCOPES)
                creds = flow.run_local_server(port=0)
            with open(token_path, 'wb') as token:
                pickle.dump(creds, token)

        return build('gmail', 'v1', credentials=creds)

    def load_accounts(self):
        self.services = []
        self._email_service_map = {}
        if not os.path.exists(self.creds_folder):
            return

        for file in sorted(os.listdir(self.creds_folder)):
            if file.endswith(".json") and "client_secret" in file:
                creds_path = os.path.join(self.creds_folder, file)
                token_file = f"token_{file.replace('.json', '.pickle')}"
                token_path = os.path.join(self.tokens_folder, token_file)

                try:
                    service = self.authenticate_account(creds_path, token_path)
                    self.services.append(service)

                    # Extract email from filename: client_secret_<email>.json
                    email = file.replace("client_secret_", "").replace(".json", "").lower()
                    if "@" in email:
                        self._email_service_map[email] = service

                    print(f"Successfully loaded: {file} for {email}")
                except Exception as e:
                    print(f"Failed to load {file}: {e}")

    def get_service_for_email(self, email: str):
        return self._email_service_map.get(email.lower())

    def watch_account(self, email: str, topic_name: str):
        print(f"[Pub/Sub] watch_account called for {email} with topic {topic_name} but not implemented.")
        
        service = self.get_service_for_email(email)
        if not service:
            print(f"[Gmail Watch] No service found for {email}")
            return None

        request = {
            'labelIds': ['INBOX'],
            'topicName': topic_name
        }
        try:
            res = service.users().watch(userId='me', body=request).execute()
            print(f"[Gmail Watch] Success for {email}: {res}")
            return res # historyId, expiration
        except Exception as e:
            print(f"[Gmail Watch ERROR] {email}: {e}")
            return None

    def get_history(self, email: str, start_history_id: str):
        print(f"[Pub/Sub] get_history called for {email} from {start_history_id} but not implemented.")
        service = self.get_service_for_email(email)
        if not service: return None
        try:
            return service.users().history().list(userId='me', startHistoryId=start_history_id).execute()
        except Exception as e:
            print(f"[Gmail History ERROR] {email}: {e}")
            return None

    def get_message_details(self, email: str, msg_id: str):
        """Fetch full message details."""
        service = self.get_service_for_email(email)
        if not service: return None
        try:
            return service.users().messages().get(userId='me', id=msg_id).execute()
        except Exception as e:
            print(f"[Gmail Details ERROR] {email}: {e}")
            return None

    def create_message(self, to: str, subject: str, body: str,
                       is_html: bool = False,
                       cc: str = None, bcc: str = None,
                       in_reply_to: str = None,
                       references: list = None) -> dict:
        """
        MIME message banao.

        v4 additions:
          in_reply_to  — str, Message-ID of the mail we're replying to
          references   — list of str, all Message-IDs in the thread chain

        These are used by send_with_thread() for proper Gmail threading.
        """
        message = MIMEMultipart()
        message['to']      = to
        message['subject'] = subject
        if cc:  message['cc']  = cc
        if bcc: message['bcc'] = bcc

        # Threading headers (v4)
        if in_reply_to:
            message['In-Reply-To'] = in_reply_to
        if references:
            message['References'] = " ".join(r.strip() for r in references)

        msg_type = 'html' if is_html else 'plain'
        message.attach(MIMEText(body, msg_type))

        raw = base64.urlsafe_b64encode(message.as_bytes()).decode()
        return {'raw': raw}

    def send_message(self, service, message: dict) -> dict:
        """
        Gmail API se message bhejo.
        message = self.create_message(...) ka output (dict with 'raw' key).
        Returns Gmail API response with 'id' and 'threadId'.
        """
        try:
            sent = service.users().messages().send(
                userId='me', body=message
            ).execute()
            print(f"[Gmail API] Message sent. ID: {sent.get('id')} | Thread: {sent.get('threadId')}")
            return sent
        except Exception as e:
            print(f"[Gmail API ERROR] send failed: {e}")
            raise

    def send_with_thread(self, service, message: dict,
                         thread_id: str = None) -> dict:
        """
        Same Gmail thread mein reply bhejo.

        thread_id: Gmail ka threadId — contact_status['thread_id'] se lo.
                   Agar None diya to fresh thread start hoga.

        Usage (same-thread follow-up):
            svc = manager.get_locked_service(locked_sender)
            msg = manager.create_message(
                to=target, subject=subject, body=body, is_html=True,
                in_reply_to=contact['thread_id'],
                references=[contact['thread_id']]
            )
            result = manager.send_with_thread(svc, msg, thread_id=contact['gmail_thread_id'])
            # Save result['threadId'] back to contact_status if needed
        """
        if thread_id:
            message['threadId'] = thread_id
            print(f"[Gmail API] Sending in thread: {thread_id}")
        return self.send_message(service, message)