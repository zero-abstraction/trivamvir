# TrivamVir

## Running the project

The frontend expects the Django backend at `http://127.0.0.1:8000` by default.
Run the backend and frontend on the same computer with `run-all.bat`.

## Email verification

New accounts are verified with a 6-digit code sent through Azure Communication
Services Email. Configure `ACS_CONNECTION_STRING` and `ACS_SENDER_ADDRESS` in
the backend environment, using a sender address on a verified ACS domain with its SPF/DKIM domain
authentication configured for reliable deliverability.
`EMAIL_VERIFICATION_EXPIRY_MINUTES` controls the code lifetime (10 minutes by
default). If ACS is not configured, Django's configured email backend is used.
The verification screen also offers code resend; users should check their spam
or junk folder if the message is missing.

### Configure ACS on the production VM

The Docker Compose `web` service already receives the root `.env` file. On the
VM, edit that file and set `ACS_CONNECTION_STRING` to the ACS connection string
and `ACS_SENDER_ADDRESS` to a sender address configured for your ACS Email
resource. Keep the connection string private and do not commit it to the
repository. Restrict access to the file (for example, `chmod 600 .env`), then
rebuild and restart the backend container from the project directory:

```sh
docker compose --env-file .env up -d --build web
docker compose ps
docker compose logs --tail=100 web
```

After the web service is healthy, create a test account and confirm that the
verification code arrives. If sending fails, check the `web` logs and confirm
that the sender address belongs to the ACS Email resource and its domain is
verified.

## Sharing or deploying

Zipping the project shares its source code; it does not make the backend
available to other people. `127.0.0.1` always refers to the computer running
the browser, so another person cannot use your local backend through this
default address.

To share a running app, first deploy or otherwise expose the backend at an
address reachable by its users. Then update `API_BASE` in
`frontend/src/api.js` to that backend's base URL, and configure the backend's
allowed hosts and CORS origins for the frontend's deployed address. Do not
include secrets in the project archive.

## Frontend entry points

The active router starts at `/` with the Splash screen, followed by the
Welcome and Login routes. `HomeScreen` is a legacy screen and is intentionally
not registered in the router; the current signed-in destination is Dashboard.

## Changes to be made

- Implementation of Redis functionality for the chats for handling multiple requests.
