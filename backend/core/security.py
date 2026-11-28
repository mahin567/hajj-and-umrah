"""Login brute-force protection and response headers for the staff API.

Why: the sign-in forms are on the public internet. Strong passwords are required (10+ characters, no common passwords),
and on top of that a person (or program) that gets the password wrong too many times is locked out for a while.
The lock is per internet address AND username, so a stranger guessing "boss" cannot lock the real boss out from the office.
"""
import hashlib

from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse
from rest_framework.throttling import BaseThrottle

LOGIN_FAIL_LIMIT = 5          # wrong passwords allowed ...
LOGIN_FAIL_WINDOW = 15 * 60   # ... within this many seconds; then locked for the rest of the window


def client_ip(request):
    """The real visitor address (honours NUM_PROXIES, so it is correct behind Caddy)."""
    return BaseThrottle().get_ident(request)


def _key(ip, username):
    return "loginfail:" + hashlib.sha256(f"{ip}|{str(username).strip().lower()}".encode()).hexdigest()


def is_locked(ip, username):
    return cache.get(_key(ip, username), 0) >= LOGIN_FAIL_LIMIT


def record_failure(ip, username):
    k = _key(ip, username)
    cache.add(k, 0, LOGIN_FAIL_WINDOW)
    try:
        cache.incr(k)
    except ValueError:  # expired between the two calls
        cache.set(k, 1, LOGIN_FAIL_WINDOW)


def clear_failures(ip, username):
    cache.delete(_key(ip, username))


LOCKED_MESSAGE = "Too many wrong passwords. Please wait 15 minutes and try again."


class StaffSecurityMiddleware:
    """1) Same lock-out for the Django /admin/ login page.  2) Never let staff data be cached by a browser or proxy."""

    def __init__(self, get_response):
        self.get_response = get_response
        self.admin_login = "/" + settings.ADMIN_URL + "login/"

    def __call__(self, request):
        is_admin_login = request.method == "POST" and request.path == self.admin_login
        ip = username = None
        if is_admin_login:
            ip, username = client_ip(request), request.POST.get("username", "")
            if is_locked(ip, username):
                return HttpResponse(LOCKED_MESSAGE, status=429, content_type="text/plain; charset=utf-8")
        response = self.get_response(request)
        if is_admin_login:
            if response.status_code == 302:   # signed in
                clear_failures(ip, username)
            elif response.status_code == 200:  # form shown again with an error
                record_failure(ip, username)
        if request.path.startswith("/api/manage/") or request.path.startswith("/" + settings.ADMIN_URL):
            response["Cache-Control"] = "no-store"
        return response
