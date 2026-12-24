"""Scripted KronIAM sign-in for the synthetic verification project. Standard library only.

It follows the same path as the browser: authorization code with PKCE and the login form.
Connections go to KRONIAM_CONNECT (the Compose address) while requests keep the public host,
so KronIAM sees the issuer it was configured with. Never use it with a personal account.
"""

from __future__ import annotations

import base64
import hashlib
from html.parser import HTMLParser
import http.client
from http.cookies import SimpleCookie
import json
import os
from pathlib import Path
import secrets
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

WEB_CLIENT_ID = Path("/run/krondocs-web/client_id")


class Form(HTMLParser):
    def __init__(self, redirect_uri: str):
        super().__init__()
        self.redirect_uri = redirect_uri
        self.forms, self.current, self.next = [], None, None

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "form":
            self.current = {"action": values.get("action") or "", "method": (values.get("method") or "get").lower(), "fields": {}}
            self.forms.append(self.current)
        elif self.current is not None and tag in ("input", "button") and values.get("name"):
            self.current["fields"][values["name"]] = values.get("value") or ""
        elif tag == "a" and (values.get("href") or "").startswith(("/oauth/authorize?", f"{self.redirect_uri}?")):
            self.next = values["href"]

    def handle_endtag(self, tag):
        if tag == "form":
            self.current = None


class Browser:
    def __init__(self, issuer: str, connect: str):
        self.issuer, self.connect, self.cookies = issuer.rstrip("/"), connect, {}

    def request(self, method, url, data=None, headers=None):
        target = urlsplit(url)
        if f"{target.scheme}://{target.netloc}" != self.issuer:
            raise RuntimeError("Refusing to leave the KronIAM issuer.")
        headers = {"Host": target.netloc, **(headers or {})}
        if self.cookies:
            headers["Cookie"] = "; ".join(f"{name}={value}" for name, value in self.cookies.items())
        body = None
        if data is not None:
            body = urlencode(data)
            headers |= {"Content-Type": "application/x-www-form-urlencoded", "Origin": self.issuer, "Referer": url}
        connection = http.client.HTTPConnection(self.connect, timeout=15)
        try:
            connection.request(method, (target.path or "/") + (f"?{target.query}" if target.query else ""), body, headers)
            response = connection.getresponse()
            for name, value in response.getheaders():
                if name.lower() == "set-cookie":
                    for key, morsel in SimpleCookie(value).items():
                        self.cookies[key] = morsel.value
            return response.status, response.getheader("Location"), response.read().decode("utf-8", "replace")
        finally:
            connection.close()


def login(issuer: str, connect: str, client_id: str, email: str, password: str,
          redirect_uri="http://localhost:3000/auth/callback", audience="http://localhost:3000") -> dict:
    browser = Browser(issuer, connect)
    verifier, state = secrets.token_urlsafe(64), secrets.token_urlsafe(24)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    url = f"{browser.issuer}/oauth/authorize?" + urlencode({
        "response_type": "code", "client_id": client_id, "redirect_uri": redirect_uri,
        "scope": "openid profile email", "state": state, "nonce": secrets.token_urlsafe(24),
        "code_challenge": challenge, "code_challenge_method": "S256", "resource": audience,
    })
    method, data = "GET", None
    for _ in range(12):
        status, location, body = browser.request(method, url, data)
        method, data = "GET", None
        parser = Form(redirect_uri)
        parser.feed(body)
        # After the password, and before the callback, KronIAM may show a page with a "continue" link.
        following = location or (parser.next if status == 200 else None)
        if following:
            url = urljoin(url, following)
            if url.startswith(f"{redirect_uri}?"):
                answer = parse_qs(urlsplit(url).query)
                if answer.get("state") != [state] or "code" not in answer:
                    raise RuntimeError(f"KronIAM rejected the authorization: {answer.get('error')}")
                break
            continue
        form = next((form for form in parser.forms if form["method"] == "post"
                     and ("password" in form["fields"] or "decision" in form["fields"])), None)
        if status != 200 or form is None:
            raise RuntimeError(f"Unexpected KronIAM page (HTTP {status}, {urlsplit(url).path}).")
        fields = form["fields"]
        if "password" in fields:
            fields |= {"email": email, "password": password}
        else:
            fields["decision"] = "allow"
        method, data, url = "POST", fields, urljoin(url, form["action"] or url)
    else:
        raise RuntimeError("KronIAM did not finish the sign-in.")
    status, _, body = browser.request("POST", f"{browser.issuer}/oauth/token", {
        "grant_type": "authorization_code", "code": answer["code"][0], "redirect_uri": redirect_uri,
        "client_id": client_id, "code_verifier": verifier, "resource": audience,
    })
    if status != 200:
        raise RuntimeError(f"KronIAM did not issue a token (HTTP {status}).")
    return json.loads(body)


def sign_in(email: str) -> str:
    """Access token of a synthetic person: all of them share the owner's generated password."""
    return login(
        os.environ.get("KRONIAM_ISSUER", "http://localhost:8085"),
        os.environ.get("KRONIAM_CONNECT", "kroniam:8000"),
        WEB_CLIENT_ID.read_text().strip(), email, os.environ["INITIAL_ADMIN_PASSWORD"],
    )["access_token"]
