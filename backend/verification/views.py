
from django.contrib.auth import get_user_model
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny

from .token import verify_token

User = get_user_model()


@api_view(["POST"])
@permission_classes([AllowAny])
def verify_email(request):
    token = request.data.get("token")

    if not token:
        return Response(
            {"error": "Missing verification token."},
            status=status.HTTP_400_BAD_REQUEST
        )

    user_id = verify_token(token)

    if user_id is None:
        return Response(
            {"error": "Invalid or expired verification link."},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        user = User.objects.get(pk=user_id)
    except User.DoesNotExist:
        return Response(
            {"error": "User not found."},
            status=status.HTTP_404_NOT_FOUND
        )

    if user.is_active:
        return Response(
            {"message": "Email already verified."},
            status=status.HTTP_200_OK
        )

    user.is_active = True
    user.save(update_fields=["is_active"])

    return Response(
        {"message": "Email successfully verified!"},
        status=status.HTTP_200_OK
    )
