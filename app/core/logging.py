import json
import logging

logger = logging.getLogger("ticket")

def log_event(event: str, **fields):
  logger.info(json.dumps({"event": event, **fields}, default=str))