"""Email verification token creation and delivery via Azure Communication Services."""

from datetime import timedelta
import hashlib
import hmac
from html import escape
import logging
import secrets
from urllib.parse import urlencode

from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone

from .models import EmailVerificationToken

logger = logging.getLogger(__name__)


def build_verification_link(token: str, request=None) -> str:
    """Build the frontend /verify?token=... URL from FRONTEND_APP_URL or request origin."""
    query = urlencode({'token': token})
    configured_base = getattr(settings, 'FRONTEND_APP_URL', '').strip().rstrip('/')
    if configured_base:
        return f'{configured_base}/verify?{query}'
    if request is not None:
        return request.build_absolute_uri(f'/verify?{query}')
    return f'/verify?{query}'


def _verification_code_hash(user_id: int, email: str, code: str) -> str:
    message = f'{user_id}:{email.lower()}:{code}'.encode()
    return hmac.new(
        settings.SECRET_KEY.encode(),
        message,
        hashlib.sha256,
    ).hexdigest()


def send_verification(to_email: str, code: str, request=None) -> bool:
    """Send an email verification code via Azure Communication Services or Django mail."""
    subject = 'Your Trivamvir email verification code'
    expiry_minutes = getattr(settings, 'EMAIL_VERIFICATION_EXPIRY_MINUTES', 10)
    text_body = (
        f'Your Trivamvir email verification code is {code}.\n\n'
        f'Enter this code to verify your email address and finish creating your account. '
        f'The code expires in {expiry_minutes} minutes.\n\n'
        'You requested this code while creating a Trivamvir account. If you did not '
        'make this request, you can ignore this email; do not share the code with anyone.\n\n'
        'If you do not see this message in your inbox, please check your spam or junk folder.'
    )
    html_body = (
        '<p>Hello,</p>'
        '<p>You requested a verification code while creating a Trivamvir account.</p>'
        f'<p>Your verification code is <strong>{escape(code)}</strong>.</p>'
        f'<p>Enter this code to verify your email address and finish creating your account. '
        f'The code expires in {expiry_minutes} minutes.</p>'
        '<p>If you did not make this request, you can ignore this email. '
        'For your security, do not share this code with anyone.</p>'
        '<p>If you do not see this message in your inbox, please check your spam or junk folder.</p>'
        '<p>Thank you,<br>The Trivamvir Team</p>'
    )

    acs_conn_str = getattr(settings, 'ACS_CONNECTION_STRING', '').strip()
    acs_sender = getattr(settings, 'ACS_SENDER_ADDRESS', '').strip()

    if acs_conn_str and acs_sender:
        from azure.communication.email import EmailClient

        client = EmailClient.from_connection_string(acs_conn_str)
        message = {
            'senderAddress': acs_sender,
            'recipients': {'to': [{'address': to_email}]},
            'content': {
                'subject': subject,
                'html': html_body,
                'plainText': text_body,
            },
        }
        client.begin_send(message).result()
        return True

    if acs_conn_str and not acs_sender:
        logger.warning(
            'ACS_CONNECTION_STRING is set without ACS_SENDER_ADDRESS; falling back to Django EMAIL_BACKEND.'
        )

    send_mail(
        subject=subject,
        message=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[to_email],
        html_message=html_body,
        fail_silently=False,
    )
    return True


def issue_and_send_verification(user, request=None) -> bool:
    """Create a fresh expiring verification code and send it to the user's email."""
    now = timezone.now()
    EmailVerificationToken.objects.filter(
        user=user,
        used_at__isnull=True,
    ).update(used_at=now)

    expiry_minutes = getattr(settings, 'EMAIL_VERIFICATION_EXPIRY_MINUTES', 10)
    token = secrets.token_urlsafe(32)
    code = f'{secrets.randbelow(1_000_000):06d}'
    EmailVerificationToken.objects.create(
        user=user,
        email=user.email,
        token=token,
        verification_code_hash=_verification_code_hash(user.id, user.email, code),
        expires_at=now + timedelta(minutes=expiry_minutes),
    )

    try:
        return send_verification(user.email, code, request=request)
    except Exception:
        logger.exception('Failed to send verification email to user_id=%s', user.id)
        return False
