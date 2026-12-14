from django.contrib.auth.backends import BaseBackend
from django.db.models import Q

from .models import User


class EmailOrPhoneBackend(BaseBackend):

    def authenticate(self, request, username=None, password=None, **kwargs):

        identifier = username or kwargs.get('email')

        if not identifier or not password:
            return None

        try:
            user = User.objects.get(
                Q(email__iexact=identifier) |
                Q(phone_number=identifier)
            )
        except User.DoesNotExist:
            return None
        except User.MultipleObjectsReturned:
            return None

        if user.check_password(password) and self.user_can_authenticate(user):
            return user

        return None

    def user_can_authenticate(self, user):
        return user.is_active

    def get_user(self, user_id):
        try:
            user = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            return None
        return user if self.user_can_authenticate(user) else None