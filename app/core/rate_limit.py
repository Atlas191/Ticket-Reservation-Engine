import redis
from fastapi import Depends, HTTPException
from app.core.config import settings
from app.core.redis_client import redis_client
from app.deps import get_current_user
from app.models.tables import User

WINDOW_SECONDS = 60

def hold_rate_limit(user: User = Depends(get_current_user)):
  key = f"rl:hold:{user.id}"
  try:
    with redis_client.pipeline() as pipe:
      pipe.incr(key)
      pipe.expire(key, WINDOW_SECONDS, nx=True)   # only sets a timer if none exists
      pipe.ttl(key)
      count, _, ttl = pipe.execute()
  except redis.RedisError:
    return   # Redis is only a helper: if it's down, don't block bookings
  if count > settings.hold_rate_limit:
    raise HTTPException(
      status_code=429,
      detail="Too many hold requests, slow down",
      headers={"Retry-After": str(max(ttl, 1))},
    )