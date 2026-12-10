from django.urls import path

from .views import (
    CurrentSubscriptionView,
    MySubscriptionsView,
    RazorpayCreateOrderView,
    RazorpayVerifyPaymentView,
    RazorpayWebhookView,
)

urlpatterns = [
    path('', MySubscriptionsView.as_view(), name='my-subscriptions'),
    path('current/', CurrentSubscriptionView.as_view(), name='current-subscription'),
    path('razorpay/order/', RazorpayCreateOrderView.as_view(), name='razorpay-create-order'),
    path('razorpay/verify/', RazorpayVerifyPaymentView.as_view(), name='razorpay-verify-payment'),
    path('razorpay/webhook/', RazorpayWebhookView.as_view(), name='razorpay-webhook'),
]
