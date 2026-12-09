from collections import defaultdict

from django.db.models import Avg, Count

from games.models import Game
from participation.models import GameParticipation
from ratings.models import PlayerRating
from safety.services import get_blocker_ids_for
from subscriptions.models import Subscription
from verification.models import UserVerification
from django.utils import timezone

from .models import Profile


def _display_name_for_user(user, profile=None):
    if profile and profile.full_name and profile.full_name.strip():
        return profile.full_name.strip()
    full_name = f"{user.first_name} {user.last_name}".strip()
    return full_name or user.username


def build_player_profile_payloads(
    users,
    viewer=None,
    role_by_user_id=None,
    joined_at_by_user_id=None,
    ratings_limit=10,
):
    """Build public player profile and co-player rating summaries in batched queries."""
    user_list = list(users)
    if not user_list:
        return []

    user_ids = [u.id for u in user_list]
    role_by_user_id = role_by_user_id or {}
    joined_at_by_user_id = joined_at_by_user_id or {}

    profiles_by_uid = {
        profile.user_id: profile
        for profile in Profile.objects.filter(user_id__in=user_ids).prefetch_related(
            'preferred_sports',
            'featured_sports',
        )
    }
    verifications_by_uid = {
        v.user_id: v
        for v in UserVerification.objects.filter(user_id__in=user_ids)
    }

    blocker_ids = get_blocker_ids_for(viewer)
    now = timezone.now()
    plus_user_ids = set(
        Subscription.objects.filter(
            user_id__in=user_ids,
            status='active',
            start_date__lte=now,
            end_date__gt=now,
        ).values_list('user_id', flat=True)
    )

    rating_base_qs = PlayerRating.objects.filter(reviewed_player_id__in=user_ids)
    if blocker_ids:
        rating_base_qs = rating_base_qs.exclude(reviewer_id__in=blocker_ids)

    rating_stats_by_uid = {
        row['reviewed_player_id']: {
            'average_rating': round(float(row['avg_rating']), 1) if row['avg_rating'] is not None else None,
            'ratings_count': row['ratings_count'],
        }
        for row in (
            rating_base_qs
            .values('reviewed_player_id')
            .annotate(avg_rating=Avg('rating'), ratings_count=Count('id'))
        )
    }

    breakdowns_by_uid = defaultdict(lambda: {'5': 0, '4': 0, '3': 0, '2': 0, '1': 0})
    for row in (
        rating_base_qs
        .values('reviewed_player_id', 'rating')
        .annotate(count=Count('id'))
    ):
        key = str(row['rating'])
        if key in breakdowns_by_uid[row['reviewed_player_id']]:
            breakdowns_by_uid[row['reviewed_player_id']][key] = row['count']

    ratings_by_uid = defaultdict(list)
    ratings_qs = (
        rating_base_qs
        .select_related('reviewer', 'reviewer__profile', 'game')
        .order_by('-created_at')
    )
    for rating in ratings_qs:
        bucket = ratings_by_uid[rating.reviewed_player_id]
        if ratings_limit is not None and len(bucket) >= ratings_limit:
            continue
        reviewer = rating.reviewer
        reviewer_profile = getattr(reviewer, 'profile', None)
        reviewer_is_public = reviewer_profile.is_profile_public if reviewer_profile else True
        bucket.append({
            'id': rating.id,
            'rating': rating.rating,
            'comment': rating.comment,
            'created_at': rating.created_at,
            'game_id': rating.game_id,
            'game_title': rating.game.title,
            'game_sport': rating.game.sport,
            'game_date_time': rating.game.date_time,
            'reviewer_id': reviewer.id,
            'reviewer_username': reviewer.username,
            'reviewer_name': _display_name_for_user(reviewer, reviewer_profile),
            'reviewer_profile_picture': (
                reviewer_profile.profile_picture
                if reviewer_profile and reviewer_is_public
                else ''
            ),
        })

    hosted_counts = {
        row['host_id']: row['count']
        for row in (
            Game.objects.filter(host_id__in=user_ids)
            .exclude(status='cancelled')
            .values('host_id')
            .annotate(count=Count('id'))
        )
    }
    joined_counts = {
        row['player_id']: row['count']
        for row in (
            GameParticipation.objects.filter(player_id__in=user_ids, status='confirmed')
            .exclude(game__status='cancelled')
            .values('player_id')
            .annotate(count=Count('id'))
        )
    }

    viewer_id = viewer.id if viewer is not None and getattr(viewer, 'is_authenticated', False) else None
    payloads = []

    for user in user_list:
        profile = profiles_by_uid.get(user.id)
        verification = verifications_by_uid.get(user.id)
        is_verified = bool(user.is_verified or (verification and verification.is_verified))
        is_public = profile.is_profile_public if profile else True
        show_details = is_public or (viewer_id == user.id)
        stats = rating_stats_by_uid.get(user.id, {'average_rating': None, 'ratings_count': 0})

        item = {
            'id': user.id,
            'username': user.username,
            'full_name': _display_name_for_user(user, profile),
            'profile_picture': profile.profile_picture if (profile and show_details) else '',
            'profile_banner': profile.profile_banner if (profile and show_details) else '',
            'bio': profile.bio if (profile and show_details) else '',
            'city': profile.city if (profile and show_details) else '',
            'skill_level': profile.skill_level if profile else '',
            'preferred_sports': (
                [sport.name for sport in profile.preferred_sports.all()]
                if (profile and show_details)
                else []
            ),
            'featured_sports': (
                [sport.name for sport in profile.featured_sports.all()]
                if (profile and show_details and user.id in plus_user_ids)
                else []
            ),
            'profile_theme': (
                profile.profile_theme
                if (profile and show_details and user.id in plus_user_ids)
                else 'default'
            ),
            'custom_sections': (
                profile.custom_sections
                if (profile and show_details and user.id in plus_user_ids)
                else []
            ),
            'custom_badges': (
                profile.custom_badges
                if (profile and show_details and user.id in plus_user_ids)
                else []
            ),
            'is_verified': is_verified,
            'is_profile_public': is_public,
            'date_joined': user.date_joined if show_details else None,
            'games_played': hosted_counts.get(user.id, 0) + joined_counts.get(user.id, 0),
            'average_rating': stats['average_rating'],
            'ratings_count': stats['ratings_count'],
            'rating_breakdown': dict(breakdowns_by_uid[user.id]),
            'ratings': ratings_by_uid[user.id],
        }
        if user.id in role_by_user_id:
            item['role'] = role_by_user_id[user.id]
        if user.id in joined_at_by_user_id:
            item['joined_at'] = joined_at_by_user_id[user.id]

        payloads.append(item)

    return payloads
