import logging


def configure_logging(level: str = "INFO") -> None:
    # Uvicorn includes the raw query string and document identifiers.
    logging.getLogger("uvicorn.access").disabled = True
    logging.basicConfig(
        level=getattr(logging, level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
