
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import UserVerification
from .serializers import UserVerificationSerializer


class MyVerificationView(generics.RetrieveUpdateAPIView):

    serializer_class = UserVerificationSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        verification, created = UserVerification.objects.get_or_create(
            user=self.request.user
        )

        return verification

    def patch(self, request, *args, **kwargs):
        verification = self.get_object()
        phone_number = request.data.get('phone_number')
        if phone_number is not None:
            verification.phone_number = str(phone_number).strip()[:15]
        if request.data.get('submit_identity') or request.data.get('identity_document_submitted'):
            verification.identity_document_submitted = True
            verification.selfie_submitted = bool(request.data.get('selfie_submitted', True))
            if verification.identity_status == 'not_started':
                verification.identity_status = 'pending'
        verification.save()
        return Response(UserVerificationSerializer(verification).data, status=status.HTTP_200_OK)
