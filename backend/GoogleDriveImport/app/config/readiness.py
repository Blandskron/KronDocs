from sqlalchemy import select, text
from app.config.security import read_public_key
from app.infrastructure.database.models import GoogleDriveOAuthAttempt, GoogleDriveConnectionModel, GoogleDriveImportModel, GoogleDriveImportFileModel


def check_dependencies(settings, session):
    read_public_key(settings.auth_jwt_public_key_path)
    for model in (GoogleDriveOAuthAttempt, GoogleDriveConnectionModel, GoogleDriveImportModel, GoogleDriveImportFileModel):
        session.execute(select(model).limit(0))
    signatures = [
        "public.drive_identity_is_current(bigint,text)", "public.drive_access_is_allowed(bigint,text)",
        "public.drive_owns_folder(text,text)", "public.drive_associate_document(text,text,text)",
    ]
    if not session.scalar(text("""
        SELECT bool_and(has_function_privilege(current_user, signature, 'EXECUTE'))
        FROM unnest(CAST(:signatures AS text[])) AS helpers(signature)
    """), {"signatures": signatures}):
        raise RuntimeError("Drive helper is unavailable.")
