"""Email verification token creation and delivery via Azure Communication Services."""

from datetime import timedelta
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


def send_verification(to_email: str, token: str, request=None) -> bool:
    """Send a verification email via Azure Communication Services (or Django mail fallback)."""
    link = build_verification_link(token, request=request)
    safe_link = escape(link, quote=True)
    subject = 'Verify your email'
    html_body = (
        '<p>Welcome to Trivamvir! Click below to verify your email address:</p>'
        f'<p><a href="{safe_link}">{safe_link}</a></p>'
        '<p>If you did not create an account, you can ignore this email.</p>'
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
        message=f'Click to verify your email: {link}',
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[to_email],
        html_message=html_body,
        fail_silently=False,
    )
    return True


def issue_and_send_verification(user, request=None) -> bool:
    """Create a fresh expiring verification token in the DB and send the verification email."""
    now = timezone.now()
    EmailVerificationToken.objects.filter(
        user=user,
        used_at__isnull=True,
    ).update(used_at=now)

    expiry_hours = getattr(settings, 'EMAIL_VERIFICATION_EXPIRY_HOURS', 24)
    token = secrets.token_urlsafe(32)
    EmailVerificationToken.objects.create(
        user=user,
        email=user.email,
        token=token,
        expires_at=now + timedelta(hours=expiry_hours),
    )

    try:
        return send_verification(user.email, token, request=request)
    except Exception:
        logger.exception('Failed to send verification email to user_id=%s', user.id)
        return False
