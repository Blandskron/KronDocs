from concurrent.futures import ThreadPoolExecutor
from threading import Event
from time import monotonic, sleep
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.security import ExportUser
from app.infrastructure.database.repositories.export_repository_pg import ExportRepositoryPg
from app.shared.errors import NotFoundError

pytestmark = pytest.mark.postgres

def wait_for_lock(engine, pid):
    deadline = monotonic() + 3
    while monotonic() < deadline:
        with engine.connect() as connection:
            if connection.scalar(text("SELECT wait_event_type FROM pg_stat_activity WHERE pid=:pid"), {"pid": pid}) == "Lock":
                return
        sleep(0.01)
    raise AssertionError("Expected a real PostgreSQL lock wait")


@pytest.mark.parametrize("reference", ["conversation", "message"])
@pytest.mark.parametrize("export_first", [True, False])
def test_reference_changes_serialize_with_export(committed_engine, owner, reference, export_first):
    engine = committed_engine
    conversation, message = uuid4().hex, uuid4().hex
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO conversations (conversation_id,owner_user_id) VALUES (:id,:owner)"), {"id": conversation, "owner": owner})
        connection.execute(text("""INSERT INTO conversation_messages (message_id,conversation_id,owner_user_id,role,content)
                                   VALUES (:id,:conversation,:owner,'assistant','synthetic')"""), {"id": message, "conversation": conversation, "owner": owner})
    query = ("UPDATE conversations SET title='synthetic changed' WHERE conversation_id=:id" if reference == "conversation"
             else "DELETE FROM conversation_messages WHERE message_id=:id")
    identifier = conversation if reference == "conversation" else message
    started, pid = Event(), []
    with Session(engine) as first:
        if export_first:
            ExportRepositoryPg(first, ExportUser(owner)).validate_references(conversation, message)
        else:
            # Delete before validation: the waiting validator must see disappearance.
            query = ("DELETE FROM conversations WHERE conversation_id=:id" if reference == "conversation" else query)
            first.execute(text(query), {"id": identifier})
        def compete():
            with Session(engine) as second:
                second.execute(text("SET LOCAL statement_timeout='5s'"))
                pid.append(second.scalar(text("SELECT pg_backend_pid()")))
                started.set()
                if export_first:
                    second.execute(text(query), {"id": identifier})
                    second.commit()
                else:
                    with pytest.raises(NotFoundError):
                        ExportRepositoryPg(second, ExportUser(owner)).validate_references(conversation, message)
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(compete)
            try:
                assert started.wait(3)
                wait_for_lock(engine, pid[0])
            finally:
                first.commit()
            future.result(timeout=6)
