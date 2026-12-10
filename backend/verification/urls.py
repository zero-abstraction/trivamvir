from django.urls import path
from . import views

urlpatterns = [
    path("email/confirm/", views.verify_email, name="verify_email"),
]
