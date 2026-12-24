"""Two synthetic people for the end-to-end demo. Run only with `kroniam shell` in bd-final-check.

They share the generated owner password of this disposable installation; nothing is printed.
"""

import os
from pathlib import Path

from accounts.models import User
from organizations.models import Membership, Organization

if os.environ.get("RELEASE_VERIFICATION") != "bd-final-check":
    raise RuntimeError("Dedicated synthetic verification required")
password = Path("/run/kroniam-secrets/owner_password").read_text().strip()
for name in ("owner", "observer"):
    email = f"synthetic-demo-{name}@example.com"
    person = User.objects.filter(email=email).first() or User.objects.create_user(
        email, password, display_name=f"Synthetic {name}", status=User.Status.ACTIVE)
    # Only members of the organization that uses KronDocs can sign in to it.
    Membership.objects.across_organizations().update_or_create(
        user=person, organization=Organization.objects.get(is_default=True),
        defaults={"status": Membership.Status.ACTIVE})
