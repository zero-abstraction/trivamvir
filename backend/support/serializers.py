from rest_framework import serializers

from .models import SupportTicket


class SupportTicketSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)

    class Meta:
        model = SupportTicket
        fields = ['id', 'username', 'subject', 'message', 'status', 'created_at', 'updated_at']
        read_only_fields = ['id', 'username', 'status', 'created_at', 'updated_at']

    def validate_subject(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError('Subject cannot be blank.')
        return cleaned

    def validate_message(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError('Message cannot be blank.')
        return cleaned


class SupportTicketUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupportTicket
        fields = ['id', 'subject', 'message', 'status', 'created_at', 'updated_at']
        read_only_fields = ['id', 'subject', 'message', 'created_at', 'updated_at']

    def validate_status(self, value):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not (user and user.is_staff) and value != 'closed':
            raise serializers.ValidationError('Players can only close their own support requests.')
        return value
