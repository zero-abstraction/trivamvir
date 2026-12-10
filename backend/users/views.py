import hmac
import re

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .email_service import _verification_code_hash, issue_and_send_verification
from .models import EmailVerificationToken, User
from .serializers import (
    UserLoginSerializer,
    UserProfileSerializer,
    UserRegistrationSerializer,
)


def needs_onboarding(user):
    try:
        profile = getattr(user, 'profile', None)
        if profile is None:
            return True
        full_name = (profile.full_name or '').strip()
        city = (profile.city or '').strip()
        return not (full_name and city)
    except Exception:
        return True


class RegisterView(APIView):

    permission_classes = []
    throttle_scope = 'auth'

    def post(self, request):
        serializer = UserRegistrationSerializer(data=request.data)

        if serializer.is_valid():
            user = serializer.save()
            email_sent = issue_and_send_verification(user, request=request)

            return Response(
                {
                    'message': (
                        'Account created. Enter the verification code sent to your email.'
                        if email_sent
                        else 'Account created, but we could not send a verification code. Request another code to continue.'
                    ),
                    'email': user.email,
                    'verification_email_sent': email_sent,
                },
                status=status.HTTP_201_CREATED,
            )

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class LoginView(APIView):

    permission_classes = []
    throttle_scope = 'auth'

    def post(self, request):
        serializer = UserLoginSerializer(
            data=request.data,
            context={'request': request},
        )

        if serializer.is_valid():
            user = serializer.validated_data['user']
            token, _ = Token.objects.get_or_create(user=user)

            return Response({
                'message': 'Login successful',
                'token': token.key,
                'needs_onboarding': needs_onboarding(user),
                'user': UserProfileSerializer(user).data,
            })

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class MyProfileView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserProfileSerializer(request.user)
        return Response(serializer.data)

    def patch(self, request):
        serializer = UserProfileSerializer(
            request.user,
            data=request.data,
            partial=True,
        )

        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class VerifyEmailView(APIView):

    permission_classes = []
    throttle_scope = 'auth'

    def _verify(self, raw_token):
        token_value = (raw_token or '').strip()
        if not token_value:
            return Response(
                {'error': 'Verification token is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        token_obj = (
            EmailVerificationToken.objects.select_related('user')
            .filter(token=token_value)
            .first()
        )
        if not token_obj:
            return Response(
                {'error': 'Invalid verification link.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if token_obj.is_used:
            return Response(
                {
                    'error': 'This verification link has already been used or replaced.',
                    'already_verified': token_obj.user.is_email_verified,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if token_obj.is_expired:
            return Response(
                {'error': 'Verification link has expired. Please request a new one.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            token_obj.used_at = timezone.now()
            token_obj.save(update_fields=['used_at'])
            user = token_obj.user
            if not user.is_email_verified and token_obj.email.lower() == user.email.lower():
                user.is_email_verified = True
                user.save(update_fields=['is_email_verified'])

        return Response(
            {
                'message': 'Email verified successfully.',
                'is_email_verified': True,
                'email': user.email,
            },
            status=status.HTTP_200_OK,
        )

    def _verify_code(self, email, raw_code):
        email = (email or '').strip().lower()
        code = str(raw_code or '').strip()
        if not email or not re.fullmatch(r'\d{6}', code):
            return Response(
                {'error': 'Enter the email address and 6-digit verification code.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            token_obj = (
                EmailVerificationToken.objects.select_for_update()
                .select_related('user')
                .filter(
                    email__iexact=email,
                    user__email__iexact=email,
                    used_at__isnull=True,
                    verification_code_hash__gt='',
                )
                .order_by('-created_at')
                .first()
            )
            if not token_obj:
                return Response(
                    {'error': 'Invalid or expired verification code.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if token_obj.is_expired:
                return Response(
                    {'error': 'Verification code has expired. Please request a new one.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            expected_hash = _verification_code_hash(token_obj.user_id, email, code)
            if not hmac.compare_digest(token_obj.verification_code_hash, expected_hash):
                return Response(
                    {'error': 'Invalid or expired verification code.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            token_obj.used_at = timezone.now()
            token_obj.save(update_fields=['used_at'])
            user = token_obj.user
            user.is_email_verified = True
            user.save(update_fields=['is_email_verified'])
            auth_token, _ = Token.objects.get_or_create(user=user)

        return Response(
            {
                'message': 'Email verified successfully.',
                'is_email_verified': True,
                'email': user.email,
                'token': auth_token.key,
                'needs_onboarding': needs_onboarding(user),
            },
            status=status.HTTP_200_OK,
        )

    def get(self, request):
        return self._verify(request.query_params.get('token'))

    def post(self, request):
        if 'code' in request.data or 'email' in request.data:
            return self._verify_code(
                request.data.get('email'),
                request.data.get('code'),
            )
        return self._verify(request.data.get('token'))


class ResendVerificationView(APIView):

    permission_classes = []
    throttle_scope = 'auth'

    def post(self, request):
        if request.user and request.user.is_authenticated:
            if request.user.is_email_verified:
                return Response(
                    {
                        'message': 'Your email is already verified.',
                        'is_email_verified': True,
                        'verification_email_sent': False,
                    },
                    status=status.HTTP_200_OK,
                )
            sent = issue_and_send_verification(request.user, request=request)
            if not sent:
                return Response(
                    {
                        'error': 'Could not send verification email right now. Please try again shortly.',
                        'verification_email_sent': False,
                    },
                    status=status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            return Response(
                {
                    'message': f'Verification code sent to {request.user.email}.',
                    'verification_email_sent': True,
                },
                status=status.HTTP_200_OK,
            )

        email = (request.data.get('email') or '').strip().lower()
        if not email:
            return Response(
                {'error': 'Email address is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        email_sent = False
        if user and not user.is_email_verified:
            email_sent = issue_and_send_verification(user, request=request)

        return Response(
            {
                'message': 'If an unverified account matches that email, a verification code has been sent.',
                'verification_email_sent': email_sent,
            },
            status=status.HTTP_200_OK,
        )
