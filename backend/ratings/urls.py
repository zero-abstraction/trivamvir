from django.urls import path

from .views import (
    MyGivenRatingsView,
    MyReceivedRatingsView,
    MyVenueRatingsView,
    SubmitRatingView,
    SubmitVenueRatingView,
)

urlpatterns = [
    path('submit/', SubmitRatingView.as_view(), name='submit-rating'),
    path('received/', MyReceivedRatingsView.as_view(), name='received-ratings'),
    path('given/', MyGivenRatingsView.as_view(), name='given-ratings'),
    path('venue/submit/', SubmitVenueRatingView.as_view(), name='submit-venue-rating'),
    path('venue/', MyVenueRatingsView.as_view(), name='my-venue-ratings'),
]
