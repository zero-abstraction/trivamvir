from .models import UserBlock


def get_blocker_ids_for(viewer):
    """Return user IDs of players who have blocked `viewer`.

    Blocking is directional: if A blocks B, B cannot see A's activity,
    while A can still see B's activity.
    """
    if not viewer or not getattr(viewer, 'is_authenticated', False):
        return set()
    return set(
        UserBlock.objects.filter(blocked_id=viewer.id).values_list('blocker_id', flat=True)
    )


def is_blocked_by(target_user_id, viewer):
    """Return True when `target_user_id` has blocked `viewer`."""
    if not target_user_id or not viewer or not getattr(viewer, 'is_authenticated', False):
        return False
    return UserBlock.objects.filter(
        blocker_id=target_user_id,
        blocked_id=viewer.id,
    ).exists()
