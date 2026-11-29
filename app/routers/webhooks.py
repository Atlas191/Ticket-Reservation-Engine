from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import ValidationError
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.security import verify_signature
from app.schemas.data_models import WebHookIn
from app.services.payment_services import process_payment_webhook

router = APIRouter(prefix="/webhooks", tags=["webhooks"])

@router.post("/payment")
async def payment_webhook(request : Request, db:Session = Depends(get_db)):
  raw = await request.body()
  signature = request.headers.get("X-Signature","")
  if not verify_signature(raw,signature):
    raise HTTPException(status_code=401,detail="Invalid Signature")
  try:
    data = WebHookIn.model_validate_json(raw)
  except ValidationError:
    raise HTTPException(status_code=400, detail="Invalid Payload")
  return await run_in_threadpool(process_payment_webhook,data,db)

"""
This endpoint is async because reading the raw body needs await. The database work is blocking, so run_in_threadpool pushes it to a worker thread. Same lesson as to_thread on the sweeper.
"""