from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import SafetyIncident, UserBlock, UserReport

User = get_user_model()


def _resolve_target_user(raw_value):
    if isinstance(raw_value, User):
        return raw_value
    if raw_value is None:
        raise serializers.ValidationError("Please enter a player username or account ID.")

    text = str(raw_value).strip()
    if text.startswith('@'):
        text = text[1:].strip()
    if not text:
        raise serializers.ValidationError("Please enter a player username or account ID.")

    user = None
    if text.isdigit():
        user = User.objects.filter(pk=int(text), is_active=True).first()
    if user is None:
        user = User.objects.filter(username__iexact=text, is_active=True).first()
    if user is None:
        raise serializers.ValidationError(
            f'No active player found for "{text}". Check the username or account ID.'
        )
    return user


def _display_name(user):
    profile = getattr(user, 'profile', None)
    if profile and profile.full_name and profile.full_name.strip():
        return profile.full_name.strip()
    full_name = f"{user.first_name} {user.last_name}".strip()
    return full_name or user.username


class UserBlockSerializer(serializers.ModelSerializer):
    blocked = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), required=False)
    identifier = serializers.CharField(write_only=True, required=False, allow_blank=False)
    blocked_username = serializers.CharField(source='blocked.username', read_only=True)
    blocked_name = serializers.SerializerMethodField()

    class Meta:
        model = UserBlock
        fields = [
            'id',
            'blocker',
            'blocked',
            'identifier',
            'blocked_username',
            'blocked_name',
            'created_at',
        ]
        read_only_fields = ['id', 'blocker', 'blocked_username', 'blocked_name', 'created_at']

    def get_blocked_name(self, obj):
        return _display_name(obj.blocked)

    def to_internal_value(self, data):
        if isinstance(data, dict):
            mutable = data.copy()
            raw_target = mutable.pop('identifier', None)
            if raw_target is None:
                raw_target = mutable.get('blocked')
            if raw_target is not None and not isinstance(raw_target, int):
                resolved = _resolve_target_user(raw_target)
                mutable['blocked'] = resolved.pk
            data = mutable
        return super().to_internal_value(data)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        blocked_user = attrs.get('blocked')
        if blocked_user is None:
            raise serializers.ValidationError({'blocked': 'Please enter a player username or account ID.'})
        request = self.context['request']
        if blocked_user == request.user:
            raise serializers.ValidationError({'blocked': 'You cannot block yourself.'})
        if UserBlock.objects.filter(blocker=request.user, blocked=blocked_user).exists():
            raise serializers.ValidationError(
                {'blocked': f'@{blocked_user.username} is already in your blocked list.'}
            )
        return attrs


class UserReportSerializer(serializers.ModelSerializer):
    reported_user = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), required=False)
    identifier = serializers.CharField(write_only=True, required=False, allow_blank=False)
    reported_username = serializers.CharField(source='reported_user.username', read_only=True)
    reported_name = serializers.SerializerMethodField()
    reporter_username = serializers.CharField(source='reporter.username', read_only=True)

    class Meta:
        model = UserReport
        fields = [
            'id',
            'reporter',
            'reporter_username',
            'reported_user',
            'identifier',
            'reported_username',
            'reported_name',
            'reason',
            'description',
            'status',
            'created_at',
        ]
        read_only_fields = [
            'id',
            'reporter',
            'reporter_username',
            'reported_username',
            'reported_name',
            'status',
            'created_at',
        ]

    def get_reported_name(self, obj):
        return _display_name(obj.reported_user)

    def to_internal_value(self, data):
        if isinstance(data, dict):
            mutable = data.copy()
            raw_target = mutable.pop('identifier', None)
            if raw_target is None:
                raw_target = mutable.get('reported_user')
            if raw_target is not None and not isinstance(raw_target, int):
                resolved = _resolve_target_user(raw_target)
                mutable['reported_user'] = resolved.pk
            data = mutable
        return super().to_internal_value(data)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        reported_user = attrs.get('reported_user')
        if reported_user is None:
            raise serializers.ValidationError({'reported_user': 'Please enter a player username or account ID.'})
        if reported_user == self.context['request'].user:
            raise serializers.ValidationError({'reported_user': 'You cannot report yourself.'})

        description = (attrs.get('description') or '').strip()
        attrs['description'] = description
        if attrs.get('reason') == 'other' and not description:
            raise serializers.ValidationError(
                {'description': 'Please elaborate on the reason when "Other" is selected.'}
            )
        return attrs


class SafetyIncidentSerializer(serializers.ModelSerializer):

    class Meta:
        model = SafetyIncident
        fields = [
            'id', 'reported_by', 'game', 'incident_type',
            'description', 'status', 'created_at', 'resolved_at'
        ]
        read_only_fields = [
            'id', 'reported_by', 'status', 'created_at', 'resolved_at'
        ]
