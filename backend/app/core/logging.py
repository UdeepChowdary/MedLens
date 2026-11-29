"""Logging configuration for MedLens with request ID context and optional JSON formatting."""

import contextvars
from datetime import datetime, timezone
import json
import logging
import sys
from typing import Any, Dict, Optional

from app.core.config import settings

request_id_ctx: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")


class RequestIdFilter(logging.Filter):
    """Injects the current async/thread request_id from contextvars into LogRecord."""

    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_ctx.get()
        return True


class JsonLogFormatter(logging.Formatter):
    """Structured single-line JSON log formatter for production observability."""

    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "request_id": getattr(record, "request_id", "-"),
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def setup_logging(level: str = "INFO") -> logging.Logger:
    """Configures root application logger with request_id tracking and text/JSON output."""
    use_json = (
        getattr(settings, "LOG_FORMAT", "text").lower() == "json"
        or getattr(settings, "ENVIRONMENT", "development").lower() == "production"
    )
    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(RequestIdFilter())
    if use_json:
        handler.setFormatter(JsonLogFormatter())
    else:
        handler.setFormatter(
            logging.Formatter("%(asctime)s [%(levelname)s] [%(name)s] [req=%(request_id)s]: %(message)s")
        )

    root_logger = logging.getLogger()
    root_logger.setLevel(getattr(logging, level.upper(), logging.INFO))
    root_logger.handlers.clear()
    root_logger.addHandler(handler)

    return logging.getLogger("medlens")


logger = setup_logging()

_SENSITIVE_HEADERS = {
    "authorization",
    "x-session-id",
    "x-gemini-api-key",
    "cookie",
    "set-cookie",
}
_SENSITIVE_FIELDS = {
    "authorization",
    "x-session-id",
    "x-gemini-api-key",
    "gemini_api_key",
    "api_key",
    "token",
    "session_id",
    "password",
}


def _scrub_mapping(obj: Any) -> Any:
    if isinstance(obj, dict):
        cleaned: Dict[str, Any] = {}
        for k, v in obj.items():
            k_lower = str(k).lower()
            if k_lower in _SENSITIVE_FIELDS or any(
                s in k_lower for s in ("authorization", "api-key", "api_key", "token", "secret")
            ):
                cleaned[k] = "[Filtered]"
            else:
                cleaned[k] = _scrub_mapping(v)
        return cleaned
    if isinstance(obj, list):
        return [_scrub_mapping(item) for item in obj]
    return obj


def scrub_sentry_event(event: Dict[str, Any], hint: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Scrubs Authorization, X-Session-ID, X-Gemini-API-Key, and query/body API keys before Sentry upload."""
    import re as _re

    if not isinstance(event, dict):
        return event

    req = event.get("request")
    if isinstance(req, dict):
        headers = req.get("headers")
        if isinstance(headers, dict):
            req["headers"] = {
                k: ("[Filtered]" if str(k).lower() in _SENSITIVE_HEADERS else v)
                for k, v in headers.items()
            }
        elif isinstance(headers, list):
            new_headers = []
            for item in headers:
                if isinstance(item, (list, tuple)) and len(item) == 2:
                    hk, hv = item
                    new_headers.append(
                        [hk, "[Filtered]" if str(hk).lower() in _SENSITIVE_HEADERS else hv]
                    )
                else:
                    new_headers.append(item)
            req["headers"] = new_headers

        qs = req.get("query_string")
        if isinstance(qs, str) and qs:
            req["query_string"] = _re.sub(
                r"(?i)(gemini_api_key|api_key|token|session_id)=([^&]+)",
                r"\1=[Filtered]",
                qs,
            )
        elif isinstance(qs, dict):
            req["query_string"] = _scrub_mapping(qs)

        if "cookies" in req:
            req["cookies"] = "[Filtered]"
        if "data" in req:
            req["data"] = _scrub_mapping(req["data"])

    for section in ("extra", "contexts", "breadcrumbs", "user"):
        if section in event:
            if section == "user" and isinstance(event[section], dict):
                user_dict = dict(event[section])
                for pii_key in ("email", "ip_address", "username"):
                    if pii_key in user_dict:
                        user_dict[pii_key] = "[Filtered]"
                event[section] = user_dict
            else:
                event[section] = _scrub_mapping(event[section])

    return event


def init_sentry() -> bool:
    """Initializes Sentry SDK when SENTRY_DSN is set and sentry-sdk is installed."""
    dsn = getattr(settings, "SENTRY_DSN", None)
    if not dsn or not str(dsn).strip():
        return False

    try:
        import sentry_sdk
    except ImportError:
        logger.warning("SENTRY_DSN is configured, but sentry-sdk is not installed; skipping Sentry setup.")
        return False

    integrations = []
    try:
        from sentry_sdk.integrations.fastapi import FastApiIntegration
        integrations.append(FastApiIntegration())
    except Exception:
        pass

    sentry_sdk.init(
        dsn=str(dsn).strip(),
        environment=getattr(settings, "ENVIRONMENT", "development"),
        send_default_pii=False,
        before_send=scrub_sentry_event,
        traces_sample_rate=0.1 if getattr(settings, "ENVIRONMENT", "development") == "production" else 0.0,
        integrations=integrations,
    )
    logger.info("Sentry SDK initialized for environment=%s", getattr(settings, "ENVIRONMENT", "development"))
    return True
