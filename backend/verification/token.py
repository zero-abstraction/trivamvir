from django.core import signing

def generate_token(user):
    return signing.dumps(
        {"user_id": user.pk},
        salt="email-verification"
    )

def verify_token(token):
    try:
        data = signing.loads(
            token,
            salt="email-verification",
            max_age=1800
        )
        return data["user_id"]

    except (signing.BadSignature, TypeError, ValueError):
        return None
