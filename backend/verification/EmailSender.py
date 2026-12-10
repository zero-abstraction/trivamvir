import os, secrets
from azure.communication.email import EmailClient

client = EmailClient.from_connection_string(
    os.environ["ACS_CONNECTION_STRING"]
)

def verify(email: str, token: str):
    link = f"http://127.0.0.1:8000/api/verification/verify/?token={token}"
    message = {
        "senderAddress": "DoNotReply@5d39300f-a060-4a49-b446-86add1842b63.azurecomm.net",
        "recipients": {
            "to": [
                {"address": email}
            ]
        },
        "content": {
            "subject": "Verify your email",
            "html": f"""
                <h2>Welcome!</h2>
                <p>Please verify your email:</p>
                <a href="{link}">Verify Email</a>
            """
        }
    }

    return client.begin_send(message).result()
