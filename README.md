# TrivamVir

## Running the project

The frontend expects the Django backend at `http://127.0.0.1:8000` by default.
Run the backend and frontend on the same computer with `run-all.bat`.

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
