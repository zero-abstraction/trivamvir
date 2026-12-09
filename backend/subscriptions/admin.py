
from django.contrib import admin
from .models import Subscription


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):

    list_display = (
        'user',
        'plan',
        'status',
        'amount_inr',
        'start_date',
        'end_date',
    )

    list_filter = ('plan', 'status')

    search_fields = ('user__email',)
