import importlib.util

# The standalone Groq adapter job deliberately installs no HTTP stack.
if importlib.util.find_spec("fastapi"):
    from identity_support import synthetic_identity  # noqa: F401
