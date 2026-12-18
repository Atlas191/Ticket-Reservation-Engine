from pydantic_settings import BaseSettings,SettingsConfigDict

class Settings(BaseSettings):
  model_config = SettingsConfigDict(env_file='.env',extra='ignore')

  database_url : str
  redis_url : str
  webhook_secret : str
  jwt_secret : str
  hold_minutes : int = 10
  hold_rate_limit : int = 10
  
  jwt_expire_minutes: int = 60
  cors_origins: str = ""
  enable_payment_simulator: bool = False

  
settings = Settings()




