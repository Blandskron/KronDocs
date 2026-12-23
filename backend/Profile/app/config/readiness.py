from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config.settings import Settings
from app.infrastructure.database.models import UserProfileModel


def check_dependencies(settings: Settings, session: Session) -> None:
    session.scalar(select(UserProfileModel.profile_id, UserProfileModel.version, UserProfileModel.avatar_ready,
                          func.octet_length(UserProfileModel.avatar_data)).limit(1))
